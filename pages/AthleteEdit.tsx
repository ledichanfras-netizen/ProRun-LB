import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  Calendar,
  Check,
  ChevronDown,
  Info,
  Trophy,
  X,
} from 'lucide-react';
import { AthletePhoto, AthletePhotoEditor } from '../components/AthletePhoto';
import { useApp } from '../contexts/AppContext';
import { Athlete, ExperienceLevel } from '../types';
import { getAppNow } from '../utils/time';

function calculateAgeFromBirthDate(birthDate?: string): number | null {
  if (!birthDate) return null;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate.trim());
  const today = getAppNow();
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    if (!Number.isFinite(year) || year < 1900) return null;
    let age = today.getFullYear() - year;
    const monthDiff = today.getMonth() - month;
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < day)) {
      age--;
    }
    return Math.max(0, age);
  }
  const parsed = new Date(birthDate);
  if (Number.isNaN(parsed.getTime())) return null;
  let age = today.getFullYear() - parsed.getFullYear();
  const monthDiff = today.getMonth() - parsed.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < parsed.getDate())) {
    age--;
  }
  return Math.max(0, age);
}

const INITIAL_FORM: Partial<Athlete> = {
  name: '',
  age: 0,
  birthDate: '',
  weight: 0,
  height: 0,
  experience: 'Iniciante',
  email: '',
  injuryHistory: '',
  gender: 'male',
  trackMenstrual: false,
  profilePhoto: '',
};

