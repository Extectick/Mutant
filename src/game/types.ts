export type SlimeClassId = 'archer' | 'mage' | 'warrior';

export type DamageType = 'physical' | 'magic';

export type WeaponKind = 'bow' | 'staff' | 'sword';

export type WeaponPose = {
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
};

export type WeaponPoseKey = 'defaultPose' | 'attackPose';

export type WeaponPoseSet = Record<WeaponPoseKey, WeaponPose>;

export type WeaponTuning = {
  weapons: Record<WeaponKind, WeaponPoseSet>;
  previewMode: 'auto' | 'default' | 'attack';
};

export type SlimeStats = {
  health: number;
  speed: number;
  defense: number;
  physicalDamage: number;
  magicDamage: number;
  attackRange: number;
};

export type SlimeClassDefinition = {
  id: SlimeClassId;
  name: string;
  weapon: WeaponKind;
  attackName: string;
  attackDescription: string;
  projectileKind?: 'arrow' | 'magic_orb';
  stats: SlimeStats;
  color: string;
  accentColor: string;
};

export type ProjectileState = {
  id: string;
  kind: 'arrow' | 'magic_orb';
  position: [number, number, number];
  velocity: [number, number, number];
  life: number;
};

export type MeleeArcState = {
  id: string;
  life: number;
  duration: number;
};

export type SlimeMotionState = {
  position: [number, number, number];
  velocity: [number, number, number];
  grounded: boolean;
  squash: number;
  stretch: number;
  action: 'idle' | 'crouch' | 'jump' | 'land' | 'attack';
  actionTimer: number;
};

export type MovementInput = {
  forward: number;
  strafe: number;
  jump: boolean;
};
