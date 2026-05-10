import type { WeaponKind, WeaponPose, WeaponPoseKey, WeaponPoseSet, WeaponTuning } from './types';

const storageKey = 'rpg-slime-weapon-tuning-v3';
const legacyWarriorStorageKey = 'rpg-slime-warrior-weapon-tuning';

export const weaponKinds: WeaponKind[] = ['bow', 'staff', 'sword'];
export const weaponPoseKeys: WeaponPoseKey[] = ['defaultPose', 'attackPose'];

export const defaultWeaponTuning: WeaponTuning = {
  weapons: {
    bow: {
      defaultPose: {
        position: [0.804, 0.085, -0.268],
        rotation: [0.08, -0.2, -0.18],
        scale: [1, 1, 1],
      },
      attackPose: {
        position: [0.804, 0.085, -0.268],
        rotation: [0.08, -0.2, -0.18],
        scale: [1, 1, 1],
      },
    },
    staff: {
      defaultPose: {
        position: [0.804, 0.085, -0.268],
        rotation: [0.18, -0.15, -0.48],
        scale: [1, 1, 1],
      },
      attackPose: {
        position: [0.804, 0.085, -0.268],
        rotation: [0.18, -0.15, -0.48],
        scale: [1, 1, 1],
      },
    },
    sword: {
      defaultPose: {
        position: [-1.2139, 1.2672, 0.2628],
        rotation: [-1.4974, -0.916, 2.3733],
        scale: [1, 1, 1],
      },
      attackPose: {
        position: [-0.3184, 1.3057, -0.9417],
        rotation: [0.12, -0.52, 1.01],
        scale: [1, 1, 1],
      },
    },
  },
  previewMode: 'default',
};

export function cloneWeaponTuning(): WeaponTuning {
  return {
    weapons: {
      bow: clonePoseSet(defaultWeaponTuning.weapons.bow),
      staff: clonePoseSet(defaultWeaponTuning.weapons.staff),
      sword: clonePoseSet(defaultWeaponTuning.weapons.sword),
    },
    previewMode: defaultWeaponTuning.previewMode,
  };
}

export function loadWeaponTuning(): WeaponTuning {
  if (typeof window === 'undefined') return cloneWeaponTuning();
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw) return normalizeTuning(JSON.parse(raw));

    const legacyRaw = window.localStorage.getItem(legacyWarriorStorageKey);
    if (!legacyRaw) return cloneWeaponTuning();
    const tuning = cloneWeaponTuning();
    const legacy = normalizeLegacyWarriorTuning(JSON.parse(legacyRaw));
    tuning.weapons.sword = {
      defaultPose: convertLegacySwordPose(legacy.defaultPose),
      attackPose: convertLegacySwordPose(legacy.attackPose),
    };
    tuning.previewMode = legacy.previewMode;
    saveWeaponTuning(tuning);
    return tuning;
  } catch {
    return cloneWeaponTuning();
  }
}

export function saveWeaponTuning(tuning: WeaponTuning) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(storageKey, JSON.stringify(tuning));
}

export async function saveWeaponTuningToFiles(tuning: WeaponTuning) {
  const response = await fetch('/__dev/weapon-tuning', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(tuning),
  });
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `Save failed with ${response.status}`);
  }
}

export function clonePoseSet(poseSet: WeaponPoseSet): WeaponPoseSet {
  return {
    defaultPose: clonePose(poseSet.defaultPose),
    attackPose: clonePose(poseSet.attackPose),
  };
}

export function clonePose(pose: WeaponPose): WeaponPose {
  return {
    position: [...pose.position],
    rotation: [...pose.rotation],
    scale: [...pose.scale],
  };
}

function normalizeTuning(value: unknown): WeaponTuning {
  if (!value || typeof value !== 'object') return cloneWeaponTuning();
  const record = value as Partial<WeaponTuning>;
  return {
    weapons: normalizeWeaponRecord(record.weapons),
    previewMode: normalizePreviewMode(record.previewMode),
  };
}

