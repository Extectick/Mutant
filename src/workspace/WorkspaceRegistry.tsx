import type React from 'react';
import {
  CharacterPreviewPanel,
  ClassSelectorPanel,
  CombatTestPanel,
  DebugPanel,
  EventLogPanel,
  MovementTestPanel,
  PanelScroll,
  StatsTablePanel,
  WeaponTuningPanel,
  WeaponPreviewPanel,
} from './WorkspacePanels';
import type { WorkspacePanelId } from './workspaceTypes';

export type WorkspacePanelRegistration = {
  id: WorkspacePanelId;
  title: string;
  render: () => React.ReactNode;
};

export const workspacePanels: WorkspacePanelRegistration[] = [
  { id: 'character_preview', title: 'Character Preview', render: () => <CharacterPreviewPanel /> },
  { id: 'class_selector', title: 'Class Selector', render: () => <PanelScroll><ClassSelectorPanel /></PanelScroll> },
  { id: 'weapon_preview', title: 'Weapon', render: () => <PanelScroll><WeaponPreviewPanel /></PanelScroll> },
  { id: 'stats_table', title: 'Stats', render: () => <PanelScroll><StatsTablePanel /></PanelScroll> },
  { id: 'movement_test', title: 'Movement Test', render: () => <PanelScroll><MovementTestPanel /></PanelScroll> },
  { id: 'combat_test', title: 'Combat Test', render: () => <PanelScroll><CombatTestPanel /></PanelScroll> },
  { id: 'weapon_tuning', title: 'Weapon Tuning', render: () => <PanelScroll><WeaponTuningPanel /></PanelScroll> },
  { id: 'event_log', title: 'Event Log', render: () => <PanelScroll><EventLogPanel /></PanelScroll> },
  { id: 'debug', title: 'Debug', render: () => <PanelScroll><DebugPanel /></PanelScroll> },
];
