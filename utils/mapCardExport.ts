import { formatDuration } from './gpsUtils';
import {
  formatIntervalDuration,
  formatSpeedKmh,
  formatStepDistance,
  type IntervalWorkoutMetricsReport,
} from './intervalMetrics';

export interface MapCardExportOptions {
  elementId: string;
  filename: string;
  aspectRatio: 'story' | 'square' | 'portrait';
  scale?: number;
  title: string;
  athleteName?: string;
  distanceKm: number;
  avgPace: string;
  durationSeconds: number;
  avgHeartRate?: number;
  showHeartRate?: boolean;
  elevationGainMeters?: number | null;
  showElevation?: boolean;
  weatherLabel?: string;
  showWeather?: boolean;
  showLogo?: boolean;
  logoStyle?: 'original' | 'transparent' | string;
  logoUrl?: string;
  showIntervalMetrics?: boolean;
  intervalReport?: IntervalWorkoutMetricsReport | null;
  intervalIncludeRecovery?: boolean;
  triggerDownload?: boolean;
}

export interface MapCardExportResult {
  success: boolean;
  dataUrl?: string;
  blob?: Blob;
}

const FONT_STACK = 'Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

const clampScale = (width: number, height: number, requested: number): number => {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const maxPixels = 12_000_000;
  const maxSide = 4096;
  return Math.max(
    1,
    Math.min(requested, Math.sqrt(maxPixels / (safeW * safeH)), maxSide / safeW, maxSide / safeH)
  );
};

const drawRoundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) => {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
};

const wrapLines = (
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3
): string[] => {
  const trimmed = (text || '').trim();
  if (!trimmed) return [];
  const words = trimmed.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (!current || ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }

  if (current) {
    if (lines.length === maxLines - 1 && words.length > 0) {
      // Append remaining words truncated with ellipsis if needed
      const consumed = lines.join(' ').length;
      const rest = trimmed.slice(consumed).trim();
      let lastLine = rest || current;
      if (ctx.measureText(lastLine).width > maxWidth) {
        while (lastLine.length > 1 && ctx.measureText(`${lastLine}…`).width > maxWidth) {
          lastLine = lastLine.slice(0, -1).trimEnd();
        }
        lastLine = `${lastLine}…`;
      }
      lines.push(lastLine);
    } else {
      lines.push(current);
    }
  }

  return lines.slice(0, maxLines);
};

const loadImageSafe = (src: string, timeoutMs = 2000): Promise<HTMLImageElement | null> =>
  new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    let done = false;
    const finish = (value: HTMLImageElement | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    img.onload = () => finish(img.naturalWidth > 0 ? img : null);
    img.onerror = () => finish(null);
    img.src = src;
  });

const drawCoverImage = (
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement | HTMLImageElement,
  srcW: number,
  srcH: number,
  destW: number,
  destH: number
) => {
  if (srcW <= 0 || srcH <= 0 || destW <= 0 || destH <= 0) return;
  const srcAspect = srcW / srcH;
  const destAspect = destW / destH;
  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;

  if (srcAspect > destAspect) {
    sw = srcH * destAspect;
    sx = (srcW - sw) / 2;
  } else {
    sh = srcW / destAspect;
    sy = (srcH - sh) / 2;
  }
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, destW, destH);
};

