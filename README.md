# Countersign

**An open-source approval inbox for AI agents.** Your agent submits the exact message it wants to send.
A teammate gets a Slack ping, opens one inbox, and approves or rejects it. Your code sends only the
unchanged draft that was approved.

> Status: weekend prototype. Self-hosted, one process, SQLite. Feedback very welcome.

## What it does, and what it doesn't

- **One queue across workflows.** Support replies, refunds, outreach: reviewers see everything waiting in one place.
- **Approval is bound to the exact content.** Each request stores a SHA-256 hash of recipient + subject + body.
  Edit one character and it needs a new approval.
- **Who and when are recorded** for every decision. Requests nobody answers **expire automatically**.

**Countersign records decisions. Your workflow enforces them.** It does not intercept or block outgoing
email or API calls. Call `consumeApproval()` right before you send: it checks the exact draft and spends the approval.
An approval is a **single-use authorization**: it can be spent once, so a retry or a crash-and-rerun can't use it to send twice.
Spending it and sending are separate steps. If your workflow crashes after `consumeApproval()` but before the send, the approval is
used up and nothing went out: request a new approval. Countersign doesn't guarantee delivery; your sending code owns that.
If you skip `consumeApproval()`, nothing stops the send.

## Quick start (5 minutes)

Requires Node 24+.

```bash
npm install
WORKFLOW_TOKENS="support:demo-support" REVIEWER_TOKENS="Sara:demo-sara" npm start
```

The server prints a login link for each reviewer. Open Sara's link in a browser.

In a second terminal, run the demo agent:

```bash
COUNTERSIGN_URL=http://localhost:8787 COUNTERSIGN_TOKEN=demo-support npm run demo
```

It drafts a customer reply and waits. Approve it in the inbox and the demo prints `SENT`. Reject it and it prints `NOT SENT`.

On Windows PowerShell, set variables first: `$env:WORKFLOW_TOKENS="support:demo-support"; $env:REVIEWER_TOKENS="Sara:demo-sara"; npm start`.

## Use it from your agent

```ts
import { requestApproval, consumeApproval } from './src/client.js';

const draft = { recipient: 'ana@example.com', subject: 'Re: refund', body: 'Hi Ana, ...' };
const decision = await requestApproval({ baseUrl: 'http://localhost:8787', token: 'demo-support', draft });

await consumeApproval({ baseUrl: 'http://localhost:8787', token: 'demo-support', decision, draft });
// ^ throws unless this exact draft was approved, not yet used, and approved within the last 24 hours (maxAgeSeconds)
await sendEmail(draft);
```

Edited the draft while it is still pending? Pass `supersedes: <old id>` so the old request is closed and the reviewer sees the new one (only pending requests of the same workflow can be superseded; otherwise 409).

Agent restarted while waiting? `waitForDecision({ baseUrl, token, id })` resumes by id. Polling rides out network blips and 5xx errors for up to 10 minutes.

## Configuration

| Variable | Meaning | Default |
|---|---|---|
| `WORKFLOW_TOKENS` | `name:token` pairs, comma-separated. Each workflow calls the API with its token. | required |
| `REVIEWER_TOKENS` | `Name:token` pairs. Each reviewer gets a login link. | required |
| `SLACK_WEBHOOK_URL` | Slack incoming-webhook URL for "new approval needed" messages. | off |
| `PUBLIC_URL` | Address reviewers use to reach the inbox (used in links). | `http://localhost:PORT` |
| `PORT` | HTTP port. | `8787` |
| `DB_PATH` | SQLite file. | `./countersign.db` |

Use long random tokens in anything beyond local testing, and put the inbox behind HTTPS.

## API

All calls use `Authorization: Bearer <workflow token>`.

`POST /api/requests`: `{ recipient, subject?, body, expires_in? (seconds, default 3600), supersedes? }`
returns `201 { id, status, content_hash, expires_at, ... }`

`GET /api/requests/:id`: returns `{ id, status, content_hash, decided_by, decided_at, reason, ... }`
(a workflow can only read its own requests)

`POST /api/requests/:id/consume`: `{ content_hash, max_age? (seconds, default 86400) }`
spends an approval on one send. `200` the first time; `409` if already used, not approved, stale or the hash differs.

Statuses: `pending`, `approved`, `rejected`, `expired`, `superseded`.

## Development

```bash
npm test         # vitest
npm run typecheck
```

## Roadmap (not built yet, on purpose)

Hosted version, Slack buttons, mobile app, approval rules ("refunds over $100 need two approvers"),
SDKs for Python and popular agent frameworks. Tell us which one you'd use.

## Licence

MIT
