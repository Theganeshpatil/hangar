import { ModalDialog } from './ModalDialog';

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

interface ShortcutItem {
  keys: string[];
  description: string;
}

interface ShortcutGroup {
  title: string;
  items: ShortcutItem[];
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Global',
    items: [
      { keys: ['⌘K', 'Ctrl+K'], description: 'Open or close global search' },
      { keys: ['?'], description: 'Show keyboard shortcuts' },
      { keys: ['Esc'], description: 'Close active dialog or search palette' },
    ],
  },
  {
    title: 'Project Workspace',
    items: [
      { keys: ['c'], description: 'Create new task' },
      { keys: ['1'], description: 'Switch to Board tab' },
      { keys: ['2'], description: 'Switch to Table tab' },
      { keys: ['3'], description: 'Switch to Overview tab' },
      { keys: ['4'], description: 'Switch to Docs tab' },
      { keys: ['5'], description: 'Switch to Archive tab' },
      { keys: ['6'], description: 'Switch to Progress Log tab' },
    ],
  },
  {
    title: 'Editors',
    items: [
      {
        keys: ['⌘S', 'Ctrl+S'],
        description: 'Save task, ADR, doc, or project.md',
      },
      { keys: ['Tab'], description: 'Indent inside Markdown editor' },
    ],
  },
];

export function KeyboardShortcutsModal({
  open,
  onClose,
}: KeyboardShortcutsModalProps) {
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Keyboard Shortcuts"
      subtitle="Fast keyboard navigation across Hangar workspaces and editors"
    >
      <div className="space-y-5">
        {SHORTCUT_GROUPS.map((group) => (
          <section key={group.title} aria-label={group.title}>
            <h2 className="mb-2 text-xs font-semibold tracking-wide text-[var(--text-muted)] uppercase">
              {group.title}
            </h2>
            <ul className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
              {group.items.map((item) => (
                <li
                  key={`${group.title}:${item.description}`}
                  className="flex items-center justify-between gap-4 px-3.5 py-2 text-xs"
                >
                  <span className="text-[var(--text-primary)]">
                    {item.description}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    {item.keys.map((keyLabel, idx) => (
                      <span
                        key={keyLabel}
                        className="inline-flex items-center gap-1.5"
                      >
                        {idx > 0 ? (
                          <span className="text-[11px] text-[var(--text-muted)]">
                            /
                          </span>
                        ) : null}
                        <kbd className="hangar-kbd">{keyLabel}</kbd>
                      </span>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </ModalDialog>
  );
}
