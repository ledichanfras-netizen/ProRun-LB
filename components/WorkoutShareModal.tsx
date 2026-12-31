import {formatDistance} from '../utils/formatDistance';
import type {RouteVideoSceneInput} from '../utils/routeVideoCanvas';
import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { 
  X, 
  Download, 
  Share2,
  Video,
  Image as ImageIcon, 
  Sparkles, 
  Layers, 
  Sun, 
  Moon, 
  Upload, 
  Sliders, 
  MapPin, 
  Check, 
  RefreshCw,
  Camera,
  Activity,
  Timer,
  TrendingUp,
  Heart,
  HeartPulse,
  Mountain,
  Shield,
  Flame,
  Crop,
  Globe,
  Map as MapIcon,
  LocateFixed,
  Trophy,
  Zap,
  CloudSun
} from 'lucide-react';
import {shareMapMetrics} from '../utils/shareMapMetrics';
import {projectShareMapPoint} from '../utils/socialCardUtils';
import { applyMapGesture, MapGesture } from '../utils/mapGestures';
import { RouteData } from '../utils/gpsUtils';
import { exportElementAsImage } from '../utils/exporter';
import { exportMapCardDirect } from '../utils/mapCardExport';
import { MapLibreShareMap } from './MapLibreShareMap';
import { isWebGLSupported } from '../utils/maplibreStyles';
import { 
  processLogoTransparency, 
  convertGpsPointsToSvgPath, 
  SvgRouteResult,
  MapDisplayMode,
  RenderedMapLayout,
  generateMapTileLayout,
  MapViewAdjustment,
  normalizeGpsPoints,
  getSavedAthleteGpsLocation,
  requestCurrentAthletePosition
} from '../utils/socialCardUtils';
import { formatDuration } from '../utils/gpsUtils';
import { decodePolyline } from '../utils/gpsUtils';
import {
  resolveIntervalMetricsForWorkout,
  formatStepDistance,
  formatSpeedKmh,
  formatIntervalDuration,
  type IntervalWorkoutMetricsReport,
} from '../utils/intervalMetrics';

import {
  formatWorkoutWeatherCompact,
  normalizeWorkoutWeather,
  type WorkoutWeather,
} from '../utils/workoutWeather';

export interface WorkoutShareData {
  title?: string;
  workoutDescription?: string;
  athleteName?: string;
  date?: string;
  distanceKm: number;
  durationSeconds: number;
  avgPace: string;
  elevationGainMeters?: number;
  avgHeartRate?: number;
  calories?: number;
  route?: RouteData | null;
  weather?: WorkoutWeather;
  workoutType?: string;
  initialPhotoUrl?: string;
  initialBackgroundType?: BackgroundType;
  autoOpenCamera?: boolean;
  rpe?: number;
  exercisesCount?: number;
  structuredWorkout?: any;
  completedSteps?: any;
}

interface WorkoutShareModalProps {
  data: WorkoutShareData;
  onClose: () => void;
}

type TextTheme = 'white' | 'black';
type BackgroundType = 'transparent' | 'photo' | 'dark' | 'light' | 'emerald';
type AspectRatio = 'story' | 'square' | 'portrait';
type LogoStyle = 'original' | 'transparent' | 'white' | 'black' | 'emerald';
type CardLayout = 'strava' | 'classic' | 'map';
type StravaRouteColor = 'orange' | 'emerald' | 'white' | 'black';

// Default stylized circuit SVG path when previewing a workout that didn't record GPS coordinates
const SAMPLE_STRAVA_ROUTE: SvgRouteResult = {
  pathData: 'M 95 270 C 70 210, 85 130, 145 95 C 205 60, 290 70, 340 120 C 385 165, 375 245, 320 290 C 265 335, 195 330, 140 305 C 115 292, 102 282, 95 270 Z',
  startPoint: { x: 95, y: 270 },
  finishPoint: { x: 108, y: 280 },
  viewBox: '0 0 450 400'
};

// Embedded athletic running SVG scene guaranteed to render offline or on network failure
const FALLBACK_SPORT_PHOTO_SVG = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920"><defs><linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="%23022c22"/><stop offset="50%" stop-color="%23090d16"/><stop offset="100%" stop-color="%23020617"/></linearGradient><radialGradient id="glow" cx="50%" cy="40%" r="50%"><stop offset="0%" stop-color="%2310b981" stop-opacity="0.25"/><stop offset="100%" stop-color="%2310b981" stop-opacity="0"/></radialGradient></defs><rect width="1080" height="1920" fill="url(%23bg)"/><circle cx="540" cy="760" r="420" fill="url(%23glow)"/><circle cx="540" cy="760" r="300" stroke="%2310b981" stroke-width="2" stroke-opacity="0.2" fill="none"/><circle cx="540" cy="760" r="180" stroke="%2310b981" stroke-width="2" stroke-opacity="0.3" fill="none"/><path d="M540 480 a 45 45 0 1 0 0.1 0 Z M480 560 l 80 -25 l 50 45 l 80 -15 l 10 35 l -90 15 l -40 -35 l -35 75 l 90 90 l 0 150 l -40 0 l 0 -125 l -85 -80 l -35 70 l 75 110 l -30 30 l -95 -130 l 40 -110 l -50 -45 l 15 -30 Z" fill="%2334d399" opacity="0.8"/></svg>`;

const PRESET_QUOTES = [
  { category: 'Conquistas 🏆', items: [
    'Meta Batida! 🎯',
    'Novo Recorde Pessoal (PR) ⚡',
    'Missão Cumprida com Sucesso! 🏆',
    'Mais um dia, mais uma vitória! 💪',
    'Superando meus próprios limites! 🚀',
    'Constância é a chave do sucesso! 🔑',
    'Cada km me aproxima da meta! 📈'
  ]},
  { category: 'Treinos 🏃‍♂️', items: [
    'Treino Pago com Sucesso! 👊',
    'Longão do Final de Semana 🏃‍♂️',
    'Tiros na Pista / Velocidade ⚡',
    'Treino de Ritmo e Limiar 🔥',
    'Rodagem Regenerativa Z2 🧘‍♂️',
    'Treino Concluído na Disciplina! ⏱️',
    'Foco no Plano do Coach Leandro ⚡'
  ]},
  { category: 'Motivação 🔥', items: [
    'Hoje foi na raça e no coração! ❤️',
    'O asfalto é meu templo! 🛣️',
    'Faça chuva ou faça sol! 🌧️☀️',
    'Mente blindada, corpo imparável! 🧠⚡',
    'Menos desculpas, mais quilômetros! 💥',
    'Correndo pela minha melhor versão! ✨',
    'A dor passa, a conquista fica! 🥇'
  ]}
];

interface SocialWorkoutMapRendererProps {
  points: [number, number][];
  mapMode: MapDisplayMode;
  aspectRatio: AspectRatio;
  routeColor: StravaRouteColor;
  isDarkText: boolean;
  strokeMainColor: string;
  mapView: MapViewAdjustment;
  onGesture: (gesture: MapGesture) => void;
  pitch?: number;
  resetSignal?: number;
  onPitchChange?: (pitch: number) => void;
  fullBleed?: boolean;
  compactHeight?: boolean;
  kmMetrics?: ReturnType<typeof shareMapMetrics>;
  showKm?: boolean;
  showKmPace?: boolean;
  colorKmPace?: boolean;
}

/**
 * Renderizador de Mapa 3D com MapLibre GL JS (Relevo 3D Terrarium + OpenFreeMap / Satélite Esri)
 * com fallback automático para tiles Esri ArcGIS caso o dispositivo não possua WebGL.
 */
