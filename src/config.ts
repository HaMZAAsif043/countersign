export type Config = {
  port: number;
  dbPath: string;
  publicUrl: string;
  /** token → workflow name */
  workflowTokens: Map<string, string>;
  /** token → reviewer name */
  reviewerTokens: Map<string, string>;
  slackWebhookUrl?: string;
};

/** Parses "name:token,name:token" into a token → name map. */
export function parseTokens(s: string | undefined): Map<string, string> {
  const m = new Map<string, string>();
  for (const part of (s ?? '').split(',')) {
    const i = part.indexOf(':');
    if (i < 1) continue;
    const name = part.slice(0, i).trim();
    const token = part.slice(i + 1).trim();
    if (name && token) m.set(token, name);
  }
  return m;
}

export function loadConfig(env: Record<string, string | undefined>): Config {
  const port = Number(env.PORT ?? 8787);
  return {
    port,
    dbPath: env.DB_PATH ?? './countersign.db',
    publicUrl: (env.PUBLIC_URL ?? `http://localhost:${port}`).replace(/\/$/, ''),
    workflowTokens: parseTokens(env.WORKFLOW_TOKENS),
    reviewerTokens: parseTokens(env.REVIEWER_TOKENS),
    slackWebhookUrl: env.SLACK_WEBHOOK_URL || undefined,
  };
}
