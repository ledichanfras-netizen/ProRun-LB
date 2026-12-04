import type * as maplibregl from 'maplibre-gl';
import type { StyleSpecification, LayerSpecification, SourceSpecification } from 'maplibre-gl';
import type { MapDisplayMode } from './socialCardUtils';

export interface SharePaceSegment {
  points: [number, number][];
  color?: string;
}

const TERRARIUM_TILES = [
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
];

const OPENFREEMAP_LIBERTY_URL = 'https://tiles.openfreemap.org/styles/liberty';

let cachedLibertyStyle: StyleSpecification | null = null;
let libertyFetchPromise: Promise<StyleSpecification | null> | null = null;

export function isWebGLSupported(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      canvas.getContext('webgl2') ||
        canvas.getContext('webgl') ||
        canvas.getContext('experimental-webgl')
    );
  } catch {
    return false;
  }
}

async function fetchOpenFreeMapLiberty(signal?: AbortSignal): Promise<StyleSpecification | null> {
  if (cachedLibertyStyle) {
    return JSON.parse(JSON.stringify(cachedLibertyStyle)) as StyleSpecification;
  }
  if (!libertyFetchPromise) {
    libertyFetchPromise = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3800);
      const onOuterAbort = () => controller.abort();
      signal?.addEventListener('abort', onOuterAbort, { once: true });
      try {
        const response = await fetch(OPENFREEMAP_LIBERTY_URL, {
          signal: controller.signal,
          mode: 'cors',
        });
        if (!response.ok) return null;
        const json = (await response.json()) as StyleSpecification;
        if (!json || !json.sources || !Array.isArray(json.layers)) return null;
        cachedLibertyStyle = json;
        return json;
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onOuterAbort);
        libertyFetchPromise = null;
      }
    })();
  }
  const style = await libertyFetchPromise;
  return style ? (JSON.parse(JSON.stringify(style)) as StyleSpecification) : null;
}

function createTerrainSource(): SourceSpecification {
  return {
    type: 'raster-dem',
    tiles: TERRARIUM_TILES,
    tileSize: 256,
    maxzoom: 15,
    encoding: 'terrarium',
    attribution: 'Terrain: Mapzen/AWS',
  };
}

export function buildFallbackStandardStyle(): StyleSpecification {
  return {
    version: 8,
    sources: {
      'carto-voyager': {
        type: 'raster',
        tiles: [
          'https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
          'https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
          'https://c.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
        ],
        tileSize: 256,
        maxzoom: 19,
        attribution: '© Carto · OpenStreetMap',
      },
      'terrain-dem': createTerrainSource(),
    },
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: { 'background-color': '#ece8df' },
      },
      {
        id: 'carto-voyager-layer',
        type: 'raster',
        source: 'carto-voyager',
        paint: {
          'raster-saturation': 0.08,
          'raster-contrast': 0.06,
        },
      },
      {
        id: 'prorun-hillshade',
        type: 'hillshade',
        source: 'terrain-dem',
        paint: {
          'hillshade-exaggeration': 0.35,
          'hillshade-shadow-color': '#334155',
          'hillshade-highlight-color': '#fffbeb',
          'hillshade-accent-color': '#475569',
          'hillshade-illumination-direction': 315,
        },
      },
    ],
    terrain: {
      source: 'terrain-dem',
      exaggeration: 1.45,
    },
    sky: {
      'sky-color': '#78b4e8',
      'horizon-color': '#d8ecfa',
      'fog-color': '#d2e5f5',
      'fog-ground-blend': 0.55,
      'horizon-fog-blend': 0.75,
      'sky-horizon-blend': 0.65,
      'atmosphere-blend': 0.85,
    },
  };
}

function buildSatelliteStyle(): StyleSpecification {
  return {
    version: 8,
    sources: {
      'esri-satellite': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 19,
        attribution: '© Esri · Maxar',
      },
      'carto-labels': {
        type: 'raster',
        tiles: [
          'https://a.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}@2x.png',
          'https://b.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}@2x.png',
        ],
        tileSize: 256,
        maxzoom: 19,
      },
      'terrain-dem': createTerrainSource(),
    },
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: { 'background-color': '#09151c' },
      },
      {
        id: 'esri-satellite-layer',
        type: 'raster',
        source: 'esri-satellite',
        paint: {
          'raster-contrast': 0.08,
          'raster-saturation': 0.1,
          'raster-brightness-min': 0.02,
        },
      },
      {
        id: 'prorun-hillshade',
        type: 'hillshade',
        source: 'terrain-dem',
        paint: {
          'hillshade-exaggeration': 0.3,
          'hillshade-shadow-color': '#020617',
          'hillshade-highlight-color': '#fef3c7',
          'hillshade-accent-color': '#1e293b',
          'hillshade-illumination-direction': 315,
        },
      },
      {
        id: 'carto-labels-layer',
        type: 'raster',
        source: 'carto-labels',
        paint: {
          'raster-opacity': 0.85,
        },
      },
    ],
    terrain: {
      source: 'terrain-dem',
      exaggeration: 1.55,
    },
    sky: {
      'sky-color': '#5fa3de',
      'horizon-color': '#c7e0f4',
      'fog-color': '#bfd6ea',
      'fog-ground-blend': 0.5,
      'horizon-fog-blend': 0.75,
      'sky-horizon-blend': 0.65,
      'atmosphere-blend': 0.85,
    },
  };
}

