import { World } from 'miniplex';
import { slimeClasses } from './classes';
import { createWeaponAttack, getWeaponComboStepCount, getWeaponMeleeDamage, isTargetInsideHitbox } from './combat';
import { getMoveFacingYaw, initialMotion, simulateSlimeMotion } from './movement';
import { GamePhysicsWorld } from './physics';
import { createEmptyContactManifold } from './softBody';
import { weaponDefinitions } from './weapons';
import type {
  CharacterClassId,
  CharacterModelId,
  ColliderComponent,
  ContactManifoldComponent,
  DeformableComponent,
  Disposition,
  EntityId,
  GameEntity,
  HealthComponent,
  MovementInput,
  SlimeMotionState,
  SoftBodyContact,
  TeamId,
  WeaponId,
} from './types';

export type TeamDefinition = {
  id: TeamId;
  name: string;
};

export type GameWorldResources = {
  selectedCharacterId: EntityId;
  playerCharacterId: EntityId;
  teams: Record<string, TeamDefinition>;
  teamRelations: Record<string, Disposition>;
};

export type GameWorldState = {
  world: World<GameEntity>;
  resources: GameWorldResources;
  physics: GamePhysicsWorld;
};

export type SerializableEntity = Omit<GameEntity, 'renderable'> & {
  renderable?: GameEntity['renderable'];
};

export type SerializableGameWorld = {
  resources: GameWorldResources;
  entities: SerializableEntity[];
};

const comboRestartWindow = 0.42;
const defaultDummyHealth = 260;
const slimeBaseRadius = 0.75;
const slimeMinRadius = 0.34;
const slimeBaseHeight = 1.42;

export const defaultTeams: Record<string, TeamDefinition> = {
  players: { id: 'players', name: 'Players' },
  allies: { id: 'allies', name: 'Allies' },
  enemies: { id: 'enemies', name: 'Enemies' },
  neutral: { id: 'neutral', name: 'Neutral' },
};

export const defaultTeamRelations: Record<string, Disposition> = {
  'players:players': 'friendly',
  'players:allies': 'friendly',
  'players:enemies': 'hostile',
  'players:neutral': 'neutral',
  'allies:players': 'friendly',
  'allies:allies': 'friendly',
  'allies:enemies': 'hostile',
  'allies:neutral': 'neutral',
  'enemies:players': 'hostile',
  'enemies:allies': 'hostile',
  'enemies:enemies': 'friendly',
  'enemies:neutral': 'neutral',
  'neutral:players': 'neutral',
  'neutral:allies': 'neutral',
  'neutral:enemies': 'neutral',
  'neutral:neutral': 'neutral',
};

export const gameWorld = createGameWorld();

export function createGameWorld(): GameWorldState {
  const world = new World<GameEntity>();
  const player = createCharacter({
    id: 'player-1',
    displayName: 'Player',
    classId: 'archer',
    weaponId: 'bow',
    modelId: 'slime',
    teamId: 'players',
    playerControlled: true,
  });
  const dummy = createTrainingDummy();
  world.add(player);
  world.add(dummy);
  for (const obstacle of createDefaultObstacles()) {
    world.add(obstacle);
  }
  return {
    world,
    physics: new GamePhysicsWorld(),
    resources: {
      selectedCharacterId: player.identity.id,
      playerCharacterId: player.identity.id,
      teams: { ...defaultTeams },
      teamRelations: { ...defaultTeamRelations },
    },
  };
}

export function createCharacter({
  id,
  displayName,
  classId,
  weaponId,
  modelId,
  teamId,
  playerControlled = false,
  position = [0, 0, 0],
}: {
  id: EntityId;
  displayName: string;
  classId: CharacterClassId;
  weaponId?: WeaponId;
  modelId?: CharacterModelId;
  teamId: TeamId;
  playerControlled?: boolean;
  position?: [number, number, number];
}): GameEntity & Required<Pick<GameEntity, 'identity' | 'character' | 'transform' | 'motion' | 'stats' | 'health' | 'faction' | 'equipment' | 'combat' | 'renderable' | 'targetable' | 'collider' | 'deformable' | 'contactManifold'>> {
  const classDefinition = slimeClasses[classId];
  const stats = cloneStats(classDefinition.stats);
  const deformable = createDefaultDeformable();
  return {
    identity: { id, displayName },
    character: {
      classId,
      modelId: modelId ?? classDefinition.defaultModelId,
    },
    transform: {
      position: [...position],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    },
    motion: cloneMotion(initialMotion),
    stats,
    health: {
      current: stats.health,
      max: stats.health,
      hitFlash: 0,
      lastDamage: 0,
    },
    faction: { teamId },
    equipment: {
      mainHandWeaponId: weaponId ?? classDefinition.defaultWeaponId,
    },
    combat: {
      activeMeleeAttack: null,
      comboRestartTimer: 0,
    },
    renderable: { layer: 'character' },
    targetable: { radius: slimeBaseRadius },
    collider: { kind: 'softBody', solid: true, radius: slimeBaseRadius },
    deformable,
    contactManifold: createEmptyContactManifold(deformable),
    ...(playerControlled ? { playerControl: { inputSource: 'local' as const } } : {}),
  };
}

export function createObstacle({
  id,
  displayName,
  position,
  halfExtents,
}: {
  id: EntityId;
  displayName: string;
  position: [number, number, number];
  halfExtents: [number, number, number];
}): GameEntity & Required<Pick<GameEntity, 'identity' | 'transform' | 'collider' | 'renderable'>> {
  return {
    identity: { id, displayName },
    transform: { position: [...position], rotation: [0, 0, 0], scale: [1, 1, 1] },
    collider: { kind: 'box', solid: true, halfExtents: [...halfExtents] },
    renderable: { layer: 'effect' },
  };
}

