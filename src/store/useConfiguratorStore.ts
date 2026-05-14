import { create } from 'zustand';
import { slimeClasses } from '../game/classes';
import { initialMotion } from '../game/movement';
import type {
  ActiveMeleeAttackState,
  CharacterClassId,
  CharacterModelId,
  GameEntity,
  MeleeArcState,
  MovementInput,
  SlimeClassId,
  SlimeMotionState,
  TrainingDummyState,
  WeaponId,
  WeaponKind,
  WeaponPose,
  WeaponPoseKey,
  WeaponTuning,
} from '../game/types';
import type { WorkspacePreset } from '../workspace/workspaceTypes';
import { clonePose, cloneWeaponTuning, loadWeaponTuning, saveWeaponTuning, saveWeaponTuningToFiles } from '../game/weaponTuning';
import { downloadJson } from '../utils/exportJson';
import {
  createGameWorld,
  equipSelectedWeapon,
  findEntityById,
  gameWorld,
  getDisposition,
  getPlayerCharacter,
  getSelectedCharacter,
  getTrainingDummy,
  hydrateGameWorld,
  resetGameWorld,
  resetTrainingDummy,
  runSimulation,
  selectSelectedModel,
  serializeGameWorld,
  setCaptureRuntime,
  triggerEntityAttack,
  updateSelectedClass,
  type GameWorldState,
  type SerializableGameWorld,
} from '../game/world';

const debugStorageKey = 'mutant-debug-enabled-v1';

export type WeaponEditMode = 'translate' | 'rotate';
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export type GameCameraState = {
  yaw: number;
  pitch: number;
  distance: number;
  targetDistance: number;
  sensitivity: number;
  zoomSensitivity: number;
  minDistance: number;
  maxDistance: number;
  minPitch: number;
  maxPitch: number;
};

export type ConfiguratorSnapshotV2 = {
  schemaVersion: 2;
  projectName: string;
  world: SerializableGameWorld;
  showCombatDebug: boolean;
  weaponTuning: WeaponTuning;
  weaponEditing: {
    active: boolean;
    weaponKind: WeaponKind;
    poseKey: WeaponPoseKey;
    mode: WeaponEditMode;
  };
  weaponTuningSave: {
    status: SaveStatus;
    message: string;
  };
  showGrid: boolean;
  showAxes: boolean;
  debugMode: boolean;
  camera: GameCameraState;
  workspacePreset: WorkspacePreset;
  aiScreenshotStatus: 'idle' | 'preparing' | 'capturing' | 'saved' | 'error';
  aiScreenshotLabel: string;
  aiScreenshotNote: string;
  log: string[];
};

export type ConfiguratorSnapshot = ConfiguratorSnapshotV2;

export type CaptureRuntimePayload = {
  classId: CharacterClassId;
  motion: SlimeMotionState;
  projectiles?: Array<{ kind: 'arrow' | 'magic_orb'; position: [number, number, number]; velocity: [number, number, number]; life: number }>;
  meleeArcs?: Array<Omit<MeleeArcState, 'ownerId'>>;
  activeMeleeAttack?: ActiveMeleeAttackState;
  comboRestartTimer?: number;
  dummy?: Partial<{ position: [number, number, number]; health: number; hitFlash: number; lastDamage: number }>;
};

