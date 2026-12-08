import { sanitizeMarkdownUrl } from './sanitize';

const MIME_EXT_MAP: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
  'application/pdf': '.pdf',
};

const ASSET_PATH_RE = /^(?:\.\/|\.\.\/)*assets\/([^/?#]+)$/;

export function isExternalOrRootHref(href: string): boolean {
  return (
    /^(?:https?:|mailto:|tel:)/i.test(href) ||
    href.startsWith('#') ||
    href.startsWith('/')
  );
}

export function isRelativeAssetHref(href: string): boolean {
  return ASSET_PATH_RE.test(href.trim());
}

/**
 * Rewrites relative Hangar `assets/` paths (`assets/...`, `./assets/...`,
 * `../assets/...`, `../../assets/...`) to the hub asset serving endpoint.
 */
export function rewriteAssetSrc(
  projectId: string,
  src?: string,
): string | undefined {
  if (!src) {
    return src;
  }
  if (/^(?:https?:|data:|\/)/i.test(src)) {
    return src;
  }
  const match = ASSET_PATH_RE.exec(src.trim());
  if (match?.[1]) {
    return `/api/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(match[1])}`;
  }
  return src;
}

function formatAssetTimestamp(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${y}${m}${d}-${hh}${mm}${ss}`;
}

export function normalizePastedFile(file: File): File {
  const rawName = (file.name || '').trim();
  const lower = rawName.toLowerCase();
  const isGeneric =
    !rawName ||
    lower === 'image.png' ||
    lower === 'image.jpg' ||
    lower === 'image.jpeg' ||
    lower === 'blob';

  if (!isGeneric) {
    return file;
  }

  const normalizedMime = (file.type || '')
    .toLowerCase()
    .split(';')[0]
    ?.trim();
  const extFromMime = normalizedMime ? MIME_EXT_MAP[normalizedMime] : undefined;
  const dotIdx = rawName.lastIndexOf('.');
  const extFromName = dotIdx > 0 ? rawName.slice(dotIdx).toLowerCase() : '';
  const ext = extFromMime ?? (extFromName || '.png');
  const syntheticName = `${formatAssetTimestamp()}-pasted${ext}`;

  return new File([file], syntheticName, {
    type: file.type || 'image/png',
  });
}

export function collectClipboardAssetFiles(data: DataTransfer | null): File[] {
  if (!data) {
    return [];
  }
  const files: File[] = [];
  if (data.items && data.items.length > 0) {
    for (const item of Array.from(data.items)) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f && (f.type.startsWith('image/') || f.type === 'application/pdf')) {
          files.push(f);
        }
      }
    }
  }
  if (files.length === 0 && data.files && data.files.length > 0) {
    for (const f of Array.from(data.files)) {
      if (
        f.type.startsWith('image/') ||
        f.type === 'application/pdf' ||
        /\.(png|jpe?g|gif|webp|svg|pdf)$/i.test(f.name)
      ) {
        files.push(f);
      }
    }
  }
  return files;
}

export function assetLabelFromName(fileName: string): string {
  const stem = fileName.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
  return stem || 'attachment';
}

export function isPdfAsset(markdownPath: string, mimeType?: string): boolean {
  return (
    mimeType === 'application/pdf' ||
    markdownPath.toLowerCase().endsWith('.pdf')
  );
}

export function buildAssetMarkdownSnippet(
  fileName: string,
  markdownPath: string,
  mimeType: string,
): string {
  const label = assetLabelFromName(fileName);
  if (isPdfAsset(markdownPath, mimeType)) {
    return `[${label}](${markdownPath})`;
  }
  return `![${label}](${markdownPath})`;
}

/**
 * Navigates or opens a Markdown link safely across relative docs, relative
 * `assets/` attachments, and external URLs.
 */
export function openMarkdownLink(
  rawHref: string,
  projectId: string,
  onNavigateRelative?: (href: string) => boolean,
): void {
  const safeHref = sanitizeMarkdownUrl(rawHref);
  if (!safeHref) {
    return;
  }

  if (isRelativeAssetHref(safeHref)) {
    const resolved = rewriteAssetSrc(projectId, safeHref);
    if (resolved && typeof window !== 'undefined') {
      window.open(resolved, '_blank', 'noopener,noreferrer');
    }
    return;
  }

  if (!isExternalOrRootHref(safeHref)) {
    if (onNavigateRelative?.(safeHref)) {
      return;
    }
  }

  if (typeof window !== 'undefined') {
    window.open(safeHref, '_blank', 'noopener,noreferrer');
  }
}