export function createTrainingDummy(): GameEntity & Required<Pick<GameEntity, 'identity' | 'transform' | 'health' | 'faction' | 'renderable' | 'targetable' | 'targetDummy'>> {
  return {
    identity: { id: 'training-dummy-1', displayName: 'Training Dummy' },
    transform: {
      position: [0, 0, -2.85],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    },
    health: {
      current: defaultDummyHealth,
      max: defaultDummyHealth,
      hitFlash: 0,
      lastDamage: 0,
    },
    faction: { teamId: 'enemies' },
    renderable: { layer: 'dummy' },
    targetable: { radius: 0.6 },
    targetDummy: true,
  };
}

export function resetGameWorld(target: GameWorldState, source = createGameWorld()) {
  target.world.clear();
  for (const entity of source.world.entities) {
    target.world.add(cloneEntity(entity));
  }
  target.resources = cloneResources(source.resources);
  target.physics = new GamePhysicsWorld();
}

export function serializeGameWorld(state: GameWorldState): SerializableGameWorld {
  return {
    resources: cloneResources(state.resources),
    entities: state.world.entities.map((entity) => cloneEntity(entity)),
  };
}

export function hydrateGameWorld(snapshot: SerializableGameWorld | undefined): GameWorldState {
  if (!snapshot || !Array.isArray(snapshot.entities)) return createGameWorld();
  const state = createGameWorld();
  state.world.clear();
  for (const entity of snapshot.entities) {
    state.world.add(cloneEntity(entity));
  }
  state.resources = cloneResources(snapshot.resources);
  state.physics = new GamePhysicsWorld();
  ensureWorldDefaults(state);
  if (!findEntityById(state, state.resources.playerCharacterId)) {
    const firstCharacter = state.world.with('character', 'identity').first;
    state.resources.playerCharacterId = firstCharacter?.identity.id ?? 'player-1';
  }
  if (!findEntityById(state, state.resources.selectedCharacterId)) {
    state.resources.selectedCharacterId = state.resources.playerCharacterId;
  }
  return state;
}

function ensureWorldDefaults(state: GameWorldState) {
  for (const entity of state.world.with('character', 'targetable').entities) {
    entity.collider = entity.collider ?? { kind: 'softBody', solid: true, radius: entity.targetable.radius };
    entity.deformable = normalizeDeformable(entity.deformable);
    entity.contactManifold = entity.contactManifold ?? createEmptyContactManifold(entity.deformable);
    state.world.update(entity);
  }
  for (const obstacle of createDefaultObstacles()) {
    if (!findEntityById(state, obstacle.identity.id)) state.world.add(obstacle);
  }
}

export function findEntityById(state: GameWorldState, id: EntityId | undefined) {
  if (!id) return undefined;
  return state.world.entities.find((entity) => entity.identity?.id === id);
}

export function getSelectedCharacter(state: GameWorldState) {
  return findEntityById(state, state.resources.selectedCharacterId);
}

export function getPlayerCharacter(state: GameWorldState) {
  return findEntityById(state, state.resources.playerCharacterId);
}

export function getTrainingDummy(state: GameWorldState) {
  return state.world.with('targetDummy', 'health', 'transform').first;
}

export function getDisposition(state: GameWorldState, source: GameEntity, target: GameEntity): Disposition {
  if (source === target || source.identity?.id === target.identity?.id) return 'self';
  const sourceTeam = source.faction?.teamId;
  const targetTeam = target.faction?.teamId;
  if (!sourceTeam || !targetTeam) return 'neutral';
  return state.resources.teamRelations[relationKey(sourceTeam, targetTeam)] ?? (sourceTeam === targetTeam ? 'friendly' : 'neutral');
}

export function updateSelectedClass(state: GameWorldState, classId: CharacterClassId) {
  const entity = getSelectedCharacter(state);
  if (!entity?.character || !entity.stats || !entity.health || !entity.combat) return;
  const classDefinition = slimeClasses[classId];
  entity.character.classId = classId;
  entity.character.modelId = entity.character.modelId ?? classDefinition.defaultModelId;
  entity.stats = cloneStats(classDefinition.stats);
  entity.health.max = entity.stats.health;
  entity.health.current = Math.min(entity.health.current, entity.health.max);
  entity.combat.activeMeleeAttack = null;
  entity.combat.comboRestartTimer = 0;
  state.world.reindex(entity);
}

export function equipSelectedWeapon(state: GameWorldState, weaponId: WeaponId) {
  const entity = getSelectedCharacter(state);
  if (!entity?.equipment || !entity.combat) return;
  entity.equipment.mainHandWeaponId = weaponId;
  entity.combat.activeMeleeAttack = null;
  entity.combat.comboRestartTimer = 0;
  state.world.reindex(entity);
}

export function selectSelectedModel(state: GameWorldState, modelId: CharacterModelId) {
  const entity = getSelectedCharacter(state);
  if (!entity?.character) return;
  entity.character.modelId = modelId;
  state.world.reindex(entity);
}

