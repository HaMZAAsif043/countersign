import { Hono } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { csrf } from 'hono/csrf';
import type { AppDeps } from './app.js';
import { ConflictError, type ApprovalRequest } from './store.js';

const COOKIE = 'cs_reviewer';

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
}
const e = escapeHtml;

const CSS = `
:root{color-scheme:light dark;--bg:light-dark(#f6f8fa,#0d1117);--card:light-dark(#fff,#161b22);--ink:light-dark(#1f2328,#e6edf3);
--soft:light-dark(#59636e,#9198a1);--line:light-dark(#d1d9e0,#30363d);--ok:#1a7f37;--no:#cf222e;--accent:#0969da}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif}
header{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 20px;border-bottom:1px solid var(--line);background:var(--card)}
header a{font-weight:700;text-decoration:none;color:inherit}main{max-width:860px;margin:0 auto;padding:20px}
h1{font-size:24px;margin:8px 0 16px}h2{font-size:18px;margin:28px 0 10px}
.item{display:block;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 16px;margin-bottom:10px;color:inherit;text-decoration:none}
.item:hover{border-color:var(--accent)}.meta{color:var(--soft);font-size:14px}
.pill{display:inline-block;font-size:13px;font-weight:600;padding:2px 10px;border-radius:999px;border:1px solid var(--line)}
.pending{color:var(--accent)}.approved{color:var(--ok)}.rejected{color:var(--no)}.expired,.superseded{color:var(--soft)}
dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 16px;margin:0 0 16px}dt{color:var(--soft)}dd{margin:0;overflow-wrap:anywhere}
pre{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:16px;font:15px/1.55 ui-monospace,monospace}
.actions{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin-top:16px}
button{min-height:44px;padding:0 20px;border-radius:8px;border:1px solid var(--line);font:600 16px system-ui;cursor:pointer;background:var(--card);color:var(--ink)}
.approve{background:var(--ok);color:#fff;border-color:var(--ok)}.reject{color:var(--no);border-color:var(--no)}
input{min-height:44px;padding:8px 12px;font:16px system-ui;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--ink);width:min(320px,100%)}
.note{color:var(--soft);font-size:14px;margin-top:20px}.empty{color:var(--soft)}`;

function page(title: string, body: string, reviewer?: string) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(title)} · Countersign</title><style>${CSS}</style></head><body>
<header><a href="/">Countersign</a>${reviewer ? `<span class="meta">Signed in as ${e(reviewer)}</span>` : ''}</header>
<main>${body}</main></body></html>`;
}

const pill = (r: ApprovalRequest) => `<span class="pill ${r.status}">${r.status}</span>`;

function listItem(r: ApprovalRequest) {
  return `<a class="item" href="/r/${e(r.id)}"><div>${pill(r)} <strong>${e(r.workflow)}</strong> → ${e(r.recipient)}</div>
<div class="meta">${e(r.subject || '(no subject)')} · ${r.status === 'pending' ? `expires ${e(r.expiresAt)}` : e(r.decidedBy ? `${r.decidedBy}, ${r.decidedAt}` : r.status)}</div></a>`;
}

export function inboxRoutes({ store, config }: AppDeps) {
  const inbox = new Hono<{ Variables: { reviewer: string } }>();

  inbox.use('*', async (c, next) => {
    await next();
    c.header('X-Frame-Options', 'DENY');
    c.header('Content-Security-Policy', "frame-ancestors 'none'");
  });

  inbox.get('/login', c => {
    const token = c.req.query('token') ?? '';
    if (!config.reviewerTokens.has(token)) return c.html(page('Not signed in', '<h1>That login link is not valid.</h1>'), 401);
    setCookie(c, COOKIE, token, { httpOnly: true, sameSite: 'Lax', path: '/', maxAge: 60 * 60 * 24 * 30 });
    return c.redirect('/', 302);
  });

  inbox.use('*', async (c, next) => {
    const reviewer = config.reviewerTokens.get(getCookie(c, COOKIE) ?? '');
    if (!reviewer) return c.html(page('Not signed in', '<h1>Not signed in</h1><p>Open the login link your admin gave you.</p>'), 401);
    c.set('reviewer', reviewer);
    await next();
  });
  inbox.use('*', csrf());

  inbox.get('/', c => {
    const all = store.list();
    const pending = all.filter(r => r.status === 'pending');
    const history = all.filter(r => r.status !== 'pending').slice(0, 50);
    return c.html(page('Inbox', `<h1>Waiting for approval (${pending.length})</h1>
${pending.map(listItem).join('') || '<p class="empty">Nothing waiting. New requests also arrive in Slack.</p>'}
<h2>History</h2>${history.map(listItem).join('') || '<p class="empty">No decisions yet.</p>'}`, c.get('reviewer')));
  });

  inbox.get('/r/:id', c => {
    const r = store.get(c.req.param('id'));
    if (!r) return c.html(page('Not found', '<h1>Request not found</h1>'), 404);
    const actions = r.status === 'pending'
      ? `<div class="actions"><form method="post" action="/r/${e(r.id)}/approve"><button class="approve">Approve exactly this</button></form>
<form method="post" action="/r/${e(r.id)}/reject"><input name="reason" placeholder="Reason (optional)" aria-label="Reason for rejecting">
<button class="reject">Reject</button></form></div>`
      : `<p>${pill(r)} ${r.decidedBy ? `by <strong>${e(r.decidedBy)}</strong> at ${e(r.decidedAt!)}` : ''}${r.reason ? ` · Reason: ${e(r.reason)}` : ''}${r.consumedAt ? ` · Sent at ${e(r.consumedAt)}` : ''}</p>`;
    return c.html(page('Request', `<h1>${e(r.subject || 'Message for approval')}</h1>
<dl><dt>Workflow</dt><dd>${e(r.workflow)}</dd><dt>To</dt><dd>${e(r.recipient)}</dd><dt>Status</dt><dd>${pill(r)}</dd>
<dt>Expires</dt><dd>${e(r.expiresAt)}</dd><dt>Content hash</dt><dd><code>${e(r.contentHash.slice(0, 12))}</code></dd>
${r.supersedes ? `<dt>Replaces</dt><dd><a href="/r/${e(r.supersedes)}">earlier draft</a></dd>` : ''}</dl>
<pre>${e(r.body)}</pre>${actions}
<p class="note">Approving records your decision for this exact recipient and text. The workflow must check it before sending; any edit needs a new approval.</p>`, c.get('reviewer')));
  });

  const decide = (decision: 'approved' | 'rejected') => async (c: any) => {
    const id = c.req.param('id');
    const form = await c.req.parseBody();
    const reason = typeof form.reason === 'string' && form.reason.trim() ? form.reason.trim().slice(0, 1000) : undefined;
    try {
      store.decide(id, decision, c.get('reviewer'), reason);
    } catch (err) {
      if (err instanceof ConflictError) {
        return c.html(page('Too late', `<h1>This request is no longer pending (${e(err.status)})</h1><p><a href="/r/${e(id)}">See its status</a></p>`), 409);
      }
      return c.html(page('Not found', '<h1>Request not found</h1>'), 404);
    }
    return c.redirect(`/r/${id}`, 302);
  };
  inbox.post('/r/:id/approve', decide('approved'));
  inbox.post('/r/:id/reject', decide('rejected'));

  return inbox;
}