const drawKmMarkersFromSvg = (
  ctx: CanvasRenderingContext2D,
  cardEl: HTMLElement,
  cardRect: DOMRect
) => {
  const markerSvg = cardEl.querySelector<SVGSVGElement>(
    'svg[aria-label="Marcações de quilômetro e parciais"]'
  );
  if (!markerSvg) return;

  const svgRect = markerSvg.getBoundingClientRect();
  const vb = markerSvg.viewBox?.baseVal;
  const vbW = vb && vb.width > 0 ? vb.width : svgRect.width || cardRect.width;
  const vbH = vb && vb.height > 0 ? vb.height : svgRect.height || cardRect.height;
  const scaleX = (svgRect.width || cardRect.width) / vbW;
  const scaleY = (svgRect.height || cardRect.height) / vbH;
  const offsetX = svgRect.left - cardRect.left;
  const offsetY = svgRect.top - cardRect.top;

  const groups = Array.from(markerSvg.querySelectorAll('g[transform]'));
  for (const g of groups) {
    const tr = g.getAttribute('transform') || '';
    const match = /translate\(\s*([-\d.]+)[,\s]+([-\d.]+)\s*\)/.exec(tr);
    if (!match) continue;
    const cx = offsetX + Number(match[1]) * scaleX;
    const cy = offsetY + Number(match[2]) * scaleY;
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) continue;

    const texts = Array.from(g.querySelectorAll('text')).map((t) => (t.textContent || '').trim());
    const hasRect = Boolean(g.querySelector('rect'));

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (hasRect && texts.length >= 2) {
      const w = 58 * scaleX;
      const h = 36 * scaleY;
      drawRoundedRect(ctx, cx - w / 2, cy - h / 2, w, h, 10 * scaleX);
      ctx.fillStyle = '#022c22';
      ctx.fill();
      ctx.lineWidth = 1.8 * scaleX;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#a7f3d0';
      ctx.font = `800 ${Math.max(8, 9 * scaleX)}px ${FONT_STACK}`;
      ctx.fillText(texts[0], cx, cy - 6.5 * scaleY);

      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.max(10, 12 * scaleX)}px ${FONT_STACK}`;
      ctx.fillText(texts[1], cx, cy + 7.5 * scaleY);
    } else if (texts.length >= 1) {
      const r = 11 * scaleX;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#064e3b';
      ctx.fill();
      ctx.lineWidth = 2 * scaleX;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.max(9, 10.5 * scaleX)}px ${FONT_STACK}`;
      ctx.fillText(texts[0], cx, cy + 0.5 * scaleY);
    }

    ctx.restore();
  }
};