export function runSimulation(state: GameWorldState, dt: number, input: MovementInput) {
  const clampedDt = Math.min(dt, 0.05);
  const obstacles = state.world.with('collider', 'transform').entities.filter((entity) => entity.collider.kind === 'box' && entity.collider.solid);
  for (const entity of state.world.with('character', 'motion', 'stats', 'transform')) {
    const entityInput = entity.playerControl ? input : { forward: 0, strafe: 0, jump: false };
    const previousPosition: [number, number, number] = [...entity.motion.position];
    const nextMotion = simulateSlimeMotion(entity.motion, entityInput, entity.stats, clampedDt);
    const physicsResolved = entity.deformable
      ? state.physics.moveCharacter(previousPosition, nextMotion.velocity, entity.deformable, obstacles, clampedDt)
      : undefined;
    const collisionResolved = entity.deformable
      ? resolveSoftBodyCollision(previousPosition, physicsResolved?.position ?? nextMotion.position, physicsResolved?.velocity ?? nextMotion.velocity, entity.deformable, obstacles)
      : undefined;
    const resolved = physicsResolved && collisionResolved
      ? { ...physicsResolved, ...collisionResolved, grounded: physicsResolved.grounded }
      : collisionResolved;
    if (resolved) {
      nextMotion.position = resolved.position;
      nextMotion.velocity = resolved.velocity;
      if ('grounded' in resolved && resolved.grounded) {
        nextMotion.position[1] = 0;
        nextMotion.velocity[1] = 0;
        nextMotion.grounded = true;
      }
    }
    entity.motion = nextMotion;
    entity.transform.position = [...nextMotion.position];
    if (entity.deformable && resolved) {
      entity.deformable = updateDeformable(entity.deformable, nextMotion, {
        ...resolved,
        ...measureSoftBodyCompression(nextMotion.position, entity.deformable, obstacles),
      });
      entity.targetable = { radius: entity.deformable.effectiveRadius };
      entity.collider = {
        kind: entity.collider?.kind ?? 'softBody',
        solid: entity.collider?.solid ?? true,
        halfExtents: entity.collider?.halfExtents,
        radius: entity.deformable.effectiveRadius,
      };
      entity.contactManifold = buildContactManifold(entity.deformable, resolved.contacts ?? [], nextMotion.position);
    }
    if (entity.playerControl) {
      updateFacingFromMovement(entity, entityInput, clampedDt);
    }
    state.world.update(entity);
  }

  for (const entity of state.world.with('projectile', 'transform')) {
    entity.transform.position = [
      entity.transform.position[0] + entity.projectile.velocity[0] * dt,
      entity.transform.position[1] + entity.projectile.velocity[1] * dt,
      entity.transform.position[2] + entity.projectile.velocity[2] * dt,
    ];
    entity.projectile.life -= dt;
    if (entity.projectile.life <= 0) {
      state.world.remove(entity);
      continue;
    }
    const owner = findEntityById(state, entity.projectile.ownerId);
    const target = owner ? findProjectileTarget(state, owner, entity) : undefined;
    if (target?.health) {
      applyDamage(target.health, entity.projectile.damage);
      state.world.remove(entity);
    } else {
      state.world.update(entity);
    }
  }

  for (const entity of state.world.with('meleeArc')) {
    entity.meleeArc.life -= dt;
    if (entity.meleeArc.life <= 0) state.world.remove(entity);
    else state.world.update(entity);
  }

  for (const entity of state.world.with('health')) {
    entity.health.hitFlash = Math.max(0, entity.health.hitFlash - dt * 2.8);
  }

  for (const entity of state.world.with('identity', 'character', 'motion', 'stats', 'equipment', 'combat', 'transform')) {
    advanceCombatEntity(state, entity, dt);
  }
}

export function triggerEntityAttack(state: GameWorldState, entityId = state.resources.selectedCharacterId) {
  const entity = findEntityById(state, entityId);
  if (!entity?.identity || !entity.motion || !entity.transform || !entity.stats || !entity.equipment || !entity.combat || !entity.faction) return '';
  const weaponId = entity.equipment.mainHandWeaponId;
  const weapon = weaponDefinitions[weaponId];

  if (weapon.attack.type === 'projectile') {
    const attack = createWeaponAttack({
      weaponId,
      ownerId: entity.identity.id,
      teamId: entity.faction.teamId,
      origin: entity.transform.position,
      facingYaw: entity.transform.rotation[1],
      stats: entity.stats,
    });
    if (attack.projectile && attack.projectilePosition) {
      state.world.add({
        identity: { id: createEntityId('projectile'), displayName: weapon.attackName },
        transform: { position: attack.projectilePosition, rotation: [0, entity.transform.rotation[1], 0], scale: [1, 1, 1] },
        projectile: attack.projectile,
        renderable: { layer: 'projectile' },
      });
    }
    entity.motion = { ...entity.motion, action: 'attack', actionTimer: 0.22, squash: 0.9, stretch: 1.08 };
    state.world.update(entity);
    return attack.log;
  }

  if (entity.combat.activeMeleeAttack) {
    if (!entity.combat.activeMeleeAttack.queued) {
      entity.combat.activeMeleeAttack = {
        ...entity.combat.activeMeleeAttack,
        queued: true,
      };
      state.world.update(entity);
      return `[combat.queue] nextStep=${Math.min(entity.combat.activeMeleeAttack.comboIndex + 2, getWeaponComboStepCount(weaponId))}`;
    }
    return '';
  }

  const comboIndex = entity.combat.comboRestartTimer > 0 ? 1 : 0;
  const attack = createWeaponAttack({
    weaponId,
    ownerId: entity.identity.id,
    teamId: entity.faction.teamId,
    origin: entity.transform.position,
    facingYaw: entity.transform.rotation[1],
    stats: entity.stats,
    comboIndex: Math.min(comboIndex, getWeaponComboStepCount(weaponId) - 1),
  });
  if (attack.meleeArc) {
    state.world.add({
      identity: { id: createEntityId('melee-arc'), displayName: `${weapon.name} arc` },
      transform: { position: [...entity.transform.position], rotation: [0, entity.transform.rotation[1], 0], scale: [1, 1, 1] },
      meleeArc: attack.meleeArc,
      renderable: { layer: 'effect' },
    });
  }
  entity.combat.activeMeleeAttack = attack.meleeAttack ?? null;
  entity.combat.comboRestartTimer = comboRestartWindow;
  entity.motion = { ...entity.motion, action: 'attack', actionTimer: attack.meleeAttack?.duration ?? 0.54, squash: 0.9, stretch: 1.08 };
  state.world.update(entity);
  return attack.log;
}

