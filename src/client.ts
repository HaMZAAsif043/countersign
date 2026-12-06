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

async function call(fetchFn: FetchFn, url: string, init: RequestInit) {
  const res = await fetchFn(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Countersign ${res.status}: ${(data as { error?: string }).error ?? res.statusText}`);
  return data as Record<string, any>;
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
  opts.onCreated?.({ id: created.id, inboxUrl: `${base}/r/${created.id}` });

  let r = created;
  while (r.status === 'pending') {
    await new Promise(res => setTimeout(res, opts.pollMs ?? 2000));
    r = await call(fetchFn, `${base}/api/requests/${created.id}`, { headers });
  }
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

/** Call right before sending. Throws unless this exact draft was approved. */
export function assertApproved(decision: Decision, draftAboutToSend: Draft): void {
  if (!decision.approved) throw new NotApprovedError(`Not approved (${decision.status})`);
  if (contentHash(draftAboutToSend) !== decision.contentHash) {
    throw new NotApprovedError('Draft changed after approval: request a new approval');
  }
}
