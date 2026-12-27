import type { AthletePlan, StructuredWorkout, TrainingPace, TrainingWeek, WorkoutStep, WorkoutType } from '../types';
import { resolveWorkoutDate } from './planSchedule';
import { parseWorkoutTextToStructure } from './workoutParser';

type PlanWorkout = TrainingWeek['workouts'][number];

export interface ExportableWeekWorkout {
  dayIndex: number;
  dayName: string;
  date: string | null;
  type: WorkoutType;
  title: string;
  distanceKm: number;
  durationMinutes: number;
  workout: PlanWorkout;
  structured: StructuredWorkout;
  fileNameBase: string;
}

const FIT_EPOCH_MS = Date.UTC(1989, 11, 31, 0, 0, 0);
const FIT_CRC_TABLE = [
  0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401,
  0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400,
];

const BASE_ENUM = 0x00;
const BASE_STRING = 0x07;
const BASE_UINT16 = 0x84;
const BASE_UINT32 = 0x86;
const BASE_UINT32Z = 0x8c;

const FIT_MSG_FILE_ID = 0;
const FIT_MSG_WORKOUT = 26;
const FIT_MSG_WORKOUT_STEP = 27;

const FIT_FILE_TYPE_WORKOUT = 5;
const FIT_MANUFACTURER_DEV = 255;
const FIT_SPORT_GENERIC = 0;
const FIT_SPORT_RUNNING = 1;
const FIT_SPORT_CYCLING = 2;
const FIT_SPORT_SWIMMING = 5;

const FIT_DURATION_TIME = 0;
const FIT_DURATION_DISTANCE = 1;
const FIT_DURATION_OPEN = 5;

const FIT_TARGET_SPEED = 0;
const FIT_TARGET_OPEN = 2;

const FIT_INTENSITY_ACTIVE = 0;
const FIT_INTENSITY_REST = 1;
const FIT_INTENSITY_WARMUP = 2;
const FIT_INTENSITY_COOLDOWN = 3;

const NAME_FIELD_LEN = 24;

export function computeFitCrc16(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let crc = 0;
  for (let i = start; i < end; i++) {
    const byte = bytes[i];
    let tmp = FIT_CRC_TABLE[crc & 0x0f];
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ FIT_CRC_TABLE[byte & 0x0f];
    tmp = FIT_CRC_TABLE[crc & 0x0f];
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ FIT_CRC_TABLE[(byte >> 4) & 0x0f];
  }
  return crc & 0xffff;
}

const toAscii = (input?: string): string =>
  (input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const sanitizeFileSlug = (input?: string): string =>
  toAscii(input)
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '') || 'treino';

const writeFixedString = (target: Uint8Array, offset: number, size: number, value: string): void => {
  target.fill(0, offset, offset + size);
  const ascii = toAscii(value);
  const maxBytes = Math.max(0, size - 1);
  for (let i = 0; i < Math.min(ascii.length, maxBytes); i++) {
    target[offset + i] = ascii.charCodeAt(i);
  }
};

export function parsePaceToSecondsPerKm(pace?: string): number | null {
  if (!pace) return null;
  const match = pace.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const min = Number(match[1]);
  const sec = Number(match[2]);
  if (!Number.isFinite(min) || !Number.isFinite(sec) || sec >= 60) return null;
  const total = min * 60 + sec;
  return total >= 120 && total <= 1200 ? total : null;
}

