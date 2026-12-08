import type { EditorViewMode } from '../types/hub';

export type FleetLayout = 'cards' | 'table';
export type BoardGroupBy = 'none' | 'milestone';

export const FLEET_LAYOUT_KEY = 'hangar.ui.fleetLayout';
export const BOARD_GROUP_BY_KEY = 'hangar.ui.boardGroupBy';
export const EDITOR_VIEW_MODE_KEY = 'hangar.ui.editorViewMode';

function isFleetLayout(value: string): value is FleetLayout {
  return value === 'cards' || value === 'table';
}

function isBoardGroupBy(value: string): value is BoardGroupBy {
  return value === 'none' || value === 'milestone';
}

function isEditorViewMode(value: string): value is EditorViewMode {
  return value === 'edit' || value === 'split' || value === 'preview';
}

function readPreference<T extends string>(
  key: string,
  validate: (val: string) => val is T,
): T | null {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return null;
  }
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) {
      return null;
    }
    return validate(raw) ? raw : null;
  } catch {
    return null;
  }
}

function writePreference(key: string, value: string): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return;
  }
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or security restrictions
  }
}

export function getFleetLayoutPreference(): FleetLayout | null {
  return readPreference(FLEET_LAYOUT_KEY, isFleetLayout);
}

export function setFleetLayoutPreference(value: FleetLayout): void {
  writePreference(FLEET_LAYOUT_KEY, value);
}

export function getBoardGroupByPreference(): BoardGroupBy | null {
  return readPreference(BOARD_GROUP_BY_KEY, isBoardGroupBy);
}

export function setBoardGroupByPreference(value: BoardGroupBy): void {
  writePreference(BOARD_GROUP_BY_KEY, value);
}

export function getEditorViewModePreference(): EditorViewMode | null {
  return readPreference(EDITOR_VIEW_MODE_KEY, isEditorViewMode);
}

export function setEditorViewModePreference(value: EditorViewMode): void {
  writePreference(EDITOR_VIEW_MODE_KEY, value);
}
