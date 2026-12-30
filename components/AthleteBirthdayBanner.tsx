import React, { useEffect, useState } from 'react';
import { Cake, X } from 'lucide-react';
import type { Athlete } from '../types';
import { useApp } from '../contexts/AppContext';
import {
  getFirstName,
  getNextBirthdayInfo,
  isAthleteBirthdayToday,
} from '../utils/birthdays';

interface AthleteBirthdayBannerProps {
  athlete: Athlete | null | undefined;
  today: string;
  isLight?: boolean;
}

export function AthleteBirthdayBanner({
  athlete,
  today,
  isLight = false,
}: AthleteBirthdayBannerProps) {
  const { addNotification, userRole } = useApp();
  const isBirthday = isAthleteBirthdayToday(athlete, today);
  const info = isBirthday ? getNextBirthdayInfo(athlete?.birthDate, today) : null;
  const dismissKey = athlete ? `dismiss_birthday_banner_${athlete.id}_${today}` : '';

  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!dismissKey) {
      setDismissed(false);
      return;
    }
    try {
      setDismissed(localStorage.getItem(dismissKey) === 'true');
    } catch {
      setDismissed(false);
    }
  }, [dismissKey]);

  useEffect(() => {
    if (userRole !== 'athlete' || !isBirthday || !athlete) return;
    const notifKey = `notif_birthday_self_${athlete.id}_${today}`;
    try {
      if (localStorage.getItem(notifKey)) return;
      localStorage.setItem(notifKey, 'true');
    } catch {
      // Ignore storage errors in restricted contexts.
    }
    const firstName = getFirstName(athlete.name);
    addNotification({
      title: `Feliz aniversário, ${firstName}!`,
      message: info?.ageTurning
        ? `Parabéns pelos seus ${info.ageTurning} anos! Muita saúde, energia e ótimos quilômetros neste novo ciclo.`
        : 'Muita saúde, energia e grandes conquistas dentro e fora das pistas neste novo ciclo!',
      type: 'success',
      category: 'system',
      link: '/portal',
    });
  }, [userRole, isBirthday, athlete, today, info?.ageTurning, addNotification]);

  if (!isBirthday || !athlete || dismissed) return null;

  const firstName = getFirstName(athlete.name);

  const handleDismiss = () => {
    setDismissed(true);
    try {
      if (dismissKey) localStorage.setItem(dismissKey, 'true');
    } catch {
      // Ignore storage errors.
    }
  };

  return (
    <section
      aria-label="Mensagem de feliz aniversário"
      className={`relative rounded-2xl border p-4 sm:p-5 transition-colors ${
        isLight
          ? 'border-emerald-300 bg-gradient-to-r from-emerald-50 via-white to-amber-50 text-slate-900 shadow-sm'
          : 'border-emerald-400/35 bg-gradient-to-r from-emerald-950/70 via-slate-900 to-amber-950/40 text-white'
      }`}
    >
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Fechar mensagem de aniversário"
        className={`absolute top-2 right-2 inline-flex items-center justify-center w-9 h-9 rounded-xl transition-colors cursor-pointer ${
          isLight
            ? 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-800'
            : 'text-slate-400 hover:bg-white/10 hover:text-white'
        }`}
      >
        <X size={16} />
      </button>

      <div className="flex items-start gap-3.5 pr-8">
        <div
          className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
            isLight
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
          }`}
        >
          <Cake size={22} />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline flex-wrap gap-x-2 gap-y-0.5">
            <h2 className="text-base sm:text-lg font-black tracking-tight">
              Feliz aniversário, {firstName}!
            </h2>
            {info?.ageTurning && (
              <span
                className={`text-xs font-bold tabular-nums ${
                  isLight ? 'text-emerald-700' : 'text-emerald-300'
                }`}
              >
                {info.ageTurning} anos
              </span>
            )}
          </div>

          <p
            className={`text-xs sm:text-sm mt-1 leading-relaxed ${
              isLight ? 'text-slate-700' : 'text-slate-200'
            }`}
          >
            Toda a equipe ProRun LB deseja um novo ciclo cheio de saúde, alegria,
            constância e grandes conquistas nas corridas e na vida. Aproveite muito o seu dia!
          </p>
        </div>
      </div>
    </section>
  );
}
