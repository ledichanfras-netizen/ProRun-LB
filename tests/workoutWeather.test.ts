import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractFirstCoordinate,
  fetchWorkoutWeather,
  formatWorkoutWeatherCompact,
  formatWorkoutWeatherSummary,
  getWeatherThermalAdvisory,
  hasWorkoutWeather,
  mapWmoCodeToWeatherCondition,
  normalizeWorkoutWeather,
  parseOpenMeteoHourlySample,
} from '../utils/workoutWeather';
import { hasRecordedGpsRoute } from '../utils/gpsUtils';
import { buildAuthoritativeWorkoutPlanUpdate } from '../utils/planWorkoutSave';
import { applyFreeRunEdits, freeRunRoute, freeRunShareData } from '../utils/freeRunSession';
import type { AthletePlan, FreeRun } from '../types';

test('mapWmoCodeToWeatherCondition maps WMO codes and strong wind correctly', () => {
  assert.equal(mapWmoCodeToWeatherCondition(0, 8), 'sun');
  assert.equal(mapWmoCodeToWeatherCondition(1, 15), 'sun');
  assert.equal(mapWmoCodeToWeatherCondition(2, 10), 'cloudy');
  assert.equal(mapWmoCodeToWeatherCondition(3, 18), 'cloudy');
  assert.equal(mapWmoCodeToWeatherCondition(45, 5), 'cloudy');
  assert.equal(mapWmoCodeToWeatherCondition(61, 10), 'rain');
  assert.equal(mapWmoCodeToWeatherCondition(80, 32), 'rain'); // rain takes precedence over wind
  assert.equal(mapWmoCodeToWeatherCondition(0, 28), 'wind'); // strong wind overrides clear sky
});

test('parseOpenMeteoHourlySample selects closest hour and normalizes fields', () => {
  const samplePayload = {
    hourly: {
      time: [
        '2026-12-04T06:00',
        '2026-12-04T07:00',
        '2026-12-04T08:00',
      ],
      temperature_2m: [21.2, 23.6, 26.4],
      relative_humidity_2m: [82, 76, 68],
      apparent_temperature: [22.0, 25.1, 28.0],
      weather_code: [1, 2, 0],
      wind_speed_10m: [7.4, 11.8, 14.2],
    },
  };

  const parsed = parseOpenMeteoHourlySample(samplePayload, '2026-12-04', 7);
  assert.ok(parsed);
  assert.equal(parsed.condition, 'cloudy');
  assert.equal(parsed.temperatureC, 23.6);
  assert.equal(parsed.humidityPct, 76);
  assert.equal(parsed.windKmh, 12);
  assert.equal(parsed.apparentTempC, 25.1);
  assert.equal(parsed.source, 'auto_gps');

  assert.equal(parseOpenMeteoHourlySample(samplePayload, '2026-12-05', 7), null);
  assert.equal(parseOpenMeteoHourlySample({}, '2026-12-04', 7), null);
});

