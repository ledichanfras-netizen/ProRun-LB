import * as maplibregl from 'maplibre-gl';
import type { MapDisplayMode } from './socialCardUtils';
import type { VideoRoute } from './routeVideo';
import { videoRoutePosition } from './routeVideo';
import type { RouteVideoView } from './routeVideoCamera';
import { normalizeVideoFraming, type RouteVideoFraming } from './routeVideoFraming';
import {
  DEFAULT_FOLLOW_SETTINGS,
  normalizeFollowSettings,
  prepareFollowPlan,
  type FollowSettings,
} from './routeVideoFollow';
import { shareMapMetrics } from './shareMapMetrics';
import type { KmSplit } from './runningMetrics';
import {
  buildFallbackStandardStyle,
  buildLineGeoJson,
  buildMapLibreStyle,
  getRouteLngLatBounds,
  isWebGLSupported,
  pointsToLngLatCoords,
} from './maplibreStyles';
import { ensureMapLibreWorker } from './maplibreWorker';

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const abortError = () => new DOMException('Geração cancelada.', 'AbortError');

const VIDEO_BASE_SRC = 'prorun-video-base-src';
const VIDEO_PROGRESS_SRC = 'prorun-video-progress-src';

export interface MapLibreVideoEngine {
  hasMap: boolean;
  warnings: string[];
  prepareFrame: (
    progress: number,
    view: RouteVideoView,
    framing: RouteVideoFraming,
    followSettings: FollowSettings,
    signal?: AbortSignal
  ) => Promise<void>;
  drawPanel: (
    ctx: CanvasRenderingContext2D,
    progress: number,
    view: RouteVideoView,
    framing: RouteVideoFraming,
    followSettings: FollowSettings
  ) => void;
  dispose: () => void;
}

function buildProgressCoords(
  route: VideoRoute,
  progress: number
): { coords: [number, number][]; head: [number, number] } {
  const pos = videoRoutePosition(route, progress);
  const headLatLng = pos.point;
  const coords: [number, number][] = [];
  if (progress > 0) {
    for (let i = 0; i < pos.index && i < route.points.length; i++) {
      coords.push([route.points[i][1], route.points[i][0]]);
    }
    coords.push([headLatLng[1], headLatLng[0]]);
  }
  return { coords, head: headLatLng };
}

function offsetLngLatMeters(
  lat: number,
  lng: number,
  northMeters: number,
  eastMeters: number
): [number, number] {
  const dLat = northMeters / 111320;
  const cosLat = Math.max(0.15, Math.cos((lat * Math.PI) / 180));
  const dLng = eastMeters / (111320 * cosLat);
  return [lng + dLng, lat + dLat];
}

function waitMapIdleOrTimeout(
  map: maplibregl.Map,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    let settled = false;
    const done = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      map.off('idle', onIdle);
      signal?.removeEventListener('abort', onAbort);
      if (err) reject(err);
      else resolve();
    };
    const onIdle = () => done();
    const onAbort = () => done(abortError());
    const timer = setTimeout(() => done(), timeoutMs);
    map.on('idle', onIdle);
    signal?.addEventListener('abort', onAbort, { once: true });
    if (map.loaded() && map.areTilesLoaded()) {
      setTimeout(() => done(), 16);
    }
  });
}

function waitNextMapRender(
  map: maplibregl.Map,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    let settled = false;
    let sawRender = false;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      map.off('render', onRender);
      signal?.removeEventListener('abort', onAbort);
      if (err) reject(err);
      else resolve();
    };
    const onRender = () => {
      sawRender = true;
      if (map.areTilesLoaded()) {
        finish();
      }
    };
    const onAbort = () => finish(abortError());
    const timer = setTimeout(() => finish(), timeoutMs);
    map.on('render', onRender);
    signal?.addEventListener('abort', onAbort, { once: true });
    map.triggerRepaint();
    requestAnimationFrame(() => {
      if (!settled && sawRender && map.areTilesLoaded()) {
        finish();
      }
    });
  });
}

