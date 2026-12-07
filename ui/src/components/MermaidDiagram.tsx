import { useEffect, useId, useRef, useState } from 'react';
import { sanitizeMermaidSvg } from '../utils/sanitize';

interface MermaidDiagramProps {
  code: string;
}

function detectDarkTheme(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="color-scheme"]',
  );
  const scheme = meta?.content.trim() ?? 'light dark';
  if (scheme === 'dark') {
    return true;
  }
  if (scheme === 'light') {
    return false;
  }
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
}

export function MermaidDiagram({ code }: MermaidDiagramProps) {
  const reactId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rendering, setRendering] = useState(true);
  const [themeRevision, setThemeRevision] = useState(0);

  useEffect(() => {
    if (typeof document === 'undefined') {
      return;
    }
    const meta = document.querySelector('meta[name="color-scheme"]');
    const observer = meta
      ? new MutationObserver(() => setThemeRevision((n) => n + 1))
      : null;
    if (meta && observer) {
      observer.observe(meta, {
        attributes: true,
        attributeFilter: ['content'],
      });
    }

    const mql =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;
    const onSchemeChange = () => setThemeRevision((n) => n + 1);
    mql?.addEventListener('change', onSchemeChange);

    return () => {
      observer?.disconnect();
      mql?.removeEventListener('change', onSchemeChange);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setRendering(true);
    setErrorMessage(null);

    const renderId = `hangar-mermaid-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}-${themeRevision}`;

    void (async () => {
      try {
        const mermaidMod = await import('mermaid');
        const mermaid = mermaidMod.default ?? mermaidMod;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: detectDarkTheme() ? 'dark' : 'default',
        });

        const { svg } = await mermaid.render(renderId, code);
        const safeSvg = await sanitizeMermaidSvg(svg);
        if (cancelled) {
          return;
        }
        if (containerRef.current) {
          containerRef.current.innerHTML = safeSvg;
        }
      } catch (err) {
        if (!cancelled) {
          if (containerRef.current) {
            containerRef.current.innerHTML = '';
          }
          setErrorMessage(
            err instanceof Error ? err.message : 'Failed to render Mermaid diagram.',
          );
        }
      } finally {
        if (!cancelled) {
          setRendering(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [code, reactId, themeRevision]);

  if (errorMessage) {
    return (
      <div
        role="region"
        aria-label="Mermaid diagram error"
        className="my-3 rounded-lg border border-[var(--warning-fg)]/40 bg-[var(--warning-bg)] p-3 text-xs"
      >
        <p className="font-semibold text-[var(--warning-fg)]">
          Mermaid syntax error: {errorMessage}
        </p>
        <pre className="mt-2 overflow-x-auto rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 font-mono text-[11px] text-[var(--text-primary)]">
          <code>{code}</code>
        </pre>
      </div>
    );
  }

  return (
    <div className="hangar-mermaid my-3 overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
      {rendering ? (
        <p className="text-xs text-[var(--text-muted)]">Rendering diagram…</p>
      ) : null}
      <div
        ref={containerRef}
        aria-label="Mermaid diagram"
        className="flex justify-center"
      />
    </div>
  );
}
