import { slimeClasses } from './classes';
import type { MeleeArcState, ProjectileState, SlimeClassId } from './types';

export function createClassAttack(classId: SlimeClassId, origin: [number, number, number]) {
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
    return { projectile, log: `${definition.name}: ${definition.attackName}` };
  }

  const meleeArc: MeleeArcState = {
    id: `sword-arc-${Date.now()}`,
    life: 0.8,
    duration: 0.8,
  };
  return { meleeArc, log: `${definition.name}: ${definition.attackName}` };
}
