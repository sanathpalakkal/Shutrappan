import { MathUtils } from 'three';
import { LUNCH_BITES, LUNCH_BITE_MS } from '../../shared/lunch';

const step = MathUtils.smootherstep;
// Seconds within one bite: reach for the plate, gather a mouthful, lift, eat.
export const BITE = { reach: [0, .75] as const, pick: 1.25, lift: [1.35, 2.25] as const, release: [2.4, 2.62] as const, back: [2.7, 3.5] as const };

// Everything about a meal follows from its start time, so both screens agree.
export function lunchMotion(startAt: number | null | undefined, now: number) {
  const age = startAt ? (now - startAt) / 1000 : -1;
  const length = LUNCH_BITE_MS / 1000;
  const eating = age >= 0 && age < LUNCH_BITES * length;
  const bite = eating ? Math.floor(age / length) : 0;
  const t = eating ? age - bite * length : 0;
  const eaten = age < 0 ? 0 : eating ? bite + (t >= BITE.pick ? 1 : 0) : LUNCH_BITES;
  return {
    eating, t, eaten,
    left: 1 - eaten / LUNCH_BITES,
    reach: eating ? step(t, ...BITE.reach) - step(t, ...BITE.back) : 0,
    lift: eating ? step(t, ...BITE.lift) - step(t, ...BITE.back) : 0,
    holding: eating && t >= BITE.pick && t < BITE.release[1],
  };
}
