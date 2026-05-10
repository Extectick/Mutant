import type { SlimeClassDefinition, SlimeClassId } from './types';

export const slimeClasses: Record<SlimeClassId, SlimeClassDefinition> = {
  archer: {
    id: 'archer',
    name: 'Archer',
    weapon: 'bow',
    attackName: 'Arrow Shot',
    attackDescription: 'Physical ranged attack with a fast arrow projectile.',
    projectileKind: 'arrow',
    color: '#5eead4',
    accentColor: '#f7c35c',
    stats: {
      health: 85,
      speed: 8.2,
      defense: 4,
      physicalDamage: 14,
      magicDamage: 2,
      attackRange: 12,
    },
  },
  mage: {
    id: 'mage',
    name: 'Mage',
    weapon: 'staff',
    attackName: 'Magic Orb',
    attackDescription: 'High magic damage projectile that travels slower but hits harder.',
    projectileKind: 'magic_orb',
    color: '#a78bfa',
    accentColor: '#67e8f9',
    stats: {
      health: 72,
      speed: 6.4,
      defense: 3,
      physicalDamage: 4,
      magicDamage: 22,
      attackRange: 10,
    },
  },
  warrior: {
    id: 'warrior',
    name: 'Warrior',
    weapon: 'sword',
    attackName: 'Sword Arc',
    attackDescription: 'Short melee hitbox arc with high defensive frontline stats.',
    color: '#fb7185',
    accentColor: '#e2e8f0',
    stats: {
      health: 120,
      speed: 5.6,
      defense: 12,
      physicalDamage: 19,
      magicDamage: 1,
      attackRange: 2,
    },
  },
};

export const classOrder: SlimeClassId[] = ['archer', 'mage', 'warrior'];
