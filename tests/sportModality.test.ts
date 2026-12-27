import test from 'node:test';
import assert from 'node:assert/strict';
import {
  areModalitiesCompatible,
  computeCycleModalityVolumes,
  computeWeekModalityVolumes,
  formatModalityPace,
  getFreeWorkoutButtonLabel,
  getModalitySummaryItems,
  resolveSportModality,
} from '../utils/sportModality';
import {
  extractGpxMetadata,
  inferWorkoutTypeFromStrava,
  parseTcxWorkout,
} from '../utils/workoutExport';
import type { AthletePlan, FreeRun, TrainingWeek } from '../types';

test('resolveSportModality classifies ProRun types and Strava sport types accurately', () => {
  assert.equal(resolveSportModality('Rodagem'), 'run');
  assert.equal(resolveSportModality('TrailRun'), 'run');
  assert.equal(resolveSportModality('Ciclismo'), 'bike');
  assert.equal(resolveSportModality('VirtualRide'), 'bike');
  assert.equal(resolveSportModality('MountainBikeRide'), 'bike');
  assert.equal(resolveSportModality('EBikeRide'), 'bike');
  assert.equal(resolveSportModality('Natação'), 'swim');
  assert.equal(resolveSportModality('OpenWaterSwim'), 'swim');
  assert.equal(resolveSportModality('WeightTraining', 'Core'), 'other');
  assert.equal(resolveSportModality('Other', 'Natação piscina 2000m'), 'swim');
  assert.equal(resolveSportModality('Other', 'Pedal rolo 60min'), 'bike');
});

test('areModalitiesCompatible prevents bike/swim/run cross-matching on double-session days', () => {
  assert.equal(areModalitiesCompatible('run', 'run'), true);
  assert.equal(areModalitiesCompatible('bike', 'bike'), true);
  assert.equal(areModalitiesCompatible('swim', 'swim'), true);
  assert.equal(areModalitiesCompatible('bike', 'run'), false);
  assert.equal(areModalitiesCompatible('swim', 'run'), false);
  assert.equal(areModalitiesCompatible('swim', 'bike'), false);
  assert.equal(getFreeWorkoutButtonLabel('bike'), 'Como ciclismo livre');
  assert.equal(getFreeWorkoutButtonLabel('swim'), 'Como natação livre');
  assert.equal(getFreeWorkoutButtonLabel('run'), 'Como corrida livre');
});

test('formatModalityPace formats bike in km/h, swim in /100m, and run in /km', () => {
  assert.equal(formatModalityPace(3600, 30, 'bike'), '30,0 km/h');
  assert.equal(formatModalityPace(1800, 1.5, 'swim'), '02:00/100m');
  assert.equal(formatModalityPace(1800, 6, 'run'), '05:00/km');
  assert.equal(formatModalityPace(1800, 6, 'run', '04:58'), '04:58/km');
});

test('computeWeekModalityVolumes and computeCycleModalityVolumes separate run, bike, and swim accurately', () => {
  const week: TrainingWeek = {
    id: 'w1',
    weekNumber: 1,
    phase: 'Base',
    totalVolume: 51.5,
    isVisible: true,
    workouts: [
      { day: 'Segunda', type: 'Natação', distance: 1.5, completed: true, actualDistance: 1.5 },
      { day: 'Terça', type: 'Ciclismo', distance: 40, completed: true, actualDistance: 38.2 },
      { day: 'Quarta', type: 'Rodagem', distance: 10, completed: true, actualDistance: 10.4 },
      { day: 'Quinta', type: 'Fortalecimento', completed: true },
    ] as any,
  };

  const extraFreeRuns: FreeRun[] = [
    {
      id: 'fr-bike',
      day: 'Sábado',
      date: '2026-12-26',
      type: 'Ciclismo',
      completed: true,
      actualDistance: 20,
      createdAt: '2026-12-26T10:00:00Z',
    },
  ];

  const weekBreakdown = computeWeekModalityVolumes(week, extraFreeRuns);
  assert.equal(weekBreakdown.hasMultisport, true);
  assert.equal(weekBreakdown.planned.run, 10);
  assert.equal(weekBreakdown.actual.run, 10.4);
  assert.equal(weekBreakdown.planned.bike, 40);
  assert.equal(weekBreakdown.actual.bike, 58.2);
  assert.equal(weekBreakdown.planned.swim, 1.5);
  assert.equal(weekBreakdown.actual.swim, 1.5);

  const items = getModalitySummaryItems(weekBreakdown);
  assert.deepEqual(
    items.map((i) => i.label),
    ['Corrida', 'Ciclismo', 'Natação']
  );

  const plan: AthletePlan = {
    weeks: [week],
    freeRuns: extraFreeRuns,
  };
  const cycleBreakdown = computeCycleModalityVolumes(plan);
  assert.equal(cycleBreakdown.hasMultisport, true);
  assert.equal(cycleBreakdown.actual.bike, 58.2);
});

test('pure running plans keep hasMultisport false so running UI stays minimal', () => {
  const week: TrainingWeek = {
    id: 'w1',
    weekNumber: 1,
    phase: 'Base',
    totalVolume: 22,
    isVisible: true,
    workouts: [
      { day: 'Terça', type: 'Intervalado', distance: 10, completed: true, actualDistance: 10 },
      { day: 'Quinta', type: 'Rodagem', distance: 12, completed: false },
    ] as any,
  };

  const breakdown = computeWeekModalityVolumes(week);
  assert.equal(breakdown.hasMultisport, false);
  assert.equal(breakdown.planned.run, 22);
  assert.equal(breakdown.actual.run, 10);
});

test('GPX <type> metadata and TCX swim activities are classified properly', () => {
  const gpx = `<?xml version="1.0"?><gpx><trk><name>Pedal Domingo</name><type>cycling</type><trkseg><trkpt lat="-23.5" lon="-46.6"><time>2026-12-27T07:00:00Z</time></trkpt></trkseg></trk></gpx>`;
  const meta = extractGpxMetadata(gpx);
  assert.equal(meta.sportType, 'cycling');
  assert.equal(inferWorkoutTypeFromStrava(meta.sportType, meta.title), 'Ciclismo');

  const swimTcx = `<?xml version="1.0"?><TrainingCenterDatabase><Activities><Activity Sport="Other"><Id>2026-12-27T07:00:00Z</Id><Notes>Natação técnica 1500m</Notes><Lap StartTime="2026-12-27T07:00:00Z"><TotalTimeSeconds>1800</TotalTimeSeconds><DistanceMeters>1500</DistanceMeters></Lap></Activity></Activities></TrainingCenterDatabase>`;
  const parsed = parseTcxWorkout(swimTcx);
  assert.equal(parsed.workoutType, 'Natação');
  assert.equal(inferWorkoutTypeFromStrava('Run', 'Brick bike + corrida'), 'Transição');
});