export function paceRangeToSpeedMmPerSec(
  paceMin?: string,
  paceMax?: string
): { lowMmS: number; highMmS: number } | null {
  const secA = parsePaceToSecondsPerKm(paceMin);
  const secB = parsePaceToSecondsPerKm(paceMax);
  if (secA === null && secB === null) return null;

  const fastSec = secA !== null && secB !== null ? Math.min(secA, secB) : (secA ?? secB)!;
  const slowSec = secA !== null && secB !== null ? Math.max(secA, secB) : (secA ?? secB)!;

  // Give a narrow +/- 10s band when only a single pace was provided so watch alerts stay usable.
  const effectiveFast = secA !== null && secB !== null ? fastSec : Math.max(120, fastSec - 10);
  const effectiveSlow = secA !== null && secB !== null ? slowSec : Math.min(1200, slowSec + 10);

  const lowMmS = Math.max(500, Math.round(1_000_000 / effectiveSlow));
  const highMmS = Math.max(lowMmS + 1, Math.round(1_000_000 / effectiveFast));
  return { lowMmS, highMmS };
}

const mapWorkoutSport = (type?: string): number => {
  const norm = toAscii(type).toLowerCase();
  if (norm.includes('cicl')) return FIT_SPORT_CYCLING;
  if (norm.includes('natac')) return FIT_SPORT_SWIMMING;
  if (norm.includes('fortalec')) return FIT_SPORT_GENERIC;
  return FIT_SPORT_RUNNING;
};

const mapStepIntensity = (stepType: WorkoutStep['type']): number => {
  switch (stepType) {
    case 'warmup':
      return FIT_INTENSITY_WARMUP;
    case 'recovery':
      return FIT_INTENSITY_REST;
    case 'cooldown':
      return FIT_INTENSITY_COOLDOWN;
    case 'interval':
    case 'steady':
    default:
      return FIT_INTENSITY_ACTIVE;
  }
};

const pickZonePaceForType = (
  type: string,
  paces?: TrainingPace[]
): { min?: string; max?: string } => {
  if (!paces?.length) return {};
  const norm = toAscii(type).toLowerCase();
  let zone: TrainingPace['zone'] | null = null;
  if (norm.includes('regenerativ')) zone = 'Z1';
  else if (norm.includes('rodagem') || norm.includes('longao')) zone = 'Z2';
  else if (norm.includes('maraton')) zone = 'Z3';
  else if (norm.includes('limiar')) zone = 'Z4';
  else if (norm.includes('interval') || norm.includes('velocid') || norm.includes('prova')) zone = 'Z5';
  if (!zone) return {};
  const found = paces.find((p) => p.zone === zone);
  return found ? { min: found.minPace, max: found.maxPace } : {};
};

export function isGarminExportableWorkout(workout?: PlanWorkout | null): boolean {
  if (!workout?.type) return false;
  const norm = toAscii(workout.type).toLowerCase();
  if (norm === 'descanso' || norm === 'fortalecimento') return false;
  return true;
}

export function resolveStructuredWorkoutForExport(
  workout: PlanWorkout,
  athletePaces?: TrainingPace[]
): StructuredWorkout {
  if (workout.structuredWorkout?.steps?.length) {
    return workout.structuredWorkout;
  }

  const parsed = workout.customDescription
    ? parseWorkoutTextToStructure(workout.customDescription, workout.type, athletePaces)
    : null;
  if (parsed?.steps?.length) {
    return parsed;
  }

  const defaultPace = pickZonePaceForType(workout.type, athletePaces);
  const distKm = Number(workout.distance) || 0;
  const durMin = Number(workout.durationMinutes) || Number(workout.plannedDurationMinutes) || 0;

  let targetType: WorkoutStep['targetType'] = 'lap_button';
  let targetValue = 0;
  if (distKm > 0) {
    targetType = 'distance';
    targetValue = Math.round(distKm * 1000);
  } else if (durMin > 0) {
    targetType = 'time';
    targetValue = Math.round(durMin * 60);
  }

  return {
    title: workout.type,
    description: workout.customDescription || workout.type,
    steps: [
      {
        id: 'step-main',
        name: workout.type,
        type: 'steady',
        targetType,
        targetValue,
        ...(defaultPace.min ? { targetPaceMin: defaultPace.min } : {}),
        ...(defaultPace.max ? { targetPaceMax: defaultPace.max } : {}),
      },
    ],
  };
}

