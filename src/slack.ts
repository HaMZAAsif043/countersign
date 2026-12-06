import type { ApprovalRequest } from './store.js';

/** Escapes Slack mrkdwn control characters (so text can't create mentions or links) and truncates. */
export function slackSafe(s: string, max: number): string {
  const short = s.length > max ? s.slice(0, max) + '…' : s;
  return short.replace(/[\r\n]+/g, ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

type FetchFn = (url: string, init: RequestInit) => Promise<Response>;

/** Posts a short message with an inbox link to a Slack incoming webhook. Never throws. */
export function makeSlackNotifier(webhookUrl: string | undefined, publicUrl: string, fetchFn: FetchFn = fetch) {
  return async (r: ApprovalRequest): Promise<void> => {
    if (!webhookUrl) return;
    const text = `New approval needed: ${slackSafe(r.workflow, 80)} → ${slackSafe(r.recipient, 200)}\n${publicUrl}/r/${r.id}`;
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
