import { useCallback, useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { GoldenLayout, type ComponentContainer, type LayoutConfig } from 'golden-layout';
import { workspacePanels } from './WorkspaceRegistry';
import { allWorkspacePanelIds, createPanelConfig, getWorkspaceLayout } from './workspaceLayouts';
import type { WorkspacePanelId, WorkspacePreset } from './workspaceTypes';
import { clearClosedPanels, clearStoredLayout, loadClosedPanels, loadStoredLayout, saveClosedPanels, saveDefaultLayout, saveStoredLayout } from './workspaceStorage';
import { createWorkspaceBridge, type WorkspaceBridgeMessage } from './workspaceBridge';
import { applyConfiguratorSnapshot, getConfiguratorSnapshot, useConfiguratorStore, type ConfiguratorSnapshot } from '../store/useConfiguratorStore';

export type WorkspaceApi = {
  loadPreset: (preset: WorkspacePreset) => void;
  saveLayout: () => boolean;
  resetLayout: () => void;
  restoreClosedPanels: () => void;
  closePopouts: () => void;
};

type MountedPanel = {
  root: Root;
  element: HTMLElement;
};

export const WorkspaceShell = forwardRef<WorkspaceApi>(function WorkspaceShell(_, ref) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const layoutRef = useRef<GoldenLayout | null>(null);
  const mountedRef = useRef(new Map<ComponentContainer, MountedPanel>());
  const currentPresetRef = useRef<WorkspacePreset>('default');
  const saveTimerRef = useRef<number | null>(null);
  const bridgeSourceRef = useRef(`workspace-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const applyingBridgeSnapshotRef = useRef(false);
  const bridgePostRef = useRef<((message: WorkspaceBridgeMessage) => void) | null>(null);

  const mountLayout = useCallback((config: LayoutConfig) => {
    const host = hostRef.current;
    if (!host) return;

    cleanupLayout(layoutRef.current, mountedRef.current);
    host.innerHTML = '';

    const mountComponent = (container: ComponentContainer, componentType: unknown) => {
      const panelId = typeof componentType === 'string' ? componentType : '';
      const panel = workspacePanels.find((item) => item.id === panelId);
      const element = document.createElement('div');
      element.className = 'workspace-panel-root';
      container.element.appendChild(element);
      const root = createRoot(element);
      root.render(panel ? <>{panel.render()}</> : <UnknownPanel panelId={panelId} />);
      mountedRef.current.set(container, { root, element });
      return { virtual: false, component: { rootHtmlElement: element } };
    };

    const unmountComponent = (container: ComponentContainer) => {
      const mounted = mountedRef.current.get(container);
      if (mounted) {
        window.setTimeout(() => mounted.root.unmount(), 0);
        mounted.element.remove();
        mountedRef.current.delete(container);
      }
    };

    const layout = new GoldenLayout(
      host,
      (container, itemConfig) => mountComponent(container, itemConfig.componentType),
      (container) => unmountComponent(container),
    );
    layoutRef.current = layout;

    layout.on('stateChanged', () => {
      if (layout.isSubWindow) return;
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        try {
          const saved = layout.saveLayout();
          saveStoredLayout(saved);
          saveClosedPanels(findClosedPanels(saved));
        } catch {
          saveClosedPanels([]);
        }
      }, 250);
    });

    if (!layout.isSubWindow) {
      try {
        layout.loadLayout(config);
      } catch (error) {
        console.warn('Workspace layout failed to load, resetting to Default preset.', error);
        clearStoredLayout();
        clearClosedPanels();
        layout.loadLayout(getWorkspaceLayout('default'));
      }
    }
    saveDefaultLayout(getWorkspaceLayout('default'));
  }, []);

  useEffect(() => {
    const stored = loadStoredLayout();
    mountLayout((stored ?? getWorkspaceLayout('default')) as LayoutConfig);
    const bridge = createWorkspaceBridge((message) => {
      if (message.source === bridgeSourceRef.current) return;
      if (message.type === 'request_snapshot') {
        bridge.post({ type: 'snapshot', source: bridgeSourceRef.current, payload: getConfiguratorSnapshot() });
        return;
      }
      if (message.type === 'close_popouts') {
        if (layoutRef.current?.isSubWindow) window.close();
        return;
      }
      if (message.type === 'snapshot' && isConfiguratorSnapshot(message.payload)) {
        applyingBridgeSnapshotRef.current = true;
        applyConfiguratorSnapshot(message.payload);
        window.setTimeout(() => {
          applyingBridgeSnapshotRef.current = false;
        }, 0);
      }
    });
    bridgePostRef.current = bridge.post;
    const mounted = mountedRef.current;
    const unsubscribe = useConfiguratorStore.subscribe(() => {
      if (!bridge.available || applyingBridgeSnapshotRef.current) return;
      bridge.post({ type: 'snapshot', source: bridgeSourceRef.current, payload: getConfiguratorSnapshot() });
    });

    if (bridge.available) {
      bridge.post({ type: 'request_snapshot', source: bridgeSourceRef.current });
    }

    const beforeUnload = () => {
      layoutRef.current?.closeAllOpenPopouts();
      bridge.close();
    };
    window.addEventListener('beforeunload', beforeUnload);

    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      unsubscribe();
      bridgePostRef.current = null;
      bridge.close();
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      cleanupLayout(layoutRef.current, mounted);
      layoutRef.current = null;
    };
  }, [mountLayout]);

  useImperativeHandle(ref, () => ({
    loadPreset: (preset) => {
      currentPresetRef.current = preset;
      clearClosedPanels();
      mountLayout(getWorkspaceLayout(preset));
    },
    saveLayout: () => {
      const layout = layoutRef.current;
      if (!layout) return false;
      try {
        const saved = layout.saveLayout();
        saveStoredLayout(saved);
        saveClosedPanels(findClosedPanels(saved));
        return true;
      } catch (error) {
        console.warn('Workspace layout failed to save.', error);
        return false;
      }
    },
    resetLayout: () => {
      clearStoredLayout();
      clearClosedPanels();
      mountLayout(getWorkspaceLayout(currentPresetRef.current));
    },
    restoreClosedPanels: () => {
      const layout = layoutRef.current;
      if (!layout) return;
      const closed = loadClosedPanels();
      const ids = closed.length > 0 ? closed : findClosedPanels(layout.saveLayout());
      for (const id of ids) {
        layout.addComponent(id, undefined, titleForPanel(id));
      }
      clearClosedPanels();
    },
    closePopouts: () => {
      layoutRef.current?.closeAllOpenPopouts();
      bridgePostRef.current?.({ type: 'close_popouts', source: bridgeSourceRef.current });
    },
  }), [mountLayout]);

  return <div ref={hostRef} className="workspace-shell" />;
});

function cleanupLayout(layout: GoldenLayout | null, mounted: Map<ComponentContainer, MountedPanel>) {
  for (const item of mounted.values()) {
    window.setTimeout(() => item.root.unmount(), 0);
    item.element.remove();
  }
  mounted.clear();
  layout?.destroy();
}

function titleForPanel(id: WorkspacePanelId) {
  return createPanelConfig(id).title;
}

function findClosedPanels(config: unknown): WorkspacePanelId[] {
  const active = new Set<string>();
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const record = node as Record<string, unknown>;
    if (record.type === 'component') {
      const componentType = record.componentType;
      if (typeof componentType === 'string') active.add(componentType);
    }
    const content = record.content;
    if (Array.isArray(content)) content.forEach(visit);
    const root = record.root;
    if (root) visit(root);
  };
  visit(config);
  return allWorkspacePanelIds.filter((id) => !active.has(id));
}

function UnknownPanel({ panelId }: { panelId: string }) {
  return (
    <div className="h-full overflow-auto p-3 text-xs text-amber-200">
      Unknown workspace panel: <span className="font-mono">{panelId || 'empty id'}</span>
    </div>
  );
}

function isConfiguratorSnapshot(value: unknown): value is ConfiguratorSnapshot {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    record.schemaVersion === 2 &&
    typeof record.projectName === 'string' &&
    typeof record.world === 'object' &&
    typeof record.showGrid === 'boolean' &&
    typeof record.showAxes === 'boolean' &&
    typeof record.debugMode === 'boolean' &&
    Array.isArray(record.log)
  );
}
