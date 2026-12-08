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
        const isDark = detectDarkTheme();
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          htmlLabels: false,
          flowchart: {
            htmlLabels: false,
            curve: 'basis',
            padding: 14,
          },
          theme: 'base',
          themeVariables: isDark
            ? {
                darkMode: true,
                background: '#14161b',
                primaryColor: '#1e223b',
                primaryTextColor: '#f3f4f6',
                primaryBorderColor: '#818cf8',
                lineColor: '#8b94a8',
                secondaryColor: '#1b1e25',
                secondaryTextColor: '#f3f4f6',
                secondaryBorderColor: '#343a4b',
                tertiaryColor: '#111318',
                tertiaryTextColor: '#a1a8b8',
                tertiaryBorderColor: '#232733',
                clusterBkg: '#111318',
                clusterBorder: '#343a4b',
                titleColor: '#f3f4f6',
                edgeLabelBackground: '#14161b',
                actorBkg: '#1e223b',
                actorBorder: '#818cf8',
                actorTextColor: '#f3f4f6',
                signalColor: '#f3f4f6',
                signalTextColor: '#f3f4f6',
              }
            : {
                darkMode: false,
                background: '#ffffff',
                primaryColor: '#eef2ff',
                primaryTextColor: '#111827',
                primaryBorderColor: '#4f46e5',
                lineColor: '#5f6877',
                secondaryColor: '#f1f3f6',
                secondaryTextColor: '#111827',
                secondaryBorderColor: '#cfd5e0',
                tertiaryColor: '#f8f9fb',
                tertiaryTextColor: '#4b5563',
                tertiaryBorderColor: '#e4e7ec',
                clusterBkg: '#f8f9fb',
                clusterBorder: '#cfd5e0',
                titleColor: '#111827',
                edgeLabelBackground: '#ffffff',
                actorBkg: '#eef2ff',
                actorBorder: '#4f46e5',
                actorTextColor: '#111827',
                signalColor: '#111827',
                signalTextColor: '#111827',
              },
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
