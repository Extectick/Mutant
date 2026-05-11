import type { LayoutConfig } from 'golden-layout';
import type { WorkspacePanelId, WorkspacePreset } from './workspaceTypes';

const panelTitle: Record<WorkspacePanelId, string> = {
  character_preview: 'Character Preview',
  class_selector: 'Class Selector',
  weapon_preview: 'Weapon',
  stats_table: 'Stats',
  movement_test: 'Movement Test',
  combat_test: 'Combat Test',
  weapon_tuning: 'Weapon Tuning',
  event_log: 'Event Log',
  debug: 'Debug',
};

export const allWorkspacePanelIds = Object.keys(panelTitle) as WorkspacePanelId[];

export function createPanelConfig(id: WorkspacePanelId, size?: number) {
  const config = {
    type: 'component',
    componentType: id,
    title: panelTitle[id],
    isClosable: true,
    header: {
      popout: 'Open in window',
      maximise: 'Maximise',
      close: 'Close',
    },
  };
  return size === undefined ? config : { ...config, size: `${size}%` };
}

export function getWorkspaceLayout(preset: WorkspacePreset): LayoutConfig {
  const root = preset === 'playtest'
    ? playtestRoot()
    : preset === 'debug'
      ? debugRoot()
      : preset === 'ai_screenshot'
        ? aiScreenshotRoot()
        : defaultRoot();

  return {
    root,
    openPopouts: [],
    settings: {
      constrainDragToContainer: false,
      reorderEnabled: true,
      popoutWholeStack: false,
      blockedPopoutsThrowError: false,
      closePopoutsOnUnload: false,
      responsiveMode: 'none',
      tabOverlapAllowance: 0,
      reorderOnTabMenuClick: true,
      tabControlOffset: 8,
      popInOnClose: true,
    },
    dimensions: {
      borderWidth: 6,
      borderGrabWidth: 8,
      defaultMinItemHeight: '160px',
      defaultMinItemWidth: '220px',
      headerHeight: 26,
      dragProxyWidth: 300,
      dragProxyHeight: 200,
    },
    header: {
      show: 'top',
      popout: 'Open in window',
      dock: 'Dock',
      close: 'Close',
      maximise: 'Maximise',
      minimise: 'Minimise',
      tabDropdown: 'Tabs',
    },
  } as unknown as LayoutConfig;
}

function defaultRoot() {
  return {
    type: 'row',
    content: [
      {
        type: 'column',
        size: '22%',
        content: [createPanelConfig('class_selector'), createPanelConfig('weapon_preview')],
      },
      {
        type: 'column',
        size: '54%',
        content: [createPanelConfig('character_preview', 72), createPanelConfig('event_log', 28)],
      },
      {
        type: 'column',
        size: '24%',
        content: [createPanelConfig('stats_table'), createPanelConfig('movement_test'), createPanelConfig('combat_test'), createPanelConfig('weapon_tuning')],
      },
    ],
  };
}

function playtestRoot() {
  return {
    type: 'row',
    content: [
      createPanelConfig('character_preview', 68),
      {
        type: 'column',
        size: '32%',
        content: [createPanelConfig('class_selector'), createPanelConfig('movement_test'), createPanelConfig('combat_test'), createPanelConfig('weapon_tuning'), createPanelConfig('stats_table')],
      },
    ],
  };
}

function debugRoot() {
  return {
    type: 'row',
    content: [
      {
        type: 'column',
        size: '62%',
        content: [createPanelConfig('character_preview', 68), createPanelConfig('event_log', 32)],
      },
      {
        type: 'column',
        size: '38%',
        content: [createPanelConfig('debug'), createPanelConfig('weapon_tuning'), createPanelConfig('stats_table'), createPanelConfig('weapon_preview')],
      },
    ],
  };
}

function aiScreenshotRoot() {
  return {
    type: 'row',
    content: [
      createPanelConfig('character_preview', 76),
      {
        type: 'column',
        size: '24%',
        content: [
          createPanelConfig('combat_test', 22),
          createPanelConfig('event_log', 30),
          createPanelConfig('debug', 48),
        ],
      },
    ],
  };
}
