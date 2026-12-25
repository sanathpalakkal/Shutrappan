import type { Role, Vec3 } from './types.js';

// The lunch table stands across the garden from the letter table.
export const LUNCH: Vec3 = [-6.4, 0, 0];
export const LUNCH_BITES = 8;
export const LUNCH_BITE_MS = 4400;
export const LUNCH_SEAT = .86;
const side = (role: Role) => role === 'Sanath' ? -1 : 1;
export const lunchSeat = (role: Role): Vec3 => [LUNCH[0] + side(role) * LUNCH_SEAT, 0, LUNCH[2]];
export const lunchFacing = (role: Role) => -side(role) * Math.PI / 2;
// Where they stand after getting up: beside the chair, clear of the table.
export const lunchExit = (role: Role): Vec3 => [LUNCH[0] + side(role) * LUNCH_SEAT, 0, LUNCH[2] + .9];
export const lunchFinished = (startAt: number, now: number) => now >= startAt + LUNCH_BITES * LUNCH_BITE_MS;
