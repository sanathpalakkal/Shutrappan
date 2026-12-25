import test from 'node:test';
import assert from 'node:assert/strict';
import { lunchMotion } from '../src/world/LunchMotion.ts';
import { LUNCH_BITES, LUNCH_BITE_MS, lunchFinished } from '../shared/lunch.ts';

test('the plate empties one bite at a time and the hand returns between bites', () => {
  const start = 1000, end = start + LUNCH_BITES * LUNCH_BITE_MS;
  assert.equal(lunchMotion(null, start).left, 1);
  assert.equal(lunchMotion(start, start - 500).left, 1);
  let previous = 0;
  for (let now = start; now < end; now += 50) {
    const { eaten, reach, lift, holding } = lunchMotion(start, now);
    assert.ok(eaten === previous || eaten === previous + 1);
    assert.ok(reach > -1e-9 && reach < 1 + 1e-9 && lift > -1e-9 && lift < 1 + 1e-9);
    if (holding) assert.ok(reach > .99, 'food is only held after reaching the plate');
    previous = eaten;
  }
  for (let bite = 0; bite < LUNCH_BITES; bite++) assert.equal(lunchMotion(start, start + bite * LUNCH_BITE_MS).reach, 0);
  assert.equal(lunchMotion(start, end).left, 0);
  assert.equal(lunchMotion(start, end).eating, false);
  assert.equal(lunchFinished(start, end - 1), false);
  assert.equal(lunchFinished(start, end), true);
});
