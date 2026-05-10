import { useRef, useState } from 'react';
import { TopBar } from '../components/layout/TopBar';
import { WorkspaceShell, type WorkspaceApi } from '../workspace/WorkspaceShell';
import type { WorkspacePreset } from '../workspace/workspaceTypes';

export function App() {
  const workspaceRef = useRef<WorkspaceApi | null>(null);
  const [preset, setPreset] = useState<WorkspacePreset>('default');
  const isPopoutWindow = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('gl-window');

  const loadPreset = (nextPreset: WorkspacePreset) => {
    setPreset(nextPreset);
    workspaceRef.current?.loadPreset(nextPreset);
  };

  return (
    <div className="flex h-screen min-h-screen flex-col overflow-hidden bg-slate-950 text-slate-100">
      {!isPopoutWindow && (
        <TopBar
          workspacePreset={preset}
          onWorkspacePresetChange={loadPreset}
          onSaveLayout={() => workspaceRef.current?.saveLayout()}
          onResetLayout={() => workspaceRef.current?.resetLayout()}
          onRestorePanels={() => workspaceRef.current?.restoreClosedPanels()}
          onClosePopouts={() => workspaceRef.current?.closePopouts()}
        />
      )}
      <WorkspaceShell ref={workspaceRef} />
    </div>
  );
}
