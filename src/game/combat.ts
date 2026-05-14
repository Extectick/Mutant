import { slimeClasses } from './classes';
import { weaponDefinitions } from './weapons';
import type {
  ActiveMeleeAttackState,
  MeleeArcState,
  MeleeComboStepDefinition,
  ProjectileState,
  SlimeClassId,
  SlimeStats,
  TeamId,
  TrainingDummyState,
  WeaponId,
} from './types';

export function createWeaponAttack({
  weaponId,
  ownerId,
  teamId,
  origin,
  facingYaw = 0,
  stats,
  comboIndex = 0,
}: {
  weaponId: WeaponId;
  ownerId: string;
  teamId: TeamId;
  origin: [number, number, number];
  facingYaw?: number;
  stats: SlimeStats;
  comboIndex?: number;
}) {
  const weapon = weaponDefinitions[weaponId];
  if (weapon.attack.type === 'projectile') {
    const damageStat = weapon.attack.damageType === 'magic' ? stats.magicDamage : stats.physicalDamage;
    const projectile: ProjectileState = {
      kind: weapon.attack.projectileKind,
      velocity: rotateYaw([0, 0, -weapon.attack.speed], facingYaw),
      life: weapon.attack.life,
      ownerId,
      teamId,
      damage: Math.round(damageStat * weapon.attack.damageScale),
      damageType: weapon.attack.damageType,
    };
    return {
      projectile,
      projectilePosition: addVec3(origin, rotateYaw([0, 0.85, -0.65], facingYaw)),
      log: `[combat.cast] weapon=${weaponId} attack="${weapon.attackName}" projectile=${weapon.attack.projectileKind}`,
    };
  }

  const step = getWeaponComboStep(weaponId, comboIndex);
  const meleeArc = createMeleeArc(ownerId, step, comboIndex, facingYaw);
  const meleeAttack = createActiveMeleeAttack(step, comboIndex, facingYaw);
  return {
    meleeArc,
    meleeAttack,
    log: `[combat.start] weapon=${weaponId} step=${comboIndex + 1} label="${step.label}"`,
  };
}

export function getWeaponComboStepCount(weaponId: WeaponId) {
  const weapon = weaponDefinitions[weaponId];
  return weapon.attack.type === 'melee' ? weapon.attack.combo.length : 0;
}

export function getWeaponComboField(weaponId: WeaponId) {
  const weapon = weaponDefinitions[weaponId];
  if (weapon.attack.type !== 'melee' || weapon.attack.combo.length === 0) return null;
  const totals = weapon.attack.combo.reduce(
    (field, step) => ({
      range: Math.max(field.range, step.range),
      angle: Math.max(field.angle, step.angle),
      radius: Math.max(field.radius, step.radius),
      offsetX: field.offsetX + step.offset[0],
      offsetY: field.offsetY + step.offset[1],
      offsetZ: field.offsetZ + step.offset[2],
    }),
    {
      range: 0,
      angle: 0,
      radius: 0,
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0,
    },
  );
  return {
    range: totals.range,
    angle: totals.angle,
    radius: totals.radius,
    offsetX: totals.offsetX / weapon.attack.combo.length,
    offsetY: totals.offsetY / weapon.attack.combo.length,
    offsetZ: totals.offsetZ / weapon.attack.combo.length,
  };
}

export function shouldQueueCombo(weaponId: WeaponId, comboIndex: number, elapsed: number) {
  const step = getWeaponComboStep(weaponId, comboIndex);
  return elapsed >= step.chainStart;
}

export function getDummyDistance(attacker: [number, number, number], dummy: TrainingDummyState) {
  const dx = dummy.position[0] - attacker[0];
  const dz = dummy.position[2] - attacker[2];
  return Math.hypot(dx, dz);
}

