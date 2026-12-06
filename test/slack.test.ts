import { describe, it, expect, vi } from 'vitest';
import { makeSlackNotifier } from '../src/slack.js';
import { createStore } from '../src/store.js';

const r = createStore(':memory:').create({
  workflow: 'support', recipient: 'ana@example.com', subject: 'Re: refund', body: 'Hi', expiresInSeconds: 60,
});

describe('slack notifier', () => {
  it('posts the exact message to the webhook', async () => {
    const fetchFn = vi.fn(async () => new Response('ok', { status: 200 }));
    await makeSlackNotifier('https://hooks.slack.test/x', 'http://localhost:8787', fetchFn)(r);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://hooks.slack.test/x');
    expect(JSON.parse(init.body as string)).toEqual({
      text: `New approval needed: support → ana@example.com\nhttp://localhost:8787/r/${r.id}`,
    });
  });

  it('never rejects when Slack fails', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(makeSlackNotifier('https://x', 'http://h', async () => { throw new Error('down'); })(r)).resolves.toBeUndefined();
    await expect(makeSlackNotifier('https://x', 'http://h', async () => new Response('no', { status: 500 }))(r)).resolves.toBeUndefined();
    expect(err).toHaveBeenCalledTimes(2);
    err.mockRestore();
  });

  it('does nothing without a webhook URL', async () => {
    const fetchFn = vi.fn();
    await makeSlackNotifier(undefined, 'http://h', fetchFn)(r);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
