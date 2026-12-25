import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { birthdayContent, birthdayLetter, goodnightFile } from './birthday.js';
import { cloudObject, cloudRequest } from './cloud.js';
import { loadConfig } from './config.js';

const types: Record<string, string> = {
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.webm': 'video/webm',
};

const { cloud, dataDir } = loadConfig();
if (!cloud) throw new Error('Add SUPABASE_URL and SUPABASE_SECRET_KEY to .env first.');

// Validate before uploading, and send only the media the birthday refers to.
const content = await birthdayContent(dataDir);
await birthdayLetter(dataDir);
const night = await goodnightFile(dataDir);
const media = [...content.gallery, ...content.gifts.memories].map(frame => frame.photo).concat(content.music, content.gifts.recording);
const files = ['birthday.json', 'birthday-letter.json', ...new Set(media.filter(Boolean).map(name => 'photos/' + name))];
for (const file of ['letter.json', 'goodnight.json']) if (existsSync(join(dataDir, file))) files.push(file);
if (night.music) {
  if (existsSync(join(dataDir, 'photos', night.music))) files.push('photos/' + night.music);
  else console.warn(`The good night song photos/${night.music} is not there yet. The YouTube song will play instead.`);
}
const missing = files.filter(file => !existsSync(join(dataDir, file)));
if (missing.length) throw new Error('These files are missing from the data directory: ' + missing.join(', '));

const current = await cloudRequest(cloud, 'bucket/' + encodeURIComponent(cloud.bucket));
if (current.ok) {
  if ((await current.json() as { public?: boolean }).public !== false) throw new Error(`The "${cloud.bucket}" bucket is public. Make it private in Supabase first.`);
} else {
  const created = await cloudRequest(cloud, 'bucket', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: cloud.bucket, name: cloud.bucket, public: false }),
  });
  if (!created.ok) throw new Error(`Could not create the bucket: ${created.status} ${await created.text()}`);
}

for (const file of files) {
  const response = await cloudRequest(cloud, 'object/' + cloudObject(cloud, file), {
    method: 'POST', body: await readFile(join(dataDir, file)),
    headers: { 'Content-Type': types[extname(file).toLowerCase()] ?? 'application/octet-stream', 'x-upsert': 'true' },
  });
  if (!response.ok) throw new Error(`Could not upload ${file}: ${response.status} ${await response.text()}`);
  console.log('Uploaded ' + file);
}
console.log(`Done. ${files.length} files are in the private "${cloud.bucket}" bucket.`);
