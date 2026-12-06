import { createStore } from '../src/store.js';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import type { ApprovalRequest } from '../src/store.js';

export function setup(now?: () => Date) {
  const store = createStore(':memory:', now);
  const config = loadConfig({
    WORKFLOW_TOKENS: 'support:wf-support,billing:wf-billing',
    REVIEWER_TOKENS: 'Sara:rv-sara',
  });
  const notified: ApprovalRequest[] = [];
  const app = createApp({ store, config, notify: async r => { notified.push(r); } });
  return { store, config, app, notified };
}

export const auth = (t: string) => ({ Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' });
