import { createHash } from 'node:crypto';

export type Draft = { recipient: string; subject: string; body: string };

/** SHA-256 hex of the exact content a reviewer approves. Any change gives a different hash. */
export function contentHash(d: Draft): string {
  return createHash('sha256').update(JSON.stringify([d.recipient, d.subject, d.body])).digest('hex');
}