function normalizeWeaponRecord(value: unknown): Record<WeaponKind, WeaponPoseSet> {
  const defaults = cloneWeaponTuning().weapons;
  if (!value || typeof value !== 'object') return defaults;
  const record = value as Partial<Record<WeaponKind, Partial<WeaponPoseSet>>>;
  return {
    bow: normalizePoseSet(record.bow, defaultWeaponTuning.weapons.bow),
    staff: normalizePoseSet(record.staff, defaultWeaponTuning.weapons.staff),
    sword: normalizePoseSet(record.sword, defaultWeaponTuning.weapons.sword),
  };
}

function normalizePoseSet(value: unknown, fallback: WeaponPoseSet): WeaponPoseSet {
  if (!value || typeof value !== 'object') return clonePoseSet(fallback);
  const record = value as Partial<WeaponPoseSet>;
  return {
    defaultPose: normalizePose(record.defaultPose, fallback.defaultPose),
    attackPose: normalizePose(record.attackPose, fallback.attackPose),
  };
}

function normalizeLegacyWarriorTuning(value: unknown) {
  if (!value || typeof value !== 'object') {
    return {
      defaultPose: clonePose(defaultWeaponTuning.weapons.sword.defaultPose),
      attackPose: clonePose(defaultWeaponTuning.weapons.sword.attackPose),
      previewMode: 'auto' as const,
    };
  }
  const record = value as Partial<WeaponPoseSet & { previewMode: WeaponTuning['previewMode'] }>;
  return {
    defaultPose: normalizePose(record.defaultPose, defaultWeaponTuning.weapons.sword.defaultPose),
    attackPose: normalizePose(record.attackPose, defaultWeaponTuning.weapons.sword.attackPose),
    previewMode: normalizePreviewMode(record.previewMode),
  };
}

function normalizePose(value: unknown, fallback: WeaponPose): WeaponPose {
  if (!value || typeof value !== 'object') return clonePose(fallback);
  const record = value as Partial<WeaponPose>;
  return {
    position: normalizeVector(record.position, fallback.position),
    rotation: normalizeVector(record.rotation, fallback.rotation),
    scale: normalizeVector(record.scale, fallback.scale),
  };
}

function convertLegacySwordPose(pose: WeaponPose): WeaponPose {
  const offset = rotateVector([0.18, 0.68, 0.02], pose.rotation);
  return {
    position: [
      roundPoseValue(pose.position[0] + offset[0] / 1.12),
      roundPoseValue(pose.position[1] + offset[1] / 0.82),
      roundPoseValue(pose.position[2] + offset[2] / 1.12),
    ],
    rotation: [...pose.rotation],
    scale: [...pose.scale],
  };
}

function rotateVector(vector: [number, number, number], rotation: [number, number, number]): [number, number, number] {
  const [x, y, z] = vector;
  const [rx, ry, rz] = rotation;
  const cosX = Math.cos(rx);
  const sinX = Math.sin(rx);
  const cosY = Math.cos(ry);
  const sinY = Math.sin(ry);
  const cosZ = Math.cos(rz);
  const sinZ = Math.sin(rz);

  const y1 = y * cosX - z * sinX;
  const z1 = y * sinX + z * cosX;
  const x2 = x * cosY + z1 * sinY;
  const z2 = -x * sinY + z1 * cosY;
  const x3 = x2 * cosZ - y1 * sinZ;
  const y3 = x2 * sinZ + y1 * cosZ;
  return [x3, y3, z2];
}

function normalizePreviewMode(value: unknown): WeaponTuning['previewMode'] {
  return value === 'default' || value === 'attack' ? value : 'auto';
}

function roundPoseValue(value: number) {
  return Number(value.toFixed(4));
}

function normalizeVector(value: unknown, fallback: [number, number, number]): [number, number, number] {
  if (!Array.isArray(value) || value.length !== 3) return [...fallback];
  return value.map((item, index) => (typeof item === 'number' && Number.isFinite(item) ? item : fallback[index])) as [number, number, number];
}
