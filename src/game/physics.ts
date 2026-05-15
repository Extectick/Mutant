import RAPIER, { init as initRapier } from '@dimforge/rapier3d-compat';
import type { ColliderComponent, DeformableComponent, GameEntity } from './types';

export type PhysicsObstacle = GameEntity & {
  collider: ColliderComponent;
  transform: NonNullable<GameEntity['transform']>;
};

export type CharacterMoveResult = {
  position: [number, number, number];
  velocity: [number, number, number];
  effectiveRadius: number;
  wallCompression: number;
  lateralCompression: [number, number];
  contactNormal: [number, number, number];
  grounded: boolean;
};

let rapierReady = false;
const initializeRapier = initRapier as (module?: unknown) => Promise<void>;
void initializeRapier({}).then(() => {
  rapierReady = true;
});

export function isRapierPhysicsReady() {
  return rapierReady;
}

export class GamePhysicsWorld {
  private world: RAPIER.World | null = null;
  private controller: RAPIER.KinematicCharacterController | null = null;
  private characterBody: RAPIER.RigidBody | null = null;
  private characterCollider: RAPIER.Collider | null = null;
  private obstacleColliders: RAPIER.Collider[] = [];
  private obstacleSignature = '';

  moveCharacter(
    position: [number, number, number],
    velocity: [number, number, number],
    deformable: DeformableComponent,
    obstacles: PhysicsObstacle[],
    dt: number,
  ): CharacterMoveResult | null {
    if (!rapierReady) return null;
    this.ensureWorld(deformable);
    if (!this.world || !this.controller || !this.characterBody || !this.characterCollider) return null;

    this.syncObstacles(obstacles);
    this.characterBody.setTranslation({ x: position[0], y: Math.max(deformable.minRadius, position[1] + deformable.minRadius), z: position[2] }, true);
    const desired = { x: velocity[0] * dt, y: velocity[1] * dt, z: velocity[2] * dt };
    this.controller.computeColliderMovement(this.characterCollider, desired);
    const movement = this.controller.computedMovement();
    const nextPosition: [number, number, number] = [
      position[0] + movement.x,
      Math.max(0, position[1] + movement.y),
      position[2] + movement.z,
    ];
    const nextVelocity: [number, number, number] = [
      dt > 0 ? movement.x / dt : 0,
      dt > 0 ? movement.y / dt : 0,
      dt > 0 ? movement.z / dt : 0,
    ];

    const collisionInfo = this.getCollisionInfo(deformable);
    return {
      position: nextPosition,
      velocity: nextVelocity,
      effectiveRadius: collisionInfo.effectiveRadius,
      wallCompression: collisionInfo.wallCompression,
      lateralCompression: collisionInfo.lateralCompression,
      contactNormal: collisionInfo.contactNormal,
      grounded: this.controller.computedGrounded(),
    };
  }

  private ensureWorld(deformable: DeformableComponent) {
    if (this.world) return;
    this.world = new RAPIER.World({ x: 0, y: -21, z: 0 });
    this.controller = this.world.createCharacterController(0.015);
    this.controller.setSlideEnabled(true);
    this.controller.enableSnapToGround(0.18);
    this.controller.enableAutostep(0.28, deformable.minRadius * 1.4, false);
    this.controller.setMaxSlopeClimbAngle(Math.PI * 0.28);
    this.controller.setMinSlopeSlideAngle(Math.PI * 0.38);
    this.characterBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    this.characterCollider = this.world.createCollider(RAPIER.ColliderDesc.ball(deformable.minRadius).setFriction(0), this.characterBody);
  }

  private syncObstacles(obstacles: PhysicsObstacle[]) {
    if (!this.world) return;
    const signature = obstacles
      .map((obstacle) => `${obstacle.identity?.id ?? 'obstacle'}:${obstacle.transform.position.join(',')}:${obstacle.collider.halfExtents?.join(',') ?? ''}`)
      .join('|');
    if (signature === this.obstacleSignature) return;
    this.obstacleSignature = signature;
    for (const collider of this.obstacleColliders) {
      this.world.removeCollider(collider, false);
    }
    this.obstacleColliders = [];
    for (const obstacle of obstacles) {
      const halfExtents = obstacle.collider.halfExtents;
      if (!halfExtents) continue;
      const desc = RAPIER.ColliderDesc.cuboid(halfExtents[0], halfExtents[1], halfExtents[2])
        .setTranslation(obstacle.transform.position[0], obstacle.transform.position[1], obstacle.transform.position[2])
        .setFriction(0.2);
      this.obstacleColliders.push(this.world.createCollider(desc));
    }
  }

  private getCollisionInfo(deformable: DeformableComponent) {
    if (!this.controller) {
      return {
        effectiveRadius: deformable.baseRadius,
        wallCompression: 0,
        lateralCompression: [0, 0] as [number, number],
        contactNormal: [0, 0, 0] as [number, number, number],
      };
    }

    let wallCompression = 0;
    let contactNormal: [number, number, number] = [0, 0, 0];
    const lateralCompression: [number, number] = [0, 0];
    for (let index = 0; index < this.controller.numComputedCollisions(); index += 1) {
      const collision = this.controller.computedCollision(index);
      if (!collision) continue;
      const normal: [number, number, number] = [collision.normal1.x, collision.normal1.y, collision.normal1.z];
      const horizontal = Math.hypot(normal[0], normal[2]);
      if (horizontal <= 0.1) continue;
      const compression = Math.min(1, 0.45 + (1 - collision.toi) * 0.55);
      wallCompression = Math.max(wallCompression, compression);
      contactNormal = [contactNormal[0] + normal[0] * compression, contactNormal[1], contactNormal[2] + normal[2] * compression];
      lateralCompression[0] = Math.max(lateralCompression[0], Math.abs(normal[0]) * compression);
      lateralCompression[1] = Math.max(lateralCompression[1], Math.abs(normal[2]) * compression);
    }
    const effectiveRadius = deformable.baseRadius - (deformable.baseRadius - deformable.minRadius) * wallCompression;
    return {
      effectiveRadius,
      wallCompression,
      lateralCompression,
      contactNormal: normalizeVec3(contactNormal),
    };
  }
}

function normalizeVec3(vector: [number, number, number]): [number, number, number] {
  const length = Math.hypot(vector[0], vector[1], vector[2]);
  if (length <= 0.0001) return [0, 0, 0];
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}
