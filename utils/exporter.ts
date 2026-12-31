import html2canvas from 'html2canvas';
import { toJpeg, toPng, toBlob } from 'html-to-image';

export interface ExportImageOptions {
  format?: 'png' | 'jpeg';
  transparent?: boolean;
  scale?: number;
  backgroundColor?: string;
}

const UNSUPPORTED_COLOR_FN_RE = /\b(oklch|oklab|lab|lch|color-mix|color)\s*\(/i;
const GRADIENT_COLORSPACE_RE =
  /(?:\s+in\s+(?:oklab|oklch|lab|lch|srgb|srgb-linear|display-p3|a98-rgb|prophoto-rgb|rec2020)(?:\s+(?:shorter|longer|increasing|decreasing)\s+hue)?)|\(\s*in\s+(?:oklab|oklch|lab|lch|srgb|srgb-linear|display-p3|a98-rgb|prophoto-rgb|rec2020)(?:\s+(?:shorter|longer|increasing|decreasing)\s+hue)?\s*,\s*/gi;

export const stripUnsupportedGradientColorSpace = (value: string): string => {
  if (!value || !/\bin\s+/i.test(value)) return value;
  return value.replace(GRADIENT_COLORSPACE_RE, (match) => (match.startsWith('(') ? '(' : ''));
};

const createColorNormalizer = () => {
  const cache = new Map<string, string>();
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  const toRgba = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) return raw;
    const cached = cache.get(trimmed);
    if (cached !== undefined) return cached;
    if (!UNSUPPORTED_COLOR_FN_RE.test(trimmed)) {
      cache.set(trimmed, trimmed);
      return trimmed;
    }
    if (!ctx) return 'rgba(0, 0, 0, 0)';
    try {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = 'rgba(0, 0, 0, 0)';
      ctx.fillStyle = trimmed;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      const alpha = Math.round((a / 255) * 1000) / 1000;
      const normalized = alpha >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
      cache.set(trimmed, normalized);
      return normalized;
    } catch {
      cache.set(trimmed, 'rgba(0, 0, 0, 0)');
      return 'rgba(0, 0, 0, 0)';
    }
  };

  const replaceUnsupportedColorFns = (value: string): string => {
    if (!value) return value;
    let out = '';
    if (!UNSUPPORTED_COLOR_FN_RE.test(value)) {
      out = value;
    } else {
      let i = 0;
      while (i < value.length) {
        const slice = value.slice(i);
        const match = slice.match(UNSUPPORTED_COLOR_FN_RE);
        if (!match || match.index === undefined) {
          out += slice;
          break;
        }
        const start = i + match.index;
        out += value.slice(i, start);
        const openIdx = start + match[0].length - 1;
        let depth = 0;
        let end = openIdx;
        while (end < value.length) {
          if (value[end] === '(') depth++;
          else if (value[end] === ')') {
            depth--;
            if (depth === 0) break;
          }
          end++;
        }
        if (depth !== 0) {
          out += slice.slice(match.index);
          break;
        }
        const fnExpr = value.slice(start, end + 1);
        out += toRgba(fnExpr);
        i = end + 1;
      }
    }
    return stripUnsupportedGradientColorSpace(out);
  };

  return { toRgba, replaceUnsupportedColorFns };
};

const INLINED_STYLE_PROPS: readonly string[] = [
  'display',
  'visibility',
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'zIndex',
  'boxSizing',
  'width',
  'minWidth',
  'maxWidth',
  'height',
  'minHeight',
  'maxHeight',
  'marginTop',
  'marginRight',
  'marginBottom',
  'marginLeft',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'flexDirection',
  'flexWrap',
  'flexGrow',
  'flexShrink',
  'flexBasis',
  'alignItems',
  'alignSelf',
  'justifyContent',
  'justifyItems',
  'gap',
  'rowGap',
  'columnGap',
  'backgroundColor',
  'backgroundImage',
  'backgroundSize',
  'backgroundPosition',
  'backgroundRepeat',
  'color',
  'opacity',
  'overflow',
  'overflowX',
  'overflowY',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'borderTopStyle',
  'borderRightStyle',
  'borderBottomStyle',
  'borderLeftStyle',
  'borderTopColor',
  'borderRightColor',
  'borderBottomColor',
  'borderLeftColor',
  'borderTopLeftRadius',
  'borderTopRightRadius',
  'borderBottomRightRadius',
  'borderBottomLeftRadius',
  'boxShadow',
  'textShadow',
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'lineHeight',
  'letterSpacing',
  'textAlign',
  'textTransform',
  'textDecoration',
  'whiteSpace',
  'wordBreak',
  'overflowWrap',
  'verticalAlign',
  'objectFit',
  'objectPosition',
  'transform',
  'transformOrigin',
  'filter',
  'borderCollapse',
  'borderSpacing',
  'tableLayout',
];

