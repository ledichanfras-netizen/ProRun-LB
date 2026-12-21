import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, RotateCcw, Search, X } from 'lucide-react';
import type { Workout, WorkoutType } from '../types';

interface LibraryWorkoutPickerModalProps {
  workouts: Workout[];
  targetLabel?: string;
  currentWorkoutType?: WorkoutType | string;
  onSelect: (workout: Workout) => void;
  onClose: () => void;
}

type DistanceFilter = 'TODAS' | '5k' | '10k' | '21k' | '42k';
type SortOption = 'default' | 'dist_asc' | 'dist_desc' | 'dur_asc' | 'dur_desc';

const TYPE_ALIAS: Record<string, string> = {
  Recovery: 'Regenerativo',
  Regenerativo: 'Regenerativo',
  'Long Run': 'Longão',
  Longão: 'Longão',
  Tempo: 'Limiar',
  Limiar: 'Limiar',
  Interval: 'Intervalado',
  Intervalado: 'Intervalado',
  Marathon: 'Maratona',
  Maratona: 'Maratona',
  Speed: 'Velocidade',
  Velocidade: 'Velocidade',
  Strength: 'Fortalecimento',
  Fortalecimento: 'Fortalecimento',
  Prova: 'Prova',
};

const TYPE_ORDER = [
  'Regenerativo',
  'Limiar',
  'Intervalado',
  'Longão',
  'Velocidade',
  'Maratona',
  'Fortalecimento',
  'Prova',
];

const DISTANCE_OPTIONS: Array<{ key: DistanceFilter; label: string }> = [
  { key: 'TODAS', label: 'Todas dist.' },
  { key: '5k', label: '5K' },
  { key: '10k', label: '10K' },
  { key: '21k', label: '21K' },
  { key: '42k', label: '42K' },
];

const ZONES = ['Z1', 'Z2', 'Z3', 'Z4', 'Z5'] as const;