export async function createMapLibreVideoEngine(options: {
  route: VideoRoute;
  mapMode: MapDisplayMode;
  routeColor: string;
  distanceKm: number;
  showKm?: boolean;
  showKmPace?: boolean;
  kmSplits?: KmSplit[];
  width?: number;
  height?: number;
  signal?: AbortSignal;
}): Promise<MapLibreVideoEngine | null> {
  const {
    route,
    mapMode,
    routeColor,
    distanceKm,
    showKm = true,
    showKmPace = false,
    kmSplits = [],
    width = 656,
    height = 650,
    signal,
  } = options;

  if (mapMode === 'transparent' || !isWebGLSupported() || typeof document === 'undefined') {
    return null;
  }

  if (signal?.aborted) throw abortError();

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-9999px';
  container.style.top = '0';
  container.style.width = `${width}px`;
  container.style.height = `${height}px`;
  container.style.pointerEvents = 'none';
  container.style.visibility = 'visible';
  container.style.opacity = '0.001';
  container.style.overflow = 'hidden';
  document.body.appendChild(container);

  let map: maplibregl.Map | null = null;
  let disposed = false;

  const cleanup = () => {
    disposed = true;
    try {
      map?.remove();
    } catch {}
    map = null;
    try {
      container.remove();
    } catch {}
  };

  try {
    ensureMapLibreWorker();
    const style = await buildMapLibreStyle(mapMode, signal);
    if (signal?.aborted) {
      cleanup();
      throw abortError();
    }

    const bounds = getRouteLngLatBounds(route.points);
    const initialCenter: [number, number] = bounds
      ? [(bounds[0][0] + bounds[1][0]) / 2, (bounds[0][1] + bounds[1][1]) / 2]
      : [route.points[0][1], route.points[0][0]];

    map = new maplibregl.Map({
      container,
      style,
      center: initialCenter,
      zoom: 14,
      pitch: 45,
      bearing: 0,
      maxPitch: 75,
      interactive: false,
      fadeDuration: 0,
      pixelRatio: 1,
      attributionControl: false,
      canvasContextAttributes: {
        antialias: true,
        preserveDrawingBuffer: true,
      },
    });

    const activeMap = map;

    // Wait for style parsing (not all remote tiles) before mounting GeoJSON route layers
    await new Promise<void>((resolve, reject) => {
      if (signal?.aborted) {
        reject(abortError());
        return;
      }
      let settled = false;
      let triedFallback = false;
      const done = (err?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        activeMap.off('style.load', onStyleLoad);
        activeMap.off('error', onErr);
        signal?.removeEventListener('abort', onAbort);
        if (err) reject(err);
        else resolve();
      };
      const onStyleLoad = () => done();
      const onErr = (e: any) => {
        const msg = String(e?.error?.message || '').toLowerCase();
        if (msg.includes('webgl') || msg.includes('worker') || msg.includes('context')) {
          done(new Error('WebGL ou Worker indisponível'));
          return;
        }
        if (!settled && mapMode === 'standard' && !triedFallback) {
          triedFallback = true;
          try {
            activeMap.setStyle(buildFallbackStandardStyle());
          } catch {}
        }
      };
      const onAbort = () => done(abortError());
      const timer = setTimeout(() => {
        if (activeMap.isStyleLoaded()) done();
        else done(new Error('Tempo esgotado ao carregar estilo 3D'));
      }, 4500);
      activeMap.on('style.load', onStyleLoad);
      activeMap.on('error', onErr);
      signal?.addEventListener('abort', onAbort, { once: true });
      if (activeMap.isStyleLoaded()) {
        done();
      }
    });

    if (signal?.aborted || disposed) {
      cleanup();
      throw abortError();
    }

    // Add route GeoJSON layers
    const fullCoords = pointsToLngLatCoords(route.points);
    activeMap.addSource(VIDEO_BASE_SRC, {
      type: 'geojson',
      data: buildLineGeoJson(fullCoords),
    });
    activeMap.addSource(VIDEO_PROGRESS_SRC, {
      type: 'geojson',
      data: buildLineGeoJson([]),
    });

    activeMap.addLayer({
      id: 'prorun-video-base-casing',
      type: 'line',
      source: VIDEO_BASE_SRC,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': 'rgba(2,6,23,0.72)',
        'line-width': 8,
      },
    });
    activeMap.addLayer({
      id: 'prorun-video-base-line',
      type: 'line',
      source: VIDEO_BASE_SRC,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': routeColor || '#10b981',
        'line-width': 4.5,
        'line-opacity': 0.72,
      },
    });
    activeMap.addLayer({
      id: 'prorun-video-progress-casing',
      type: 'line',
      source: VIDEO_PROGRESS_SRC,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': 'rgba(2,6,23,0.95)',
        'line-width': 12,
      },
    });
    activeMap.addLayer({
      id: 'prorun-video-progress-line',
      type: 'line',
      source: VIDEO_PROGRESS_SRC,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': routeColor || '#10b981',
        'line-width': 7,
      },
    });

    // Smooth route headings reusing follow corridor planner without fetching legacy tiles
    const followPlan = prepareFollowPlan(route.points, 'transparent');
    const kmMarkers = showKm
      ? shareMapMetrics(route.points, distanceKm, kmSplits).markers
      : [];

    const isPortraitStory = height > width * 1.3;
    let baseOverviewCenter: [number, number] = initialCenter;
    let baseOverviewZoom = 14;
    if (bounds) {
      const cam = activeMap.cameraForBounds(bounds, {
        padding: isPortraitStory
          ? { top: 200, bottom: 340, left: 52, right: 52 }
          : 52,
        maxZoom: 17,
      });
      if (cam?.center) {
        const c = maplibregl.LngLat.convert(cam.center);
        baseOverviewCenter = [c.lng, c.lat];
      }
      if (typeof cam?.zoom === 'number' && Number.isFinite(cam.zoom)) {
        baseOverviewZoom = cam.zoom;
      }
    }

    const headingAtProgress = (progress: number, extraRotationDeg = 0): number => {
      const d = clamp(progress, 0, 1) * route.totalMeters;
      const sample = d / followPlan.step;
      const i = Math.min(followPlan.headings.length - 1, Math.floor(sample));
      const j = Math.min(i + 1, followPlan.headings.length - 1);
      const span = Math.max(
        1e-6,
        Math.min(route.totalMeters, j * followPlan.step) - i * followPlan.step
      );
      const t = Math.min(1, (d - i * followPlan.step) / span);
      const rad =
        followPlan.headings[i] +
        (followPlan.headings[j] - followPlan.headings[i]) * t +
        (extraRotationDeg * Math.PI) / 180;
      return rad;
    };

    const applySceneState = (
      progress: number,
      view: RouteVideoView,
      framing: RouteVideoFraming,
      followSettings: FollowSettings
    ) => {
      if (disposed) return;
      const p = clamp(progress, 0, 1);
      const frame = normalizeVideoFraming(framing);
      const { coords, head } = buildProgressCoords(route, p);

      const progSrc = activeMap.getSource(VIDEO_PROGRESS_SRC) as
        | maplibregl.GeoJSONSource
        | undefined;
      progSrc?.setData(buildLineGeoJson(coords));

      if (view === 'follow') {
        const s = normalizeFollowSettings(followSettings || DEFAULT_FOLLOW_SETTINGS);
        const headingRad = headingAtProgress(p, frame.rotation ?? 0);
        const bearingDeg = (headingRad * 180) / Math.PI;
        // Convert depression angle (15..65°) into MapLibre 3D pitch (0=down, 72=horizon)
        const mlPitch = clamp(88 - s.pitch, 18, 72);
        const effectiveDist = Math.max(25, (s.height * 1.4 + s.distance * 1.2) / frame.zoom);
        const latRad = (head[0] * Math.PI) / 180;
        const followZoom = clamp(
          Math.log2((156543.03 * Math.cos(latRad) * width) / (effectiveDist * 5.2)),
          11.2,
          18.2
        );

        // Place target slightly ahead of runner so runner sits clearly above bottom transparent HUD
        const leadMeters = effectiveDist * ((isPortraitStory ? 0.36 : 0.58) - frame.panY * 0.9);
        const lateralMeters = -frame.panX * effectiveDist * 1.4;
        const northOffset =
          Math.cos(headingRad) * leadMeters - Math.sin(headingRad) * lateralMeters;
        const eastOffset =
          Math.sin(headingRad) * leadMeters + Math.cos(headingRad) * lateralMeters;

        const targetCenter = offsetLngLatMeters(head[0], head[1], northOffset, eastOffset);

        activeMap.jumpTo({
          center: targetCenter,
          zoom: followZoom,
          bearing: bearingDeg,
          pitch: mlPitch,
        });
      } else {
        const isImmersive = view === 'immersive';
        const targetPitch = isImmersive ? 50 : 0;
        const zoomBoost = Math.log2(frame.zoom);
        const targetZoom = clamp(
          baseOverviewZoom - (isImmersive ? 0.15 : 0) + zoomBoost,
          3,
          18.2
        );
        const bearingDeg = (isImmersive ? -18 : 0) + (frame.rotation ?? 0);
        const metersPerPx =
          (156543.03 * Math.cos((baseOverviewCenter[1] * Math.PI) / 180)) /
          Math.pow(2, targetZoom);
        const rotRad = (bearingDeg * Math.PI) / 180;
        const dxMeters = -frame.panX * width * metersPerPx;
        const dyMeters = -frame.panY * height * metersPerPx;
        const eastMeters = dxMeters * Math.cos(rotRad) - dyMeters * Math.sin(rotRad);
        const northMeters = -(dxMeters * Math.sin(rotRad) + dyMeters * Math.cos(rotRad));
        const shiftedCenter = offsetLngLatMeters(
          baseOverviewCenter[1],
          baseOverviewCenter[0],
          northMeters,
          eastMeters
        );

        activeMap.jumpTo({
          center: shiftedCenter,
          zoom: targetZoom,
          bearing: bearingDeg,
          pitch: targetPitch,
        });
      }

      return head;
    };

    // Pre-warm tiles across overview + follow checkpoints so playback & encoding are smooth
    const checkpoints = [0, 0.2, 0.4, 0.6, 0.8, 1];
    const warmStart = performance.now();
    applySceneState(0, 'immersive', { zoom: 1, panX: 0, panY: 0, rotation: 0 }, DEFAULT_FOLLOW_SETTINGS);
    await waitMapIdleOrTimeout(activeMap, 2200, signal);

    for (const cp of checkpoints) {
      if (signal?.aborted) {
        cleanup();
        throw abortError();
      }
      if (performance.now() - warmStart > 9000) break;
      applySceneState(cp, 'follow', { zoom: 1, panX: 0, panY: 0, rotation: 0 }, DEFAULT_FOLLOW_SETTINGS);
      await waitMapIdleOrTimeout(activeMap, 1400, signal);
    }

    // Reset back to frame 0 follow pose
    applySceneState(0, 'follow', { zoom: 1, panX: 0, panY: 0, rotation: 0 }, DEFAULT_FOLLOW_SETTINGS);
    await waitMapIdleOrTimeout(activeMap, 1200, signal);

    const drawOverlay = (
      ctx: CanvasRenderingContext2D,
      progress: number,
      head: [number, number]
    ) => {
      // Draw KM markers locked onto 3D terrain
      if (showKm && kmMarkers.length > 0) {
        const labelStep = Math.max(1, Math.ceil(kmMarkers.length / 7));
        ctx.save();
        ctx.textAlign = 'left';
        for (let i = 0; i < kmMarkers.length; i++) {
          const marker = kmMarkers[i];
          if (marker.km > distanceKm * progress + 1e-6) continue;
          const pt = activeMap.project([marker.point[1], marker.point[0]]);
          const minY = isPortraitStory ? 170 : 20;
          const maxY = isPortraitStory ? height - 340 : height - 15;
          if (
            !Number.isFinite(pt.x) ||
            !Number.isFinite(pt.y) ||
            pt.x < 10 ||
            pt.x > width - 10 ||
            pt.y < minY ||
            pt.y > maxY
          ) {
            continue;
          }
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.strokeStyle = '#022c22';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          if (i % labelStep !== 0 && i !== kmMarkers.length - 1) continue;
          const label = `${marker.km} km${showKmPace && marker.pace ? ' · ' + marker.pace + '/km' : ''}`;
          ctx.font = '800 14px Arial, sans-serif';
          const labelW = ctx.measureText(label).width + 16;
          const x = clamp(pt.x - labelW / 2, 4, width - labelW - 4);
          const y = clamp(pt.y - 31, isPortraitStory ? 150 : 4, (isPortraitStory ? height - 350 : height) - 28);
          ctx.fillStyle = 'rgba(2,6,23,0.9)';
          ctx.fillRect(x, y, labelW, 24);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(label, x + 8, y + 17);
        }
        ctx.restore();
      }

      // Draw Start dot
      const startPt = activeMap.project([route.points[0][1], route.points[0][0]]);
      if (
        Number.isFinite(startPt.x) &&
        Number.isFinite(startPt.y) &&
        startPt.x >= -10 &&
        startPt.x <= width + 10 &&
        startPt.y >= -10 &&
        startPt.y <= height + 10
      ) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(startPt.x, startPt.y, 6, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.restore();
      }

      // Draw live runner cursor
      const headPt = activeMap.project([head[1], head[0]]);
      if (Number.isFinite(headPt.x) && Number.isFinite(headPt.y)) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(headPt.x, headPt.y, 11, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#065f46';
        ctx.lineWidth = 3.5;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(headPt.x, headPt.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = routeColor || '#10b981';
        ctx.fill();
        ctx.restore();
      }
    };

    return {
      hasMap: true,
      warnings: [],
      async prepareFrame(progress, view, framing, followSettings, frameSignal) {
        if (disposed) return;
        applySceneState(progress, view, framing, followSettings);
        await waitNextMapRender(activeMap, 120, frameSignal);
      },
      drawPanel(ctx, progress, view, framing, followSettings) {
        if (disposed) return;
        const head = applySceneState(progress, view, framing, followSettings) || route.points[0];
        activeMap.triggerRepaint();
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(activeMap.getCanvas(), 0, 0, width, height);
        drawOverlay(ctx, clamp(progress, 0, 1), head);
      },
      dispose: cleanup,
    };
  } catch (err: any) {
    cleanup();
    if (err?.name === 'AbortError') throw err;
    return null;
  }
}