export type ConfiguratorState = {
  projectName: string;
  gameWorld: GameWorldState;
  worldRevision: number;
  showCombatDebug: boolean;
  weaponTuning: WeaponTuning;
  weaponEditing: {
    active: boolean;
    weaponKind: WeaponKind;
    poseKey: WeaponPoseKey;
    mode: WeaponEditMode;
  };
  weaponTuningSave: {
    status: SaveStatus;
    message: string;
  };
  showGrid: boolean;
  showAxes: boolean;
  debugMode: boolean;
  camera: GameCameraState;
  gameInputLocked: boolean;
  escMenuOpen: boolean;
  workspacePreset: WorkspacePreset;
  aiScreenshotStatus: 'idle' | 'preparing' | 'capturing' | 'saved' | 'error';
  aiScreenshotLabel: string;
  aiScreenshotNote: string;
  log: string[];
  setProjectName: (projectName: string) => void;
  selectClass: (classId: SlimeClassId) => void;
  equipWeapon: (weaponId: WeaponId) => void;
  selectModel: (modelId: CharacterModelId) => void;
  updateSimulation: (dt: number, input: MovementInput) => void;
  triggerMoveTest: () => void;
  triggerJumpTest: () => void;
  triggerHurtTest: () => void;
  triggerAttack: () => void;
  beginWeaponEditing: (weaponKind: WeaponKind, poseKey: WeaponPoseKey) => void;
  endWeaponEditing: () => void;
  setWeaponEditMode: (mode: WeaponEditMode) => void;
  setWeaponPoseValue: (weaponKind: WeaponKind, poseKey: WeaponPoseKey, transformKey: keyof WeaponPose, axis: 0 | 1 | 2, value: number) => void;
  setWeaponPoseTransform: (weaponKind: WeaponKind, poseKey: WeaponPoseKey, position: [number, number, number], rotation: [number, number, number]) => void;
  setWeaponPreviewMode: (previewMode: WeaponTuning['previewMode']) => void;
  resetWeaponTuning: () => void;
  saveWeaponTuningDefaults: () => Promise<void>;
  toggleGrid: () => void;
  toggleAxes: () => void;
  toggleDebug: () => void;
  setDebugMode: (enabled: boolean) => void;
  toggleCombatDebug: () => void;
  rotateCamera: (movementX: number, movementY: number) => void;
  zoomCamera: (wheelDeltaY: number) => void;
  setGameInputLocked: (locked: boolean) => void;
  openEscMenu: () => void;
  closeEscMenu: () => void;
  triggerForwardHop: (cameraYaw: number) => void;
  setWorkspacePreset: (preset: WorkspacePreset) => void;
  setAiScreenshotStatus: (status: ConfiguratorSnapshot['aiScreenshotStatus']) => void;
  setAiScreenshotLabel: (label: string) => void;
  setAiScreenshotNote: (note: string) => void;
  resetDummy: () => void;
  resetProject: () => void;
  exportProject: () => void;
  setCaptureRuntime: (payload: CaptureRuntimePayload) => void;
};

function pushLog(entries: string[], message: string) {
  return message ? [message, ...entries].slice(0, 50) : entries;
}

function bump(state: ConfiguratorState) {
  return state.worldRevision + 1;
}

const defaultCameraState: GameCameraState = {
  yaw: 0.66,
  pitch: 0.5,
  distance: 9.2,
  targetDistance: 9.2,
  sensitivity: 0.0028,
  zoomSensitivity: 0.004,
  minDistance: 2.4,
  maxDistance: 18,
  minPitch: 0.16,
  maxPitch: 1.15,
};

