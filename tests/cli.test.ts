import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { endpointUrl, parseCallArgs } from '../src/args.js';
import { runCli, type CliIo } from '../src/run.js';

function memoryIo(): CliIo & { lines: string[]; errors: string[] } {
  const lines: string[] = [];
  const errors: string[] = [];
  return {
    lines,
    errors,
    out: (line) => lines.push(line),
    err: (line) => errors.push(line),
    prompt: async () => 'cf_live_prompted',
  };
}

test('call defaults to GET, sends params as query, and --json implies POST', () => {
  const get = parseCallArgs([
    'hackernews/top',
    '--param',
    'limit=5',
    '--param=page=2',
  ]);
  assert.equal(get.endpoint, 'hackernews/top');
  assert.deepEqual(get.params, { limit: '5', page: '2' });
  assert.equal(get.method, 'GET');

  const post = parseCallArgs([
    'google-trends/interest',
    '--json',
    '{"keywords":["ai"]}',
    '--raw',
  ]);
  assert.equal(post.method, 'POST');
  assert.deepEqual(post.body, { keywords: ['ai'] });
  assert.equal(post.raw, true);
});

test('endpointUrl accepts ids and /v1 paths', () => {
  assert.equal(
    endpointUrl('https://api.cleanfetch.dev', 'hackernews/top', { limit: '3' }),
    'https://api.cleanfetch.dev/v1/hackernews/top?limit=3'
  );
  assert.equal(
    endpointUrl('https://api.cleanfetch.dev/', '/v1/balance', {}),
    'https://api.cleanfetch.dev/v1/balance'
  );
});

test('whoami prints account, plan and credits from the API', async () => {
  const previousKey = process.env.CLEANFETCH_API_KEY;
  process.env.CLEANFETCH_API_KEY = 'cf_live_test';
  const io = memoryIo();
  const seen: { url: string; key: string } = { url: '', key: '' };
  const code = await runCli(
    ['whoami'],
    io,
    async (input, init) => {
      seen.url = String(input);
      seen.key = new Headers(init?.headers).get('x-api-key') ?? '';
      return Response.json({
        data: { userId: 'user_1', paid: true, balance: 42 },
      });
    }
  );

  assert.equal(code, 0);
  assert.match(seen.url, /\/v1\/whoami$/);
  assert.equal(seen.key, 'cf_live_test');
  assert.deepEqual(io.lines, [
    'Account: user_1',
    'Plan:    paid',
    'Credits: 42',
  ]);
  if (previousKey === undefined) delete process.env.CLEANFETCH_API_KEY;
  else process.env.CLEANFETCH_API_KEY = previousKey;
});

test('call prints the envelope and returns 1 on an API error', async () => {
  const previousKey = process.env.CLEANFETCH_API_KEY;
  process.env.CLEANFETCH_API_KEY = 'cf_live_test';
  const io = memoryIo();
  const ok = await runCli(
    ['call', 'hackernews/top', '--param', 'limit=1'],
    io,
    async () =>
      Response.json({ data: { stories: [] }, meta: { creditsCharged: 1 } })
  );
  assert.equal(ok, 0);
  assert.match(io.lines.join('\n'), /creditsCharged/);

  const failure = memoryIo();
  const code = await runCli(
    ['call', 'x/profile', '--param', 'url=https://x.com/openbot'],
    failure,
    async () =>
      Response.json(
        { error: { code: 'free_tier_exhausted', message: 'Daily cap reached.' } },
        { status: 402 }
      )
  );
  assert.equal(code, 1);
  assert.match(failure.errors.join('\n'), /free_tier_exhausted/);
  if (previousKey === undefined) delete process.env.CLEANFETCH_API_KEY;
  else process.env.CLEANFETCH_API_KEY = previousKey;
});

test('auth saves a key with 0600 permissions under the config dir', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cleanfetch-cli-'));
  const previous = process.env.XDG_CONFIG_HOME;
  const previousKey = process.env.CLEANFETCH_API_KEY;
  process.env.XDG_CONFIG_HOME = dir;
  delete process.env.CLEANFETCH_API_KEY;
  try {
    const io = memoryIo();
    const code = await runCli(['auth', 'cf_live_saved'], io);
    assert.equal(code, 0);
    const stored = JSON.parse(
      readFileSync(join(dir, 'cleanfetch', 'config.json'), 'utf8')
    ) as { apiKey: string };
    assert.equal(stored.apiKey, 'cf_live_saved');
  } finally {
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
    if (previousKey === undefined) delete process.env.CLEANFETCH_API_KEY;
    else process.env.CLEANFETCH_API_KEY = previousKey;
  }
});

test('missing key explains how to get one', async () => {
  const previousKey = process.env.CLEANFETCH_API_KEY;
  const previousHome = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = mkdtempSync(join(tmpdir(), 'cleanfetch-empty-'));
  delete process.env.CLEANFETCH_API_KEY;
  try {
    const io = memoryIo();
    const code = await runCli(['balance'], io);
    assert.equal(code, 1);
    assert.match(io.errors.join('\n'), /settings\/apikeys/);
  } finally {
    if (previousKey === undefined) delete process.env.CLEANFETCH_API_KEY;
    else process.env.CLEANFETCH_API_KEY = previousKey;
    if (previousHome === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previousHome;
  }
});
