import type React from 'react';
import {
  CharacterPreviewPanel,
  CharacterDetailsPanel,
  DiagnosticsPanel,
  PlaytestControlsPanel,
  PanelScroll,
  WeaponTuningPanel,
} from './WorkspacePanels';
import type { WorkspacePanelId } from './workspaceTypes';

export type WorkspacePanelRegistration = {
  id: WorkspacePanelId;
  title: string;
  render: () => React.ReactNode;
};

export const workspacePanels: WorkspacePanelRegistration[] = [
  { id: 'character_preview', title: 'Character Preview', render: () => <CharacterPreviewPanel /> },
  { id: 'character_details', title: 'Character', render: () => <PanelScroll><CharacterDetailsPanel /></PanelScroll> },
  { id: 'playtest_controls', title: 'Playtest', render: () => <PanelScroll><PlaytestControlsPanel /></PanelScroll> },
  { id: 'diagnostics', title: 'Diagnostics', render: () => <PanelScroll><DiagnosticsPanel /></PanelScroll> },
  { id: 'weapon_tuning', title: 'Weapon Tuning', render: () => <PanelScroll><WeaponTuningPanel /></PanelScroll> },
];
