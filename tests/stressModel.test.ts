import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSimplifiedLoadTimeline,
  getLoadThermometerInfo,
  type DailyStressMetrics,
} from '../utils/stressModel';

test('getLoadThermometerInfo maps TSB ranges into 4 intuitive readiness states', () => {
  assert.equal(getLoadThermometerInfo(15).key, 'rested');
  assert.equal(getLoadThermometerInfo(0).key, 'balanced');
  assert.equal(getLoadThermometerInfo(-10).key, 'balanced');
  assert.equal(getLoadThermometerInfo(-18).key, 'productive');
  assert.equal(getLoadThermometerInfo(-30).key, 'productive');
  assert.equal(getLoadThermometerInfo(-31).key, 'overloaded');
});

test('buildSimplifiedLoadTimeline computes non-negative safe zone bands and trims future uncompleted days', () => {
  const sample: DailyStressMetrics[] = [
    { dayIndex: 0, date: '2026-12-01', dateStr: '01/12', weekNumber: 1, trimp: 80, ctl: 6, atl: 12, tsb: -6 },
    { dayIndex: 1, date: '2026-12-05', dateStr: '05/12', weekNumber: 1, trimp: 110, ctl: 40, atl: 46, tsb: -6 },
    { dayIndex: 2, date: '2026-12-07', dateStr: '07/12', weekNumber: 1, trimp: 150, ctl: 42, atl: 62, tsb: -20 },
    { dayIndex: 3, date: '2026-12-10', dateStr: '10/12', weekNumber: 2, trimp: 0, ctl: 38, atl: 20, tsb: 18 },
  ];

  const simplified = buildSimplifiedLoadTimeline(sample, '2026-12-07');
  assert.equal(simplified.length, 3);
  assert.equal(simplified[0].loadStatus, 'building');
  assert.deepEqual(simplified[0].safeRange, [4.8, 7.8]);

  assert.equal(simplified[1].loadStatus, 'optimal');
  assert.deepEqual(simplified[1].safeRange, [32, 52]);

  assert.equal(simplified[2].loadStatus, 'overload');
  assert.deepEqual(simplified[2].safeRange, [33.6, 54.6]);
});
