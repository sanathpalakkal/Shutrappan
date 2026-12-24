import { realpathSync } from 'node:fs';
import { isAbsolute, resolve, sep } from 'node:path';

// Preserve Vite's default deny patterns when extending its filesystem policy.
export const VITE_DEFAULT_DENY = ['.env', '.env.*', '*.{crt,pem}', '**/.git/**'];

export function privateFilePatterns(dataDir: string): string[] {
  const directory = resolve(dataDir).replaceAll('\\', '/');
  return [...VITE_DEFAULT_DENY, '**/.data/**', '**/server/templates/**', directory, `${directory}/**`];
}

function canonical(path: string): string {
  let result = resolve(path);
  try { result = realpathSync.native(result); } catch { /* Deny paths even before the target is created. */ }
  return process.platform === 'win32' ? result.toLowerCase() : result;
}

export function privateFileRequest(url: string, dataDir: string, root = process.cwd()): boolean {
  let pathname = url.split('?')[0].split('#')[0];
  // Vite's filesystem and raw-import URLs are URL encoded; reject malformed encodings.
  for (let attempt = 0; attempt < 3; attempt++) {
    try { const decoded = decodeURIComponent(pathname); if (decoded === pathname) break; pathname = decoded; }
    catch { return true; }
  }
  pathname = pathname.replaceAll('\\', '/');
  if (pathname.includes('\0') || /(?:^|\/)\.data(?:\/|$)/i.test(pathname) || /(?:^|\/)(?:\.env(?:\.[^/]*)?|\.git)(?:\/|$)/i.test(pathname)) return true;
  if (/(?:^|\/)server\/templates(?:\/|$)/i.test(pathname)) return true;
  const directory = canonical(dataDir);
  const candidates = [resolve(root, '.' + pathname), resolve(root, 'static', '.' + pathname), resolve(root, 'public', '.' + pathname)];
  if (pathname.startsWith('/@fs/')) {
    const absolute = pathname.slice('/@fs/'.length);
    candidates.push(isAbsolute(absolute) ? absolute : '/' + absolute);
  }
  return candidates.some(path => {
    const candidate = canonical(path);
    return candidate === directory || candidate.startsWith(directory + sep);
  });
}
