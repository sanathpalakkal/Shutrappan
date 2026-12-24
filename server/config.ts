import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Role } from '../shared/types.js';
import { loadCloud, type CloudConfig } from './cloud.js';

export interface ServerConfig {
  port: number;
  host: string;
  dataDir: string;
  /** Built site to serve, public/ by default. */
  webRoot?: string;
  sessionSecret: string;
  publicUrl?: string;
  secureCookies: boolean;
  dev: boolean;
  serverless?: boolean;
  accessCodes?: Partial<Record<Role, string>>;
  requireCodes?: boolean;
  cloud?: CloudConfig;
  turn?: { urls: string[]; username: string; credential: string };
}

export function loadConfig(): ServerConfig {
  if (existsSync(resolve('.env'))) process.loadEnvFile(resolve('.env'));
  const sessionSecret = process.env.SESSION_SECRET ?? '';
  if (sessionSecret.length < 32) {
    throw new Error('Sessions are not configured. Run npm run setup, then start again.');
  }
  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT must be a valid port number.');
  const publicUrl = process.env.PUBLIC_URL || undefined;
  if (publicUrl && !['http:', 'https:'].includes(new URL(publicUrl).protocol)) throw new Error('PUBLIC_URL must be an HTTP(S) URL.');
  const serverless = Boolean(process.env.VERCEL);
  // Serverless filesystems are read-only apart from /tmp.
  const dataDir = resolve(process.env.DATA_DIR ?? (serverless ? '/tmp/garden-data' : '.data'));
  mkdirSync(dataDir, { recursive: true });
  const turnUrls = (process.env.TURN_URL || '').split(',').map(url => url.trim()).filter(url => /^turns?:/i.test(url));
  return {
    port, host: process.env.HOST ?? '0.0.0.0', dataDir, sessionSecret,
    publicUrl,
    secureCookies: process.env.COOKIE_SECURE === 'true' || publicUrl?.startsWith('https://') === true || serverless,
    dev: process.argv.includes('--dev'),
    serverless,
    cloud: loadCloud(),
    requireCodes: process.env.NODE_ENV === 'production',
    accessCodes: { Sanath: process.env.SANATH_ACCESS_CODE, Shutrappan: process.env.SHUTRAPPAN_ACCESS_CODE },
    turn: turnUrls.length && process.env.TURN_USERNAME && process.env.TURN_CREDENTIAL
      ? { urls: turnUrls, username: process.env.TURN_USERNAME, credential: process.env.TURN_CREDENTIAL }
      : undefined,
  };
}
