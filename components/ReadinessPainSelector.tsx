import React, { useState } from 'react';
import { AlertTriangle, Check, Dumbbell, RotateCcw, X } from 'lucide-react';
import {
  PAIN_REGIONS,
  QUICK_PAIN_GROUPS,
  getSelectedPainBadges,
  hasArticularOrTendonRegion,
  togglePainRegion,
  toggleQuickPainGroup,
  type BodyView,
  type PainRegionId,
  type PainSideMode,
  type PainType,
} from '../utils/painBodyMap';

interface ReadinessPainSelectorProps {
  isLight: boolean;
  painType: PainType;
  onPainTypeChange: (next: PainType) => void;
  selectedRegions: PainRegionId[];
  onSelectedRegionsChange: (next: PainRegionId[]) => void;
  legacyTextFallback?: string;
  onClearLegacyFallback?: () => void;
}

interface RegionShape {
  id: PainRegionId;
  d: string;
  labelPos?: [number, number];
}

// Anatomical front paths (viewer left = Athlete Right D, viewer right = Athlete Left E)
// viewBox: 0 0 180 304
const FRONT_SHAPES: RegionShape[] = [
  // Neck / Cervical
  { id: 'neck', d: 'M81 40 H99 V54 H81 Z' },
  // Shoulders (D = left on canvas, E = right on canvas)
  { id: 'shoulder_r', d: 'M53 56 Q61 52 67 54 L67 78 L48 77 Q47 63 53 56 Z' },
  { id: 'shoulder_l', d: 'M127 56 Q119 52 113 54 L113 78 L132 77 Q133 63 127 56 Z' },
  // Arms / Forearms
  { id: 'arm_r', d: 'M48 80 L63 81 L54 146 Q49 152 43 150 Q38 148 39 140 Z' },
  { id: 'arm_l', d: 'M132 80 L117 81 L126 146 Q131 152 137 150 Q142 148 141 140 Z' },
  // Chest
  { id: 'chest', d: 'M69 55 H111 V94 H69 Z' },
  // Abdomen / Core
  { id: 'abdomen', d: 'M70 96 H110 V135 H70 Z' },
  // Hips / Groin (D / E)
  { id: 'hip_r', d: 'M65 137 H89 V162 L61 159 Z' },
  { id: 'hip_l', d: 'M91 137 H115 L119 159 L91 162 Z' },
  // Quadriceps (D / E)
  { id: 'quadriceps_r', d: 'M61 163 L87 165 L84 210 H63 Z' },
  { id: 'quadriceps_l', d: 'M93 165 L119 163 L117 210 H96 Z' },
  // Knees (D / E)
  { id: 'knee_r', d: 'M64 212 H84 V232 H64 Z' },
  { id: 'knee_l', d: 'M96 212 H116 V232 H96 Z' },
  // Shins / Tibialis (D / E)
  { id: 'shin_r', d: 'M65 234 H83 L80 274 H67 Z' },
  { id: 'shin_l', d: 'M97 234 H115 L113 274 H100 Z' },
  // Ankles & Dorsum of Foot (D / E)
  { id: 'ankle_foot_r', d: 'M66 276 H81 L82 296 Q74 300 62 295 Q59 289 66 276 Z' },
  { id: 'ankle_foot_l', d: 'M99 276 H114 L121 295 Q118 300 106 296 L98 296 Z' },
];

