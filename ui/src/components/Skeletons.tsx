import { useEffect, useRef, useState } from 'react';
import type { WorkspaceTab } from '../types/hub';

interface SkeletonBoxProps {
  className?: string;
}

export function SkeletonBox({ className = '' }: SkeletonBoxProps) {
  return (
    <span
      aria-hidden="true"
      className={`hangar-skeleton block ${className}`.trim()}
    />
  );
}

interface LoadingAnnouncerProps {
  loading: boolean;
  message: string;
}

/**
 * Keeps an empty status live region mounted before loading starts so screen
 * readers announce transitions cleanly, with non-breaking-space deduplication
 * for repeated messages.
 */
export function LoadingAnnouncer({ loading, message }: LoadingAnnouncerProps) {
  const [text, setText] = useState('');
  const lastMessageRef = useRef('');

  useEffect(() => {
    if (!loading) {
      setText('');
      return;
    }
    let next = message;
    if (next === lastMessageRef.current) {
      next = `${next}\u00A0`;
    }
    lastMessageRef.current = next;
    setText(next);
  }, [loading, message]);

  return (
    <p role="status" className="sr-only">
      {text}
    </p>
  );
}

const FLEET_KPI_LABELS = [
  'Registered Projects',
  'Active Tasks',
  'In Progress',
  'Fleet Completion',
] as const;

export function FleetKpiSkeleton() {
  return (
    <section
      aria-label="Fleet summary"
      aria-busy="true"
      data-skeleton="fleet-kpi"
      className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4"
    >
      {FLEET_KPI_LABELS.map((label) => (
        <div
          key={label}
          className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3"
        >
          <p className="text-xs font-medium text-[var(--text-muted)]">
            {label}
          </p>
          <SkeletonBox className="mt-2 h-7 w-14" />
        </div>
      ))}
    </section>
  );
}

export function FleetCardsSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-hidden="true"
      data-skeleton="fleet-cards"
      className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3"
    >
      {[0, 1, 2].map((idx) => (
        <article
          key={idx}
          className="flex min-w-0 flex-col justify-between rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
        >
          <div className="min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-1.5">
                <SkeletonBox className="h-5 w-40 max-w-full" />
                <SkeletonBox className="h-3 w-52 max-w-full" />
              </div>
              <SkeletonBox className="h-5 w-16 shrink-0" />
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <SkeletonBox className="h-5 w-14" />
              <SkeletonBox className="h-5 w-14" />
            </div>

            <div className="mt-4">
              <div className="flex items-center justify-between">
                <SkeletonBox className="h-3.5 w-20" />
                <SkeletonBox className="h-3.5 w-8" />
              </div>
              <SkeletonBox className="mt-2 h-2 w-full rounded-[var(--radius-full)]" />
              <div className="mt-2 flex items-center justify-between">
                <SkeletonBox className="h-3 w-28" />
                <SkeletonBox className="h-3 w-16" />
              </div>
            </div>

            <div className="mt-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <SkeletonBox className="h-5 w-16" />
                  <SkeletonBox className="h-5 w-14" />
                </div>
                <SkeletonBox className="h-6 w-6" />
              </div>
              <SkeletonBox className="mt-2 h-3.5 w-48 max-w-full" />
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
            <div className="flex gap-1">
              <SkeletonBox className="h-5 w-14" />
              <SkeletonBox className="h-5 w-12" />
            </div>
            <SkeletonBox className="h-7 w-24" />
          </div>
        </article>
      ))}
    </div>
  );
}

