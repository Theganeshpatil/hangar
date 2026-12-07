const SAFE_DATA_IMAGE_RE =
  /^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=\s]+$/i;
const SCHEME_PREFIX_RE = /^([a-z][a-z0-9+.-]*):/i;

/**
 * Sanitizes Markdown link/image URLs so unsafe schemes (`javascript:`, `vbscript:`,
 * `data:text/html`, etc.) are stripped while safe web URLs, anchors, and relative
 * asset paths pass through intact.
 */
export function sanitizeMarkdownUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return '';
  }

  // Strip ASCII control characters & whitespace when checking schemes to block obfuscated `java\nscript:`
  // eslint-disable-next-line no-control-regex
  const compact = trimmed.replace(/[\u0000-\u0020]+/g, '');
  const schemeMatch = SCHEME_PREFIX_RE.exec(compact);
  if (!schemeMatch) {
    return trimmed;
  }

  const scheme = schemeMatch[1]?.toLowerCase() ?? '';
  if (scheme === 'http' || scheme === 'https' || scheme === 'mailto') {
    return trimmed;
  }
  if (scheme === 'data' && SAFE_DATA_IMAGE_RE.test(trimmed)) {
    return trimmed;
  }

  return '';
}

let domPurifyPromise: Promise<typeof import('dompurify').default> | null = null;

function loadDomPurify() {
  domPurifyPromise ??= import('dompurify').then((mod) => mod.default ?? mod);
  return domPurifyPromise;
}

/**
 * Sanitizes rendered Mermaid SVG output using lazy-loaded DOMPurify while preserving
 * SVG shapes and `<foreignObject>` HTML labels used by Mermaid flowcharts.
 */
export async function sanitizeMermaidSvg(svg: string): Promise<string> {
  const DOMPurify = await loadDomPurify();
  return DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true, html: true },
    ADD_TAGS: ['foreignObject'],
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed'],
    FORBID_ATTR: ['onload', 'onerror', 'onclick', 'onmouseover', 'onfocus'],
  });
}
