import { serve } from '@hono/node-server';
import { loadConfig } from './config.js';
import { createStore } from './store.js';
import { makeSlackNotifier } from './slack.js';
import { createApp } from './app.js';

const config = loadConfig(process.env);
if (config.workflowTokens.size === 0 || config.reviewerTokens.size === 0) {
  console.error('Set WORKFLOW_TOKENS (e.g. support:some-secret) and REVIEWER_TOKENS (e.g. Sara:another-secret).');
  process.exit(1);
}

const store = createStore(config.dbPath);
const notify = makeSlackNotifier(config.slackWebhookUrl, config.publicUrl);
const app = createApp({ store, config, notify });

setInterval(() => store.expireOverdue(), 30_000).unref();

serve({ fetch: app.fetch, port: config.port }, () => {
  console.log(`Countersign running at ${config.publicUrl}`);
  for (const [token, name] of config.reviewerTokens) {
    console.log(`  Login link for ${name}: ${config.publicUrl}/login?token=${encodeURIComponent(token)}`);
  }
  if (!config.slackWebhookUrl) console.log('  (SLACK_WEBHOOK_URL not set: Slack notifications are off)');
});
