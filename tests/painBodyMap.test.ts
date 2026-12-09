import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatPainSummary,
  formatPainTypeLabel,
  getSelectedPainBadges,
  hasArticularOrTendonRegion,
  parseLegacySorenessLocation,
  togglePainRegion,
  toggleQuickPainGroup,
  QUICK_PAIN_GROUPS,
} from '../utils/painBodyMap';
import { buildCoachOverview } from '../utils/coachOverview';
import type { Athlete } from '../types';

test('togglePainRegion handles exact D/E vs bilateral toggling cleanly', () => {
  const exactOne = togglePainRegion([], 'knee_r', 'exact');
  assert.deepEqual(exactOne, ['knee_r']);

  const exactOff = togglePainRegion(exactOne, 'knee_r', 'exact');
  assert.deepEqual(exactOff, []);

  const bilateralOn = togglePainRegion([], 'calf_r', 'bilateral');
  assert.deepEqual(bilateralOn, ['calf_r', 'calf_l']);

  // Clicking either side in bilateral mode clears both when both are selected
  const bilateralOff = togglePainRegion(bilateralOn, 'calf_l', 'bilateral');
  assert.deepEqual(bilateralOff, []);

  // If only one side was selected and user clicks it in bilateral mode, completes the pair
  const completedPair = togglePainRegion(['shin_r'], 'shin_r', 'bilateral');
  assert.deepEqual(completedPair, ['shin_r', 'shin_l']);
});

test('toggleQuickPainGroup and formatPainSummary group bilateral pairs and keep single sides', () => {
  const calfGroup = QUICK_PAIN_GROUPS.find((g) => g.groupKey === 'calf')!;
  const lumbarGroup = QUICK_PAIN_GROUPS.find((g) => g.groupKey === 'lumbar')!;

  let selected = toggleQuickPainGroup([], calfGroup, 'bilateral');
  selected = togglePainRegion(selected, 'knee_r', 'exact');
  selected = toggleQuickPainGroup(selected, lumbarGroup, 'exact');

  const badges = getSelectedPainBadges(selected);
  assert.deepEqual(
    badges.map((b) => b.label),
    ['Lombar / Coluna Baixa', 'Joelho / Patelar (D)', 'Panturrilha / Sóleo (Bilateral)']
  );

  assert.equal(
    formatPainSummary(selected),
    'Lombar / Coluna Baixa, Joelho / Patelar (D), Panturrilha / Sóleo (Bilateral)'
  );
});

test('parseLegacySorenessLocation maps legacy dropdown labels and explicit D/E strings', () => {
  assert.deepEqual(
    parseLegacySorenessLocation('Panturrilhas / Sóleo'),
    ['calf_r', 'calf_l']
  );

  assert.deepEqual(
    parseLegacySorenessLocation('Joelho / Patelar (D), Canela / Tibial (E)'),
    ['knee_r', 'shin_l']
  );

  assert.deepEqual(
    parseLegacySorenessLocation('Qualquer texto', ['achilles_l']),
    ['achilles_l']
  );
});

test('pain type labels and articular/tendon detection work as expected', () => {
  assert.equal(formatPainTypeLabel('doms', 'short'), 'DOMS');
  assert.equal(formatPainTypeLabel('symptom', 'full'), 'Dor Sintoma / Alerta');
  assert.equal(hasArticularOrTendonRegion(['calf_r', 'quadriceps_l']), false);
  assert.equal(hasArticularOrTendonRegion(['calf_r', 'achilles_r']), true);
});

test('buildCoachOverview flags symptom pain even at low scores and distinguishes DOMS', () => {
  const today = '2026-12-09';
  const baseAthlete: Athlete = {
    id: 'a1',
    name: 'Atleta Teste',
    age: 30,
    weight: 70,
    height: 175,
    experience: 'Intermediário',
    email: 'a@teste.com',
    metrics: { vdot: 45 },
    assessmentHistory: [],
    lastReadiness: {
      date: today,
      sleepScore: 8,
      stressScore: 2,
      sorenessScore: 2,
      sorenessType: 'symptom',
      sorenessRegions: ['achilles_r'],
      sorenessLocation: 'Tendão de Aquiles (D)',
      moodScore: 8,
      readinessScore: 85,
    },
  };

  const symptomRow = buildCoachOverview(baseAthlete, undefined, today);
  assert.ok(
    symptomRow.reasons.some(
      (r) => r.text.includes('Dor Sintoma / Alerta 2/10') && r.text.includes('Tendão de Aquiles (D)') && !r.urgent
    )
  );

  baseAthlete.lastReadiness!.sorenessScore = 6;
  const urgentSymptomRow = buildCoachOverview(baseAthlete, undefined, today);
  assert.ok(urgentSymptomRow.reasons.some((r) => r.urgent && r.text.includes('Dor Sintoma / Alerta 6/10')));

  baseAthlete.lastReadiness!.sorenessType = 'doms';
  baseAthlete.lastReadiness!.sorenessScore = 5;
  const domsRow = buildCoachOverview(baseAthlete, undefined, today);
  assert.ok(domsRow.reasons.some((r) => r.text.includes('DOMS / Desconforto 5/10') && !r.urgent));
});
