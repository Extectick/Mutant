import { create } from 'zustand';
import { slimeClasses } from '../game/classes';
import { createClassAttack } from '../game/combat';
import { initialMotion, simulateSlimeMotion } from '../game/movement';
import type { MeleeArcState, MovementInput, ProjectileState, SlimeClassId, SlimeMotionState, WeaponKind, WeaponPose, WeaponPoseKey, WeaponTuning } from '../game/types';
import { clonePose, cloneWeaponTuning, loadWeaponTuning, saveWeaponTuning, saveWeaponTuningToFiles } from '../game/weaponTuning';
import { downloadJson } from '../utils/exportJson';

export type WeaponEditMode = 'translate' | 'rotate';
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export type ConfiguratorSnapshot = {
  projectName: string;
  selectedClassId: SlimeClassId;
  motion: SlimeMotionState;
  projectiles: ProjectileState[];
  meleeArcs: MeleeArcState[];
  warriorSwordReadyTimer: number;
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
  log: string[];
};

export type ConfiguratorState = ConfiguratorSnapshot & {
  setProjectName: (projectName: string) => void;
  selectClass: (classId: SlimeClassId) => void;
  updateSimulation: (dt: number, input: MovementInput) => void;
  triggerMoveTest: () => void;
  triggerJumpTest: () => void;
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
  resetProject: () => void;
  exportProject: () => void;
};

const classByWeapon: Record<WeaponKind, SlimeClassId> = {
  bow: 'archer',
  staff: 'mage',
  sword: 'warrior',
};

