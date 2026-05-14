import type { CharacterModelDefinition, CharacterModelId } from './types';

export const characterModelDefinitions: Record<CharacterModelId, CharacterModelDefinition> = {
  slime: {
    id: 'slime',
    name: 'Slime',
    renderer: 'slime',
    tags: ['procedural', 'phase1'],
  },
};

export const characterModelOrder: CharacterModelId[] = ['slime'];
