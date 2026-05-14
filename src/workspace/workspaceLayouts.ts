import type { LayoutConfig } from 'golden-layout';
import type { WorkspacePanelId, WorkspacePreset } from './workspaceTypes';

const panelTitle: Record<WorkspacePanelId, string> = {
  character_preview: 'Character Preview',
  character_details: 'Character',
  playtest_controls: 'Playtest',
  diagnostics: 'Diagnostics',
  weapon_tuning: 'Weapon Tuning',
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
  return createPanelConfig('character_preview');
}

function playtestRoot() {
  return {
    type: 'row',
    content: [
      createPanelConfig('character_preview', 68),
      {
        type: 'column',
        size: '32%',
        content: [createPanelConfig('character_details'), createPanelConfig('playtest_controls'), createPanelConfig('weapon_tuning')],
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
        content: [createPanelConfig('character_preview', 72), createPanelConfig('diagnostics', 28)],
      },
      {
        type: 'column',
        size: '38%',
        content: [createPanelConfig('character_details'), createPanelConfig('playtest_controls'), createPanelConfig('weapon_tuning')],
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
          createPanelConfig('playtest_controls', 34),
          createPanelConfig('diagnostics', 66),
        ],
      },
    ],
  };
}
