import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { contentHash } from './hash.js';

export type Status = 'pending' | 'approved' | 'rejected' | 'expired' | 'superseded';

export type ApprovalRequest = {
  id: string;
  workflow: string;
  recipient: string;
  subject: string;
  body: string;
  contentHash: string;
  status: Status;
  createdAt: string;
  expiresAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  reason: string | null;
  supersedes: string | null;
};

export type CreateInput = {
  workflow: string;
  recipient: string;
  subject: string;
  body: string;
  expiresInSeconds: number;
  supersedes?: string;
};

export class ConflictError extends Error {
  constructor(public status: Status) {
    super(`Request is no longer pending (${status})`);
  }
}

export class SupersedeError extends Error {}

export type Store =ReturnType<typeof createStore>;

const COLS = `id, workflow, recipient, subject, body, content_hash AS contentHash, status,
  created_at AS createdAt, expires_at AS expiresAt, decided_by AS decidedBy,
  decided_at AS decidedAt, reason, supersedes`;

export function createStore(path: string, now: () => Date = () => new Date()) {
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS requests (
    id TEXT PRIMARY KEY, workflow TEXT NOT NULL, recipient TEXT NOT NULL, subject TEXT NOT NULL,
    body TEXT NOT NULL, content_hash TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL, decided_by TEXT, decided_at TEXT, reason TEXT, supersedes TEXT,
    seq INTEGER NOT NULL)`);

  let seq = (db.prepare('SELECT COALESCE(MAX(seq), 0) AS m FROM requests').get() as { m: number }).m;
  const row = (r: unknown) => (r ? ({ ...(r as object) } as ApprovalRequest) : null);

  function expireOverdue(): number {
    const res = db
      .prepare(`UPDATE requests SET status = 'expired' WHERE status = 'pending' AND expires_at <= ?`)
      .run(now().toISOString());
    return Number(res.changes);
  }

  function get(id: string): ApprovalRequest | null {
    expireOverdue();
    return row(db.prepare(`SELECT ${COLS} FROM requests WHERE id = ?`).get(id));
  }

  function list(filter: { status?: Status } = {}): ApprovalRequest[] {
    expireOverdue();
    const rows = filter.status
      ? db.prepare(`SELECT ${COLS} FROM requests WHERE status = ? ORDER BY seq DESC`).all(filter.status)
      : db.prepare(`SELECT ${COLS} FROM requests ORDER BY seq DESC`).all();
    return rows.map(r => row(r)!);
  }

  function create(input: CreateInput): ApprovalRequest {
    const t = now();
    const id = randomUUID();
    expireOverdue();
    db.exec('BEGIN');
    try {
    if (input.supersedes) {
      const res = db.prepare(`UPDATE requests SET status = 'superseded' WHERE id = ? AND workflow = ? AND status = 'pending'`)
        .run(input.supersedes, input.workflow);
      if (Number(res.changes) !== 1) {
        const old = get(input.supersedes);
        throw new SupersedeError(old && old.workflow === input.workflow
          ? `Request ${input.supersedes} is no longer pending (${old.status})`
          : `No pending request ${input.supersedes} for this workflow`);
      }
    }
    db.prepare(`INSERT INTO requests (id, workflow, recipient, subject, body, content_hash, status,
      created_at, expires_at, supersedes, seq) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`).run(
      id, input.workflow, input.recipient, input.subject, input.body, contentHash(input),
      t.toISOString(), new Date(t.getTime() + input.expiresInSeconds * 1000).toISOString(),
      input.supersedes ?? null, ++seq,
    );
    db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    return get(id)!;
  }

  function decide(id: string, decision: 'approved' | 'rejected', by: string, reason?: string): ApprovalRequest {
    const current = get(id);
    if (!current) throw new Error('Not found');
    const res = db.prepare(`UPDATE requests SET status = ?, decided_by = ?, decided_at = ?, reason = ?
      WHERE id = ? AND status = 'pending'`).run(decision, by, now().toISOString(), reason ?? null, id);
    if (Number(res.changes) !== 1) throw new ConflictError(current.status);
    return get(id)!;
  }

  return { create, get, list, decide, expireOverdue };
}