export const useConfiguratorStore = create<ConfiguratorState>((set, get) => ({
  projectName: 'RPG Slime Phase 1',
  gameWorld,
  worldRevision: 0,
  showCombatDebug: loadDebugPreference(),
  weaponTuning: loadWeaponTuning(),
  weaponEditing: {
    active: false,
    weaponKind: 'sword',
    poseKey: 'defaultPose',
    mode: 'translate',
  },
  weaponTuningSave: {
    status: 'idle',
    message: '',
  },
  showGrid: loadDebugPreference(),
  showAxes: false,
  debugMode: loadDebugPreference(),
  camera: { ...defaultCameraState },
  gameInputLocked: false,
  escMenuOpen: false,
  workspacePreset: 'default',
  aiScreenshotStatus: 'idle',
  aiScreenshotLabel: '',
  aiScreenshotNote: '',
  log: ['[boot] ready', '[hint] move=WASD jump=Space attack=button'],

  setProjectName: (projectName) => set({ projectName }),
  selectClass: (classId) =>
    set((state) => {
      updateSelectedClass(state.gameWorld, classId);
      return {
        worldRevision: bump(state),
        log: pushLog(state.log, `[class] id=${classId}`),
      };
    }),
  equipWeapon: (weaponId) =>
    set((state) => {
      equipSelectedWeapon(state.gameWorld, weaponId);
      return {
        worldRevision: bump(state),
        log: pushLog(state.log, `[equipment] mainHand=${weaponId}`),
      };
    }),
  selectModel: (modelId) =>
    set((state) => {
      selectSelectedModel(state.gameWorld, modelId);
      return {
        worldRevision: bump(state),
        log: pushLog(state.log, `[model] id=${modelId}`),
      };
    }),
  updateSimulation: (dt, input) =>
    set((state) => {
      runSimulation(state.gameWorld, dt, input);
      return { worldRevision: bump(state) };
    }),
  triggerMoveTest: () =>
    set((state) => {
      const character = selectSelectedCharacter(state);
      if (!character?.motion || !character.stats) return state;
      character.motion = {
        ...character.motion,
        action: 'crouch',
        actionTimer: 0.35,
        velocity: [0, character.motion.velocity[1], -character.stats.speed],
      };
      state.gameWorld.world.update(character);
      return {
        worldRevision: bump(state),
        log: pushLog(state.log, '[move.test] hop-pulse'),
      };
    }),
  triggerJumpTest: () =>
    set((state) => {
      const character = selectSelectedCharacter(state);
      if (!character?.motion) return state;
      character.motion = {
        ...character.motion,
        velocity: [character.motion.velocity[0], 8.5, character.motion.velocity[2]],
        grounded: false,
        action: 'jump',
        actionTimer: 0.28,
      };
      state.gameWorld.world.update(character);
      return {
        worldRevision: bump(state),
        log: pushLog(state.log, '[jump.test] impulse=8.5'),
      };
    }),
  triggerHurtTest: () =>
    set((state) => {
      const character = selectSelectedCharacter(state);
      if (!character?.motion || !character.combat) return state;
      character.motion = {
        ...character.motion,
        velocity: [0, 2.2, 2.6],
        grounded: false,
        action: 'hurt',
        actionTimer: 0.42,
        squash: 0.8,
        stretch: 1.14,
      };
      character.combat.activeMeleeAttack = null;
      state.gameWorld.world.update(character);
      return {
        worldRevision: bump(state),
        log: pushLog(state.log, '[hurt.test] recoil=player'),
      };
    }),
  triggerAttack: () =>
    set((state) => {
      const log = triggerEntityAttack(state.gameWorld);
      return {
        worldRevision: bump(state),
        log: pushLog(state.log, log),
      };
    }),
  beginWeaponEditing: (weaponKind, poseKey) =>
    set((state) => {
      equipSelectedWeapon(state.gameWorld, weaponKind);
      const previewMode: WeaponTuning['previewMode'] = poseKey === 'defaultPose' ? 'default' : 'attack';
      const weaponTuning = {
        ...state.weaponTuning,
        previewMode,
      };
      saveWeaponTuning(weaponTuning);
      return {
        worldRevision: bump(state),
        weaponTuning,
        weaponEditing: {
          active: true,
          weaponKind,
          poseKey,
          mode: state.weaponEditing.mode,
        },
        weaponTuningSave: {
          status: 'idle',
          message: '',
        },
        log: pushLog(state.log, `[weapon.edit] kind=${weaponKind} pose=${previewMode}`),
      };
    }),
  endWeaponEditing: () =>
    set((state) => ({
      weaponEditing: {
        ...state.weaponEditing,
        active: false,
      },
      log: pushLog(state.log, '[weapon.edit] stopped'),
    })),
  setWeaponEditMode: (mode) =>
    set((state) => ({
      weaponEditing: {
        ...state.weaponEditing,
        mode,
      },
    })),
  setWeaponPoseValue: (weaponKind, poseKey, transformKey, axis, value) =>
    set((state) => {
      const pose = clonePose(state.weaponTuning.weapons[weaponKind][poseKey]);
      pose[transformKey][axis] = Number.isFinite(value) ? value : 0;
      const weaponTuning = {
        ...state.weaponTuning,
        weapons: {
          ...state.weaponTuning.weapons,
          [weaponKind]: {
            ...state.weaponTuning.weapons[weaponKind],
            [poseKey]: pose,
          },
        },
      };
      saveWeaponTuning(weaponTuning);
      return {
        weaponTuning,
        weaponTuningSave: { status: 'idle' as const, message: '' },
      };
    }),
  setWeaponPoseTransform: (weaponKind, poseKey, position, rotation) =>
    set((state) => {
      const pose = clonePose(state.weaponTuning.weapons[weaponKind][poseKey]);
      pose.position = position;
      pose.rotation = rotation;
      const weaponTuning = {
        ...state.weaponTuning,
        weapons: {
          ...state.weaponTuning.weapons,
          [weaponKind]: {
            ...state.weaponTuning.weapons[weaponKind],
            [poseKey]: pose,
          },
        },
      };
      saveWeaponTuning(weaponTuning);
      return {
        weaponTuning,
      };
    }),
  setWeaponPreviewMode: (previewMode) =>
    set((state) => {
      const weaponTuning = {
        ...state.weaponTuning,
        previewMode,
      };
      saveWeaponTuning(weaponTuning);
      return { weaponTuning };
    }),
  resetWeaponTuning: () => {
    const weaponTuning = cloneWeaponTuning();
    saveWeaponTuning(weaponTuning);
    set((state) => ({
      weaponTuning,
      weaponEditing: {
        ...state.weaponEditing,
        active: false,
      },
      weaponTuningSave: { status: 'idle', message: '' },
    }));
  },
  saveWeaponTuningDefaults: async () => {
    const weaponTuning = get().weaponTuning;
    set({ weaponTuningSave: { status: 'saving', message: 'Saving to files...' } });
    try {
      await saveWeaponTuningToFiles(weaponTuning);
      set((state) => ({
        weaponTuningSave: { status: 'saved', message: 'Saved to src/game/weaponTuning.ts' },
        log: pushLog(state.log, '[weapon.save] ok target=src/game/weaponTuning.ts'),
      }));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Save failed';
      set((state) => ({
        weaponTuningSave: { status: 'error', message },
        log: pushLog(state.log, `[weapon.save] error="${message}"`),
      }));
    }
  },
  toggleGrid: () => set((state) => ({ showGrid: !state.showGrid })),
  toggleAxes: () => set((state) => ({ showAxes: !state.showAxes })),
  toggleDebug: () =>
    set((state) => {
      const enabled = !state.debugMode;
      saveDebugPreference(enabled);
      return { debugMode: enabled, showCombatDebug: enabled, showGrid: enabled, showAxes: false };
    }),
  setDebugMode: (enabled) =>
    set(() => {
      saveDebugPreference(enabled);
      return { debugMode: enabled, showCombatDebug: enabled, showGrid: enabled, showAxes: false };
    }),
  toggleCombatDebug: () =>
    set((state) => {
      const enabled = !state.showCombatDebug;
      saveDebugPreference(enabled);
      return { debugMode: enabled, showCombatDebug: enabled, showGrid: enabled, showAxes: false };
    }),
  rotateCamera: (movementX, movementY) =>
    set((state) => ({
      camera: {
        ...state.camera,
        yaw: state.camera.yaw - movementX * state.camera.sensitivity,
        pitch: clamp(state.camera.pitch + movementY * state.camera.sensitivity, state.camera.minPitch, state.camera.maxPitch),
      },
    })),
  zoomCamera: (wheelDeltaY) =>
    set((state) => ({
      camera: {
        ...state.camera,
        targetDistance: clamp(state.camera.targetDistance + wheelDeltaY * state.camera.zoomSensitivity, state.camera.minDistance, state.camera.maxDistance),
      },
    })),
  setGameInputLocked: (gameInputLocked) => set({ gameInputLocked }),
  openEscMenu: () => set({ escMenuOpen: true, gameInputLocked: false }),
  closeEscMenu: () => set({ escMenuOpen: false }),
  triggerForwardHop: (cameraYaw) =>
    set((state) => {
      const character = selectPlayerCharacter(state);
      if (!character?.motion || !character.stats) return state;
      character.motion = {
        ...character.motion,
        action: 'jump',
        actionTimer: 0.22,
        velocity: [
          -Math.sin(cameraYaw) * character.stats.speed,
          Math.max(character.motion.velocity[1], 4.2),
          -Math.cos(cameraYaw) * character.stats.speed,
        ],
        grounded: false,
      };
      state.gameWorld.world.update(character);
      return {
        worldRevision: bump(state),
        log: pushLog(state.log, '[move.hop] input=shift'),
      };
    }),
  setWorkspacePreset: (workspacePreset) => set((state) => ({ workspacePreset, log: pushLog(state.log, `[workspace] preset=${workspacePreset}`) })),
  setAiScreenshotStatus: (aiScreenshotStatus) => set({ aiScreenshotStatus }),
  setAiScreenshotLabel: (aiScreenshotLabel) => set({ aiScreenshotLabel }),
  setAiScreenshotNote: (aiScreenshotNote) => set({ aiScreenshotNote }),
  resetDummy: () =>
    set((state) => {
      resetTrainingDummy(state.gameWorld);
      return { worldRevision: bump(state), log: pushLog(state.log, '[dummy] reset') };
    }),
  resetProject: () => {
    const weaponTuning = cloneWeaponTuning();
    saveWeaponTuning(weaponTuning);
    set((state) => {
      resetGameWorld(state.gameWorld, createGameWorld());
      return {
        projectName: 'RPG Slime Phase 1',
        worldRevision: bump(state),
        showCombatDebug: state.debugMode,
        weaponTuning,
        weaponEditing: {
          active: false,
          weaponKind: 'sword',
          poseKey: 'defaultPose',
          mode: 'translate',
        },
        weaponTuningSave: { status: 'idle', message: '' },
        showGrid: state.debugMode,
        showAxes: false,
        debugMode: state.debugMode,
        camera: { ...defaultCameraState },
        gameInputLocked: false,
        escMenuOpen: false,
        workspacePreset: 'default',
        aiScreenshotStatus: 'idle',
        aiScreenshotLabel: '',
        aiScreenshotNote: '',
        log: ['[project] reset'],
      };
    });
  },
  exportProject: () => {
    downloadJson('rpg-slime-phase1.json', getConfiguratorSnapshot());
  },
  setCaptureRuntime: (payload) =>
    set((state) => {
      setCaptureRuntime(state.gameWorld, payload);
      return { worldRevision: bump(state) };
    }),
}));

