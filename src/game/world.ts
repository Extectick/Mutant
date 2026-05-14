import { World } from 'miniplex';
import { slimeClasses } from './classes';
import { createWeaponAttack, getWeaponComboStepCount, getWeaponMeleeDamage, isTargetInsideHitbox } from './combat';
import { getMoveFacingYaw, initialMotion, simulateSlimeMotion } from './movement';
import { weaponDefinitions } from './weapons';
import type {
  CharacterClassId,
  CharacterModelId,
  Disposition,
  EntityId,
  GameEntity,
  HealthComponent,
  MovementInput,
  SlimeMotionState,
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
  return {
    world,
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
}): GameEntity & Required<Pick<GameEntity, 'identity' | 'character' | 'transform' | 'motion' | 'stats' | 'health' | 'faction' | 'equipment' | 'combat' | 'renderable' | 'targetable'>> {
  const classDefinition = slimeClasses[classId];
  const stats = cloneStats(classDefinition.stats);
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
    targetable: { radius: 0.75 },
    ...(playerControlled ? { playerControl: { inputSource: 'local' as const } } : {}),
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
  if (!findEntityById(state, state.resources.playerCharacterId)) {
    const firstCharacter = state.world.with('character', 'identity').first;
    state.resources.playerCharacterId = firstCharacter?.identity.id ?? 'player-1';
  }
  if (!findEntityById(state, state.resources.selectedCharacterId)) {
    state.resources.selectedCharacterId = state.resources.playerCharacterId;
  }
  return state;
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
  for (const entity of state.world.with('character', 'motion', 'stats', 'transform')) {
    const entityInput = entity.playerControl ? input : { forward: 0, strafe: 0, jump: false };
    const nextMotion = simulateSlimeMotion(entity.motion, entityInput, entity.stats, clampedDt);
    entity.motion = nextMotion;
    entity.transform.position = [...nextMotion.position];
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
