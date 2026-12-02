import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export interface StoredConfig {
  apiKey?: string;
  baseUrl?: string;
}

export function configPath(): string {
  const root =
    process.env.XDG_CONFIG_HOME?.trim() || join(homedir(), '.config');
  return join(root, 'cleanfetch', 'config.json');
}

export function readStoredConfig(path = configPath()): StoredConfig {
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as StoredConfig;
  } catch {
    return {};
  }
}

export function saveStoredConfig(
  next: StoredConfig,
  path = configPath()
): string {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
  try {
    chmodSync(path, 0o600);
  } catch {
    // Windows ignores POSIX modes; the file still lives under the user profile.
  }
  return path;
}

export function resolveApiKey(
  explicit: string | undefined,
  path = configPath()
): string {
  return (
    explicit?.trim() ||
    process.env.CLEANFETCH_API_KEY?.trim() ||
    readStoredConfig(path).apiKey?.trim() ||
    ''
  );
}

export function resolveBaseUrl(
  explicit: string | undefined,
  path = configPath()
): string {
  return (
    explicit?.trim() ||
    process.env.CLEANFETCH_BASE_URL?.trim() ||
    readStoredConfig(path).baseUrl?.trim() ||
    'https://api.cleanfetch.dev'
  ).replace(/\/+$/, '');
}
