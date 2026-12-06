import type { ApprovalRequest } from './store.js';

type FetchFn = (url: string, init: RequestInit) => Promise<Response>;

/** Posts a short message with an inbox link to a Slack incoming webhook. Never throws. */
export function makeSlackNotifier(webhookUrl: string | undefined, publicUrl: string, fetchFn: FetchFn = fetch) {
  return async (r: ApprovalRequest): Promise<void> => {
    if (!webhookUrl) return;
    const text = `New approval needed: ${r.workflow} → ${r.recipient}\n${publicUrl}/r/${r.id}`;
    try {
      const res = await fetchFn(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      if (!res.ok) console.error(`Slack webhook returned ${res.status}`);
    } catch (err) {
      console.error('Slack webhook failed:', err);
    }
  };
}
