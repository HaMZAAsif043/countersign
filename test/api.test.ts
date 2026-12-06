import { describe, it, expect } from 'vitest';
import { setup, auth } from './helpers.js';
import { parseTokens } from '../src/config.js';

const body = JSON.stringify({ recipient: 'ana@example.com', subject: 'Re: refund', body: 'Hi Ana' });

describe('workflow API', () => {
  it('parses name:token lists', () => {
    expect(parseTokens('a:1, b:2').get('2')).toBe('b');
    expect(parseTokens(undefined).size).toBe(0);
  });

  it('rejects missing or wrong tokens', async () => {
    const { app } = setup();
    expect((await app.request('/api/requests', { method: 'POST', body })).status).toBe(401);
    expect((await app.request('/api/requests', { method: 'POST', body, headers: auth('nope') })).status).toBe(401);
  });

  it('validates the draft', async () => {
    const { app } = setup();
    const res = await app.request('/api/requests', {
      method: 'POST', headers: auth('wf-support'), body: JSON.stringify({ subject: 'x' }),
    });
    expect(res.status).toBe(400);
  });

  it('creates a request, notifies once, and lets only its workflow read it', async () => {
    const { app, notified } = setup();
    const res = await app.request('/api/requests', { method: 'POST', headers: auth('wf-support'), body });
    expect(res.status).toBe(201);
    const created = await res.json();
    expect(created.status).toBe('pending');
    expect(created.content_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(notified).toHaveLength(1);
    expect(notified[0].workflow).toBe('support');

    const other = await app.request(`/api/requests/${created.id}`, { headers: auth('wf-billing') });
    expect(other.status).toBe(404);
    const own = await app.request(`/api/requests/${created.id}`, { headers: auth('wf-support') });
    expect(own.status).toBe(200);
    expect((await own.json()).status).toBe('pending');
  });

  it('still creates the request when notification fails', async () => {
    const { store, config } = setup();
    const { createApp } = await import('../src/app.js');
    const app = createApp({ store, config, notify: async () => { throw new Error('slack down'); } });
    const res = await app.request('/api/requests', { method: 'POST', headers: auth('wf-support'), body });
    expect(res.status).toBe(201);
  });
});

describe('supersede validation', () => {
  it('refuses to supersede another workflow\'s, unknown, or decided request', async () => {
    const { app, store } = setup();
    const theirs = store.create({ workflow: 'billing', recipient: 'a@x', subject: '', body: 'b', expiresInSeconds: 600 });
    const mine = store.create({ workflow: 'support', recipient: 'a@x', subject: '', body: 'b', expiresInSeconds: 600 });
    store.decide(mine.id, 'approved', 'Sara');
    for (const supersedes of [theirs.id, 'no-such-id', mine.id]) {
      const res = await app.request('/api/requests', {
        method: 'POST', headers: auth('wf-support'),
        body: JSON.stringify({ recipient: 'a@x', body: 'edited', supersedes }),
      });
      expect(res.status).toBe(409);
    }
    expect(store.get(theirs.id)?.status).toBe('pending');
    expect(store.list({ status: 'pending' })).toHaveLength(1);
  });
});

describe('consume endpoint', () => {
  it('consumes once, checks the hash server-side, and hides other workflows', async () => {
    const { app, store } = setup();
    const r = store.create({ workflow: 'support', recipient: 'a@x', subject: '', body: 'b', expiresInSeconds: 600 });
    store.decide(r.id, 'approved', 'Sara');
    const url = `/api/requests/${r.id}/consume`;
    const wrong = await app.request(url, { method: 'POST', headers: auth('wf-support'), body: JSON.stringify({ content_hash: 'x' }) });
    expect(wrong.status).toBe(409);
    const other = await app.request(url, { method: 'POST', headers: auth('wf-billing'), body: JSON.stringify({ content_hash: r.contentHash }) });
    expect(other.status).toBe(404);
    const ok = await app.request(url, { method: 'POST', headers: auth('wf-support'), body: JSON.stringify({ content_hash: r.contentHash }) });
    expect(ok.status).toBe(200);
    expect((await ok.json()).consumed_at).toBeTruthy();
    const again = await app.request(url, { method: 'POST', headers: auth('wf-support'), body: JSON.stringify({ content_hash: r.contentHash }) });
    expect(again.status).toBe(409);
  });
});
