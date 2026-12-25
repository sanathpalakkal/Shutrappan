import { constants, copyFileSync, existsSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BirthdayContent, BirthdayFrame, BirthdayLetter } from '../shared/birthday.js';
import { MEMORY_POINTS } from '../shared/types.js';
import { nightIndex } from '../shared/rest.js';

// Private content is kept out of the repository, so hosts without a durable data
// directory can supply the same files through environment variables instead.
const birthdayFiles: [string, string][] = [
  ['birthday.json', 'BIRTHDAY_CONTENT_JSON'],
  ['birthday-letter.json', 'BIRTHDAY_LETTER_JSON'],
  ['goodnight.json', 'GOODNIGHT_JSON'],
];

// First run (including an empty Docker volume or serverless /tmp). Never overwrite a personal edit.
export function seedBirthday(directory: string) {
  for (const [file, variable] of birthdayFiles) {
    const destination = join(directory, file);
    if (existsSync(destination)) continue;
    const source = new URL('./templates/' + file, import.meta.url);
    // Private templates may be omitted from a fresh clone or serverless bundle.
    if (existsSync(source)) { copyFileSync(source, destination, constants.COPYFILE_EXCL); continue; }
    const inline = process.env[variable];
    if (inline) writeFileSync(destination, inline, { flag: 'wx' });
  }
}

async function readJson(directory: string, file: string) {
  const raw = await readFile(join(directory, file), 'utf8');
  if (raw.length > 250000) throw new Error('The birthday file is too large.');
  return JSON.parse(raw.replace(/^\uFEFF/, ''));
}

function text(value: string) {
  if (typeof value !== 'string') throw new Error('Expected text.');
  return value;
}
function flag(value: boolean) {
  if (typeof value !== 'boolean') throw new Error('Expected true or false.');
  return value;
}
function media(value: string) {
  if (/^[.]|[\\/:?\x00-\x1f]/.test(text(value))) throw new Error('Use a filename from the private photos directory.');
  return value;
}
function frames(items: BirthdayFrame[]) {
  if (!items.length) throw new Error('Include at least one memory.');
  return items.map(frame => ({ caption: text(frame.caption), text: text(frame.text), photo: media(frame.photo) }));
}

// Explicitly project only the display fields. An accidental extra setting or
// private note in either file should never be included in a response.
export async function birthdayContent(directory: string): Promise<BirthdayContent> {
  const content = await readJson(directory, 'birthday.json') as BirthdayContent;
  const gifts = content.gifts;
  if (content.reasons.length !== 23 || content.eggs.length !== MEMORY_POINTS.length) throw new Error('Missing birthday messages.');
  return {
    music: media(content.music),
    reasons: content.reasons.map(text),
    gallery: frames(content.gallery),
    gifts: {
      lockFinal: flag(gifts.lockFinal), memories: frames(gifts.memories), message: text(gifts.message),
      recording: media(gifts.recording), secret: text(gifts.secret),
    },
    eggs: content.eggs.map(egg => ({ title: text(egg.title), text: text(egg.text) })),
  };
}

export async function birthdayLetter(directory: string): Promise<BirthdayLetter> {
  const letter = await readJson(directory, 'birthday-letter.json') as BirthdayLetter;
  return {
    salutation: text(letter.salutation), paragraphs: letter.paragraphs.map(text),
    signature: text(letter.signature), ready: flag(letter.ready),
  };
}

// Impersonal stand-ins until goodnight.json holds the real ones.
const plainNotes = [
  'The day is done, and you did enough. Rest now.',
  'Same moon, same stars, wherever we are.',
  'Close your eyes. Tomorrow can wait until morning.',
];

export async function goodnightFile(directory: string): Promise<{ notes: string[]; music: string }> {
  let content: { notes: string[]; music?: string };
  try { content = await readJson(directory, 'goodnight.json'); }
  catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return { notes: plainNotes, music: '' };
    throw error;
  }
  if (!Array.isArray(content.notes) || !content.notes.length) throw new Error('Include at least one good night note.');
  return { notes: content.notes.map(text), music: media(content.music ?? '') };
}

// Only tonight's note leaves the server, so the others stay a surprise.
export async function goodnightNote(directory: string, now = Date.now()): Promise<{ note: string; music: string }> {
  const { notes, music } = await goodnightFile(directory);
  return { note: notes[nightIndex(now, notes.length)], music };
}