test('fetchWorkoutWeather handles invalid coordinates and network errors silently without throwing', async () => {
  assert.equal(await fetchWorkoutWeather({ lat: 999, lng: -51 }), null);
  assert.equal(await fetchWorkoutWeather({ lat: -23.3, lng: -51.16, date: '2099-01-01' }), null);

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error('Network offline');
  };
  try {
    const res = await fetchWorkoutWeather({
      lat: -23.3103,
      lng: -51.1628,
      date: '2026-12-04',
      time: '07:00',
    });
    assert.equal(res, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('normalizeWorkoutWeather clamps out-of-range values and discards empty weather', () => {
  assert.equal(normalizeWorkoutWeather(undefined), undefined);
  assert.equal(normalizeWorkoutWeather({}), undefined);
  assert.deepEqual(
    normalizeWorkoutWeather({
      condition: 'sun',
      temperatureC: 27.34,
      humidityPct: 120,
      windKmh: -5,
      source: 'manual',
    }),
    {
      condition: 'sun',
      temperatureC: 27.3,
      humidityPct: 100,
      windKmh: 0,
      source: 'manual',
    }
  );
  assert.equal(hasWorkoutWeather({ humidityPct: 65 }), true);
  assert.equal(hasWorkoutWeather(null), false);
});

test('formatting and thermal load advisory reflect heat, humidity, and wind thresholds', () => {
  const hot = { condition: 'sun' as const, temperatureC: 30, humidityPct: 78, windKmh: 10 };
  assert.equal(formatWorkoutWeatherSummary(hot), '30°C · 78% umidade · 10 km/h vento');
  assert.equal(formatWorkoutWeatherCompact(hot), '☀️ 30°C · 78% umid. · 10 km/h');
  assert.equal(getWeatherThermalAdvisory(hot)?.level, 'high');

  const warm = { condition: 'cloudy' as const, temperatureC: 25, humidityPct: 60, windKmh: 8 };
  assert.equal(getWeatherThermalAdvisory(warm)?.level, 'moderate');

  const windy = { condition: 'wind' as const, temperatureC: 19, humidityPct: 55, windKmh: 30 };
  assert.equal(getWeatherThermalAdvisory(windy)?.level, 'wind');

  const mild = { condition: 'sun' as const, temperatureC: 18, humidityPct: 55, windKmh: 8 };
  assert.equal(getWeatherThermalAdvisory(mild), null);
});

test('buildAuthoritativeWorkoutPlanUpdate persists and clears weather inside gpsRoute without falsely flagging GPS route', () => {
  const dbPlan = {
    weeks: [
      {
        id: 'w1',
        phase: 'Base',
        weekNumber: 1,
        totalVolume: 10,
        actualVolume: 0,
        isVisible: true,
        workouts: [
          {
            day: 'Segunda-feira',
            type: 'Rodagem',
            distance: 5,
            customDescription: 'Rodagem leve 5km',
          },
        ],
      },
    ],
  };

  // Manual workout saves weather inside gpsRoute.weather
  const savedManual = buildAuthoritativeWorkoutPlanUpdate({
    dbPlan,
    fallbackPlan: dbPlan as unknown as AthletePlan,
    weekIndex: 0,
    dayIndex: 0,
    isCoach: false,
    patch: {
      completed: true,
      feedback: 'Calor forte',
      rpe: 7,
      actualDistance: 5,
      actualDuration: '28:00',
      weather: { condition: 'sun', temperatureC: 31, humidityPct: 72, windKmh: 9, source: 'manual' },
    },
  });

  assert.equal(savedManual.updatedWorkout.gpsRoute?.weather?.temperatureC, 31);
  assert.equal(savedManual.updatedWorkout.gpsRoute?.weather?.condition, 'sun');
  // Must NOT trigger hasRecordedGpsRoute!
  assert.equal(hasRecordedGpsRoute(savedManual.updatedWorkout.gpsRoute), false);

  // Clearing shoe preserves weather
  const afterShoeClear = buildAuthoritativeWorkoutPlanUpdate({
    dbPlan: savedManual.planForDb,
    fallbackPlan: savedManual.planForUi,
    weekIndex: 0,
    dayIndex: 0,
    isCoach: false,
    patch: {
      completed: true,
      feedback: 'Calor forte',
      rpe: 7,
      shoeId: null,
    },
  });
  assert.equal(afterShoeClear.updatedWorkout.gpsRoute?.weather?.temperatureC, 31);

  // Clearing weather when no GPS/shoe exists cleans up gpsRoute completely
  const afterWeatherClear = buildAuthoritativeWorkoutPlanUpdate({
    dbPlan: afterShoeClear.planForDb,
    fallbackPlan: afterShoeClear.planForUi,
    weekIndex: 0,
    dayIndex: 0,
    isCoach: false,
    patch: {
      completed: true,
      feedback: 'Sem clima',
      rpe: 7,
      weather: null,
    },
  });
  assert.equal(afterWeatherClear.updatedWorkout.gpsRoute, undefined);
});

test('freeRunSession attaches weather on manual free runs without fabricating GPS route and exports weather to share card', () => {
  const manualRun: FreeRun = {
    id: 'free-1',
    day: 'Domingo',
    date: '2026-12-06',
    startTime: '08:00',
    type: 'Rodagem',
    completed: true,
    actualDistance: 6,
    actualDuration: '33:00',
    rpe: 6,
    feedback: 'Vento contra na volta',
  };

  const edited = applyFreeRunEdits(manualRun, {
    title: 'Corrida matinal',
    date: '2026-12-06',
    startTime: '08:00',
    distance: '6',
    duration: '33:00',
    rpe: '6',
    heartRate: '150',
    observations: 'Vento contra na volta',
    weather: { condition: 'wind', temperatureC: 22, humidityPct: 60, windKmh: 28, source: 'manual' },
  });

  assert.equal(edited.gpsRoute?.weather?.windKmh, 28);
  assert.equal(hasRecordedGpsRoute(edited.gpsRoute), false);
  assert.equal(freeRunRoute(edited), undefined);

  const share = freeRunShareData(edited, { name: 'Leandro' });
  assert.equal(share.route, undefined);
  assert.equal(share.weather?.condition, 'wind');
  assert.equal(share.weather?.windKmh, 28);

  assert.deepEqual(
    extractFirstCoordinate({ points: [[-23.31, -51.16]] }),
    [-23.31, -51.16]
  );
  assert.equal(extractFirstCoordinate({}), null);
});
