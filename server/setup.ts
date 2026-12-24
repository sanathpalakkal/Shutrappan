import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { seedBirthday } from './birthday.js';

const path = resolve('.env');
if (existsSync(path)) process.loadEnvFile(path);
const values: Record<string, string> = {
  PORT: process.env.PORT || '3000',
  HOST: process.env.HOST || '0.0.0.0',
  DATA_DIR: process.env.DATA_DIR || '.data',
  PUBLIC_URL: process.env.PUBLIC_URL || '',
  COOKIE_SECURE: process.env.COOKIE_SECURE || 'false',
  SESSION_SECRET: process.env.SESSION_SECRET || randomBytes(48).toString('base64url'),
  SANATH_ACCESS_CODE: process.env.SANATH_ACCESS_CODE || randomBytes(24).toString('base64url'),
  SHUTRAPPAN_ACCESS_CODE: process.env.SHUTRAPPAN_ACCESS_CODE || randomBytes(24).toString('base64url'),
};
let content = existsSync(path) ? readFileSync(path, 'utf8').trimEnd() + '\n' : '# Private configuration. Never commit or share this file.\n';
for (const [key, value] of Object.entries(values)) {
  const line = `${key}=${value}`;
  const pattern = new RegExp(`^${key}=.*$`, 'm');
  content = pattern.test(content) ? content.replace(pattern, line) : content + line + '\n';
}
writeFileSync(path, content, { mode: 0o600 });
const directory = resolve(values.DATA_DIR);
mkdirSync(directory, { recursive: true });
mkdirSync(resolve(directory, 'photos'), { recursive: true });
seedBirthday(directory);
const letterPath = resolve(directory, 'letter.json');
if (!existsSync(letterPath)) writeFileSync(letterPath, JSON.stringify({
  salutation: 'My Shutrappan,',
  paragraphs: ['Some things deserve their own words.', 'Your personal letter will be waiting here.'],
  signature: 'With love, Sanath', ready: false,
}, null, 2) + '\n', { mode: 0o600 });
console.log('Chapter 23 is ready. Remote players need the access code for their role in .env.');
console.log('Keep .env and the data directory private. The existing session secret was preserved.');
