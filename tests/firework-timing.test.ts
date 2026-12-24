import test from 'node:test';
import assert from 'node:assert/strict';
import { crossed, sprayCues, SPRAYS, type SprayCue } from '../src/world/FireworkTiming.ts';

function play(fps: number, seconds: number) {
  const cues: SprayCue[] = [];
  for (let frame = -fps; frame < seconds * fps; frame++) cues.push(...sprayCues(frame / fps, (frame + 1) / fps));
  return cues;
}

test('every firework bursts once per cycle at any frame rate', () => {
  for (const fps of [12, 30, 60, 144]) {
    const bursts = play(fps, 42).filter(cue => cue.kind === 'burst');
    const keys = bursts.map(cue => cue.spray + ':' + cue.cycle);
    assert.equal(new Set(keys).size, keys.length);
    for (let spray = 0; spray < SPRAYS; spray++) assert.ok([9, 10].includes(bursts.filter(cue => cue.spray === spray).length));
  }
});

test('late joins, resumed tabs and replays do not set off a pile of sounds', () => {
  assert.deepEqual(sprayCues(-1, 20), []);
  assert.deepEqual(sprayCues(5, 12), []);
  assert.deepEqual(sprayCues(30, -1), []);
  assert.deepEqual(sprayCues(-.5, -.4), []);
  assert.equal(crossed(.99, 1.01, 1), true);
  assert.equal(crossed(1.01, 1.03, 1), false);
  assert.equal(crossed(-1, 8, 1), false);
});
