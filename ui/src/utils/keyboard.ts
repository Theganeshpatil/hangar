export function isEditableElement(target: EventTarget | null): boolean {
  if (!target || typeof Element === 'undefined' || !(target instanceof Element)) {
    return false;
  }
  if (target.closest('dialog:not([open])') !== null) {
    return false;
  }
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  ) {
    return true;
  }
  if (target instanceof HTMLElement && target.isContentEditable) {
    return true;
  }
  return (
    target.closest(
      'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]',
    ) !== null
  );
}

export function isShortcutTargetEditable(e: Pick<KeyboardEvent, 'target'>): boolean {
  if (isEditableElement(e.target)) {
    return true;
  }
  return typeof document !== 'undefined' && isEditableElement(document.activeElement);
}

export function hasOpenModalDialog(): boolean {
  return (
    typeof document !== 'undefined' &&
    document.querySelector('dialog[open]') !== null
  );
}

export function isSaveShortcut(
  e: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey'>,
): boolean {
  return (e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 's';
}
