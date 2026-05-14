import type { WorkspacePanelId } from './workspaceTypes';

export const WORKSPACE_CURRENT_KEY = 'rpg-slime-phase1-workspace-layout-current-v2';
export const WORKSPACE_DEFAULT_KEY = 'rpg-slime-phase1-workspace-layout-default-v2';
export const WORKSPACE_CLOSED_KEY = 'rpg-slime-phase1-workspace-closed-panels-v2';

export function loadStoredLayout() {
  try {
    const raw = localStorage.getItem(WORKSPACE_CURRENT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveStoredLayout(config: unknown) {
  localStorage.setItem(WORKSPACE_CURRENT_KEY, JSON.stringify(config));
}

export function saveDefaultLayout(config: unknown) {
  localStorage.setItem(WORKSPACE_DEFAULT_KEY, JSON.stringify(config));
}

export function clearStoredLayout() {
  localStorage.removeItem(WORKSPACE_CURRENT_KEY);
}

export function loadClosedPanels(): WorkspacePanelId[] {
  try {
    const raw = localStorage.getItem(WORKSPACE_CLOSED_KEY);
    return raw ? (JSON.parse(raw) as WorkspacePanelId[]) : [];
  } catch {
    return [];
  }
}

export function saveClosedPanels(ids: WorkspacePanelId[]) {
  localStorage.setItem(WORKSPACE_CLOSED_KEY, JSON.stringify(Array.from(new Set(ids))));
}

export function clearClosedPanels() {
  localStorage.removeItem(WORKSPACE_CLOSED_KEY);
}
