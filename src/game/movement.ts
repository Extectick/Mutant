import type { MovementInput, SlimeMotionState, SlimeStats } from './types';

export const initialMotion: SlimeMotionState = {
  position: [0, 0, 0],
  velocity: [0, 0, 0],
  grounded: true,
  squash: 1,
  stretch: 1,
  action: 'idle',
  actionTimer: 0,
};

export function simulateSlimeMotion(motion: SlimeMotionState, input: MovementInput, stats: SlimeStats, dt: number): SlimeMotionState {
  const forward = clampInput(input.forward);
  const strafe = clampInput(input.strafe);
  const moving = Math.abs(forward) + Math.abs(strafe) > 0.05;
  const speed = stats.speed;
  const attackLocked = motion.action === 'attack' && motion.actionTimer > 0;
  const hurtLocked = motion.action === 'hurt' && motion.actionTimer > 0;
  const movementLocked = hurtLocked;

  const moveVector = getCameraRelativeMoveVector(input);
  const desiredX = moveVector[0] * speed;
  const desiredZ = moveVector[1] * speed;
  const control = motion.grounded ? 12 : 4.5;
  const attackMoveMultiplier = hurtLocked ? 0.25 : attackLocked ? 0.78 : 1;
  let velocity: [number, number, number] = [
    approach(motion.velocity[0], movementLocked ? 0 : desiredX * attackMoveMultiplier, control, dt),
    motion.velocity[1],
    approach(motion.velocity[2], movementLocked ? motion.velocity[2] : desiredZ * attackMoveMultiplier, control, dt),
  ];
  let grounded = motion.grounded;
  let action = motion.action;
  let actionTimer = Math.max(0, motion.actionTimer - dt);

  if (!attackLocked && !hurtLocked && grounded && moving) {
    const horizontalSpeed = Math.hypot(velocity[0], velocity[2]);
    action = horizontalSpeed > speed * 0.18 ? 'move' : 'crouch';
    actionTimer = Math.max(actionTimer, 0.1);
  }

  if (!hurtLocked && grounded && input.jump) {
    velocity = [velocity[0], 8.5, velocity[2]];
    grounded = false;
    action = 'jump';
    actionTimer = 0.28;
  }

  if (!grounded) {
    velocity = [velocity[0] * 0.995, velocity[1] - 21 * dt, velocity[2] * 0.995];
  }

  let position: [number, number, number] = [
    motion.position[0] + velocity[0] * dt,
    motion.position[1] + velocity[1] * dt,
    motion.position[2] + velocity[2] * dt,
  ];

  position = [clamp(position[0], -13.2, 13.2), position[1], clamp(position[2], -13.2, 13.2)];

  if (position[1] <= 0) {
    if (!grounded && velocity[1] < -1) {
      action = 'land';
      actionTimer = 0.18;
    } else if (!moving && actionTimer <= 0 && !attackLocked && !hurtLocked) {
      action = 'idle';
    }
    position = [position[0], 0, position[2]];
    velocity = [velocity[0], 0, velocity[2]];
    grounded = true;
  }

  if (!moving && grounded && actionTimer <= 0 && !attackLocked && !hurtLocked) {
    action = 'idle';
  }

  const verticalEnergy = clamp(Math.abs(velocity[1]) / 8.5, 0, 1);
  const squash = action === 'crouch' ? 0.84 : action === 'land' ? 0.66 : action === 'attack' ? 0.9 : action === 'hurt' ? 0.8 : action === 'move' ? 0.95 : 1;
  const stretch = !grounded ? 1.08 + verticalEnergy * 0.22 : action === 'jump' ? 1.08 : action === 'land' ? 0.84 : action === 'attack' ? 1.06 : action === 'hurt' ? 1.14 : action === 'move' ? 1.03 : 1;

  return {
    position,
    velocity,
    grounded,
    squash,
    stretch,
    action,
    actionTimer,
  };
}

export function getCameraRelativeMoveVector(input: MovementInput): [number, number] {
  const forward = clampInput(input.forward);
  const strafe = clampInput(input.strafe);
  const length = Math.hypot(forward, strafe);
  if (length <= 0.0001) return [0, 0];

  const yaw = input.cameraYaw ?? 0;
  const normalizedForward = forward / Math.max(1, length);
  const normalizedStrafe = strafe / Math.max(1, length);
  const sinYaw = Math.sin(yaw);
  const cosYaw = Math.cos(yaw);

  return [
    -sinYaw * normalizedForward + cosYaw * normalizedStrafe,
    -cosYaw * normalizedForward - sinYaw * normalizedStrafe,
  ];
}

export function getMoveFacingYaw(input: MovementInput) {
  const [x, z] = getCameraRelativeMoveVector(input);
  if (Math.hypot(x, z) <= 0.05) return undefined;
  return Math.atan2(-x, -z);
}

function approach(current: number, target: number, responsiveness: number, dt: number) {
  const t = 1 - Math.exp(-responsiveness * dt);
  return current + (target - current) * t;
}

function clampInput(value: number) {
  return clamp(value, -1, 1);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
