import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingHttpHeaders, IncomingMessage } from 'node:http';
import type { ServerConfig } from './config.js';
import type { Role } from '../shared/types.js';

export const COOKIE_NAME = 'anniversary_session';
export const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
export interface Session { role: Role; sid: string; exp: number; grant?: string; }

/** Only direct, local previews can select a role without an invitation. */
export function requiresCode(request: IncomingMessage, config: ServerConfig): boolean {
  if (config.publicUrl || config.secureCookies || config.requireCodes) return true;
  const ip = request.socket.remoteAddress;
  if (ip !== '127.0.0.1' && ip !== '::1' && ip !== '::ffff:127.0.0.1') return true;
  if (Object.keys(request.headers).some(key => /^(?:forwarded|x-forwarded-|x-real-ip|via|cf-connecting-ip)/.test(key))) return true;
  return !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(request.headers.host ?? '');
}

/** A previous local or pre-upgrade session cannot authorize remote requests.
 * Changing one role's code invalidates remote access for that role. */
export function roleGrant(role: Role, config: ServerConfig): string | undefined {
  const code = config.accessCodes?.[role];
  if (!code || config.accessCodes?.Sanath === config.accessCodes?.Shutrappan) return undefined;
  return createHmac('sha256', config.sessionSecret).update('garden-role:' + role + ':' + code).digest('base64url');
}

export function isRole(value: unknown): value is Role {
  return value === 'Sanath' || value === 'Shutrappan';
}

export function equalSecret(a: string, b: string): boolean {
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}

export function createSession(role: Role, previous?: Session | null): Session {
  return { role, sid: previous?.role === role ? previous.sid : randomBytes(24).toString('base64url'), exp: Date.now() + SESSION_MS };
}

export function encodeSession(session: Session, secret: string): string {
  const body = Buffer.from(JSON.stringify(session)).toString('base64url');
  const signature = createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${signature}`;
}

export function readSession(headers: IncomingHttpHeaders, secret: string): Session | null {
  const cookie = headers.cookie?.split(';').map(v => v.trim()).find(v => v.startsWith(`${COOKIE_NAME}=`));
  const token = cookie?.slice(COOKIE_NAME.length + 1);
  if (!token || token.length > 1024) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, signature] = parts;
  const expected = createHmac('sha256', secret).update(body).digest('base64url');
  if (!equalSecret(signature, expected)) return null;
  try {
    const result = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Session;
    if (!isRole(result.role) || typeof result.sid !== 'string' || result.sid.length < 16 || !Number.isFinite(result.exp) || result.exp < Date.now()) return null;
    return result;
  } catch { return null; }
}

export function sessionCookie(value: string, secure: boolean, clear = false): string {
  return `${COOKIE_NAME}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${clear ? 0 : SESSION_MS / 1000}${secure ? '; Secure' : ''}`;
}
