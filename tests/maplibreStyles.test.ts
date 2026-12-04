import test from 'node:test';
import assert from 'node:assert/strict';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import {
  buildEndpointsGeoJson,
  buildFallbackStandardStyle,
  buildLineGeoJson,
  buildMapLibreStyle,
  buildPaceSegmentsGeoJson,
  getRouteLngLatBounds,
  isWebGLSupported,
  pointsToLngLatCoords,
} from '../utils/maplibreStyles';

test('isWebGLSupported handles server/node environment safely', () => {
  assert.equal(isWebGLSupported(), false);
});

test('buildMapLibreStyle & buildFallbackStandardStyle pass official MapLibre style-spec validation', async () => {
  const satellite = await buildMapLibreStyle('satellite');
  assert.equal(satellite.version, 8);
  assert.ok(satellite.sources['terrain-dem']);
  assert.equal((satellite.sources['terrain-dem'] as any).encoding, 'terrarium');
  assert.ok(satellite.sources['esri-satellite']);
  assert.ok(satellite.sources['carto-labels']);
  assert.equal(satellite.terrain?.source, 'terrain-dem');
  assert.ok((satellite.terrain?.exaggeration ?? 0) > 1);
  assert.ok(satellite.sky?.['sky-color']);
  assert.ok(satellite.layers.some((l) => l.id === 'prorun-hillshade' && l.type === 'hillshade'));
  assert.deepEqual(validateStyleMin(satellite), []);

  const fallbackStd = buildFallbackStandardStyle();
  assert.deepEqual(validateStyleMin(fallbackStd), []);

  const standard = await buildMapLibreStyle('standard');
  assert.deepEqual(validateStyleMin(standard), []);
});

test('GeoJSON route helpers convert [lat, lng] to [lng, lat], sanitize invalid coords, and avoid mutation', () => {
  const points: [number, number][] = [
    [-23.5874, -46.6576],
    [-23.5841, -46.6542],
  ];
  const snapshot = JSON.stringify(points);
  const coords = pointsToLngLatCoords([...points, [NaN, -46.6] as [number, number]]);
  assert.deepEqual(coords, [
    [-46.6576, -23.5874],
    [-46.6542, -23.5841],
  ]);

  const line = buildLineGeoJson(coords);
  assert.equal(line.features.length, 1);
  assert.equal(line.features[0].geometry.type, 'LineString');

  const bounds = getRouteLngLatBounds(points);
  assert.deepEqual(bounds, [
    [-46.6576, -23.5874],
    [-46.6542, -23.5841],
  ]);

  const endpoints = buildEndpointsGeoJson(points, '#fc4c02');
  assert.equal(endpoints.features.length, 2);
  assert.equal((endpoints.features[0].properties as any).kind, 'start');
  assert.equal((endpoints.features[1].properties as any).kind, 'finish');

  const pace = buildPaceSegmentsGeoJson([
    { points, color: '#10b981', km: 1, pace: '4:30' } as any,
  ]);
  assert.equal(pace.features.length, 1);
  assert.equal((pace.features[0].properties as any).color, '#10b981');
  assert.equal(JSON.stringify(points), snapshot);
});
