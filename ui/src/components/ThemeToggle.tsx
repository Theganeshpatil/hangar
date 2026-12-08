import { useEffect } from 'react';
import { Moon, Sun } from 'lucide-react';

const STORAGE_KEY = 'color-scheme';

type ExplicitScheme = 'light' | 'dark';

function getSystemScheme(): ExplicitScheme {
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }
  return 'light';
}

function readStoredScheme(): ExplicitScheme | null {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    return val === 'light' || val === 'dark' ? val : null;
  } catch {
    return null;
  }
}

function applyMetaScheme(scheme: ExplicitScheme | null): void {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', scheme ?? 'light dark');
  }
}

export function ThemeToggle() {
  useEffect(() => {
    applyMetaScheme(readStoredScheme());

    const handleStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        const next =
          event.newValue === 'light' || event.newValue === 'dark'
            ? event.newValue
            : null;
        applyMetaScheme(next);
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const handleToggle = () => {
    const system = getSystemScheme();
    const currentRendered = readStoredScheme() ?? system;
    const target: ExplicitScheme =
      currentRendered === 'dark' ? 'light' : 'dark';

    const nextStored: ExplicitScheme | null =
      target === system ? null : target;

    try {
      if (nextStored === null) {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(STORAGE_KEY, nextStored);
      }
    } catch {
      // Proceed even if storage is restricted
    }
    applyMetaScheme(nextStored);
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label="Toggle color scheme"
      title="Toggle light / dark theme"
      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
    >
      <span className="theme-icon-sun" aria-hidden="true">
        <Sun className="h-4 w-4" />
      </span>
      <span className="theme-icon-moon" aria-hidden="true">
        <Moon className="h-4 w-4" />
      </span>
    </button>
  );
}
