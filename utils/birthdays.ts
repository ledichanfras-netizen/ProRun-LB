import type { Athlete } from '../types';

export interface BirthDateParts {
  year: number | null;
  month: number; // 1..12
  day: number;   // 1..31
}

export interface BirthdayInfo {
  birthMonth: number;
  birthDay: number;
  birthYear: number | null;
  nextDateStr: string;
  daysUntil: number;
  isToday: boolean;
  ageTurning: number | null;
  dayMonthLabel: string; // DD/MM
}

export interface AthleteBirthdayItem {
  athlete: Athlete;
  info: BirthdayInfo;
}

const MS_PER_DAY = 86_400_000;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function isValidCalendarDate(year: number | null, month: number, day: number): boolean {
  if (!Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  // Use a leap year when birth year is omitted so 29/02 stays valid.
  const checkYear = year !== null && Number.isInteger(year) && year >= 1900 && year <= 2100 ? year : 2000;
  const probe = new Date(Date.UTC(checkYear, month - 1, day));
  return (
    probe.getUTCFullYear() === checkYear &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

/** Parses YYYY-MM-DD, ISO timestamps, or DD/MM/YYYY into validated date parts. */
export function parseBirthDateParts(birthDate?: string | null): BirthDateParts | null {
  if (typeof birthDate !== 'string') return null;
  const trimmed = birthDate.trim();
  if (!trimmed) return null;

  // YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss...
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (!isValidCalendarDate(year, month, day)) return null;
    return { year, month, day };
  }

  // DD/MM/YYYY or DD/MM
  const brMatch = /^(\d{2})\/(\d{2})(?:\/(\d{4}))?$/.exec(trimmed);
  if (brMatch) {
    const day = Number(brMatch[1]);
    const month = Number(brMatch[2]);
    const year = brMatch[3] ? Number(brMatch[3]) : null;
    if (!isValidCalendarDate(year, month, day)) return null;
    return { year, month, day };
  }

  return null;
}

function parseTodayParts(todayStr: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec((todayStr || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidCalendarDate(year, month, day)) return null;
  return { year, month, day };
}

function resolveBirthdayDayInYear(month: number, day: number, year: number): number {
  if (month === 2 && day === 29 && !isLeapYear(year)) {
    return 28;
  }
  return day;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toUtcNoonMs(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day, 12, 0, 0);
}

/** Computes next birthday info relative to todayStr (YYYY-MM-DD). */
export function getNextBirthdayInfo(
  birthDate: string | undefined | null,
  todayStr: string
): BirthdayInfo | null {
  const parts = parseBirthDateParts(birthDate);
  const today = parseTodayParts(todayStr);
  if (!parts || !today) return null;

  const todayMs = toUtcNoonMs(today.year, today.month, today.day);

  let targetYear = today.year;
  let targetDay = resolveBirthdayDayInYear(parts.month, parts.day, targetYear);
  let targetMs = toUtcNoonMs(targetYear, parts.month, targetDay);

  if (targetMs < todayMs) {
    targetYear = today.year + 1;
    targetDay = resolveBirthdayDayInYear(parts.month, parts.day, targetYear);
    targetMs = toUtcNoonMs(targetYear, parts.month, targetDay);
  }

  const daysUntil = Math.round((targetMs - todayMs) / MS_PER_DAY);
  const rawAge = parts.year !== null ? targetYear - parts.year : null;
  const ageTurning = rawAge !== null && rawAge > 0 && rawAge < 130 ? rawAge : null;

  return {
    birthMonth: parts.month,
    birthDay: parts.day,
    birthYear: parts.year,
    nextDateStr: `${targetYear}-${pad2(parts.month)}-${pad2(targetDay)}`,
    daysUntil,
    isToday: daysUntil === 0,
    ageTurning,
    dayMonthLabel: `${pad2(targetDay)}/${pad2(parts.month)}`,
  };
}

export function isAthleteBirthdayToday(
  athlete: Pick<Athlete, 'birthDate'> | null | undefined,
  todayStr: string
): boolean {
  if (!athlete?.birthDate) return false;
  return getNextBirthdayInfo(athlete.birthDate, todayStr)?.isToday === true;
}

export function getUpcomingBirthdays(
  athletes: Athlete[],
  todayStr: string,
  windowDays = 7
): {
  todayBirthdays: AthleteBirthdayItem[];
  upcomingBirthdays: AthleteBirthdayItem[];
  all: AthleteBirthdayItem[];
} {
  const clampedWindow = Math.max(0, Math.floor(windowDays));
  const items: AthleteBirthdayItem[] = [];

  for (const athlete of athletes) {
    if (!athlete?.birthDate) continue;
    const info = getNextBirthdayInfo(athlete.birthDate, todayStr);
    if (!info || info.daysUntil > clampedWindow) continue;
    items.push({ athlete, info });
  }

  items.sort((a, b) => {
    if (a.info.daysUntil !== b.info.daysUntil) {
      return a.info.daysUntil - b.info.daysUntil;
    }
    return a.athlete.name.localeCompare(b.athlete.name, 'pt-BR');
  });

  return {
    todayBirthdays: items.filter((item) => item.info.isToday),
    upcomingBirthdays: items.filter((item) => !item.info.isToday),
    all: items,
  };
}

export function formatBirthdayCountdown(daysUntil: number): string {
  if (daysUntil <= 0) return 'Hoje';
  if (daysUntil === 1) return 'Amanhã';
  return `Em ${daysUntil} dias`;
}

export function normalizeBrazilianWhatsAppPhone(phone?: string | null): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  if (/^55\d{10,11}$/.test(digits)) return digits;
  return '';
}

export function getFirstName(fullName?: string | null): string {
  const first = (fullName || '').trim().split(/\s+/)[0];
  return first || 'atleta';
}

export function buildBirthdayWhatsAppUrl(
  athlete: Pick<Athlete, 'name' | 'phone'>,
  info?: Pick<BirthdayInfo, 'ageTurning' | 'isToday'>
): string {
  const phone = normalizeBrazilianWhatsAppPhone(athlete.phone);
  const firstName = getFirstName(athlete.name);

  let text: string;
  if (info?.isToday === false) {
    text = `Olá, ${firstName}! Passando para desejar um ótimo aniversário antecipado, muita saúde, alegria e ótimos quilômetros neste novo ciclo! 🎉🏃`;
  } else if (info?.ageTurning) {
    text = `Feliz aniversário, ${firstName}! 🎉 Parabéns pelos seus ${info.ageTurning} anos! Muita saúde, energia e grandes conquistas dentro e fora das pistas. Um forte abraço! — ProRun LB`;
  } else {
    text = `Feliz aniversário, ${firstName}! 🎉 Muita saúde, energia e grandes conquistas dentro e fora das pistas neste novo ciclo. Um forte abraço! — ProRun LB`;
  }

  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}
