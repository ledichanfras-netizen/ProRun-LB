import type { WorkoutStep } from '../types';
import type { ExportableWeekWorkout } from './garminFitExport';

const formatDurationToken = (step: WorkoutStep): string => {
  if (step.targetType === 'distance' && step.targetValue > 0) {
    const meters = Math.round(step.targetValue);
    if (meters >= 1000 && meters % 100 === 0) {
      const km = meters / 1000;
      return `${Number.isInteger(km) ? km : km.toFixed(1)}km`;
    }
    return `${meters}m`;
  }
  if (step.targetType === 'time' && step.targetValue > 0) {
    const sec = Math.round(step.targetValue);
    if (sec >= 60 && sec % 60 === 0) {
      return `${sec / 60}m`;
    }
    if (sec > 60) {
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      return `${m}m${s}s`;
    }
    return `${sec}s`;
  }
  return 'press lap';
};

const formatPaceToken = (step: WorkoutStep): string => {
  const min = step.targetPaceMin?.trim();
  const max = step.targetPaceMax?.trim();
  if (min && max && min !== max) {
    // Intervals.icu expects faster-slower or min-max with /km Pace
    return `${min}-${max}/km Pace`;
  }
  if (min || max) {
    return `${min || max}/km Pace`;
  }
  return '';
};

const formatStepLine = (step: WorkoutStep): string => {
  const duration = formatDurationToken(step);
  const pace = formatPaceToken(step);
  const parts = [duration, pace].filter(Boolean);
  return `- ${parts.join(' ')}`;
};

interface GroupedBlock {
  kind: 'warmup' | 'cooldown' | 'main';
  repeat: number;
  lines: string[];
}

const signatureOf = (step: WorkoutStep): string =>
  `${step.type}|${step.targetType}|${step.targetValue}|${step.targetPaceMin || ''}|${step.targetPaceMax || ''}`;

const groupWorkoutSteps = (steps: WorkoutStep[]): GroupedBlock[] => {
  const blocks: GroupedBlock[] = [];
  let i = 0;

  while (i < steps.length) {
    const current = steps[i];

    // Standalone warmup / cooldown sections
    if (current.type === 'warmup') {
      const lines: string[] = [];
      while (i < steps.length && steps[i].type === 'warmup') {
        lines.push(formatStepLine(steps[i]));
        i += 1;
      }
      blocks.push({ kind: 'warmup', repeat: 1, lines });
      continue;
    }

    if (current.type === 'cooldown') {
      const lines: string[] = [];
      while (i < steps.length && steps[i].type === 'cooldown') {
        lines.push(formatStepLine(steps[i]));
        i += 1;
      }
      blocks.push({ kind: 'cooldown', repeat: 1, lines });
      continue;
    }

    // Try detecting consecutive repeated 2-step (interval + recovery) pattern
    if (i + 3 < steps.length) {
      const sigA = signatureOf(steps[i]);
      const sigB = signatureOf(steps[i + 1]);
      if (sigA === signatureOf(steps[i + 2]) && sigB === signatureOf(steps[i + 3])) {
        let repeats = 0;
        while (
          i + 1 < steps.length &&
          signatureOf(steps[i]) === sigA &&
          signatureOf(steps[i + 1]) === sigB
        ) {
          repeats += 1;
          i += 2;
        }
        blocks.push({
          kind: 'main',
          repeat: repeats,
          lines: [
            formatStepLine(steps[i - repeats * 2]),
            formatStepLine(steps[i - repeats * 2 + 1]),
          ],
        });
        continue;
      }
    }

    // Try detecting consecutive identical single-step repeats
    const sig = signatureOf(current);
    let count = 1;
    while (
      i + count < steps.length &&
      steps[i + count].type !== 'warmup' &&
      steps[i + count].type !== 'cooldown' &&
      signatureOf(steps[i + count]) === sig
    ) {
      count += 1;
    }
    blocks.push({
      kind: 'main',
      repeat: count,
      lines: [formatStepLine(current)],
    });
    i += count;
  }

  return blocks;
};

/**
 * Formats a single workout into canonical Intervals.icu Workout Builder syntax.
 * Pasting this into Intervals.icu syncs directly to the athlete's Garmin Connect calendar.
 */
export function formatWorkoutForIntervalsIcu(steps: WorkoutStep[]): string {
  if (!steps.length) return '';
  const blocks = groupWorkoutSteps(steps);
  const sections: string[] = [];

  for (const block of blocks) {
    if (block.kind === 'warmup') {
      sections.push(['Warmup', ...block.lines].join('\n'));
    } else if (block.kind === 'cooldown') {
      sections.push(['Cooldown', ...block.lines].join('\n'));
    } else if (block.repeat > 1) {
      sections.push([`Main Set ${block.repeat}x`, ...block.lines].join('\n'));
    } else {
      sections.push(['Main Set', ...block.lines].join('\n'));
    }
  }

  return sections.join('\n\n');
}

export function formatWeekForIntervalsIcu(
  items: ExportableWeekWorkout[],
  options: { weekNumber: number; athleteName?: string }
): string {
  const headerLines = [
    `# ProRun LB - Semana ${options.weekNumber}${options.athleteName ? ` (${options.athleteName})` : ''}`,
    '# Como enviar para o Garmin via Intervals.icu:',
    '# 1. Abra https://intervals.icu (conectado ao Garmin Connect).',
    '# 2. No calendario, clique no dia do treino > Add Workout > Run.',
    '# 3. Cole o bloco do treino correspondente e salve (vai direto para o relogio!).',
    '',
  ];

  const body = items.map((item) => {
    const datePart = item.date ? `${item.date} ` : '';
    const meta = [
      item.distanceKm > 0 ? `${item.distanceKm}km` : '',
      item.durationMinutes > 0 ? `${item.durationMinutes}min` : '',
    ]
      .filter(Boolean)
      .join(' • ');
    const workoutText = formatWorkoutForIntervalsIcu(item.structured.steps);
    return [
      `=== ${datePart}(${item.dayName}) — ${item.title}${meta ? ` [${meta}]` : ''} ===`,
      workoutText,
    ].join('\n');
  });

  return [...headerLines, body.join('\n\n---\n\n')].join('\n');
}