// Anatomical back paths (viewer left = Athlete Left E, viewer right = Athlete Right D)
// viewBox: 0 0 180 304
const BACK_SHAPES: RegionShape[] = [
  // Cervical / Neck
  { id: 'neck', d: 'M81 40 H99 V54 H81 Z' },
  // Shoulders / Scapulae (E = left on canvas, D = right on canvas)
  { id: 'shoulder_l', d: 'M53 56 Q61 52 67 54 L67 78 L48 77 Q47 63 53 56 Z' },
  { id: 'shoulder_r', d: 'M127 56 Q119 52 113 54 L113 78 L132 77 Q133 63 127 56 Z' },
  // Arms / Triceps
  { id: 'arm_l', d: 'M48 80 L63 81 L54 146 Q49 152 43 150 Q38 148 39 140 Z' },
  { id: 'arm_r', d: 'M132 80 L117 81 L126 146 Q131 152 137 150 Q142 148 141 140 Z' },
  // Upper Back / Trapezius / Dorsal
  { id: 'upper_back', d: 'M69 55 H111 V100 H69 Z' },
  // Lumbar / Lower Back
  { id: 'lumbar', d: 'M70 102 H110 V135 H70 Z' },
  // Glutes / Piriformis (E / D)
  { id: 'glute_l', d: 'M63 137 H89 V165 L61 163 Z' },
  { id: 'glute_r', d: 'M91 137 H117 L119 163 L91 165 Z' },
  // Hamstrings (E / D)
  { id: 'hamstring_l', d: 'M62 167 L87 168 L84 210 H64 Z' },
  { id: 'hamstring_r', d: 'M93 168 L118 167 L116 210 H96 Z' },
  // Popliteal / Back of Knee (E / D)
  { id: 'popliteal_l', d: 'M64 212 H84 V228 H64 Z' },
  { id: 'popliteal_r', d: 'M96 212 H116 V228 H96 Z' },
  // Calves / Soleus (E / D)
  { id: 'calf_l', d: 'M63 230 H85 L81 264 H66 Z' },
  { id: 'calf_r', d: 'M95 230 H117 L114 264 H99 Z' },
  // Achilles Tendon / Heel (E / D)
  { id: 'achilles_l', d: 'M67 266 H81 L80 282 H67 Z' },
  { id: 'achilles_r', d: 'M99 266 H113 L113 282 H100 Z' },
  // Plantar / Sole of Foot (E / D)
  { id: 'plantar_l', d: 'M65 284 H81 L82 297 Q73 301 62 296 Z' },
  { id: 'plantar_r', d: 'M99 284 H115 L118 296 Q107 301 98 297 Z' },
];

