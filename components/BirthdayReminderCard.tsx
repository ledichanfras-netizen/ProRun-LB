import React, { useEffect, useMemo } from 'react';
import { Cake, MessageCircle } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { getTodayDateString } from '../utils/time';
import {
  buildBirthdayWhatsAppUrl,
  formatBirthdayCountdown,
  getUpcomingBirthdays,
} from '../utils/birthdays';

interface BirthdayReminderCardProps {
  onOpenAthlete?: (athleteId: string) => void;
  windowDays?: number;
}

export function BirthdayReminderCard({
  onOpenAthlete,
  windowDays = 7,
}: BirthdayReminderCardProps) {
  const { athletes, userRole, theme, addNotification } = useApp();
  const today = getTodayDateString();
  const isLight = theme === 'light';

  const { todayBirthdays, upcomingBirthdays, all } = useMemo(
    () => (userRole === 'coach' ? getUpcomingBirthdays(athletes, today, windowDays) : { todayBirthdays: [], upcomingBirthdays: [], all: [] }),
    [athletes, today, userRole, windowDays]
  );

  // Send one in-app notification per day for each athlete celebrating today.
  useEffect(() => {
    if (userRole !== 'coach' || todayBirthdays.length === 0) return;

    for (const { athlete, info } of todayBirthdays) {
      const key = `notif_birthday_${athlete.id}_${today}`;
      try {
        if (localStorage.getItem(key)) continue;
        localStorage.setItem(key, 'true');
      } catch {
        // Ignore storage errors so UI stays resilient in restricted contexts.
      }
      const ageText = info.ageTurning ? ` (${info.ageTurning} anos)` : '';
      addNotification({
        title: `Aniversário hoje: ${athlete.name}`,
        message: `${athlete.name} completa mais um ano hoje${ageText}. Que tal enviar uma mensagem de parabéns no WhatsApp?`,
        type: 'info',
        category: 'system',
        link: '/',
      });
    }
  }, [userRole, todayBirthdays, today, addNotification]);

  if (userRole !== 'coach' || all.length === 0) return null;

  const hasToday = todayBirthdays.length > 0;
  const heading = hasToday
    ? todayBirthdays.length === 1
      ? 'Aniversariante de hoje'
      : 'Aniversariantes de hoje'
    : 'Próximos aniversários';

  return (
    <section
      aria-label="Lembretes de aniversário"
      className={`rounded-2xl border px-4 py-3.5 transition-colors ${
        hasToday
          ? isLight
            ? 'border-rose-300 bg-rose-50/90 text-slate-900'
            : 'border-rose-400/30 bg-rose-500/10 text-slate-100'
          : isLight
          ? 'border-emerald-200 bg-emerald-50/70 text-slate-900'
          : 'border-emerald-500/25 bg-emerald-500/10 text-slate-100'
      }`}
    >
      <div
        className={`flex items-center justify-between gap-2 pb-2 border-b ${
          hasToday
            ? isLight
              ? 'border-rose-200/80'
              : 'border-rose-400/20'
            : isLight
            ? 'border-emerald-200/80'
            : 'border-emerald-400/20'
        }`}
      >
        <h2 className="font-bold text-sm sm:text-base tracking-tight flex items-center gap-2 min-w-0">
          <Cake
            className={`shrink-0 ${
              hasToday
                ? isLight
                  ? 'text-rose-600'
                  : 'text-rose-300'
                : isLight
                ? 'text-emerald-700'
                : 'text-emerald-300'
            }`}
            size={17}
          />
          <span className="truncate">{heading}</span>
          <span
            className={`text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 ${
              hasToday
                ? isLight
                  ? 'text-rose-800'
                  : 'text-rose-200'
                : isLight
                ? 'text-emerald-800'
                : 'text-emerald-200'
            }`}
          >
            ({all.length})
          </span>
        </h2>

        {hasToday && upcomingBirthdays.length > 0 && (
          <span
            className={`text-xs font-medium whitespace-nowrap shrink-0 ${
              isLight ? 'text-slate-600' : 'text-slate-300'
            }`}
          >
            +{upcomingBirthdays.length} nos próximos {windowDays}d
          </span>
        )}
      </div>

      <div
        className={`divide-y ${
          hasToday
            ? isLight
              ? 'divide-rose-200/70'
              : 'divide-rose-400/15'
            : isLight
            ? 'divide-emerald-200/70'
            : 'divide-emerald-400/15'
        }`}
      >
        {all.map(({ athlete, info }) => {
          const countdown = formatBirthdayCountdown(info.daysUntil);
          const metaParts = [
            info.dayMonthLabel,
            info.ageTurning ? `${info.ageTurning} anos` : '',
            !athlete.phone ? 'sem telefone salvo' : '',
          ].filter(Boolean);

          return (
            <article
              key={athlete.id}
              className="py-2.5 first:pt-2.5 last:pb-0.5 flex items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline flex-wrap gap-x-1.5 gap-y-0.5">
                  {onOpenAthlete ? (
                    <button
                      type="button"
                      onClick={() => onOpenAthlete(athlete.id)}
                      className={`font-bold text-sm truncate max-w-full text-left hover:underline cursor-pointer ${
                        isLight ? 'text-slate-900' : 'text-white'
                      }`}
                    >
                      {athlete.name}
                    </button>
                  ) : (
                    <h3
                      className={`font-bold text-sm truncate max-w-full ${
                        isLight ? 'text-slate-900' : 'text-white'
                      }`}
                    >
                      {athlete.name}
                    </h3>
                  )}

                  <span
                    aria-hidden="true"
                    className={`text-xs ${isLight ? 'text-slate-400' : 'text-slate-500'}`}
                  >
                    ·
                  </span>
                  <span
                    className={`text-xs font-semibold tabular-nums whitespace-nowrap ${
                      info.isToday
                        ? isLight
                          ? 'text-rose-700'
                          : 'text-rose-300'
                        : isLight
                        ? 'text-emerald-800'
                        : 'text-emerald-300'
                    }`}
                  >
                    {countdown}
                  </span>
                </div>

                {metaParts.length > 0 && (
                  <p
                    className={`text-xs tabular-nums mt-0.5 truncate ${
                      isLight ? 'text-slate-600' : 'text-slate-300'
                    }`}
                  >
                    {metaParts.join(' · ')}
                  </p>
                )}
              </div>

              <a
                href={buildBirthdayWhatsAppUrl(athlete, info)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Enviar parabéns para ${athlete.name} no WhatsApp`}
                className={`inline-flex shrink-0 items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl font-semibold text-xs whitespace-nowrap transition-colors ${
                  info.isToday
                    ? 'bg-emerald-700 hover:bg-emerald-600 text-white'
                    : isLight
                    ? 'border border-emerald-700/25 text-emerald-800 hover:bg-emerald-500/10'
                    : 'border border-emerald-400/30 text-emerald-300 hover:bg-emerald-500/10'
                }`}
              >
                <MessageCircle size={15} />
                {info.isToday ? (
                  <>
                    <span className="sm:hidden">Parabéns</span>
                    <span className="hidden sm:inline">Parabéns no WhatsApp</span>
                  </>
                ) : (
                  <span>WhatsApp</span>
                )}
              </a>
            </article>
          );
        })}
      </div>
    </section>
  );
}