const SVG_STYLE_PROPS: readonly string[] = [
  'display',
  'visibility',
  'opacity',
  'color',
  'fill',
  'stroke',
  'strokeWidth',
  'strokeLinecap',
  'strokeLinejoin',
  'strokeDasharray',
  'strokeDashoffset',
  'strokeOpacity',
  'fillOpacity',
  'fontFamily',
  'fontSize',
  'fontWeight',
  'textAnchor',
  'dominantBaseline',
  'transform',
  'transformOrigin',
  'filter',
];

const SVG_ROOT_BOX_PROPS: readonly string[] = [
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'zIndex',
  'width',
  'height',
  'minWidth',
  'minHeight',
  'maxWidth',
  'maxHeight',
  'marginTop',
  'marginRight',
  'marginBottom',
  'marginLeft',
  'overflow',
  'flexShrink',
  'alignSelf',
];

const COLOR_STYLE_PROPS = new Set([
  'backgroundColor',
  'color',
  'borderTopColor',
  'borderRightColor',
  'borderBottomColor',
  'borderLeftColor',
  'fill',
  'stroke',
]);

const COMPLEX_COLOR_STYLE_PROPS = new Set(['backgroundImage', 'boxShadow', 'textShadow']);

const parseObjectPositionFraction = (value: string | undefined, fallback = 0.5): number => {
  if (!value) return fallback;
  const lower = value.toLowerCase();
  if (lower === 'left' || lower === 'top') return 0;
  if (lower === 'right' || lower === 'bottom') return 1;
  if (lower === 'center') return 0.5;
  const pct = /^(-?\d+(?:\.\d+)?)%$/.exec(lower);
  if (pct) return Math.min(1, Math.max(0, Number(pct[1]) / 100));
  return fallback;
};

/**
 * html2canvas v1.4.x ignores CSS `object-fit: cover` and CSS `filter` (brightness/blur) on <img>.
 * Bake those images into exact cover-cropped data URLs when canvas readback is permitted.
 */
const bakeImageForClone = (
  liveImg: HTMLImageElement,
  clonedImg: HTMLImageElement,
  cs: CSSStyleDeclaration,
  scale: number
) => {
  if (!liveImg.complete || liveImg.naturalWidth === 0 || liveImg.naturalHeight === 0) return;
  const isCover = cs.objectFit === 'cover';
  const hasFilter = Boolean(cs.filter && cs.filter !== 'none');
  if (!isCover && !hasFilter) return;

  const rect = liveImg.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;

  const maxSide = 1280;
  const rawW = rect.width * Math.min(scale, 3);
  const rawH = rect.height * Math.min(scale, 3);
  const fitRatio = Math.min(1, maxSide / Math.max(rawW, rawH));
  const targetW = Math.max(1, Math.round(rawW * fitRatio));
  const targetH = Math.max(1, Math.round(rawH * fitRatio));

  try {
    const offscreen = document.createElement('canvas');
    offscreen.width = targetW;
    offscreen.height = targetH;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return;

    if (hasFilter && 'filter' in ctx) {
      ctx.filter = cs.filter;
    }

    const srcW = liveImg.naturalWidth;
    const srcH = liveImg.naturalHeight;
    if (isCover) {
      const imgAspect = srcW / srcH;
      const boxAspect = targetW / targetH;
      let sx = 0;
      let sy = 0;
      let sw = srcW;
      let sh = srcH;
      const posParts = (cs.objectPosition || '50% 50%').trim().split(/\s+/);
      const fx = parseObjectPositionFraction(posParts[0], 0.5);
      const fy = parseObjectPositionFraction(posParts[1] ?? posParts[0], 0.5);

      if (imgAspect > boxAspect) {
        sw = srcH * boxAspect;
        sx = (srcW - sw) * fx;
      } else {
        sh = srcW / boxAspect;
        sy = (srcH - sh) * fy;
      }
      ctx.drawImage(liveImg, sx, sy, sw, sh, 0, 0, targetW, targetH);
    } else {
      ctx.drawImage(liveImg, 0, 0, targetW, targetH);
    }

    const baked = offscreen.toDataURL('image/png');
    if (baked && baked.length > 100) {
      clonedImg.src = baked;
      clonedImg.removeAttribute('crossorigin');
      clonedImg.style.objectFit = 'fill';
      clonedImg.style.filter = 'none';
    }
  } catch {
    // Tainted cross-origin image: fall back gracefully without breaking export
  }
};

