export type EntityId = string;
export type TeamId = 'players' | 'allies' | 'enemies' | 'neutral' | string;
export type Disposition = 'self' | 'friendly' | 'hostile' | 'neutral';

export type SlimeClassId = 'archer' | 'mage' | 'warrior';
export type CharacterClassId = SlimeClassId;
export type CharacterModelId = 'slime';

export type DamageType = 'physical' | 'magic';

export type WeaponKind = 'bow' | 'staff' | 'sword';
export type WeaponId = WeaponKind;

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
  defaultWeaponId: WeaponId;
  defaultModelId: CharacterModelId;
  tags: string[];
  weapon: WeaponKind;
  attackName: string;
  attackDescription: string;
  projectileKind?: 'arrow' | 'magic_orb';
  stats: SlimeStats;
  color: string;
  accentColor: string;
};

export type CharacterModelDefinition = {
  id: CharacterModelId;
  name: string;
  renderer: 'slime';
  tags: string[];
};

export type ProjectileAttackProfile = {
  type: 'projectile';
  projectileKind: 'arrow' | 'magic_orb';
  speed: number;
  life: number;
  damageType: DamageType;
  damageScale: number;
};

export type MeleeComboStepDefinition = {
  label: string;
  duration: number;
  hitStart: number;
  hitEnd: number;
  chainStart: number;
  range: number;
  angle: number;
  radius: number;
  offset: [number, number, number];
  direction: number;
  bodyTilt: number;
  impactScale: number;
  damageScale: number;
  visualRadius: number;
  visualLift: number;
  visualForwardOffset: number;
};

export type MeleeAttackProfile = {
  type: 'melee';
  combo: readonly MeleeComboStepDefinition[];
  damageType: DamageType;
};

export type WeaponDefinition = {
  id: WeaponId;
  name: string;
  attackName: string;
  attackDescription: string;
  kind: WeaponKind;
  tags: string[];
  compatibleClassTags: string[];
  poseSetKey: WeaponKind;
  attack: ProjectileAttackProfile | MeleeAttackProfile;
};

export type ProjectileState = {
  kind: 'arrow' | 'magic_orb';
  velocity: [number, number, number];
  life: number;
  ownerId: EntityId;
  teamId: TeamId;
  damage: number;
  damageType: DamageType;
};

export type MeleeArcState = {
  ownerId: EntityId;
  life: number;
  duration: number;
  comboIndex: number;
  facingYaw: number;
  direction: number;
  radius: number;
  verticalLift: number;
  forwardOffset: number;
  hitOffset: [number, number, number];
  hitAngle: number;
  hitRange: number;
};

export type SlimeMotionState = {
  position: [number, number, number];
  velocity: [number, number, number];
  grounded: boolean;
  squash: number;
  stretch: number;
  action: 'idle' | 'move' | 'crouch' | 'jump' | 'land' | 'attack' | 'hurt';
  actionTimer: number;
};

export type MovementInput = {
  forward: number;
  strafe: number;
  jump: boolean;
  cameraYaw?: number;
};

export type MeleeHitboxState = {
  active: boolean;
  range: number;
  angle: number;
  radius: number;
  offset: [number, number, number];
  facingYaw: number;
};

export type ActiveMeleeAttackState = {
  comboIndex: number;
  label: string;
  elapsed: number;
  duration: number;
  hitStart: number;
  hitEnd: number;
  chainStart: number;
  queued: boolean;
  hitApplied: boolean;
  direction: number;
  bodyTilt: number;
  impactScale: number;
  hitbox: MeleeHitboxState;
};

export type TrainingDummyState = {
  position: [number, number, number];
  health: number;
  maxHealth: number;
  hitFlash: number;
  lastDamage: number;
};

export type TransformState = {
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
};

export type IdentityComponent = {
  id: EntityId;
  displayName: string;
};

export type CharacterComponent = {
  classId: CharacterClassId;
  modelId: CharacterModelId;
};

export type HealthComponent = {
  current: number;
  max: number;
  hitFlash: number;
  lastDamage: number;
};

export type FactionComponent = {
  teamId: TeamId;
};

export type EquipmentComponent = {
  mainHandWeaponId: WeaponId;
};

export type CombatComponent = {
  activeMeleeAttack: ActiveMeleeAttackState | null;
  comboRestartTimer: number;
};

export type PlayerControlComponent = {
  inputSource: 'local';
};

export type AiControlComponent = {
  behavior: 'idle' | 'hostile';
};

export type RenderableComponent = {
  layer: 'character' | 'projectile' | 'dummy' | 'effect';
};

export type TargetableComponent = {
  radius: number;
};

export type ColliderComponent = {
  kind: 'box' | 'softBody';
  solid: boolean;
  halfExtents?: [number, number, number];
  radius?: number;
};

export type DeformableComponent = {
  baseRadius: number;
  minRadius: number;
  effectiveRadius: number;
  baseHeight: number;
  height: number;
  pressure: number;
  stiffness: number;
  damping: number;
  smoothing: number;
  volumePreservation: number;
  maxCompression: number;
  groundSquash: number;
  wallCompression: number;
  lateralCompression: [number, number];
  squeeze: number;
  contactNormal: [number, number, number];
};

export type SoftBodyContactType = 'ground' | 'wall' | 'corner' | 'squeeze';

export type SoftBodyContact = {
  obstacleId: string;
  type: SoftBodyContactType;
  point: [number, number, number];
  normal: [number, number, number];
  depth: number;
  compression: number;
};

export type ContactManifoldComponent = {
  contacts: SoftBodyContact[];
  groundCompression: number;
  wallCompression: number;
  squeezeAxis: [number, number, number];
  effectiveRadius: number;
  visualBounds: {
    min: [number, number, number];
    max: [number, number, number];
  };
};

export type GameEntity = {
  identity?: IdentityComponent;
  character?: CharacterComponent;
  transform?: TransformState;
  motion?: SlimeMotionState;
  stats?: SlimeStats;
  health?: HealthComponent;
  faction?: FactionComponent;
  equipment?: EquipmentComponent;
  combat?: CombatComponent;
  projectile?: ProjectileState;
  meleeArc?: MeleeArcState;
  playerControl?: PlayerControlComponent;
  aiControl?: AiControlComponent;
  renderable?: RenderableComponent;
  targetable?: TargetableComponent;
  collider?: ColliderComponent;
  deformable?: DeformableComponent;
  contactManifold?: ContactManifoldComponent;
  targetDummy?: true;
};
