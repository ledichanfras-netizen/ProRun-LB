import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Athlete } from '../types';
import {
  buildBirthdayWhatsAppUrl,
  formatBirthdayCountdown,
  getNextBirthdayInfo,
  getUpcomingBirthdays,
  isAthleteBirthdayToday,
  parseBirthDateParts,
} from '../utils/birthdays';

function makeAthlete(id: string, name: string, birthDate?: string, phone = ''): Athlete {
  return {
    id,
    name,
    birthDate,
    phone,
  } as unknown as Athlete;
}

describe('parseBirthDateParts', () => {
  it('parses YYYY-MM-DD, ISO timestamps, and DD/MM/YYYY', () => {
    assert.deepEqual(parseBirthDateParts('1990-05-14'), { year: 1990, month: 5, day: 14 });
    assert.deepEqual(parseBirthDateParts('1990-05-14T15:30:00.000Z'), { year: 1990, month: 5, day: 14 });
    assert.deepEqual(parseBirthDateParts('14/05/1990'), { year: 1990, month: 5, day: 14 });
    assert.deepEqual(parseBirthDateParts('14/05'), { year: null, month: 5, day: 14 });
  });

  it('rejects empty and invalid dates', () => {
    assert.equal(parseBirthDateParts(''), null);
    assert.equal(parseBirthDateParts(undefined), null);
    assert.equal(parseBirthDateParts('1990-02-30'), null);
    assert.equal(parseBirthDateParts('2025-02-29'), null);
    assert.equal(parseBirthDateParts('32/01/1990'), null);
    assert.equal(parseBirthDateParts('invalid'), null);
  });
});

describe('getNextBirthdayInfo', () => {
  it('identifies birthday today and calculates age', () => {
    const info = getNextBirthdayInfo('1992-12-29', '2026-12-29');
    assert.ok(info);
    assert.equal(info.isToday, true);
    assert.equal(info.daysUntil, 0);
    assert.equal(info.ageTurning, 34);
    assert.equal(info.dayMonthLabel, '29/12');
    assert.equal(info.nextDateStr, '2026-12-29');
  });

  it('wraps around New Year accurately', () => {
    const info = getNextBirthdayInfo('1995-01-02', '2026-12-30');
    assert.ok(info);
    assert.equal(info.isToday, false);
    assert.equal(info.daysUntil, 3);
    assert.equal(info.ageTurning, 32);
    assert.equal(info.nextDateStr, '2027-01-02');
    assert.equal(info.dayMonthLabel, '02/01');
  });

  it('celebrates Feb 29 on Feb 28 in non-leap years and Feb 29 in leap years', () => {
    const nonLeap = getNextBirthdayInfo('2000-02-29', '2026-02-28');
    assert.ok(nonLeap);
    assert.equal(nonLeap.isToday, true);
    assert.equal(nonLeap.daysUntil, 0);
    assert.equal(nonLeap.dayMonthLabel, '28/02');
    assert.equal(nonLeap.ageTurning, 26);

    const leap = getNextBirthdayInfo('2000-02-29', '2028-02-28');
    assert.ok(leap);
    assert.equal(leap.isToday, false);
    assert.equal(leap.daysUntil, 1);
    assert.equal(leap.dayMonthLabel, '29/02');
    assert.equal(leap.ageTurning, 28);
  });
});

describe('getUpcomingBirthdays & isAthleteBirthdayToday', () => {
  it('filters within windowDays and sorts by daysUntil then name', () => {
    const athletes = [
      makeAthlete('1', 'Carlos Souza', '1990-01-03'),
      makeAthlete('2', 'Bruna Lima', '1994-12-29'),
      makeAthlete('3', 'Ana Costa', '1988-12-29'),
      makeAthlete('4', 'Diego Alves', '1991-01-10'), // 12 days out - excluded from 7d window
      makeAthlete('5', 'Eva Rocha', '1993-12-28'),   // yesterday - wraps to next year
      makeAthlete('6', 'Sem Data', undefined),
    ];

    const result = getUpcomingBirthdays(athletes, '2026-12-29', 7);
    assert.deepEqual(
      result.todayBirthdays.map((i) => i.athlete.name),
      ['Ana Costa', 'Bruna Lima']
    );
    assert.deepEqual(
      result.upcomingBirthdays.map((i) => i.athlete.name),
      ['Carlos Souza']
    );
    assert.equal(result.upcomingBirthdays[0].info.daysUntil, 5);

    assert.equal(isAthleteBirthdayToday(athletes[1], '2026-12-29'), true);
    assert.equal(isAthleteBirthdayToday(athletes[0], '2026-12-29'), false);
    assert.equal(isAthleteBirthdayToday(null, '2026-12-29'), false);
  });

  it('formats countdown labels in Portuguese', () => {
    assert.equal(formatBirthdayCountdown(0), 'Hoje');
    assert.equal(formatBirthdayCountdown(1), 'Amanhã');
    assert.equal(formatBirthdayCountdown(4), 'Em 4 dias');
  });
});

describe('buildBirthdayWhatsAppUrl', () => {
  it('normalizes 10/11-digit Brazilian phones and preserves 55 prefix', () => {
    const url11 = buildBirthdayWhatsAppUrl(
      makeAthlete('1', 'João Pedro', '1995-12-29', '(11) 98765-4321'),
      { isToday: true, ageTurning: 31 }
    );
    assert.ok(url11.startsWith('https://wa.me/5511987654321?text='));
    assert.ok(decodeURIComponent(url11).includes('João'));
    assert.ok(decodeURIComponent(url11).includes('31 anos'));

    const url55 = buildBirthdayWhatsAppUrl(
      makeAthlete('2', 'Maria Silva', '1995-12-29', '+55 21 99999-0000'),
      { isToday: true, ageTurning: null }
    );
    assert.ok(url55.startsWith('https://wa.me/5521999990000?text='));

    const urlNoPhone = buildBirthdayWhatsAppUrl(
      makeAthlete('3', 'Lucas Mendes', '1995-01-02', ''),
      { isToday: false, ageTurning: 32 }
    );
    assert.ok(urlNoPhone.startsWith('https://wa.me/?text='));
    assert.ok(decodeURIComponent(urlNoPhone).includes('antecipado'));
  });
});