export function resetTrainingDummy(state: GameWorldState) {
  const dummy = getTrainingDummy(state);
  if (!dummy?.health) return;
  dummy.health.current = dummy.health.max;
  dummy.health.hitFlash = 0;
  dummy.health.lastDamage = 0;
  state.world.update(dummy);
}

export function setCaptureRuntime(
  state: GameWorldState,
  payload: {
    classId: CharacterClassId;
    motion: SlimeMotionState;
    projectiles?: Array<{ kind: 'arrow' | 'magic_orb'; position: [number, number, number]; velocity: [number, number, number]; life: number }>;
    meleeArcs?: Array<Omit<NonNullable<GameEntity['meleeArc']>, 'ownerId'>>;
    activeMeleeAttack?: NonNullable<NonNullable<GameEntity['combat']>['activeMeleeAttack']>;
    comboRestartTimer?: number;
    dummy?: Partial<{ position: [number, number, number]; health: number; hitFlash: number; lastDamage: number }>;
    showCombatDebug?: boolean;
  },
) {
  for (const entity of [...state.world.with('projectile').entities, ...state.world.with('meleeArc').entities]) {
    state.world.remove(entity);
  }
  const character = getSelectedCharacter(state);
  if (character?.identity && character.character && character.motion && character.transform && character.stats && character.health && character.combat && character.equipment) {
    character.character.classId = payload.classId;
    character.stats = cloneStats(slimeClasses[payload.classId].stats);
    character.health.max = character.stats.health;
    character.motion = cloneMotion(payload.motion);
    character.transform.position = [...payload.motion.position];
    character.combat.activeMeleeAttack = payload.activeMeleeAttack ?? null;
    character.combat.comboRestartTimer = payload.comboRestartTimer ?? 0;
    if (payload.classId === 'warrior') character.equipment.mainHandWeaponId = 'sword';
    if (payload.classId === 'archer') character.equipment.mainHandWeaponId = 'bow';
    if (payload.classId === 'mage') character.equipment.mainHandWeaponId = 'staff';
    state.world.update(character);
    for (const projectile of payload.projectiles ?? []) {
      state.world.add({
        identity: { id: createEntityId('capture-projectile'), displayName: projectile.kind },
        transform: { position: [...projectile.position], rotation: [0, 0, 0], scale: [1, 1, 1] },
        projectile: {
          kind: projectile.kind,
          velocity: [...projectile.velocity],
          life: projectile.life,
          ownerId: character.identity.id,
          teamId: character.faction?.teamId ?? 'players',
          damage: 0,
          damageType: projectile.kind === 'magic_orb' ? 'magic' : 'physical',
        },
        renderable: { layer: 'projectile' },
      });
    }
    for (const arc of payload.meleeArcs ?? []) {
      state.world.add({
        identity: { id: createEntityId('capture-arc'), displayName: 'Capture arc' },
        transform: { position: [...payload.motion.position], rotation: [0, arc.facingYaw ?? character.transform.rotation[1], 0], scale: [1, 1, 1] },
        meleeArc: { ...arc, facingYaw: arc.facingYaw ?? character.transform.rotation[1], ownerId: character.identity.id },
        renderable: { layer: 'effect' },
      });
    }
  }
  const dummy = getTrainingDummy(state);
  if (dummy?.health && dummy.transform && payload.dummy) {
    if (payload.dummy.position) dummy.transform.position = [...payload.dummy.position];
    if (typeof payload.dummy.health === 'number') dummy.health.current = payload.dummy.health;
    if (typeof payload.dummy.hitFlash === 'number') dummy.health.hitFlash = payload.dummy.hitFlash;
    if (typeof payload.dummy.lastDamage === 'number') dummy.health.lastDamage = payload.dummy.lastDamage;
    state.world.update(dummy);
  }
}

