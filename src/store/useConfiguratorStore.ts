import { create } from 'zustand';
import { slimeClasses } from '../game/classes';
import { createClassAttack, getComboField, getComboStepCount, getDummyDistance, getMeleeDamage, isDummyInsideHitbox } from '../game/combat';
import { initialMotion, simulateSlimeMotion } from '../game/movement';
import type {
  ActiveMeleeAttackState,
  MeleeArcState,
  MovementInput,
  ProjectileState,
  SlimeClassId,
  SlimeMotionState,
  TrainingDummyState,
  WeaponKind,
  WeaponPose,
  WeaponPoseKey,
  WeaponTuning,
} from '../game/types';
import type { WorkspacePreset } from '../workspace/workspaceTypes';
import { clonePose, cloneWeaponTuning, loadWeaponTuning, saveWeaponTuning, saveWeaponTuningToFiles } from '../game/weaponTuning';
import { downloadJson } from '../utils/exportJson';

export type WeaponEditMode = 'translate' | 'rotate';
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

const comboRestartWindow = 0.42;
const dummyDefaults: TrainingDummyState = {
  position: [0, 0, -2.85],
  health: 260,
  maxHealth: 260,
  hitFlash: 0,
  lastDamage: 0,
};

export type ConfiguratorSnapshot = {
  projectName: string;
  selectedClassId: SlimeClassId;
  motion: SlimeMotionState;
  projectiles: ProjectileState[];
  meleeArcs: MeleeArcState[];
  activeMeleeAttack: ActiveMeleeAttackState | null;
  comboRestartTimer: number;
  dummy: TrainingDummyState;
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
  workspacePreset: WorkspacePreset;
  aiScreenshotStatus: 'idle' | 'preparing' | 'capturing' | 'saved' | 'error';
  aiScreenshotLabel: string;
  aiScreenshotNote: string;
  log: string[];
};

export type ConfiguratorState = ConfiguratorSnapshot & {
  setProjectName: (projectName: string) => void;
  selectClass: (classId: SlimeClassId) => void;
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
  toggleCombatDebug: () => void;
  setWorkspacePreset: (preset: WorkspacePreset) => void;
  setAiScreenshotStatus: (status: ConfiguratorSnapshot['aiScreenshotStatus']) => void;
  setAiScreenshotLabel: (label: string) => void;
  setAiScreenshotNote: (note: string) => void;
  resetDummy: () => void;
  resetProject: () => void;
  exportProject: () => void;
};

const classByWeapon: Record<WeaponKind, SlimeClassId> = {
  bow: 'archer',
  staff: 'mage',
  sword: 'warrior',
};

function pushLog(entries: string[], message: string) {
  return [message, ...entries].slice(0, 50);
}