const AthleteEdit: React.FC = () => {
  const { athleteId } = useParams<{ athleteId?: string }>();
  const navigate = useNavigate();
  const { athletes, addAthlete, updateAthlete, setSelectedAthleteId, isLoading, theme } = useApp();

  const isEditMode = Boolean(athleteId);
  const athlete = useMemo(
    () => (athleteId ? athletes.find((a) => a.id === athleteId) : undefined),
    [athletes, athleteId]
  );

  const [formData, setFormData] = useState<Partial<Athlete>>(INITIAL_FORM);
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [showLevelGuide, setShowLevelGuide] = useState(false);

  const isLight = theme === 'light';

  useEffect(() => {
    const mainScroller = document.querySelector('main');
    if (mainScroller) {
      mainScroller.scrollTo({ top: 0, behavior: 'auto' });
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [athleteId]);

  useEffect(() => {
    setErrorMessage('');
    if (!isEditMode) {
      setFormData(INITIAL_FORM);
      return;
    }
    if (athlete) {
      setFormData({
        ...INITIAL_FORM,
        ...athlete,
      });
    }
  }, [isEditMode, athlete]);

  const computedAge = useMemo(
    () => calculateAgeFromBirthDate(formData.birthDate) ?? (formData.age || null),
    [formData.birthDate, formData.age]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || photoBusy) return;

    const trimmedName = (formData.name || '').trim();
    if (!trimmedName) {
      setErrorMessage('Informe o nome completo do atleta.');
      return;
    }

    const calculatedAge = calculateAgeFromBirthDate(formData.birthDate) ?? (formData.age || 0);
    const dataToSave: Partial<Athlete> = {
      ...formData,
      name: trimmedName,
      email: (formData.email || '').trim(),
      age: calculatedAge,
    };

    setSaving(true);
    setErrorMessage('');
    try {
      if (isEditMode && athlete) {
        await updateAthlete(athlete.id, dataToSave);
      } else {
        await addAthlete({
          ...(dataToSave as Athlete),
          id: crypto.randomUUID(),
          metrics: { vdot: 30, test3kTime: '00:00' },
          assessmentHistory: [],
        });
      }
      navigate('/athletes');
    } catch {
      setErrorMessage('Não foi possível sincronizar o perfil. Tente salvar novamente.');
    } finally {
      setSaving(false);
    }
  };

  const surfaceCard = isLight
    ? 'bg-white border-slate-200 text-slate-900 shadow-lg'
    : 'bg-slate-900 border-slate-800 text-white shadow-2xl';
  const mutedText = isLight ? 'text-slate-600' : 'text-slate-400';
  const dividerClass = isLight ? 'border-slate-200' : 'border-slate-800';
  const secondaryButtonClass = isLight
    ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200'
    : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700';

  if (isEditMode && isLoading && !athlete) {
    return (
      <div className="max-w-4xl mx-auto py-16 flex flex-col items-center justify-center gap-3">
        <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
        <p className={`text-sm font-medium ${mutedText}`}>Carregando perfil do atleta...</p>
      </div>
    );
  }

  if (isEditMode && !athlete) {
    return (
      <div className={`max-w-2xl mx-auto rounded-3xl border p-8 text-center space-y-5 ${surfaceCard}`}>
        <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center mx-auto">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl font-black uppercase italic tracking-tight">Atleta não encontrado</h1>
          <p className={`text-sm ${mutedText}`}>
            O cadastro solicitado não está disponível ou foi removido do elenco.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/athletes')}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs uppercase italic tracking-wider transition-colors whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          Voltar para Atletas
        </button>
      </div>
    );
  }

  const finishedRacesCount = athlete?.raceResults?.filter((r) => r.status === 'finished').length || 0;

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
      {showLevelGuide && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
          onClick={() => setShowLevelGuide(false)}
        >
          <div
            className={`rounded-3xl border p-6 sm:p-8 max-w-lg w-full space-y-5 ${surfaceCard}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center gap-4">
              <h2 className="text-xl font-black uppercase italic tracking-tight flex items-center gap-2">
                <Info className="w-5 h-5 text-emerald-500 shrink-0" />
                Guia de Níveis Técnicos
              </h2>
              <button
                type="button"
                onClick={() => setShowLevelGuide(false)}
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition-colors ${secondaryButtonClass}`}
                aria-label="Fechar guia"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className={`divide-y ${dividerClass}`}>
              <div className="py-3">
                <p className="font-black text-xs uppercase text-amber-500 mb-1">Iniciante</p>
                <p className={`text-sm ${mutedText}`}>
                  Começou a correr recentemente ou corre de forma irregular. Foco em adaptação e constância.
                </p>
              </div>
              <div className="py-3">
                <p className="font-black text-xs uppercase text-emerald-500 mb-1">Intermediário</p>
                <p className={`text-sm ${mutedText}`}>
                  Corre há mais de 6 meses, já completou provas de 5k ou 10k. Busca melhorar tempos.
                </p>
              </div>
              <div className="py-3">
                <p className="font-black text-xs uppercase text-blue-500 mb-1">Avançado</p>
                <p className={`text-sm ${mutedText}`}>
                  Treina com volume consistente, foca em performance e provas de longa distância (21k/42k).
                </p>
              </div>
              <div className="py-3">
                <p className="font-black text-xs uppercase text-purple-500 mb-1">Elite</p>
                <p className={`text-sm ${mutedText}`}>
                  Alta performance, treinos diários ou bi-diários, busca pódios e índices oficiais.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowLevelGuide(false)}
              className="w-full min-h-[48px] bg-emerald-600 hover:bg-emerald-700 text-white py-3 px-6 rounded-2xl font-black text-xs uppercase italic tracking-widest transition-colors"
            >
              Entendi
            </button>
          </div>
        </div>
      )}

      {/* Top Navigation & Page Title */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => navigate('/athletes')}
            className={`inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl text-xs font-black uppercase italic tracking-wider transition-colors whitespace-nowrap ${secondaryButtonClass}`}
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            Voltar para Atletas
          </button>
          <div className={`flex items-center gap-2 text-xs font-medium ${mutedText}`}>
            <span>Gestão de Atletas</span>
            <span aria-hidden="true">/</span>
            <span>{isEditMode ? 'Editar Perfil' : 'Novo Atleta'}</span>
          </div>
        </div>

        {isEditMode && athlete && (
          <button
            type="button"
            onClick={() => {
              setSelectedAthleteId(athlete.id);
              navigate('/achievements');
            }}
            className={`inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${secondaryButtonClass}`}
          >
            <Trophy className="w-4 h-4 text-emerald-500 shrink-0" />
            Conquistas e Provas ({finishedRacesCount})
          </button>
        )}
      </div>

      {/* Main Profile Form Surface */}
      <form onSubmit={handleSubmit} className={`rounded-3xl border p-6 sm:p-8 space-y-8 ${surfaceCard}`}>
        {/* Profile Header */}
        <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b ${dividerClass}`}>
          <div className="flex items-center gap-4 min-w-0">
            <AthletePhoto
              name={formData.name || athlete?.name || 'Atleta'}
              src={formData.profilePhoto}
              className="w-16 h-16"
            />
            <div className="min-w-0">
              <h1 className="text-2xl sm:text-3xl font-black uppercase italic tracking-tight truncate">
                {isEditMode ? athlete?.name || 'Editar Perfil' : 'Cadastrar Novo Atleta'}
              </h1>
              {isEditMode && athlete ? (
                <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium mt-1 tabular-nums ${mutedText}`}>
                  <span>{athlete.email || 'Sem e-mail cadastrado'}</span>
                  <span aria-hidden="true">·</span>
                  <span>Índice {athlete.metrics?.vdot ?? '--'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{athlete.experience}</span>
                  {computedAge !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{computedAge} anos</span>
                    </>
                  )}
                </div>
              ) : (
                <p className={`text-sm mt-1 ${mutedText}`}>
                  Preencha os dados pessoais, biometria e nível técnico do atleta.
                </p>
              )}
            </div>
          </div>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="p-4 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-500 dark:text-red-400 text-sm font-bold flex items-center gap-3"
          >
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Photo Section */}
        <div className={`pb-8 border-b ${dividerClass}`}>
          <AthletePhotoEditor
            name={formData.name || 'Aluno'}
            value={formData.profilePhoto}
            onBusyChange={setPhotoBusy}
            onChange={(profilePhoto) => setFormData((prev) => ({ ...prev, profilePhoto }))}
          />
        </div>

        {/* Personal Info Section */}
        <section className={`space-y-5 pb-8 border-b ${dividerClass}`}>
          <h2 className="text-sm font-black uppercase italic tracking-wider text-emerald-500">
            Dados Pessoais e Acesso
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label htmlFor="athlete-name" className="pro-label">
                Nome Completo
              </label>
              <input
                id="athlete-name"
                className="pro-input w-full"
                placeholder="Ex: João das Neves"
                value={formData.name || ''}
                onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                required
              />
            </div>

            <div>
              <label htmlFor="athlete-email" className="pro-label">
                Email Profissional
              </label>
              <input
                id="athlete-email"
                type="email"
                className="pro-input w-full"
                placeholder="atleta@pro.com"
                value={formData.email || ''}
                onChange={(e) => setFormData((prev) => ({ ...prev, email: e.target.value }))}
              />
            </div>

            <div>
              <label htmlFor="athlete-birthdate" className="pro-label flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" /> Data de Nascimento (Senha)
                </span>
                {computedAge !== null && (
                  <span className={`tabular-nums text-[11px] font-bold normal-case ${mutedText}`}>
                    {computedAge} anos
                  </span>
                )}
              </label>
              <input
                id="athlete-birthdate"
                type="date"
                className="pro-input w-full uppercase"
                value={formData.birthDate || ''}
                onChange={(e) => setFormData((prev) => ({ ...prev, birthDate: e.target.value }))}
                required
              />
            </div>

            <div>
              <label htmlFor="athlete-gender" className="pro-label">
                Gênero Biológico
              </label>
              <div className="relative">
                <select
                  id="athlete-gender"
                  className="pro-input w-full appearance-none pr-10"
                  value={formData.gender || 'male'}
                  onChange={(e) => {
                    const val = e.target.value as 'male' | 'female';
                    setFormData((prev) => ({
                      ...prev,
                      gender: val,
                      trackMenstrual: val === 'female' ? prev.trackMenstrual ?? true : false,
                    }));
                  }}
                  required
                >
                  <option value="male" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">
                    Masculino
                  </option>
                  <option value="female" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">
                    Feminino
                  </option>
                </select>
                <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              </div>
            </div>

            {formData.gender === 'female' && (
              <div className="md:col-span-2">
                <label
                  htmlFor="trackMenstrual"
                  className={`inline-flex items-center gap-3 min-h-[44px] px-4 py-3 rounded-2xl border cursor-pointer select-none ${
                    isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-white/5 border-white/10 text-white'
                  }`}
                >
                  <input
                    type="checkbox"
                    id="trackMenstrual"
                    className="rounded border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-emerald-500 focus:ring-emerald-500 h-5 w-5"
                    checked={Boolean(formData.trackMenstrual)}
                    onChange={(e) => setFormData((prev) => ({ ...prev, trackMenstrual: e.target.checked }))}
                  />
                  <span className="text-sm font-bold">Acompanhar Ciclo Menstrual</span>
                </label>
              </div>
            )}
          </div>
        </section>

        {/* Biometrics & Technical Level */}
        <section className={`space-y-5 pb-8 border-b ${dividerClass}`}>
          <h2 className="text-sm font-black uppercase italic tracking-wider text-emerald-500">
            Biometria e Nível Técnico
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div>
              <label htmlFor="athlete-experience" className="pro-label flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5" /> Nível Técnico
                </span>
                <button
                  type="button"
                  onClick={() => setShowLevelGuide(true)}
                  className="text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider"
                >
                  <Info className="w-3.5 h-3.5" />
                  Guia
                </button>
              </label>
              <div className="relative">
                <select
                  id="athlete-experience"
                  className="pro-input w-full appearance-none pr-10"
                  value={formData.experience || 'Iniciante'}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, experience: e.target.value as ExperienceLevel }))
                  }
                  required
                >
                  <option value="Iniciante" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">
                    Iniciante
                  </option>
                  <option value="Intermediário" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">
                    Intermediário
                  </option>
                  <option value="Avançado" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">
                    Avançado
                  </option>
                  <option value="Elite" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">
                    Elite
                  </option>
                </select>
                <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              </div>
            </div>

            <div>
              <label htmlFor="athlete-weight" className="pro-label">
                Peso (kg)
              </label>
              <input
                id="athlete-weight"
                type="number"
                step="0.1"
                min="0"
                className="pro-input w-full tabular-nums"
                placeholder="00.0"
                value={formData.weight === 0 ? '' : formData.weight ?? ''}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setFormData((prev) => ({ ...prev, weight: Number(e.target.value) }))}
              />
            </div>

            <div>
              <label htmlFor="athlete-height" className="pro-label">
                Altura (cm)
              </label>
              <input
                id="athlete-height"
                type="number"
                min="0"
                className="pro-input w-full tabular-nums"
                placeholder="000"
                value={formData.height === 0 ? '' : formData.height ?? ''}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setFormData((prev) => ({ ...prev, height: Number(e.target.value) }))}
              />
            </div>
          </div>
        </section>

        {/* Medical / Injury Notes */}
        <section className="space-y-3">
          <label htmlFor="athlete-injury" className="pro-label flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" /> Histórico de Lesões / Observações Médicas
          </label>
          <textarea
            id="athlete-injury"
            className="pro-input w-full h-28 py-3 resize-y"
            placeholder="Ex: Lesão no tendão de Aquiles em 2024. Sensibilidade no joelho esquerdo. Asma leve."
            value={formData.injuryHistory || ''}
            onChange={(e) => setFormData((prev) => ({ ...prev, injuryHistory: e.target.value }))}
          />
        </section>

        {/* Actions */}
        <div className={`flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-4 border-t ${dividerClass}`}>
          <button
            type="button"
            onClick={() => navigate('/athletes')}
            className={`min-h-[48px] px-6 py-3 rounded-2xl font-black text-xs uppercase tracking-widest italic transition-colors whitespace-nowrap ${secondaryButtonClass}`}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving || photoBusy}
            className="min-h-[48px] px-8 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-black text-xs uppercase italic tracking-widest shadow-lg shadow-emerald-500/20 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Check className="w-4 h-4 shrink-0" />
            {saving
              ? 'Salvando...'
              : photoBusy
                ? 'Processando foto...'
                : isEditMode
                  ? 'Atualizar Dados'
                  : 'Salvar Atleta'}
          </button>
        </div>
      </form>
    </div>
  );
};

export default AthleteEdit;