export function getConfiguratorSnapshot(): ConfiguratorSnapshot {
  const state = useConfiguratorStore.getState();
  return {
    schemaVersion: 2,
    projectName: state.projectName,
    world: serializeGameWorld(state.gameWorld),
    showCombatDebug: state.showCombatDebug,
    weaponTuning: state.weaponTuning,
    weaponEditing: state.weaponEditing,
    weaponTuningSave: state.weaponTuningSave,
    showGrid: state.showGrid,
    showAxes: state.showAxes,
    debugMode: state.debugMode,
    camera: state.camera,
    workspacePreset: state.workspacePreset,
    aiScreenshotStatus: state.aiScreenshotStatus,
    aiScreenshotLabel: state.aiScreenshotLabel,
    aiScreenshotNote: state.aiScreenshotNote,
    log: state.log,
  };
}

export function applyConfiguratorSnapshot(snapshot: ConfiguratorSnapshot | unknown) {
  const migrated = normalizeSnapshot(snapshot);
  const weaponTuning = migrated.weaponTuning ?? cloneWeaponTuning();
  saveWeaponTuning(weaponTuning);
  useConfiguratorStore.setState((state) => {
    resetGameWorld(state.gameWorld, hydrateGameWorld(migrated.world));
    return {
      projectName: migrated.projectName,
      worldRevision: bump(state),
      showCombatDebug: migrated.showCombatDebug,
      weaponTuning,
      weaponEditing: migrated.weaponEditing,
      weaponTuningSave: migrated.weaponTuningSave,
      showGrid: migrated.showGrid,
      showAxes: migrated.showAxes,
      debugMode: migrated.debugMode,
      camera: migrated.camera,
      gameInputLocked: false,
      escMenuOpen: false,
      workspacePreset: migrated.workspacePreset,
      aiScreenshotStatus: migrated.aiScreenshotStatus,
      aiScreenshotLabel: migrated.aiScreenshotLabel,
      aiScreenshotNote: migrated.aiScreenshotNote,
      log: migrated.log,
    };
  });
}