interface PrepareCloneOptions {
  isolateInBody?: boolean;
  lockHeight?: boolean;
  backgroundColor?: string;
  scale?: number;
}

const prepareCloneForHtml2Canvas = (
  liveRoot: HTMLElement,
  clonedDoc: Document,
  clonedRoot: HTMLElement,
  options: PrepareCloneOptions = {}
) => {
  const { isolateInBody = false, lockHeight = false, backgroundColor = '#ffffff', scale = 2 } = options;
  const { toRgba, replaceUnsupportedColorFns } = createColorNormalizer();
  const rootRect = liveRoot.getBoundingClientRect();

  // Pair live and cloned elements BEFORE stripping stylesheets
  const liveNodes: Element[] = [liveRoot, ...Array.from(liveRoot.querySelectorAll('*'))];
  const clonedNodes: Element[] = [clonedRoot, ...Array.from(clonedRoot.querySelectorAll('*'))];
  const count = Math.min(liveNodes.length, clonedNodes.length);

  for (let i = 0; i < count; i++) {
    const liveEl = liveNodes[i];
    const clonedEl = clonedNodes[i] as HTMLElement | SVGElement;
    const cs = window.getComputedStyle(liveEl);
    const targetStyle = clonedEl.style as unknown as Record<string, string>;
    const isSvg = liveEl instanceof SVGElement;

    if (isSvg) {
      const tag = liveEl.tagName.toLowerCase();
      const props = tag === 'svg' ? [...SVG_ROOT_BOX_PROPS, ...SVG_STYLE_PROPS] : SVG_STYLE_PROPS;
      for (const prop of props) {
        let val = (cs as unknown as Record<string, string>)[prop];
        if (!val) continue;
        if (COLOR_STYLE_PROPS.has(prop)) {
          val = toRgba(val);
        }
        targetStyle[prop] = val;
      }
    } else {
      for (const prop of INLINED_STYLE_PROPS) {
        let val = (cs as unknown as Record<string, string>)[prop];
        if (!val) continue;
        if (COLOR_STYLE_PROPS.has(prop)) {
          val = toRgba(val);
        } else if (COMPLEX_COLOR_STYLE_PROPS.has(prop)) {
          val = replaceUnsupportedColorFns(val);
        }
        targetStyle[prop] = val;
      }

      if (liveEl instanceof HTMLImageElement && clonedEl instanceof HTMLImageElement) {
        bakeImageForClone(liveEl, clonedEl, cs, scale);
      }
    }

    clonedEl.style.transition = 'none';
    clonedEl.style.animation = 'none';
  }

  // Convert CSS Grid containers to exact pixel-positioned blocks because html2canvas 1.4.x
  // struggles with Tailwind grid-cols-* / col-span-* tracks.
  for (let i = 0; i < count; i++) {
    const liveEl = liveNodes[i];
    const clonedEl = clonedNodes[i];
    if (!(liveEl instanceof HTMLElement) || !(clonedEl instanceof HTMLElement)) continue;
    const cs = window.getComputedStyle(liveEl);
    if (cs.display !== 'grid' && cs.display !== 'inline-grid') continue;

    const parentRect = liveEl.getBoundingClientRect();
    if (parentRect.width === 0 || parentRect.height === 0) continue;
    const borderLeft = parseFloat(cs.borderLeftWidth) || 0;
    const borderTop = parseFloat(cs.borderTopWidth) || 0;

    clonedEl.style.display = 'block';
    clonedEl.style.position = 'relative';
    clonedEl.style.width = `${parentRect.width}px`;
    clonedEl.style.height = `${parentRect.height}px`;
    clonedEl.style.boxSizing = 'border-box';

    const liveChildren = Array.from(liveEl.children) as HTMLElement[];
    const clonedChildren = Array.from(clonedEl.children) as HTMLElement[];
    const childCount = Math.min(liveChildren.length, clonedChildren.length);
    for (let c = 0; c < childCount; c++) {
      const lChild = liveChildren[c];
      const cChild = clonedChildren[c];
      const lChildCs = window.getComputedStyle(lChild);
      if (lChildCs.display === 'none') continue;
      const rect = lChild.getBoundingClientRect();
      cChild.style.position = 'absolute';
      cChild.style.left = `${rect.left - parentRect.left - borderLeft}px`;
      cChild.style.top = `${rect.top - parentRect.top - borderTop}px`;
      cChild.style.width = `${rect.width}px`;
      cChild.style.height = `${rect.height}px`;
      cChild.style.margin = '0';
      cChild.style.boxSizing = 'border-box';
    }
  }

  // Keep `position: relative` (NEVER `static`) so `position: absolute; inset: 0` layers
  // (background photos, dim overlays, gradients, maps) remain anchored inside clonedRoot.
  clonedRoot.style.visibility = 'visible';
  clonedRoot.style.opacity = '1';
  clonedRoot.style.position = 'relative';
  clonedRoot.style.left = 'auto';
  clonedRoot.style.top = 'auto';
  clonedRoot.style.right = 'auto';
  clonedRoot.style.bottom = 'auto';
  clonedRoot.style.margin = '0';
  clonedRoot.style.transform = 'none';
  if (rootRect.width > 0) {
    clonedRoot.style.width = `${rootRect.width}px`;
  }
  if (lockHeight && rootRect.height > 0) {
    clonedRoot.style.height = `${rootRect.height}px`;
  }

  // Remove Tailwind v4 stylesheets/links from the clone so html2canvas never parses oklch()/color-mix()/@layer/in oklab
  clonedDoc.querySelectorAll('style, link[rel="stylesheet"]').forEach((node) => {
    node.parentNode?.removeChild(node);
  });

  if (isolateInBody) {
    // Detach modal backdrops (fixed inset-0 bg-slate-950/90), hidden portals, and siblings
    // so nothing can clip or paint black over the exported card.
    while (clonedDoc.body.firstChild) {
      clonedDoc.body.removeChild(clonedDoc.body.firstChild);
    }
    clonedDoc.body.appendChild(clonedRoot);
  } else {
    let anc = clonedRoot.parentElement;
    while (anc && anc !== clonedDoc.documentElement) {
      anc.style.visibility = 'visible';
      anc.style.opacity = '1';
      anc.style.display = 'block';
      anc.style.position = 'static';
      anc.style.transform = 'none';
      anc.style.overflow = 'visible';
      anc.style.backgroundColor = 'transparent';
      anc.style.padding = '0';
      anc.style.margin = '0';
      anc = anc.parentElement;
    }
  }

  clonedDoc.documentElement.style.backgroundColor = backgroundColor;
  clonedDoc.documentElement.style.margin = '0';
  clonedDoc.documentElement.style.padding = '0';
  clonedDoc.body.style.backgroundColor = backgroundColor;
  clonedDoc.body.style.margin = '0';
  clonedDoc.body.style.padding = '0';
};