export async function buildMapLibreStyle(
  mode: MapDisplayMode,
  signal?: AbortSignal
): Promise<StyleSpecification> {
  if (mode === 'satellite') {
    return buildSatelliteStyle();
  }

  const liberty = await fetchOpenFreeMapLiberty(signal);
  if (!liberty) {
    return buildFallbackStandardStyle();
  }

  const style: StyleSpecification = {
    ...liberty,
    sources: {
      ...(liberty.sources || {}),
      'terrain-dem': createTerrainSource(),
    },
    layers: [...(liberty.layers || [])],
    terrain: {
      source: 'terrain-dem',
      exaggeration: 1.45,
    },
    sky: {
      'sky-color': '#78b4e8',
      'horizon-color': '#d8ecfa',
      'fog-color': '#d2e5f5',
      'fog-ground-blend': 0.55,
      'horizon-fog-blend': 0.75,
      'sky-horizon-blend': 0.65,
      'atmosphere-blend': 0.85,
    },
  };

  // Insert subtle 3D terrain hillshade right above landcover/park/water fills and below roads/labels
  const hillshadeLayer: LayerSpecification = {
    id: 'prorun-hillshade',
    type: 'hillshade',
    source: 'terrain-dem',
    paint: {
      'hillshade-exaggeration': 0.3,
      'hillshade-shadow-color': '#475569',
      'hillshade-highlight-color': '#fffdf5',
      'hillshade-accent-color': '#64748b',
      'hillshade-illumination-direction': 315,
    },
  };

  const firstRoadOrBuildingIndex = style.layers.findIndex((layer) => {
    const id = layer.id.toLowerCase();
    return (
      id.includes('road') ||
      id.includes('highway') ||
      id.includes('street') ||
      id.includes('building') ||
      layer.type === 'symbol'
    );
  });

  if (firstRoadOrBuildingIndex >= 0) {
    style.layers.splice(firstRoadOrBuildingIndex, 0, hillshadeLayer);
  } else {
    style.layers.push(hillshadeLayer);
  }

  return style;
}

export const ROUTE_SOURCE_ID = 'prorun-route-src';
export const ROUTE_PROGRESS_SOURCE_ID = 'prorun-route-progress-src';
export const ROUTE_PACE_SOURCE_ID = 'prorun-route-pace-src';
export const ROUTE_ENDPOINTS_SOURCE_ID = 'prorun-route-endpoints-src';

export function pointsToLngLatCoords(points: [number, number][]): [number, number][] {
  return points
    .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180)
    .map(([lat, lng]) => [lng, lat]);
}

export function buildLineGeoJson(coords: [number, number][]): GeoJSON.FeatureCollection {
  if (coords.length < 2) {
    return { type: 'FeatureCollection', features: [] };
  }
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: coords,
        },
      },
    ],
  };
}

export function buildPaceSegmentsGeoJson(segments: SharePaceSegment[]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: segments
      .filter((seg) => seg.color && seg.points.length >= 2)
      .map((seg, idx) => ({
        type: 'Feature' as const,
        properties: { color: seg.color, index: idx },
        geometry: {
          type: 'LineString' as const,
          coordinates: pointsToLngLatCoords(seg.points),
        },
      })),
  };
}

export function buildEndpointsGeoJson(
  points: [number, number][],
  finishColor: string,
  showStart = true,
  showFinish = true
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  if (points.length === 1) {
    features.push({
      type: 'Feature',
      properties: { kind: 'single', color: finishColor },
      geometry: { type: 'Point', coordinates: [points[0][1], points[0][0]] },
    });
  } else if (points.length >= 2) {
    if (showStart) {
      features.push({
        type: 'Feature',
        properties: { kind: 'start', color: '#10b981' },
        geometry: { type: 'Point', coordinates: [points[0][1], points[0][0]] },
      });
    }
    if (showFinish) {
      const last = points[points.length - 1];
      features.push({
        type: 'Feature',
        properties: { kind: 'finish', color: finishColor },
        geometry: { type: 'Point', coordinates: [last[1], last[0]] },
      });
    }
  }
  return { type: 'FeatureCollection', features };
}