export function FleetTableSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-hidden="true"
      data-skeleton="fleet-table"
      className="table-wrapper mt-5"
    >
      <table className="hangar-table responsive-stack">
        <thead>
          <tr>
            <th>Project</th>
            <th>Status</th>
            <th>Priority</th>
            <th>Mode</th>
            <th>Completion</th>
            <th>Tasks</th>
            <th>Git</th>
            <th>Last Commit</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {[0, 1, 2].map((row) => (
            <tr key={row}>
              <td>
                <SkeletonBox className="h-4 w-32" />
                <SkeletonBox className="mt-1 h-3 w-20" />
              </td>
              <td>
                <SkeletonBox className="h-5 w-14" />
              </td>
              <td>
                <SkeletonBox className="h-5 w-14" />
              </td>
              <td>
                <SkeletonBox className="h-5 w-16" />
              </td>
              <td>
                <SkeletonBox className="h-3 w-24" />
              </td>
              <td>
                <SkeletonBox className="h-3.5 w-28" />
              </td>
              <td>
                <SkeletonBox className="h-5 w-24" />
              </td>
              <td>
                <SkeletonBox className="h-3.5 w-36" />
              </td>
              <td>
                <SkeletonBox className="h-7 w-20" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface DocumentViewerSkeletonProps {
  showAdrMeta?: boolean;
  compact?: boolean;
}

export function DocumentViewerSkeleton({
  showAdrMeta = false,
  compact = false,
}: DocumentViewerSkeletonProps) {
  return (
    <div
      aria-busy="true"
      aria-hidden="true"
      data-skeleton="doc-viewer"
      className="space-y-3"
    >
      {showAdrMeta ? (
        <div className="grid gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 sm:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-2">
            <SkeletonBox className="h-3 w-16" />
            <SkeletonBox className="h-7 w-full" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <SkeletonBox className="h-3 w-12" />
              <SkeletonBox className="h-7 w-full" />
            </div>
            <div className="space-y-1.5">
              <SkeletonBox className="h-3 w-10" />
              <SkeletonBox className="h-7 w-full" />
            </div>
          </div>
        </div>
      ) : null}

      {compact ? (
        <div className="min-h-[160px] space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
          <SkeletonBox className="h-5 w-1/3" />
          <div className="space-y-2">
            <SkeletonBox className="h-3.5 w-full" />
            <SkeletonBox className="h-3.5 w-11/12" />
            <SkeletonBox className="h-3.5 w-4/5" />
          </div>
          <SkeletonBox className="h-14 w-full" />
        </div>
      ) : (
        <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2">
            <div className="flex items-center gap-1.5">
              <SkeletonBox className="h-6 w-16" />
              <SkeletonBox className="h-6 w-14" />
              <SkeletonBox className="h-6 w-16" />
            </div>
            <div className="flex items-center gap-1.5">
              <SkeletonBox className="h-6 w-20" />
              <SkeletonBox className="h-6 w-16" />
            </div>
          </div>
          <div className="min-h-[420px] space-y-4 p-5">
            <SkeletonBox className="h-7 w-2/5" />
            <div className="space-y-2">
              <SkeletonBox className="h-3.5 w-full" />
              <SkeletonBox className="h-3.5 w-11/12" />
              <SkeletonBox className="h-3.5 w-4/5" />
            </div>
            <SkeletonBox className="h-24 w-full" />
            <SkeletonBox className="h-5 w-1/3" />
            <div className="space-y-2">
              <SkeletonBox className="h-3.5 w-full" />
              <SkeletonBox className="h-3.5 w-5/6" />
              <SkeletonBox className="h-3.5 w-2/3" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface ProjectWorkspaceSkeletonProps {
  activeTab: WorkspaceTab;
}

export function ProjectWorkspaceSkeleton({
  activeTab,
}: ProjectWorkspaceSkeletonProps) {
  return (
    <main
      aria-busy="true"
      aria-hidden="true"
      data-skeleton="workspace"
      className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6"
    >
      {/* Header Skeleton */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <SkeletonBox className="h-4 w-24" />
          <div className="flex flex-wrap items-center gap-2.5">
            <SkeletonBox className="h-7 w-48" />
            <SkeletonBox className="h-5 w-16" />
            <SkeletonBox className="h-5 w-14" />
            <SkeletonBox className="h-5 w-14" />
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <SkeletonBox className="h-5 w-20" />
            <SkeletonBox className="h-5 w-16" />
            <SkeletonBox className="h-5 w-24" />
            <SkeletonBox className="h-4 w-44" />
          </div>
        </div>
        <SkeletonBox className="h-8 w-28 rounded-[var(--radius-md)]" />
      </div>

      {/* Tabs Skeleton */}
      <div className="hangar-tabs-scroller mt-5 pb-2">
        {[0, 1, 2, 3, 4, 5].map((tabIdx) => (
          <SkeletonBox key={tabIdx} className="mx-1 h-7 w-24 shrink-0" />
        ))}
      </div>

      {/* Body Skeleton */}
      <div className="mt-5">
        {activeTab === 'table' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <SkeletonBox className="h-8 w-56" />
              <SkeletonBox className="h-8 w-28" />
              <SkeletonBox className="h-8 w-28" />
            </div>
            <div className="table-wrapper p-4">
              <div className="space-y-3">
                {[0, 1, 2, 3].map((row) => (
                  <SkeletonBox key={row} className="h-9 w-full" />
                ))}
              </div>
            </div>
          </div>
        ) : activeTab === 'overview' ? (
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 lg:col-span-2">
              <SkeletonBox className="mb-4 h-6 w-36" />
              <DocumentViewerSkeleton compact />
            </div>
            <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <SkeletonBox className="mb-3 h-5 w-32" />
              <div className="space-y-3">
                {[0, 1, 2, 3, 4].map((row) => (
                  <SkeletonBox key={row} className="h-4 w-full" />
                ))}
              </div>
            </div>
          </div>
        ) : activeTab === 'docs' ? (
          <div className="grid gap-4 lg:grid-cols-[290px_minmax(0,1fr)]">
            <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
              <SkeletonBox className="h-5 w-32" />
              <SkeletonBox className="h-7 w-full" />
              <SkeletonBox className="h-7 w-5/6" />
              <SkeletonBox className="mt-4 h-5 w-28" />
              <SkeletonBox className="h-6 w-full" />
              <SkeletonBox className="h-6 w-4/5" />
            </div>
            <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-6">
              <DocumentViewerSkeleton />
            </div>
          </div>
        ) : activeTab === 'archive' ? (
          <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
            <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
              <SkeletonBox className="h-5 w-28" />
              <SkeletonBox className="h-8 w-full" />
              <SkeletonBox className="h-16 w-full" />
              <SkeletonBox className="h-16 w-full" />
            </div>
            <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-6">
              <DocumentViewerSkeleton />
            </div>
          </div>
        ) : activeTab === 'progress' ? (
          <div className="space-y-4">
            <SkeletonBox className="h-12 w-full rounded-[var(--radius-lg)]" />
            <SkeletonBox className="h-20 w-full rounded-[var(--radius-lg)]" />
            <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <SkeletonBox className="h-5 w-32" />
              <SkeletonBox className="h-12 w-full" />
              <SkeletonBox className="h-12 w-full" />
            </div>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((colIdx) => (
              <section
                key={colIdx}
                data-skeleton="kanban-column"
                className="flex min-h-[280px] flex-col rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-column)] p-3"
              >
                <div className="mb-3 flex items-center justify-between px-1">
                  <SkeletonBox className="h-4 w-24" />
                  <SkeletonBox className="h-5 w-7 rounded-[var(--radius-full)]" />
                </div>
                <div className="flex flex-1 flex-col gap-2.5">
                  {[0, 1].map((cardIdx) => (
                    <div
                      key={cardIdx}
                      className="space-y-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
                    >
                      <div className="flex items-center justify-between">
                        <SkeletonBox className="h-4 w-16" />
                        <SkeletonBox className="h-4 w-12" />
                      </div>
                      <SkeletonBox className="h-4 w-full" />
                      <SkeletonBox className="h-4 w-3/4" />
                      <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-2">
                        <SkeletonBox className="h-5 w-20" />
                        <SkeletonBox className="h-5 w-14" />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