export function selectSelectedCharacter(state: Pick<ConfiguratorState, 'gameWorld'>) {
  return getSelectedCharacter(state.gameWorld);
}

export function selectPlayerCharacter(state: Pick<ConfiguratorState, 'gameWorld'>) {
  return getPlayerCharacter(state.gameWorld);
}

export function selectTrainingDummy(state: Pick<ConfiguratorState, 'gameWorld'>) {
  return getTrainingDummy(state.gameWorld);
}

export function selectRenderableCharacters(state: Pick<ConfiguratorState, 'gameWorld' | 'worldRevision'>) {
  void state.worldRevision;
  return state.gameWorld.world.with('character', 'renderable', 'identity').entities;
}

export function selectProjectiles(state: Pick<ConfiguratorState, 'gameWorld' | 'worldRevision'>) {
  void state.worldRevision;
  return state.gameWorld.world.with('projectile', 'transform', 'identity').entities;
}

export function selectMeleeArcs(state: Pick<ConfiguratorState, 'gameWorld' | 'worldRevision'>) {
  void state.worldRevision;
  return state.gameWorld.world.with('meleeArc', 'transform', 'identity').entities;
}

export function getEntityDisposition(source: GameEntity, target: GameEntity) {
  return getDisposition(useConfiguratorStore.getState().gameWorld, source, target);
}

