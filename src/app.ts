import { Hono } from 'hono';
import type { Config } from './config.js';
import type { ApprovalRequest, Store } from './store.js';
import { apiRoutes } from './api.js';
import { inboxRoutes } from './inbox.js';

export type AppDeps = {
  store: Store;
  config: Config;
  notify: (r: ApprovalRequest) => Promise<void>;
};

export function createApp(deps: AppDeps) {
  const app = new Hono();
  app.route('/api', apiRoutes(deps));
  app.route('/', inboxRoutes(deps));
  return app;
}
