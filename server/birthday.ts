import { constants, copyFileSync, existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BirthdayContent, BirthdayFrame, BirthdayLetter } from '../shared/birthday.ts';
import { MEMORY_POINTS } from '../shared/types.ts';

// First run (including an empty Docker volume). Never overwrite a personal edit.
export function seedBirthday(directory: string) {
  for (const file of ['birthday.json', 'birthday-letter.json']) {
    const destination = join(directory, file);
    if (!existsSync(destination)) {
      copyFileSync(new URL('./templates/' + file, import.meta.url), destination, constants.COPYFILE_EXCL);
    }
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