export interface UpsertShareRouteOptions {
  points: [number, number][];
  strokeMainColor: string;
  casingColor: string;
  finishColor: string;
  paceSegments?: SharePaceSegment[];
  colorKmPace?: boolean;
  lineWidth?: number;
}

export function upsertShareRouteLayers(
  map: maplibregl.Map,
  options: UpsertShareRouteOptions
): void {
  const {
    points,
    strokeMainColor,
    casingColor,
    finishColor,
    paceSegments = [],
    colorKmPace = false,
    lineWidth = 4.5,
  } = options;

  const coords = pointsToLngLatCoords(points);
  const routeData = buildLineGeoJson(coords);
  const paceData = colorKmPace ? buildPaceSegmentsGeoJson(paceSegments) : buildLineGeoJson([]);
  const endpointsData = buildEndpointsGeoJson(points, finishColor);

  const existingRoute = map.getSource(ROUTE_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
  if (existingRoute) {
    existingRoute.setData(routeData);
  } else {
    map.addSource(ROUTE_SOURCE_ID, { type: 'geojson', data: routeData });
  }

  const existingPace = map.getSource(ROUTE_PACE_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
  if (existingPace) {
    existingPace.setData(paceData);
  } else {
    map.addSource(ROUTE_PACE_SOURCE_ID, { type: 'geojson', data: paceData });
  }

  const existingEndpoints = map.getSource(ROUTE_ENDPOINTS_SOURCE_ID) as
    | maplibregl.GeoJSONSource
    | undefined;
  if (existingEndpoints) {
    existingEndpoints.setData(endpointsData);
  } else {
    map.addSource(ROUTE_ENDPOINTS_SOURCE_ID, { type: 'geojson', data: endpointsData });
  }

  if (!map.getLayer('prorun-route-glow')) {
    map.addLayer({
      id: 'prorun-route-glow',
      type: 'line',
      source: ROUTE_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': casingColor,
        'line-width': lineWidth + 4,
        'line-blur': 2,
        'line-opacity': 0.55,
      },
    });
  } else {
    map.setPaintProperty('prorun-route-glow', 'line-color', casingColor);
    map.setPaintProperty('prorun-route-glow', 'line-width', lineWidth + 4);
  }

  if (!map.getLayer('prorun-route-casing')) {
    map.addLayer({
      id: 'prorun-route-casing',
      type: 'line',
      source: ROUTE_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': casingColor,
        'line-width': lineWidth + 2.5,
        'line-opacity': 0.9,
      },
    });
  } else {
    map.setPaintProperty('prorun-route-casing', 'line-color', casingColor);
    map.setPaintProperty('prorun-route-casing', 'line-width', lineWidth + 2.5);
  }

  if (!map.getLayer('prorun-route-main')) {
    map.addLayer({
      id: 'prorun-route-main',
      type: 'line',
      source: ROUTE_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': strokeMainColor,
        'line-width': lineWidth,
      },
    });
  } else {
    map.setPaintProperty('prorun-route-main', 'line-color', strokeMainColor);
    map.setPaintProperty('prorun-route-main', 'line-width', lineWidth);
  }

  if (!map.getLayer('prorun-route-pace')) {
    map.addLayer({
      id: 'prorun-route-pace',
      type: 'line',
      source: ROUTE_PACE_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['coalesce', ['get', 'color'], strokeMainColor],
        'line-width': lineWidth + 0.5,
      },
    });
  } else {
    map.setPaintProperty('prorun-route-pace', 'line-width', lineWidth + 0.5);
  }

  if (!map.getLayer('prorun-route-endpoints')) {
    map.addLayer({
      id: 'prorun-route-endpoints',
      type: 'circle',
      source: ROUTE_ENDPOINTS_SOURCE_ID,
      paint: {
        'circle-radius': ['case', ['==', ['get', 'kind'], 'single'], 6.5, 5.2],
        'circle-color': ['get', 'color'],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2.2,
      },
    });
  }

  for (const layerId of [
    'prorun-route-glow',
    'prorun-route-casing',
    'prorun-route-main',
    'prorun-route-pace',
    'prorun-route-endpoints',
  ]) {
    if (map.getLayer(layerId)) {
      try {
        map.moveLayer(layerId);
      } catch {}
    }
  }
}

export function getRouteLngLatBounds(points: [number, number][]): [[number, number], [number, number]] | null {
  if (!points.length) return null;
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const [lat, lng] of points) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  if (!Number.isFinite(minLng) || !Number.isFinite(minLat)) return null;
  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}