export const useConfiguratorStore = create<ConfiguratorState>((set, get) => ({
  projectName: 'RPG Slime Phase 1',
  selectedClassId: 'archer',
  motion: initialMotion,
  projectiles: [],
  meleeArcs: [],
  warriorSwordReadyTimer: 0,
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
  showGrid: true,
  showAxes: false,
  debugMode: false,
  log: ['Phase 1 slime RPG ready', 'Use WASD, Space, and test buttons'],

  setProjectName: (projectName) => set({ projectName }),
  selectClass: (selectedClassId) =>
    set((state) => ({
      selectedClassId,
      projectiles: [],
      meleeArcs: [],
      warriorSwordReadyTimer: 0,
      log: [`Selected ${slimeClasses[selectedClassId].name}`, ...state.log].slice(0, 50),
    })),
  updateSimulation: (dt, input) =>
    set((state) => {
      const definition = slimeClasses[state.selectedClassId];
      const motion = simulateSlimeMotion(state.motion, input, definition.stats, Math.min(dt, 0.05));
      return {
        motion,
        projectiles: state.projectiles
          .map((projectile) => ({
            ...projectile,
            position: [
              projectile.position[0] + projectile.velocity[0] * dt,
              projectile.position[1] + projectile.velocity[1] * dt,
              projectile.position[2] + projectile.velocity[2] * dt,
            ] as [number, number, number],
            life: projectile.life - dt,
          }))
          .filter((projectile) => projectile.life > 0),
        meleeArcs: state.meleeArcs.map((arc) => ({ ...arc, life: arc.life - dt })).filter((arc) => arc.life > 0),
        warriorSwordReadyTimer: Math.max(0, state.warriorSwordReadyTimer - dt),
      };
    }),
  triggerMoveTest: () =>
    set((state) => ({
      motion: {
        ...state.motion,
        action: 'crouch',
        actionTimer: 0.35,
        velocity: [0, state.motion.velocity[1], -slimeClasses[state.selectedClassId].stats.speed],
      },
      log: ['Movement test: squash before hop', ...state.log].slice(0, 50),
    })),
  triggerJumpTest: () =>
    set((state) => ({
      motion: {
        ...state.motion,
        velocity: [state.motion.velocity[0], 8.5, state.motion.velocity[2]],
        grounded: false,
        action: 'jump',
        actionTimer: 0.28,
      },
      log: ['Jump test: stretch in air', ...state.log].slice(0, 50),
    })),
  triggerAttack: () =>
    set((state) => {
      const attack = createClassAttack(state.selectedClassId, state.motion.position);
      const isWarrior = state.selectedClassId === 'warrior';
      return {
        motion: { ...state.motion, action: 'attack', actionTimer: isWarrior ? 0.8 : 0.22, squash: 0.9, stretch: 1.08 },
        projectiles: attack.projectile ? [...state.projectiles, attack.projectile] : state.projectiles,
        meleeArcs: attack.meleeArc ? [...state.meleeArcs, attack.meleeArc] : state.meleeArcs,
        warriorSwordReadyTimer: isWarrior ? 3 : state.warriorSwordReadyTimer,
        log: [attack.log, ...state.log].slice(0, 50),
      };
    }),
  beginWeaponEditing: (weaponKind, poseKey) =>
    set((state) => {
      const previewMode: WeaponTuning['previewMode'] = poseKey === 'defaultPose' ? 'default' : 'attack';
      const weaponTuning = {
        ...state.weaponTuning,
        previewMode,
      };
      saveWeaponTuning(weaponTuning);
      return {
        selectedClassId: classByWeapon[weaponKind],
        projectiles: [],
        meleeArcs: [],
        warriorSwordReadyTimer: 0,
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
        log: [`Editing ${weaponKind} ${previewMode} pose`, ...state.log].slice(0, 50),
      };
    }),
  endWeaponEditing: () =>
    set((state) => ({
      weaponEditing: {
        ...state.weaponEditing,
        active: false,
      },
      log: ['Weapon pose editing stopped', ...state.log].slice(0, 50),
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
        log: ['Weapon tuning saved to files', ...state.log].slice(0, 50),
      }));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Save failed';
      set((state) => ({
        weaponTuningSave: { status: 'error', message },
        log: [`Weapon tuning save failed: ${message}`, ...state.log].slice(0, 50),
      }));
    }
  },
  toggleGrid: () => set((state) => ({ showGrid: !state.showGrid })),
  toggleAxes: () => set((state) => ({ showAxes: !state.showAxes })),
  toggleDebug: () => set((state) => ({ debugMode: !state.debugMode })),
  resetProject: () => {
    const weaponTuning = cloneWeaponTuning();
    saveWeaponTuning(weaponTuning);
    set({
      projectName: 'RPG Slime Phase 1',
      selectedClassId: 'archer',
      motion: initialMotion,
      projectiles: [],
      meleeArcs: [],
      warriorSwordReadyTimer: 0,
      weaponTuning,
      weaponEditing: {
        active: false,
        weaponKind: 'sword',
        poseKey: 'defaultPose',
        mode: 'translate',
      },
      weaponTuningSave: { status: 'idle', message: '' },
      showGrid: true,
      showAxes: false,
      debugMode: false,
      log: ['Project reset'],
    });
  },
  exportProject: () => {
    downloadJson('rpg-slime-phase1.json', getConfiguratorSnapshot());
  },
}));

export function getConfiguratorSnapshot(): ConfiguratorSnapshot {
  const state = useConfiguratorStore.getState();
  return {
    projectName: state.projectName,
    selectedClassId: state.selectedClassId,
    motion: state.motion,
    projectiles: state.projectiles,
    meleeArcs: state.meleeArcs,
    warriorSwordReadyTimer: state.warriorSwordReadyTimer,
    weaponTuning: state.weaponTuning,
    weaponEditing: state.weaponEditing,
    weaponTuningSave: state.weaponTuningSave,
    showGrid: state.showGrid,
    showAxes: state.showAxes,
    debugMode: state.debugMode,
    log: state.log,
  };
}

export function applyConfiguratorSnapshot(snapshot: ConfiguratorSnapshot) {
  const weaponTuning = snapshot.weaponTuning ?? cloneWeaponTuning();
  saveWeaponTuning(weaponTuning);
  useConfiguratorStore.setState({
    ...snapshot,
    weaponTuning,
  });
}