const normalizeText = (value?: string): string =>
  (value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const normalizeType = (type?: string): string => {
  if (!type) return 'Outro';
  return TYPE_ALIAS[type] || type;
};

const getTypeBadgeClass = (type?: string): string => {
  switch (normalizeType(type)) {
    case 'Regenerativo':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30';
    case 'Limiar':
      return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30';
    case 'Intervalado':
      return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30';
    case 'Longão':
      return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30';
    case 'Velocidade':
      return 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-500/30';
    case 'Maratona':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30';
    case 'Fortalecimento':
      return 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/15 dark:text-purple-300 dark:border-purple-500/30';
    case 'Prova':
      return 'bg-yellow-50 text-yellow-800 border-yellow-200 dark:bg-yellow-500/15 dark:text-yellow-300 dark:border-yellow-500/30';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
};

const matchesDistanceFilter = (w: Workout, filter: DistanceFilter): boolean => {
  if (filter === 'TODAS') return true;
  const titleNorm = normalizeText(w.title);
  const km = Number(w.distanceKm) || 0;
  if (filter === '5k') return titleNorm.includes('5k') || (km >= 4 && km <= 7);
  if (filter === '10k') return titleNorm.includes('10k') || (km >= 8 && km <= 12);
  if (filter === '21k') return titleNorm.includes('21k') || titleNorm.includes('meia') || (km >= 13 && km <= 23);
  if (filter === '42k') return titleNorm.includes('42k') || titleNorm.includes('maratona') || km >= 24;
  return true;
};

const matchesZoneFilter = (w: Workout, zone: string): boolean => {
  if (zone === 'TODAS') return true;
  const haystack = `${w.title || ''} ${w.description || ''}`;
  return new RegExp(`\\b${zone}\\b`, 'i').test(haystack);
};

export const LibraryWorkoutPickerModal: React.FC<LibraryWorkoutPickerModalProps> = ({
  workouts,
  targetLabel,
  currentWorkoutType,
  onSelect,
  onClose,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedType, setSelectedType] = useState<string>('TODOS');
  const [selectedDistance, setSelectedDistance] = useState<DistanceFilter>('TODAS');
  const [selectedZone, setSelectedZone] = useState<string>('TODAS');
  const [sortBy, setSortBy] = useState<SortOption>('default');

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const typeTabs = useMemo(() => {
    const counts = new Map<string, number>();
    workouts.forEach((w) => {
      const normalized = normalizeType(w.type);
      counts.set(normalized, (counts.get(normalized) || 0) + 1);
    });
    const orderedKeys = [
      ...TYPE_ORDER.filter((k) => counts.has(k)),
      ...Array.from(counts.keys()).filter((k) => !TYPE_ORDER.includes(k)).sort(),
    ];
    return [
      { key: 'TODOS', label: 'Todos', count: workouts.length },
      ...orderedKeys.map((key) => ({ key, label: key, count: counts.get(key) || 0 })),
    ];
  }, [workouts]);

  const availableZones = useMemo(
    () => ZONES.filter((z) => workouts.some((w) => matchesZoneFilter(w, z))),
    [workouts]
  );

  const normalizedCurrentType = currentWorkoutType ? normalizeType(currentWorkoutType) : '';
  const canQuickMatchCurrentType =
    Boolean(normalizedCurrentType) &&
    normalizedCurrentType !== 'Descanso' &&
    selectedType !== normalizedCurrentType &&
    typeTabs.some((t) => t.key === normalizedCurrentType);

  const hasActiveFilters =
    Boolean(searchTerm.trim()) ||
    selectedType !== 'TODOS' ||
    selectedDistance !== 'TODAS' ||
    selectedZone !== 'TODAS' ||
    sortBy !== 'default';

  const filteredWorkouts = useMemo(() => {
    const query = normalizeText(searchTerm.trim());
    const result = workouts.filter((w) => {
      if (selectedType !== 'TODOS' && normalizeType(w.type) !== selectedType) return false;
      if (!matchesDistanceFilter(w, selectedDistance)) return false;
      if (!matchesZoneFilter(w, selectedZone)) return false;
      if (query) {
        const exercisesText = (w.exercises || []).map((e) => e.name || '').join(' ');
        const haystack = normalizeText(
          `${w.title || ''} ${w.description || ''} ${w.type || ''} ${normalizeType(w.type)} ${w.distanceKm || ''}km ${w.durationMinutes || ''}min ${exercisesText}`
        );
        return query.split(/\s+/).every((token) => haystack.includes(token));
      }
      return true;
    });

    if (sortBy === 'dist_asc') return [...result].sort((a, b) => (Number(a.distanceKm) || 0) - (Number(b.distanceKm) || 0));
    if (sortBy === 'dist_desc') return [...result].sort((a, b) => (Number(b.distanceKm) || 0) - (Number(a.distanceKm) || 0));
    if (sortBy === 'dur_asc') return [...result].sort((a, b) => (Number(a.durationMinutes) || 0) - (Number(b.durationMinutes) || 0));
    if (sortBy === 'dur_desc') return [...result].sort((a, b) => (Number(b.durationMinutes) || 0) - (Number(a.durationMinutes) || 0));
    return result;
  }, [workouts, searchTerm, selectedType, selectedDistance, selectedZone, sortBy]);

  const clearFilters = () => {
    setSearchTerm('');
    setSelectedType('TODOS');
    setSelectedDistance('TODAS');
    setSelectedZone('TODAS');
    setSortBy('default');
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="library-picker-title"
    >
      <div
        className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-[2rem] w-full max-w-2xl max-h-[88vh] overflow-hidden shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 bg-slate-50 dark:bg-slate-900 shrink-0">
          <div className="min-w-0 flex-1">
            <h3
              id="library-picker-title"
              className="text-base sm:text-xl font-black uppercase italic tracking-tight text-slate-900 dark:text-white flex items-center gap-2 leading-tight"
            >
              <BookOpen className="text-emerald-500 w-5 h-5 shrink-0" />
              <span className="truncate">Biblioteca de Treinos</span>
            </h3>
            {targetLabel && (
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {targetLabel}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 p-2 bg-slate-200/70 dark:bg-slate-800 hover:bg-slate-300/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-full transition-colors flex items-center justify-center border border-slate-300/60 dark:border-slate-700 cursor-pointer"
            aria-label="Fechar Biblioteca"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sticky Filter Bar */}
        <div className="px-5 py-3.5 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 space-y-2.5 shrink-0">
          {/* Search Input */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por nome, zona (Z1, Z4), ritmo, km ou exercício..."
              autoFocus
              className="w-full pl-10 pr-9 py-2.5 rounded-xl text-xs sm:text-sm font-medium bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                aria-label="Limpar busca"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Type Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {typeTabs.map((tab) => {
              const isSelected = selectedType === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setSelectedType(isSelected && tab.key !== 'TODOS' ? 'TODOS' : tab.key)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-tight whitespace-nowrap transition-all flex items-center gap-1.5 shrink-0 cursor-pointer border ${
                    isSelected
                      ? 'bg-emerald-500 border-emerald-500 text-slate-950 shadow-sm shadow-emerald-500/20'
                      : 'bg-slate-100 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:border-emerald-500/50 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`text-[10px] font-bold px-1 rounded ${
                      isSelected
                        ? 'bg-slate-950/15 text-slate-950'
                        : 'bg-slate-200/80 dark:bg-slate-700/80 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Distance & Zone Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {DISTANCE_OPTIONS.map((opt) => {
              const isSelected = selectedDistance === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setSelectedDistance(isSelected && opt.key !== 'TODAS' ? 'TODAS' : opt.key)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider whitespace-nowrap transition-all shrink-0 cursor-pointer border ${
                    isSelected
                      ? 'bg-slate-900 dark:bg-emerald-500/20 border-slate-900 dark:border-emerald-400 text-white dark:text-emerald-300'
                      : 'bg-transparent border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-400 dark:hover:border-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}

            {availableZones.length > 0 && (
              <>
                <span className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5 shrink-0" aria-hidden="true" />
                {availableZones.map((zone) => {
                  const isSelected = selectedZone === zone;
                  return (
                    <button
                      key={zone}
                      type="button"
                      onClick={() => setSelectedZone(isSelected ? 'TODAS' : zone)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider whitespace-nowrap transition-all shrink-0 cursor-pointer border ${
                        isSelected
                          ? 'bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                          : 'bg-transparent border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-emerald-500/50 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      {zone}
                    </button>
                  );
                })}
              </>
            )}
          </div>

          {/* Count, Quick Match & Sort */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                {filteredWorkouts.length} de {workouts.length} treinos
              </span>
              {canQuickMatchCurrentType && (
                <button
                  type="button"
                  onClick={() => setSelectedType(normalizedCurrentType)}
                  className="text-[10px] font-black uppercase tracking-tight text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 px-2 py-0.5 rounded-md hover:bg-emerald-100 dark:hover:bg-emerald-500/20 transition-colors cursor-pointer truncate"
                >
                  Igual ao dia: {normalizedCurrentType}
                </button>
              )}
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Limpar
                </button>
              )}
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="Ordenar treinos"
              className="text-[11px] font-bold rounded-lg px-2.5 py-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 outline-none focus:border-emerald-500 cursor-pointer"
            >
              <option value="default">Ordem padrão</option>
              <option value="dist_asc">Menor km</option>
              <option value="dist_desc">Maior km</option>
              <option value="dur_asc">Menor tempo</option>
              <option value="dur_desc">Maior tempo</option>
            </select>
          </div>
        </div>

        {/* Workout List */}
        <div className="p-4 sm:p-5 overflow-y-auto custom-scrollbar space-y-3 flex-1 bg-slate-50/70 dark:bg-slate-950">
          {filteredWorkouts.length > 0 ? (
            filteredWorkouts.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => onSelect(w)}
                className="w-full text-left p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-2xl hover:border-emerald-500 dark:hover:border-emerald-500 hover:bg-emerald-50/50 dark:hover:bg-emerald-500/10 transition-all cursor-pointer group shadow-sm"
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span
                    className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md border ${getTypeBadgeClass(w.type)}`}
                  >
                    {normalizeType(w.type)}
                  </span>
                  <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                    {w.distanceKm > 0 ? `${w.distanceKm} KM` : 'Sem km'}
                    {w.durationMinutes > 0 ? ` • ${w.durationMinutes} MIN` : ''}
                  </span>
                </div>
                <h4 className="font-black text-sm text-slate-900 dark:text-white uppercase italic tracking-tight mb-1 group-hover:text-emerald-700 dark:group-hover:text-emerald-300 transition-colors leading-snug">
                  {w.title}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 italic leading-relaxed">
                  {w.description}
                </p>
              </button>
            ))
          ) : (
            <div className="text-center py-12 space-y-3">
              <p className="text-slate-500 dark:text-slate-400 font-bold text-sm">
                {workouts.length === 0
                  ? 'Nenhum treino cadastrado na biblioteca.'
                  : 'Nenhum treino encontrado com esses filtros.'}
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black uppercase tracking-wider transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Limpar filtros
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