export function isTargetInsideHitbox(attacker: [number, number, number], target: [number, number, number], hitbox: ActiveMeleeAttackState['hitbox']) {
  if (!hitbox.active) return false;
  const centerX = attacker[0] + hitbox.offset[0];
  const centerZ = attacker[2] + hitbox.offset[2];
  const dx = target[0] - centerX;
  const dz = target[2] - centerZ;
  const distance = Math.hypot(dx, dz);
  if (distance > hitbox.range + hitbox.radius) return false;
  const targetYaw = Math.atan2(-dx, -dz);
  const angle = normalizeAngle(targetYaw - hitbox.facingYaw);
  return Math.abs(angle) <= hitbox.angle * 0.5;
}

export function isDummyInsideHitbox(attacker: [number, number, number], dummy: TrainingDummyState, hitbox: ActiveMeleeAttackState['hitbox']) {
  return isTargetInsideHitbox(attacker, dummy.position, hitbox);
}

export function getWeaponMeleeDamage(stats: SlimeStats, weaponId: WeaponId, comboIndex: number) {
  const weapon = weaponDefinitions[weaponId];
  if (weapon.attack.type !== 'melee') return 0;
  const step = getWeaponComboStep(weaponId, comboIndex);
  const damageStat = weapon.attack.damageType === 'magic' ? stats.magicDamage : stats.physicalDamage;
  return Math.round(damageStat * step.damageScale);
}

export function getComboStepCount(classId: SlimeClassId) {
  return getWeaponComboStepCount(slimeClasses[classId].defaultWeaponId);
}

export function getComboField(classId: SlimeClassId) {
  return getWeaponComboField(slimeClasses[classId].defaultWeaponId);
}

export function getMeleeDamage(classId: SlimeClassId, comboIndex: number) {
  return getWeaponMeleeDamage(slimeClasses[classId].stats, slimeClasses[classId].defaultWeaponId, comboIndex);
}

function getWeaponComboStep(weaponId: WeaponId, comboIndex: number) {
  const weapon = weaponDefinitions[weaponId];
  if (weapon.attack.type !== 'melee' || weapon.attack.combo.length === 0) {
    throw new Error(`Weapon ${weaponId} does not define a melee combo`);
  }
  return weapon.attack.combo[comboIndex % weapon.attack.combo.length];
}

function createActiveMeleeAttack(step: MeleeComboStepDefinition, comboIndex: number, facingYaw: number): ActiveMeleeAttackState {
  return {
    comboIndex,
    label: step.label,
    elapsed: 0,
    duration: step.duration,
    hitStart: step.hitStart,
    hitEnd: step.hitEnd,
    chainStart: step.chainStart,
    queued: false,
    hitApplied: false,
    direction: step.direction,
    bodyTilt: step.bodyTilt,
    impactScale: step.impactScale,
    hitbox: {
      active: false,
      range: step.range,
      angle: step.angle,
      radius: step.radius,
      offset: rotateYaw(step.offset, facingYaw),
      facingYaw,
    },
  };
}

function createMeleeArc(ownerId: string, step: MeleeComboStepDefinition, comboIndex: number, facingYaw: number): MeleeArcState {
  return {
    ownerId,
    life: step.hitEnd,
    duration: step.hitEnd,
    comboIndex,
    facingYaw,
    direction: step.direction,
    radius: step.visualRadius,
    verticalLift: step.visualLift,
    forwardOffset: step.visualForwardOffset,
    hitOffset: rotateYaw(step.offset, facingYaw),
    hitAngle: step.angle,
    hitRange: step.range,
  };
}

function rotateYaw(vector: [number, number, number], yaw: number): [number, number, number] {
  const sinYaw = Math.sin(yaw);
  const cosYaw = Math.cos(yaw);
  return [
    vector[0] * cosYaw + vector[2] * sinYaw,
    vector[1],
    -vector[0] * sinYaw + vector[2] * cosYaw,
  ];
}

function addVec3(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function normalizeAngle(angle: number) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
