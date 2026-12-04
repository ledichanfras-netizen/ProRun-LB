import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Trophy,
  Flame,
  Gauge,
  Activity,
  Clock,
  Footprints,
  Target,
  ChevronRight,
  FileBarChart2,
  UserCheck,
  Award,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { AthletePhoto, AthletePhotoEditor } from '../components/AthletePhoto';
import { MonthlyReportModal } from '../components/MonthlyReportModal';
import {
  computeRunnerPassportStats,
  formatGoalRemainingLabel,
  formatHoursMinutes,
  formatShortDateBr,
} from '../utils/athleteInsights';
import { getTodayDateString } from '../utils/time';

export default function AthleteProfile() {
  const { athletes, selectedAthleteId, updateAthlete, athletePlans, theme } = useApp();
  const isLight = theme === 'light';
  const athlete = athletes.find((a) => a.id === selectedAthleteId);
  const plan = athlete ? athletePlans[athlete.id] : undefined;
  const today = getTodayDateString();

  const [name, setName] = useState('');
  const [photo, setPhoto] = useState('');
  const [weight, setWeight] = useState('');
  const [height, setHeight] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [showReportModal, setShowReportModal] = useState(false);

  useEffect(() => {
    setName(athlete?.name || '');
    setPhoto(athlete?.profilePhoto || '');
    setWeight(String(athlete?.weight || ''));
    setHeight(String(athlete?.height || ''));
    setMessage('');
  }, [athlete?.id]);

  const passport = useMemo(
    () => computeRunnerPassportStats(athlete, plan, today),
    [athlete, plan, today]
  );

  if (!athlete) {
    return (
      <div className="max-w-3xl mx-auto p-6 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300">
        Selecione seu perfil para visualizar e editar seus dados.
      </div>
    );
  }

  const weightNum = Number(weight);
  const heightNum = Number(height);
  const bmi =
    weightNum > 0 && heightNum > 50
      ? (weightNum / Math.pow(heightNum / 100, 2)).toFixed(1)
      : null;

  const surface = isLight
    ? 'bg-white border-slate-200 text-slate-900'
    : 'bg-slate-900 border-slate-800 text-slate-100';
  const subtleBox = isLight
    ? 'bg-slate-50 border-slate-200/80'
    : 'bg-slate-950/60 border-slate-800';
  const muted = isLight ? 'text-slate-600' : 'text-slate-400';

  const finishedRacesCount =
    athlete.raceResults?.filter((r) => r.status === 'finished').length || 0;
  const streak = athlete.gamification?.streak || 0;
  const level = athlete.gamification?.level || 1;
  const xp = athlete.gamification?.xp || 0;

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12 min-w-0">
      {/* Passaporte do Corredor - Cabeçalho */}
      <section className={`rounded-3xl border p-6 sm:p-8 shadow-sm ${surface}`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-center gap-4 sm:gap-5 min-w-0">
            <AthletePhoto
              name={name || athlete.name}
              src={photo || athlete.profilePhoto}
              className="w-20 h-20 sm:w-24 sm:h-24 text-2xl rounded-3xl"
            />
            <div className="min-w-0">
              <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                Passaporte do Corredor
              </p>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight break-words mt-0.5">
                {athlete.name}
              </h1>
              <div className={`flex flex-wrap items-center gap-2 text-xs font-medium mt-2 ${muted}`}>
                <span>{passport.levelLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                  Índice {passport.currentVdot}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">Nível {level} ({xp} XP)</span>
                {streak > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                      <Flame className="w-3.5 h-3.5" /> {streak} treino(s) seguido(s)
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setShowReportModal(true)}
              className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileBarChart2 className="w-4 h-4" /> Relatório Mensal
            </button>
            <Link
              to="/achievements"
              className={`min-h-[44px] px-4 py-2.5 rounded-2xl border font-bold text-xs flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                isLight
                  ? 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  : 'border-slate-700 text-slate-200 hover:bg-slate-800'
              }`}
            >
              <Trophy className="w-4 h-4 text-amber-500" />
              {finishedRacesCount} prova(s) concluída(s)
            </Link>
          </div>
        </div>

        {/* Meta Atual & Contagem Regressiva */}
        <div className={`mt-6 p-4 sm:p-5 rounded-2xl border ${subtleBox}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Target className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                Meta atual
              </span>
              <span className="text-sm font-bold truncate">{passport.goalCountdown.goalTitle}</span>
            </div>
            <div className={`flex items-center gap-2 text-xs font-bold tabular-nums shrink-0 ${muted}`}>
              {passport.goalCountdown.daysRemaining !== null && (
                <span className="text-emerald-600 dark:text-emerald-400">
                  {formatGoalRemainingLabel(passport.goalCountdown.daysRemaining)}
                </span>
              )}
              {passport.goalCountdown.targetDate && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Alvo: {formatShortDateBr(passport.goalCountdown.targetDate)}</span>
                </>
              )}
            </div>
          </div>
          {passport.goalCountdown.targetDate && (
            <div className="mt-3">
              <div className={`h-2 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-slate-800'}`}>
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all"
                  style={{ width: `${passport.goalCountdown.progressPct}%` }}
                />
              </div>
              <p className={`text-[11px] mt-1.5 tabular-nums ${muted}`}>
                {passport.goalCountdown.progressPct}% do ciclo percorrido
              </p>
            </div>
          )}
        </div>

        {/* Resumo Vitalício */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
          <div className={`p-4 rounded-2xl border ${subtleBox}`}>
            <p className={`text-xs font-semibold flex items-center gap-1.5 ${muted}`}>
              <Activity className="w-3.5 h-3.5 text-emerald-500" /> Volume acumulado
            </p>
            <p className="text-2xl font-black tabular-nums mt-1.5">
              {passport.totalCompletedKm.toFixed(1)}{' '}
              <span className="text-xs font-bold">km</span>
            </p>
            <p className={`text-xs mt-1 tabular-nums ${muted}`}>
              {passport.totalCompletedWorkouts} treino(s) registrado(s)
            </p>
          </div>

          <div className={`p-4 rounded-2xl border ${subtleBox}`}>
            <p className={`text-xs font-semibold flex items-center gap-1.5 ${muted}`}>
              <Clock className="w-3.5 h-3.5 text-sky-500" /> Tempo em corrida
            </p>
            <p className="text-2xl font-black tabular-nums mt-1.5">
              {formatHoursMinutes(passport.totalRunningMinutes)}
            </p>
            <p className={`text-xs mt-1 tabular-nums ${muted}`}>
              {passport.averagePaceStr ? `Ritmo médio ${passport.averagePaceStr}` : 'Registre duração ou GPS'}
            </p>
          </div>

          <div className={`p-4 rounded-2xl border ${subtleBox}`}>
            <p className={`text-xs font-semibold flex items-center gap-1.5 ${muted}`}>
              <Gauge className="w-3.5 h-3.5 text-purple-500" /> Melhor parcial 1K
            </p>
            <p className="text-2xl font-black tabular-nums mt-1.5">
              {passport.gpsBest1k
                ? (passport.gpsBest1k.paceStr.includes('/km') ? passport.gpsBest1k.paceStr : `${passport.gpsBest1k.paceStr}/km`)
                : '--:--/km'}
            </p>
            <p className={`text-xs mt-1 tabular-nums ${muted}`}>
              {passport.gpsBest1k
                ? `Em ${formatShortDateBr(passport.gpsBest1k.date)}`
                : 'Via corrida com GPS'}
            </p>
          </div>

          <div className={`p-4 rounded-2xl border ${subtleBox}`}>
            <p className={`text-xs font-semibold flex items-center gap-1.5 ${muted}`}>
              <Footprints className="w-3.5 h-3.5 text-amber-500" /> Tênis principal
            </p>
            <p className="text-base font-black truncate mt-1.5">
              {passport.primaryShoe ? passport.primaryShoe.label : 'Não cadastrado'}
            </p>
            <p className={`text-xs mt-1 tabular-nums ${muted}`}>
              {passport.primaryShoe
                ? `${passport.primaryShoe.totalKm.toFixed(0)} km · ${passport.primaryShoe.usagePercent}% da vida útil`
                : 'Gerencie na aba Meus Tênis'}
            </p>
          </div>
        </div>
      </section>

      {/* Recordes Pessoais + Preditor de Tempos (Índice de Corrida) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <section className={`rounded-3xl border p-6 shadow-sm flex flex-col justify-between ${surface}`}>
          <div>
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base font-black tracking-tight flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-500" /> Recordes Pessoais (RPs)
                </h2>
                <p className={`text-xs mt-0.5 ${muted}`}>
                  Seus melhores tempos oficiais em provas de rua
                </p>
              </div>
              <Link
                to="/achievements"
                className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                Minhas Conquistas <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {passport.officialRecords.map((rec) => (
                <div key={rec.distanceKm} className={`p-4 rounded-2xl border ${subtleBox}`}>
                  <p className={`text-xs font-bold ${muted}`}>{rec.distanceLabel}</p>
                  <p className="text-xl font-black tabular-nums mt-1">
                    {rec.time || '--:--'}
                  </p>
                  <p className={`text-[11px] mt-1 truncate tabular-nums ${muted}`}>
                    {rec.time
                      ? `${rec.paceStr || ''} ${rec.raceName ? `· ${rec.raceName}` : ''}`
                      : 'Nenhuma prova registrada'}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className={`rounded-3xl border p-6 shadow-sm flex flex-col justify-between ${surface}`}>
          <div>
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base font-black tracking-tight flex items-center gap-2">
                  <Award className="w-4 h-4 text-purple-500" /> Potencial Estimado (Índice {passport.currentVdot})
                </h2>
                <p className={`text-xs mt-0.5 ${muted}`}>
                  Projeção de tempos em provas com base no seu Índice de Corrida atual
                </p>
              </div>
              <Link
                to="/assessments"
                className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                Ver Minhas Zonas <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {passport.predictions.map((pred) => (
                <div key={pred.distanceName} className={`p-4 rounded-2xl border ${subtleBox}`}>
                  <p className={`text-xs font-bold ${muted}`}>{pred.distanceName}</p>
                  <p className="text-xl font-black tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                    {pred.estimatedTime}
                  </p>
                  <p className={`text-[11px] mt-1 tabular-nums ${muted}`}>
                    Ritmo {pred.pace} · {pred.speedKmh}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Formulário de Dados Pessoais & Foto */}
      <form
        className={`rounded-3xl border p-6 sm:p-8 shadow-sm space-y-6 ${surface}`}
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          setMessage('');
          try {
            await updateAthlete(athlete.id, {
              name: name.trim(),
              profilePhoto: photo,
              weight: Number(weight),
              height: Number(height),
            });
            setMessage('Perfil salvo.');
          } catch {
            setMessage('Não foi possível sincronizar. Tente salvar novamente.');
          } finally {
            setSaving(false);
          }
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black tracking-tight flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-emerald-500" /> Dados Pessoais e Medidas
            </h2>
            <p className={`text-xs mt-0.5 ${muted}`}>
              Mantenha sua foto e medidas atualizadas para calibrar gasto calórico e perfil.
            </p>
          </div>
          {bmi && (
            <span className={`text-xs font-semibold tabular-nums ${muted}`}>
              IMC estimado: <strong className={isLight ? 'text-slate-900' : 'text-white'}>{bmi}</strong>
            </span>
          )}
        </div>

        <AthletePhotoEditor name={name} value={photo} onChange={setPhoto} />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="block font-bold text-sm md:col-span-1">
            Nome completo
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="pro-input w-full mt-2"
            />
          </label>
          <label className="block font-bold text-sm">
            Peso (kg)
            <input
              type="number"
              min="1"
              max="500"
              step="0.1"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              className="pro-input w-full mt-2 tabular-nums"
            />
          </label>
          <label className="block font-bold text-sm">
            Altura (cm)
            <input
              type="number"
              min="30"
              max="260"
              step="0.1"
              value={height}
              onChange={(e) => setHeight(e.target.value)}
              className="pro-input w-full mt-2 tabular-nums"
            />
          </label>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-8 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl py-3.5 font-black text-xs uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Salvando…' : 'Salvar perfil'}
          </button>
          {message && (
            <p role="status" className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
              {message}
            </p>
          )}
        </div>
      </form>

      <MonthlyReportModal
        isOpen={showReportModal}
        onClose={() => setShowReportModal(false)}
        athlete={athlete}
        plan={plan}
        today={today}
        isLight={isLight}
      />
    </div>
  );
}
