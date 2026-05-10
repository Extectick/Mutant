import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [react(), weaponTuningWriter()],
});

type Vector3 = [number, number, number];

type DevWeaponPose = {
  position: Vector3;
  rotation: Vector3;
  scale: Vector3;
};

type DevWeaponPoseSet = {
  defaultPose: DevWeaponPose;
  attackPose: DevWeaponPose;
};

type DevWeaponTuning = {
  weapons: Record<'bow' | 'staff' | 'sword', DevWeaponPoseSet>;
  previewMode: 'auto' | 'default' | 'attack';
};

function weaponTuningWriter() {
  return {
    name: 'weapon-tuning-writer',
    configureServer(server: import('vite').ViteDevServer) {
      server.middlewares.use('/__dev/weapon-tuning', async (request, response) => {
        if (request.method !== 'POST') {
          response.statusCode = 405;
          response.end('Method not allowed');
          return;
        }

        try {
          const tuning = validateWeaponTuning(JSON.parse(await readRequestBody(request)));
          const filePath = resolve(process.cwd(), 'src/game/weaponTuning.ts');
          const source = await readFile(filePath, 'utf8');
          const nextSource = replaceDefaultWeaponTuning(source, tuning);
          await writeFile(filePath, nextSource, 'utf8');
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ ok: true }));
        } catch (error) {
          response.statusCode = 400;
          response.end(error instanceof Error ? error.message : 'Invalid weapon tuning');
        }
      });
    },
  } satisfies import('vite').Plugin;
}

function readRequestBody(request: import('node:http').IncomingMessage) {
  return new Promise<string>((resolveBody, reject) => {
    let body = '';
    request.setEncoding('utf8');
    request.on('data', (chunk: string) => {
      body += chunk;
      if (body.length > 100_000) {
        reject(new Error('Payload too large'));
        request.destroy();
      }
    });
    request.on('end', () => resolveBody(body));
    request.on('error', reject);
  });
}

function validateWeaponTuning(value: unknown): DevWeaponTuning {
  if (!value || typeof value !== 'object') throw new Error('Expected tuning object');
  const record = value as Partial<DevWeaponTuning>;
  if (record.previewMode !== 'auto' && record.previewMode !== 'default' && record.previewMode !== 'attack') {
    throw new Error('Invalid previewMode');
  }
  if (!record.weapons || typeof record.weapons !== 'object') throw new Error('Invalid weapons object');
  return {
    weapons: {
      bow: validatePoseSet(record.weapons.bow, 'bow'),
      staff: validatePoseSet(record.weapons.staff, 'staff'),
      sword: validatePoseSet(record.weapons.sword, 'sword'),
    },
    previewMode: record.previewMode,
  };
}

function validatePoseSet(value: unknown, weapon: string): DevWeaponPoseSet {
  if (!value || typeof value !== 'object') throw new Error(`Invalid ${weapon} pose set`);
  const record = value as Partial<DevWeaponPoseSet>;
  return {
    defaultPose: validatePose(record.defaultPose, `${weapon}.defaultPose`),
    attackPose: validatePose(record.attackPose, `${weapon}.attackPose`),
  };
}

function validatePose(value: unknown, path: string): DevWeaponPose {
  if (!value || typeof value !== 'object') throw new Error(`Invalid ${path}`);
  const record = value as Partial<DevWeaponPose>;
  return {
    position: validateVector(record.position, `${path}.position`),
    rotation: validateVector(record.rotation, `${path}.rotation`),
    scale: validateVector(record.scale, `${path}.scale`),
  };
}

function validateVector(value: unknown, path: string): Vector3 {
  if (!Array.isArray(value) || value.length !== 3) throw new Error(`Invalid ${path}`);
  return value.map((item) => {
    if (typeof item !== 'number' || !Number.isFinite(item)) throw new Error(`Invalid ${path}`);
    return Number(item.toFixed(4));
  }) as Vector3;
}

function replaceDefaultWeaponTuning(source: string, tuning: DevWeaponTuning) {
  const exportStart = source.indexOf('export const defaultWeaponTuning: WeaponTuning = ');
  if (exportStart < 0) throw new Error('defaultWeaponTuning export not found');
  const objectStart = source.indexOf('{', exportStart);
  if (objectStart < 0) throw new Error('defaultWeaponTuning object not found');
  const objectEnd = findMatchingBrace(source, objectStart);
  const semicolonEnd = source.indexOf(';', objectEnd);
  if (semicolonEnd < 0) throw new Error('defaultWeaponTuning semicolon not found');

  const replacement = `export const defaultWeaponTuning: WeaponTuning = ${formatWeaponTuning(tuning)};`;
  return `${source.slice(0, exportStart)}${replacement}${source.slice(semicolonEnd + 1)}`;
}

function findMatchingBrace(source: string, start: number) {
  let depth = 0;
  for (let index = start; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1;
    if (source[index] === '}') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  throw new Error('defaultWeaponTuning object is not closed');
}

function formatWeaponTuning(tuning: DevWeaponTuning) {
  const weapons = (['bow', 'staff', 'sword'] as const).map((weapon) => `    ${weapon}: ${formatPoseSet(tuning.weapons[weapon])},`).join('\n');
  return `{
  weapons: {
${weapons}
  },
  previewMode: '${tuning.previewMode}',
}`;
}

function formatPoseSet(poseSet: DevWeaponPoseSet) {
  return `{
      defaultPose: ${formatPose(poseSet.defaultPose)},
      attackPose: ${formatPose(poseSet.attackPose)},
    }`;
}

function formatPose(pose: DevWeaponPose) {
  return `{
        position: ${formatVector(pose.position)},
        rotation: ${formatVector(pose.rotation)},
        scale: ${formatVector(pose.scale)},
      }`;
}

function formatVector(vector: Vector3) {
  return `[${vector.map((value) => Number(value.toFixed(4))).join(', ')}]`;
}