function advanceCombatEntity(state: GameWorldState, entity: GameEntity & Required<Pick<GameEntity, 'identity' | 'motion' | 'stats' | 'equipment' | 'combat' | 'transform'>>, dt: number) {
  let activeMeleeAttack = entity.combat.activeMeleeAttack;
  entity.combat.comboRestartTimer = Math.max(0, entity.combat.comboRestartTimer - dt);
  if (!activeMeleeAttack) return;

  activeMeleeAttack = advanceAttack(activeMeleeAttack, dt);
  entity.motion = {
    ...entity.motion,
    action: 'attack',
    actionTimer: Math.max(0, activeMeleeAttack.duration - activeMeleeAttack.elapsed),
    squash: Math.min(entity.motion.squash, activeMeleeAttack.impactScale),
    stretch: Math.max(entity.motion.stretch, 1.04),
  };

  if (!activeMeleeAttack.hitApplied && activeMeleeAttack.hitbox.active) {
    const target = findMeleeTarget(state, entity, activeMeleeAttack);
    if (target?.health) {
      const damage = getWeaponMeleeDamage(entity.stats, entity.equipment.mainHandWeaponId, activeMeleeAttack.comboIndex);
      applyDamage(target.health, damage);
      activeMeleeAttack = {
        ...activeMeleeAttack,
        hitApplied: true,
      };
    }
  }

  if (activeMeleeAttack.elapsed >= activeMeleeAttack.duration) {
    const stepCount = getWeaponComboStepCount(entity.equipment.mainHandWeaponId);
    const nextComboIndex = activeMeleeAttack.comboIndex + 1;
    if (activeMeleeAttack.queued && nextComboIndex < stepCount) {
      const attack = createWeaponAttack({
        weaponId: entity.equipment.mainHandWeaponId,
        ownerId: entity.identity.id,
        teamId: entity.faction?.teamId ?? 'neutral',
        origin: entity.transform.position,
        facingYaw: entity.transform.rotation[1],
        stats: entity.stats,
        comboIndex: nextComboIndex,
      });
      activeMeleeAttack = attack.meleeAttack ?? null;
      if (attack.meleeArc) {
        state.world.add({
          identity: { id: createEntityId('melee-arc'), displayName: 'Combo arc' },
          transform: { position: [...entity.transform.position], rotation: [0, entity.transform.rotation[1], 0], scale: [1, 1, 1] },
          meleeArc: attack.meleeArc,
          renderable: { layer: 'effect' },
        });
      }
      entity.combat.comboRestartTimer = comboRestartWindow;
    } else {
      activeMeleeAttack = null;
      entity.combat.comboRestartTimer = comboRestartWindow;
      if (entity.motion.grounded && Math.hypot(entity.motion.velocity[0], entity.motion.velocity[2]) > 0.18) {
        entity.motion = { ...entity.motion, action: 'move', actionTimer: 0.12 };
      } else if (entity.motion.grounded) {
        entity.motion = { ...entity.motion, action: 'idle', actionTimer: 0 };
      }
    }
  }

  entity.combat.activeMeleeAttack = activeMeleeAttack;
  state.world.update(entity);
}

function findMeleeTarget(state: GameWorldState, source: GameEntity, attack: NonNullable<NonNullable<GameEntity['combat']>['activeMeleeAttack']>) {
  if (!source.transform) return undefined;
  for (const target of state.world.with('targetable', 'health', 'transform')) {
    if (getDisposition(state, source, target) !== 'hostile') continue;
    if (isTargetInsideHitbox(source.transform.position, target.transform.position, attack.hitbox)) return target;
  }
  return undefined;
}

function findProjectileTarget(state: GameWorldState, owner: GameEntity, projectile: GameEntity & Required<Pick<GameEntity, 'projectile' | 'transform'>>) {
  for (const target of state.world.with('targetable', 'health', 'transform')) {
    if (getDisposition(state, owner, target) !== 'hostile') continue;
    const radius = target.targetable.radius + (projectile.projectile.kind === 'magic_orb' ? 0.3 : 0.18);
    const dx = target.transform.position[0] - projectile.transform.position[0];
    const dy = target.transform.position[1] + 0.9 - projectile.transform.position[1];
    const dz = target.transform.position[2] - projectile.transform.position[2];
    if (Math.hypot(dx, dy, dz) <= radius) return target;
  }
  return undefined;
}