function normalizeSnapshot(value: unknown): ConfiguratorSnapshot {
  if (isSnapshotV2(value)) {
    const record = value as Record<string, unknown>;
    return { ...value, camera: normalizeCamera(record.camera) };
  }
  return migrateLegacySnapshot(value);
}

function isSnapshotV2(value: unknown): value is ConfiguratorSnapshot {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return record.schemaVersion === 2 && typeof record.projectName === 'string' && typeof record.world === 'object';
}

function migrateLegacySnapshot(value: unknown): ConfiguratorSnapshot {
  const current = useConfiguratorStore.getState();
  const record = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const legacyClassId = isClassId(record.selectedClassId) ? record.selectedClassId : 'archer';
  const legacyMotion = normalizeMotion(record.motion);
  const legacyDummy = normalizeLegacyDummy(record.dummy);
  const migratedWorld = createGameWorld();
  const player = findEntityById(migratedWorld, migratedWorld.resources.playerCharacterId);
  if (player?.character && player.motion && player.transform && player.stats && player.health && player.equipment) {
    player.character.classId = legacyClassId;
    player.stats = { ...slimeClasses[legacyClassId].stats };
    player.health.max = player.stats.health;
    player.health.current = player.stats.health;
    player.motion = legacyMotion;
    player.transform.position = [...legacyMotion.position];
    player.equipment.mainHandWeaponId = slimeClasses[legacyClassId].defaultWeaponId;
  }
  const dummy = getTrainingDummy(migratedWorld);
  if (dummy?.health && dummy.transform) {
    dummy.transform.position = legacyDummy.position;
    dummy.health.current = legacyDummy.health;
    dummy.health.max = legacyDummy.maxHealth;
    dummy.health.hitFlash = legacyDummy.hitFlash;
    dummy.health.lastDamage = legacyDummy.lastDamage;
  }
  return {
    schemaVersion: 2,
    projectName: typeof record.projectName === 'string' ? record.projectName : current.projectName,
    world: serializeGameWorld(migratedWorld),
    showCombatDebug: typeof record.showCombatDebug === 'boolean' ? record.showCombatDebug : current.showCombatDebug,
    weaponTuning: isWeaponTuning(record.weaponTuning) ? record.weaponTuning : current.weaponTuning,
    weaponEditing: current.weaponEditing,
    weaponTuningSave: current.weaponTuningSave,
    showGrid: typeof record.showGrid === 'boolean' ? record.showGrid : current.showGrid,
    showAxes: typeof record.showAxes === 'boolean' ? record.showAxes : current.showAxes,
    debugMode: typeof record.debugMode === 'boolean' ? record.debugMode : current.debugMode,
    camera: normalizeCamera(record.camera),
    workspacePreset: isWorkspacePreset(record.workspacePreset) ? record.workspacePreset : current.workspacePreset,
    aiScreenshotStatus: 'idle',
    aiScreenshotLabel: '',
    aiScreenshotNote: '',
    log: Array.isArray(record.log) ? record.log.filter((item): item is string => typeof item === 'string') : current.log,
  };
}

