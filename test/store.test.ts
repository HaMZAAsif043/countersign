import { describe, it, expect } from 'vitest';
import { createStore, ConflictError, ConsumeError } from '../src/store.js';
import { contentHash } from '../src/hash.js';

const draft = { recipient: 'ana@example.com', subject: 'Re: refund', body: 'Hi Ana, your refund is on its way.' };

function clock(start = '2026-12-06T10:00:00.000Z') {
  let t = new Date(start).getTime();
  return { now: () => new Date(t), advance: (s: number) => { t += s * 1000; } };
}

describe('store', () => {
  it('creates a pending request bound to the content hash', () => {
    const c = clock();
    const s = createStore(':memory:', c.now);
    const r = s.create({ workflow: 'support', ...draft, expiresInSeconds: 600 });
    expect(r.status).toBe('pending');
    expect(r.contentHash).toBe(contentHash(draft));
    expect(r.createdAt).toBe('2026-12-06T10:00:00.000Z');
    expect(r.expiresAt).toBe('2026-12-06T10:10:00.000Z');
    expect(s.get(r.id)?.id).toBe(r.id);
  });

  it('records who decided and refuses a second decision', () => {
    const s = createStore(':memory:');
    const r = s.create({ workflow: 'support', ...draft, expiresInSeconds: 600 });
    const d = s.decide(r.id, 'approved', 'Sara');
    expect(d.status).toBe('approved');
    expect(d.decidedBy).toBe('Sara');
    expect(d.decidedAt).not.toBeNull();
    expect(() => s.decide(r.id, 'rejected', 'Omar')).toThrow(ConflictError);
    expect(s.get(r.id)?.status).toBe('approved');
  });

  it('expires overdue requests and refuses to decide them', () => {
    const c = clock();
    const s = createStore(':memory:', c.now);
    const r = s.create({ workflow: 'support', ...draft, expiresInSeconds: 60 });
    c.advance(61);
    expect(s.get(r.id)?.status).toBe('expired');
    expect(() => s.decide(r.id, 'approved', 'Sara')).toThrow(ConflictError);
  });

  it('supersedes the old request when an edited draft is submitted', () => {
    const s = createStore(':memory:');
    const old = s.create({ workflow: 'support', ...draft, expiresInSeconds: 600 });
    const edited = s.create({ workflow: 'support', ...draft, body: 'Edited', expiresInSeconds: 600, supersedes: old.id });
    expect(s.get(old.id)?.status).toBe('superseded');
    expect(edited.supersedes).toBe(old.id);
    expect(edited.contentHash).not.toBe(old.contentHash);
  });

  it('lists newest first and filters by status', () => {
    const c = clock();
    const s = createStore(':memory:', c.now);
    const a = s.create({ workflow: 'support', ...draft, expiresInSeconds: 600 });
    c.advance(1);
    const b = s.create({ workflow: 'support', ...draft, expiresInSeconds: 600 });
    s.decide(a.id, 'rejected', 'Sara', 'Wrong tone');
    expect(s.list().map(r => r.id)).toEqual([b.id, a.id]);
    expect(s.list({ status: 'pending' }).map(r => r.id)).toEqual([b.id]);
    expect(s.get(a.id)?.reason).toBe('Wrong tone');
  });
});

describe('single-use approvals', () => {
  it('consumes an approval exactly once', () => {
    const s = createStore(':memory:');
    const r = s.create({ workflow: 'support', ...draft, expiresInSeconds: 600 });
    s.decide(r.id, 'approved', 'Sara');
    const used = s.consume(r.id, 'support', contentHash(draft), 3600);
    expect(used.consumedAt).not.toBeNull();
    expect(() => s.consume(r.id, 'support', contentHash(draft), 3600)).toThrow(ConsumeError);
  });

  it('refuses to consume a pending, rejected, mismatched or other-workflow request', () => {
    const s = createStore(':memory:');
    const p = s.create({ workflow: 'support', ...draft, expiresInSeconds: 600 });
    expect(() => s.consume(p.id, 'support', contentHash(draft), 3600)).toThrow(ConsumeError);
    s.decide(p.id, 'approved', 'Sara');
    expect(() => s.consume(p.id, 'support', contentHash({ ...draft, body: 'x' }), 3600)).toThrow(ConsumeError);
    expect(() => s.consume(p.id, 'billing', contentHash(draft), 3600)).toThrow(ConsumeError);
    const rej = s.create({ workflow: 'support', ...draft, expiresInSeconds: 600 });
    s.decide(rej.id, 'rejected', 'Sara');
    expect(() => s.consume(rej.id, 'support', contentHash(draft), 3600)).toThrow(ConsumeError);
    expect(s.get(p.id)?.consumedAt).toBeNull();
  });

  it('refuses a stale approval', () => {
    let t = Date.now();
    const s = createStore(':memory:', () => new Date(t));
    const r = s.create({ workflow: 'support', ...draft, expiresInSeconds: 600 });
    s.decide(r.id, 'approved', 'Sara');
    t += 3601_000;
    expect(() => s.consume(r.id, 'support', contentHash(draft), 3600)).toThrow(/stale|too old/i);
  });
});
