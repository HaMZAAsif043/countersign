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

describe('slack escaping', () => {
  it('escapes Slack control characters and truncates the recipient', async () => {
    const evil = createStore(':memory:').create({
      workflow: 'support', recipient: 'x <!channel> <https://evil.example|Open> & ' + 'a'.repeat(500),
      subject: '', body: 'Hi', expiresInSeconds: 60,
    });
    const fetchFn = vi.fn(async () => new Response('ok', { status: 200 }));
    await makeSlackNotifier('https://hooks.slack.test/x', 'http://h', fetchFn)(evil);
    const text: string = JSON.parse((fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).text;
    expect(text).not.toContain('<!channel>');
    expect(text).toContain('&lt;!channel&gt;');
    expect(text).toContain('&amp;');
    expect(text.split('\n')[0].length).toBeLessThan(300);
  });
});