export const useConfiguratorStore = create<ConfiguratorState>((set, get) => ({
  projectName: 'RPG Slime Phase 1',
  selectedClassId: 'archer',
  motion: initialMotion,
  projectiles: [],
  meleeArcs: [],
  activeMeleeAttack: null,
  comboRestartTimer: 0,
  dummy: { ...dummyDefaults },
  showCombatDebug: true,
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
  workspacePreset: 'default',
  aiScreenshotStatus: 'idle',
  aiScreenshotLabel: '',
  aiScreenshotNote: '',
  log: ['[boot] ready', '[hint] move=WASD jump=Space attack=button'],

  setProjectName: (projectName) => set({ projectName }),
  selectClass: (selectedClassId) =>
    set((state) => ({
      selectedClassId,
      projectiles: [],
      meleeArcs: [],
      activeMeleeAttack: null,
      comboRestartTimer: 0,
      motion: resetMotionAction(state.motion),
      log: pushLog(state.log, `[class] id=${selectedClassId}`),
    })),
  updateSimulation: (dt, input) =>
    set((state) => {
      const definition = slimeClasses[state.selectedClassId];
      const nextMotion = simulateSlimeMotion(state.motion, input, definition.stats, Math.min(dt, 0.05));
      const nextProjectiles = state.projectiles
        .map((projectile) => ({
          ...projectile,
          position: [
            projectile.position[0] + projectile.velocity[0] * dt,
            projectile.position[1] + projectile.velocity[1] * dt,
            projectile.position[2] + projectile.velocity[2] * dt,
          ] as [number, number, number],
          life: projectile.life - dt,
        }))
        .filter((projectile) => projectile.life > 0);
      const nextArcs = state.meleeArcs.map((arc) => ({ ...arc, life: arc.life - dt })).filter((arc) => arc.life > 0);
      const nextDummy = {
        ...state.dummy,
        hitFlash: Math.max(0, state.dummy.hitFlash - dt * 2.8),
      };

      let motion = nextMotion;
      let activeMeleeAttack = state.activeMeleeAttack ? advanceAttack(state.activeMeleeAttack, dt) : null;
      let comboRestartTimer = Math.max(0, state.comboRestartTimer - dt);
      let log = state.log;
      let dummy = nextDummy;

      if (activeMeleeAttack) {
        motion = {
          ...motion,
          action: 'attack',
          actionTimer: Math.max(0, activeMeleeAttack.duration - activeMeleeAttack.elapsed),
          squash: Math.min(motion.squash, activeMeleeAttack.impactScale),
          stretch: Math.max(motion.stretch, 1.04),
        };

        if (!activeMeleeAttack.hitApplied && activeMeleeAttack.hitbox.active && isDummyInsideHitbox(motion.position, dummy, activeMeleeAttack.hitbox)) {
          const damage = getMeleeDamage(state.selectedClassId, activeMeleeAttack.comboIndex);
          dummy = {
            ...dummy,
            health: Math.max(0, dummy.health - damage),
            hitFlash: 1,
            lastDamage: damage,
          };
          activeMeleeAttack = {
            ...activeMeleeAttack,
            hitApplied: true,
          };
          const hitText = `[combat.hit] class=${state.selectedClassId} step=${activeMeleeAttack.comboIndex + 1} label="${activeMeleeAttack.label}" dmg=${damage} dummyHp=${dummy.health}/${dummy.maxHealth}`;
          const koText = dummy.health === 0 ? '[dummy] state=ko' : '';
          log = pushLog(koText ? pushLog(log, koText) : log, hitText);
        }

        if (activeMeleeAttack.elapsed >= activeMeleeAttack.duration) {
          const comboStepCount = getComboStepCount(state.selectedClassId);
          const nextComboIndex = activeMeleeAttack.comboIndex + 1;
          if (activeMeleeAttack.queued && nextComboIndex < comboStepCount) {
            const attack = createClassAttack(state.selectedClassId, motion.position, nextComboIndex);
            activeMeleeAttack = attack.meleeAttack ?? null;
            if (attack.meleeArc) nextArcs.push(attack.meleeArc);
            comboRestartTimer = comboRestartWindow;
            log = pushLog(log, attack.log);
            motion = {
              ...motion,
              action: 'attack',
              actionTimer: activeMeleeAttack?.duration ?? 0,
              squash: 0.9,
              stretch: 1.08,
            };
          } else {
            activeMeleeAttack = null;
            comboRestartTimer = comboRestartWindow;
            if (motion.grounded && Math.hypot(motion.velocity[0], motion.velocity[2]) > 0.18) {
              motion = { ...motion, action: 'move', actionTimer: 0.12 };
            } else if (motion.grounded) {
              motion = { ...motion, action: 'idle', actionTimer: 0 };
            }
          }
        }
      }

      return {
        motion,
        projectiles: nextProjectiles,
        meleeArcs: nextArcs,
        activeMeleeAttack,
        comboRestartTimer,
        dummy,
        log,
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
      log: pushLog(state.log, '[move.test] hop-pulse'),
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
      log: pushLog(state.log, '[jump.test] impulse=8.5'),
    })),
  triggerHurtTest: () =>
    set((state) => ({
      motion: {
        ...state.motion,
        velocity: [0, 2.2, 2.6],
        grounded: false,
        action: 'hurt',
        actionTimer: 0.42,
        squash: 0.8,
        stretch: 1.14,
      },
      activeMeleeAttack: null,
      dummy: {
        ...state.dummy,
        hitFlash: 0,
      },
      log: pushLog(state.log, '[hurt.test] recoil=player'),
    })),
  triggerAttack: () =>
    set((state) => {
      const definition = slimeClasses[state.selectedClassId];
      if (definition.projectileKind) {
        const attack = createClassAttack(state.selectedClassId, state.motion.position);
        return {
          motion: { ...state.motion, action: 'attack', actionTimer: 0.22, squash: 0.9, stretch: 1.08 },
          projectiles: attack.projectile ? [...state.projectiles, attack.projectile] : state.projectiles,
          log: pushLog(state.log, attack.log),
        };
      }

      if (state.activeMeleeAttack) {
        if (!state.activeMeleeAttack.queued) {
          return {
            activeMeleeAttack: {
              ...state.activeMeleeAttack,
              queued: true,
            },
            log: pushLog(state.log, `[combat.queue] nextStep=${Math.min(state.activeMeleeAttack.comboIndex + 2, getComboStepCount(state.selectedClassId))}`),
          };
        }
        return state;
      }

      const comboIndex = state.comboRestartTimer > 0 ? 1 : 0;
      const attack = createClassAttack(state.selectedClassId, state.motion.position, Math.min(comboIndex, getComboStepCount(state.selectedClassId) - 1));
      return {
        motion: { ...state.motion, action: 'attack', actionTimer: attack.meleeAttack?.duration ?? 0.54, squash: 0.9, stretch: 1.08 },
        meleeArcs: attack.meleeArc ? [...state.meleeArcs, attack.meleeArc] : state.meleeArcs,
        activeMeleeAttack: attack.meleeAttack ?? null,
        comboRestartTimer: comboRestartWindow,
        log: pushLog(state.log, attack.log),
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
        activeMeleeAttack: null,
        comboRestartTimer: 0,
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
  toggleDebug: () => set((state) => ({ debugMode: !state.debugMode })),
  toggleCombatDebug: () => set((state) => ({ showCombatDebug: !state.showCombatDebug })),
  setWorkspacePreset: (workspacePreset) => set((state) => ({ workspacePreset, log: pushLog(state.log, `[workspace] preset=${workspacePreset}`) })),
  setAiScreenshotStatus: (aiScreenshotStatus) => set({ aiScreenshotStatus }),
  setAiScreenshotLabel: (aiScreenshotLabel) => set({ aiScreenshotLabel }),
  setAiScreenshotNote: (aiScreenshotNote) => set({ aiScreenshotNote }),
  resetDummy: () => set((state) => ({ dummy: { ...dummyDefaults }, log: pushLog(state.log, '[dummy] reset') })),
  resetProject: () => {
    const weaponTuning = cloneWeaponTuning();
    saveWeaponTuning(weaponTuning);
    set({
      projectName: 'RPG Slime Phase 1',
      selectedClassId: 'archer',
      motion: initialMotion,
      projectiles: [],
      meleeArcs: [],
      activeMeleeAttack: null,
      comboRestartTimer: 0,
      dummy: { ...dummyDefaults },
      showCombatDebug: true,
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
      workspacePreset: 'default',
      aiScreenshotStatus: 'idle',
      aiScreenshotLabel: '',
      aiScreenshotNote: '',
      log: ['[project] reset'],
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
    activeMeleeAttack: state.activeMeleeAttack,
    comboRestartTimer: state.comboRestartTimer,
    dummy: state.dummy,
    showCombatDebug: state.showCombatDebug,
    weaponTuning: state.weaponTuning,
    weaponEditing: state.weaponEditing,
    weaponTuningSave: state.weaponTuningSave,
    showGrid: state.showGrid,
    showAxes: state.showAxes,
    debugMode: state.debugMode,
    workspacePreset: state.workspacePreset,
    aiScreenshotStatus: state.aiScreenshotStatus,
    aiScreenshotLabel: state.aiScreenshotLabel,
    aiScreenshotNote: state.aiScreenshotNote,
    log: state.log,
  };
}

export function applyConfiguratorSnapshot(snapshot: ConfiguratorSnapshot) {
  const weaponTuning = snapshot.weaponTuning ?? cloneWeaponTuning();
  saveWeaponTuning(weaponTuning);
  useConfiguratorStore.setState({
    ...useConfiguratorStore.getState(),
    ...snapshot,
    comboRestartTimer: typeof snapshot.comboRestartTimer === 'number' ? snapshot.comboRestartTimer : 0,
    activeMeleeAttack: snapshot.activeMeleeAttack ?? null,
    dummy: normalizeDummy(snapshot.dummy),
    showCombatDebug: typeof snapshot.showCombatDebug === 'boolean' ? snapshot.showCombatDebug : true,
    weaponTuning,
    workspacePreset: typeof snapshot.workspacePreset === 'string' ? snapshot.workspacePreset as WorkspacePreset : 'default',
    aiScreenshotStatus: typeof snapshot.aiScreenshotStatus === 'string' ? snapshot.aiScreenshotStatus : 'idle',
    aiScreenshotLabel: typeof snapshot.aiScreenshotLabel === 'string' ? snapshot.aiScreenshotLabel : '',
    aiScreenshotNote: typeof snapshot.aiScreenshotNote === 'string' ? snapshot.aiScreenshotNote : '',
  });
}

function normalizeDummy(dummy: TrainingDummyState | undefined) {
  if (!dummy) return { ...dummyDefaults };
  return {
    position: Array.isArray(dummy.position) && dummy.position.length === 3 ? dummy.position : dummyDefaults.position,
    health: typeof dummy.health === 'number' ? dummy.health : dummyDefaults.health,
    maxHealth: typeof dummy.maxHealth === 'number' ? dummy.maxHealth : dummyDefaults.maxHealth,
    hitFlash: typeof dummy.hitFlash === 'number' ? dummy.hitFlash : 0,
    lastDamage: typeof dummy.lastDamage === 'number' ? dummy.lastDamage : 0,
  };
}

function advanceAttack(attack: ActiveMeleeAttackState, dt: number): ActiveMeleeAttackState {
  const elapsed = attack.elapsed + dt;
  const hitboxActive = elapsed >= attack.hitStart && elapsed <= attack.hitEnd;
  return {
    ...attack,
    elapsed,
    hitbox: {
      ...attack.hitbox,
      active: hitboxActive,
    },
  };
}

function resetMotionAction(motion: SlimeMotionState): SlimeMotionState {
  if (!motion.grounded) return motion;
  return {
    ...motion,
    action: 'idle',
    actionTimer: 0,
  };
}

export function getCurrentMeleeField() {
  const state = useConfiguratorStore.getState();
  return getComboField(state.selectedClassId);
}

export function getDummyCombatDistance() {
  const state = useConfiguratorStore.getState();
  return getDummyDistance(state.motion.position, state.dummy);
}
