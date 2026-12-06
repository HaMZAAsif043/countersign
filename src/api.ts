import { Hono } from 'hono';
import type { AppDeps } from './app.js';
import { SupersedeError, ConsumeError, type ApprovalRequest } from './store.js';

const MAX_TEXT = 100_000;

function toJson(r: ApprovalRequest) {
  return {
    id: r.id,
    workflow: r.workflow,
    status: r.status,
    content_hash: r.contentHash,
    created_at: r.createdAt,
    expires_at: r.expiresAt,
    decided_by: r.decidedBy,
    decided_at: r.decidedAt,
    reason: r.reason,
    supersedes: r.supersedes,
    consumed_at: r.consumedAt,
  };
}

/** Default: an approval must be spent within 24 hours of the decision. */
const DEFAULT_MAX_AGE = 24 * 3600;

export function apiRoutes({ store, config, notify }: AppDeps) {
  const api = new Hono<{ Variables: { workflow: string } }>();

  api.use('*', async (c, next) => {
    const h = c.req.header('Authorization') ?? '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : '';
    const workflow = config.workflowTokens.get(token);
    if (!workflow) return c.json({ error: 'unauthorized' }, 401);
    c.set('workflow', workflow);
    await next();
  });

  api.post('/requests', async c => {
    let input: Record<string, unknown>;
    try { input = await c.req.json(); } catch { return c.json({ error: 'body must be JSON' }, 400); }
    const { recipient, subject = '', body, expires_in = 3600, supersedes } = input;
    const bad =
      typeof recipient !== 'string' || !recipient.trim() ||
      typeof body !== 'string' || !body.trim() ||
      typeof subject !== 'string' ||
      [recipient, subject, body].some(v => typeof v === 'string' && v.length > MAX_TEXT) ||
      typeof expires_in !== 'number' || !(expires_in > 0) || expires_in > 30 * 24 * 3600 ||
      (supersedes !== undefined && typeof supersedes !== 'string');
    if (bad) {
      return c.json({ error: 'need recipient and body (strings), optional subject, expires_in seconds (1..2592000), supersedes id' }, 400);
    }
    let r: ApprovalRequest;
    try {
      r = store.create({
        workflow: c.get('workflow'),
        recipient: recipient as string,
        subject: subject as string,
        body: body as string,
        expiresInSeconds: expires_in as number,
        supersedes: supersedes as string | undefined,
      });
    } catch (err) {
      if (err instanceof SupersedeError) return c.json({ error: err.message }, 409);
      throw err;
    }
    notify(r).catch(err => console.error('notify failed:', err));
    return c.json(toJson(r), 201);
  });

  api.get('/requests/:id', c => {
    const r = store.get(c.req.param('id'));
    if (!r || r.workflow !== c.get('workflow')) return c.json({ error: 'not found' }, 404);
    return c.json(toJson(r));
  });

  api.post('/requests/:id/consume', async c => {
    const existing = store.get(c.req.param('id'));
    if (!existing || existing.workflow !== c.get('workflow')) return c.json({ error: 'not found' }, 404);
    let input: Record<string, unknown> = {};
    try { input = await c.req.json(); } catch { /* validated below */ }
    const { content_hash, max_age = DEFAULT_MAX_AGE } = input;
    if (typeof content_hash !== 'string' || typeof max_age !== 'number' || !(max_age > 0)) {
      return c.json({ error: 'need content_hash (string), optional max_age seconds' }, 400);
    }
    try {
      return c.json(toJson(store.consume(existing.id, c.get('workflow'), content_hash, max_age)));
    } catch (err) {
      if (err instanceof ConsumeError) return c.json({ error: err.message }, 409);
      throw err;
    }
  });

  api.all('*', c => c.json({ error: 'not found' }, 404));

  return api;
}