function normalizeMotion(value: unknown): SlimeMotionState {
  if (!value || typeof value !== 'object') return { ...initialMotion, position: [...initialMotion.position], velocity: [...initialMotion.velocity] };
  const record = value as Partial<SlimeMotionState>;
  return {
    position: normalizeVector(record.position, initialMotion.position),
    velocity: normalizeVector(record.velocity, initialMotion.velocity),
    grounded: typeof record.grounded === 'boolean' ? record.grounded : initialMotion.grounded,
    squash: typeof record.squash === 'number' ? record.squash : initialMotion.squash,
    stretch: typeof record.stretch === 'number' ? record.stretch : initialMotion.stretch,
    action: record.action === 'idle' || record.action === 'move' || record.action === 'crouch' || record.action === 'jump' || record.action === 'land' || record.action === 'attack' || record.action === 'hurt' ? record.action : initialMotion.action,
    actionTimer: typeof record.actionTimer === 'number' ? record.actionTimer : initialMotion.actionTimer,
  };
}

function normalizeLegacyDummy(value: unknown): TrainingDummyState {
  const fallback: TrainingDummyState = {
    position: [0, 0, -2.85],
    health: 260,
    maxHealth: 260,
    hitFlash: 0,
    lastDamage: 0,
  };
  if (!value || typeof value !== 'object') return fallback;
  const record = value as Partial<TrainingDummyState>;
  return {
    position: normalizeVector(record.position, fallback.position),
    health: typeof record.health === 'number' ? record.health : fallback.health,
    maxHealth: typeof record.maxHealth === 'number' ? record.maxHealth : fallback.maxHealth,
    hitFlash: typeof record.hitFlash === 'number' ? record.hitFlash : fallback.hitFlash,
    lastDamage: typeof record.lastDamage === 'number' ? record.lastDamage : fallback.lastDamage,
  };
}

function normalizeCamera(value: unknown): GameCameraState {
  if (!value || typeof value !== 'object') return { ...defaultCameraState };
  const record = value as Partial<GameCameraState>;
  const minDistance = finiteNumber(record.minDistance, defaultCameraState.minDistance);
  const maxDistance = Math.max(minDistance, defaultCameraState.maxDistance, finiteNumber(record.maxDistance, defaultCameraState.maxDistance));
  const minPitch = finiteNumber(record.minPitch, defaultCameraState.minPitch);
  const maxPitch = Math.max(minPitch, finiteNumber(record.maxPitch, defaultCameraState.maxPitch));
  return {
    yaw: finiteNumber(record.yaw, defaultCameraState.yaw),
    pitch: clamp(finiteNumber(record.pitch, defaultCameraState.pitch), minPitch, maxPitch),
    distance: clamp(finiteNumber(record.distance, defaultCameraState.distance), minDistance, maxDistance),
    targetDistance: clamp(finiteNumber(record.targetDistance, defaultCameraState.targetDistance), minDistance, maxDistance),
    sensitivity: finiteNumber(record.sensitivity, defaultCameraState.sensitivity),
    zoomSensitivity: finiteNumber(record.zoomSensitivity, defaultCameraState.zoomSensitivity),
    minDistance,
    maxDistance,
    minPitch,
    maxPitch,
  };
}

function normalizeVector(value: unknown, fallback: [number, number, number]): [number, number, number] {
  if (!Array.isArray(value) || value.length !== 3) return [...fallback];
  return value.map((item, index) => (typeof item === 'number' && Number.isFinite(item) ? item : fallback[index])) as [number, number, number];
}

function finiteNumber(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function isClassId(value: unknown): value is SlimeClassId {
  return value === 'archer' || value === 'mage' || value === 'warrior';
}

function isWorkspacePreset(value: unknown): value is WorkspacePreset {
  return value === 'default' || value === 'playtest' || value === 'debug' || value === 'ai_screenshot';
}

function isWeaponTuning(value: unknown): value is WeaponTuning {
  return Boolean(value && typeof value === 'object' && 'weapons' in value && 'previewMode' in value);
}

function loadDebugPreference() {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(debugStorageKey) === 'true';
  } catch {
    return false;
  }
}

function saveDebugPreference(enabled: boolean) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(debugStorageKey, String(enabled));
  } catch {
    // localStorage can be unavailable in constrained browser modes.
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
