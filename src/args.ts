export interface CallOptions {
  endpoint: string;
  params: Record<string, string>;
  body: Record<string, unknown>;
  method?: 'GET' | 'POST';
  raw: boolean;
}

/**
 * Parse `cleanfetch call` arguments.
 *
 * `--param k=v` repeats. `--json '<obj>'` adds body fields and implies POST
 * unless `--method` says otherwise. Everything after `--` is left alone.
 */
export function parseCallArgs(argv: readonly string[]): CallOptions {
  const options: CallOptions = {
    endpoint: '',
    params: {},
    body: {},
    raw: false,
  };
  const rest: string[] = [];

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--raw') {
      options.raw = true;
      continue;
    }
    if (arg === '--param' || arg === '-p') {
      const pair = argv[index + 1] ?? '';
      const at = pair.indexOf('=');
      if (at > 0) options.params[pair.slice(0, at)] = pair.slice(at + 1);
      index += 1;
      continue;
    }
    if (arg.startsWith('--param=')) {
      const pair = arg.slice('--param='.length);
      const at = pair.indexOf('=');
      if (at > 0) options.params[pair.slice(0, at)] = pair.slice(at + 1);
      continue;
    }
    if (arg === '--json') {
      const parsed = JSON.parse(argv[index + 1] ?? '{}') as Record<
        string,
        unknown
      >;
      options.body = { ...options.body, ...parsed };
      index += 1;
      continue;
    }
    if (arg.startsWith('--json=')) {
      const parsed = JSON.parse(arg.slice('--json='.length)) as Record<
        string,
        unknown
      >;
      options.body = { ...options.body, ...parsed };
      continue;
    }
    if (arg === '--method') {
      const value = (argv[index + 1] ?? '').toUpperCase();
      if (value === 'GET' || value === 'POST') options.method = value;
      index += 1;
      continue;
    }
    if (arg.startsWith('--method=')) {
      const value = arg.slice('--method='.length).toUpperCase();
      if (value === 'GET' || value === 'POST') options.method = value;
      continue;
    }
    if (!options.endpoint && !arg.startsWith('-')) {
      options.endpoint = arg;
      continue;
    }
    rest.push(arg);
  }

  options.method ??= Object.keys(options.body).length > 0 ? 'POST' : 'GET';
  if (!options.endpoint && rest.length > 0) options.endpoint = rest[0];
  return options;
}

/** Turn `hackernews/top` or `/v1/hackernews/top` into an absolute API URL. */
export function endpointUrl(
  baseUrl: string,
  reference: string,
  params: Record<string, string>
): string {
  const clean = reference.trim();
  const path = clean.startsWith('/')
    ? clean
    : `/v1/${clean.replace(/^v1\//, '')}`;
  const url = new URL(`${baseUrl.replace(/\/+$/, '')}${path}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}