const drawLegacyTileFallback = async (
  ctx: CanvasRenderingContext2D,
  cardEl: HTMLElement,
  cardRect: DOMRect,
  w: number,
  h: number
): Promise<boolean> => {
  const mapRoot = cardEl.querySelector<HTMLElement>('[data-social-map="true"]');
  if (!mapRoot) return false;

  const mapBg = window.getComputedStyle(mapRoot).backgroundColor || '#09151c';
  ctx.fillStyle = mapBg;
  ctx.fillRect(0, 0, w, h);

  let drewAny = false;
  const imgs = Array.from(mapRoot.querySelectorAll('img'));
  for (const img of imgs) {
    if (!img.complete || img.naturalWidth === 0) continue;
    const r = img.getBoundingClientRect();
    try {
      ctx.drawImage(img, r.left - cardRect.left, r.top - cardRect.top, r.width, r.height);
      drewAny = true;
    } catch {
      // Skip tainted tile image
    }
  }

  // Draw route SVG overlay (excluding KM marker SVG)
  const routeSvgs = Array.from(mapRoot.querySelectorAll<SVGSVGElement>('svg')).filter(
    (s) => s.getAttribute('aria-label') !== 'Marcações de quilômetro e parciais'
  );
  for (const svg of routeSvgs) {
    try {
      const clone = svg.cloneNode(true) as SVGSVGElement;
      if (!clone.getAttribute('xmlns')) {
        clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      }
      const r = svg.getBoundingClientRect();
      const sw = Math.max(1, Math.round(r.width || w));
      const sh = Math.max(1, Math.round(r.height || h));
      clone.setAttribute('width', String(sw));
      clone.setAttribute('height', String(sh));
      const serialized = new XMLSerializer().serializeToString(clone);
      const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serialized)}`;
      const svgImg = await loadImageSafe(url, 1200);
      if (svgImg) {
        ctx.drawImage(svgImg, r.left - cardRect.left, r.top - cardRect.top, sw, sh);
        drewAny = true;
      }
    } catch {
      // Skip SVG draw errors
    }
  }

  return drewAny;
};

const drawLogoElement = async (
  ctx: CanvasRenderingContext2D,
  cardEl: HTMLElement,
  opts: MapCardExportOptions,
  x: number,
  y: number,
  boxSize: number
) => {
  if (!opts.showLogo) return;

  const liveLogoImg = Array.from(cardEl.querySelectorAll('img')).find((img) =>
    (img.alt || '').toLowerCase().includes('prorun')
  );

  let logoImg: HTMLImageElement | null = null;
  if (liveLogoImg && liveLogoImg.complete && liveLogoImg.naturalWidth > 0) {
    logoImg = liveLogoImg;
  } else if (opts.logoUrl) {
    logoImg = await loadImageSafe(opts.logoUrl, 1500);
  } else {
    logoImg = await loadImageSafe('/logo.png?v=11', 1500);
  }

  if (!logoImg) return;

  ctx.save();
  try {
    if (opts.logoStyle === 'original') {
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
      drawRoundedRect(ctx, x, y, boxSize, boxSize, boxSize * 0.25);
      ctx.fillStyle = '#000000';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.stroke();

      const pad = 2;
      const inner = boxSize - pad * 2;
      drawRoundedRect(ctx, x + pad, y + pad, inner, inner, Math.max(4, inner * 0.2));
      ctx.clip();
      ctx.drawImage(logoImg, x + pad, y + pad, inner, inner);
    } else {
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
      ctx.drawImage(logoImg, x, y, boxSize, boxSize);
    }
  } catch {
    // Ignore tainted logo image
  }
  ctx.restore();
};

const drawStandardOverlay = async (
  ctx: CanvasRenderingContext2D,
  cardEl: HTMLElement,
  opts: MapCardExportOptions,
  w: number,
  h: number
) => {
  const padX = 20;
  const padBottom = 20;
  const contentW = w - padX * 2;

  const setTextShadow = () => {
    ctx.shadowColor = 'rgba(0,0,0,0.72)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 1;
  };
  const clearShadow = () => {
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  };

  // Collect metrics for the 2-column grid
  const metrics: Array<{ label: string; value: string; unit?: string; primary?: boolean }> = [
    {
      label: 'Distância',
      value: opts.distanceKm.toFixed(2).replace('.', ','),
      unit: 'km',
      primary: true,
    },
    { label: 'Pace geral', value: opts.avgPace, unit: '/km', primary: true },
    { label: 'Tempo', value: formatDuration(opts.durationSeconds) },
  ];
  if (opts.showHeartRate && opts.avgHeartRate) {
    metrics.push({ label: 'FC média', value: String(opts.avgHeartRate), unit: 'bpm' });
  }
  if (opts.showElevation && opts.elevationGainMeters != null) {
    metrics.push({ label: 'Elevação', value: `${Math.round(opts.elevationGainMeters)} m` });
  }

  const rows = Math.ceil(metrics.length / 2);
  const rowHeight = 38;
  const rowGap = 8;
  const gridH = rows * rowHeight + Math.max(0, rows - 1) * rowGap;

  // Measure title lines
  ctx.font = `italic 900 18px ${FONT_STACK}`;
  const titleLines = wrapLines(ctx, opts.title || 'Treino ProRun LB', contentW, 3);
  const titleLineH = 22;
  const titleBlockH = titleLines.length * titleLineH;

  const hasWeather = Boolean(opts.showWeather && opts.weatherLabel);
  const weatherH = hasWeather ? 15 : 0;
  const logoSize = opts.showLogo ? 44 : 0;

  // Build bottom-up Y cursor
  let y = h - padBottom;

  // Attribution
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  setTextShadow();
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = `500 7px ${FONT_STACK}`;
  ctx.fillText('Mapa 3D: OpenFreeMap · Esri · AWS Terrain', padX, y);
  y -= 16;

  // Athlete Name
  if (opts.athleteName) {
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 9px ${FONT_STACK}`;
    ctx.fillText(opts.athleteName.toUpperCase(), padX, y);
    y -= 20;
  }

  // Metrics Grid
  const gridTop = y - gridH;
  const colGap = 12;
  const colW = (contentW - colGap) / 2;

  metrics.forEach((m, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const mx = padX + col * (colW + colGap);
    const my = gridTop + row * (rowHeight + rowGap);

    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = `500 10px ${FONT_STACK}`;
    ctx.fillText(m.label, mx, my);

    const valSize = m.primary ? 20 : 18;
    ctx.fillStyle = '#ffffff';
    ctx.font = `italic 900 ${valSize}px ${FONT_STACK}`;
    ctx.fillText(m.value, mx, my + 13);

    if (m.unit) {
      const valW = ctx.measureText(m.value).width;
      ctx.font = `italic 900 12px ${FONT_STACK}`;
      ctx.fillText(m.unit, mx + valW + 4, my + (m.primary ? 19 : 17));
    }
  });

  y = gridTop - 12;

  // Weather label
  if (hasWeather && opts.weatherLabel) {
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#fde68a';
    ctx.font = `700 10px ${FONT_STACK}`;
    ctx.fillText(opts.weatherLabel, padX, y);
    y -= weatherH;
  }

  // Title
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = '#ffffff';
  ctx.font = `italic 900 18px ${FONT_STACK}`;
  for (let i = titleLines.length - 1; i >= 0; i--) {
    ctx.fillText(titleLines[i], padX, y);
    y -= titleLineH;
  }

  // Logo
  clearShadow();
  if (opts.showLogo) {
    await drawLogoElement(ctx, cardEl, opts, padX, y - logoSize - 8, logoSize);
  }
};