export const ReadinessPainSelector: React.FC<ReadinessPainSelectorProps> = ({
  isLight,
  painType,
  onPainTypeChange,
  selectedRegions,
  onSelectedRegionsChange,
  legacyTextFallback,
  onClearLegacyFallback,
}) => {
  const [sideMode, setSideMode] = useState<PainSideMode>('exact');
  const [hoveredId, setHoveredId] = useState<PainRegionId | null>(null);

  const selectedSet = new Set<PainRegionId>(selectedRegions);
  const badges = getSelectedPainBadges(selectedRegions);
  const hasGeneralLegs = selectedSet.has('general_legs');
  const showSymptomNudge =
    painType === 'doms' && hasArticularOrTendonRegion(selectedRegions);

  const isSymptom = painType === 'symptom';

  const handleToggleRegion = (regionId: PainRegionId) => {
    const next = togglePainRegion(selectedRegions, regionId, sideMode);
    onSelectedRegionsChange(next);
  };

  const handleRemoveBadge = (idsToRemove: PainRegionId[]) => {
    const removeSet = new Set(idsToRemove);
    onSelectedRegionsChange(selectedRegions.filter((id) => !removeSet.has(id)));
  };

  const handleClearAll = () => {
    onSelectedRegionsChange([]);
    if (onClearLegacyFallback) onClearLegacyFallback();
  };

  const isLegRegion = (id: PainRegionId) =>
    [
      'quadriceps_r',
      'quadriceps_l',
      'knee_r',
      'knee_l',
      'shin_r',
      'shin_l',
      'ankle_foot_r',
      'ankle_foot_l',
      'hamstring_r',
      'hamstring_l',
      'popliteal_r',
      'popliteal_l',
      'calf_r',
      'calf_l',
      'achilles_r',
      'achilles_l',
      'plantar_r',
      'plantar_l',
    ].includes(id);

  const activeFill = isSymptom
    ? isLight
      ? '#f43f5e'
      : '#fb7185'
    : isLight
      ? '#f59e0b'
      : '#fbbf24';
  const activeStroke = isSymptom
    ? isLight
      ? '#be123c'
      : '#fecdd3'
    : isLight
      ? '#b45309'
      : '#fef3c7';
  const generalLegsFill = isSymptom
    ? isLight
      ? 'rgba(244, 63, 94, 0.28)'
      : 'rgba(251, 113, 133, 0.30)'
    : isLight
      ? 'rgba(245, 158, 11, 0.28)'
      : 'rgba(251, 191, 36, 0.28)';
  const baseFill = isLight ? '#edf2f7' : '#1e293b';
  const baseStroke = isLight ? '#94a3b8' : '#475569';
  const hoverFill = isLight ? '#cbd5e1' : '#334155';

  const getRegionAriaLabel = (id: PainRegionId) => {
    const meta = PAIN_REGIONS[id];
    if (!meta) return id;
    if (sideMode === 'bilateral' && meta.pairId) {
      return `${meta.label} (Bilateral)`;
    }
    const sideLabel =
      meta.side === 'right' ? ' (Direito)' : meta.side === 'left' ? ' (Esquerdo)' : '';
    return `${meta.label}${sideLabel}`;
  };

  const renderBodySvg = (view: BodyView, shapes: RegionShape[]) => {
    const leftMarker = view === 'front' ? 'D' : 'E';
    const rightMarker = view === 'front' ? 'E' : 'D';

    return (
      <div
        className={`rounded-2xl border p-2.5 sm:p-3 flex flex-col items-center transition-colors ${
          isLight
            ? 'bg-white border-slate-200 shadow-xs'
            : 'bg-slate-900/90 border-white/10'
        }`}
      >
        <div className="w-full flex items-center justify-between px-1 mb-1">
          <span
            className={`text-[10px] font-black tracking-widest uppercase ${
              isLight ? 'text-slate-400' : 'text-slate-500'
            }`}
            title={leftMarker === 'D' ? 'Lado Direito do Atleta' : 'Lado Esquerdo do Atleta'}
          >
            {leftMarker}
          </span>
          <span
            className={`text-[11px] font-black uppercase tracking-widest ${
              isLight ? 'text-slate-700' : 'text-slate-200'
            }`}
          >
            {view === 'front' ? 'Frente' : 'Verso'}
          </span>
          <span
            className={`text-[10px] font-black tracking-widest uppercase ${
              isLight ? 'text-slate-400' : 'text-slate-500'
            }`}
            title={rightMarker === 'D' ? 'Lado Direito do Atleta' : 'Lado Esquerdo do Atleta'}
          >
            {rightMarker}
          </span>
        </div>

        <svg
          viewBox="0 0 180 304"
          className="w-full max-w-[164px] h-auto select-none"
          role="group"
          aria-label={view === 'front' ? 'Mapa corporal frente' : 'Mapa corporal verso'}
        >
          {/* Head outline (non-interactive visual anchor above neck) */}
          <circle
            cx="90"
            cy="23"
            r="15"
            fill={baseFill}
            stroke={baseStroke}
            strokeWidth="1.5"
          />
          {view === 'back' && (
            <path
              d="M80 18 Q90 12 100 18"
              fill="none"
              stroke={baseStroke}
              strokeWidth="1.2"
              strokeLinecap="round"
              opacity={0.65}
            />
          )}

          {/* Hands (visual balance at ends of arms) */}
          <path
            d="M39 149 Q35 160 40 165 Q46 167 49 156 Z"
            fill={baseFill}
            stroke={baseStroke}
            strokeWidth="1.2"
          />
          <path
            d="M141 149 Q145 160 140 165 Q134 167 131 156 Z"
            fill={baseFill}
            stroke={baseStroke}
            strokeWidth="1.2"
          />

          {/* Interactive anatomical regions */}
          {shapes.map((shape) => {
            const isSelected = selectedSet.has(shape.id);
            const isHighlightedByGeneral =
              !isSelected && hasGeneralLegs && isLegRegion(shape.id);
            const isHovered = hoveredId === shape.id;

            const fill = isSelected
              ? activeFill
              : isHighlightedByGeneral
                ? generalLegsFill
                : isHovered
                  ? hoverFill
                  : baseFill;

            const stroke = isSelected
              ? activeStroke
              : isHighlightedByGeneral
                ? activeStroke
                : baseStroke;

            return (
              <path
                key={`${view}-${shape.id}`}
                d={shape.d}
                fill={fill}
                stroke={stroke}
                strokeWidth={isSelected ? 2 : 1.3}
                strokeLinejoin="round"
                role="button"
                tabIndex={0}
                aria-label={getRegionAriaLabel(shape.id)}
                aria-pressed={isSelected}
                onClick={() => handleToggleRegion(shape.id)}
                onMouseEnter={() => setHoveredId(shape.id)}
                onMouseLeave={() => setHoveredId(null)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleToggleRegion(shape.id);
                  }
                }}
                className="cursor-pointer transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              />
            );
          })}
        </svg>
      </div>
    );
  };

  return (
    <div
      className={`p-3.5 sm:p-4 rounded-2xl border space-y-4 ${
        isLight
          ? 'bg-slate-50/90 border-slate-200'
          : 'bg-slate-900/80 border-white/10'
      }`}
    >
      {/* 1. TIPO DA DOR */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span
            className={`text-[11px] font-black uppercase tracking-wider ${
              isLight ? 'text-slate-800' : 'text-slate-100'
            }`}
          >
            Tipo da Dor
          </span>
          <span
            className={`text-[10px] font-bold uppercase tracking-wide ${
              isLight ? 'text-slate-500' : 'text-slate-400'
            }`}
          >
            Classifique para orientar a carga
          </span>
        </div>

        <div
          className="space-y-2"
          role="radiogroup"
          aria-label="Classificação do tipo de dor"
        >
          {/* Opção DOMS */}
          <button
            type="button"
            role="radio"
            aria-checked={painType === 'doms'}
            onClick={() => onPainTypeChange('doms')}
            className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
              painType === 'doms'
                ? isLight
                  ? 'bg-amber-50 border-amber-400 ring-1 ring-amber-400 shadow-xs'
                  : 'bg-amber-500/15 border-amber-400 ring-1 ring-amber-400/70'
                : isLight
                  ? 'bg-white border-slate-200 hover:border-slate-300'
                  : 'bg-slate-950/70 border-white/10 hover:border-white/20'
            }`}
          >
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5">
                <Dumbbell
                  className={`w-3.5 h-3.5 shrink-0 ${
                    painType === 'doms'
                      ? isLight
                        ? 'text-amber-700'
                        : 'text-amber-300'
                      : isLight
                        ? 'text-amber-600'
                        : 'text-amber-400'
                  }`}
                />
                <span
                  className={`text-xs font-black uppercase tracking-tight ${
                    painType === 'doms'
                      ? isLight
                        ? 'text-amber-950'
                        : 'text-amber-200'
                      : isLight
                        ? 'text-slate-800'
                        : 'text-slate-100'
                  }`}
                >
                  Dor Muscular Tardia (DOMS)
                </span>
              </div>
              <p
                className={`text-[11px] leading-snug font-medium ${
                  isLight ? 'text-slate-600' : 'text-slate-300'
                }`}
              >
                Desconforto muscular difuso esperado após treino ou adaptação de carga.
              </p>
            </div>
            <span
              className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                painType === 'doms'
                  ? 'bg-amber-500 border-amber-600 text-white'
                  : isLight
                    ? 'border-slate-300 bg-white'
                    : 'border-slate-600 bg-slate-900'
              }`}
              aria-hidden="true"
            >
              {painType === 'doms' && <Check className="w-3 h-3 stroke-[3]" />}
            </span>
          </button>

          {/* Opção Sintoma / Alerta */}
          <button
            type="button"
            role="radio"
            aria-checked={painType === 'symptom'}
            onClick={() => onPainTypeChange('symptom')}
            className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
              painType === 'symptom'
                ? isLight
                  ? 'bg-rose-50 border-rose-500 ring-1 ring-rose-500 shadow-xs'
                  : 'bg-rose-500/15 border-rose-400 ring-1 ring-rose-400/70'
                : isLight
                  ? 'bg-white border-slate-200 hover:border-slate-300'
                  : 'bg-slate-950/70 border-white/10 hover:border-white/20'
            }`}
          >
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5">
                <AlertTriangle
                  className={`w-3.5 h-3.5 shrink-0 ${
                    painType === 'symptom'
                      ? isLight
                        ? 'text-rose-700'
                        : 'text-rose-300'
                      : isLight
                        ? 'text-rose-600'
                        : 'text-rose-400'
                  }`}
                />
                <span
                  className={`text-xs font-black uppercase tracking-tight ${
                    painType === 'symptom'
                      ? isLight
                        ? 'text-rose-950'
                        : 'text-rose-200'
                      : isLight
                        ? 'text-slate-800'
                        : 'text-slate-100'
                  }`}
                >
                  Dor Sintoma / Alerta
                </span>
              </div>
              <p
                className={`text-[11px] leading-snug font-medium ${
                  isLight ? 'text-slate-600' : 'text-slate-300'
                }`}
              >
                Dor localizada, articular, tendínea ou aguda que requer avaliação técnica/fisio.
              </p>
            </div>
            <span
              className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                painType === 'symptom'
                  ? 'bg-rose-500 border-rose-600 text-white'
                  : isLight
                    ? 'border-slate-300 bg-white'
                    : 'border-slate-600 bg-slate-900'
              }`}
              aria-hidden="true"
            >
              {painType === 'symptom' && <Check className="w-3 h-3 stroke-[3]" />}
            </span>
          </button>
        </div>

        {showSymptomNudge && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl border text-[11px] ${
              isLight
                ? 'bg-rose-50/70 border-rose-200 text-rose-800'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
            }`}
          >
            <span className="font-semibold">
              Região articular/tendínea marcada. Se for dor pontual ou aguda, sinalize como Alerta.
            </span>
            <button
              type="button"
              onClick={() => onPainTypeChange('symptom')}
              className={`px-2.5 py-1 rounded-lg font-black text-[10px] uppercase tracking-wider cursor-pointer transition-colors ${
                isLight
                  ? 'bg-rose-600 text-white hover:bg-rose-700'
                  : 'bg-rose-500 text-slate-950 hover:bg-rose-400'
              }`}
            >
              Marcar Sintoma
            </button>
          </div>
        )}
      </div>

      {/* Divisor */}
      <div className={`border-t ${isLight ? 'border-slate-200' : 'border-white/10'}`} />

      {/* 2. MAPA ANATÔMICO INTERATIVO */}
      <div className="space-y-3">
        <div className="space-y-0.5">
          <p
            className={`text-[11px] font-black uppercase tracking-wider ${
              isLight ? 'text-slate-800' : 'text-slate-100'
            }`}
          >
            Toque no corpo onde há dor
          </p>
          <p className={`text-[11px] font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
            Clique direto na frente ou no verso do corpo.
          </p>
        </div>

        {/* Toggle Lado Exato vs Bilateral */}
        <div
          className={`inline-flex p-1 rounded-xl border ${
            isLight
              ? 'bg-white border-slate-200'
              : 'bg-slate-950 border-white/10'
          }`}
          role="group"
          aria-label="Modo de seleção de lado"
        >
          <button
            type="button"
            onClick={() => setSideMode('exact')}
            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-[10.5px] font-black uppercase tracking-wide transition-all cursor-pointer whitespace-nowrap ${
              sideMode === 'exact'
                ? 'bg-emerald-600 text-white shadow-xs'
                : isLight
                  ? 'text-slate-600 hover:text-slate-900'
                  : 'text-slate-300 hover:text-white'
            }`}
          >
            Lado Exato (D / E)
          </button>
          <button
            type="button"
            onClick={() => setSideMode('bilateral')}
            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-[10.5px] font-black uppercase tracking-wide transition-all cursor-pointer whitespace-nowrap ${
              sideMode === 'bilateral'
                ? 'bg-emerald-600 text-white shadow-xs'
                : isLight
                  ? 'text-slate-600 hover:text-slate-900'
                  : 'text-slate-300 hover:text-white'
            }`}
          >
            Bilateral (2 Lados)
          </button>
        </div>

        {/* Hover preview / instruction */}
        {hoveredId && (
          <p
            className={`text-[11px] font-bold ${
              isLight ? 'text-emerald-700' : 'text-emerald-300'
            }`}
          >
            Região apontada: {getRegionAriaLabel(hoveredId)}
          </p>
        )}

        {/* Frente & Verso lado a lado */}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          {renderBodySvg('front', FRONT_SHAPES)}
          {renderBodySvg('back', BACK_SHAPES)}
        </div>

        {/* Regiões selecionadas */}
        {(badges.length > 0 || (legacyTextFallback && legacyTextFallback !== 'none')) && (
          <div
            className={`p-2.5 rounded-xl border space-y-2 ${
              isLight
                ? 'bg-white border-slate-200'
                : 'bg-slate-950/70 border-white/10'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-[10px] font-black uppercase tracking-wider ${
                  isLight ? 'text-slate-500' : 'text-slate-400'
                }`}
              >
                Locais selecionados ({badges.length || 1})
              </span>
              <button
                type="button"
                onClick={handleClearAll}
                className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase cursor-pointer ${
                  isLight
                    ? 'text-slate-500 hover:text-rose-600'
                    : 'text-slate-400 hover:text-rose-400'
                }`}
              >
                <RotateCcw className="w-3 h-3" />
                Limpar
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {badges.length > 0 ? (
                badges.map((badge) => (
                  <button
                    key={badge.key}
                    type="button"
                    onClick={() => handleRemoveBadge(badge.regionIds)}
                    title="Remover região"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                      isSymptom
                        ? isLight
                          ? 'bg-rose-50 border-rose-300 text-rose-800 hover:bg-rose-100'
                          : 'bg-rose-500/15 border-rose-400/40 text-rose-200 hover:bg-rose-500/25'
                        : isLight
                          ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                          : 'bg-amber-500/15 border-amber-400/40 text-amber-200 hover:bg-amber-500/25'
                    }`}
                  >
                    <span>{badge.label}</span>
                    <X className="w-3 h-3 opacity-80" />
                  </button>
                ))
              ) : (
                <button
                  type="button"
                  onClick={handleClearAll}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                    isLight
                      ? 'bg-amber-50 border-amber-300 text-amber-900'
                      : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                  }`}
                >
                  <span>{legacyTextFallback}</span>
                  <X className="w-3 h-3 opacity-80" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Lista rápida expansível */}
        <details className="group">
          <summary
            className={`cursor-pointer select-none text-[11px] font-bold py-1.5 flex items-center gap-1.5 ${
              isLight
                ? 'text-slate-700 hover:text-emerald-700'
                : 'text-slate-300 hover:text-emerald-300'
            }`}
          >
            <span>Prefere escolher pelo nome da região? Ver lista rápida</span>
          </summary>

          <div
            className={`mt-2 p-2.5 rounded-xl border grid grid-cols-1 sm:grid-cols-2 gap-1.5 ${
              isLight
                ? 'bg-white border-slate-200'
                : 'bg-slate-950/80 border-white/10'
            }`}
          >
            {QUICK_PAIN_GROUPS.map((group) => {
              const hasRight = group.rightId ? selectedSet.has(group.rightId) : false;
              const hasLeft = group.leftId ? selectedSet.has(group.leftId) : false;
              const hasCenter = group.centerId ? selectedSet.has(group.centerId) : false;
              const isAnyActive = hasRight || hasLeft || hasCenter;

              if (group.centerId || sideMode === 'bilateral') {
                return (
                  <button
                    key={group.groupKey}
                    type="button"
                    onClick={() =>
                      onSelectedRegionsChange(
                        toggleQuickPainGroup(selectedRegions, group, sideMode)
                      )
                    }
                    className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border text-left text-[11px] font-bold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isAnyActive
                        ? isSymptom
                          ? isLight
                            ? 'bg-rose-50 border-rose-400 text-rose-900'
                            : 'bg-rose-500/20 border-rose-400/50 text-rose-100'
                          : isLight
                            ? 'bg-amber-50 border-amber-400 text-amber-950'
                            : 'bg-amber-500/20 border-amber-400/50 text-amber-100'
                        : isLight
                          ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          : 'bg-slate-900 border-white/10 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <span className="truncate">{group.label}</span>
                    {isAnyActive && (
                      <span className="text-[10px] font-black shrink-0">
                        {group.centerId ? '✓' : 'D+E'}
                      </span>
                    )}
                  </button>
                );
              }

              // Exact side mode with D / E quick buttons
              return (
                <div
                  key={group.groupKey}
                  className={`min-h-[38px] px-2.5 py-1 rounded-lg border flex items-center justify-between gap-2 ${
                    isAnyActive
                      ? isSymptom
                        ? isLight
                          ? 'bg-rose-50/70 border-rose-300 text-rose-900'
                          : 'bg-rose-500/10 border-rose-400/40 text-rose-100'
                        : isLight
                          ? 'bg-amber-50/70 border-amber-300 text-amber-950'
                          : 'bg-amber-500/10 border-amber-400/40 text-amber-100'
                      : isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-700'
                        : 'bg-slate-900 border-white/10 text-slate-300'
                  }`}
                >
                  <span className="text-[11px] font-bold truncate">{group.label}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    {group.rightId && (
                      <button
                        type="button"
                        onClick={() => handleToggleRegion(group.rightId!)}
                        className={`min-w-[28px] h-7 px-1.5 rounded-md text-[10px] font-black border cursor-pointer transition-colors ${
                          hasRight
                            ? isSymptom
                              ? 'bg-rose-500 border-rose-600 text-white'
                              : 'bg-amber-500 border-amber-600 text-slate-950'
                            : isLight
                              ? 'bg-white border-slate-300 text-slate-600 hover:text-slate-900'
                              : 'bg-slate-950 border-white/15 text-slate-300 hover:text-white'
                        }`}
                        title={`${group.label} Direito`}
                      >
                        D
                      </button>
                    )}
                    {group.leftId && (
                      <button
                        type="button"
                        onClick={() => handleToggleRegion(group.leftId!)}
                        className={`min-w-[28px] h-7 px-1.5 rounded-md text-[10px] font-black border cursor-pointer transition-colors ${
                          hasLeft
                            ? isSymptom
                              ? 'bg-rose-500 border-rose-600 text-white'
                              : 'bg-amber-500 border-amber-600 text-slate-950'
                            : isLight
                              ? 'bg-white border-slate-300 text-slate-600 hover:text-slate-900'
                              : 'bg-slate-950 border-white/15 text-slate-300 hover:text-white'
                        }`}
                        title={`${group.label} Esquerdo`}
                      >
                        E
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </details>
      </div>
    </div>
  );
};
