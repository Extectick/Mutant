import { slimeClasses } from './classes';
import type { ActiveMeleeAttackState, MeleeArcState, ProjectileState, SlimeClassId, TrainingDummyState } from './types';

type MeleeComboStepDefinition = {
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

const warriorCombo: readonly MeleeComboStepDefinition[] = [
  {
    label: 'Combo 1',
    duration: 0.54,
    hitStart: 0.16,
    hitEnd: 0.29,
    chainStart: 0.22,
    range: 2.05,
    angle: Math.PI * 0.52,
    radius: 0.62,
    offset: [-0.18, 0.78, -0.58],
    direction: -1,
    bodyTilt: 0.24,
    impactScale: 0.98,
    damageScale: 0.92,
    visualRadius: 0.92,
    visualLift: 0.2,
    visualForwardOffset: -1.05,
  },
  {
    label: 'Combo 2',
    duration: 0.6,
    hitStart: 0.18,
    hitEnd: 0.34,
    chainStart: 0.26,
    range: 2.35,
    angle: Math.PI * 0.66,
    radius: 0.68,
    offset: [0.06, 0.82, -0.8],
    direction: 1,
    bodyTilt: -0.28,
    impactScale: 1.04,
    damageScale: 1.04,
    visualRadius: 1.02,
    visualLift: 0.26,
    visualForwardOffset: -1.14,
  },
  {
    label: 'Finisher',
    duration: 0.76,
    hitStart: 0.26,
    hitEnd: 0.48,
    chainStart: 0.44,
    range: 2.62,
    angle: Math.PI * 0.72,
    radius: 0.78,
    offset: [0, 0.9, -0.98],
    direction: -1,
    bodyTilt: 0.18,
    impactScale: 1.12,
    damageScale: 1.36,
    visualRadius: 1.16,
    visualLift: 0.34,
    visualForwardOffset: -1.26,
  },
] as const;

export function createClassAttack(classId: SlimeClassId, origin: [number, number, number], comboIndex = 0) {
  const definition = slimeClasses[classId];
  if (definition.projectileKind) {
    const speed = definition.projectileKind === 'arrow' ? 13 : 8;
    const projectile: ProjectileState = {
      id: `${definition.projectileKind}-${Date.now()}`,
      kind: definition.projectileKind,
      position: [origin[0], origin[1] + 0.85, origin[2] - 0.65],
      velocity: [0, 0, -speed],
      life: 1.6,
    };
    return { projectile, log: `[combat.cast] class=${classId} attack="${definition.attackName}" projectile=${definition.projectileKind}` };
  }

  const step = getMeleeComboStep(classId, comboIndex);
  const meleeArc = createMeleeArc(step, comboIndex);
  const meleeAttack = createActiveMeleeAttack(step, comboIndex);
  return { meleeArc, meleeAttack, log: `[combat.start] class=${classId} step=${comboIndex + 1} label="${step.label}"` };
}

export function getComboStepCount(classId: SlimeClassId) {
  return getComboDefinitions(classId).length;
}

export function getComboField(classId: SlimeClassId) {
  const steps = getComboDefinitions(classId);
  if (steps.length === 0) return null;
  const totals = steps.reduce(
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
    offsetX: totals.offsetX / steps.length,
    offsetY: totals.offsetY / steps.length,
    offsetZ: totals.offsetZ / steps.length,
  };
}

export function shouldQueueCombo(classId: SlimeClassId, comboIndex: number, elapsed: number) {
  const step = getMeleeComboStep(classId, comboIndex);
  return elapsed >= step.chainStart;
}

export function getDummyDistance(attacker: [number, number, number], dummy: TrainingDummyState) {
  const dx = dummy.position[0] - attacker[0];
  const dz = dummy.position[2] - attacker[2];
  return Math.hypot(dx, dz);
}

export function isDummyInsideHitbox(attacker: [number, number, number], dummy: TrainingDummyState, hitbox: ActiveMeleeAttackState['hitbox']) {
  if (!hitbox.active) return false;
  const centerX = attacker[0] + hitbox.offset[0];
  const centerZ = attacker[2] + hitbox.offset[2];
  const dx = dummy.position[0] - centerX;
  const dz = dummy.position[2] - centerZ;
  const distance = Math.hypot(dx, dz);
  if (distance > hitbox.range + hitbox.radius) return false;
  const angle = Math.atan2(dx, -dz);
  return Math.abs(angle) <= hitbox.angle * 0.5;
}

export function getMeleeDamage(classId: SlimeClassId, comboIndex: number) {
  const definition = slimeClasses[classId];
  const step = getMeleeComboStep(classId, comboIndex);
  return Math.round(definition.stats.physicalDamage * step.damageScale);
}

function getComboDefinitions(classId: SlimeClassId) {
  return classId === 'warrior' ? warriorCombo : [];
}

function getMeleeComboStep(classId: SlimeClassId, comboIndex: number) {
  const steps = getComboDefinitions(classId);
  return steps[comboIndex % steps.length];
}

function createActiveMeleeAttack(step: MeleeComboStepDefinition, comboIndex: number): ActiveMeleeAttackState {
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
      offset: step.offset,
    },
  };
}

function createMeleeArc(step: MeleeComboStepDefinition, comboIndex: number): MeleeArcState {
  return {
    id: `sword-arc-${Date.now()}-${comboIndex}`,
    life: step.hitEnd,
    duration: step.hitEnd,
    comboIndex,
    direction: step.direction,
    radius: step.visualRadius,
    verticalLift: step.visualLift,
    forwardOffset: step.visualForwardOffset,
    hitOffset: step.offset,
    hitAngle: step.angle,
    hitRange: step.range,
  };
}
