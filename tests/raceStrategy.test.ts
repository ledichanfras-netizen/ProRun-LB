import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDefaultRaceStrategy, inferRaceDistanceFromGoal } from '../utils/raceStrategy';
import type { TrainingPace } from '../types';

const samplePaces: TrainingPace[] = [
  { zone: 'Z1', name: 'Leve', description: '', minPace: '5:30', maxPace: '6:10', speedKmh: '9.8 - 10.9', heartRateRange: '' },
  { zone: 'Z2', name: 'Maratona', description: '', minPace: '4:55', maxPace: '5:20', speedKmh: '11.2 - 12.2', heartRateRange: '' },
  { zone: 'Z3', name: 'Limiar', description: '', minPace: '4:30', maxPace: '4:45', speedKmh: '12.6 - 13.3', heartRateRange: '' },
  { zone: 'Z4', name: 'Intervalado', description: '', minPace: '4:05', maxPace: '4:20', speedKmh: '13.8 - 14.7', heartRateRange: '' },
  { zone: 'Z5', name: 'Velocidade', description: '', minPace: '3:45', maxPace: '4:00', speedKmh: '15.0 - 16.0', heartRateRange: '' },
];

test('inferRaceDistanceFromGoal detects distance codes from free-text objectives', () => {
  assert.equal(inferRaceDistanceFromGoal('42k Vale Verde Run'), '42km');
  assert.equal(inferRaceDistanceFromGoal('Maratona de Curitiba'), '42km');
  assert.equal(inferRaceDistanceFromGoal('Meia Maratona 21k'), '21km');
  assert.equal(inferRaceDistanceFromGoal('10km (Padre Pio)'), '10km');
  assert.equal(inferRaceDistanceFromGoal('Ironman 70.3 Floripa'), '70.3');
  assert.equal(inferRaceDistanceFromGoal('Evolução geral'), null);
});

test('buildDefaultRaceStrategy produces distance-specific strategy using athlete pace zones', () => {
  const s10 = buildDefaultRaceStrategy({
    specificGoal: '10km (Padre Pio)',
    raceDistance: '10km',
    paces: samplePaces,
  });
  const s42 = buildDefaultRaceStrategy({
    specificGoal: '42k (Vale Verde Run)',
    raceDistance: '42km',
    paces: samplePaces,
  });

  assert.match(s10, /10km \(Padre Pio\)/);
  assert.match(s10, /4:30–4:45\/km/);
  assert.match(s42, /Maratona/);
  assert.match(s42, /4:55–5:20\/km/);
  assert.match(s42, /km 30|30 ao km 35/i);
  assert.notEqual(s10, s42);
});
