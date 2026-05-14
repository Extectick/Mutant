import createReactAPI from 'miniplex-react';
import { gameWorld } from './world';

export const ECS = createReactAPI(gameWorld.world);
