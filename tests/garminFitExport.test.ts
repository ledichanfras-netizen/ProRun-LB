import assert from 'node:assert/strict';
import test from 'node:test';
import type { AthletePlan, WorkoutStep } from '../types';
import {
  buildExportableWeekWorkouts,
  buildZipArchive,
  computeFitCrc16,
  encodeGarminFitWorkout,
  paceRangeToSpeedMmPerSec,
} from '../utils/garminFitExport';
import {
  formatWeekForIntervalsIcu,
  formatWorkoutForIntervalsIcu,
} from '../utils/intervalsIcuExport';

test('paceRangeToSpeedMmPerSec converts faster pace to higher mm/s speed', () => {
  const speed = paceRangeToSpeedMmPerSec('04:10', '04:20');
  assert.ok(speed);
  assert.ok(speed.highMmS > speed.lowMmS);
  assert.equal(speed.lowMmS, Math.round(1_000_000 / 260));
  assert.equal(speed.highMmS, Math.round(1_000_000 / 250));
});

test('encodeGarminFitWorkout outputs valid FIT 2.0 header, magic bytes, and CRC-16', () => {
  const steps: WorkoutStep[] = [
    { id: '1', name: 'Aquecimento', type: 'warmup', targetType: 'time', targetValue: 600, targetPaceMin: '05:30', targetPaceMax: '06:00' },
    { id: '2', name: 'Tiro 1/3', type: 'interval', targetType: 'distance', targetValue: 1000, targetPaceMin: '04:10', targetPaceMax: '04:20' },
    { id: '3', name: 'Rec 1/3', type: 'recovery', targetType: 'time', targetValue: 120 },
    { id: '4', name: 'Desaquecimento', type: 'cooldown', targetType: 'distance', targetValue: 1000 },
  ];

  const fit = encodeGarminFitWorkout({
    name: 'Tiros 3x1000m',
    sportType: 'Intervalado',
    steps,
    createdAtMs: Date.UTC(2026, 11, 28, 8, 0, 0),
  });

  const dv = new DataView(fit.buffer, fit.byteOffset, fit.byteLength);
  assert.equal(fit[0], 14);
  assert.equal(fit[1], 0x20);
  assert.equal(String.fromCharCode(fit[8], fit[9], fit[10], fit[11]), '.FIT');

  const dataSize = dv.getUint32(4, true);
  assert.equal(fit.length, 14 + dataSize + 2);

  // Header CRC-16 matches bytes 0..12
  assert.equal(dv.getUint16(12, true), computeFitCrc16(fit, 0, 12));
  // File CRC-16 matches bytes 0..(14 + dataSize)
  assert.equal(dv.getUint16(14 + dataSize, true), computeFitCrc16(fit, 0, 14 + dataSize));
});

test('buildZipArchive generates valid PKZIP local, central directory, and EOCD signatures', () => {
  const fit = encodeGarminFitWorkout({
    name: 'Rodagem 6k',
    sportType: 'Rodagem',
    steps: [{ id: '1', name: 'Rodagem', type: 'steady', targetType: 'distance', targetValue: 6000 }],
  });

  const zip = buildZipArchive([
    { name: '2026-12-28_Rodagem_6k.fit', data: fit },
    { name: 'LEIA-ME_GARMIN.txt', data: new TextEncoder().encode('Teste') },
  ]);

  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  assert.equal(dv.getUint32(0, true), 0x04034b50); // local header signature
  const eocdOffset = zip.length - 22;
  assert.equal(dv.getUint32(eocdOffset, true), 0x06054b50); // EOCD signature
  assert.equal(dv.getUint16(eocdOffset + 10, true), 2); // 2 entries
});

test('Intervals.icu formatter groups repeated interval+recovery blocks into Nx syntax', () => {
  const steps: WorkoutStep[] = [
    { id: 'w', name: 'Aquecimento', type: 'warmup', targetType: 'distance', targetValue: 1500, targetPaceMin: '05:30', targetPaceMax: '06:00' },
    { id: 'i1', name: 'Tiro 1/3', type: 'interval', targetType: 'distance', targetValue: 1000, targetPaceMin: '04:10', targetPaceMax: '04:20' },
    { id: 'r1', name: 'Rec 1/3', type: 'recovery', targetType: 'time', targetValue: 120, targetPaceMin: '06:00', targetPaceMax: '06:30' },
    { id: 'i2', name: 'Tiro 2/3', type: 'interval', targetType: 'distance', targetValue: 1000, targetPaceMin: '04:10', targetPaceMax: '04:20' },
    { id: 'r2', name: 'Rec 2/3', type: 'recovery', targetType: 'time', targetValue: 120, targetPaceMin: '06:00', targetPaceMax: '06:30' },
    { id: 'i3', name: 'Tiro 3/3', type: 'interval', targetType: 'distance', targetValue: 1000, targetPaceMin: '04:10', targetPaceMax: '04:20' },
    { id: 'r3', name: 'Rec 3/3', type: 'recovery', targetType: 'time', targetValue: 120, targetPaceMin: '06:00', targetPaceMax: '06:30' },
    { id: 'c', name: 'Desaquecimento', type: 'cooldown', targetType: 'time', targetValue: 600 },
  ];

  const formatted = formatWorkoutForIntervalsIcu(steps);
  assert.match(formatted, /Warmup\n- 1\.5km 05:30-06:00\/km Pace/);
  assert.match(formatted, /Main Set 3x\n- 1km 04:10-04:20\/km Pace\n- 2m 06:00-06:30\/km Pace/);
  assert.match(formatted, /Cooldown\n- 10m/);

  const plan: AthletePlan = {
    startDate: '2026-12-28',
    weeks: [
      {
        id: 'w1',
        weekNumber: 1,
        phase: 'Base',
        totalVolume: 6,
        isVisible: true,
        workouts: [
          { day: 'Segunda-feira', date: '2026-12-28', type: 'Descanso', distance: 0 },
          { day: 'Terça-feira', date: '2026-12-29', type: 'Intervalado', distance: 6, structuredWorkout: { title: '3x1000m', steps } },
          { day: 'Quarta-feira', date: '2026-12-30', type: 'Fortalecimento', distance: 0 },
        ],
      },
    ],
  };

  const items = buildExportableWeekWorkouts(plan, 0);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, '3x1000m');
  assert.equal(items[0].date, '2026-12-29');

  const weekTxt = formatWeekForIntervalsIcu(items, { weekNumber: 1, athleteName: 'Colombo' });
  assert.match(weekTxt, /Semana 1 \(Colombo\)/);
  assert.match(weekTxt, /2026-12-29 \(Terça-feira\) — 3x1000m/);
  assert.match(weekTxt, /Main Set 3x/);
});
