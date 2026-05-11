import { Camera, Download, FlaskConical, RotateCcw, Save, Swords } from 'lucide-react';
import { Button } from '../ui/Button';
import { useConfiguratorStore } from '../../store/useConfiguratorStore';
import type { WorkspacePreset } from '../../workspace/workspaceTypes';

export function TopBar({
  workspacePreset,
  onWorkspacePresetChange,
  onSaveLayout,
  onResetLayout,
  onRestorePanels,
  onClosePopouts,
  onCaptureAiScreenshot,
  onCaptureAiBatch,
  onCaptureQaBatch,
}: {
  workspacePreset: WorkspacePreset;
  onWorkspacePresetChange: (preset: WorkspacePreset) => void;
  onSaveLayout: () => void;
  onResetLayout: () => void;
  onRestorePanels: () => void;
  onClosePopouts: () => void;
  onCaptureAiScreenshot: () => void;
  onCaptureAiBatch: () => void;
  onCaptureQaBatch: () => void;
}) {
  const projectName = useConfiguratorStore((state) => state.projectName);
  const setProjectName = useConfiguratorStore((state) => state.setProjectName);
  const triggerAttack = useConfiguratorStore((state) => state.triggerAttack);
  const resetProject = useConfiguratorStore((state) => state.resetProject);
  const exportProject = useConfiguratorStore((state) => state.exportProject);
  const aiScreenshotStatus = useConfiguratorStore((state) => state.aiScreenshotStatus);

  return (
    <header className="flex min-h-16 flex-wrap items-center gap-3 border-b border-cyan-300/15 bg-slate-950/92 px-4">
      <div className="mr-2 flex items-center gap-2">
        <FlaskConical className="size-5 text-cyan-200" />
        <h1 className="text-base font-semibold tracking-wide text-slate-50">RPG Slime Configurator</h1>
      </div>
      <select
        className="h-9 rounded-md border border-slate-700 bg-slate-950 px-3 text-sm font-semibold uppercase text-cyan-100 outline-none"
        value={workspacePreset}
        onChange={(event) => onWorkspacePresetChange(event.target.value as WorkspacePreset)}
      >
        <option value="default">Default</option>
        <option value="playtest">Playtest</option>
        <option value="debug">Debug</option>
        <option value="ai_screenshot">AI Screenshot</option>
      </select>
      <Button onClick={onSaveLayout}>Save Layout</Button>
      <Button onClick={onResetLayout}>Reset Layout</Button>
      <Button onClick={onRestorePanels}>Restore Panels</Button>
      <Button onClick={onClosePopouts}>Close Popouts</Button>
      <input
        className="h-9 min-w-56 rounded-md border border-slate-600 bg-slate-900 px-3 text-sm text-cyan-100 outline-none focus:border-cyan-300"
        value={projectName}
        aria-label="Project name"
        onChange={(event) => setProjectName(event.target.value)}
      />
      <Button icon={<Swords className="size-4" />} variant="primary" onClick={triggerAttack}>
        Test Attack
      </Button>
      <div className="ml-auto flex gap-2">
        <Button icon={<Save className="size-4" />} onClick={onSaveLayout}>
          Save UI
        </Button>
        <Button icon={<Download className="size-4" />} onClick={exportProject}>
          Export Project
        </Button>
        <Button icon={<Camera className="size-4" />} variant="primary" onClick={onCaptureAiScreenshot} disabled={aiScreenshotStatus === 'preparing' || aiScreenshotStatus === 'capturing'}>
          {aiScreenshotStatus === 'preparing' ? 'Preparing Shot' : aiScreenshotStatus === 'capturing' ? 'Capturing...' : 'Capture AI Shot'}
        </Button>
        <Button icon={<Camera className="size-4" />} onClick={onCaptureAiBatch} disabled={aiScreenshotStatus === 'preparing' || aiScreenshotStatus === 'capturing'}>
          Batch AI Shots
        </Button>
        <Button icon={<Camera className="size-4" />} onClick={onCaptureQaBatch} disabled={aiScreenshotStatus === 'preparing' || aiScreenshotStatus === 'capturing'}>
          Batch QA Shots
        </Button>
        <Button icon={<RotateCcw className="size-4" />} variant="danger" onClick={resetProject}>
          Reset
        </Button>
      </div>
    </header>
  );
}
