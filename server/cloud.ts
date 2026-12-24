import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** A private Supabase Storage bucket holding the same layout as the data directory. */
export interface CloudConfig { url: string; key: string; bucket: string; }

export function loadCloud(): CloudConfig | undefined {
  const url = process.env.SUPABASE_URL?.trim();
  const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)?.trim();
  if (!url || !key) return undefined;
  return { url: new URL(url).origin, key, bucket: process.env.SUPABASE_BUCKET?.trim() || 'garden' };
}

export function cloudRequest(cloud: CloudConfig, path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set('apikey', cloud.key);
  // Legacy service_role keys are JWTs and also need a bearer header. The newer
  // sb_secret_ keys are rejected if they are sent as one.
  if (cloud.key.startsWith('eyJ')) headers.set('Authorization', `Bearer ${cloud.key}`);
  return fetch(`${cloud.url}/storage/v1/${path}`, { ...init, headers });
}

export const cloudObject = (cloud: CloudConfig, file: string) =>
  `${encodeURIComponent(cloud.bucket)}/${file.split('/').map(encodeURIComponent).join('/')}`;

const pending = new Map<string, Promise<void>>();

/** Copy a private file into the data directory if it is missing. Local files always win. */
export async function fetchMissing(cloud: CloudConfig | undefined, directory: string, file: string): Promise<void> {
  const destination = join(directory, file);
  if (!cloud || existsSync(destination)) return;
  let download = pending.get(destination);
  if (!download) {
    download = (async () => {
      const response = await cloudRequest(cloud, `object/authenticated/${cloudObject(cloud, file)}`, { signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error(`Supabase answered ${response.status}`);
      await mkdir(dirname(destination), { recursive: true });
      // Rename only a complete file into place so nobody reads a partial photo.
      const partial = `${destination}.${randomUUID()}.part`;
      try {
        await writeFile(partial, Buffer.from(await response.arrayBuffer()));
        await rename(partial, destination);
      } finally { await rm(partial, { force: true }); }
    })().catch(error => {
      console.error(`Could not load ${file} from Supabase:`, error instanceof Error ? error.message : error);
    }).finally(() => pending.delete(destination));
    pending.set(destination, download);
  }
  await download;
}
