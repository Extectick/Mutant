import { describe, expect, it } from 'vitest';
import { applyConfiguratorSnapshot, getConfiguratorSnapshot, useConfiguratorStore } from '../store/useConfiguratorStore';
import { getCameraRelativeMoveVector } from './movement';
import { estimateSoftBodyVolumeScale, projectSoftBodyVertex } from './softBody';
import { createCharacter, createGameWorld, equipSelectedWeapon, getDisposition, getTrainingDummy, runSimulation, triggerEntityAttack } from './world';

describe('ECS character world', () => {
  it('creates a character with class, model, weapon, team, and runtime stats', () => {
    const character = createCharacter({
      id: 'hero-1',
      displayName: 'Hero',
      classId: 'mage',
      weaponId: 'sword',
      modelId: 'slime',
      teamId: 'players',
      playerControlled: true,
    });

    expect(character.identity.id).toBe('hero-1');
    expect(character.character.classId).toBe('mage');
    expect(character.character.modelId).toBe('slime');
    expect(character.equipment.mainHandWeaponId).toBe('sword');
    expect(character.faction.teamId).toBe('players');
    expect(character.stats.magicDamage).toBe(22);
    expect(character.health.max).toBe(72);
  });

  it('allows class and weapon to vary independently', () => {
    const warriorWithBow = createCharacter({
      id: 'warrior-bow',
      displayName: 'Warrior Bow',
      classId: 'warrior',
      weaponId: 'bow',
      teamId: 'players',
    });
    const mageWithSword = createCharacter({
      id: 'mage-sword',
      displayName: 'Mage Sword',
      classId: 'mage',
      weaponId: 'sword',
      teamId: 'players',
    });

    expect(warriorWithBow.character.classId).toBe('warrior');
    expect(warriorWithBow.equipment.mainHandWeaponId).toBe('bow');
    expect(mageWithSword.character.classId).toBe('mage');
    expect(mageWithSword.equipment.mainHandWeaponId).toBe('sword');
  });

  it('resolves team disposition as self, friendly, hostile, or neutral', () => {
    const state = createGameWorld();
    const player = state.world.with('character', 'identity').first!;
    const ally = state.world.add(createCharacter({ id: 'ally-1', displayName: 'Ally', classId: 'archer', teamId: 'allies' }));
    const enemy = getTrainingDummy(state)!;
    const neutral = state.world.add(createCharacter({ id: 'neutral-1', displayName: 'Neutral', classId: 'mage', teamId: 'neutral' }));

    expect(getDisposition(state, player, player)).toBe('self');
    expect(getDisposition(state, player, ally)).toBe('friendly');
    expect(getDisposition(state, player, enemy)).toBe('hostile');
    expect(getDisposition(state, player, neutral)).toBe('neutral');
  });

  it('damages hostile targets but not friendly targets', () => {
    const hostileState = createGameWorld();
    equipSelectedWeapon(hostileState, 'sword');
    const hostileDummy = getTrainingDummy(hostileState)!;
    triggerEntityAttack(hostileState);
    for (let index = 0; index < 24; index += 1) {
      runSimulation(hostileState, 1 / 60, { forward: 0, strafe: 0, jump: false });
    }
    expect(hostileDummy.health.current).toBeLessThan(hostileDummy.health.max);

    const friendlyState = createGameWorld();
    equipSelectedWeapon(friendlyState, 'sword');
    const friendlyDummy = getTrainingDummy(friendlyState)!;
    friendlyDummy.faction!.teamId = 'players';
    triggerEntityAttack(friendlyState);
    for (let index = 0; index < 24; index += 1) {
      runSimulation(friendlyState, 1 / 60, { forward: 0, strafe: 0, jump: false });
    }
    expect(friendlyDummy.health.current).toBe(friendlyDummy.health.max);
  });

  it('moves player relative to camera yaw and normalizes diagonal input', () => {
    const forward = createGameWorld();
    const forwardPlayer = forward.world.with('character', 'motion').first!;
    runSimulation(forward, 1 / 60, { forward: 1, strafe: 0, jump: false, cameraYaw: 0 });
    expect(forwardPlayer.motion.velocity[2]).toBeLessThan(0);
    expect(Math.abs(forwardPlayer.motion.velocity[0])).toBeLessThan(0.001);

    const rotated = createGameWorld();
    const rotatedPlayer = rotated.world.with('character', 'motion').first!;
    runSimulation(rotated, 1 / 60, { forward: 1, strafe: 0, jump: false, cameraYaw: Math.PI / 2 });
    expect(rotatedPlayer.motion.velocity[0]).toBeLessThan(0);
    expect(Math.abs(rotatedPlayer.motion.velocity[2])).toBeLessThan(0.001);

    const diagonal = getCameraRelativeMoveVector({ forward: 1, strafe: 1, jump: false, cameraYaw: 0 });
    expect(Math.hypot(diagonal[0], diagonal[1])).toBeLessThanOrEqual(1);
  });

  it('keeps idle facing stable and turns smoothly when moving', () => {
    const idle = createGameWorld();
    const idlePlayer = idle.world.with('character', 'transform').first!;
    idlePlayer.transform.rotation[1] = 1.1;
    runSimulation(idle, 1 / 60, { forward: 0, strafe: 0, jump: false, cameraYaw: 0 });
    expect(idlePlayer.transform.rotation[1]).toBeCloseTo(1.1);

    const moving = createGameWorld();
    const movingPlayer = moving.world.with('character', 'transform').first!;
    runSimulation(moving, 1 / 60, { forward: 1, strafe: 0, jump: false, cameraYaw: Math.PI / 2 });
    expect(movingPlayer.transform.rotation[1]).toBeGreaterThan(0);
    expect(movingPlayer.transform.rotation[1]).toBeLessThan(Math.PI / 2);
  });

  it('turns across the 180 degree boundary by the shortest path', () => {
    const state = createGameWorld();
    const player = state.world.with('character', 'transform').first!;
    player.transform.rotation[1] = Math.PI - 0.02;
    runSimulation(state, 1 / 60, { forward: 1, strafe: 0, jump: false, cameraYaw: -Math.PI + 0.02 });
    const delta = Math.atan2(Math.sin(player.transform.rotation[1] - (Math.PI - 0.02)), Math.cos(player.transform.rotation[1] - (Math.PI - 0.02)));
    expect(Math.abs(delta)).toBeLessThan(0.02);
  });

  it('fires projectile attacks along the character facing yaw', () => {
    const state = createGameWorld();
    equipSelectedWeapon(state, 'bow');
    const player = state.world.with('character', 'transform').first!;
    player.transform.rotation[1] = Math.PI / 2;
    triggerEntityAttack(state);
    const projectile = state.world.with('projectile').first!;
    expect(projectile.projectile.velocity[0]).toBeLessThan(0);
    expect(Math.abs(projectile.projectile.velocity[2])).toBeLessThan(0.001);
  });

  it('keeps grounded slime softly flattened against the floor', () => {
    const state = createGameWorld();
    const player = state.world.with('character', 'motion', 'transform', 'deformable').first!;
    player.motion.position = [-2, 0, 0];
    player.transform.position = [-2, 0, 0];
    runSimulation(state, 1 / 60, { forward: 0, strafe: 0, jump: false });
    expect(player.deformable.groundSquash).toBeGreaterThan(0);
    expect(player.deformable.height).toBeLessThan(player.deformable.baseHeight);
  });

  it('compresses near walls and shrinks the targetable radius', () => {
    const state = createGameWorld();
    const player = state.world.with('character', 'motion', 'transform', 'deformable', 'targetable').first!;
    player.motion.position = [0, 0, 1.45];
    player.transform.position = [0, 0, 1.45];
    runSimulation(state, 1 / 60, { forward: 0, strafe: 0, jump: false });
    expect(player.deformable.wallCompression).toBeGreaterThan(0);
    expect(player.deformable.effectiveRadius).toBeLessThan(player.deformable.baseRadius);
    expect(player.targetable.radius).toBeCloseTo(player.deformable.effectiveRadius);
  });

  it('lets slime squeeze through the default corridor while compressed', () => {
    const state = createGameWorld();
    const player = state.world.with('character', 'motion', 'transform', 'deformable', 'contactManifold').first!;
    player.motion.position = [0, 0, 0.2];
    player.transform.position = [0, 0, 0.2];
    let narrowestRadius = player.deformable.baseRadius;
    let maxWallContacts = 0;
    for (let index = 0; index < 80; index += 1) {
      runSimulation(state, 1 / 60, { forward: 1, strafe: 0, jump: false, cameraYaw: Math.PI });
      narrowestRadius = Math.min(narrowestRadius, player.deformable.effectiveRadius);
      maxWallContacts = Math.max(maxWallContacts, player.contactManifold.contacts.filter((contact) => contact.type === 'wall').length);
    }
    expect(player.motion.position[2]).toBeGreaterThan(1);
    expect(narrowestRadius).toBeLessThan(player.deformable.baseRadius);
    expect(narrowestRadius).toBeGreaterThanOrEqual(player.deformable.minRadius);
    expect(maxWallContacts).toBeGreaterThanOrEqual(2);
  });

  it('does not let slime tunnel through arena walls', () => {
    const state = createGameWorld();
    const player = state.world.with('character', 'motion', 'transform', 'deformable').first!;
    player.motion.position = [12.7, 0, 0];
    player.transform.position = [12.7, 0, 0];
    for (let index = 0; index < 120; index += 1) {
      runSimulation(state, 1 / 60, { forward: 0, strafe: 1, jump: false, cameraYaw: 0 });
    }
    const eastWallInnerFace = 13.65 - 0.22;
    expect(player.motion.position[0]).toBeLessThanOrEqual(eastWallInnerFace - player.deformable.minRadius + 0.02);
  });

  it('projects visual soft-body vertices out of contact planes', () => {
    const state = createGameWorld();
    const player = state.world.with('character', 'deformable').first!;
    const projected = projectSoftBodyVertex({
      base: [1, 0, 0],
      motionSquash: 1,
      motionStretch: 1,
      movingAmount: 0,
      deformable: {
        ...player.deformable,
        wallCompression: 1,
      },
      contacts: [{
        obstacleId: 'test-wall',
        type: 'wall',
        point: [0.58, 0.41, 0],
        normal: [-1, 0, 0],
        depth: 0.22,
        compression: 1,
      }],
    });
    const signed = (projected[0] - 0.58) * -1;
    expect(signed).toBeGreaterThanOrEqual(0.01);
  });

  it('keeps visual soft-body volume close to the base volume under wall compression', () => {
    const state = createGameWorld();
    const player = state.world.with('character', 'deformable').first!;
    const volumeScale = estimateSoftBodyVolumeScale({
      ...player.deformable,
      wallCompression: 1,
      volumePreservation: 0.9,
    }, [
      {
        obstacleId: 'wall-a',
        type: 'wall',
        point: [0.58, 0.7, 0],
        normal: [-1, 0, 0],
        depth: 0.22,
        compression: 1,
      },
    ]);
    expect(volumeScale).toBeGreaterThan(0.92);
    expect(volumeScale).toBeLessThan(1.08);
  });

  it('migrates a legacy single-character snapshot to schema version 2', () => {
    applyConfiguratorSnapshot({
      projectName: 'Legacy',
      selectedClassId: 'warrior',
      motion: {
        position: [1, 0, -1],
        velocity: [0, 0, 0],
        grounded: true,
        squash: 1,
        stretch: 1,
        action: 'idle',
        actionTimer: 0,
      },
      dummy: {
        position: [0, 0, -2],
        health: 100,
        maxHealth: 260,
        hitFlash: 0,
        lastDamage: 0,
      },
      showGrid: true,
      showAxes: false,
      debugMode: false,
      showCombatDebug: true,
      log: [],
    });

    const snapshot = getConfiguratorSnapshot();
    const player = useConfiguratorStore.getState().gameWorld.world.with('character', 'identity').first!;
    const dummy = getTrainingDummy(useConfiguratorStore.getState().gameWorld)!;
    expect(snapshot.schemaVersion).toBe(2);
    expect(player.character.classId).toBe('warrior');
    expect(player.equipment!.mainHandWeaponId).toBe('sword');
    expect(dummy.health.current).toBe(100);
  });
});