const clampExportScale = (width: number, height: number, requestedScale: number): number => {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const maxPixels = 12_000_000;
  const maxSide = 4096;
  const byArea = Math.sqrt(maxPixels / (safeW * safeH));
  const bySide = Math.min(maxSide / safeW, maxSide / safeH);
  return Math.max(1, Math.min(requestedScale, byArea, bySide));
};

/**
 * Exporta um elemento HTML para Imagem PNG/JPEG de Alta Definição com suporte a transparência.
 */
export const exportElementAsImage = async (
  elementId: string, 
  filename: string,
  options: ExportImageOptions = {}
): Promise<{ success: boolean; dataUrl?: string; blob?: Blob }> => {
  const { format = 'png', transparent = false, scale = 2, backgroundColor } = options;
  let element = document.getElementById(elementId);
  
  if (!element) {
    console.error(`ERRO: Elemento '${elementId}' não encontrado.`);
    return { success: false };
  }

  // Pré-carrega todas as imagens (tiles do mapa, fotos e logos)
  const images = Array.from(element.querySelectorAll('img'));
  await Promise.all(
    images.map(img => {
      if (img.complete && img.naturalWidth !== 0) return Promise.resolve();
      return new Promise((resolve) => {
        img.onload = resolve;
        img.onerror = resolve;
        setTimeout(resolve, 2500);
      });
    })
  );

  await new Promise(resolve => setTimeout(resolve, 200));

  const cleanFilename = filename.replace(/\.[^/.]+$/, '').replace(/[^\w\s-]/gi, '_');
  const mimeType = format === 'png' ? 'image/png' : 'image/jpeg';
  const ext = format === 'png' ? 'png' : 'jpg';
  const resolvedOpaqueBg = backgroundColor || '#090d16';

  const triggerDownload = (dataUrl: string, blob?: Blob) => {
    const link = document.createElement('a');
    link.download = `${cleanFilename}.${ext}`;
    if (blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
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

  const dataURLToBlob = (dataUrl: string): Blob => {
    const parts = dataUrl.split(',');
    const mime = parts[0].match(/:(.*?);/)?.[1] || 'image/png';
    const bstr = atob(parts[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    return new Blob([u8arr], { type: mime });
  };

  // Find all hidden ancestors and temporarily unhide them off-screen
  const hiddenAncestors: { 
    element: HTMLElement; 
    originalDisplay: string; 
    originalVisibility: string; 
    originalPosition: string; 
    originalLeft: string;
    originalTop: string;
  }[] = [];
  
  let curr: HTMLElement | null = element;
  let topHidden: HTMLElement | null = null;
  
  while (curr && curr !== document.body) {
    const style = window.getComputedStyle(curr);
    if (style.display === 'none' || curr.classList.contains('hidden') || style.visibility === 'hidden') {
      hiddenAncestors.push({
        element: curr,
        originalDisplay: curr.style.display,
        originalVisibility: curr.style.visibility,
        originalPosition: curr.style.position,
        originalLeft: curr.style.left,
        originalTop: curr.style.top
      });
      topHidden = curr;
    }
    curr = curr.parentElement;
  }

  // If there are hidden ancestors, force them visible off-screen so we can export
  if (hiddenAncestors.length > 0) {
    hiddenAncestors.forEach(({ element: el }) => {
      el.style.setProperty('display', 'flex', 'important');
      el.style.setProperty('visibility', 'visible', 'important');
    });
    if (topHidden) {
      topHidden.style.setProperty('position', 'fixed', 'important');
      topHidden.style.setProperty('left', '-9999px', 'important');
      topHidden.style.setProperty('top', '0', 'important');
    }
  }

  const originalBorderRadius = element.style.borderRadius;
  const originalBoxShadow = element.style.boxShadow;
  if (!transparent) {
    element.style.borderRadius = '0px';
    element.style.boxShadow = 'none';
  }

  try {
    const cardRect = element.getBoundingClientRect();
    const captureW = Math.max(1, Math.ceil(cardRect.width || element.offsetWidth || 300));
    const captureH = Math.max(1, Math.ceil(cardRect.height || element.offsetHeight || 300));
    const effectiveScale = clampExportScale(captureW, captureH, scale);

    const liveWebglCanvases = Array.from(
      element.querySelectorAll('canvas[data-maplibre-canvas="true"]')
    ) as HTMLCanvasElement[];
    const webglSnapshots = liveWebglCanvases.map((c) => {
      try {
        return c.toDataURL('image/png');
      } catch {
        return '';
      }
    });

    // 1. Tenta html2canvas com estilos computados inline + remoção de oklch()/in oklab + isolamento do card
    try {
      const canvas = await html2canvas(element, {
        scale: effectiveScale,
        useCORS: true,
        allowTaint: false, // DO NOT allow taint, prevents security error during canvas export
        backgroundColor: transparent ? null : resolvedOpaqueBg,
        logging: false,
        width: captureW,
        height: captureH,
        x: 0,
        y: 0,
        scrollX: 0,
        scrollY: 0,
        windowWidth: Math.max(captureW, 320),
        windowHeight: Math.max(captureH, 320),
        onclone: (clonedDoc) => {
          const clonedRoot = clonedDoc.getElementById(elementId);
          if (!clonedRoot) return;
          prepareCloneForHtml2Canvas(element!, clonedDoc, clonedRoot, {
            isolateInBody: true,
            lockHeight: true,
            backgroundColor: transparent ? 'transparent' : resolvedOpaqueBg,
            scale: effectiveScale,
          });
          if (!transparent) {
            clonedRoot.style.borderRadius = '0px';
            clonedRoot.style.boxShadow = 'none';
          }
          if (!webglSnapshots.length) return;
          const clonedCanvases = Array.from(
            clonedRoot.querySelectorAll('canvas[data-maplibre-canvas="true"]')
          ) as HTMLCanvasElement[];
          clonedCanvases.forEach((clonedCanvas, idx) => {
            const snap = webglSnapshots[idx];
            if (!snap || !clonedCanvas.parentNode) return;
            const img = clonedDoc.createElement('img');
            img.src = snap;
            img.alt = 'Mapa 3D';
            img.style.cssText = clonedCanvas.style.cssText;
            img.style.width = clonedCanvas.style.width || '100%';
            img.style.height = clonedCanvas.style.height || '100%';
            img.style.display = 'block';
            img.style.objectFit = 'cover';
            clonedCanvas.parentNode.replaceChild(img, clonedCanvas);
          });
        },
      });

      const isUniformCanvas = (() => {
        try {
          const cw = canvas.width;
          const ch = canvas.height;
          const cctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!cctx || cw < 10 || ch < 10) return false;
          const first = cctx.getImageData(Math.floor(cw * 0.1), Math.floor(ch * 0.1), 1, 1).data;
          for (let gy = 1; gy <= 8; gy++) {
            for (let gx = 1; gx <= 8; gx++) {
              const px = cctx.getImageData(
                Math.floor((cw * gx) / 9),
                Math.floor((ch * gy) / 9),
                1,
                1
              ).data;
              if (
                Math.abs(px[0] - first[0]) > 2 ||
                Math.abs(px[1] - first[1]) > 2 ||
                Math.abs(px[2] - first[2]) > 2 ||
                Math.abs(px[3] - first[3]) > 2
              ) {
                return false;
              }
            }
          }
          return true;
        } catch {
          return false;
        }
      })();

      if (!isUniformCanvas) {
        const dataUrl = canvas.toDataURL(mimeType, 0.98);
        if (dataUrl && dataUrl.length > 500) {
          const blob = dataURLToBlob(dataUrl);
          triggerDownload(dataUrl, blob);
          return { success: true, dataUrl, blob };
        }
      } else {
        console.warn("html2canvas retornou canvas uniforme/vazio, tentando fallback...");
      }
    } catch (h2cError) {
      console.warn("html2canvas falhou, tentando toPng/toJpeg...", h2cError);
    }

    // 2. Fallback html-to-image
    const dataUrl = format === 'png'
      ? await toPng(element, {
          pixelRatio: effectiveScale,
          backgroundColor: transparent ? 'transparent' : resolvedOpaqueBg,
          skipFonts: true,
        })
      : await toJpeg(element, {
          quality: 0.98,
          pixelRatio: effectiveScale,
          backgroundColor: resolvedOpaqueBg,
          skipFonts: true,
        });

    if (dataUrl && dataUrl.length > 500) {
      const blob = dataURLToBlob(dataUrl);
      triggerDownload(dataUrl, blob);
      return { success: true, dataUrl, blob };
    }

    throw new Error("Falha na renderização de imagem");
  } catch (err: any) {
    console.error("Erro ao exportar imagem:", err);
    return { success: false };
  } finally {
    if (!transparent) {
      element.style.borderRadius = originalBorderRadius;
      element.style.boxShadow = originalBoxShadow;
    }
    // Restaura os estilos originais perfeitamente
    hiddenAncestors.forEach(({ element: el, originalDisplay, originalVisibility, originalPosition, originalLeft, originalTop }) => {
      el.style.display = originalDisplay;
      el.style.visibility = originalVisibility;
      el.style.position = originalPosition;
      el.style.left = originalLeft;
      el.style.top = originalTop;
    });
  }
};

/**
 * Exporta um elemento HTML para Imagem JPEG de Alta Definição.
 * Suporta elementos normais e portais ocultos fora da tela (#printable-portal).
 */
export const exportToImage = async (elementId: string, filename: string): Promise<boolean> => {
  let element = document.getElementById(elementId);
  
  if (!element) {
    console.error(`ERRO: Elemento '${elementId}' não encontrado no DOM.`);
    alert("Elemento de treino para geração de imagem não foi localizado no sistema.");
    return false;
  }

  // Sincronização: Aguarda renderização do conteúdo (especialmente em portais React)
  let attempts = 0;
  while ((!element.innerHTML || element.innerHTML.trim().length < 100) && attempts < 40) {
    await new Promise(resolve => setTimeout(resolve, 100));
    element = document.getElementById(elementId) || element;
    attempts++;
  }

  if (!element || !element.innerHTML || element.innerHTML.trim().length < 50) {
    console.error("ERRO: Elemento com conteúdo insuficiente para exportar.");
    alert("Conteúdo do treino ainda está sendo preparado. Tente novamente.");
    return false;
  }

  // Identifica o portal pai (#printable-portal) se existir
  const portalParent = document.getElementById('printable-portal');

  // Armazena estilos originais para restauração
  const originalPortalStyle = portalParent ? {
    position: portalParent.style.position,
    left: portalParent.style.left,
    top: portalParent.style.top,
    zIndex: portalParent.style.zIndex,
    visibility: portalParent.style.visibility,
    opacity: portalParent.style.opacity,
    display: portalParent.style.display,
    pointerEvents: portalParent.style.pointerEvents,
  } : null;

  const originalElementStyle = {
    position: element.style.position,
    left: element.style.left,
    top: element.style.top,
    visibility: element.style.visibility,
    opacity: element.style.opacity,
    display: element.style.display,
    width: element.style.width,
  };

  try {
    // 1. Posiciona temporariamente o elemento e seu portal dentro do viewport visível (top-left)
    // para garantir coordenadas positivas e tamanho correto em html2canvas/html-to-image
    if (portalParent) {
      portalParent.style.position = 'fixed';
      portalParent.style.left = '0';
      portalParent.style.top = '0';
      portalParent.style.zIndex = '99999';
      portalParent.style.visibility = 'visible';
      portalParent.style.opacity = '1';
      portalParent.style.display = 'block';
      portalParent.style.pointerEvents = 'none';
    }

    element.style.visibility = 'visible';
    element.style.opacity = '1';
    element.style.display = 'block';

    // 2. Pré-carrega todas as imagens no elemento
    const images = Array.from(element.querySelectorAll('img'));
    await Promise.all(
      images.map(img => {
        if (img.complete && img.naturalWidth !== 0) return Promise.resolve();
        return new Promise((resolve) => {
          img.onload = resolve;
          img.onerror = resolve;
          // Timeout de segurança para não travar
          setTimeout(resolve, 800);
        });
      })
    );

    // Aguarda um pequeno ciclo para a renderização do layout estabilizar
    await new Promise(resolve => setTimeout(resolve, 200));

    // Função interna de disparo de download
    const triggerDownload = (dataUrl: string) => {
      const cleanFilename = filename.replace(/\.[^/.]+$/, '').replace(/[^\w\s-]/gi, '_');
      const link = document.createElement('a');
      link.download = `${cleanFilename}.jpg`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    };

    // Garante largura de desktop (1200px) para o relatório manter o layout padrão mesmo em celulares
    const targetWidth = Math.max(1200, Math.round(element.getBoundingClientRect().width || 1200));
    if (elementId === 'print-layout-root') {
      element.style.width = `${targetWidth}px`;
    }
    const targetHeight = Math.ceil(element.scrollHeight || element.getBoundingClientRect().height || 1000);
    const effectiveScale = clampExportScale(targetWidth, targetHeight, targetHeight > 4500 ? 1.5 : 2);

    // Método 1: html2canvas com estilos computados inline + remoção de oklch()/in oklab + grid pixel-exact
    try {
      const canvas = await html2canvas(element, {
        scale: effectiveScale,
        useCORS: true,
        allowTaint: false, // Prevents security exceptions for canvas exports
        backgroundColor: '#ffffff',
        logging: false,
        windowWidth: targetWidth,
        width: targetWidth,
        x: 0,
        y: 0,
        scrollX: 0,
        scrollY: 0,
        onclone: (clonedDoc) => {
          const clonedRoot = clonedDoc.getElementById(elementId);
          if (clonedRoot) {
            prepareCloneForHtml2Canvas(element!, clonedDoc, clonedRoot, {
              isolateInBody: true,
              lockHeight: false,
              backgroundColor: '#ffffff',
              scale: effectiveScale,
            });
            clonedDoc.documentElement.style.overflow = 'visible';
            clonedDoc.body.style.overflow = 'visible';
            clonedRoot.style.width = `${targetWidth}px`;
          }
        },
      });

      const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
      if (dataUrl && dataUrl.length > 1000) {
        triggerDownload(dataUrl);
        return true;
      }
    } catch (h2cError) {
      console.warn("html2canvas falhou, tentando método de fallback (toJpeg)...", h2cError);
    }

    // Método 2 (Fallback): html-to-image toJpeg com skipFonts para evitar erros de CORS de fontes externas
    const dataUrlFallback = await toJpeg(element, {
      quality: 0.95,
      pixelRatio: effectiveScale,
      backgroundColor: '#ffffff',
      cacheBust: false,
      skipFonts: true, // Evita requisições CORS em fontes externas que causam erro na geração
      style: {
        visibility: 'visible',
        opacity: '1',
        display: 'block',
        margin: '0',
      },
    });

    if (dataUrlFallback && dataUrlFallback.length > 1000) {
      triggerDownload(dataUrlFallback);
      return true;
    }

    throw new Error("Não foi possível converter o elemento em imagem válida.");

  } catch (error: any) {
    console.error("Falha na exportação de imagem do treino:", error?.message || error);
    alert("Ocorreu uma falha ao gerar a imagem do treino. Por favor, tente novamente.");
    return false;
  } finally {
    // Restaura imediatamente os estilos originais para esconder o portal do usuário
    if (portalParent && originalPortalStyle) {
      portalParent.style.position = originalPortalStyle.position;
      portalParent.style.left = originalPortalStyle.left;
      portalParent.style.top = originalPortalStyle.top;
      portalParent.style.zIndex = originalPortalStyle.zIndex;
      portalParent.style.visibility = originalPortalStyle.visibility;
      portalParent.style.opacity = originalPortalStyle.opacity;
      portalParent.style.display = originalPortalStyle.display;
      portalParent.style.pointerEvents = originalPortalStyle.pointerEvents;
    }

    if (element && originalElementStyle) {
      element.style.position = originalElementStyle.position;
      element.style.left = originalElementStyle.left;
      element.style.top = originalElementStyle.top;
      element.style.visibility = originalElementStyle.visibility;
      element.style.opacity = originalElementStyle.opacity;
      element.style.display = originalElementStyle.display;
      element.style.width = originalElementStyle.width;
    }
  }
};
