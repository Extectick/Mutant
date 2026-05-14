import type React from 'react';
import { Bug, Camera, Download, FlaskConical, RotateCcw, Save, Swords, X } from 'lucide-react';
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
  layoutSaveStatus,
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
  layoutSaveStatus: 'idle' | 'saved' | 'error';
}) {
  const projectName = useConfiguratorStore((state) => state.projectName);
  const setProjectName = useConfiguratorStore((state) => state.setProjectName);
  const triggerAttack = useConfiguratorStore((state) => state.triggerAttack);
  const resetProject = useConfiguratorStore((state) => state.resetProject);
  const exportProject = useConfiguratorStore((state) => state.exportProject);
  const aiScreenshotStatus = useConfiguratorStore((state) => state.aiScreenshotStatus);
  const debugMode = useConfiguratorStore((state) => state.debugMode);
  const toggleDebug = useConfiguratorStore((state) => state.toggleDebug);
  const captureBusy = aiScreenshotStatus === 'preparing' || aiScreenshotStatus === 'capturing';
  const saveTitle = layoutSaveStatus === 'saved' ? 'Layout saved' : layoutSaveStatus === 'error' ? 'Layout save failed' : 'Save layout';

  return (
    <header className="flex h-11 shrink-0 items-center gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-700/80 bg-[#111827] px-2 text-slate-200 shadow-[inset_0_-1px_0_rgba(255,255,255,0.03)]">
      <div className="flex h-full items-center gap-2 border-r border-slate-700/80 pr-3">
        <FlaskConical className="size-4 text-cyan-200" />
        <h1 className="text-[13px] font-semibold text-slate-100">Mutant</h1>
      </div>

      <ToolbarGroup>
        <select
          className="h-7 min-w-28 rounded border border-slate-600 bg-slate-950 px-2 text-[12px] font-medium text-slate-100 outline-none transition focus:border-cyan-300"
          value={workspacePreset}
          aria-label="Workspace preset"
          title="Workspace preset"
          onChange={(event) => onWorkspacePresetChange(event.target.value as WorkspacePreset)}
        >
          <option value="default">Default</option>
          <option value="playtest">Playtest</option>
          <option value="debug">Debug</option>
          <option value="ai_screenshot">AI Shot</option>
        </select>
      </ToolbarGroup>

      <ToolbarGroup>
        <ToolbarButton icon={<Save className="size-4" />} label={saveTitle} onClick={onSaveLayout} tone={layoutSaveStatus === 'error' ? 'danger' : layoutSaveStatus === 'saved' ? 'active' : 'normal'} />
        <ToolbarButton icon={<RotateCcw className="size-4" />} label="Reset layout" onClick={onResetLayout} />
        <ToolbarButton label="Restore closed panels" onClick={onRestorePanels}>Panels</ToolbarButton>
        <ToolbarButton icon={<X className="size-4" />} label="Close popout windows" onClick={onClosePopouts} />
      </ToolbarGroup>

      <ToolbarGroup className="min-w-0 flex-1">
        <input
          className="h-7 w-full max-w-64 min-w-32 rounded border border-slate-700 bg-slate-950/80 px-2 text-[12px] text-slate-200 outline-none transition placeholder:text-slate-500 focus:border-cyan-300"
          value={projectName}
          aria-label="Project name"
          title="Project name"
          onChange={(event) => setProjectName(event.target.value)}
        />
      </ToolbarGroup>

      <ToolbarGroup>
        <ToolbarButton icon={<Bug className="size-4" />} label={debugMode ? 'Disable debug view' : 'Enable debug view'} onClick={toggleDebug} tone={debugMode ? 'active' : 'normal'} />
        <ToolbarButton icon={<Swords className="size-4" />} label="Test attack" onClick={triggerAttack} tone="active" />
      </ToolbarGroup>

      <ToolbarGroup>
        <ToolbarButton icon={<Download className="size-4" />} label="Export project" onClick={exportProject} />
        <ToolbarButton icon={<Camera className="size-4" />} label={captureBusy ? aiScreenshotStatus === 'preparing' ? 'Preparing screenshot' : 'Capturing screenshot' : 'Capture AI screenshot'} onClick={onCaptureAiScreenshot} disabled={captureBusy} tone="active" />
        <ToolbarButton label="Batch AI screenshots" onClick={onCaptureAiBatch} disabled={captureBusy}>AI</ToolbarButton>
        <ToolbarButton label="Batch QA screenshots" onClick={onCaptureQaBatch} disabled={captureBusy}>QA</ToolbarButton>
      </ToolbarGroup>

      <ToolbarGroup last>
        <ToolbarButton icon={<RotateCcw className="size-4" />} label="Reset project" onClick={resetProject} tone="danger" />
      </ToolbarGroup>
    </header>
  );
}

function ToolbarGroup({ children, className = '', last = false }: { children: React.ReactNode; className?: string; last?: boolean }) {
  return (
    <div className={`flex h-full shrink-0 items-center gap-1 ${last ? '' : 'border-r border-slate-700/80 pr-2'} ${className}`}>
      {children}
    </div>
  );
}

function ToolbarButton({
  icon,
  label,
  children,
  onClick,
  disabled,
  tone = 'normal',
}: {
  icon?: React.ReactNode;
  label: string;
  children?: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?: 'normal' | 'active' | 'danger';
}) {
  const toneClass = {
    normal: 'border-slate-700 bg-slate-800/60 text-slate-200 hover:border-slate-500 hover:bg-slate-700/80',
    active: 'border-cyan-400/45 bg-cyan-400/10 text-cyan-100 hover:bg-cyan-400/18',
    danger: 'border-rose-400/45 bg-rose-500/10 text-rose-100 hover:bg-rose-500/20',
  }[tone];

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-7 min-w-7 items-center justify-center gap-1 rounded border px-2 text-[12px] font-medium transition disabled:cursor-not-allowed disabled:opacity-45 ${toneClass}`}
    >
      {icon}
      {children && <span>{children}</span>}
    </button>
  );
}
