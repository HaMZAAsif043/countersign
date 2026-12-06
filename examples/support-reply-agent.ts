/**
 * Demo: a support agent drafts a reply, asks a human to approve the exact text,
 * and only "sends" it (prints SENT) if that unchanged draft was approved.
 *
 *   COUNTERSIGN_URL=http://localhost:8787 COUNTERSIGN_TOKEN=demo-support npm run demo
 */
import { requestApproval, consumeApproval, NotApprovedError, type Draft } from '../src/client.js';

const baseUrl = process.env.COUNTERSIGN_URL ?? 'http://localhost:8787';
const token = process.env.COUNTERSIGN_TOKEN ?? 'demo-support';

const incoming = {
  from: 'ana@example.com',
  subject: 'Refund for order #4821?',
  text: 'Hi, my order arrived damaged. Can I get a refund?',
};

// In a real agent this draft comes from an LLM. A canned draft keeps the demo free and offline.
function draftReply(msg: typeof incoming): Draft {
  return {
    recipient: msg.from,
    subject: `Re: ${msg.subject}`,
    body: [
      'Hi Ana,',
      '',
      "I'm sorry your order arrived damaged. I've started a full refund for order #4821;",
      'you should see it on your card within 5 working days. No need to send the item back.',
      '',
      'Best,',
      'The Support Team',
    ].join('\n'),
  };
}

async function send(d: Draft) {
  console.log(`\nSENT to ${d.recipient}: "${d.subject}"`);
}

const draft = draftReply(incoming);
console.log(`Drafted a reply to ${draft.recipient}. Asking for approval...`);

const decision = await requestApproval({
  baseUrl,
  token,
  draft,
  expiresIn: 15 * 60,
  onCreated: ({ inboxUrl }) => console.log(`Waiting for a reviewer: ${inboxUrl}`),
});

try {
  // The workflow enforces the decision: spend the approval right before sending (works once).
  await consumeApproval({ baseUrl, token, decision, draft });
  console.log(`Approved by ${decision.decidedBy} at ${decision.decidedAt}`);
  await send(draft);
} catch (err) {
  if (!(err instanceof NotApprovedError)) throw err;
  console.log(`NOT SENT: ${err.message}${decision.reason ? ` (reason: ${decision.reason})` : ''}`);
  process.exitCode = 2;
}
