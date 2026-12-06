import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { serve, type ServerType } from '@hono/node-server';
import type { AddressInfo } from 'node:net';
import { setup } from './helpers.js';
import { requestApproval, assertApproved, NotApprovedError } from '../src/client.js';

const draft = { recipient: 'ana@example.com', subject: 'Re: refund', body: 'Hi Ana, refund sent.' };
let server: ServerType;
let baseUrl: string;
const ctx = setup();

beforeAll(async () => {
  server = serve({ fetch: ctx.app.fetch, port: 0 });
  await new Promise(r => server.once('listening', r));
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });

function decideWhenCreated(decision: 'approved' | 'rejected') {
  const t = setInterval(() => {
    const p = ctx.store.list({ status: 'pending' })[0];
    if (p) { ctx.store.decide(p.id, decision, 'Sara'); clearInterval(t); }
  }, 10);
}

describe('client', () => {
  it('waits for approval and accepts the unchanged draft', async () => {
    decideWhenCreated('approved');
    const d = await requestApproval({ baseUrl, token: 'wf-support', draft, pollMs: 20 });
    expect(d.approved).toBe(true);
    expect(d.decidedBy).toBe('Sara');
    expect(() => assertApproved(d, draft)).not.toThrow();
  });

  it('refuses a draft edited after approval', async () => {
    decideWhenCreated('approved');
    const d = await requestApproval({ baseUrl, token: 'wf-support', draft, pollMs: 20 });
    expect(() => assertApproved(d, { ...draft, body: draft.body + ' P.S.' })).toThrow(NotApprovedError);
    expect(() => assertApproved(d, { ...draft, recipient: 'eve@example.com' })).toThrow(NotApprovedError);
  });

  it('reports a rejection', async () => {
    decideWhenCreated('rejected');
    const d = await requestApproval({ baseUrl, token: 'wf-support', draft, pollMs: 20 });
    expect(d.approved).toBe(false);
    expect(d.status).toBe('rejected');
    expect(() => assertApproved(d, draft)).toThrow(NotApprovedError);
  });

  it('throws a clear error on a bad token', async () => {
    await expect(requestApproval({ baseUrl, token: 'nope', draft, pollMs: 20 })).rejects.toThrow(/401/);
  });
});

describe('client resilience', () => {
  it('keeps waiting through network errors and 5xx while polling', async () => {
    decideWhenCreated('approved');
    let polls = 0;
    const flaky = async (url: string, init?: RequestInit) => {
      if (init?.method !== 'POST') {
        polls++;
        if (polls === 1) throw new TypeError('fetch failed');
        if (polls === 2) return new Response('bad gateway', { status: 502 });
      }
      return fetch(url, init);
    };
    const d = await requestApproval({ baseUrl, token: 'wf-support', draft, pollMs: 20, fetchFn: flaky });
    expect(d.approved).toBe(true);
    expect(polls).toBeGreaterThan(2);
  });

  it('can resume waiting on an existing request by id', async () => {
    const { waitForDecision } = await import('../src/client.js');
    const r = ctx.store.create({ workflow: 'support', ...draft, expiresInSeconds: 600 });
    setTimeout(() => ctx.store.decide(r.id, 'approved', 'Sara'), 30);
    const d = await waitForDecision({ baseUrl, token: 'wf-support', id: r.id, pollMs: 20 });
    expect(d.approved).toBe(true);
    expect(d.id).toBe(r.id);
  });
});

describe('consumeApproval', () => {
  it('allows exactly one send per approval', async () => {
    const { consumeApproval } = await import('../src/client.js');
    decideWhenCreated('approved');
    const d = await requestApproval({ baseUrl, token: 'wf-support', draft, pollMs: 20 });
    await expect(consumeApproval({ baseUrl, token: 'wf-support', decision: d, draft })).resolves.toBeUndefined();
    await expect(consumeApproval({ baseUrl, token: 'wf-support', decision: d, draft })).rejects.toThrow(NotApprovedError);
  });

  it('refuses an edited draft before calling the server', async () => {
    const { consumeApproval } = await import('../src/client.js');
    decideWhenCreated('approved');
    const d = await requestApproval({ baseUrl, token: 'wf-support', draft, pollMs: 20 });
    await expect(consumeApproval({ baseUrl, token: 'wf-support', decision: d, draft: { ...draft, body: 'changed' } }))
      .rejects.toThrow(NotApprovedError);
    await expect(consumeApproval({ baseUrl, token: 'wf-support', decision: d, draft })).resolves.toBeUndefined();
  });
});
