import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

import { endpointUrl, parseCallArgs } from './args.js';
import {
  configPath,
  readStoredConfig,
  resolveApiKey,
  resolveBaseUrl,
  saveStoredConfig,
} from './config.js';

export interface CliIo {
  out: (line: string) => void;
  err: (line: string) => void;
  prompt: (question: string) => Promise<string>;
}

export type FetchLike = (
  input: string,
  init?: RequestInit
) => Promise<Response>;

const defaultIo: CliIo = {
  out: (line) => stdout.write(`${line}\n`),
  err: (line) => process.stderr.write(`${line}\n`),
  prompt: async (question) => {
    const rl = createInterface({ input: stdin, output: stdout });
    try {
      return await rl.question(question);
    } finally {
      rl.close();
    }
  },
};

const USAGE = `cleanfetch — public web data in one call

Usage:
  cleanfetch auth [cf_live_...]        Save an API key (prompts when omitted)
  cleanfetch whoami [--json]           Show the account behind the key
  cleanfetch balance [--json]          Show remaining credits
  cleanfetch search <query>            Search the catalog (free)
          [--platform <id>] [--limit <n>] [--json]
  cleanfetch call <endpoint> [opts]    Call any endpoint
          [--param k=v]... [--json '<obj>'] [--method GET|POST] [--raw]

Environment:
  CLEANFETCH_API_KEY    Key override; wins over the saved config
  CLEANFETCH_BASE_URL   API origin, default https://api.cleanfetch.dev

Create a free key at https://cleanfetch.dev/settings/apikeys
Docs: https://cleanfetch.dev/docs/cli-and-agents`;

function flag(argv: readonly string[], name: string): string | undefined {
  const at = argv.indexOf(name);
  if (at >= 0) return argv[at + 1];
  const prefixed = argv.find((arg) => arg.startsWith(`${name}=`));
  return prefixed ? prefixed.slice(name.length + 1) : undefined;
}

function has(argv: readonly string[], name: string): boolean {
  return argv.includes(name);
}

async function errorText(response: Response): Promise<string> {
  const text = await response.text();
  try {
    const payload = JSON.parse(text) as {
      error?: { code?: string; message?: string };
    };
    if (payload.error?.message) {
      return `${payload.error.code ?? 'error'}: ${payload.error.message}`;
    }
  } catch {
    // Not JSON; return the raw body below.
  }
  return text || `HTTP ${response.status}`;
}

function pretty(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

export async function runCli(
  argv: readonly string[],
  io: CliIo = defaultIo,
  fetchImpl: FetchLike = fetch
): Promise<number> {
  const [command, ...rest] = argv;
  if (!command || command === 'help' || command === '--help' || command === '-h') {
    io.out(USAGE);
    return 0;
  }

  if (command === 'auth') {
    const explicit = rest.find((arg) => !arg.startsWith('-'));
    const key = explicit?.trim() || (await io.prompt('Paste your CleanFetch API key: ')).trim();
    if (!key) {
      io.err('No key saved.');
      return 1;
    }
    if (!key.startsWith('cf_')) {
      io.err('That does not look like a CleanFetch key (expected cf_...).');
      return 1;
    }
    const stored = readStoredConfig();
    const path = saveStoredConfig({ ...stored, apiKey: key });
    io.out(`Saved ${key.slice(0, 10)}… to ${path}`);
    return 0;
  }

  const json = has(rest, '--json');
  const apiKey = resolveApiKey(flag(rest, '--api-key'));
  if (!apiKey) {
    io.err('No API key. Run `cleanfetch auth`, set CLEANFETCH_API_KEY, or visit https://cleanfetch.dev/settings/apikeys');
    return 1;
  }
  const baseUrl = resolveBaseUrl(flag(rest, '--base-url'));

  if (command === 'whoami' || command === 'balance') {
    const response = await fetchImpl(`${baseUrl}/v1/${command}`, {
      headers: { 'x-api-key': apiKey },
    });
    if (!response.ok) {
      io.err(await errorText(response));
      return 1;
    }
    const payload = (await response.json()) as {
      data?: { userId?: string; paid?: boolean; credits?: number; balance?: number };
    };
    if (json) {
      io.out(pretty(payload));
      return 0;
    }
    if (command === 'whoami') {
      io.out(`Account: ${payload.data?.userId ?? 'unknown'}`);
      io.out(`Plan:    ${payload.data?.paid ? 'paid' : 'free'}`);
      io.out(`Credits: ${payload.data?.balance ?? payload.data?.credits ?? 0}`);
    } else {
      io.out(`Credits: ${payload.data?.credits ?? 0}`);
    }
    return 0;
  }

  if (command === 'search') {
    const query = rest
      .filter(
        (arg) =>
          !arg.startsWith('-') &&
          arg !== flag(rest, '--platform') &&
          arg !== flag(rest, '--limit')
      )
      .join(' ')
      .trim();
    if (!query) {
      io.err('Usage: cleanfetch search <query> [--platform <id>] [--limit <n>]');
      return 1;
    }
    const body = {
      query,
      platform: flag(rest, '--platform'),
      limit: Number(flag(rest, '--limit') ?? 10),
    };
    const response = await fetchImpl(`${baseUrl}/v1/ask`, {
      method: 'POST',
      headers: { 'x-api-key': apiKey, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      io.err(await errorText(response));
      return 1;
    }
    const payload = (await response.json()) as {
      data?: {
        count?: number;
        results?: {
          id: string;
          title: string;
          path: string;
          credits: number;
          availability: string;
          requiredParams: string[];
        }[];
      };
    };
    if (json) {
      io.out(pretty(payload));
      return 0;
    }
    const results = payload.data?.results ?? [];
    if (results.length === 0) {
      io.out('No matching endpoints.');
      return 0;
    }
    for (const row of results) {
      const params = row.requiredParams.length
        ? `  params: ${row.requiredParams.join(', ')}`
        : '';
      io.out(
        `${row.availability === 'live' ? '●' : '○'} ${row.id}  ${row.credits}cr${params}`
      );
    }
    io.out(
      `${results.length} of ${payload.data?.count ?? results.length} matches · https://cleanfetch.dev/docs/platform`
    );
    return 0;
  }

  if (command === 'call') {
    const options = parseCallArgs(rest);
    if (!options.endpoint) {
      io.err('Usage: cleanfetch call <endpoint> [--param k=v] [--json <obj>] [--raw]');
      return 1;
    }
    const url = endpointUrl(baseUrl, options.endpoint, options.params);
    const response = await fetchImpl(url, {
      method: options.method,
      headers: {
        'x-api-key': apiKey,
        ...(options.method === 'POST'
          ? { 'content-type': 'application/json' }
          : {}),
      },
      ...(options.method === 'POST'
        ? { body: JSON.stringify(options.body) }
        : {}),
    });
    const text = await response.text();
    if (!response.ok) {
      io.err(text || `HTTP ${response.status}`);
      return 1;
    }
    if (options.raw) {
      io.out(text);
      return 0;
    }
    try {
      io.out(pretty(JSON.parse(text)));
    } catch {
      io.out(text);
    }
    return 0;
  }

  io.err(`Unknown command: ${command}\n\n${USAGE}`);
  return 1;
}

export { configPath };