function resolveSoftBodyCollision(
  previousPosition: [number, number, number],
  desiredPosition: [number, number, number],
  velocity: [number, number, number],
  deformable: DeformableComponent,
  obstacles: Array<GameEntity & { collider: ColliderComponent; transform: NonNullable<GameEntity['transform']> }>,
) {
  let nextPosition: [number, number, number] = [...desiredPosition];
  let nextVelocity: [number, number, number] = [...velocity];
  let effectiveRadius = deformable.baseRadius;
  let contactNormal: [number, number, number] = [0, 0, 0];
  let wallCompression = 0;
  const lateralCompression: [number, number] = [0, 0];
  const contacts: SoftBodyContact[] = [];
  let start: [number, number, number] = [...previousPosition];
  let desired: [number, number, number] = [...desiredPosition];

  for (let iteration = 0; iteration < 3; iteration += 1) {
    const hit = findEarliestSweptBoxHit(start, desired, deformable.minRadius, obstacles);
    if (!hit) {
      nextPosition = [...desired];
      break;
    }

    const delta: [number, number, number] = [desired[0] - start[0], desired[1] - start[1], desired[2] - start[2]];
    const safeT = Math.max(0, hit.t - 0.002);
    nextPosition = [
      start[0] + delta[0] * safeT,
      desired[1],
      start[2] + delta[2] * safeT,
    ];
    const intoWall = nextVelocity[0] * hit.normal[0] + nextVelocity[2] * hit.normal[2];
    contacts.push({
      obstacleId: hit.obstacleId,
      type: 'wall',
      point: [nextPosition[0], nextPosition[1] + deformable.baseHeight * 0.48, nextPosition[2]],
      normal: hit.normal,
      depth: Math.max(0.02, (1 - hit.t) * deformable.minRadius),
      compression: 0.65,
    });
    if (intoWall < 0) {
      nextVelocity = [
        nextVelocity[0] - hit.normal[0] * intoWall,
        nextVelocity[1],
        nextVelocity[2] - hit.normal[2] * intoWall,
      ];
    }
    const remainingT = 1 - hit.t;
    const remainingDelta: [number, number, number] = [delta[0] * remainingT, 0, delta[2] * remainingT];
    const intoDelta = remainingDelta[0] * hit.normal[0] + remainingDelta[2] * hit.normal[2];
    const slideDelta: [number, number, number] = intoDelta < 0
      ? [remainingDelta[0] - hit.normal[0] * intoDelta, 0, remainingDelta[2] - hit.normal[2] * intoDelta]
      : remainingDelta;
    start = [...nextPosition];
    desired = [nextPosition[0] + slideDelta[0], desired[1], nextPosition[2] + slideDelta[2]];
  }

  for (const obstacle of obstacles) {
    const halfExtents = obstacle.collider.halfExtents;
    if (!halfExtents) continue;
    const nearest = nearestPointOnBox(nextPosition, obstacle.transform.position, halfExtents);
    const deltaX = nextPosition[0] - nearest[0];
    const deltaZ = nextPosition[2] - nearest[2];
    const distance = Math.hypot(deltaX, deltaZ);
    if (distance < deformable.baseRadius) {
      const compression = 1 - clamp((distance - deformable.minRadius) / (deformable.baseRadius - deformable.minRadius), 0, 1);
      wallCompression = Math.max(wallCompression, compression);
      effectiveRadius = Math.min(effectiveRadius, Math.max(deformable.minRadius, distance));
      const normal = distance > 0.0001 ? [deltaX / distance, 0, deltaZ / distance] as [number, number, number] : fallbackBoxNormal(nextPosition, obstacle.transform.position, halfExtents);
      contacts.push({
        obstacleId: obstacle.identity?.id ?? 'obstacle',
        type: 'wall',
        point: [nearest[0], nextPosition[1] + deformable.baseHeight * 0.48, nearest[2]],
        normal,
        depth: Math.max(0, deformable.baseRadius - distance),
        compression,
      });
      contactNormal = addNormals(contactNormal, normal, compression);
      lateralCompression[0] = Math.max(lateralCompression[0], Math.abs(normal[0]) * compression);
      lateralCompression[1] = Math.max(lateralCompression[1], Math.abs(normal[2]) * compression);
    }

    const minDistance = deformable.minRadius;
    if (distance < minDistance) {
      const normal = distance > 0.0001 ? [deltaX / distance, 0, deltaZ / distance] as [number, number, number] : fallbackBoxNormal(nextPosition, obstacle.transform.position, halfExtents);
      const push = minDistance - distance;
      nextPosition = [nextPosition[0] + normal[0] * push, nextPosition[1], nextPosition[2] + normal[2] * push];
      const intoWall = nextVelocity[0] * normal[0] + nextVelocity[2] * normal[2];
      if (intoWall < 0) {
        nextVelocity = [nextVelocity[0] - normal[0] * intoWall, nextVelocity[1], nextVelocity[2] - normal[2] * intoWall];
      }
    }
  }

  return {
    position: nextPosition,
    velocity: nextVelocity,
    effectiveRadius,
    wallCompression,
    lateralCompression,
    contactNormal: normalizeVec3(contactNormal),
    contacts,
  };
}

function updateDeformable(
  deformable: DeformableComponent,
  motion: SlimeMotionState,
  resolved: ReturnType<typeof resolveSoftBodyCollision>,
): DeformableComponent {
  const groundSquash = motion.grounded ? 0.22 : 0;
  const wallCompression = resolved.wallCompression ?? 0;
  const squeeze = Math.max(wallCompression, groundSquash * 0.35);
  const height = deformable.baseHeight * (1 - groundSquash * 0.28 + wallCompression * 0.26);
  return {
    ...deformable,
    effectiveRadius: resolved.effectiveRadius ?? deformable.baseRadius,
    height,
    groundSquash,
    wallCompression,
    lateralCompression: resolved.lateralCompression ?? [0, 0],
    squeeze,
    contactNormal: resolved.contactNormal ?? [0, 0, 0],
  };
}

function buildContactManifold(
  deformable: DeformableComponent,
  contacts: SoftBodyContact[],
  position: [number, number, number],
): ContactManifoldComponent {
  const groundedContact: SoftBodyContact | undefined = deformable.groundSquash > 0
    ? {
      obstacleId: 'ground',
      type: 'ground',
      point: [position[0], 0, position[2]],
      normal: [0, 1, 0],
      depth: deformable.groundSquash * deformable.baseHeight * 0.35,
      compression: deformable.groundSquash,
    }
    : undefined;
  const allContacts = groundedContact ? [groundedContact, ...contacts] : contacts;
  const wallContacts = allContacts.filter((contact) => contact.type === 'wall');
  const squeezeAxis = wallContacts.length >= 2
    ? normalizeVec3(addNormals(wallContacts[0].normal, wallContacts[1].normal, 1))
    : deformable.contactNormal;
  return {
    contacts: allContacts.slice(0, 8),
    groundCompression: deformable.groundSquash,
    wallCompression: deformable.wallCompression,
    squeezeAxis,
    effectiveRadius: deformable.effectiveRadius,
    visualBounds: {
      min: [
        position[0] - deformable.baseRadius,
        position[1],
        position[2] - deformable.baseRadius,
      ],
      max: [
        position[0] + deformable.baseRadius,
        position[1] + deformable.height,
        position[2] + deformable.baseRadius,
      ],
    },
  };
}

