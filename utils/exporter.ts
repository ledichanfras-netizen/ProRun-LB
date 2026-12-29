import html2canvas from 'html2canvas';
import { toJpeg, toPng, toBlob } from 'html-to-image';

export interface ExportImageOptions {
  format?: 'png' | 'jpeg';
  transparent?: boolean;
  scale?: number;
  backgroundColor?: string;
}

const UNSUPPORTED_COLOR_FN_RE = /\b(oklch|oklab|lab|lch|color-mix|color)\s*\(/i;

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
    if (!value || !UNSUPPORTED_COLOR_FN_RE.test(value)) return value;
    let out = '';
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
    return out;
  };

  return { toRgba, replaceUnsupportedColorFns };
};

const INLINED_STYLE_PROPS: readonly string[] = [
  'display',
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
  'borderCollapse',
  'borderSpacing',
  'tableLayout',
];

const COLOR_STYLE_PROPS = new Set([
  'backgroundColor',
  'color',
  'borderTopColor',
  'borderRightColor',
  'borderBottomColor',
  'borderLeftColor',
]);

const COMPLEX_COLOR_STYLE_PROPS = new Set(['backgroundImage', 'boxShadow']);

const prepareCloneForHtml2Canvas = (
  liveRoot: HTMLElement,
  clonedDoc: Document,
  clonedRoot: HTMLElement
) => {
  const { toRgba, replaceUnsupportedColorFns } = createColorNormalizer();

  // Pair live and cloned elements BEFORE stripping stylesheets
  const liveNodes: HTMLElement[] = [liveRoot, ...Array.from(liveRoot.querySelectorAll<HTMLElement>('*'))];
  const clonedNodes: HTMLElement[] = [clonedRoot, ...Array.from(clonedRoot.querySelectorAll<HTMLElement>('*'))];
  const count = Math.min(liveNodes.length, clonedNodes.length);

  for (let i = 0; i < count; i++) {
    const liveEl = liveNodes[i];
    const clonedEl = clonedNodes[i];
    const cs = window.getComputedStyle(liveEl);
    const targetStyle = clonedEl.style as unknown as Record<string, string>;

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

    // Strip transforms/filters that can confuse html2canvas color/layer rendering
    clonedEl.style.transition = 'none';
    clonedEl.style.animation = 'none';
  }

  // Convert CSS Grid containers to exact pixel-positioned blocks because html2canvas 1.4.x
  // struggles with Tailwind grid-cols-* / col-span-* tracks.
  for (let i = 0; i < count; i++) {
    const liveEl = liveNodes[i];
    const clonedEl = clonedNodes[i];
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

  // Ensure root renders cleanly at top-left without offscreen clipping
  clonedRoot.style.visibility = 'visible';
  clonedRoot.style.opacity = '1';
  clonedRoot.style.position = 'static';
  clonedRoot.style.left = '0';
  clonedRoot.style.top = '0';
  clonedRoot.style.margin = '0';

  // Ensure cloned ancestors don't hide or clip the root
  let anc = clonedRoot.parentElement;
  while (anc && anc !== clonedDoc.documentElement) {
    anc.style.visibility = 'visible';
    anc.style.opacity = '1';
    anc.style.display = 'block';
    anc.style.position = 'static';
    anc.style.transform = 'none';
    anc.style.backgroundColor = 'transparent';
    anc = anc.parentElement;
  }

  // Remove Tailwind v4 stylesheets/links from the clone so html2canvas never parses oklch()/color-mix()/@layer
  clonedDoc.querySelectorAll('style, link[rel="stylesheet"]').forEach((node) => {
    node.parentNode?.removeChild(node);
  });
  clonedDoc.documentElement.style.backgroundColor = '#ffffff';
  clonedDoc.body.style.backgroundColor = '#ffffff';
  clonedDoc.body.style.margin = '0';
  clonedDoc.body.style.padding = '0';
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

  const triggerDownload = (dataUrl: string) => {
    const link = document.createElement('a');
    link.download = `${cleanFilename}.${ext}`;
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

    // 1. Tenta html2canvas com estilos computados inline + remoção de oklch()
    try {
      const canvas = await html2canvas(element, {
        scale,
        useCORS: true,
        allowTaint: false, // DO NOT allow taint, prevents security error during canvas export
        backgroundColor: transparent ? null : resolvedOpaqueBg,
        logging: false,
        onclone: (clonedDoc) => {
          const clonedRoot = clonedDoc.getElementById(elementId);
          if (clonedRoot) {
            prepareCloneForHtml2Canvas(element!, clonedDoc, clonedRoot);
            clonedDoc.documentElement.style.backgroundColor = transparent ? 'transparent' : resolvedOpaqueBg;
            clonedDoc.body.style.backgroundColor = transparent ? 'transparent' : resolvedOpaqueBg;
            if (!transparent) {
              clonedRoot.style.borderRadius = '0px';
              clonedRoot.style.boxShadow = 'none';
            }
          }
          if (!webglSnapshots.length) return;
          const clonedCanvases = Array.from(
            clonedDoc.querySelectorAll('canvas[data-maplibre-canvas="true"]')
          ) as HTMLCanvasElement[];
          clonedCanvases.forEach((clonedCanvas, idx) => {
            const snap = webglSnapshots[idx];
            if (!snap || !clonedCanvas.parentNode) return;
            const img = clonedDoc.createElement('img');
            img.src = snap;
            img.alt = 'Mapa 3D';
            img.style.width = clonedCanvas.style.width || '100%';
            img.style.height = clonedCanvas.style.height || '100%';
            img.style.display = 'block';
            img.style.objectFit = 'cover';
            clonedCanvas.parentNode.replaceChild(img, clonedCanvas);
          });
        },
      });

      const dataUrl = canvas.toDataURL(mimeType, 0.98);
      if (dataUrl && dataUrl.length > 500) {
        triggerDownload(dataUrl);
        const blob = dataURLToBlob(dataUrl);
        return { success: true, dataUrl, blob };
      }
    } catch (h2cError) {
      console.warn("html2canvas falhou, tentando toPng/toJpeg...", h2cError);
    }

    // 2. Fallback html-to-image
    const dataUrl = format === 'png'
      ? await toPng(element, { pixelRatio: scale, backgroundColor: transparent ? 'transparent' : resolvedOpaqueBg, skipFonts: true })
      : await toJpeg(element, { quality: 0.98, pixelRatio: scale, backgroundColor: resolvedOpaqueBg, skipFonts: true });

    if (dataUrl && dataUrl.length > 500) {
      triggerDownload(dataUrl);
      const blob = dataURLToBlob(dataUrl);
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
    const effectiveScale = targetHeight > 4500 ? 1.5 : 2;

    // Método 1: html2canvas com estilos computados inline + remoção de oklch() + grid pixel-exact
    try {
      const canvas = await html2canvas(element, {
        scale: effectiveScale,
        useCORS: true,
        allowTaint: false, // Prevents security exceptions for canvas exports
        backgroundColor: '#ffffff',
        logging: false,
        windowWidth: targetWidth,
        width: targetWidth,
        scrollX: 0,
        scrollY: 0,
        onclone: (clonedDoc) => {
          const clonedRoot = clonedDoc.getElementById(elementId);
          if (clonedRoot) {
            prepareCloneForHtml2Canvas(element!, clonedDoc, clonedRoot);
            clonedDoc.documentElement.style.overflow = 'visible';
            clonedDoc.body.style.overflow = 'visible';
            clonedDoc.documentElement.style.backgroundColor = '#ffffff';
            clonedDoc.body.style.backgroundColor = '#ffffff';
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
      pixelRatio: 2,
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