const SocialWorkoutMapRenderer: React.FC<SocialWorkoutMapRendererProps> = ({
  points,
  mapMode,
  aspectRatio,
  routeColor,
  isDarkText,
  strokeMainColor,
  mapView,
  onGesture,
  pitch = 45,
  resetSignal = 0,
  onPitchChange,
  fullBleed = false, compactHeight = false, kmMetrics, showKm = true, showKmPace = false, colorKmPace = false
}) => {
  const [useLegacyFallback, setUseLegacyFallback] = useState(() => !isWebGLSupported());
  const containerRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  if (!useLegacyFallback && (mapMode === 'standard' || mapMode === 'satellite')) {
    return (
      <MapLibreShareMap
        points={points}
        mapMode={mapMode}
        aspectRatio={aspectRatio}
        routeColor={routeColor}
        isDarkText={isDarkText}
        strokeMainColor={strokeMainColor}
        pitch={pitch}
        resetSignal={resetSignal}
        fullBleed={fullBleed}
        compactHeight={compactHeight}
        kmMetrics={kmMetrics}
        showKm={showKm}
        showKmPace={showKmPace}
        colorKmPace={colorKmPace}
        onPitchChange={onPitchChange}
        onFallback={() => setUseLegacyFallback(true)}
      />
    );
  }
  const [dims, setDims] = useState<{ width: number; height: number }>({
    width: 250,
    height: compactHeight
      ? (aspectRatio === 'square' ? 58 : aspectRatio === 'portrait' ? 76 : 104)
      : (aspectRatio === 'square' ? 98 : aspectRatio === 'portrait' ? 145 : 190)
  });

  useEffect(() => {
    const updateSize = () => {
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        if (rect.width > 40 && rect.height > 40) {
          setDims({
            width: Math.round(rect.width),
            height: Math.round(rect.height)
          });
        }
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    if (containerRef.current) ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, [aspectRatio]);

  const tileLayout = React.useMemo(() => {
    return generateMapTileLayout(points, fullBleed ? 450 : dims.width, fullBleed ? (aspectRatio === 'story' ? 800 : aspectRatio === 'portrait' ? 562.5 : 450) : dims.height, mapMode, 22, undefined, mapView);
  }, [points, dims.width, dims.height, mapMode, mapView, fullBleed, aspectRatio]);

  const visibleKm = React.useMemo(() => {
    const placed:{x:number;y:number}[]=[];
    return (kmMetrics?.markers || []).map(marker=>({...marker,...projectShareMapPoint(tileLayout,marker.point,mapView.bearing||0)})).filter(marker=>{
      const gapX=showKmPace?62:30,gapY=showKmPace?42:30;
      if(marker.x<gapX/2||marker.x>tileLayout.width-gapX/2||marker.y<gapY/2||marker.y>tileLayout.height-gapY/2)return false;
      if(placed.some(p=>Math.abs(p.x-marker.x)<gapX&&Math.abs(p.y-marker.y)<gapY))return false;
      placed.push(marker);return true;
    });
  },[kmMetrics,tileLayout,mapView.bearing,showKmPace]);
  return (
    <div
      ref={containerRef}
      data-social-map="true"
      data-map-zoom={tileLayout.zoom}
      aria-label="Mapa da postagem; arraste para mover, pince com dois dedos para ampliar e gire para orientar"
      data-map-bearing={mapView.bearing || 0}
      onPointerDown={event => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        event.preventDefault();
        if (pointers.current.size < 2) pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        if (!pointers.current.has(event.pointerId)) return;
        event.preventDefault();
        const before = [...pointers.current.values()];
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const after = [...pointers.current.values()];
        const bounds = event.currentTarget.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return;
        const center = (points: {x:number;y:number}[]) => ({x: (points.reduce((sum, p) => sum + p.x, 0) / points.length - bounds.left) / bounds.width, y: (points.reduce((sum, p) => sum + p.y, 0) / points.length - bounds.top) / bounds.height});
        const distance = (points: {x:number;y:number}[]) => Math.hypot(points[1].x-points[0].x, points[1].y-points[0].y);
        const angle = (points: {x:number;y:number}[]) => Math.atan2(points[1].y-points[0].y, points[1].x-points[0].x) * 180 / Math.PI;
        const pinch = before.length === 2 && distance(before) > 8 && distance(after) > 8;
        const zoomDelta = pinch ? Math.max(3 - tileLayout.zoom, Math.min(19 - tileLayout.zoom, Math.log2(distance(after) / distance(before)))) : 0;
        onGesture({ from: center(before), to: center(after), zoomDelta, rotationDelta: pinch ? ((angle(after) - angle(before) + 540) % 360 - 180) : 0, width: tileLayout.width, height: tileLayout.height });
      }}
      onPointerUp={event => { pointers.current.delete(event.pointerId); }}
      onPointerCancel={event => { pointers.current.delete(event.pointerId); }}
      onLostPointerCapture={event => { pointers.current.delete(event.pointerId); }}
      className={fullBleed ? 'absolute inset-0 w-full h-full overflow-hidden' : `relative w-full rounded-2xl overflow-hidden border shadow-xl flex items-center justify-center ${
        compactHeight
          ? (aspectRatio === 'square'
              ? 'h-[56px] sm:h-[66px]'
              : aspectRatio === 'portrait'
              ? 'h-[74px] sm:h-[90px]'
              : 'h-[98px] sm:h-[118px]')
          : (aspectRatio === 'square'
              ? 'h-[82px] sm:h-[98px]'
              : aspectRatio === 'portrait'
              ? 'h-[125px] sm:h-[150px]'
              : 'h-[160px] sm:h-[200px]')
      }`}
      style={{
        touchAction: 'none',
        cursor: 'grab',
        borderColor: isDarkText ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.2)',
        backgroundColor: mapMode === 'satellite' ? '#090d16' : '#f8fafc'
      }}
    >
      <div style={fullBleed ? { position: 'absolute', left: 0, top: 0, width: tileLayout.width, height: tileLayout.height, transform: `scale(${dims.width / tileLayout.width})`, transformOrigin: 'top left' } : { position: 'absolute', inset: 0 }}>
      <div style={{position: 'absolute', inset: 0, transform: `rotate(${mapView.bearing || 0}deg)`, transformOrigin: 'center'}}>
      {/* 1. Camada de Tiles do Mapa com Esri ArcGIS Oficial */}
      <div className="absolute inset-0 pointer-events-none">
        {tileLayout.tiles.map((tile) => (
          <img
            key={tile.key}
            src={tile.url}
            alt="Map Tile"
            draggable={false}
            crossOrigin="anonymous"
            loading="eager"
            onError={(e) => {
              // Se o servidor primário falhar, troca imediatamente para o espelho de alta disponibilidade
              if (tile.fallbackUrl && e.currentTarget.src !== tile.fallbackUrl) {
                e.currentTarget.src = tile.fallbackUrl;
              }
            }}
            className="absolute pointer-events-none select-none"
            style={{
              left: `${tile.x}px`,
              top: `${tile.y}px`,
              width: `${tile.width}px`,
              height: `${tile.height}px`,
              maxWidth: 'none'
            }}
          />
        ))}
        {/* Overlay de Suavização */}
        <div
          className={`absolute inset-0 pointer-events-none ${
            mapMode === 'satellite' ? 'bg-black/25' : 'bg-slate-900/5'
          }`}
        />
      </div>

      {/* 2. Traçado Vetorial com Coordenadas 1:1 Travadas no Mapa */}
      <svg
        viewBox={`0 0 ${tileLayout.width} ${tileLayout.height}`}
        className="absolute inset-0 w-full h-full overflow-visible filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.75)]"
      >
        {tileLayout.pathData ? (
          <>
            {/* Linha de contraste / halo */}
            <path
              d={tileLayout.pathData}
              fill="none"
              stroke={routeColor === 'black' ? 'rgba(255,255,255,0.9)' : 'rgba(0,0,0,0.7)'}
              strokeWidth="7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Linha principal de percurso */}
            <path
              d={tileLayout.pathData}
              fill="none"
              stroke={strokeMainColor}
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {colorKmPace && kmMetrics?.segments.filter(segment=>segment.color).map((segment,index)=><path key={`pace-${index}`} d={segment.points.map((point,i)=>{const p=projectShareMapPoint(tileLayout,point);return `${i?'L':'M'} ${p.x} ${p.y}`;}).join(' ')} fill="none" stroke={segment.color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>)}
            {/* Ponto de Início (Verde ProRun) */}
            {tileLayout.startPoint && (
              <circle
                cx={tileLayout.startPoint.x}
                cy={tileLayout.startPoint.y}
                r="5"
                fill="#10b981"
                stroke="#ffffff"
                strokeWidth="2"
              />
            )}
            {/* Ponto de Conclusão (Laranja / Cor do Tema) */}
            {tileLayout.finishPoint && (
              <circle
                cx={tileLayout.finishPoint.x}
                cy={tileLayout.finishPoint.y}
                r="5"
                fill={routeColor === 'orange' ? '#f59e0b' : strokeMainColor}
                stroke="#ffffff"
                strokeWidth="2"
              />
            )}
          </>
        ) : (
          /* Quando não há percurso contínuo gravado, exibe o marcador no local exato do atleta */
          tileLayout.startPoint && (
            <g>
              <circle
                cx={tileLayout.startPoint.x}
                cy={tileLayout.startPoint.y}
                r="9"
                fill={strokeMainColor}
                fillOpacity="0.35"
              />
              <circle
                cx={tileLayout.startPoint.x}
                cy={tileLayout.startPoint.y}
                r="5.5"
                fill={strokeMainColor}
                stroke="#ffffff"
                strokeWidth="2.5"
              />
            </g>
          )
        )}
      </svg>

      </div>
      {showKm && <svg viewBox={`0 0 ${tileLayout.width} ${tileLayout.height}`} className="absolute inset-0 w-full h-full pointer-events-none" aria-label="Marcações de quilômetro e parciais">
        {visibleKm.map(marker=><g key={marker.km} transform={`translate(${marker.x} ${marker.y})`}>
          <title>{`${marker.km} km${marker.pace ? ` · ${marker.pace} min/km` : ''}`}</title>
          {showKmPace && marker.pace ? <><rect x="-29" y="-18" width="58" height="36" rx="10" fill="#022c22" stroke="white" strokeWidth="1.8"/><text y="-3" textAnchor="middle" fill="#a7f3d0" fontSize="9" fontWeight="800">{marker.km} KM</text><text y="11" textAnchor="middle" fill="white" fontSize="12" fontWeight="900">{marker.pace}</text></> : <><circle r="12" fill="#064e3b" stroke="white" strokeWidth="2"/><text textAnchor="middle" dy="4" fill="white" fontSize="11" fontWeight="900">{marker.km}</text></>}
        </g>)}
      </svg>}
      </div>
      {/* 3. Badge do Modo do Mapa */}
      <div className={`${fullBleed ? 'hidden' : ''} absolute bottom-1 right-1.5 z-20 pointer-events-none`}>
        <span className="text-[7.5px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-black/75 backdrop-blur-sm text-white border border-white/10 flex items-center gap-1 shadow-sm">
          <span>{mapMode === 'satellite' ? '🛰️ Satélite Real' : '🗺️ Ruas Reais'}</span>
          <span className="text-emerald-400 font-bold">
            {tileLayout.pathData ? '• Percurso' : '• Local Exato'}
          </span>
        </span>
      </div>
    </div>
  );
};

const RouteVideoModal=React.lazy(()=>import('./RouteVideoModal'));

interface IntervalShareMetricsBlockProps {
  report: IntervalWorkoutMetricsReport;
  includeRecovery: boolean;
  showHeartRate: boolean;
  isDarkText: boolean;
  aspectRatio: AspectRatio;
  hasMapInFlow: boolean;
  isMapOverlay?: boolean;
}

const IntervalShareMetricsBlock: React.FC<IntervalShareMetricsBlockProps> = ({
  report,
  includeRecovery,
  showHeartRate,
  isDarkText,
  aspectRatio,
  hasMapInFlow,
  isMapOverlay = false,
}) => {
  const useRecovery = includeRecovery && report.hasRecoveries;
  const summary = useRecovery ? report.withRecovery : report.withoutRecovery;
  const fastestRep = report.withoutRecovery.fastestRepNumber;
  const pairs = report.pairs;

  const useTwoCols =
    aspectRatio === 'square' ||
    (aspectRatio === 'portrait' && (pairs.length > 4 || hasMapInFlow || isMapOverlay || useRecovery)) ||
    (aspectRatio === 'story' &&
      (pairs.length > (hasMapInFlow || isMapOverlay ? 4 : 6) ||
        (useRecovery && pairs.length > 4)));

  const maxVisible = !useTwoCols
    ? (hasMapInFlow || isMapOverlay ? 4 : 6)
    : aspectRatio === 'story'
    ? (hasMapInFlow || isMapOverlay ? (useRecovery ? 6 : 8) : (useRecovery ? 10 : 14))
    : aspectRatio === 'portrait'
    ? (hasMapInFlow || isMapOverlay ? (useRecovery ? 4 : 6) : (useRecovery ? 6 : 8))
    : (hasMapInFlow || isMapOverlay ? 4 : (useRecovery ? 4 : 6));

  const visiblePairs = pairs.slice(0, maxVisible);
  const hiddenCount = Math.max(0, pairs.length - visiblePairs.length);

  const darkSurface = isMapOverlay || !isDarkText;
  const panelBg = isMapOverlay
    ? 'rgba(2, 6, 23, 0.52)'
    : darkSurface
    ? 'rgba(2, 6, 23, 0.48)'
    : 'rgba(255, 255, 255, 0.78)';
  const rowBg = isMapOverlay
    ? 'rgba(15, 23, 42, 0.52)'
    : darkSurface
    ? 'rgba(15, 23, 42, 0.48)'
    : 'rgba(248, 250, 252, 0.85)';
  const fastestBg = darkSurface
    ? 'rgba(16, 185, 129, 0.24)'
    : 'rgba(16, 185, 129, 0.16)';
  const borderCol = darkSurface ? 'rgba(255, 255, 255, 0.16)' : 'rgba(15, 23, 42, 0.14)';
  const fastestBorderCol = darkSurface ? 'rgba(52, 211, 153, 0.55)' : 'rgba(5, 150, 105, 0.45)';
  const mainText = darkSurface ? '#ffffff' : '#0f172a';
  const mutedText = darkSurface ? '#cbd5e1' : '#475569';
  const paceAccent = darkSurface ? '#fbbf24' : '#b45309';
  const bestAccent = darkSurface ? '#34d399' : '#047857';

  return (
    <div
      className="w-full rounded-2xl border p-2 text-left"
      style={{
        backgroundColor: panelBg,
        borderColor: borderCol,
        color: mainText,
      }}
    >
      {/* Resumo dos Tiros */}
      <div
        className="flex items-center justify-between gap-1.5 pb-1.5 mb-1.5 border-b"
        style={{ borderColor: borderCol }}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            <span
              className="text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded"
              style={{ backgroundColor: '#10b981', color: '#022c22' }}
            >
              TIROS ({report.intervals.length}x)
            </span>
            <span className="text-[7.5px] font-bold uppercase tracking-wide truncate" style={{ color: mutedText }}>
              {useRecovery ? 'Com rec.' : 'Só tiros'}
            </span>
          </div>
          <p className="text-[8px] font-bold mt-0.5 truncate" style={{ color: mutedText }}>
            {formatIntervalDuration(summary.totalDurationSeconds)} · {formatStepDistance(summary.totalDistanceMeters)}
            {summary.avgSpeedKmh ? ` · ${formatSpeedKmh(summary.avgSpeedKmh)}` : ''}
          </p>
        </div>
        <div className="text-right shrink-0">
          <span className="text-[7px] font-black uppercase tracking-wider block" style={{ color: mutedText }}>
            Pace médio
          </span>
          <div className="flex items-baseline justify-end gap-1">
            <span className="text-xs sm:text-sm font-black italic leading-none" style={{ color: bestAccent }}>
              {summary.avgPace}<span className="text-[8px] font-bold">/km</span>
            </span>
            {showHeartRate && summary.avgHeartRate && (
              <span className="text-[8px] font-black" style={{ color: darkSurface ? '#fda4af' : '#e11d48' }}>
                ♥{summary.avgHeartRate}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Lista Tiro a Tiro */}
      {!useTwoCols ? (
        <div className="space-y-1">
          <div
            className="grid grid-cols-[1fr_auto_auto] gap-2 px-1 text-[6.5px] font-black uppercase tracking-wider"
            style={{ color: mutedText }}
          >
            <span>Tiro / Dist.</span>
            <span className="text-right">Parcial</span>
            <span className="text-right min-w-[42px]">Ritmo</span>
          </div>
          {visiblePairs.map((pair) => {
            const isBest = pair.repNumber === fastestRep;
            return (
              <div
                key={pair.interval.stepId || pair.repNumber}
                className="rounded-lg border px-1.5 py-1"
                style={{
                  backgroundColor: isBest ? fastestBg : rowBg,
                  borderColor: isBest ? fastestBorderCol : borderCol,
                }}
              >
                <div className="grid grid-cols-[1fr_auto_auto] items-center gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-4 h-4 rounded flex items-center justify-center text-[8px] font-black shrink-0"
                      style={{
                        backgroundColor: isBest ? '#10b981' : darkSurface ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.1)',
                        color: isBest ? '#022c22' : mainText,
                      }}
                    >
                      {pair.repNumber}
                    </span>
                    <div className="min-w-0 leading-tight">
                      <div className="flex items-center gap-1">
                        <span className="text-[9px] font-black truncate">
                          Tiro {pair.repNumber}
                        </span>
                        {isBest && (
                          <span
                            className="inline-flex items-center gap-0.5 text-[6.5px] font-black uppercase px-1 py-0.2 rounded"
                            style={{ backgroundColor: '#10b981', color: '#022c22' }}
                          >
                            <Trophy className="w-2 h-2" /> Melhor
                          </span>
                        )}
                      </div>
                      <span className="text-[7.5px] font-bold block" style={{ color: mutedText }}>
                        {formatStepDistance(pair.interval.distanceMeters)}
                        {showHeartRate && pair.interval.avgHeartRate ? ` · ♥${pair.interval.avgHeartRate}` : ''}
                      </span>
                    </div>
                  </div>
                  <span className="text-[9.5px] font-black font-mono tabular-nums text-right">
                    {formatIntervalDuration(pair.interval.durationSeconds)}
                  </span>
                  <span
                    className="text-[9.5px] font-black font-mono tabular-nums text-right min-w-[42px]"
                    style={{ color: isBest ? bestAccent : paceAccent }}
                  >
                    {pair.interval.pace}
                  </span>
                </div>
                {useRecovery && pair.recovery && (
                  <div
                    className="mt-0.5 pt-0.5 border-t flex items-center justify-between text-[7px] font-bold"
                    style={{ borderColor: borderCol, color: mutedText }}
                  >
                    <span>Rec. {formatStepDistance(pair.recovery.distanceMeters)}</span>
                    <span className="font-mono tabular-nums">
                      {formatIntervalDuration(pair.recovery.durationSeconds)} · {pair.recovery.pace}/km
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-1">
          {visiblePairs.map((pair) => {
            const isBest = pair.repNumber === fastestRep;
            return (
              <div
                key={pair.interval.stepId || pair.repNumber}
                className="rounded-lg border px-1.5 py-1 leading-tight"
                style={{
                  backgroundColor: isBest ? fastestBg : rowBg,
                  borderColor: isBest ? fastestBorderCol : borderCol,
                }}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 min-w-0">
                    <span
                      className="px-1 rounded text-[7.5px] font-black shrink-0"
                      style={{
                        backgroundColor: isBest ? '#10b981' : darkSurface ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.1)',
                        color: isBest ? '#022c22' : mainText,
                      }}
                    >
                      #{pair.repNumber}
                    </span>
                    <span className="text-[7.5px] font-bold truncate" style={{ color: mutedText }}>
                      {formatStepDistance(pair.interval.distanceMeters)}
                    </span>
                  </span>
                  <span
                    className="text-[8.5px] font-black font-mono tabular-nums shrink-0"
                    style={{ color: isBest ? bestAccent : paceAccent }}
                  >
                    {pair.interval.pace}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-1 mt-0.5">
                  <span className="text-[8px] font-black font-mono tabular-nums">
                    {formatIntervalDuration(pair.interval.durationSeconds)}
                  </span>
                  <span className="text-[7px] font-bold truncate" style={{ color: isBest ? bestAccent : mutedText }}>
                    {isBest
                      ? '🏆 Melhor'
                      : showHeartRate && pair.interval.avgHeartRate
                      ? `♥${pair.interval.avgHeartRate}`
                      : pair.interval.avgSpeedKmh
                      ? `${pair.interval.avgSpeedKmh.toFixed(1).replace('.', ',')}km/h`
                      : ''}
                  </span>
                </div>
                {useRecovery && pair.recovery && (
                  <div className="text-[6.5px] font-bold font-mono tabular-nums truncate mt-0.5" style={{ color: mutedText }}>
                    Rec {formatIntervalDuration(pair.recovery.durationSeconds)} · {pair.recovery.pace}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {hiddenCount > 0 && (
        <p className="text-[7px] font-bold text-center mt-1" style={{ color: mutedText }}>
          +{hiddenCount} tiros · Média {summary.avgPace}/km · Melhor #{fastestRep} ({report.withoutRecovery.fastestPace}/km)
        </p>
      )}
    </div>
  );
};

export const WorkoutShareModal: React.FC<WorkoutShareModalProps> = ({ data, onClose }) => {
  const hasInitialPhoto = Boolean(data.initialPhotoUrl);
  // Theme and Styling State - DEFAULT TO TRANSPARENT BACKGROUND (Sticker PNG) or Photo when uploaded
  const [textTheme, setTextTheme] = useState<TextTheme>('white');
  const [backgroundType, setBackgroundType] = useState<BackgroundType>(
    data.initialBackgroundType || (hasInitialPhoto ? 'photo' : 'transparent')
  );
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('story');
  const [logoStyle, setLogoStyle] = useState<LogoStyle>('original');
  const [cardLayout, setCardLayout] = useState<CardLayout>(
    hasInitialPhoto || data.initialBackgroundType === 'photo'
      ? 'strava'
      : normalizeGpsPoints(data.route).length >= 2
      ? 'map'
      : 'strava'
  );
  const [isMapFullscreen, setIsMapFullscreen] = useState(false);
  const [isVideoOpen,setIsVideoOpen]=useState(false);
  const [videoSceneInput,setVideoSceneInput]=useState<RouteVideoSceneInput|null>(null);
  const [stravaRouteColor, setStravaRouteColor] = useState<StravaRouteColor>('orange');
  const [stravaStatsAlign, setStravaStatsAlign] = useState<'vertical' | 'horizontal'>('vertical');
  const [activePhraseTab, setActivePhraseTab] = useState<number>(0);
  const [metricsMode, setMetricsMode] = useState<'run' | 'intervals'>('run');
  const [intervalIncludeRecovery, setIntervalIncludeRecovery] = useState<boolean>(false);
  const [exportError, setExportError] = useState<string | null>(null);
  
  // Custom Background Photo State (no default surfer photo, user uploads their own)
  const [customPhotoUrl, setCustomPhotoUrl] = useState<string | null>(data.initialPhotoUrl || null);
  const [photoBrightness, setPhotoBrightness] = useState<number>(90); // 0-100%
  const [photoDimOverlay, setPhotoDimOverlay] = useState<number>(30); // 0-100%
  const [photoBlur, setPhotoBlur] = useState<number>(0); // 0-10px
  const [photoSrc, setPhotoSrc] = useState<string | null>(data.initialPhotoUrl || null);

  // Synchronize photo source whenever a photo is uploaded or provided
  useEffect(() => {
    if (customPhotoUrl) {
      setPhotoSrc(customPhotoUrl);
    } else if (data.initialPhotoUrl) {
      setPhotoSrc(data.initialPhotoUrl);
    } else {
      setPhotoSrc(null);
    }
  }, [customPhotoUrl, data.initialPhotoUrl]);

  // Metric toggles and overrides
  const [showRoute, setShowRoute] = useState<boolean>(true);
  const [showElevation, setShowElevation] = useState<boolean>(true);
  const [showHeartRate, setShowHeartRate] = useState<boolean>(true);
  const [showWeather, setShowWeather] = useState<boolean>(true);
  const [showLogo, setShowLogo] = useState<boolean>(true);
  const [customTitle, setCustomTitle] = useState<string>(data.title || data.workoutType || 'Treino Concluído');

  // Processed Logo with transparent background (no black box)
  const [processedLogoUrl, setProcessedLogoUrl] = useState<string>('/logo.png?v=11');
  const [isProcessingLogo, setIsProcessingLogo] = useState<boolean>(false);

  // Export State
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportSuccess, setExportSuccess] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const cardElementId = 'activity-social-share-card';

  useEffect(() => {
    if (data.autoOpenCamera && cameraInputRef.current) {
      cameraInputRef.current.click();
    }
  }, [data.autoOpenCamera]);

  const [athleteLiveLocation, setAthleteLiveLocation] = useState<[number, number] | null>(() => getSavedAthleteGpsLocation());

  useEffect(() => {
    // Busca localização atual silenciosamente caso o treino não tenha coordenadas gravadas
    requestCurrentAthletePosition().then((pos) => {
      if (pos) setAthleteLiveLocation(pos);
    });
  }, []);

  // Extract real points from route, supporting all structures and polyline formats
  const points: [number, number][] = React.useMemo(() => {
    const raw = 
      data.route || 
      (data as any).gpsRoute || 
      (data as any).points || 
      (data as any).coordinates ||
      (data as any).rawRoute ||
      (data as any).workout?.gpsRoute ||
      (data as any).workout?.route;
    
    const normalized = normalizeGpsPoints(raw);
    if (normalized.length > 0) return normalized;
    // Tenta fallback com a posição real do atleta
    const lastPos = athleteLiveLocation || getSavedAthleteGpsLocation();
    return lastPos ? [lastPos] : [];
  }, [data.route, (data as any).gpsRoute, (data as any).points, (data as any).coordinates, (data as any).rawRoute, (data as any).workout, athleteLiveLocation]);

  const [showKm,setShowKm]=useState(true);
  const [showKmPace,setShowKmPace]=useState(false);
  const [colorKmPace,setColorKmPace]=useState(false);
  const savedRoute = React.useMemo(()=>{
    const raw=data.route || (data as any).gpsRoute || (data as any).workout?.gpsRoute || (data as any).workout?.route;
    if(typeof raw==='string'){try{return JSON.parse(raw);}catch{return null;}}
    return raw;
  },[data]);
  const resolvedWeather = React.useMemo(
    () => normalizeWorkoutWeather(data.weather || savedRoute?.weather),
    [data.weather, savedRoute?.weather]
  );
  const weatherLabel = React.useMemo(
    () => formatWorkoutWeatherCompact(resolvedWeather),
    [resolvedWeather]
  );
  const kmMetrics=React.useMemo(()=>shareMapMetrics(points, savedRoute?.totalDistanceKm || data.distanceKm,Array.isArray(savedRoute?.kmSplits)?savedRoute.kmSplits:[]),[points,savedRoute,data.distanceKm]);
  const hasKmPaces=kmMetrics.markers.some(marker=>!!marker.pace);

  const effectiveIntervalRoute = React.useMemo(() => {
    const base = savedRoute && typeof savedRoute === 'object' ? savedRoute : {};
    const completedSteps = (base as any).completedSteps || data.completedSteps;
    if (!completedSteps && !(base as any).telemetrySamples && !(base as any).telemetry) {
      return undefined;
    }
    return {
      ...base,
      completedSteps,
    };
  }, [savedRoute, data.completedSteps]);

  const intervalReport = React.useMemo(() => {
    return resolveIntervalMetricsForWorkout(
      effectiveIntervalRoute,
      data.structuredWorkout,
      data.workoutDescription || data.title,
      data.workoutType
    );
  }, [effectiveIntervalRoute, data.structuredWorkout, data.workoutDescription, data.title, data.workoutType]);
  const hasIntervals = Boolean(intervalReport?.hasIntervals);
  const showIntervalMetrics = metricsMode === 'intervals' && Boolean(intervalReport?.hasIntervals);

  // Se houver percurso real registrado e o fundo não for foto, inicializa no Modo Padrão (ruas reais)
  const [mapDisplayMode, setMapDisplayMode] = useState<MapDisplayMode>(
    data.initialBackgroundType === 'photo' ? 'transparent' : (points.length >= 2 ? 'standard' : 'transparent')
  );

  const [mapView, setMapView] = useState<MapViewAdjustment>({ zoomOffset: 0, panX: 0, panY: 0, bearing: 0 });
  const [mapPitch, setMapPitch] = useState<number>(45);
  const [mapResetSignal, setMapResetSignal] = useState<number>(0);
  const gestureMap = (gesture: MapGesture) => setMapView(previous => applyMapGesture(previous, gesture));

  // Generate SVG Route
  const svgRoute: SvgRouteResult = React.useMemo(() => {
    return convertGpsPointsToSvgPath(points, 450, 450, 36);
  }, [points]);

  // Generate Map Tile Layout (Standard Street Map / Satellite Map)
  const mapLayoutDims = React.useMemo(() => {
    const width = 450;
    const height = aspectRatio === 'square' ? 200 : aspectRatio === 'portrait' ? 260 : 340;
    return { width, height };
  }, [aspectRatio]);

  const tileLayout: RenderedMapLayout = React.useMemo(() => {
    return generateMapTileLayout(points, mapLayoutDims.width, mapLayoutDims.height, mapDisplayMode, 30, undefined, mapView);
  }, [points, mapLayoutDims.width, mapLayoutDims.height, mapDisplayMode, mapView]);

  // Effect to process the logo and strip out black background
  useEffect(() => {
    let isMounted = true;
    setIsProcessingLogo(true);
    
    processLogoTransparency('/logo.png?v=11', logoStyle).then((transparentDataUrl) => {
      if (isMounted) {
        setProcessedLogoUrl(transparentDataUrl);
        setIsProcessingLogo(false);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [logoStyle]);

  // Handle Photo Upload
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      if (event.target?.result) {
        setCustomPhotoUrl(event.target.result as string);
        setBackgroundType('photo');
        setCardLayout(prev => (prev === 'map' ? 'strava' : prev));
      }
    };
    reader.readAsDataURL(file);
    // Reset input value so re-uploading the same file works properly
    e.target.value = '';
  };

  const isStrength = Boolean(
    data.workoutType &&
    (data.workoutType.toLowerCase().includes('fortalecimento') ||
     data.workoutType.toLowerCase().includes('força') ||
     data.workoutType.toLowerCase().includes('mobilidade'))
  );
  const strengthDurationSec = data.durationSeconds && data.durationSeconds > 0 ? data.durationSeconds : 2700;
  const strengthDurationMin = Math.max(1, Math.round(strengthDurationSec / 60));
  const strengthRpe = data.rpe ?? 6;
  const strengthLoadUA = Math.round(strengthDurationMin * strengthRpe);

  const openRouteVideo=()=>{
    if(points.length<2)return;
    setVideoSceneInput({points:points.map(point=>[point[0],point[1]]),title:customTitle,athleteName:data.athleteName,date:data.date,distanceKm:data.distanceKm,durationSeconds:data.durationSeconds,avgPace:data.avgPace,mapMode:mapDisplayMode,routeColor:stravaRouteColor==='emerald'?'#10b981':stravaRouteColor==='white'?'#ffffff':stravaRouteColor==='black'?'#0f172a':'#fb923c',logoUrl:'/logo.png?v=11',showLogo,showKm,showKmPace,kmSplits:kmMetrics.markers.length?savedRoute?.kmSplits:undefined});
    setIsVideoOpen(true);
  };

  // Handle Export Download
  const handleDownload = async () => {
    setIsExporting(true);
    setExportError(null);

    try {
      // Pré-carrega e aguarda todas as imagens do card (especialmente tiles do mapa e foto)
      const cardEl = document.getElementById(cardElementId);
      if (cardEl) {
        const imgElements = Array.from(cardEl.querySelectorAll('img')) as HTMLImageElement[];
        if (imgElements.length > 0) {
          await Promise.all(
            imgElements.map(img => {
              if (img.complete && img.naturalWidth > 0) return Promise.resolve(true);
              return new Promise(res => {
                const onFinish = () => res(true);
                img.addEventListener('load', onFinish, { once: true });
                img.addEventListener('error', onFinish, { once: true });
                setTimeout(onFinish, 2000);
              });
            })
          );
        }
      }
      await new Promise(r => setTimeout(r, 120));

      const isTransparent = cardLayout !== 'map' && backgroundType === 'transparent';
      const exportBgColor = backgroundType === 'light' ? '#f8fafc' : backgroundType === 'emerald' ? '#022c22' : '#090d16';
      const cleanTitle = (data.title || 'Treino').replace(/\s+/g, '_');
      const filename = isStrength
        ? `ProRun_${cleanTitle}_${strengthDurationMin}min`
        : `ProRun_${cleanTitle}_${data.distanceKm}km`;

      const result = cardLayout === 'map' && !isStrength
        ? await exportMapCardDirect({
            elementId: cardElementId,
            filename,
            aspectRatio,
            scale: 3,
            title: customTitle,
            athleteName: data.athleteName,
            distanceKm: data.distanceKm,
            avgPace: data.avgPace,
            durationSeconds: data.durationSeconds,
            avgHeartRate: data.avgHeartRate,
            showHeartRate,
            elevationGainMeters: data.elevationGainMeters,
            showElevation,
            weatherLabel,
            showWeather,
            showLogo,
            logoStyle,
            logoUrl: logoStyle === 'original' ? '/logo.png?v=11' : processedLogoUrl,
            showIntervalMetrics,
            intervalReport,
            intervalIncludeRecovery,
            triggerDownload: true,
          }).then(async (direct) =>
            direct.success
              ? direct
              : exportElementAsImage(cardElementId, filename, {
                  format: 'png',
                  transparent: isTransparent,
                  scale: 3,
                  backgroundColor: isTransparent ? undefined : exportBgColor,
                })
          )
        : await exportElementAsImage(cardElementId, filename, {
            format: 'png',
            transparent: isTransparent,
            scale: 3, // Ultra High Definition 3x for crisp social media rendering
            backgroundColor: isTransparent ? undefined : exportBgColor,
          });

      if (!result.success) {
        throw new Error('Falha na renderização da imagem');
      }

      setExportSuccess(true);
      setTimeout(() => setExportSuccess(false), 3000);
    } catch (e) {
      console.error('Falha ao exportar:', e);
      setExportError('Não foi possível gerar a imagem. Tente novamente.');
    } finally {
      setIsExporting(false);
    }
  };

  // Handle Mobile Native Share
  const handleNativeShare = async () => {
    setIsExporting(true);
    setExportError(null);

    try {
      const cardEl = document.getElementById(cardElementId);
      if (cardEl) {
        const imgElements = Array.from(cardEl.querySelectorAll('img')) as HTMLImageElement[];
        if (imgElements.length > 0) {
          await Promise.all(
            imgElements.map(img => {
              if (img.complete && img.naturalWidth > 0) return Promise.resolve(true);
              return new Promise(res => {
                const onFinish = () => res(true);
                img.addEventListener('load', onFinish, { once: true });
                img.addEventListener('error', onFinish, { once: true });
                setTimeout(onFinish, 2000);
              });
            })
          );
        }
      }
      await new Promise(r => setTimeout(r, 120));

      const isTransparent = cardLayout !== 'map' && backgroundType === 'transparent';
      const exportBgColor = backgroundType === 'light' ? '#f8fafc' : backgroundType === 'emerald' ? '#022c22' : '#090d16';
      const cleanTitle = (data.title || 'Treino').replace(/\s+/g, '_');
      const filename = isStrength
        ? `ProRun_${cleanTitle}_${strengthDurationMin}min`
        : `ProRun_${cleanTitle}_${data.distanceKm}km`;

      const result = cardLayout === 'map' && !isStrength
        ? await exportMapCardDirect({
            elementId: cardElementId,
            filename,
            aspectRatio,
            scale: 2,
            title: customTitle,
            athleteName: data.athleteName,
            distanceKm: data.distanceKm,
            avgPace: data.avgPace,
            durationSeconds: data.durationSeconds,
            avgHeartRate: data.avgHeartRate,
            showHeartRate,
            elevationGainMeters: data.elevationGainMeters,
            showElevation,
            weatherLabel,
            showWeather,
            showLogo,
            logoStyle,
            logoUrl: logoStyle === 'original' ? '/logo.png?v=11' : processedLogoUrl,
            showIntervalMetrics,
            intervalReport,
            intervalIncludeRecovery,
            triggerDownload: !navigator.share,
          }).then(async (direct) =>
            direct.success
              ? direct
              : exportElementAsImage(cardElementId, filename, {
                  format: 'png',
                  transparent: isTransparent,
                  scale: 2,
                  backgroundColor: isTransparent ? undefined : exportBgColor,
                })
          )
        : await exportElementAsImage(cardElementId, filename, {
            format: 'png',
            transparent: isTransparent,
            scale: 2,
            backgroundColor: isTransparent ? undefined : exportBgColor,
          });

      if (!result.success || !result.blob) {
        throw new Error('Falha ao gerar blob de imagem para compartilhamento');
      }

      if (navigator.share) {
        const file = new File([result.blob], `${filename}.png`, { type: 'image/png' });
        const intervalShareSummary = showIntervalMetrics && intervalReport
          ? (intervalIncludeRecovery && intervalReport.hasRecoveries ? intervalReport.withRecovery : intervalReport.withoutRecovery)
          : null;
        await navigator.share({
          files: [file],
          title: isStrength ? `Treino ProRun - Fortalecimento` : `Treino ProRun - ${formatDistance(data.distanceKm)} km`,
          text: isStrength
            ? `💪 ${data.workoutType || 'Fortalecimento'} • Tempo ${formatDuration(strengthDurationSec)} • PSE ${strengthRpe}/10 (${strengthLoadUA} UA)${data.avgHeartRate ? ` • FC média ${data.avgHeartRate} bpm` : ''}`
            : intervalShareSummary && intervalReport
            ? `⚡ ${intervalReport.intervals.length}x Tiros • Pace médio ${intervalShareSummary.avgPace}/km • Melhor tiro ${intervalReport.withoutRecovery.fastestPace}/km • Total ${formatDistance(data.distanceKm)} km`
            : `🏃‍♂️ ${formatDistance(data.distanceKm)} km • Pace ${data.avgPace}/km • Tempo ${formatDuration(data.durationSeconds)}${data.avgHeartRate ? ` • FC média ${data.avgHeartRate} bpm` : ''}`
        });
      } else {
        setExportSuccess(true);
        setTimeout(() => setExportSuccess(false), 3000);
      }
    } catch (e) {
      console.log('Share canceled or not supported');
    } finally {
      setIsExporting(false);
    }
  };

  // Get Aspect Ratio Container Classes (Scaled to fit comfortably on all screens with full photo in view)
  const getAspectRatioClasses = () => {
    switch (aspectRatio) {
      case 'story':
        return 'w-[250px] h-[444px] sm:w-[285px] sm:h-[506px] max-w-full'; // 9:16 Story
      case 'square':
        return 'w-[250px] h-[250px] sm:w-[285px] sm:h-[285px] max-w-full aspect-square'; // 1:1 Feed
      case 'portrait':
        return 'w-[250px] h-[312px] sm:w-[285px] sm:h-[356px] max-w-full'; // 4:5 Retrato
    }
  };

  const isDarkText = textTheme === 'black';
  const strokeMainColor = stravaRouteColor === 'orange' ? '#fc4c02' : stravaRouteColor === 'emerald' ? '#10b981' : stravaRouteColor === 'black' ? '#000000' : '#ffffff';

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/90 backdrop-blur-md p-2 sm:p-4 overflow-y-auto" onClick={onClose}>
      <div style={isMapFullscreen ? { position: 'fixed', inset: 0, width: '100%', maxWidth: 'none', height: '100dvh', maxHeight: '100dvh', borderRadius: 0, margin: 0 } : undefined} className={`share-studio-modal ${isMapFullscreen ? 'map-fullscreen' : ''} bg-slate-900 border border-white/10 rounded-[2.5rem] w-full max-w-2xl max-h-[95vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 my-auto pointer-events-auto relative`} onClick={e => e.stopPropagation()}>
        
        {isMapFullscreen && <style>{`
          .map-fullscreen > div:nth-of-type(1) {padding: 8px 12px;}
          .map-fullscreen > div:nth-of-type(1) p, .map-fullscreen > div:nth-of-type(1) h2 span, .map-fullscreen > div:nth-of-type(2) {display: none;}
          .map-fullscreen .share-editor-body {padding: 0 8px 8px; gap: 0;}
          .map-fullscreen .share-editor-body > :not([data-map-workspace]) {display: none;}
          .map-fullscreen [data-map-workspace] > :not(.share-card-stage):not(section) {display: none;}
          .map-fullscreen .share-card-stage {padding: 0; border: 0; border-radius: 0;}
          .map-fullscreen [aria-label="Estilo e zoom do mapa"] {margin-top: 4px; padding: 6px;}
          .map-fullscreen [aria-label="Estilo e zoom do mapa"] p {display: none;}
        `}</style>}
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-white/10 flex items-center justify-between bg-slate-950 shrink-0 relative z-30">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-white uppercase italic tracking-wider flex items-center gap-2">
                Postar Treino <span className="text-[10px] text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">Foto & Card</span>
              </h2>
              <p className="text-[11px] text-slate-400 font-medium">
                Personalize sua foto, dados e plano de fundo para compartilhar
              </p>
            </div>
          </div>
          <button
            onClick={() => isMapFullscreen ? setIsMapFullscreen(false) : onClose()}
            aria-label={isMapFullscreen ? 'Concluir edição do mapa' : 'Fechar visualização'}
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
            title="Fechar Visualização"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* BARRA SUPERIOR: STATUS & AÇÕES RÁPIDAS */}
        <div className="bg-slate-950 border-b border-white/10 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-2.5 shrink-0 relative z-20 shadow-md">
          <div className="flex items-center gap-2">
            <span className="text-xs font-black uppercase italic tracking-wider text-emerald-400 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" />
              Card Oficial ProRun
            </span>
            <span className="text-[10px] text-slate-500">•</span>
            <span className="text-[11px] text-slate-400">
              <strong className="text-white uppercase">{aspectRatio === 'story' ? 'Story (9:16)' : aspectRatio === 'square' ? 'Feed (1:1)' : 'Retrato (4:5)'}</strong>
            </span>
          </div>

          <button
            type="button"
            onClick={handleDownload}
            disabled={isExporting}
            className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black uppercase italic flex items-center gap-1.5 shadow-md transition-all cursor-pointer disabled:opacity-50"
            title={backgroundType === 'transparent' ? 'Baixar Sticker PNG Transparente' : 'Baixar Imagem Final'}
          >
            {isExporting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            <span>{backgroundType === 'transparent' ? 'Baixar PNG' : 'Baixar'}</span>
          </button>
        </div>

        {!isStrength&&<div className="px-4 sm:px-6 py-2 border-b border-white/10"><button type="button" disabled={points.length<2||isExporting} onClick={openRouteVideo} className="w-full py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-black flex items-center justify-center gap-2 disabled:opacity-40"><Video size={16}/>Criar vídeo do percurso</button></div>}

        {/* Content Body: Foto em Primeiro Plano no Topo e Botões de Edição na Parte de Baixo */}
        <div className="share-editor-body flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 flex flex-col items-center gap-5">
          
          {/* FOTO EM PRIMEIRO PLANO: Card Live Preview Stage */}
          <div data-map-workspace className="w-full flex flex-col items-center justify-center shrink-0">
            <div 
              className={`share-card-stage p-2 sm:p-3 bg-slate-950/90 ${cardLayout !== 'map' && backgroundType === 'transparent' ? 'rounded-[2.2rem]' : 'rounded-2xl'} border border-white/10 shadow-2xl relative flex flex-col items-center max-w-full overflow-visible transition-all`}
            >
              {/* Universal transparency checkerboard pattern behind card when transparent is selected */}
              {cardLayout !== 'map' && backgroundType === 'transparent' && (
                <div 
                  className="absolute inset-4 rounded-[2rem] opacity-35 pointer-events-none"
                  style={{
                    backgroundImage: 'linear-gradient(45deg, #334155 25%, transparent 25%), linear-gradient(-45deg, #334155 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #334155 75%), linear-gradient(-45deg, transparent 75%, #334155 75%)',
                    backgroundSize: '16px 16px',
                    backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px'
                  }}
                />
              )}

              {/* THE EXPORTABLE SOCIAL CARD */}
              <div 
                id={cardElementId}
                data-export-card="true"
                className={`relative overflow-hidden flex flex-col justify-between ${cardLayout === 'map' && !isStrength ? 'p-0' : aspectRatio === 'square' ? 'p-3.5 sm:p-5' : 'p-5 sm:p-7'} transition-all duration-300 ${cardLayout !== 'map' && backgroundType === 'transparent' ? 'rounded-[2rem]' : 'rounded-none'} select-none ${isMapFullscreen ? '' : getAspectRatioClasses()}`}
                style={{
                  ...(isMapFullscreen ? { width: `min(calc(100vw - 16px), calc((100dvh - 280px) * ${aspectRatio === 'story' ? 9/16 : aspectRatio === 'portrait' ? 4/5 : 1}))`, aspectRatio: aspectRatio === 'story' ? '9 / 16' : aspectRatio === 'portrait' ? '4 / 5' : '1', borderRadius: 0, padding: 0 } : {}),
                  backgroundColor: backgroundType === 'transparent' 
                    ? 'transparent' 
                    : backgroundType === 'dark' 
                    ? '#090d16' 
                    : backgroundType === 'light' 
                    ? '#f8fafc' 
                    : backgroundType === 'emerald'
                    ? '#022c22'
                    : backgroundType === 'photo'
                    ? '#090d16'
                    : 'transparent'
                }}
              >
                {/* Background Photo: Displayed when photo mode is active */}
                {backgroundType === 'photo' && photoSrc && (
                  <>
                    <img
                      src={photoSrc}
                      alt="Foto do Treino"
                      crossOrigin={photoSrc.startsWith('data:') ? undefined : 'anonymous'}
                      onError={() => {
                        if (photoSrc !== FALLBACK_SPORT_PHOTO_SVG) {
                          setPhotoSrc(FALLBACK_SPORT_PHOTO_SVG);
                        }
                      }}
                      className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none"
                      style={{
                        filter: `brightness(${photoBrightness}%) blur(${photoBlur}px)`
                      }}
                    />
                    {/* Dim Vignette Overlay */}
                    <div 
                      className="absolute inset-0 bg-black transition-opacity pointer-events-none"
                      style={{ opacity: photoDimOverlay / 100 }}
                    />
                  </>
                )}

                {/* Empty State when photo mode is selected without a photo */}
                {backgroundType === 'photo' && !photoSrc && (
                  <div 
                    onClick={(e) => {
                      e.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                    className="absolute inset-0 flex flex-col items-center justify-center p-6 bg-slate-950/90 text-center cursor-pointer border-2 border-dashed border-emerald-500/40 rounded-3xl m-3 hover:bg-slate-900 transition-all z-20 group"
                  >
                    <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mb-3 shadow-lg group-hover:scale-105 transition-transform">
                      <Camera className="w-7 h-7" />
                    </div>
                    <span className="text-xs font-black uppercase text-white tracking-wider">Nenhuma foto selecionada</span>
                    <span className="text-[10px] text-emerald-400 font-bold mt-1">Toque aqui para escolher da Galeria ou Câmera</span>
                  </div>
                )}

                {/* Gradient Subtle Accent Backgrounds */}
                {backgroundType === 'dark' && (
                  <div className="absolute inset-0 bg-gradient-to-b from-slate-900 via-slate-950 to-black pointer-events-none" />
                )}
                {backgroundType === 'light' && (
                  <div className="absolute inset-0 bg-gradient-to-b from-slate-100 via-white to-slate-200 pointer-events-none" />
                )}
                {backgroundType === 'emerald' && (
                  <div className="absolute inset-0 bg-gradient-to-b from-emerald-950 via-slate-950 to-emerald-950/90 pointer-events-none" />
                )}

              {cardLayout === 'map' && !isStrength ? (
                <>
                  <SocialWorkoutMapRenderer fullBleed points={points} mapMode={mapDisplayMode === 'transparent' ? 'standard' : mapDisplayMode} aspectRatio={aspectRatio} routeColor={stravaRouteColor} isDarkText={false} strokeMainColor={strokeMainColor} mapView={mapView} onGesture={gestureMap} pitch={mapPitch} resetSignal={mapResetSignal} onPitchChange={setMapPitch} kmMetrics={kmMetrics} showKm={showKm} showKmPace={showKmPace} colorKmPace={colorKmPace} />
                  <div className="absolute inset-0 pointer-events-none" style={{background: showIntervalMetrics ? 'linear-gradient(to bottom, rgba(0,0,0,.15), transparent 24%, rgba(0,0,0,.45) 45%, rgba(0,0,0,.92) 100%)' : 'linear-gradient(to bottom, rgba(0,0,0,.15), transparent 28%, rgba(0,0,0,.12) 43%, rgba(0,0,0,.85) 100%)'}} />
                  <div className={`absolute inset-x-0 bottom-0 pointer-events-none text-white ${showIntervalMetrics ? 'p-3 sm:p-4' : 'p-5'}`} style={{color: '#fff', textShadow: '0 1px 4px rgba(0,0,0,.7)'}}>
                    {showIntervalMetrics && intervalReport ? (
                      <>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <div className="flex items-center gap-2 min-w-0">
                            {showLogo && (
                              logoStyle === 'original' ? (
                                <div className="w-7 h-7 overflow-hidden rounded-lg bg-black border border-white/25 shadow-lg flex items-center justify-center p-0.5 shrink-0">
                                  <img src="/logo.png?v=11" alt="ProRun LB" crossOrigin="anonymous" className="w-full h-full rounded-[6px] block" />
                                </div>
                              ) : (
                                <img src={processedLogoUrl} alt="ProRun LB" crossOrigin="anonymous" className="w-7 h-7 shrink-0 filter drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)] block" />
                              )
                            )}
                            <h3 className="font-black italic text-xs sm:text-sm leading-tight truncate">{customTitle}</h3>
                          </div>
                          <span className="text-[9px] font-black uppercase tracking-wide shrink-0 text-emerald-300">
                            {data.distanceKm.toFixed(2).replace('.', ',')} km · {formatDuration(data.durationSeconds)}
                          </span>
                        </div>
                        <IntervalShareMetricsBlock
                          report={intervalReport}
                          includeRecovery={intervalIncludeRecovery}
                          showHeartRate={showHeartRate}
                          isDarkText={false}
                          aspectRatio={aspectRatio}
                          hasMapInFlow={false}
                          isMapOverlay={true}
                        />
                        <div className="mt-1.5 flex items-center justify-between gap-2">
                          <p className="text-[8px] font-bold uppercase tracking-wide truncate">
                            {data.athleteName || 'ProRun LB'}
                            {showWeather && weatherLabel ? ` · ${weatherLabel}` : ''}
                          </p>
                          <p className="text-[6.5px] opacity-70 shrink-0">Mapa 3D: OpenFreeMap · Esri · AWS</p>
                        </div>
                      </>
                    ) : (
                      <>
                        {showLogo && (
                          <div className="mb-2.5 flex items-center justify-start">
                            {logoStyle === 'original' ? (
                              <div className="w-11 h-11 sm:w-12 sm:h-12 overflow-hidden rounded-xl bg-black border border-white/25 shadow-xl flex items-center justify-center p-0.5 shrink-0">
                                <img
                                  src="/logo.png?v=11"
                                  alt="ProRun LB"
                                  crossOrigin="anonymous"
                                  className="w-full h-full rounded-[9px] block"
                                />
                              </div>
                            ) : (
                              <img
                                src={processedLogoUrl}
                                alt="ProRun LB"
                                crossOrigin="anonymous"
                                className="w-11 h-11 sm:w-12 sm:h-12 shrink-0 filter drop-shadow-[0_2px_8px_rgba(0,0,0,0.65)] block"
                              />
                            )}
                          </div>
                        )}
                        <h3 className={`font-black italic text-lg leading-tight break-words ${showWeather && weatherLabel ? 'mb-1' : 'mb-3'}`}>{customTitle}</h3>
                        {showWeather && weatherLabel && (
                          <p className="text-[10px] font-bold tracking-wide text-amber-200 mb-2.5">
                            {weatherLabel}
                          </p>
                        )}
                        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                          <div><p className="text-[10px] opacity-90">Distância</p><p className="text-xl font-black italic">{data.distanceKm.toFixed(2).replace('.', ',')} <span className="text-xs">km</span></p></div>
                          <div><p className="text-[10px] opacity-90">Pace geral</p><p className="text-xl font-black italic">{data.avgPace} <span className="text-xs">/km</span></p></div>
                          <div><p className="text-[10px] opacity-90">Tempo</p><p className="text-lg font-black italic">{formatDuration(data.durationSeconds)}</p></div>
                          {showHeartRate && !!data.avgHeartRate && <div><p className="text-[10px] opacity-90">FC média</p><p className="text-lg font-black italic">{data.avgHeartRate} <span className="text-xs">bpm</span></p></div>}
                          {showElevation && data.elevationGainMeters != null && <div><p className="text-[10px] opacity-90">Elevação</p><p className="text-lg font-black italic">{Math.round(data.elevationGainMeters)} m</p></div>}
                        </div>
                        {data.athleteName && <p className="mt-3 text-[9px] font-bold uppercase tracking-wide">{data.athleteName}</p>}
                        <p className="mt-2 text-[7px] opacity-70">Mapa 3D: OpenFreeMap · Esri · AWS Terrain</p>
                      </>
                    )}
                  </div>
                </>
              ) : cardLayout === 'strava' ? (
                /* ============================================================================
                 * FORMATO ESTILO STRAVA (CENTRALIZADO):
                 * 1. Logo Centralizada no Topo
                 * 2. Mapa (Traçado GPS) Centralizado Abaixo da Logo
                 * 3. Dados Simples da Corrida Centralizados Abaixo do Mapa
                 * ============================================================================ */
                <div className="relative z-10 flex-1 flex flex-col items-center justify-between text-center h-full py-1">
                  {/* 1. TOPO: MINHA LOGO CENTRALIZADA */}
                  <div className="flex flex-col items-center justify-center shrink-0 space-y-1">
                    {showLogo && (
                      <div className="relative flex items-center justify-center">
                        {logoStyle === 'original' ? (
                          <div className={`overflow-hidden rounded-2xl bg-black border border-white/25 shadow-2xl flex items-center justify-center ${
                            showIntervalMetrics
                              ? (aspectRatio === 'square' ? 'w-8 h-8 p-0.5' : 'w-10 h-10 sm:w-12 sm:h-12 p-0.5')
                              : (aspectRatio === 'square' ? 'w-12 h-12 sm:w-14 sm:h-14 p-0.5' : 'w-16 h-16 sm:w-18 sm:h-18 p-1')
                          }`}>
                            <img 
                              src="/logo.png?v=11" 
                              alt="ProRun Logo Oficial"
                              crossOrigin="anonymous"
                              className="w-full h-full rounded-xl block"
                            />
                          </div>
                        ) : (
                          <img 
                            src={processedLogoUrl} 
                            alt="ProRun Logo"
                            crossOrigin="anonymous"
                            className={`object-contain filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.65)] ${
                              showIntervalMetrics
                                ? (aspectRatio === 'square' ? 'w-8 h-8' : 'w-10 h-10 sm:w-12 sm:h-12')
                                : (aspectRatio === 'square' ? 'w-12 h-12 sm:w-14 sm:h-14' : 'w-16 h-16 sm:w-20 sm:h-20')
                            }`}
                          />
                        )}
                      </div>
                    )}

                    {customTitle && (
                      <p
                        className="text-[9px] sm:text-[10px] font-black uppercase tracking-[0.2em] italic pt-0.5 line-clamp-1 max-w-full"
                        style={{
                          color: isDarkText ? '#000000' : '#ffffff',
                          textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.95)' : '0 2px 6px rgba(0,0,0,0.95)'
                        }}
                      >
                        {customTitle}
                      </p>
                    )}
                  </div>

                  {/* 2. ABAIXO DA LOGO: O MAPA (OU EMBLEMA DE FORÇA SE FORTALECIMENTO) */}
                  {showRoute && (() => {
                    const strokeMainColor =
                      stravaRouteColor === 'orange'
                        ? '#fc4c02'
                        : stravaRouteColor === 'emerald'
                        ? '#10b981'
                        : stravaRouteColor === 'black'
                        ? '#000000'
                        : '#ffffff';

                    if (isStrength) {
                      return (
                        <div className={`relative z-10 flex-1 min-h-0 w-full flex flex-col items-center justify-center overflow-hidden ${aspectRatio === 'square' ? 'my-0.5' : 'my-2'}`}>
                          <svg
                            viewBox="0 0 240 120"
                            className={`w-full h-full filter drop-shadow-[0_6px_16px_rgba(0,0,0,0.65)] ${
                              aspectRatio === 'square'
                                ? 'max-h-[68px] sm:max-h-[82px]'
                                : aspectRatio === 'portrait'
                                ? 'max-h-[95px] sm:max-h-[115px]'
                                : 'max-h-[125px] sm:max-h-[150px]'
                            }`}
                          >
                            {/* Haltere / Emblema Vetorial Esportivo de Fortalecimento */}
                            <g stroke={stravaRouteColor === 'black' ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.65)'} strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" fill="none">
                              <line x1="65" y1="60" x2="175" y2="60" />
                              <rect x="42" y="32" width="16" height="56" rx="5" />
                              <rect x="24" y="42" width="12" height="36" rx="4" />
                              <rect x="182" y="32" width="16" height="56" rx="5" />
                              <rect x="204" y="42" width="12" height="36" rx="4" />
                            </g>
                            <g stroke={strokeMainColor} strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
                              <line x1="65" y1="60" x2="175" y2="60" />
                              <rect x="42" y="32" width="16" height="56" rx="5" fill={strokeMainColor} fillOpacity="0.2" />
                              <rect x="24" y="42" width="12" height="36" rx="4" fill={strokeMainColor} fillOpacity="0.35" />
                              <rect x="182" y="32" width="16" height="56" rx="5" fill={strokeMainColor} fillOpacity="0.2" />
                              <rect x="204" y="42" width="12" height="36" rx="4" fill={strokeMainColor} fillOpacity="0.35" />
                            </g>
                          </svg>
                        </div>
                      );
                    }

                    const activeRouteSvg = svgRoute.pathData ? svgRoute : SAMPLE_STRAVA_ROUTE;

                    return (
                      <div className={`relative z-10 flex-1 min-h-0 w-full flex flex-col items-center justify-center overflow-hidden ${showIntervalMetrics ? 'my-1' : (aspectRatio === 'square' ? 'my-0.5' : 'my-2')}`}>
                        {mapDisplayMode === 'transparent' ? (
                          /* MODO TRANSPARENTE: Apenas o Traçado Vetorial com Alto Contraste */
                          <svg 
                            viewBox={activeRouteSvg.viewBox} 
                            className={`w-full h-full filter drop-shadow-[0_6px_16px_rgba(0,0,0,0.65)] ${
                              showIntervalMetrics
                                ? (aspectRatio === 'square'
                                    ? 'max-h-[48px] sm:max-h-[58px]'
                                    : aspectRatio === 'portrait'
                                    ? 'max-h-[68px] sm:max-h-[82px]'
                                    : 'max-h-[90px] sm:max-h-[110px]')
                                : (aspectRatio === 'square' 
                                    ? 'max-h-[78px] sm:max-h-[95px]' 
                                    : aspectRatio === 'portrait'
                                    ? 'max-h-[115px] sm:max-h-[140px]'
                                    : 'max-h-[155px] sm:max-h-[195px]')
                            }`}
                          >
                            {/* Sombra de Contraste do Traçado */}
                            <path
                              d={activeRouteSvg.pathData}
                              fill="none"
                              stroke={stravaRouteColor === 'black' ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.65)'}
                              strokeWidth="10"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                            {/* Linha Principal do Mapa */}
                            <path
                              d={activeRouteSvg.pathData}
                              fill="none"
                              stroke={strokeMainColor}
                              strokeWidth="6"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                            {/* Ponto Inicial */}
                            {activeRouteSvg.startPoint && (
                              <circle
                                cx={activeRouteSvg.startPoint.x}
                                cy={activeRouteSvg.startPoint.y}
                                r="6"
                                fill="#10b981"
                                stroke="#ffffff"
                                strokeWidth="2.5"
                              />
                            )}
                            {/* Ponto Final */}
                            {activeRouteSvg.finishPoint && (
                              <circle
                                cx={activeRouteSvg.finishPoint.x}
                                cy={activeRouteSvg.finishPoint.y}
                                r="6"
                                fill={strokeMainColor}
                                stroke="#ffffff"
                                strokeWidth="2.5"
                              />
                            )}
                          </svg>
                        ) : (
                          /* MODO PADRÃO (RUAS REAIS) OU MODO SATÉLITE REAL */
                          <SocialWorkoutMapRenderer
                            points={points}
                            mapMode={mapDisplayMode}
                            mapView={mapView}
                            onGesture={gestureMap}
                            pitch={mapPitch}
                            resetSignal={mapResetSignal}
                            onPitchChange={setMapPitch}
                            kmMetrics={kmMetrics} showKm={showKm} showKmPace={showKmPace} colorKmPace={colorKmPace}
                            aspectRatio={aspectRatio}
                            compactHeight={showIntervalMetrics}
                            routeColor={stravaRouteColor}
                            isDarkText={isDarkText}
                            strokeMainColor={strokeMainColor}
                          />
                        )}
                      </div>
                    );
                  })()}

                  {/* 3. ABAIXO DO MAPA: DADOS SIMPLES (FORTALECIMENTO OU CORRIDA) */}
                  <div className="w-full flex flex-col items-center justify-center shrink-0 space-y-2">
                    {isStrength ? (
                      stravaStatsAlign === 'vertical' && aspectRatio !== 'square' ? (
                        <div className="flex flex-col items-center justify-center space-y-1.5 sm:space-y-2">
                          {/* Tempo de Sessão */}
                          <div className="flex flex-col items-center leading-none">
                            <span
                              className="text-[8px] sm:text-[9px] font-bold uppercase tracking-[0.22em] opacity-90"
                              style={{
                                color: isDarkText ? '#000000' : '#e2e8f0',
                                textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 4px rgba(0,0,0,0.95)'
                              }}
                            >
                              Tempo de Treino
                            </span>
                            <span
                              className="text-2xl sm:text-3xl font-black tracking-tight mt-0.5"
                              style={{
                                color: isDarkText ? '#000000' : '#ffffff',
                                textShadow: isDarkText ? '0 2px 4px rgba(255,255,255,0.95)' : '0 3px 8px rgba(0,0,0,0.95)'
                              }}
                            >
                              {formatDuration(strengthDurationSec)}
                            </span>
                          </div>

                          {/* Intensidade (PSE) */}
                          <div className="flex flex-col items-center leading-none">
                            <span
                              className="text-[8px] sm:text-[9px] font-bold uppercase tracking-[0.22em] opacity-90"
                              style={{
                                color: isDarkText ? '#000000' : '#e2e8f0',
                                textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 4px rgba(0,0,0,0.95)'
                              }}
                            >
                              Intensidade
                            </span>
                            <span
                              className="text-xl sm:text-2xl font-black tracking-tight mt-0.5"
                              style={{
                                color: isDarkText ? '#000000' : '#ffffff',
                                textShadow: isDarkText ? '0 2px 4px rgba(255,255,255,0.95)' : '0 3px 8px rgba(0,0,0,0.95)'
                              }}
                            >
                              PSE {strengthRpe}<span className="text-xs sm:text-sm font-bold">/10</span>
                            </span>
                          </div>

                          {/* Volume / Exercícios ou Modalidade */}
                          <div className="flex flex-col items-center leading-none">
                            <span
                              className="text-[8px] sm:text-[9px] font-bold uppercase tracking-[0.22em] opacity-90"
                              style={{
                                color: isDarkText ? '#000000' : '#e2e8f0',
                                textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 4px rgba(0,0,0,0.95)'
                              }}
                            >
                              {data.exercisesCount && data.exercisesCount > 0 ? 'Prescrição' : 'Modalidade'}
                            </span>
                            <span
                              className="text-lg sm:text-xl font-black uppercase italic tracking-tight mt-0.5"
                              style={{
                                color: isDarkText ? '#000000' : '#34d399',
                                textShadow: isDarkText ? '0 2px 4px rgba(255,255,255,0.95)' : '0 3px 8px rgba(0,0,0,0.95)'
                              }}
                            >
                              {data.exercisesCount && data.exercisesCount > 0 ? `${data.exercisesCount} Exercícios` : (data.workoutType || 'Força & Core')}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="w-full grid grid-cols-3 gap-2 pt-1 items-center text-center">
                          <div className="flex flex-col items-center">
                            <span
                              className="text-[7px] sm:text-[8px] font-bold uppercase tracking-widest opacity-90"
                              style={{
                                color: isDarkText ? '#000000' : '#e2e8f0',
                                textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 3px rgba(0,0,0,0.95)'
                              }}
                            >
                              Tempo
                            </span>
                            <span
                              className={`${aspectRatio === 'square' ? 'text-sm sm:text-base' : 'text-lg sm:text-xl'} font-black tracking-tight`}
                              style={{
                                color: isDarkText ? '#000000' : '#ffffff',
                                textShadow: isDarkText ? '0 1px 3px rgba(255,255,255,0.95)' : '0 2px 6px rgba(0,0,0,0.95)'
                              }}
                            >
                              {formatDuration(strengthDurationSec)}
                            </span>
                          </div>

                          <div
                            className="flex flex-col items-center border-x px-1"
                            style={{ borderColor: isDarkText ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.25)' }}
                          >
                            <span
                              className="text-[7px] sm:text-[8px] font-bold uppercase tracking-widest opacity-90"
                              style={{
                                color: isDarkText ? '#000000' : '#e2e8f0',
                                textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 3px rgba(0,0,0,0.95)'
                              }}
                            >
                              Esforço
                            </span>
                            <span
                              className={`${aspectRatio === 'square' ? 'text-sm sm:text-base' : 'text-lg sm:text-xl'} font-black tracking-tight`}
                              style={{
                                color: isDarkText ? '#000000' : '#ffffff',
                                textShadow: isDarkText ? '0 1px 3px rgba(255,255,255,0.95)' : '0 2px 6px rgba(0,0,0,0.95)'
                              }}
                            >
                              PSE {strengthRpe}<span className="text-[9px] font-bold">/10</span>
                            </span>
                          </div>

                          <div className="flex flex-col items-center">
                            <span
                              className="text-[7px] sm:text-[8px] font-bold uppercase tracking-widest opacity-90"
                              style={{
                                color: isDarkText ? '#000000' : '#e2e8f0',
                                textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 3px rgba(0,0,0,0.95)'
                              }}
                            >
                              {data.exercisesCount && data.exercisesCount > 0 ? 'Ficha' : 'Foco'}
                            </span>
                            <span
                              className={`${aspectRatio === 'square' ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'} font-black uppercase italic tracking-tight`}
                              style={{
                                color: isDarkText ? '#000000' : '#34d399',
                                textShadow: isDarkText ? '0 1px 3px rgba(255,255,255,0.95)' : '0 2px 6px rgba(0,0,0,0.95)'
                              }}
                            >
                              {data.exercisesCount && data.exercisesCount > 0 ? `${data.exercisesCount} Exerc.` : 'Força'}
                            </span>
                          </div>
                        </div>
                      )
                    ) : showIntervalMetrics && intervalReport ? (
                      <div className="w-full">
                        <IntervalShareMetricsBlock
                          report={intervalReport}
                          includeRecovery={intervalIncludeRecovery}
                          showHeartRate={showHeartRate}
                          isDarkText={isDarkText}
                          aspectRatio={aspectRatio}
                          hasMapInFlow={showRoute}
                        />
                      </div>
                    ) : stravaStatsAlign === 'vertical' && aspectRatio !== 'square' ? (
                      /* Coluna Centralizada Clássica Estilo Sticker Strava */
                      <div className="flex flex-col items-center justify-center space-y-1.5 sm:space-y-2">
                        {/* Distância */}
                        <div className="flex flex-col items-center leading-none">
                          <span
                            className="text-[8px] sm:text-[9px] font-bold uppercase tracking-[0.22em] opacity-90"
                            style={{
                              color: isDarkText ? '#000000' : '#e2e8f0',
                              textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 4px rgba(0,0,0,0.95)'
                            }}
                          >
                            Distância
                          </span>
                          <span
                            className="text-2xl sm:text-3xl font-black tracking-tight mt-0.5"
                            style={{
                              color: isDarkText ? '#000000' : '#ffffff',
                              textShadow: isDarkText ? '0 2px 4px rgba(255,255,255,0.95)' : '0 3px 8px rgba(0,0,0,0.95)'
                            }}
                          >
                            {data.distanceKm.toFixed(2)} <span className="text-sm sm:text-base font-bold">km</span>
                          </span>
                        </div>

                        {/* Pace / Ritmo */}
                        <div className="flex flex-col items-center leading-none">
                          <span
                            className="text-[8px] sm:text-[9px] font-bold uppercase tracking-[0.22em] opacity-90"
                            style={{
                              color: isDarkText ? '#000000' : '#e2e8f0',
                              textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 4px rgba(0,0,0,0.95)'
                            }}
                          >
                            Ritmo
                          </span>
                          <span
                            className="text-xl sm:text-2xl font-black tracking-tight mt-0.5"
                            style={{
                              color: isDarkText ? '#000000' : '#ffffff',
                              textShadow: isDarkText ? '0 2px 4px rgba(255,255,255,0.95)' : '0 3px 8px rgba(0,0,0,0.95)'
                            }}
                          >
                            {data.avgPace} <span className="text-xs sm:text-sm font-bold">/km</span>
                          </span>
                        </div>

                        {/* Tempo */}
                        <div className="flex flex-col items-center leading-none">
                          <span
                            className="text-[8px] sm:text-[9px] font-bold uppercase tracking-[0.22em] opacity-90"
                            style={{
                              color: isDarkText ? '#000000' : '#e2e8f0',
                              textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 4px rgba(0,0,0,0.95)'
                            }}
                          >
                            Tempo
                          </span>
                          <span
                            className="text-xl sm:text-2xl font-black tracking-tight mt-0.5"
                            style={{
                              color: isDarkText ? '#000000' : '#ffffff',
                              textShadow: isDarkText ? '0 2px 4px rgba(255,255,255,0.95)' : '0 3px 8px rgba(0,0,0,0.95)'
                            }}
                          >
                            {formatDuration(data.durationSeconds)}
                          </span>
                        </div>
                      </div>
                    ) : (
                      /* Linha Horizontal Minimalista Centralizada Estilo Strava */
                      <div className="w-full grid grid-cols-3 gap-2 pt-1 items-center text-center">
                        <div className="flex flex-col items-center">
                          <span
                            className="text-[7px] sm:text-[8px] font-bold uppercase tracking-widest opacity-90"
                            style={{
                              color: isDarkText ? '#000000' : '#e2e8f0',
                              textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 3px rgba(0,0,0,0.95)'
                            }}
                          >
                            Distância
                          </span>
                          <span
                            className={`${aspectRatio === 'square' ? 'text-sm sm:text-base' : 'text-lg sm:text-xl'} font-black tracking-tight`}
                            style={{
                              color: isDarkText ? '#000000' : '#ffffff',
                              textShadow: isDarkText ? '0 1px 3px rgba(255,255,255,0.95)' : '0 2px 6px rgba(0,0,0,0.95)'
                            }}
                          >
                            {data.distanceKm.toFixed(2)}<span className="text-[10px] font-bold ml-0.5">km</span>
                          </span>
                        </div>

                        <div
                          className="flex flex-col items-center border-x px-1"
                          style={{ borderColor: isDarkText ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.25)' }}
                        >
                          <span
                            className="text-[7px] sm:text-[8px] font-bold uppercase tracking-widest opacity-90"
                            style={{
                              color: isDarkText ? '#000000' : '#e2e8f0',
                              textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 3px rgba(0,0,0,0.95)'
                            }}
                          >
                            Ritmo
                          </span>
                          <span
                            className={`${aspectRatio === 'square' ? 'text-sm sm:text-base' : 'text-lg sm:text-xl'} font-black tracking-tight`}
                            style={{
                              color: isDarkText ? '#000000' : '#ffffff',
                              textShadow: isDarkText ? '0 1px 3px rgba(255,255,255,0.95)' : '0 2px 6px rgba(0,0,0,0.95)'
                            }}
                          >
                            {data.avgPace}<span className="text-[9px] font-bold">/km</span>
                          </span>
                        </div>

                        <div className="flex flex-col items-center">
                          <span
                            className="text-[7px] sm:text-[8px] font-bold uppercase tracking-widest opacity-90"
                            style={{
                              color: isDarkText ? '#000000' : '#e2e8f0',
                              textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 3px rgba(0,0,0,0.95)'
                            }}
                          >
                            Tempo
                          </span>
                          <span
                            className={`${aspectRatio === 'square' ? 'text-sm sm:text-base' : 'text-lg sm:text-xl'} font-black tracking-tight`}
                            style={{
                              color: isDarkText ? '#000000' : '#ffffff',
                              textShadow: isDarkText ? '0 1px 3px rgba(255,255,255,0.95)' : '0 2px 6px rgba(0,0,0,0.95)'
                            }}
                          >
                            {formatDuration(data.durationSeconds)}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Linha Extra Opcional Minimalista (FC, Elevação ou Clima se ativos) */}
                    {((showHeartRate && data.avgHeartRate && !showIntervalMetrics) || (showElevation && data.elevationGainMeters && !showIntervalMetrics) || (showWeather && weatherLabel)) && (
                      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 pt-0.5">
                        {!showIntervalMetrics && showHeartRate && data.avgHeartRate && (
                          <span
                            className="text-[9px] font-black uppercase tracking-wider flex items-center gap-1"
                            style={{
                              color: isDarkText ? '#e11d48' : '#fb7185',
                              textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 3px rgba(0,0,0,0.95)'
                            }}
                          >
                            ♥ {data.avgHeartRate} bpm
                          </span>
                        )}
                        {!showIntervalMetrics && showElevation && data.elevationGainMeters && (
                          <span
                            className="text-[9px] font-black uppercase tracking-wider"
                            style={{
                              color: isDarkText ? '#000000' : '#ffffff',
                              textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 3px rgba(0,0,0,0.95)'
                            }}
                          >
                            ⛰ +{data.elevationGainMeters}m
                          </span>
                        )}
                        {showWeather && weatherLabel && (
                          <span
                            className="text-[9px] font-black tracking-wide"
                            style={{
                              color: isDarkText ? '#000000' : '#fde68a',
                              textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 3px rgba(0,0,0,0.95)'
                            }}
                          >
                            {weatherLabel}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Assinatura Centralizada Minimalista */}
                    <div className="pt-1 flex items-center justify-center gap-1.5 opacity-90">
                      <span
                        className="text-[7px] sm:text-[8px] font-black uppercase tracking-[0.25em]"
                        style={{
                          color: isDarkText ? '#000000' : '#34d399',
                          textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.95)' : '0 1px 3px rgba(0,0,0,0.95)'
                        }}
                      >
                        ⚡ PRORUN LB • COACH LEANDRO BARBOSA
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <>
              {/* TOP HEADER: Logo & Athlete Info */}
              <div className="relative z-10 flex items-start justify-between shrink-0">
                <div className="space-y-0.5">
                  <span 
                    className="text-[10px] sm:text-[11px] font-black uppercase tracking-widest block italic transition-colors"
                    style={{
                      color: isDarkText ? '#000000' : '#ffffff',
                      textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.95)' : '0 1px 3px rgba(0,0,0,0.95)'
                    }}
                  >
                    {data.athleteName || 'Atleta ProRun'}
                  </span>
                  <h3 
                    className={`font-black italic tracking-wide transition-colors ${aspectRatio === 'square' ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'}`}
                    style={{
                      color: isDarkText ? '#000000' : '#ffffff',
                      textShadow: isDarkText ? '0 1px 3px rgba(255,255,255,0.95)' : '0 2px 5px rgba(0,0,0,0.95)'
                    }}
                  >
                    {customTitle}
                  </h3>
                  <p 
                    className="text-[9px] font-bold uppercase tracking-wider transition-colors"
                    style={{
                      color: isDarkText ? '#000000' : '#f1f5f9',
                      textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 2px rgba(0,0,0,0.9)'
                    }}
                  >
                    {data.date || new Date().toLocaleDateString('pt-BR')}
                  </p>
                  {showWeather && weatherLabel && (
                    <p
                      className="text-[8.5px] font-extrabold tracking-wide transition-colors"
                      style={{
                        color: isDarkText ? '#000000' : '#fde68a',
                        textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 2px rgba(0,0,0,0.95)'
                      }}
                    >
                      {weatherLabel}
                    </p>
                  )}
                </div>

                {/* Logo da Marca - Fundo Preto Original ProRun */}
                {showLogo && (
                  <div className="relative flex items-center justify-center shrink-0">
                    {logoStyle === 'original' ? (
                      <div className={`overflow-hidden rounded-xl bg-black border border-white/20 shadow-xl flex items-center justify-center transition-transform hover:scale-105 ${
                        aspectRatio === 'square' ? 'w-11 h-11 sm:w-13 sm:h-13 p-0.5' : 'w-12 h-12 sm:w-14 sm:h-14 p-0.5'
                      }`}>
                        <img 
                          src="/logo.png?v=11" 
                          alt="ProRun Logo Oficial"
                          crossOrigin="anonymous"
                          className="w-full h-full rounded-lg block"
                        />
                      </div>
                    ) : (
                      <img 
                        src={processedLogoUrl} 
                        alt="ProRun Logo"
                        crossOrigin="anonymous"
                        className={`object-contain filter drop-shadow-[0_2px_8px_rgba(0,0,0,0.4)] transition-transform hover:scale-105 ${
                          aspectRatio === 'square' ? 'w-10 h-10 sm:w-12 sm:h-12' : 'w-12 h-12 sm:w-14 sm:h-14'
                        }`}
                      />
                    )}
                  </div>
                )}
              </div>

              {/* CENTER: Vector GPS Route Track / Standard / Satellite Map (or Strength Emblem) */}
              {isStrength ? (
                showRoute ? (
                  <div className={`relative z-10 flex-1 min-h-0 flex items-center justify-center ${aspectRatio === 'square' ? 'my-1' : 'my-3'}`}>
                    <div 
                      className="px-5 py-3.5 rounded-2xl border flex flex-col items-center justify-center text-center backdrop-blur-xs"
                      style={{
                        borderColor: isDarkText ? 'rgba(0,0,0,0.35)' : 'rgba(16,185,129,0.4)',
                        backgroundColor: isDarkText ? 'rgba(255,255,255,0.35)' : 'rgba(2,6,23,0.45)',
                        color: isDarkText ? '#000000' : '#ffffff'
                      }}
                    >
                      <Shield className="w-7 h-7 mb-1 text-emerald-400" />
                      <span className="text-[10px] font-black uppercase italic tracking-[0.2em]">
                        Fortalecimento & Estabilidade
                      </span>
                    </div>
                  </div>
                ) : <div className="flex-1" />
              ) : showRoute && (svgRoute.pathData || tileLayout.pathData) ? (
                <div className={`relative z-10 flex-1 min-h-0 flex items-center justify-center overflow-hidden ${showIntervalMetrics ? 'my-1' : (aspectRatio === 'square' ? 'my-1' : 'my-3')}`}>
                  {mapDisplayMode === 'transparent' ? (
                    <svg 
                      viewBox={svgRoute.viewBox} 
                      className={`w-full h-full filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.5)] ${
                        showIntervalMetrics
                          ? (aspectRatio === 'square' ? 'max-h-[50px] sm:max-h-[60px]' : aspectRatio === 'portrait' ? 'max-h-[70px] sm:max-h-[84px]' : 'max-h-[92px] sm:max-h-[112px]')
                          : (aspectRatio === 'square' ? 'max-h-[85px] sm:max-h-[110px]' : 'max-h-[220px] sm:max-h-[260px]')
                      }`}
                    >
                      {/* Shadow / Halo Line for Maximum Contrast */}
                      <path
                        d={svgRoute.pathData}
                        fill="none"
                        stroke={isDarkText ? '#ffffff' : 'rgba(0,0,0,0.7)'}
                        strokeWidth="9"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {/* Main High-Contrast Route Line (Black or White) */}
                      <path
                        d={svgRoute.pathData}
                        fill="none"
                        stroke={isDarkText ? '#000000' : '#ffffff'}
                        strokeWidth="5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {/* Start Marker */}
                      {svgRoute.startPoint && (
                        <circle
                          cx={svgRoute.startPoint.x}
                          cy={svgRoute.startPoint.y}
                          r="6"
                          fill={isDarkText ? '#000000' : '#10b981'}
                          stroke="#ffffff"
                          strokeWidth="2.5"
                        />
                      )}
                      {/* Finish Marker */}
                      {svgRoute.finishPoint && (
                        <circle
                          cx={svgRoute.finishPoint.x}
                          cy={svgRoute.finishPoint.y}
                          r="6"
                          fill={isDarkText ? '#000000' : '#f59e0b'}
                          stroke="#ffffff"
                          strokeWidth="2.5"
                        />
                      )}
                    </svg>
                  ) : (
                    /* MODO PADRÃO (RUAS REAIS) OU MODO SATÉLITE REAL */
                    <SocialWorkoutMapRenderer
                      points={points}
                      mapMode={mapDisplayMode}
                      mapView={mapView}
                      onGesture={gestureMap} kmMetrics={kmMetrics} showKm={showKm} showKmPace={showKmPace} colorKmPace={colorKmPace}
                      aspectRatio={aspectRatio}
                      compactHeight={showIntervalMetrics}
                      routeColor={stravaRouteColor}
                      isDarkText={isDarkText}
                      strokeMainColor={strokeMainColor}
                    />
                  )}
                </div>
              ) : backgroundType === 'photo' || showIntervalMetrics ? (
                <div className="flex-1 min-h-[8px]" />
              ) : (
                <div className={`relative z-10 flex-1 min-h-0 flex items-center justify-center opacity-40 ${aspectRatio === 'square' ? 'my-1' : 'my-3'}`}>
                  <div 
                    className="p-3 rounded-2xl border border-dashed flex flex-col items-center justify-center text-center"
                    style={{
                      borderColor: isDarkText ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.4)',
                      color: isDarkText ? '#000000' : '#ffffff'
                    }}
                  >
                    <Activity className="w-6 h-6 mb-1" />
                    <span className="text-[9px] font-black uppercase tracking-wider">Atividade Registrada</span>
                  </div>
                </div>
              )}

              {/* BOTTOM: Performance Metrics (Strength vs Running) */}
              <div className={`relative z-10 shrink-0 ${aspectRatio === 'square' ? 'space-y-1.5 pt-1' : 'space-y-3 pt-2'}`}>
                {isStrength ? (
                  <>
                    {/* Hero Duration for Strength */}
                    <div 
                      className={`border-b ${aspectRatio === 'square' ? 'pb-1' : 'pb-2.5'}`} 
                      style={{ borderColor: isDarkText ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.25)' }}
                    >
                      <span 
                        className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest block italic transition-colors"
                        style={{
                          color: isDarkText ? '#000000' : '#ffffff',
                          textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 3px rgba(0,0,0,0.95)'
                        }}
                      >
                        Tempo de Sessão
                      </span>
                      <div className="flex items-baseline gap-2">
                        <span 
                          className={`font-black italic tracking-tight transition-colors ${aspectRatio === 'square' ? 'text-3xl sm:text-4xl' : 'text-4xl sm:text-5xl'}`}
                          style={{
                            color: isDarkText ? '#000000' : '#ffffff',
                            textShadow: isDarkText ? '0 2px 4px rgba(255,255,255,0.95)' : '0 3px 8px rgba(0,0,0,0.95)'
                          }}
                        >
                          {formatDuration(strengthDurationSec)}
                        </span>
                        <span 
                          className={`font-black italic uppercase transition-colors ${aspectRatio === 'square' ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'}`}
                          style={{
                            color: isDarkText ? '#000000' : '#10b981',
                            textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 3px rgba(0,0,0,0.95)'
                          }}
                        >
                          FORÇA
                        </span>
                      </div>
                    </div>

                    {/* Sub-metrics 3-Column Grid for Strength */}
                    <div className={`grid grid-cols-3 ${aspectRatio === 'square' ? 'gap-1.5 sm:gap-2' : 'gap-2 sm:gap-4'}`}>
                      <div>
                        <span 
                          className="text-[8px] sm:text-[9px] font-black uppercase tracking-wider block transition-colors"
                          style={{
                            color: isDarkText ? '#000000' : '#ffffff',
                            textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 3px rgba(0,0,0,0.95)'
                          }}
                        >
                          Intensidade
                        </span>
                        <p 
                          className={`font-black italic transition-colors ${aspectRatio === 'square' ? 'text-sm sm:text-base' : 'text-base sm:text-xl'}`}
                          style={{
                            color: isDarkText ? '#000000' : '#ffffff',
                            textShadow: isDarkText ? '0 1px 3px rgba(255,255,255,0.95)' : '0 2px 4px rgba(0,0,0,0.95)'
                          }}
                        >
                          PSE {strengthRpe}<span className="text-[10px] font-bold">/10</span>
                        </p>
                      </div>

                      <div>
                        <span 
                          className="text-[8px] sm:text-[9px] font-black uppercase tracking-wider block transition-colors"
                          style={{
                            color: isDarkText ? '#000000' : '#ffffff',
                            textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 3px rgba(0,0,0,0.95)'
                          }}
                        >
                          {data.exercisesCount && data.exercisesCount > 0 ? 'Prescrição' : 'Modalidade'}
                        </span>
                        <p 
                          className={`font-black italic uppercase transition-colors ${aspectRatio === 'square' ? 'text-xs sm:text-sm' : 'text-sm sm:text-lg'}`}
                          style={{
                            color: isDarkText ? '#000000' : '#34d399',
                            textShadow: isDarkText ? '0 1px 3px rgba(255,255,255,0.95)' : '0 2px 4px rgba(0,0,0,0.95)'
                          }}
                        >
                          {data.exercisesCount && data.exercisesCount > 0 ? `${data.exercisesCount} Exerc.` : 'Core & Força'}
                        </p>
                      </div>

                      <div>
                        <span 
                          className="text-[8px] sm:text-[9px] font-black uppercase tracking-wider block transition-colors"
                          style={{
                            color: isDarkText ? '#000000' : '#ffffff',
                            textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 3px rgba(0,0,0,0.95)'
                          }}
                        >
                          Status
                        </span>
                        <p 
                          className={`font-black italic uppercase transition-colors ${aspectRatio === 'square' ? 'text-xs sm:text-sm' : 'text-sm sm:text-lg'}`}
                          style={{
                            color: isDarkText ? '#000000' : '#ffffff',
                            textShadow: isDarkText ? '0 1px 3px rgba(255,255,255,0.95)' : '0 2px 4px rgba(0,0,0,0.95)'
                          }}
                        >
                          Concluído ✓
                        </p>
                      </div>
                    </div>
                  </>
                ) : showIntervalMetrics && intervalReport ? (
                  <IntervalShareMetricsBlock
                    report={intervalReport}
                    includeRecovery={intervalIncludeRecovery}
                    showHeartRate={showHeartRate}
                    isDarkText={isDarkText}
                    aspectRatio={aspectRatio}
                    hasMapInFlow={showRoute}
                  />
                ) : (
                  <>
                {/* Hero Distance */}
                <div 
                  className={`border-b ${aspectRatio === 'square' ? 'pb-1' : 'pb-2.5'}`} 
                  style={{ borderColor: isDarkText ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.25)' }}
                >
                  <span 
                    className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest block italic transition-colors"
                    style={{
                      color: isDarkText ? '#000000' : '#ffffff',
                      textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 3px rgba(0,0,0,0.95)'
                    }}
                  >
                    Distância Total
                  </span>
                  <div className="flex items-baseline gap-1.5">
                    <span 
                      className={`font-black italic tracking-tight transition-colors ${aspectRatio === 'square' ? 'text-3xl sm:text-4xl' : 'text-4xl sm:text-5xl'}`}
                      style={{
                        color: isDarkText ? '#000000' : '#ffffff',
                        textShadow: isDarkText ? '0 2px 4px rgba(255,255,255,0.95)' : '0 3px 8px rgba(0,0,0,0.95)'
                      }}
                    >
                      {data.distanceKm.toFixed(2)}
                    </span>
                    <span 
                      className={`font-black italic uppercase transition-colors ${aspectRatio === 'square' ? 'text-base sm:text-lg' : 'text-lg sm:text-xl'}`}
                      style={{
                        color: isDarkText ? '#000000' : '#10b981',
                        textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 3px rgba(0,0,0,0.95)'
                      }}
                    >
                      KM
                    </span>
                  </div>
                </div>

                {/* Sub-metrics 3-Column Grid */}
                <div className={`grid grid-cols-3 ${aspectRatio === 'square' ? 'gap-1.5 sm:gap-2' : 'gap-2 sm:gap-4'}`}>
                  {/* Pace */}
                  <div>
                    <span 
                      className="text-[8px] sm:text-[9px] font-black uppercase tracking-wider block transition-colors"
                      style={{
                        color: isDarkText ? '#000000' : '#ffffff',
                        textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 3px rgba(0,0,0,0.95)'
                      }}
                    >
                      Ritmo Médio
                    </span>
                    <p 
                      className={`font-black italic transition-colors ${aspectRatio === 'square' ? 'text-sm sm:text-base' : 'text-base sm:text-xl'}`}
                      style={{
                        color: isDarkText ? '#000000' : '#ffffff',
                        textShadow: isDarkText ? '0 1px 3px rgba(255,255,255,0.95)' : '0 2px 4px rgba(0,0,0,0.95)'
                      }}
                    >
                      {data.avgPace}<span className="text-[10px] font-bold">/km</span>
                    </p>
                  </div>

                  {/* Tempo */}
                  <div>
                    <span 
                      className="text-[8px] sm:text-[9px] font-black uppercase tracking-wider block transition-colors"
                      style={{
                        color: isDarkText ? '#000000' : '#ffffff',
                        textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 3px rgba(0,0,0,0.95)'
                      }}
                    >
                      Tempo
                    </span>
                    <p 
                      className={`font-black italic transition-colors ${aspectRatio === 'square' ? 'text-sm sm:text-base' : 'text-base sm:text-xl'}`}
                      style={{
                        color: isDarkText ? '#000000' : '#ffffff',
                        textShadow: isDarkText ? '0 1px 3px rgba(255,255,255,0.95)' : '0 2px 4px rgba(0,0,0,0.95)'
                      }}
                    >
                      {formatDuration(data.durationSeconds)}
                    </p>
                  </div>

                  {/* Altimetria / BPM */}
                  <div>
                    <span 
                      className="text-[8px] sm:text-[9px] font-black uppercase tracking-wider block transition-colors"
                      style={{
                        color: isDarkText ? '#000000' : '#ffffff',
                        textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 3px rgba(0,0,0,0.95)'
                      }}
                    >
                      {showElevation && data.elevationGainMeters ? 'Elevação' : 'Esforço'}
                    </span>
                    <p 
                      className={`font-black italic transition-colors ${aspectRatio === 'square' ? 'text-sm sm:text-base' : 'text-base sm:text-xl'}`}
                      style={{
                        color: isDarkText ? '#000000' : '#ffffff',
                        textShadow: isDarkText ? '0 1px 3px rgba(255,255,255,0.95)' : '0 2px 4px rgba(0,0,0,0.95)'
                      }}
                    >
                      {showElevation && data.elevationGainMeters 
                        ? `+${data.elevationGainMeters}m`
                        : data.rpe !== undefined
                        ? `PSE ${data.rpe}/10`
                        : data.avgHeartRate 
                        ? `${data.avgHeartRate} bpm`
                        : 'PSE 10/10'}
                    </p>
                  </div>
                </div>
                  </>
                )}

                {!showIntervalMetrics && showHeartRate && data.avgHeartRate && (
                  <div
                    className="mt-2 flex items-center justify-center gap-1.5 border-t pt-1.5"
                    style={{ borderColor: isDarkText ? 'rgba(0,0,0,0.3)' : 'rgba(255,255,255,0.2)' }}
                  >
                    <Heart
                      className={aspectRatio === 'square' ? 'w-3 h-3' : 'w-3.5 h-3.5'}
                      style={{ color: isDarkText ? '#e11d48' : '#fb7185' }}
                    />
                    <span
                      className="text-[8px] sm:text-[9px] font-black uppercase tracking-wider"
                      style={{
                        color: isDarkText ? '#000000' : '#ffffff',
                        textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 3px rgba(0,0,0,0.95)'
                      }}
                    >
                      Frequência cardíaca média
                    </span>
                    <strong
                      className={aspectRatio === 'square' ? 'text-xs' : 'text-sm'}
                      style={{
                        color: isDarkText ? '#e11d48' : '#fb7185',
                        textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.9)' : '0 1px 3px rgba(0,0,0,0.95)'
                      }}
                    >
                      {data.avgHeartRate} bpm
                    </strong>
                  </div>
                )}

                {/* Footer Brand Watermark */}
                <div className="pt-1 sm:pt-1.5 pb-0.5 flex items-center justify-between shrink-0 leading-tight">
                  <span 
                    className="text-[8px] sm:text-[9px] font-black uppercase tracking-widest whitespace-nowrap transition-colors"
                    style={{
                      color: isDarkText ? '#000000' : '#ffffff',
                      textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.95)' : '0 1px 3px rgba(0,0,0,0.95)'
                    }}
                  >
                    ProRun LB
                  </span>
                  <span 
                    className="text-[8px] sm:text-[9px] font-black uppercase tracking-widest whitespace-nowrap transition-colors"
                    style={{
                      color: isDarkText ? '#000000' : '#34d399',
                      textShadow: isDarkText ? '0 1px 2px rgba(255,255,255,0.95)' : '0 1px 3px rgba(0,0,0,0.95)'
                    }}
                  >
                    ⚡ COACH LEANDRO BARBOSA
                  </span>
                </div>
              </div>
                </>
              )}

            </div>
          </div>

            {!isStrength && <section aria-label="Estilo e zoom do mapa" className="w-full mt-3 space-y-3 bg-slate-950/60 p-3 rounded-2xl border border-white/10">
              <button type="button" onClick={() => {setCardLayout('map'); if (mapDisplayMode === 'transparent') setMapDisplayMode('standard'); setIsMapFullscreen(!isMapFullscreen);}} className="w-full py-2 rounded-xl bg-emerald-600 text-white text-xs font-black uppercase italic">{isMapFullscreen ? 'Concluir edição do mapa' : 'Editar mapa em tela cheia'}</button>
              {points.length>1 && <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 space-y-3">
                <p className="text-xs font-black uppercase italic text-emerald-300">Quilômetros e parciais</p>
                <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={showKm} onChange={e=>setShowKm(e.target.checked)} className="accent-emerald-500"/>Marcar cada quilômetro</label>
                <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={showKmPace} disabled={!hasKmPaces||!showKm} onChange={e=>setShowKmPace(e.target.checked)} className="accent-emerald-500"/>Mostrar pace de cada km</label>
                <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={colorKmPace} disabled={!hasKmPaces} onChange={e=>setColorKmPace(e.target.checked)} className="accent-emerald-500"/>Colorir trechos pelo pace</label>
                {colorKmPace&&hasKmPaces&&<p className="text-xs text-emerald-100">Verde escuro: mais rápido · Verde claro: mais lento</p>}
                <p className="text-[10px] text-slate-300">{hasKmPaces?'Parciais dos quilômetros completos registrados.':'Este treino não possui parciais por km registradas.'} As posições dos quilômetros são aproximadas no traçado salvo. Amplie o mapa para separar marcações próximas.</p>
                {mapDisplayMode==='transparent'&&<p className="text-xs text-emerald-200">Escolha Ruas ou Satélite para exibir as marcações.</p>}
              </div>}
              {/* Seletor de Modo do Mapa (Padrão / Satélite / Transparente) */}
              <div className="space-y-1.5 pt-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-300 block">
                  Estilo do Mapa (Escolha o Fundo do Traçado):
                </span>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMapDisplayMode('standard');
                      setShowRoute(true);
                    }}
                    className={`p-2.5 rounded-xl border flex flex-col items-center justify-center text-center gap-1 transition-all cursor-pointer ${
                      mapDisplayMode === 'standard'
                        ? 'bg-emerald-500/25 border-emerald-500 text-emerald-300 shadow-md ring-2 ring-emerald-500/40 font-bold'
                        : 'bg-slate-900/80 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    <MapIcon className="w-4 h-4 text-emerald-400" />
                    <span className="text-[11px] font-black uppercase block">Modo Padrão</span>
                    <span className="text-[7.5px] text-slate-400">Ruas & Terreno</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMapDisplayMode('satellite');
                      setShowRoute(true);
                    }}
                    className={`p-2.5 rounded-xl border flex flex-col items-center justify-center text-center gap-1 transition-all cursor-pointer ${
                      mapDisplayMode === 'satellite'
                        ? 'bg-blue-600/25 border-blue-500 text-cyan-300 shadow-md ring-2 ring-blue-500/40 font-bold'
                        : 'bg-slate-900/80 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Globe className="w-4 h-4 text-cyan-400" />
                    <span className="text-[11px] font-black uppercase block">Modo Satélite</span>
                    <span className="text-[7.5px] text-slate-400">Foto Aérea Real</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMapDisplayMode('transparent');
                      if (cardLayout === 'map') setCardLayout('strava');
                      setShowRoute(true);
                    }}
                    className={`p-2.5 rounded-xl border flex flex-col items-center justify-center text-center gap-1 transition-all cursor-pointer ${
                      mapDisplayMode === 'transparent'
                        ? 'bg-emerald-500/25 border-emerald-500 text-emerald-300 shadow-md ring-2 ring-emerald-500/40 font-bold'
                        : 'bg-slate-900/80 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Layers className="w-4 h-4 text-slate-300" />
                    <span className="text-[11px] font-black uppercase block">Transparente</span>
                    <span className="text-[7.5px] text-slate-400">Apenas Traçado</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2 border-t border-white/10 pt-3">
                {mapDisplayMode !== 'transparent' && (
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    <span className="text-[9.5px] font-black uppercase tracking-wider text-slate-300 mr-1">
                      Inclinação 3D:
                    </span>
                    {[
                      { label: '2D Plano', value: 0 },
                      { label: '3D Strava (45°)', value: 45 },
                      { label: '3D Alto (60°)', value: 60 },
                    ].map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setMapPitch(opt.value)}
                        className={`px-2.5 py-1.5 rounded-lg text-[9.5px] font-black uppercase transition-all cursor-pointer ${
                          Math.abs(mapPitch - opt.value) <= 6
                            ? 'bg-emerald-500 text-slate-950 shadow-sm'
                            : 'bg-white/5 text-slate-300 hover:text-white border border-white/10'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMapView({ zoomOffset: 0, panX: 0, panY: 0, bearing: 0 });
                      setMapResetSignal((n) => n + 1);
                    }}
                    className="px-3 py-2.5 rounded-xl bg-white/10 text-white text-[9px] font-black uppercase italic tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <LocateFixed className="w-3.5 h-3.5" /> Enquadrar percurso
                  </button>
                </div>
              </div>
              <p className="text-[10px] text-slate-400 text-center">{mapDisplayMode === 'transparent' ? 'Escolha Ruas ou Satélite para aproximar os detalhes do local em 3D.' : 'Arraste para mover, pince para ampliar e use dois dedos para girar ou inclinar em 3D. O enquadramento será usado na imagem.'}</p>
            </section>}

            {/* Preview Status Pill & Quick Action Bar (Logo abaixo da Foto em Primeiro Plano) */}
            <div className="mt-3 flex flex-col items-center gap-2.5 w-full">
              {/* ESCOLHA DE MÉTRICAS NO CARD: CORRIDA GERAL vs TIROS */}
              {!isStrength && hasIntervals && intervalReport && (
                <div className="w-full max-w-md bg-slate-950 p-2 rounded-2xl border border-emerald-500/30 shadow-lg space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5" /> Métricas exibidas no Card
                    </span>
                    <span className="text-[9px] font-bold text-slate-400">
                      {intervalReport.intervals.length} tiros detectados
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setMetricsMode('run')}
                      className={`py-2 px-2.5 rounded-xl text-[11px] font-black uppercase italic tracking-wide flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        !showIntervalMetrics
                          ? 'bg-emerald-600 text-white shadow-md'
                          : 'bg-slate-900 text-slate-400 hover:text-white border border-white/10'
                      }`}
                    >
                      <Activity className="w-3.5 h-3.5" />
                      <span>Métricas da Corrida</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMetricsMode('intervals')}
                      className={`py-2 px-2.5 rounded-xl text-[11px] font-black uppercase italic tracking-wide flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        showIntervalMetrics
                          ? 'bg-amber-500 text-slate-950 shadow-md'
                          : 'bg-slate-900 text-slate-400 hover:text-white border border-white/10'
                      }`}
                    >
                      <Timer className="w-3.5 h-3.5" />
                      <span>Métricas dos Tiros ({intervalReport.intervals.length}x)</span>
                    </button>
                  </div>
                  {showIntervalMetrics && intervalReport.hasRecoveries && (
                    <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => setIntervalIncludeRecovery(false)}
                        className={`py-1.5 px-2 rounded-lg text-[10px] font-black uppercase transition-all cursor-pointer ${
                          !intervalIncludeRecovery
                            ? 'bg-emerald-500/25 border border-emerald-400 text-emerald-300'
                            : 'bg-slate-900/70 text-slate-400 hover:text-white border border-white/5'
                        }`}
                      >
                        Só Tiros (Sem Rec.)
                      </button>
                      <button
                        type="button"
                        onClick={() => setIntervalIncludeRecovery(true)}
                        className={`py-1.5 px-2 rounded-lg text-[10px] font-black uppercase transition-all cursor-pointer ${
                          intervalIncludeRecovery
                            ? 'bg-emerald-500/25 border border-emerald-400 text-emerald-300'
                            : 'bg-slate-900/70 text-slate-400 hover:text-white border border-white/5'
                        }`}
                      >
                        Tiros + Recuperação
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* SELETOR RÁPIDO DE MÍDIA: MAPA, FOTO + MAPA, SÓ FOTO, STICKER PNG */}
              {!isStrength && (
                <div className="w-full max-w-md bg-slate-950 p-1.5 rounded-2xl border border-white/10 shadow-lg space-y-1.5">
                  <div className="grid grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCardLayout('map');
                        setShowRoute(true);
                        if (mapDisplayMode === 'transparent') setMapDisplayMode('standard');
                      }}
                      className={`py-2 px-1.5 rounded-xl text-[10px] font-black uppercase italic flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                        cardLayout === 'map'
                          ? 'bg-emerald-600 text-white shadow-md'
                          : 'text-slate-400 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <MapIcon className="w-3.5 h-3.5" />
                      <span>Mapa</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setBackgroundType('photo');
                        setShowRoute(true);
                        if (cardLayout === 'map') setCardLayout('strava');
                        if (!customPhotoUrl && !photoSrc) {
                          fileInputRef.current?.click();
                        }
                      }}
                      className={`py-2 px-1.5 rounded-xl text-[10px] font-black uppercase italic flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                        cardLayout !== 'map' && backgroundType === 'photo' && showRoute
                          ? 'bg-emerald-600 text-white shadow-md'
                          : 'text-slate-400 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>Foto + Mapa</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setBackgroundType('photo');
                        setShowRoute(false);
                        if (cardLayout === 'map') setCardLayout('classic');
                        if (!customPhotoUrl && !photoSrc) {
                          fileInputRef.current?.click();
                        }
                      }}
                      className={`py-2 px-1.5 rounded-xl text-[10px] font-black uppercase italic flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                        cardLayout !== 'map' && backgroundType === 'photo' && !showRoute
                          ? 'bg-emerald-600 text-white shadow-md'
                          : 'text-slate-400 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Só Foto</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setBackgroundType('transparent');
                        if (cardLayout === 'map') setCardLayout('strava');
                      }}
                      className={`py-2 px-1.5 rounded-xl text-[10px] font-black uppercase italic flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                        cardLayout !== 'map' && backgroundType === 'transparent'
                          ? 'bg-emerald-600 text-white shadow-md'
                          : 'text-slate-400 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Sticker</span>
                    </button>
                  </div>
                </div>
              )}

              {/* SELETOR RÁPIDO DE LAYOUT DO CARD: LOGO CENTRAL vs CLÁSSICO PRORUN */}
              <div className="grid grid-cols-2 gap-2 w-full max-w-md bg-slate-950 p-1.5 rounded-2xl border border-white/10 shadow-lg">
                <button
                  type="button"
                  onClick={() => setCardLayout('strava')}
                  className={`py-2.5 px-3 rounded-xl text-xs font-black uppercase italic tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    cardLayout === 'strava'
                      ? 'bg-gradient-to-r from-[#fc4c02] to-orange-500 text-white shadow-lg shadow-orange-500/30'
                      : 'text-slate-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{isStrength ? 'Logo Central + Ícone' : 'Logo Central + Mapa'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCardLayout('classic')}
                  className={`py-2.5 px-3 rounded-xl text-xs font-black uppercase italic tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    cardLayout === 'classic'
                      ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-500/30'
                      : 'text-slate-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Clássico ProRun</span>
                </button>
              </div>

              {/* Opções Rápidas Exclusivas quando o formato Logo Central está ativo */}
              {cardLayout === 'strava' && (
                <div className="flex flex-wrap items-center justify-center gap-2 w-full max-w-md bg-slate-950/80 px-3 py-2 rounded-2xl border border-orange-500/20">
                  <span className="text-[10px] font-black uppercase tracking-wider text-orange-400">
                    {isStrength ? 'Cor do Ícone:' : 'Cor do Mapa:'}
                  </span>
                  {[
                    { id: 'orange', label: 'Laranja', color: 'bg-[#fc4c02]' },
                    { id: 'emerald', label: 'Verde ProRun', color: 'bg-emerald-500' },
                    { id: 'white', label: 'Branco', color: 'bg-white' },
                    { id: 'black', label: 'Preto', color: 'bg-black border border-white/40' }
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setStravaRouteColor(item.id as StravaRouteColor)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-black uppercase flex items-center gap-1.5 cursor-pointer transition-all ${
                        stravaRouteColor === item.id
                          ? 'bg-white/15 text-white border border-orange-400/50 shadow-sm'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <span className={`w-2.5 h-2.5 rounded-full ${item.color}`} />
                      <span>{item.label}</span>
                    </button>
                  ))}

                  <div className="w-full flex items-center justify-center gap-2 pt-1 border-t border-white/5">
                    <span className="text-[10px] font-bold text-slate-400">Disposição dos Dados:</span>
                    <button
                      type="button"
                      onClick={() => setStravaStatsAlign('vertical')}
                      className={`px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase cursor-pointer ${
                        stravaStatsAlign === 'vertical'
                          ? 'bg-orange-500 text-white'
                          : 'bg-white/5 text-slate-400 hover:text-white'
                      }`}
                    >
                      Vertical (Coluna)
                    </button>
                    <button
                      type="button"
                      onClick={() => setStravaStatsAlign('horizontal')}
                      className={`px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase cursor-pointer ${
                        stravaStatsAlign === 'horizontal'
                          ? 'bg-orange-500 text-white'
                          : 'bg-white/5 text-slate-400 hover:text-white'
                      }`}
                    >
                      Horizontal (Lado a Lado)
                    </button>
                  </div>
                </div>
              )}
              <div className="flex items-center gap-2 text-xs font-medium text-slate-300 bg-slate-900/80 px-3.5 py-1.5 rounded-full border border-white/10 shadow-sm">
                <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>
                  {backgroundType === 'transparent' 
                    ? 'Fundo Transparente Padrão (exporta sticker PNG sem fundo)' 
                    : backgroundType === 'photo' 
                    ? customPhotoUrl ? 'Sua Foto Personalizada ativa' : 'Toque em Tirar Foto ou Galeria para adicionar sua imagem' 
                    : 'Fundo Gradiente Estilizado'}
                </span>
              </div>

              {/* Botões Rápidos de Ação da Foto e Cor dos Dados */}
              <div className="flex flex-wrap items-center justify-center gap-2 w-full max-w-md">
                <button
                  type="button"
                  onClick={() => {
                    setBackgroundType('photo');
                    setCardLayout(prev => (prev === 'map' ? 'strava' : prev));
                    cameraInputRef.current?.click();
                  }}
                  className="py-2 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-black uppercase italic flex items-center gap-1.5 cursor-pointer shadow-sm transition-all active:scale-95"
                  title="Tirar nova foto com a câmera"
                >
                  <Camera className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Tirar Foto</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setBackgroundType('photo');
                    setCardLayout(prev => (prev === 'map' ? 'strava' : prev));
                    fileInputRef.current?.click();
                  }}
                  className="py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white text-xs font-black uppercase italic flex items-center gap-1.5 cursor-pointer shadow-sm transition-all active:scale-95"
                  title="Escolher foto da galeria"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-teal-400" />
                  <span>Galeria</span>
                </button>

                {/* Seletor Rápido de Cor dos Dados (Branco / Preto) */}
                <div className="flex items-center gap-1 bg-slate-950 px-2 py-1 rounded-xl border border-white/10 shadow-inner">
                  <span className="text-[10px] font-bold text-slate-400 pr-1 hidden sm:inline">Cor:</span>
                  <button
                    type="button"
                    onClick={() => setTextTheme('white')}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase italic flex items-center gap-1 cursor-pointer select-none transition-all ${
                      textTheme === 'white' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-400 hover:text-white'
                    }`}
                    title="Dados em Branco"
                  >
                    <span className="w-2 h-2 rounded-full bg-white border border-slate-900 inline-block" />
                    <span>Branco</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTextTheme('black')}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase italic flex items-center gap-1 cursor-pointer select-none transition-all ${
                      textTheme === 'black' ? 'bg-black text-white border border-white/30 shadow-sm' : 'text-slate-400 hover:text-white'
                    }`}
                    title="Dados em Preto"
                  >
                    <span className="w-2 h-2 rounded-full bg-black border border-white inline-block" />
                    <span>Preto</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* BOTÕES DE EDIÇÃO NA PARTE DE BAIXO */}
          <div className="w-full max-w-xl space-y-4 pb-8">
            
            {/* 1. BACKGROUND & PHOTO STYLE SELECTOR */}
            <div className="space-y-3 bg-slate-950/60 p-4 rounded-2xl border border-white/10">
              <div className="flex items-center justify-between">
                <label className="text-xs font-black text-white uppercase italic tracking-wider flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-emerald-400" /> 1. Estilo do Fundo & Foto
                </label>
                <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20">
                  {backgroundType === 'transparent' ? 'Sticker PNG' : backgroundType === 'photo' ? 'Sua Foto' : backgroundType === 'dark' ? 'Carbon Dark' : backgroundType === 'light' ? 'Modo Claro' : 'Modo Esmeralda'}
                </span>
              </div>
              
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBackgroundType('transparent');
                    setTextTheme('white');
                    setCardLayout(prev => (prev === 'map' ? 'strava' : prev));
                  }}
                  className={`p-3 rounded-xl border flex flex-col items-center justify-center text-center gap-1 transition-all cursor-pointer ${
                    cardLayout !== 'map' && backgroundType === 'transparent'
                      ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 shadow-md ring-2 ring-emerald-500/30 font-bold'
                      : 'bg-slate-900/70 border-white/10 text-slate-400 hover:text-white hover:bg-slate-900'
                  }`}
                >
                  <Layers className="w-4 h-4 text-emerald-400" />
                  <span className="text-[11px] font-black uppercase tracking-wider">Transparente</span>
                  <span className="text-[8px] text-slate-400">Sticker PNG</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setBackgroundType('photo');
                    setTextTheme('white');
                    setCardLayout(prev => (prev === 'map' ? 'strava' : prev));
                    if (!customPhotoUrl) {
                      fileInputRef.current?.click();
                    }
                  }}
                  className={`p-3 rounded-xl border flex flex-col items-center justify-center text-center gap-1 transition-all cursor-pointer ${
                    cardLayout !== 'map' && backgroundType === 'photo'
                      ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 shadow-md ring-2 ring-emerald-500/30 font-bold'
                      : 'bg-slate-900/70 border-white/10 text-slate-400 hover:text-white hover:bg-slate-900'
                  }`}
                >
                  <ImageIcon className="w-4 h-4 text-emerald-400" />
                  <span className="text-[11px] font-black uppercase tracking-wider">Sua Foto</span>
                  <span className="text-[8px] text-slate-400">{customPhotoUrl ? 'Foto Carregada' : 'Inserir Foto'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setBackgroundType('dark');
                    setTextTheme('white');
                    setCardLayout(prev => (prev === 'map' ? 'strava' : prev));
                  }}
                  className={`p-3 rounded-xl border flex flex-col items-center justify-center text-center gap-1 transition-all cursor-pointer ${
                    cardLayout !== 'map' && backgroundType === 'dark'
                      ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 shadow-md ring-2 ring-emerald-500/30 font-bold'
                      : 'bg-slate-900/70 border-white/10 text-slate-400 hover:text-white hover:bg-slate-900'
                  }`}
                >
                  <Moon className="w-4 h-4 text-slate-300" />
                  <span className="text-[11px] font-black uppercase tracking-wider">Carbon Dark</span>
                  <span className="text-[8px] text-slate-400">Preto Fosco</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setBackgroundType('light');
                    setTextTheme('black');
                    setCardLayout(prev => (prev === 'map' ? 'strava' : prev));
                  }}
                  className={`p-3 rounded-xl border flex flex-col items-center justify-center text-center gap-1 transition-all cursor-pointer ${
                    cardLayout !== 'map' && backgroundType === 'light'
                      ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 shadow-md ring-2 ring-emerald-500/30 font-bold'
                      : 'bg-slate-900/70 border-white/10 text-slate-400 hover:text-white hover:bg-slate-900'
                  }`}
                >
                  <Sun className="w-4 h-4 text-amber-400" />
                  <span className="text-[11px] font-black uppercase tracking-wider">Modo Claro</span>
                  <span className="text-[8px] text-slate-400">Branco & Prata</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setBackgroundType('emerald');
                    setTextTheme('white');
                    setCardLayout(prev => (prev === 'map' ? 'strava' : prev));
                  }}
                  className={`p-3 rounded-xl border flex flex-col items-center justify-center text-center gap-1 transition-all cursor-pointer ${
                    cardLayout !== 'map' && backgroundType === 'emerald'
                      ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 shadow-md ring-2 ring-emerald-500/30 font-bold'
                      : 'bg-slate-900/70 border-white/10 text-slate-400 hover:text-white hover:bg-slate-900'
                  }`}
                >
                  <Sparkles className="w-4 h-4 text-emerald-400" />
                  <span className="text-[11px] font-black uppercase tracking-wider">Esmeralda</span>
                  <span className="text-[8px] text-slate-400">Verde ProRun</span>
                </button>
              </div>

              {/* Hidden File & Camera Inputs */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                className="hidden"
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoUpload}
                className="hidden"
              />

              {/* Controls for Photo Background */}
              {backgroundType === 'photo' && (
                <div className="pt-3 border-t border-white/10 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                      <Sliders className="w-3.5 h-3.5 text-emerald-400" /> Ajustes da Foto
                    </span>
                    {customPhotoUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomPhotoUrl(null);
                          setPhotoSrc(null);
                        }}
                        className="text-[10px] font-black text-rose-400 hover:text-rose-300 uppercase underline cursor-pointer"
                        title="Remover foto atual"
                      >
                        Remover Foto
                      </button>
                    )}
                  </div>

                  {/* Active Photo Status */}
                  <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-slate-900/90 border border-white/5 text-[10px]">
                    <span className="text-slate-400">
                      Foto em uso: <strong className={customPhotoUrl ? "text-emerald-400" : "text-amber-400"}>
                        {customPhotoUrl ? "Sua Foto Pessoal" : "Nenhuma foto selecionada"}
                      </strong>
                    </span>
                    {!customPhotoUrl ? (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="text-emerald-400 font-black uppercase text-[9px] hover:underline cursor-pointer"
                      >
                        + Colocar Minha Foto
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomPhotoUrl(null);
                          setPhotoSrc(null);
                        }}
                        className="text-rose-400 font-black uppercase text-[9px] hover:underline cursor-pointer"
                      >
                        Remover
                      </button>
                    )}
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <span>Escurecer Fundo (Contraste do Texto)</span>
                      <span className="font-mono text-emerald-400">{photoDimOverlay}%</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="85"
                      value={photoDimOverlay}
                      onChange={(e) => setPhotoDimOverlay(Number(e.target.value))}
                      className="w-full accent-emerald-500 h-1.5 bg-slate-800 rounded-lg cursor-pointer"
                    />
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <span>Brilho da Imagem</span>
                      <span className="font-mono text-emerald-400">{photoBrightness}%</span>
                    </div>
                    <input
                      type="range"
                      min="40"
                      max="140"
                      value={photoBrightness}
                      onChange={(e) => setPhotoBrightness(Number(e.target.value))}
                      className="w-full accent-emerald-500 h-1.5 bg-slate-800 rounded-lg cursor-pointer"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 2. LOGO & MARCA DA ASSESSORIA */}
            <div className="space-y-3 bg-slate-950/60 p-4 rounded-2xl border border-white/10">
              <div className="flex items-center justify-between">
                <label className="text-xs font-black text-white uppercase italic tracking-wider flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-emerald-400" /> 2. Marca & Logo da Assessoria
                </label>
                <button
                  type="button"
                  onClick={() => setShowLogo(!showLogo)}
                  className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-lg border transition-all cursor-pointer ${
                    showLogo 
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' 
                      : 'bg-slate-900 text-slate-400 border-white/10'
                  }`}
                >
                  {showLogo ? '✓ Logo Visível' : 'Ocultar Logo'}
                </button>
              </div>

              {showLogo && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setLogoStyle('original')}
                      className={`p-2.5 rounded-xl border flex flex-col items-center justify-center text-center gap-1 transition-all cursor-pointer ${
                        logoStyle === 'original'
                          ? 'bg-emerald-500/25 border-emerald-500 text-emerald-300 shadow-md ring-2 ring-emerald-500/40 font-bold'
                          : 'bg-slate-900/80 border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      <div className="w-5 h-5 rounded-md bg-black border border-white/30 flex items-center justify-center overflow-hidden">
                        <img src="/logo.png?v=11" alt="Logo" className="w-full h-full object-cover" />
                      </div>
                      <span className="text-[10px] font-black uppercase block">Fundo Preto</span>
                      <span className="text-[7.5px] text-emerald-400 font-bold">Oficial Marca</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setLogoStyle('transparent')}
                      className={`p-2.5 rounded-xl border flex flex-col items-center justify-center text-center gap-1 transition-all cursor-pointer ${
                        logoStyle === 'transparent'
                          ? 'bg-emerald-500/25 border-emerald-500 text-emerald-300 shadow-md ring-2 ring-emerald-500/40 font-bold'
                          : 'bg-slate-900/80 border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      <div className="w-5 h-5 rounded-md bg-transparent border border-dashed border-white/30 flex items-center justify-center">
                        <Layers className="w-3.5 h-3.5 text-slate-300" />
                      </div>
                      <span className="text-[10px] font-black uppercase block">Transparente</span>
                      <span className="text-[7.5px] text-slate-400">Sem Fundo</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setLogoStyle('white')}
                      className={`p-2.5 rounded-xl border flex flex-col items-center justify-center text-center gap-1 transition-all cursor-pointer ${
                        logoStyle === 'white'
                          ? 'bg-emerald-500/25 border-emerald-500 text-emerald-300 shadow-md ring-2 ring-emerald-500/40 font-bold'
                          : 'bg-slate-900/80 border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      <div className="w-5 h-5 rounded-md bg-slate-800 border border-white/40 flex items-center justify-center">
                        <span className="text-[9px] font-black text-white">W</span>
                      </div>
                      <span className="text-[10px] font-black uppercase block">Branca</span>
                      <span className="text-[7.5px] text-slate-400">Monocromática</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setLogoStyle('emerald')}
                      className={`p-2.5 rounded-xl border flex flex-col items-center justify-center text-center gap-1 transition-all cursor-pointer ${
                        logoStyle === 'emerald'
                          ? 'bg-emerald-500/25 border-emerald-500 text-emerald-300 shadow-md ring-2 ring-emerald-500/40 font-bold'
                          : 'bg-slate-900/80 border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      <div className="w-5 h-5 rounded-md bg-emerald-950 border border-emerald-400 flex items-center justify-center">
                        <span className="text-[9px] font-black text-emerald-400">G</span>
                      </div>
                      <span className="text-[10px] font-black uppercase block">Esmeralda</span>
                      <span className="text-[7.5px] text-emerald-400">Verde ProRun</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 3. ELEMENTOS VISUAIS & ESTILO DO MAPA */}
            <div className="space-y-3 bg-slate-950/60 p-4 rounded-2xl border border-white/10">
              <div className="flex items-center justify-between">
                <label className="text-xs font-black text-white uppercase italic tracking-wider flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-emerald-400" /> 3. Elementos do Treino
                </label>
                <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20">
                  {mapDisplayMode === 'standard' ? 'Mapa Padrão' : mapDisplayMode === 'satellite' ? 'Modo Satélite' : 'Traçado Transparente'}
                </span>
              </div>

              {/* Toggles de Métricas */}
              <div className="pt-2 border-t border-white/5 space-y-1.5">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-300 block">
                  Exibir Métricas Complementares:
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !showRoute;
                      setShowRoute(next);
                      if (!next && cardLayout === 'map') setCardLayout('classic');
                    }}
                    className={`p-2 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                      showRoute
                        ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 font-bold'
                        : 'bg-slate-900/60 border-white/10 text-slate-500'
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span className="text-[10px] font-black uppercase block">Trajeto GPS</span>
                    <span className="text-[7.5px] text-slate-400">{showRoute ? '✓ Ativo' : 'Oculto'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowElevation(!showElevation)}
                    className={`p-2 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                      showElevation
                        ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 font-bold'
                        : 'bg-slate-900/60 border-white/10 text-slate-500'
                    }`}
                  >
                    <Mountain className="w-3.5 h-3.5" />
                    <span className="text-[10px] font-black uppercase block">Elevação</span>
                    <span className="text-[7.5px] text-slate-400">{showElevation ? '✓ Ativo' : 'Oculto'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowHeartRate(!showHeartRate)}
                    className={`p-2 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                      showHeartRate
                        ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 font-bold'
                        : 'bg-slate-900/60 border-white/10 text-slate-500'
                    }`}
                  >
                    <HeartPulse className="w-3.5 h-3.5" />
                    <span className="text-[10px] font-black uppercase block">Frequência (FC)</span>
                    <span className="text-[7.5px] text-slate-400">{showHeartRate ? '✓ Ativo' : 'Oculto'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowWeather(!showWeather)}
                    className={`p-2 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                      showWeather
                        ? 'bg-amber-500/20 border-amber-500 text-amber-300 font-bold'
                        : 'bg-slate-900/60 border-white/10 text-slate-500'
                    }`}
                  >
                    <CloudSun className="w-3.5 h-3.5" />
                    <span className="text-[10px] font-black uppercase block">Clima</span>
                    <span className="text-[7.5px] text-slate-400">
                      {!weatherLabel ? 'Sem dados' : showWeather ? '✓ Ativo' : 'Oculto'}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* 4. ASPECT RATIO / FORMAT */}
            <div className="space-y-2 bg-slate-950/60 p-4 rounded-2xl border border-white/10">
              <label className="text-xs font-black text-white uppercase italic tracking-wider flex items-center gap-1.5">
                <Crop className="w-3.5 h-3.5 text-emerald-400" /> 4. Formato de Exportação
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setAspectRatio('story')}
                  className={`p-2 rounded-xl border text-center transition-all cursor-pointer ${
                    aspectRatio === 'story'
                      ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 font-bold'
                      : 'bg-slate-900/60 border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  <span className="text-[10px] font-black uppercase block">Story (9:16)</span>
                  <span className="text-[8px] text-slate-500">Instagram / Whats</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAspectRatio('square')}
                  className={`p-2 rounded-xl border text-center transition-all cursor-pointer ${
                    aspectRatio === 'square'
                      ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 font-bold'
                      : 'bg-slate-900/60 border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  <span className="text-[10px] font-black uppercase block">Feed (1:1)</span>
                  <span className="text-[8px] text-slate-500">Quadrado</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAspectRatio('portrait')}
                  className={`p-2 rounded-xl border text-center transition-all cursor-pointer ${
                    aspectRatio === 'portrait'
                      ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 font-bold'
                      : 'bg-slate-900/60 border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  <span className="text-[10px] font-black uppercase block">Retrato (4:5)</span>
                  <span className="text-[8px] text-slate-500">Feed Vertical</span>
                </button>
              </div>
            </div>

            {/* 5. TÍTULO, FRASES PRÉ-PRONTAS & LIVRE DESCRIÇÃO */}
            <div className="space-y-3 bg-slate-950/60 p-4 rounded-2xl border border-white/10">
              <div className="flex items-center justify-between">
                <label className="text-xs font-black text-white uppercase italic tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" /> 5. Título & Frases do Treino
                </label>
                {customTitle !== (data.title || data.workoutType || 'Treino Concluído') && (
                  <button
                    type="button"
                    onClick={() => setCustomTitle(data.title || data.workoutType || 'Treino Concluído')}
                    className="text-[9px] font-black text-slate-400 hover:text-white uppercase transition-colors"
                  >
                    Restaurar Padrão
                  </button>
                )}
              </div>

              {/* Categorias de Frases */}
              <div className="flex gap-1 border-b border-white/5 pb-2 overflow-x-auto no-scrollbar">
                {PRESET_QUOTES.map((category, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActivePhraseTab(idx)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black whitespace-nowrap transition-all ${
                      activePhraseTab === idx
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shadow-sm'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                    }`}
                  >
                    {category.category}
                  </button>
                ))}
              </div>

              {/* Grid de Frases Rápidas Clicáveis */}
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                {PRESET_QUOTES[activePhraseTab]?.items.map((phrase, pIdx) => {
                  const isSelected = customTitle === phrase;
                  return (
                    <button
                      key={pIdx}
                      type="button"
                      onClick={() => setCustomTitle(phrase)}
                      className={`text-[10px] font-bold px-2.5 py-1.5 rounded-lg border text-left transition-all ${
                        isSelected
                          ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-md font-black ring-2 ring-emerald-400/40'
                          : 'bg-slate-900/80 text-slate-300 border-white/10 hover:border-emerald-500/40 hover:text-white'
                      }`}
                    >
                      {phrase}
                    </button>
                  );
                })}
              </div>

              {/* Campo de Livre Descrição / Edição */}
              <div className="pt-2 border-t border-white/5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                    Livre Descrição / Digitação
                  </span>
                  <span className="text-[9px] font-mono text-slate-500">
                    {customTitle.length}/60
                  </span>
                </div>
                <div className="relative">
                  <input
                    type="text"
                    maxLength={60}
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Digite sua frase ou conquista personalizada..."
                    className="w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 pr-8"
                  />
                  {customTitle && (
                    <button
                      type="button"
                      onClick={() => setCustomTitle('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {!isStrength&&<section className="space-y-2 rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-3">
              <button type="button" disabled={points.length<2||isExporting} onClick={openRouteVideo} className="w-full rounded-xl bg-emerald-600 text-white py-3 px-4 font-black text-sm flex items-center justify-center gap-2 disabled:opacity-40"><Video size={18}/>Vídeo do percurso · 10 a 15 segundos</button>
              <p className="text-xs text-slate-400">{points.length<2?'É necessário um percurso GPS salvo para gerar o vídeo. A postagem em imagem continua disponível.':'Veja a rota sendo desenhada, com suas métricas e a logo. Geração no próprio aparelho.'}</p>
            </section>}

            {/* ACTION BUTTONS */}
            <div className="pt-2 space-y-2">
              {exportError && (
                <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs font-bold text-center">
                  {exportError}
                </div>
              )}
              <button
                type="button"
                onClick={handleDownload}
                disabled={isExporting}
                className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black py-4 rounded-2xl flex items-center justify-center gap-2 text-sm uppercase italic tracking-wider shadow-lg shadow-emerald-600/30 transition-all active:scale-[0.98] cursor-pointer"
              >
                {isExporting ? (
                  <RefreshCw className="w-5 h-5 animate-spin" />
                ) : exportSuccess ? (
                  <>
                    <Check className="w-5 h-5 text-white" /> Imagem Salva com Sucesso!
                  </>
                ) : (
                  <>
                    <Download className="w-5 h-5" /> 
                    {backgroundType === 'transparent'
                      ? 'Baixar Sticker com Fundo Transparente (PNG)'
                      : backgroundType === 'photo'
                      ? 'Baixar Foto com Card (PNG)'
                      : 'Baixar Imagem em Alta Resolução (PNG)'}
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleNativeShare}
                disabled={isExporting}
                className="w-full bg-white/5 hover:bg-white/10 border border-white/10 text-white font-black py-3 rounded-xl flex items-center justify-center gap-2 text-xs uppercase italic tracking-wider transition-all cursor-pointer"
              >
                <Share2 className="w-4 h-4 text-emerald-400" /> Compartilhar Direto (Stories / WhatsApp)
              </button>
            </div>

          </div>

        </div>

      </div>
      {isVideoOpen&&videoSceneInput&&<React.Suspense fallback={<div role="status" className="fixed inset-0 z-[100001] bg-black/80 flex items-center justify-center text-white">Abrindo vídeo…</div>}><RouteVideoModal onClose={()=>{setIsVideoOpen(false);setVideoSceneInput(null);}} input={videoSceneInput}/></React.Suspense>}
    </div>,
    document.body
  );
};