function measureSoftBodyCompression(
  position: [number, number, number],
  deformable: DeformableComponent,
  obstacles: Array<GameEntity & { collider: ColliderComponent; transform: NonNullable<GameEntity['transform']> }>,
) {
  let effectiveRadius = deformable.baseRadius;
  let contactNormal: [number, number, number] = [0, 0, 0];
  let wallCompression = 0;
  const lateralCompression: [number, number] = [0, 0];
  for (const obstacle of obstacles) {
    const halfExtents = obstacle.collider.halfExtents;
    if (!halfExtents) continue;
    const nearest = nearestPointOnBox(position, obstacle.transform.position, halfExtents);
    const deltaX = position[0] - nearest[0];
    const deltaZ = position[2] - nearest[2];
    const distance = Math.hypot(deltaX, deltaZ);
    if (distance >= deformable.baseRadius) continue;
    const normal = distance > 0.0001 ? [deltaX / distance, 0, deltaZ / distance] as [number, number, number] : fallbackBoxNormal(position, obstacle.transform.position, halfExtents);
    const compression = 1 - clamp((distance - deformable.minRadius) / (deformable.baseRadius - deformable.minRadius), 0, 1);
    wallCompression = Math.max(wallCompression, compression);
    effectiveRadius = Math.min(effectiveRadius, Math.max(deformable.minRadius, distance));
    contactNormal = addNormals(contactNormal, normal, compression);
    lateralCompression[0] = Math.max(lateralCompression[0], Math.abs(normal[0]) * compression);
    lateralCompression[1] = Math.max(lateralCompression[1], Math.abs(normal[2]) * compression);
  }
  return {
    effectiveRadius,
    wallCompression,
    lateralCompression,
    contactNormal: normalizeVec3(contactNormal),
  };
}

function createDefaultDeformable(): DeformableComponent {
  return {
    baseRadius: slimeBaseRadius,
    minRadius: slimeMinRadius,
    effectiveRadius: slimeBaseRadius,
    baseHeight: slimeBaseHeight,
    height: slimeBaseHeight,
    pressure: 0.72,
    stiffness: 0.92,
    damping: 0.78,
    smoothing: 16,
    volumePreservation: 0.84,
    maxCompression: 0.42,
    groundSquash: 0,
    wallCompression: 0,
    lateralCompression: [0, 0],
    squeeze: 0,
    contactNormal: [0, 0, 0],
  };
}

function normalizeDeformable(deformable: DeformableComponent | undefined): DeformableComponent {
  return { ...createDefaultDeformable(), ...deformable };
}

function updateFacingFromMovement(
  entity: GameEntity & Required<Pick<GameEntity, 'motion' | 'transform'>>,
  input: MovementInput,
  dt: number,
) {
  const targetYaw = getMoveFacingYaw(input);
  if (typeof targetYaw !== 'number') return;
  const hurtLocked = entity.motion.action === 'hurt' && entity.motion.actionTimer > 0;
  if (hurtLocked) return;

  const attackLocked = entity.motion.action === 'attack' && entity.motion.actionTimer > 0;
  const responsiveness = attackLocked ? 2.8 : entity.motion.grounded ? 7.5 : 4.2;
  entity.transform.rotation = [
    entity.transform.rotation[0],
    dampAngle(entity.transform.rotation[1], targetYaw, responsiveness, dt),
    entity.transform.rotation[2],
  ];
}

function applyDamage(health: HealthComponent, damage: number) {
  health.current = Math.max(0, health.current - damage);
  health.hitFlash = 1;
  health.lastDamage = damage;
}

function createDefaultObstacles() {
  return [
    createObstacle({ id: 'wall-left', displayName: 'Compression Wall L', position: [-0.62, 0.55, 1.45], halfExtents: [0.16, 0.55, 1.35] }),
    createObstacle({ id: 'wall-right', displayName: 'Compression Wall R', position: [0.62, 0.55, 1.45], halfExtents: [0.16, 0.55, 1.35] }),
    createObstacle({ id: 'wall-north', displayName: 'Arena Wall N', position: [0, 0.55, -13.65], halfExtents: [13.65, 0.55, 0.22] }),
    createObstacle({ id: 'wall-south', displayName: 'Arena Wall S', position: [0, 0.55, 13.65], halfExtents: [13.65, 0.55, 0.22] }),
    createObstacle({ id: 'wall-west', displayName: 'Arena Wall W', position: [-13.65, 0.55, 0], halfExtents: [0.22, 0.55, 13.65] }),
    createObstacle({ id: 'wall-east', displayName: 'Arena Wall E', position: [13.65, 0.55, 0], halfExtents: [0.22, 0.55, 13.65] }),
    createObstacle({ id: 'block-a', displayName: 'Physics Block A', position: [-5.8, 0.45, -3.1], halfExtents: [0.8, 0.45, 1.8] }),
    createObstacle({ id: 'block-b', displayName: 'Physics Block B', position: [4.8, 0.7, -4.2], halfExtents: [1.2, 0.7, 0.42] }),
    createObstacle({ id: 'block-c', displayName: 'Physics Block C', position: [-3.2, 0.5, 5.1], halfExtents: [0.55, 0.5, 0.55] }),
    createObstacle({ id: 'block-d', displayName: 'Physics Block D', position: [6.5, 0.55, 3.4], halfExtents: [0.45, 0.55, 2.4] }),
    createObstacle({ id: 'block-e', displayName: 'Physics Block E', position: [0, 0.32, -7.2], halfExtents: [2.8, 0.32, 0.35] }),
  ];
}

function nearestPointOnBox(point: [number, number, number], center: [number, number, number], halfExtents: [number, number, number]): [number, number, number] {
  return [
    clamp(point[0], center[0] - halfExtents[0], center[0] + halfExtents[0]),
    clamp(point[1], center[1] - halfExtents[1], center[1] + halfExtents[1]),
    clamp(point[2], center[2] - halfExtents[2], center[2] + halfExtents[2]),
  ];
}