const drawIntervalOverlay = async (
  ctx: CanvasRenderingContext2D,
  cardEl: HTMLElement,
  opts: MapCardExportOptions,
  w: number,
  h: number
) => {
  const report = opts.intervalReport!;
  const useRecovery = Boolean(opts.intervalIncludeRecovery && report.hasRecoveries);
  const summary = useRecovery ? report.withRecovery : report.withoutRecovery;
  const fastestRep = report.withoutRecovery.fastestRepNumber;
  const pairs = report.pairs || [];

  const padX = 14;
  const padBottom = 14;
  const contentW = w - padX * 2;
  const useTwoCols = opts.aspectRatio === 'square' || pairs.length > 4;
  const maxVisible = !useTwoCols
    ? 4
    : opts.aspectRatio === 'story'
    ? useRecovery
      ? 6
      : 8
    : 4;
  const visiblePairs = pairs.slice(0, maxVisible);
  const hiddenCount = Math.max(0, pairs.length - visiblePairs.length);

  // Measure panel height
  const panelPad = 8;
  const headerH = 34;
  const colHeaderH = useTwoCols ? 0 : 12;
  const itemH = useRecovery ? 34 : 26;
  const itemGap = 4;
  const gridRows = useTwoCols ? Math.ceil(visiblePairs.length / 2) : visiblePairs.length;
  const hiddenH = hiddenCount > 0 ? 14 : 0;
  const panelH =
    panelPad * 2 +
    headerH +
    6 +
    colHeaderH +
    gridRows * itemH +
    Math.max(0, gridRows - 1) * itemGap +
    hiddenH;

  let y = h - padBottom;

  // Footer line
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.72)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1;
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 8px ${FONT_STACK}`;
  const footerLeft = [opts.athleteName || 'ProRun LB', opts.showWeather && opts.weatherLabel ? opts.weatherLabel : '']
    .filter(Boolean)
    .join(' · ')
    .toUpperCase();
  ctx.fillText(footerLeft, padX, y);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = `500 6.5px ${FONT_STACK}`;
  ctx.fillText('Mapa 3D: OpenFreeMap · Esri · AWS', w - padX, y);
  ctx.restore();

  y -= 16;

  // Interval Panel
  const panelTop = y - panelH;
  ctx.save();
  drawRoundedRect(ctx, padX, panelTop, contentW, panelH, 14);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.58)';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.stroke();

  // Panel Header
  const innerX = padX + panelPad;
  const innerW = contentW - panelPad * 2;
  let py = panelTop + panelPad;

  drawRoundedRect(ctx, innerX, py, 56, 14, 4);
  ctx.fillStyle = '#10b981';
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#022c22';
  ctx.font = `900 7.5px ${FONT_STACK}`;
  ctx.fillText(`TIROS (${report.intervals.length}x)`, innerX + 28, py + 7.5);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#cbd5e1';
  ctx.font = `700 7.5px ${FONT_STACK}`;
  ctx.fillText(useRecovery ? 'COM REC.' : 'SÓ TIROS', innerX + 61, py + 7.5);

  ctx.textBaseline = 'top';
  const summarySub = [
    formatIntervalDuration(summary.totalDurationSeconds),
    formatStepDistance(summary.totalDistanceMeters),
    summary.avgSpeedKmh ? formatSpeedKmh(summary.avgSpeedKmh) : '',
  ]
    .filter(Boolean)
    .join(' · ');
  ctx.fillStyle = '#cbd5e1';
  ctx.font = `700 7.5px ${FONT_STACK}`;
  ctx.fillText(summarySub, innerX, py + 19);

  // Pace médio on right
  ctx.textAlign = 'right';
  ctx.fillStyle = '#cbd5e1';
  ctx.font = `900 6.5px ${FONT_STACK}`;
  ctx.fillText('PACE MÉDIO', innerX + innerW, py + 1);
  ctx.fillStyle = '#34d399';
  ctx.font = `italic 900 13px ${FONT_STACK}`;
  const avgPaceText = `${summary.avgPace}/km`;
  ctx.fillText(avgPaceText, innerX + innerW, py + 11);

  py += headerH;
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.moveTo(innerX, py);
  ctx.lineTo(innerX + innerW, py);
  ctx.stroke();
  py += 6;

  if (colHeaderH > 0) {
    ctx.fillStyle = '#cbd5e1';
    ctx.font = `900 6.5px ${FONT_STACK}`;
    ctx.textAlign = 'left';
    ctx.fillText('TIRO / DIST.', innerX + 4, py);
    ctx.textAlign = 'right';
    ctx.fillText('PARCIAL', innerX + innerW - 50, py);
    ctx.fillText('RITMO', innerX + innerW - 4, py);
    py += colHeaderH;
  }

  const colGap = 4;
  const colW = useTwoCols ? (innerW - colGap) / 2 : innerW;

  visiblePairs.forEach((pair, idx) => {
    const col = useTwoCols ? idx % 2 : 0;
    const row = useTwoCols ? Math.floor(idx / 2) : idx;
    const rx = innerX + col * (colW + colGap);
    const ry = py + row * (itemH + itemGap);
    const isBest = pair.repNumber === fastestRep;

    drawRoundedRect(ctx, rx, ry, colW, itemH, 8);
    ctx.fillStyle = isBest ? 'rgba(16, 185, 129, 0.28)' : 'rgba(15, 23, 42, 0.56)';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = isBest ? 'rgba(52, 211, 153, 0.6)' : 'rgba(255, 255, 255, 0.16)';
    ctx.stroke();

    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 8.5px ${FONT_STACK}`;
    ctx.fillText(`Tiro ${pair.repNumber}${isBest ? ' ★' : ''}`, rx + 6, ry + 4);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = `700 7px ${FONT_STACK}`;
    const distLine =
      formatStepDistance(pair.interval.distanceMeters) +
      (opts.showHeartRate && pair.interval.avgHeartRate ? ` · ♥${pair.interval.avgHeartRate}` : '');
    ctx.fillText(distLine, rx + 6, ry + 15);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 8.5px ${FONT_STACK}`;
    ctx.fillText(formatIntervalDuration(pair.interval.durationSeconds), rx + colW - 6, ry + 4);

    ctx.fillStyle = isBest ? '#34d399' : '#fbbf24';
    ctx.font = `italic 900 8px ${FONT_STACK}`;
    ctx.fillText(`${pair.interval.pace}/km`, rx + colW - 6, ry + 14.5);

    if (useRecovery && pair.recovery) {
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(203,213,225,0.85)';
      ctx.font = `600 6.5px ${FONT_STACK}`;
      ctx.fillText(
        `Rec. ${formatStepDistance(pair.recovery.distanceMeters)} · ${formatIntervalDuration(pair.recovery.durationSeconds)}`,
        rx + 6,
        ry + 24.5
      );
    }
  });

  if (hiddenCount > 0) {
    const hY = py + gridRows * itemH + Math.max(0, gridRows - 1) * itemGap + 3;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#cbd5e1';
    ctx.font = `700 7px ${FONT_STACK}`;
    ctx.fillText(`+ ${hiddenCount} tiro${hiddenCount > 1 ? 's' : ''} no treino`, innerX + innerW / 2, hY);
  }
  ctx.restore();

  // Top Header Row above Panel
  const headY = panelTop - 20;
  if (opts.showLogo) {
    await drawLogoElement(ctx, cardEl, opts, padX, headY - 12, 26);
  }
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.72)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = `italic 900 12.5px ${FONT_STACK}`;
  const titleX = opts.showLogo ? padX + 34 : padX;
  const rightSummary = `${opts.distanceKm.toFixed(2).replace('.', ',')} km · ${formatDuration(opts.durationSeconds)}`;
  ctx.font = `900 9px ${FONT_STACK}`;
  const rightW = ctx.measureText(rightSummary).width;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#6ee7b7';
  ctx.fillText(rightSummary, w - padX, headY);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = `italic 900 12.5px ${FONT_STACK}`;
  const maxTitleW = Math.max(40, w - padX - titleX - rightW - 10);
  const tLines = wrapLines(ctx, opts.title || 'Treino de Tiros', maxTitleW, 1);
  ctx.fillText(tLines[0] || opts.title, titleX, headY);
  ctx.restore();
};

const downloadBlob = (blob: Blob, dataUrl: string, filename: string) => {
  const cleanFilename = filename.replace(/\.[^/.]+$/, '').replace(/[^\w\s-]/gi, '_');
  const link = document.createElement('a');
  link.download = `${cleanFilename}.png`;
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const objectUrl = URL.createObjectURL(blob);
    link.href = objectUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // Ignore revoke errors
      }
    }, 10000);
    return;
  }
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

/**
 * Direct 2D Canvas compositor for the WorkoutShareModal Map card.
 * Bypasses html2canvas / foreignObject completely so mobile Chrome never exports a blank/dark image.
 */
export const exportMapCardDirect = async (
  options: MapCardExportOptions
): Promise<MapCardExportResult> => {
  const cardEl = document.getElementById(options.elementId);
  if (!cardEl) return { success: false };

  const cardRect = cardEl.getBoundingClientRect();
  const w = Math.max(1, Math.round(cardRect.width || cardEl.offsetWidth || 250));
  const h = Math.max(1, Math.round(cardRect.height || cardEl.offsetHeight || 444));
  const effectiveScale = clampScale(w, h, options.scale ?? 3);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = Math.round(w * effectiveScale);
  outCanvas.height = Math.round(h * effectiveScale);
  const ctx = outCanvas.getContext('2d');
  if (!ctx) return { success: false };

  ctx.scale(effectiveScale, effectiveScale);

  // 1. Base background
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, w, h);

  // 2. Map layer (WebGL MapLibre canvas direct draw, or legacy tiles/SVG fallback)
  let drewMap = false;
  const mapCanvas = cardEl.querySelector<HTMLCanvasElement>('canvas[data-maplibre-canvas="true"]');
  if (mapCanvas && mapCanvas.width > 0 && mapCanvas.height > 0) {
    try {
      drawCoverImage(ctx, mapCanvas, mapCanvas.width, mapCanvas.height, w, h);
      drewMap = true;
    } catch (err) {
      console.warn('Direct drawImage from MapLibre canvas failed:', err);
    }
  }

  if (!drewMap) {
    drewMap = await drawLegacyTileFallback(ctx, cardEl, cardRect, w, h);
  }

  // If neither direct WebGL draw nor legacy tile fallback succeeded, abort so caller can fallback
  if (!drewMap && mapCanvas) {
    return { success: false };
  }

  // 3. Projected KM & Pace badges
  drawKmMarkersFromSvg(ctx, cardEl, cardRect);

  // 4. Bottom dark gradient scrim matching WorkoutShareModal.tsx
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (options.showIntervalMetrics && options.intervalReport) {
    grad.addColorStop(0, 'rgba(0,0,0,0.15)');
    grad.addColorStop(0.24, 'rgba(0,0,0,0)');
    grad.addColorStop(0.45, 'rgba(0,0,0,0.45)');
    grad.addColorStop(1, 'rgba(0,0,0,0.92)');
  } else {
    grad.addColorStop(0, 'rgba(0,0,0,0.15)');
    grad.addColorStop(0.28, 'rgba(0,0,0,0)');
    grad.addColorStop(0.43, 'rgba(0,0,0,0.12)');
    grad.addColorStop(1, 'rgba(0,0,0,0.85)');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // 5. Text, logo, and metrics overlay
  if (options.showIntervalMetrics && options.intervalReport) {
    await drawIntervalOverlay(ctx, cardEl, options, w, h);
  } else {
    await drawStandardOverlay(ctx, cardEl, options, w, h);
  }

  // 6. Encode PNG
  try {
    const dataUrl = outCanvas.toDataURL('image/png');
    if (!dataUrl || dataUrl.length < 500) return { success: false };

    const blob: Blob = await new Promise((resolve, reject) => {
      outCanvas.toBlob((b) => {
        if (b) resolve(b);
        else reject(new Error('toBlob returned null'));
      }, 'image/png');
    });

    if (options.triggerDownload !== false) {
      downloadBlob(blob, dataUrl, options.filename);
    }

    return { success: true, dataUrl, blob };
  } catch (err) {
    console.warn('Direct map card export failed to encode PNG:', err);
    return { success: false };
  }
};
