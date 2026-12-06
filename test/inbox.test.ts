import { describe, it, expect } from 'vitest';
import { setup } from './helpers.js';

const cookie = { Cookie: 'cs_reviewer=rv-sara' };
const form = (fields: Record<string, string>) => ({
  method: 'POST',
  headers: { ...cookie, 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'http://localhost' },
  body: new URLSearchParams(fields).toString(),
});

function make(now?: () => Date) {
  const s = setup(now);
  const r = s.store.create({
    workflow: 'support', recipient: 'ana@example.com', subject: 'Re: refund',
    body: 'Hi <script>alert(1)</script> Ana', expiresInSeconds: 60,
  });
  return { ...s, r };
}

describe('reviewer inbox', () => {
  it('requires a reviewer login', async () => {
    const { app } = make();
    expect((await app.request('/')).status).toBe(401);
    expect((await app.request('/', { headers: { Cookie: 'cs_reviewer=wrong' } })).status).toBe(401);
  });

  it('logs in with a reviewer token and sets an httpOnly cookie', async () => {
    const { app } = make();
    const res = await app.request('/login?token=rv-sara');
    expect(res.status).toBe(302);
    expect(res.headers.get('set-cookie')).toMatch(/cs_reviewer=rv-sara.*HttpOnly/i);
    expect((await app.request('/login?token=bad')).status).toBe(401);
  });

  it('lists pending requests and escapes the draft', async () => {
    const { app, r } = make();
    const list = await (await app.request('/', { headers: cookie })).text();
    expect(list).toContain('ana@example.com');
    const detail = await (await app.request(`/r/${r.id}`, { headers: cookie })).text();
    expect(detail).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(detail).not.toContain('<script>alert(1)</script>');
  });

  it('approves and records the reviewer', async () => {
    const { app, store, r } = make();
    const res = await app.request(`/r/${r.id}/approve`, form({}));
    expect(res.status).toBe(302);
    const after = store.get(r.id)!;
    expect(after.status).toBe('approved');
    expect(after.decidedBy).toBe('Sara');
  });

  it('rejects with a reason', async () => {
    const { app, store, r } = make();
    await app.request(`/r/${r.id}/reject`, form({ reason: 'Too blunt' }));
    expect(store.get(r.id)?.status).toBe('rejected');
    expect(store.get(r.id)?.reason).toBe('Too blunt');
  });

  it('returns 409 when the request is no longer pending', async () => {
    let t = Date.now();
    const { app, store, r } = make(() => new Date(t));
    t += 61_000;
    const res = await app.request(`/r/${r.id}/approve`, form({}));
    expect(res.status).toBe(409);
    expect(await res.text()).toContain('no longer pending');
    expect(store.get(r.id)?.status).toBe('expired');
  });

  it('returns 404 for unknown ids', async () => {
    const { app } = make();
    expect((await app.request('/r/nope', { headers: cookie })).status).toBe(404);
  });
});

describe('inbox hardening', () => {
  it('forbids framing of inbox pages', async () => {
    const { app, r } = make();
    const res = await app.request(`/r/${r.id}`, { headers: cookie });
    expect(res.headers.get('x-frame-options')).toBe('DENY');
  });
});

describe('cross-site protection', () => {
  it('refuses an approve click coming from another site', async () => {
    const { app, store, r } = make();
    const res = await app.request(`/r/${r.id}/approve`, {
      method: 'POST',
      headers: { ...cookie, 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://evil.example' },
      body: '',
    });
    expect(res.status).toBe(403);
    expect(store.get(r.id)?.status).toBe('pending');
  });
});
