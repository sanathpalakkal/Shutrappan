/** Timing shared by the birthday fireworks and their sound. */
export const SPRAYS = 5;
export const BURST_AT = .17;
export const CYCLE_SECONDS = 4.48;
export const sprayCycle = (t: number, spray: number) => (t + spray * .87) / CYCLE_SECONDS;

export interface SprayCue { spray: number; cycle: number; kind: 'launch' | 'burst' }

/** True once, on the frame that passes a moment. Joining late, resuming a tab or replaying stays silent. */
export const crossed = (from: number, to: number, moment: number) => to - from < .25 && from < moment && to >= moment;

/** Launches and bursts that happened between two frames. */
export function sprayCues(from: number, to: number): SprayCue[] {
  const cues: SprayCue[] = [];
  if (to < 0 || to <= from || to - from >= .25) return cues;
  for (let spray = 0; spray < SPRAYS; spray++) {
    const before = sprayCycle(from, spray), after = sprayCycle(to, spray), cycle = Math.floor(after);
    if (cycle > Math.floor(before)) cues.push({ spray, cycle, kind: 'launch' });
    if (Math.floor(after - BURST_AT) > Math.floor(before - BURST_AT)) cues.push({ spray, cycle, kind: 'burst' });
  }
  return cues;
}
