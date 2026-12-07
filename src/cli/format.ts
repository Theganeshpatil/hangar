import type { TaskListItem } from '../core/index.js';

function padCell(value: string, width: number): string {
  return value.length >= width ? value : value + ' '.repeat(width - value.length);
}

/**
 * Formats active tasks into a compact plain-text table (~20 tokens/task).
 */
export function formatTaskTable(tasks: TaskListItem[]): string {
  if (tasks.length === 0) {
    return 'No active tasks.';
  }

  const rows = tasks.map((task) => ({
    id: task.id,
    status: task.status,
    priority: task.priority,
    milestone: task.milestone ?? '-',
    title: task.title,
  }));

  const idW = Math.max(2, ...rows.map((r) => r.id.length));
  const statusW = Math.max(6, ...rows.map((r) => r.status.length));
  const priW = Math.max(3, ...rows.map((r) => r.priority.length));
  const msW = Math.max(9, ...rows.map((r) => r.milestone.length));

  const header = [
    padCell('ID', idW),
    padCell('STATUS', statusW),
    padCell('PRI', priW),
    padCell('MILESTONE', msW),
    'TITLE',
  ].join('  ');

  const lines = rows.map((r) =>
    [
      padCell(r.id, idW),
      padCell(r.status, statusW),
      padCell(r.priority, priW),
      padCell(r.milestone, msW),
      r.title,
    ].join('  '),
  );

  return [header, ...lines].join('\n');
}
