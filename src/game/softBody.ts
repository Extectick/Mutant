import type { ContactManifoldComponent, DeformableComponent, SoftBodyContact } from './types';

export type SoftBodyVertexInput = {
  base: [number, number, number];
  motionSquash: number;
  motionStretch: number;
  movingAmount: number;
  contacts: SoftBodyContact[];
  deformable: DeformableComponent;
};

export function projectSoftBodyVertex({
  base,
  motionSquash,
  motionStretch,
  movingAmount,
  contacts,
  deformable,
}: SoftBodyVertexInput): [number, number, number] {
  const wallCompression = deformable.wallCompression;
  const groundSquash = deformable.groundSquash;
  const axis = getAxisCompression(contacts);
  const squeezeX = clamp(axis.x * 0.42, 0, deformable.maxCompression);
  const squeezeZ = clamp(axis.z * 0.42, 0, deformable.maxCompression);
  const groundSpread = 1 + groundSquash * 0.22;
  const xScale = deformable.baseRadius * (1 - squeezeX) * groundSpread;
  const zScale = deformable.baseRadius * (1 - squeezeZ) * groundSpread;
  const horizontalArea = Math.max(0.25, (xScale * zScale) / (deformable.baseRadius * deformable.baseRadius));
  const volumeCompensation = clamp(1 / horizontalArea, 1, 1.95);
  const yScale = deformable.baseHeight * 0.5
    * (1 - groundSquash * 0.14)
    * (1 + (volumeCompensation - 1) * deformable.volumePreservation)
    * (1 + wallCompression * 0.22 * deformable.volumePreservation)
    * motionStretch
    * motionSquash;
  let vertex: [number, number, number] = [
    base[0] * xScale,
    deformable.baseHeight * 0.5 + base[1] * yScale,
    base[2] * zScale,
  ];

  const baseLength = Math.max(0.0001, Math.hypot(base[0], base[1], base[2]));
  const baseNormal: [number, number, number] = [base[0] / baseLength, base[1] / baseLength, base[2] / baseLength];

  for (const contact of contacts) {
    const normal = normalize(contact.normal);
    const side = clamp(-(baseNormal[0] * normal[0] + baseNormal[1] * normal[1] + baseNormal[2] * normal[2]), 0, 1);
    const freeSide = clamp(baseNormal[0] * normal[0] + baseNormal[1] * normal[1] + baseNormal[2] * normal[2], 0, 1);
    const localReach = contact.type === 'ground' ? 0.96 : 0.82;
    const falloff = smoothstep(0, localReach, side) * contact.compression;
    const signed = dot(sub(vertex, contact.point), normal);
    const skin = contact.type === 'ground' ? 0.01 : 0.014;
    if (signed < skin && falloff > 0.001) {
      const push = (skin - signed) * Math.max(0.25, falloff) * deformable.stiffness;
      vertex = add(vertex, scale(normal, push));
    }

    if (falloff > 0.001) {
      const dent = Math.min(deformable.maxCompression, contact.depth) * falloff * 0.18;
      vertex = add(vertex, scale(normal, dent));
    }
    if (freeSide > 0.001 && contact.type !== 'ground') {
      const bulge = contact.compression * smoothstep(0, 0.88, freeSide) * deformable.volumePreservation * 0.16;
      vertex = add(vertex, scale(normal, bulge));
      vertex[1] += bulge * 0.55 * (0.35 + Math.max(0, baseNormal[1]));
    }
  }

  const shellLength = Math.max(0.0001, Math.hypot(vertex[0], vertex[1] - deformable.baseHeight * 0.5, vertex[2]));
  const recover = deformable.pressure * (1 - Math.min(1, contacts.length * 0.16)) * 0.018;
  vertex = [
    vertex[0] + (vertex[0] / shellLength) * recover * movingAmount,
    vertex[1] + ((vertex[1] - deformable.baseHeight * 0.5) / shellLength) * recover * movingAmount,
    vertex[2] + (vertex[2] / shellLength) * recover * movingAmount,
  ];

  return vertex;
}

export function estimateSoftBodyVolumeScale(deformable: DeformableComponent, contacts: SoftBodyContact[]) {
  const axis = getAxisCompression(contacts);
  const squeezeX = clamp(axis.x * 0.42, 0, deformable.maxCompression);
  const squeezeZ = clamp(axis.z * 0.42, 0, deformable.maxCompression);
  const x = 1 - squeezeX;
  const z = 1 - squeezeZ;
  const y = 1 + (1 / Math.max(0.25, x * z) - 1) * deformable.volumePreservation;
  return x * y * z;
}

export function createEmptyContactManifold(deformable: DeformableComponent): ContactManifoldComponent {
  return {
    contacts: [],
    groundCompression: 0,
    wallCompression: 0,
    squeezeAxis: [0, 0, 0],
    effectiveRadius: deformable.baseRadius,
    visualBounds: {
      min: [-deformable.baseRadius, 0, -deformable.baseRadius],
      max: [deformable.baseRadius, deformable.baseHeight, deformable.baseRadius],
    },
  };
}

function dot(a: [number, number, number], b: [number, number, number]) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function sub(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function add(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scale(vector: [number, number, number], scalar: number): [number, number, number] {
  return [vector[0] * scalar, vector[1] * scalar, vector[2] * scalar];
}

function getAxisCompression(contacts: SoftBodyContact[]) {
  let x = 0;
  let z = 0;
  for (const contact of contacts) {
    if (contact.type === 'ground') continue;
    const normal = normalize(contact.normal);
    x = Math.max(x, Math.abs(normal[0]) * contact.compression);
    z = Math.max(z, Math.abs(normal[2]) * contact.compression);
  }
  return { x, z };
}

function normalize(vector: [number, number, number]): [number, number, number] {
  const length = Math.hypot(vector[0], vector[1], vector[2]);
  if (length <= 0.0001) return [0, 1, 0];
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function smoothstep(edge0: number, edge1: number, value: number) {
  const t = clamp((value - edge0) / Math.max(0.0001, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
