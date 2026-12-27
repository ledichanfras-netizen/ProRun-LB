import React from 'react';
import { formatDistance } from '../utils/formatDistance';
import { getModalitySummaryItems, type ModalityBreakdown } from '../utils/sportModality';

interface ModalityVolumeStripProps {
  breakdown: ModalityBreakdown;
  isLight?: boolean;
  variant?: 'inline' | 'compact' | 'summary';
  className?: string;
}

const MODALITY_STYLES = {
  run: {
    dot: 'bg-emerald-500',
    lightText: 'text-emerald-700',
    darkText: 'text-emerald-400',
  },
  bike: {
    dot: 'bg-amber-500',
    lightText: 'text-amber-700',
    darkText: 'text-amber-400',
  },
  swim: {
    dot: 'bg-sky-500',
    lightText: 'text-sky-700',
    darkText: 'text-sky-400',
  },
} as const;

export const ModalityVolumeStrip: React.FC<ModalityVolumeStripProps> = ({
  breakdown,
  isLight = false,
  variant = 'inline',
  className = '',
}) => {
  if (!breakdown.hasMultisport) return null;
  const items = getModalitySummaryItems(breakdown);
  if (items.length === 0) return null;

  if (variant === 'compact') {
    return (
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-bold tabular-nums ${className}`}>
        {items.map((item) => {
          const style = MODALITY_STYLES[item.modality];
          const valueLabel =
            item.actualKm > 0 && item.plannedKm > 0
              ? `${formatDistance(item.actualKm)}/${formatDistance(item.plannedKm)} km`
              : item.actualKm > 0
                ? `${formatDistance(item.actualKm)} km`
                : `${formatDistance(item.plannedKm)} km`;
          return (
            <span
              key={item.modality}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap ${
                isLight ? style.lightText : style.darkText
              }`}
              title={`${item.label}: ${
                item.actualKm > 0
                  ? `${formatDistance(item.actualKm)} km realizados`
                  : `${formatDistance(item.plannedKm)} km previstos`
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dot}`} />
              <span>{item.label}:</span>
              <span className="font-black">{valueLabel}</span>
            </span>
          );
        })}
      </div>
    );
  }

  if (variant === 'summary') {
    return (
      <div className={`space-y-1 pt-2 border-t ${isLight ? 'border-slate-100' : 'border-slate-800'} ${className}`}>
        {items.map((item) => {
          const style = MODALITY_STYLES[item.modality];
          return (
            <div
              key={item.modality}
              className="flex items-center justify-between gap-3 text-[11px] font-bold tabular-nums"
            >
              <span className={`inline-flex items-center gap-1.5 ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                <span className={`w-2 h-2 rounded-full shrink-0 ${style.dot}`} />
                {item.label}
              </span>
              <span className={isLight ? style.lightText : style.darkText}>
                <span className="font-black">{formatDistance(item.actualKm)}</span>
                {item.plannedKm > 0 && (
                  <span className={isLight ? 'text-slate-400 font-semibold' : 'text-slate-500 font-semibold'}>
                    {' '}
                    / {formatDistance(item.plannedKm)}
                  </span>
                )}{' '}
                km
              </span>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-bold tabular-nums ${className}`}>
      {items.map((item) => {
        const style = MODALITY_STYLES[item.modality];
        return (
          <span
            key={item.modality}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap ${
              isLight ? 'text-slate-700' : 'text-slate-200'
            }`}
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${style.dot}`} />
            <span>{item.label}:</span>
            <span className={`font-black ${isLight ? style.lightText : style.darkText}`}>
              {item.actualKm > 0 && item.plannedKm > 0
                ? `${formatDistance(item.actualKm)} / ${formatDistance(item.plannedKm)} km`
                : item.actualKm > 0
                  ? `${formatDistance(item.actualKm)} km`
                  : `${formatDistance(item.plannedKm)} km`}
            </span>
          </span>
        );
      })}
    </div>
  );
};