export function buildExportableWeekWorkouts(
  plan: AthletePlan,
  weekIndex: number,
  athletePaces?: TrainingPace[]
): ExportableWeekWorkout[] {
  const week = plan.weeks?.[weekIndex];
  if (!week) return [];
  const weekNumber = Number(week.weekNumber) || weekIndex + 1;

  return (week.workouts || [])
    .map((workout, dayIndex) => {
      if (!isGarminExportableWorkout(workout)) return null;
      const date = resolveWorkoutDate(plan, weekIndex, dayIndex);
      const structured = resolveStructuredWorkoutForExport(workout, athletePaces);
      const title =
        structured.title?.trim() ||
        `${workout.type}${Number(workout.distance) > 0 ? ` ${workout.distance}km` : ''}`;
      const datePrefix = date ? `${date}_` : `S${weekNumber}_D${dayIndex + 1}_`;
      return {
        dayIndex,
        dayName: workout.day || `Dia ${dayIndex + 1}`,
        date,
        type: workout.type,
        title,
        distanceKm: Number(workout.distance) || 0,
        durationMinutes: Number(workout.durationMinutes) || Number(workout.plannedDurationMinutes) || 0,
        workout,
        structured,
        fileNameBase: `${datePrefix}${sanitizeFileSlug(title)}`,
      } satisfies ExportableWeekWorkout;
    })
    .filter((item): item is ExportableWeekWorkout => item !== null);
}

interface FitFieldDef {
  fieldNum: number;
  size: number;
  baseType: number;
}

class FitWriter {
  private chunks: Uint8Array[] = [];
  private totalBytes = 0;

  push(bytes: Uint8Array): void {
    this.chunks.push(bytes);
    this.totalBytes += bytes.length;
  }

  defineMessage(localMsgNum: number, globalMsgNum: number, fields: FitFieldDef[]): void {
    const out = new Uint8Array(6 + fields.length * 3);
    const dv = new DataView(out.buffer);
    out[0] = 0x40 | (localMsgNum & 0x0f); // definition header
    out[1] = 0; // reserved
    out[2] = 0; // little-endian
    dv.setUint16(3, globalMsgNum, true);
    out[5] = fields.length;
    fields.forEach((f, idx) => {
      const off = 6 + idx * 3;
      out[off] = f.fieldNum;
      out[off + 1] = f.size;
      out[off + 2] = f.baseType;
    });
    this.push(out);
  }

  concatData(): Uint8Array {
    const data = new Uint8Array(this.totalBytes);
    let offset = 0;
    for (const chunk of this.chunks) {
      data.set(chunk, offset);
      offset += chunk.length;
    }
    return data;
  }
}

/**
 * Encodes a ProRun structured workout into a binary Garmin FIT Protocol 2.0 Workout file.
 * Can be copied directly into `GARMIN/NewFiles/` on any Garmin watch or imported by Intervals.icu.
 */
