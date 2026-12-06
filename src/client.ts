import { contentHash, type Draft } from './hash.js';
import type { Status } from './store.js';

export type { Draft };

export type Decision = {
  id: string;
  approved: boolean;
  status: Status;
  decidedBy: string | null;
  decidedAt: string | null;
  reason: string | null;
  contentHash: string;
};

export class NotApprovedError extends Error {}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export type RequestApprovalOptions = {
  baseUrl: string;
  token: string;
  draft: Draft;
  /** Seconds before the request expires on the server. Default 3600. */
  expiresIn?: number;
  /** Id of an earlier request this edited draft replaces. */
  supersedes?: string;
  pollMs?: number;
  fetchFn?: FetchFn;
  /** Called once with the inbox link after the request is created. */
  onCreated?: (info: { id: string; inboxUrl: string }) => void;
};

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function call(fetchFn: FetchFn, url: string, init: RequestInit) {
  const res = await fetchFn(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(res.status, `Countersign ${res.status}: ${(data as { error?: string }).error ?? res.statusText}`);
  return data as Record<string, any>;
}

const sleep = (ms: number) => new Promise(res => setTimeout(res, ms));

export type WaitOptions = {
  baseUrl: string;
  token: string;
  id: string;
  pollMs?: number;
  /** Give up after this long of continuous network/5xx failures. Default 10 minutes. */
  maxOutageMs?: number;
  fetchFn?: FetchFn;
};

/** Polls an existing request until it is decided, expires or is superseded. Survives network blips and 5xx. */
export async function waitForDecision(opts: WaitOptions): Promise<Decision> {
  const fetchFn = opts.fetchFn ?? fetch;
  const base = opts.baseUrl.replace(/\/$/, '');
  const headers = { Authorization: `Bearer ${opts.token}` };
  const pollMs = opts.pollMs ?? 2000;
  const maxOutage = opts.maxOutageMs ?? 10 * 60_000;
  let failingSince: number | null = null;
  let delay = pollMs;
  for (;;) {
    let r: Record<string, any>;
    try {
      r = await call(fetchFn, `${base}/api/requests/${encodeURIComponent(opts.id)}`, { headers });
      failingSince = null;
      delay = pollMs;
    } catch (err) {
      const retryable = !(err instanceof HttpError) || err.status >= 500;
      if (!retryable) throw err;
      failingSince ??= Date.now();
      if (Date.now() - failingSince > maxOutage) throw err;
      await sleep(delay);
      delay = Math.min(delay * 2, 30_000);
      continue;
    }
    if (typeof r.id !== 'string' || typeof r.status !== 'string') throw new Error('Unexpected response from Countersign');
    if (r.status !== 'pending') return toDecision(r);
    await sleep(pollMs);
  }
}

function toDecision(r: Record<string, any>): Decision {
  return {
    id: r.id,
    approved: r.status === 'approved',
    status: r.status,
    decidedBy: r.decided_by,
    decidedAt: r.decided_at,
    reason: r.reason,
    contentHash: r.content_hash,
  };
}

/** Submits the exact draft for review and resolves once a reviewer decides or it expires. */
export async function requestApproval(opts: RequestApprovalOptions): Promise<Decision> {
  const fetchFn = opts.fetchFn ?? fetch;
  const base = opts.baseUrl.replace(/\/$/, '');
  const headers = { Authorization: `Bearer ${opts.token}`, 'Content-Type': 'application/json' };
  const created = await call(fetchFn, `${base}/api/requests`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ ...opts.draft, expires_in: opts.expiresIn ?? 3600, supersedes: opts.supersedes }),
  });
  if (typeof created.id !== 'string' || typeof created.status !== 'string') {
    throw new Error('Unexpected response from Countersign: is baseUrl right?');
  }
  opts.onCreated?.({ id: created.id, inboxUrl: `${base}/r/${created.id}` });
  if (created.status !== 'pending') return toDecision(created);
  return waitForDecision({ baseUrl: base, token: opts.token, id: created.id, pollMs: opts.pollMs, fetchFn });
}

/** Call right before sending. Throws unless this exact draft was approved. */
export function assertApproved(decision: Decision, draftAboutToSend: Draft): void {
  if (!decision.approved) throw new NotApprovedError(`Not approved (${decision.status})`);
  if (contentHash(draftAboutToSend) !== decision.contentHash) {
    throw new NotApprovedError('Draft changed after approval: request a new approval');
  }
}

export type ConsumeOptions = {
  baseUrl: string;
  token: string;
  decision: Decision;
  draft: Draft;
  /** Refuse approvals older than this many seconds. Server default: 24 hours. */
  maxAgeSeconds?: number;
  fetchFn?: FetchFn;
};

/**
 * Call right before sending. Checks this exact draft was approved, then spends the approval on the
 * server so it can be used for exactly one send. Throws NotApprovedError if it was already used,
 * is too old, or doesn't match. Send only after this resolves.
 */
export async function consumeApproval(opts: ConsumeOptions): Promise<void> {
  assertApproved(opts.decision, opts.draft);
  const base = opts.baseUrl.replace(/\/$/, '');
  try {
    await call(opts.fetchFn ?? fetch, `${base}/api/requests/${encodeURIComponent(opts.decision.id)}/consume`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${opts.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ content_hash: contentHash(opts.draft), max_age: opts.maxAgeSeconds }),
    });
  } catch (err) {
    if (err instanceof HttpError && (err.status === 409 || err.status === 404)) throw new NotApprovedError(err.message);
    throw err;
  }
}
