import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

let workerConfigured = false;

/**
 * Garante que o WebWorker do MapLibre GL v6 aponte para a URL servida pelo Vite
 * (tanto em desenvolvimento quanto no build de produção), evitando 404 que impede
 * o carregamento de fontes GeoJSON, tiles vetoriais e terreno 3D.
 */
export function ensureMapLibreWorker(): void {
  if (workerConfigured || typeof window === 'undefined') return;
  try {
    if (typeof maplibreWorkerUrl === 'string' && maplibreWorkerUrl.length > 0) {
      maplibregl.setWorkerUrl(maplibreWorkerUrl);
      workerConfigured = true;
    }
  } catch {
    // Silencioso; o listener de erro do MapLibre aciona o fallback caso Worker não esteja disponível
  }
}