export function encodeGarminFitWorkout(params: {
  name: string;
  sportType?: string;
  steps: WorkoutStep[];
  createdAtMs?: number;
  serialNumber?: number;
}): Uint8Array {
  const steps = params.steps.length
    ? params.steps
    : [
        {
          id: 'default',
          name: params.name || 'Corrida',
          type: 'steady' as const,
          targetType: 'lap_button' as const,
          targetValue: 0,
        },
      ];

  const writer = new FitWriter();

  // 1. file_id (local 0)
  writer.defineMessage(0, FIT_MSG_FILE_ID, [
    { fieldNum: 0, size: 1, baseType: BASE_ENUM },
    { fieldNum: 1, size: 2, baseType: BASE_UINT16 },
    { fieldNum: 2, size: 2, baseType: BASE_UINT16 },
    { fieldNum: 3, size: 4, baseType: BASE_UINT32Z },
    { fieldNum: 4, size: 4, baseType: BASE_UINT32 },
  ]);
  const fileIdData = new Uint8Array(1 + 1 + 2 + 2 + 4 + 4);
  const fidView = new DataView(fileIdData.buffer);
  const fitTimestamp = Math.max(
    0,
    Math.floor(((params.createdAtMs ?? Date.now()) - FIT_EPOCH_MS) / 1000)
  );
  fileIdData[0] = 0x00;
  fileIdData[1] = FIT_FILE_TYPE_WORKOUT;
  fidView.setUint16(2, FIT_MANUFACTURER_DEV, true);
  fidView.setUint16(4, 1, true);
  fidView.setUint32(6, (params.serialNumber ?? 10001) >>> 0, true);
  fidView.setUint32(10, fitTimestamp >>> 0, true);
  writer.push(fileIdData);

  // 2. workout (local 1)
  writer.defineMessage(1, FIT_MSG_WORKOUT, [
    { fieldNum: 4, size: 1, baseType: BASE_ENUM },
    { fieldNum: 5, size: 4, baseType: BASE_UINT32Z },
    { fieldNum: 6, size: 2, baseType: BASE_UINT16 },
    { fieldNum: 8, size: NAME_FIELD_LEN, baseType: BASE_STRING },
  ]);
  const workoutData = new Uint8Array(1 + 1 + 4 + 2 + NAME_FIELD_LEN);
  const wktView = new DataView(workoutData.buffer);
  workoutData[0] = 0x01;
  workoutData[1] = mapWorkoutSport(params.sportType);
  wktView.setUint32(2, 0x00000020, true); // fitness equipment / standard workout capability bit
  wktView.setUint16(6, Math.min(steps.length, 65535), true);
  writeFixedString(workoutData, 8, NAME_FIELD_LEN, params.name || 'Treino ProRun');
  writer.push(workoutData);

  // 3. workout_step (local 2)
  writer.defineMessage(2, FIT_MSG_WORKOUT_STEP, [
    { fieldNum: 254, size: 2, baseType: BASE_UINT16 },
    { fieldNum: 0, size: NAME_FIELD_LEN, baseType: BASE_STRING },
    { fieldNum: 1, size: 1, baseType: BASE_ENUM },
    { fieldNum: 2, size: 4, baseType: BASE_UINT32 },
    { fieldNum: 3, size: 1, baseType: BASE_ENUM },
    { fieldNum: 4, size: 4, baseType: BASE_UINT32 },
    { fieldNum: 5, size: 4, baseType: BASE_UINT32 },
    { fieldNum: 6, size: 4, baseType: BASE_UINT32 },
    { fieldNum: 7, size: 1, baseType: BASE_ENUM },
  ]);

  steps.forEach((step, idx) => {
    const row = new Uint8Array(1 + 2 + NAME_FIELD_LEN + 1 + 4 + 1 + 4 + 4 + 4 + 1);
    const dv = new DataView(row.buffer);
    let pos = 0;
    row[pos++] = 0x02; // local msg 2
    dv.setUint16(pos, idx, true);
    pos += 2;
    writeFixedString(row, pos, NAME_FIELD_LEN, step.name || `Etapa ${idx + 1}`);
    pos += NAME_FIELD_LEN;

    let durationType = FIT_DURATION_OPEN;
    let durationValue = 0;
    if (step.targetType === 'time' && step.targetValue > 0) {
      durationType = FIT_DURATION_TIME;
      durationValue = Math.round(step.targetValue * 1000); // FIT time = ms
    } else if (step.targetType === 'distance' && step.targetValue > 0) {
      durationType = FIT_DURATION_DISTANCE;
      durationValue = Math.round(step.targetValue * 100); // FIT distance = cm
    }

    row[pos++] = durationType;
    dv.setUint32(pos, durationValue >>> 0, true);
    pos += 4;

    const speedTarget = paceRangeToSpeedMmPerSec(step.targetPaceMin, step.targetPaceMax);
    if (speedTarget) {
      row[pos++] = FIT_TARGET_SPEED;
      dv.setUint32(pos, 0, true);
      pos += 4;
      dv.setUint32(pos, speedTarget.lowMmS >>> 0, true);
      pos += 4;
      dv.setUint32(pos, speedTarget.highMmS >>> 0, true);
      pos += 4;
    } else {
      row[pos++] = FIT_TARGET_OPEN;
      dv.setUint32(pos, 0, true);
      pos += 4;
      dv.setUint32(pos, 0, true);
      pos += 4;
      dv.setUint32(pos, 0, true);
      pos += 4;
    }

    row[pos] = mapStepIntensity(step.type);
    writer.push(row);
  });

  const payload = writer.concatData();

  // Build 14-byte FIT header + payload + 2-byte trailing CRC-16
  const fileBytes = new Uint8Array(14 + payload.length + 2);
  const headerView = new DataView(fileBytes.buffer);
  fileBytes[0] = 14; // header size
  fileBytes[1] = 0x20; // protocol version 2.0
  headerView.setUint16(2, 2132, true); // profile version 21.32
  headerView.setUint32(4, payload.length >>> 0, true);
  fileBytes[8] = '.'.charCodeAt(0);
  fileBytes[9] = 'F'.charCodeAt(0);
  fileBytes[10] = 'I'.charCodeAt(0);
  fileBytes[11] = 'T'.charCodeAt(0);
  headerView.setUint16(12, computeFitCrc16(fileBytes, 0, 12), true);

  fileBytes.set(payload, 14);
  const fileCrc = computeFitCrc16(fileBytes, 0, 14 + payload.length);
  headerView.setUint16(14 + payload.length, fileCrc, true);

  return fileBytes;
}

