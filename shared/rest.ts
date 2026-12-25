import type { Role, Vec3 } from './types.js';

// A flowery patch of grass beside the lake, to the left of the bench.
export const REST: Vec3 = [-5.6, 0, -10.6];
const side = (role: Role) => role === 'Sanath' ? -1 : 1;
// Hips rest here. Feet point at the lake, heads toward the lanterns.
export const restSpot = (role: Role): Vec3 => [REST[0] + side(role) * .36, 0, REST[2]];
export const restExit = (role: Role): Vec3 => [REST[0] + side(role) * 1.6, 0, REST[2]];

// Seconds after someone says good night. The server's start time drives both screens.
export const NIGHT = { lanterns: .8, tilt: [2, 6.5] as const, star: 7, note: 9, noteEnds: 26, dark: 60, end: 64 };
// "Theeraa Theeraa" by Parvatish Pradeep, played by YouTube from the official video.
export const NIGHT_SONG = { youtube: 'wPu0FqPdmQM', title: 'Theeraa Theeraa', fadeSeconds: 10 };
// The song starts once both have settled and share the earphones.
export const SONG_DELAY = 2600;
export const LANTERNS = 7;

// One note a night. A UTC day turns over at 5:30 in the morning in India, so
// the note never changes in the middle of the night there.
export const nightIndex = (now: number, count: number) => Math.floor(now / 86400000) % count;
