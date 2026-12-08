import type { IndexedTask, Priority, TaskStatus } from '../types/hub';

export const UNASSIGNED_MILESTONE = '__unassigned__';

export interface TaskFilterState {
  search: string;
  priority: 'all' | Priority;
  milestone: string;
  tag: string;
}

export const DEFAULT_TASK_FILTERS: TaskFilterState = {
  search: '',
  priority: 'all',
  milestone: 'all',
  tag: 'all',
};

export interface MilestoneSwimlane {
  key: string;
  milestone: string | null;
  label: string;
  tasks: IndexedTask[];
  doneCount: number;
  totalCount: number;
}

function compareMilestonesNatural(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

export function hasActiveTaskFilters(
  filters: TaskFilterState,
  statusFilter: 'all' | TaskStatus = 'all',
): boolean {
  return (
    filters.search.trim() !== '' ||
    filters.priority !== 'all' ||
    filters.milestone !== 'all' ||
    filters.tag !== 'all' ||
    statusFilter !== 'all'
  );
}

export function extractTaskFilterOptions(tasks: IndexedTask[]): {
  milestones: string[];
  hasUnassigned: boolean;
  tags: string[];
} {
  const milestoneSet = new Set<string>();
  const tagSet = new Set<string>();
  let hasUnassigned = false;

  for (const task of tasks) {
    const milestone = task.data.milestone?.trim();
    if (milestone) {
      milestoneSet.add(milestone);
    } else {
      hasUnassigned = true;
    }
    for (const tag of task.data.tags ?? []) {
      tagSet.add(tag);
    }
  }

  return {
    milestones: [...milestoneSet].sort(compareMilestonesNatural),
    hasUnassigned,
    tags: [...tagSet].sort(),
  };
}

export function filterTasks(
  tasks: IndexedTask[],
  filters: TaskFilterState,
  statusFilter: 'all' | TaskStatus = 'all',
): IndexedTask[] {
  const query = filters.search.trim().toLowerCase();

  return tasks.filter((task) => {
    if (statusFilter !== 'all' && task.data.status !== statusFilter) {
      return false;
    }
    if (filters.priority !== 'all' && task.data.priority !== filters.priority) {
      return false;
    }
    if (filters.milestone !== 'all') {
      const taskMilestone = task.data.milestone?.trim() ?? '';
      if (filters.milestone === UNASSIGNED_MILESTONE) {
        if (taskMilestone !== '') {
          return false;
        }
      } else if (taskMilestone !== filters.milestone) {
        return false;
      }
    }
    if (
      filters.tag !== 'all' &&
      !(task.data.tags ?? []).includes(filters.tag)
    ) {
      return false;
    }
    if (!query) {
      return true;
    }
    return (
      task.id.toLowerCase().includes(query) ||
      task.data.title.toLowerCase().includes(query) ||
      (task.data.milestone ?? '').toLowerCase().includes(query) ||
      (task.data.tags ?? []).some((t) => t.toLowerCase().includes(query))
    );
  });
}

export function groupTasksByMilestone(
  tasks: IndexedTask[],
): MilestoneSwimlane[] {
  const buckets = new Map<string, IndexedTask[]>();
  const unassigned: IndexedTask[] = [];

  for (const task of tasks) {
    const milestone = task.data.milestone?.trim();
    if (milestone) {
      const existing = buckets.get(milestone);
      if (existing) {
        existing.push(task);
      } else {
        buckets.set(milestone, [task]);
      }
    } else {
      unassigned.push(task);
    }
  }

  const sortedMilestones = [...buckets.keys()].sort(compareMilestonesNatural);
  const lanes: MilestoneSwimlane[] = sortedMilestones.map((milestone) => {
    const laneTasks = buckets.get(milestone)!;
    return {
      key: `milestone:${milestone}`,
      milestone,
      label: milestone,
      tasks: laneTasks,
      doneCount: laneTasks.filter((t) => t.data.status === 'done').length,
      totalCount: laneTasks.length,
    };
  });

  if (unassigned.length > 0) {
    lanes.push({
      key: UNASSIGNED_MILESTONE,
      milestone: null,
      label: 'Unassigned',
      tasks: unassigned,
      doneCount: unassigned.filter((t) => t.data.status === 'done').length,
      totalCount: unassigned.length,
    });
  }

  return lanes;
}
