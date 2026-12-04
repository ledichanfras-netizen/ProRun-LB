import React, { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { MapDisplayMode } from '../utils/socialCardUtils';
import { SAMPLE_GPS_POINTS } from '../utils/socialCardUtils';
import type { shareMapMetrics } from '../utils/shareMapMetrics';
import {
  buildFallbackStandardStyle,
  buildMapLibreStyle,
  getRouteLngLatBounds,
  isWebGLSupported,
  upsertShareRouteLayers,
} from '../utils/maplibreStyles';
import { ensureMapLibreWorker } from '../utils/maplibreWorker';

interface ProjectedKmMarker {
  km: number;
  pace?: string;
  x: number;
  y: number;
}

export interface MapLibreShareMapProps {
  points: [number, number][];
  mapMode: Exclude<MapDisplayMode, 'transparent'>;
  aspectRatio: 'story' | 'square' | 'portrait';
  routeColor: 'orange' | 'emerald' | 'white' | 'black';
  isDarkText: boolean;
  strokeMainColor: string;
  pitch: number;
  resetSignal: number;
  fullBleed?: boolean;
  compactHeight?: boolean;
  kmMetrics?: ReturnType<typeof shareMapMetrics>;
  showKm?: boolean;
  showKmPace?: boolean;
  colorKmPace?: boolean;
  onPitchChange?: (pitch: number) => void;
  onFallback?: () => void;
}

export const MapLibreShareMap: React.FC<MapLibreShareMapProps> = ({
  points,
  mapMode,
  aspectRatio,
  routeColor,
  isDarkText,
  strokeMainColor,
  pitch,
  resetSignal,
  fullBleed = false,
  compactHeight = false,
  kmMetrics,
  showKm = true,
  showKmPace = false,
  colorKmPace = false,
  onPitchChange,
  onFallback,
}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const mapDivRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const styleReadyRef = useRef(false);
  const hasFittedRealTrackRef = useRef(false);
  const userInteractedRef = useRef(false);
  const lastPitchPropRef = useRef(pitch);
  const [size, setSize] = useState<{ width: number; height: number }>({ width: 280, height: 200 });
  const [projectedKm, setProjectedKm] = useState<ProjectedKmMarker[]>([]);
  const [mapReady, setMapReady] = useState(false);

  const activePoints = React.useMemo<[number, number][]>(() => {
    if (points.length > 0) return points;
    return SAMPLE_GPS_POINTS;
  }, [points]);

  const hasTrack = points.length >= 2;
  const finishColor = routeColor === 'orange' ? '#f59e0b' : strokeMainColor;
  const casingColor =
    routeColor === 'black' ? 'rgba(255,255,255,0.92)' : 'rgba(2,6,23,0.85)';

  // Keep latest props available for MapLibre render & style.load listeners
  const kmDataRef = useRef({ kmMetrics, showKm, showKmPace });
  kmDataRef.current = { kmMetrics, showKm, showKmPace };

  const routePropsRef = useRef({
    points: activePoints,
    hasTrack,
    strokeMainColor,
    casingColor,
    finishColor,
    paceSegments: kmMetrics?.segments || [],
    colorKmPace,
    fullBleed,
  });
  routePropsRef.current = {
    points: activePoints,
    hasTrack,
    strokeMainColor,
    casingColor,
    finishColor,
    paceSegments: kmMetrics?.segments || [],
    colorKmPace,
    fullBleed,
  };

  const syncKmMarkers = React.useCallback((map: maplibregl.Map) => {
    const { kmMetrics: metrics, showKm: kmOn, showKmPace: paceOn } = kmDataRef.current;
    if (!kmOn || !metrics?.markers?.length) {
      setProjectedKm([]);
      return;
    }
    const rect = map.getContainer().getBoundingClientRect();
    const w = rect.width || map.getCanvas().clientWidth || 280;
    const h = rect.height || map.getCanvas().clientHeight || 200;
    const gapX = paceOn ? 62 : 30;
    const gapY = paceOn ? 40 : 28;
    const placed: ProjectedKmMarker[] = [];
    for (const marker of metrics.markers) {
      const pt = map.project([marker.point[1], marker.point[0]]);
      if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
      if (pt.x < gapX / 2 || pt.x > w - gapX / 2 || pt.y < gapY / 2 || pt.y > h - gapY / 2) {
        continue;
      }
      if (placed.some((p) => Math.abs(p.x - pt.x) < gapX && Math.abs(p.y - pt.y) < gapY)) {
        continue;
      }
      placed.push({ km: marker.km, pace: marker.pace, x: pt.x, y: pt.y });
    }
    setProjectedKm(placed);
  }, []);

  const fitRoute = React.useCallback(
    (map: maplibregl.Map, targetPitch: number, animate = false) => {
      const currentPoints = routePropsRef.current.points;
      const bounds = getRouteLngLatBounds(currentPoints);
      if (!bounds) return;

      try {
        map.resize();
      } catch {}

      const isSinglePoint =
        currentPoints.length === 1 ||
        (Math.abs(bounds[0][0] - bounds[1][0]) < 1e-6 &&
          Math.abs(bounds[0][1] - bounds[1][1]) < 1e-6);

      const isBleed = routePropsRef.current.fullBleed;
      const bottomPad = isBleed
        ? aspectRatio === 'square'
          ? 110
          : aspectRatio === 'portrait'
          ? 145
          : 185
        : 24;
      const sidePad = isBleed ? 36 : 24;
      const topPad = isBleed ? 42 : 24;

      if (isSinglePoint) {
        map.jumpTo({
          center: [currentPoints[0][1], currentPoints[0][0]],
          zoom: 15.8,
          bearing: 0,
          pitch: targetPitch,
        });
        return;
      }

      map.fitBounds(bounds, {
        padding: { top: topPad, bottom: bottomPad, left: sidePad, right: sidePad },
        bearing: 0,
        pitch: targetPitch,
        maxZoom: 18,
        duration: animate ? 320 : 0,
      });
    },
    [aspectRatio]
  );

  const fitRouteRef = useRef(fitRoute);
  fitRouteRef.current = fitRoute;

  const onFallbackRef = useRef(onFallback);
  onFallbackRef.current = onFallback;

  // Measure wrapper container & notify MapLibre on resize (fullscreen / aspect change / modal open animation)
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 30 && rect.height > 30) {
        setSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
        const map = mapRef.current;
        if (map) {
          map.resize();
          if (styleReadyRef.current && !userInteractedRef.current) {
            fitRouteRef.current(map, lastPitchPropRef.current, false);
          }
        }
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [aspectRatio, fullBleed, compactHeight]);

  // Mount MapLibre instance once
  useEffect(() => {
    if (!isWebGLSupported() || !mapDivRef.current) {
      onFallbackRef.current?.();
      return;
    }

    ensureMapLibreWorker();

    const controller = new AbortController();
    let mounted = true;
    let map: maplibregl.Map | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let triedFallbackStyle = false;

    const init = async () => {
      try {
        const style = await buildMapLibreStyle(mapMode, controller.signal);
        if (!mounted || controller.signal.aborted || !mapDivRef.current) return;

        const initialBounds = getRouteLngLatBounds(routePropsRef.current.points);
        const center: [number, number] = initialBounds
          ? [
              (initialBounds[0][0] + initialBounds[1][0]) / 2,
              (initialBounds[0][1] + initialBounds[1][1]) / 2,
            ]
          : [-46.6576, -23.5874];

        map = new maplibregl.Map({
          container: mapDivRef.current,
          style,
          center,
          zoom: 14,
          pitch: lastPitchPropRef.current,
          bearing: 0,
          maxPitch: 75,
          attributionControl: false,
          dragRotate: true,
          touchZoomRotate: true,
          touchPitch: true,
          pitchWithRotate: true,
          canvasContextAttributes: {
            antialias: true,
            preserveDrawingBuffer: true,
          },
        });

        mapRef.current = map;
        map.getCanvas().setAttribute('data-maplibre-canvas', 'true');

        let initialFitted = false;

        const applyLayersAndFit = (forceFit: boolean) => {
          if (!map || !mounted) return;
          styleReadyRef.current = true;
          if (fallbackTimer) {
            clearTimeout(fallbackTimer);
            fallbackTimer = null;
          }

          const rp = routePropsRef.current;
          try {
            upsertShareRouteLayers(map, {
              points: rp.points,
              strokeMainColor: rp.strokeMainColor,
              casingColor: rp.casingColor,
              finishColor: rp.finishColor,
              paceSegments: rp.paceSegments,
              colorKmPace: rp.colorKmPace,
              lineWidth: rp.fullBleed ? 5 : 4.2,
            });
          } catch {
            // Ignora se style ainda estiver em transição
            return;
          }

          if (forceFit || !initialFitted) {
            initialFitted = true;
            if (rp.hasTrack) hasFittedRealTrackRef.current = true;
            fitRouteRef.current(map, lastPitchPropRef.current, false);
          }

          syncKmMarkers(map);
          map.triggerRepaint();
          setMapReady(true);
        };

        // Fallback watchdog caso estilo/worker não finalize inicialização
        fallbackTimer = setTimeout(() => {
          if (!mounted || styleReadyRef.current) return;
          if (map && mapMode === 'standard' && !triedFallbackStyle) {
            triedFallbackStyle = true;
            try {
              map.setStyle(buildFallbackStandardStyle());
              return;
            } catch {}
          }
          onFallbackRef.current?.();
        }, 5000);

        // Adiciona camadas imediatamente no 'style.load' (sem aguardar todos os tiles de 'load')
        map.on('style.load', () => {
          applyLayersAndFit(!initialFitted);
        });

        // Estilos JSON inline podem concluir o parsing de imediato antes do próximo tick
        if (map.isStyleLoaded()) {
          applyLayersAndFit(true);
        }

        // Quando tiles/terreno terminarem de carregar, garante repaint e marcadores
        map.on('load', () => {
          if (!map || !mounted) return;
          if (!styleReadyRef.current || !map.getSource('prorun-route-src')) {
            applyLayersAndFit(!initialFitted);
          } else {
            syncKmMarkers(map);
            map.triggerRepaint();
          }
        });

        map.on('render', () => {
          if (map && styleReadyRef.current) {
            syncKmMarkers(map);
          }
        });

        const markUserMove = (e: { originalEvent?: unknown }) => {
          if (e?.originalEvent) {
            userInteractedRef.current = true;
          }
        };
        map.on('dragstart', markUserMove);
        map.on('zoomstart', markUserMove);
        map.on('rotatestart', markUserMove);
        map.on('pitchstart', markUserMove);

        map.on('pitchend', () => {
          if (!map) return;
          const currentPitch = Math.round(map.getPitch());
          if (Math.abs(currentPitch - lastPitchPropRef.current) >= 2) {
            onPitchChange?.(currentPitch);
          }
        });

        map.on('error', (e: { error?: { message?: string } }) => {
          const msg = String(e?.error?.message || '').toLowerCase();
          if (
            msg.includes('webgl') ||
            msg.includes('worker') ||
            msg.includes('context')
          ) {
            onFallbackRef.current?.();
            return;
          }
          if (!styleReadyRef.current && map && mapMode === 'standard' && !triedFallbackStyle) {
            triedFallbackStyle = true;
            try {
              map.setStyle(buildFallbackStandardStyle());
            } catch {
              onFallbackRef.current?.();
            }
          }
        });
      } catch {
        if (mounted) onFallbackRef.current?.();
      }
    };

    void init();

    return () => {
      mounted = false;
      controller.abort();
      if (fallbackTimer) clearTimeout(fallbackTimer);
      styleReadyRef.current = false;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  // Switch between 'standard' and 'satellite' styles cleanly without losing camera framing
  const prevModeRef = useRef(mapMode);
  useEffect(() => {
    if (prevModeRef.current === mapMode) return;
    prevModeRef.current = mapMode;
    const map = mapRef.current;
    if (!map) return;
    const controller = new AbortController();
    buildMapLibreStyle(mapMode, controller.signal).then((nextStyle) => {
      if (controller.signal.aborted || !mapRef.current) return;
      styleReadyRef.current = false;
      map.setStyle(nextStyle);
    });
    return () => controller.abort();
  }, [mapMode]);

  // Update route points / colors / pace coloring / KM toggles live (without waiting on map.isStyleLoaded())
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    try {
      upsertShareRouteLayers(map, {
        points: activePoints,
        strokeMainColor,
        casingColor,
        finishColor,
        paceSegments: kmMetrics?.segments || [],
        colorKmPace,
        lineWidth: fullBleed ? 5 : 4.2,
      });
      if (hasTrack && !hasFittedRealTrackRef.current) {
        hasFittedRealTrackRef.current = true;
        userInteractedRef.current = false;
        fitRoute(map, lastPitchPropRef.current, false);
      }
      syncKmMarkers(map);
      map.triggerRepaint();
    } catch {
      // Caso style esteja trocando no momento, style.load aplicará os dados mais recentes de routePropsRef
    }
  }, [
    activePoints,
    hasTrack,
    strokeMainColor,
    casingColor,
    finishColor,
    kmMetrics,
    colorKmPace,
    showKm,
    showKmPace,
    fullBleed,
    fitRoute,
    syncKmMarkers,
  ]);

  // Sync controlled pitch changes (2D 0° / 3D 45° / 3D 60°)
  useEffect(() => {
    lastPitchPropRef.current = pitch;
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    if (Math.abs(map.getPitch() - pitch) >= 1) {
      map.easeTo({ pitch, duration: 240 });
    }
  }, [pitch]);

  // Refit route when user clicks "Enquadrar percurso" or switches aspect/fullBleed
  const prevResetRef = useRef(resetSignal);
  const prevLayoutSigRef = useRef(`${fullBleed}-${aspectRatio}`);
  useEffect(() => {
    const map = mapRef.current;
    const layoutSig = `${fullBleed}-${aspectRatio}`;
    const resetChanged = prevResetRef.current !== resetSignal;
    const layoutChanged = prevLayoutSigRef.current !== layoutSig;
    prevResetRef.current = resetSignal;
    prevLayoutSigRef.current = layoutSig;

    if (!map || !styleReadyRef.current) return;
    if (resetChanged || layoutChanged) {
      if (resetChanged) userInteractedRef.current = false;
      map.resize();
      fitRoute(map, pitch, resetChanged);
    }
  }, [resetSignal, fullBleed, aspectRatio, pitch, fitRoute]);

  return (
    <div
      ref={wrapperRef}
      data-social-map="true"
      data-map-engine="maplibre-3d"
      aria-label="Mapa 3D da postagem; arraste para mover, use dois dedos para aproximar, girar e inclinar"
      onPointerDown={(e) => e.stopPropagation()}
      className={
        fullBleed
          ? 'absolute inset-0 w-full h-full overflow-hidden'
          : `relative w-full rounded-2xl overflow-hidden border shadow-xl ${
              compactHeight
                ? aspectRatio === 'square'
                  ? 'h-[56px] sm:h-[66px]'
                  : aspectRatio === 'portrait'
                  ? 'h-[74px] sm:h-[90px]'
                  : 'h-[98px] sm:h-[118px]'
                : aspectRatio === 'square'
                ? 'h-[82px] sm:h-[98px]'
                : aspectRatio === 'portrait'
                ? 'h-[125px] sm:h-[150px]'
                : 'h-[160px] sm:h-[200px]'
            }`
      }
      style={{
        touchAction: 'none',
        cursor: 'grab',
        borderColor: isDarkText ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.2)',
        backgroundColor: mapMode === 'satellite' ? '#09151c' : '#e8e5dc',
      }}
    >
      <div
        ref={mapDivRef}
        className="absolute inset-0 w-full h-full [&_.maplibregl-ctrl-logo]:hidden [&_.maplibregl-ctrl-attrib]:hidden"
      />

      {!mapReady && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/35 pointer-events-none">
          <span className="text-[9px] font-black uppercase tracking-wider text-white bg-black/60 px-2 py-1 rounded-md">
            Carregando relevo 3D…
          </span>
        </div>
      )}

      {/* Projected upright KM & Pace badges locked onto the 3D terrain */}
      {showKm && projectedKm.length > 0 && (
        <svg
          viewBox={`0 0 ${size.width} ${size.height}`}
          className="absolute inset-0 w-full h-full pointer-events-none z-10"
          aria-label="Marcações de quilômetro e parciais"
        >
          {projectedKm.map((marker) => (
            <g key={marker.km} transform={`translate(${marker.x} ${marker.y})`}>
              <title>{`${marker.km} km${marker.pace ? ` · ${marker.pace} min/km` : ''}`}</title>
              {showKmPace && marker.pace ? (
                <>
                  <rect
                    x="-29"
                    y="-18"
                    width="58"
                    height="36"
                    rx="10"
                    fill="#022c22"
                    stroke="white"
                    strokeWidth="1.8"
                  />
                  <text y="-3" textAnchor="middle" fill="#a7f3d0" fontSize="9" fontWeight="800">
                    {marker.km} KM
                  </text>
                  <text y="11" textAnchor="middle" fill="white" fontSize="12" fontWeight="900">
                    {marker.pace}
                  </text>
                </>
              ) : (
                <>
                  <circle r="11" fill="#064e3b" stroke="white" strokeWidth="2" />
                  <text textAnchor="middle" dy="4" fill="white" fontSize="10.5" fontWeight="900">
                    {marker.km}
                  </text>
                </>
              )}
            </g>
          ))}
        </svg>
      )}

      {/* Mode Badge in embedded map */}
      {!fullBleed && (
        <div className="absolute bottom-1 right-1.5 z-20 pointer-events-none">
          <span className="text-[7.5px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-black/75 backdrop-blur-sm text-white border border-white/10 flex items-center gap-1 shadow-sm">
            <span>{mapMode === 'satellite' ? '🛰️ Satélite 3D' : '🏔️ Relevo 3D'}</span>
            <span className="text-emerald-400 font-bold">
              {hasTrack ? '• Percurso' : '• Local'}
            </span>
          </span>
        </div>
      )}
    </div>
  );
};

export default MapLibreShareMap;