function fallbackBoxNormal(point: [number, number, number], center: [number, number, number], halfExtents: [number, number, number]): [number, number, number] {
  const localX = point[0] - center[0];
  const localZ = point[2] - center[2];
  const exitX = halfExtents[0] - Math.abs(localX);
  const exitZ = halfExtents[2] - Math.abs(localZ);
  if (exitX < exitZ) return [localX >= 0 ? 1 : -1, 0, 0];
  return [0, 0, localZ >= 0 ? 1 : -1];
}

function findEarliestSweptBoxHit(
  start: [number, number, number],
  desired: [number, number, number],
  radius: number,
  obstacles: Array<GameEntity & { collider: ColliderComponent; transform: NonNullable<GameEntity['transform']> }>,
) {
  let earliest: { t: number; normal: [number, number, number]; obstacleId: string } | undefined;
  for (const obstacle of obstacles) {
    const halfExtents = obstacle.collider.halfExtents;
    if (!halfExtents) continue;
    const hit = sweptPointAgainstExpandedBox(start, desired, obstacle.transform.position, halfExtents, radius);
    if (!hit) continue;
    if (!earliest || hit.t < earliest.t) earliest = { ...hit, obstacleId: obstacle.identity?.id ?? 'obstacle' };
  }
  return earliest;
}

function sweptPointAgainstExpandedBox(
  start: [number, number, number],
  desired: [number, number, number],
  center: [number, number, number],
  halfExtents: [number, number, number],
  radius: number,
) {
  const minX = center[0] - halfExtents[0] - radius;
  const maxX = center[0] + halfExtents[0] + radius;
  const minZ = center[2] - halfExtents[2] - radius;
  const maxZ = center[2] + halfExtents[2] + radius;
  const startInside = start[0] >= minX && start[0] <= maxX && start[2] >= minZ && start[2] <= maxZ;
  if (startInside) {
    return { t: 0, normal: fallbackBoxNormal(start, center, halfExtents) };
  }

  const dx = desired[0] - start[0];
  const dz = desired[2] - start[2];
  if (Math.abs(dx) <= 0.000001 && Math.abs(dz) <= 0.000001) return undefined;

  let tEnter = 0;
  let tExit = 1;
  let normal: [number, number, number] = [0, 0, 0];

  if (Math.abs(dx) <= 0.000001) {
    if (start[0] < minX || start[0] > maxX) return undefined;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - start[0]) * inv;
    let t2 = (maxX - start[0]) * inv;
    let axisNormal: [number, number, number] = dx > 0 ? [-1, 0, 0] : [1, 0, 0];
    if (t1 > t2) {
      [t1, t2] = [t2, t1];
      axisNormal = dx > 0 ? [-1, 0, 0] : [1, 0, 0];
    }
    if (t1 > tEnter) {
      tEnter = t1;
      normal = axisNormal;
    }
    tExit = Math.min(tExit, t2);
    if (tEnter > tExit) return undefined;
  }

  if (Math.abs(dz) <= 0.000001) {
    if (start[2] < minZ || start[2] > maxZ) return undefined;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - start[2]) * inv;
    let t2 = (maxZ - start[2]) * inv;
    let axisNormal: [number, number, number] = dz > 0 ? [0, 0, -1] : [0, 0, 1];
    if (t1 > t2) {
      [t1, t2] = [t2, t1];
      axisNormal = dz > 0 ? [0, 0, -1] : [0, 0, 1];
    }
    if (t1 > tEnter) {
      tEnter = t1;
      normal = axisNormal;
    }
    tExit = Math.min(tExit, t2);
    if (tEnter > tExit) return undefined;
  }

  if (tEnter < 0 || tEnter > 1) return undefined;
  return { t: tEnter, normal };
}

function addNormals(a: [number, number, number], b: [number, number, number], weight: number): [number, number, number] {
  return [a[0] + b[0] * weight, a[1] + b[1] * weight, a[2] + b[2] * weight];
}

function normalizeVec3(vector: [number, number, number]): [number, number, number] {
  const length = Math.hypot(vector[0], vector[1], vector[2]);
  if (length <= 0.0001) return [0, 0, 0];
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}

function dampAngle(current: number, target: number, responsiveness: number, dt: number) {
  return normalizeAngle(current + normalizeAngle(target - current) * (1 - Math.exp(-responsiveness * dt)));
}

function normalizeAngle(angle: number) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function advanceAttack(attack: NonNullable<NonNullable<GameEntity['combat']>['activeMeleeAttack']>, dt: number) {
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

function relationKey(sourceTeam: TeamId, targetTeam: TeamId) {
  return `${sourceTeam}:${targetTeam}`;
}

function createEntityId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function cloneResources(resources: GameWorldResources): GameWorldResources {
  return {
    selectedCharacterId: resources?.selectedCharacterId ?? 'player-1',
    playerCharacterId: resources?.playerCharacterId ?? 'player-1',
    teams: { ...defaultTeams, ...(resources?.teams ?? {}) },
    teamRelations: { ...defaultTeamRelations, ...(resources?.teamRelations ?? {}) },
  };
}

function cloneEntity<T extends GameEntity>(entity: T): T {
  return JSON.parse(JSON.stringify(entity)) as T;
}

function cloneStats(stats: typeof slimeClasses.archer.stats) {
  return { ...stats };
}

function cloneMotion(motion: SlimeMotionState): SlimeMotionState {
  return {
    ...motion,
    position: [...motion.position],
    velocity: [...motion.velocity],
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