// --- Zero-dependency PKZIP (STORE, method 0) builder with CRC-32 ---

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

const computeCrc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
};

export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

export function buildZipArchive(entries: ZipEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = entry.data;
    const crc = computeCrc32(data);

    // Local file header (30 bytes + name)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lhv = new DataView(localHeader.buffer);
    lhv.setUint32(0, 0x04034b50, true);
    lhv.setUint16(4, 20, true); // version needed
    lhv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lhv.setUint16(8, 0, true); // STORE (no compression)
    lhv.setUint16(10, 0, true); // mod time
    lhv.setUint16(12, 0x5521, true); // mod date
    lhv.setUint32(14, crc, true);
    lhv.setUint32(18, data.length >>> 0, true);
    lhv.setUint32(22, data.length >>> 0, true);
    lhv.setUint16(26, nameBytes.length, true);
    lhv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    // Central directory header (46 bytes + name)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cdv = new DataView(centralHeader.buffer);
    cdv.setUint32(0, 0x02014b50, true);
    cdv.setUint16(4, 20, true); // version made by
    cdv.setUint16(6, 20, true); // version needed
    cdv.setUint16(8, 0x0800, true); // UTF-8
    cdv.setUint16(10, 0, true); // STORE
    cdv.setUint16(12, 0, true);
    cdv.setUint16(14, 0x5521, true);
    cdv.setUint32(16, crc, true);
    cdv.setUint32(20, data.length >>> 0, true);
    cdv.setUint32(24, data.length >>> 0, true);
    cdv.setUint16(28, nameBytes.length, true);
    cdv.setUint16(30, 0, true);
    cdv.setUint16(32, 0, true);
    cdv.setUint16(34, 0, true);
    cdv.setUint16(36, 0, true);
    cdv.setUint32(38, 0, true);
    cdv.setUint32(42, offset >>> 0, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize >>> 0, true);
  ev.setUint32(16, offset >>> 0, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const result = new Uint8Array(totalSize);
  let pos = 0;
  for (const part of localParts) {
    result.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    result.set(part, pos);
    pos += part.length;
  }
  result.set(eocd, pos);
  return result;
}

export function triggerBinaryDownload(bytes: Uint8Array, fileName: string, mimeType: string): void {
  const blob = new Blob([bytes.slice()], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
