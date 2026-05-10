import { useEffect, useMemo, useRef } from 'react';
import type React from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, TransformControls, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { slimeClasses } from '../game/classes';
import type { MovementInput, WeaponKind, WeaponPose, WeaponTuning } from '../game/types';
import { useConfiguratorStore } from '../store/useConfiguratorStore';
import warriorSwordUrl from '../assets/weapons/warrior_sword_lowpoly.glb?url';

export function ConfiguratorScene() {
  const showGrid = useConfiguratorStore((state) => state.showGrid);
  const showAxes = useConfiguratorStore((state) => state.showAxes);

  return (
    <div className="h-full min-h-0 bg-slate-950">
      <Canvas camera={{ position: [5, 3.8, 6], fov: 45 }} dpr={[1, 2]}>
        <color attach="background" args={['#050914']} />
        <ambientLight intensity={0.72} />
        <directionalLight position={[4, 7, 5]} intensity={1.5} />
        <pointLight position={[-4, 3, -4]} intensity={0.9} color="#67e8f9" />
        {showGrid && <gridHelper args={[10, 20, '#4fc3dc', '#17283a']} position={[0, -0.02, 0]} />}
        {showAxes && <axesHelper args={[2.5]} />}
        <SimulationDriver />
        <SlimeCharacter />
        <ProjectileLayer />
        <OrbitControls makeDefault enableDamping dampingFactor={0.08} target={[0, 0.9, 0]} />
      </Canvas>
    </div>
  );
}

function SimulationDriver() {
  const updateSimulation = useConfiguratorStore((state) => state.updateSimulation);
  const inputRef = useRef<MovementInput>({ forward: 0, strafe: 0, jump: false });
  const keysRef = useRef(new Set<string>());

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      keysRef.current.add(event.code);
      if (event.code === 'Space') event.preventDefault();
    };
    const up = (event: KeyboardEvent) => {
      keysRef.current.delete(event.code);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  useFrame((_, dt) => {
    const keys = keysRef.current;
    inputRef.current = {
      forward: (keys.has('KeyW') ? 1 : 0) + (keys.has('KeyS') ? -1 : 0),
      strafe: (keys.has('KeyD') ? 1 : 0) + (keys.has('KeyA') ? -1 : 0),
      jump: keys.has('Space'),
    };
    updateSimulation(dt, inputRef.current);
  });

  return null;
}

function SlimeCharacter() {
  const selectedClassId = useConfiguratorStore((state) => state.selectedClassId);
  const motion = useConfiguratorStore((state) => state.motion);
  const meleeArcs = useConfiguratorStore((state) => state.meleeArcs);
  const warriorSwordReadyTimer = useConfiguratorStore((state) => state.warriorSwordReadyTimer);
  const weaponTuning = useConfiguratorStore((state) => state.weaponTuning);
  const weaponEditing = useConfiguratorStore((state) => state.weaponEditing);
  const setWeaponPoseTransform = useConfiguratorStore((state) => state.setWeaponPoseTransform);
  const definition = slimeClasses[selectedClassId];
  const bodyCenterY = 0.58;
  const highlight = motion.action === 'attack' ? definition.accentColor : '#102c35';
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Mesh>(null);
  const faceRef = useRef<THREE.Group>(null);
  const weaponRef = useRef<THREE.Group>(null);
  const visualScaleRef = useRef(new THREE.Vector3(1.12, 0.82, 1.12));
  const bobPhaseRef = useRef(0);

  useFrame((_, dt) => {
    const root = rootRef.current;
    const body = bodyRef.current;
    const face = faceRef.current;
    const weapon = weaponRef.current;
    if (!root || !body || !face || !weapon) return;

    const speed = Math.hypot(motion.velocity[0], motion.velocity[2]);
    const movingAmount = THREE.MathUtils.clamp(speed / Math.max(1, definition.stats.speed), 0, 1);
    bobPhaseRef.current += dt * (4.2 + movingAmount * 5.8);
    const hop = motion.grounded ? Math.abs(Math.sin(bobPhaseRef.current)) * 0.075 * movingAmount : 0;
    const landingPulse = motion.action === 'land' ? Math.sin(Math.max(0, motion.actionTimer) * 26) * 0.035 : 0;

    root.position.lerp(new THREE.Vector3(motion.position[0], motion.position[1] + hop + landingPulse, motion.position[2]), 1 - Math.exp(-14 * dt));
    root.rotation.x = damp(root.rotation.x, THREE.MathUtils.clamp(motion.velocity[2] * 0.035, -0.22, 0.22), 9, dt);
    root.rotation.z = damp(root.rotation.z, THREE.MathUtils.clamp(-motion.velocity[0] * 0.035, -0.22, 0.22), 9, dt);

    const targetSquash = motion.squash - movingAmount * 0.045 * Math.max(0, Math.sin(bobPhaseRef.current));
    const targetStretch = motion.stretch + movingAmount * 0.055 * Math.max(0, Math.sin(bobPhaseRef.current + Math.PI * 0.5));
    const targetScale = new THREE.Vector3(1.12 / targetStretch, 0.82 * targetStretch * targetSquash, 1.12 / targetStretch);
    visualScaleRef.current.lerp(targetScale, 1 - Math.exp(-16 * dt));
    body.scale.copy(visualScaleRef.current);

    const bodyScale = visualScaleRef.current;
    face.position.y = damp(face.position.y, bodyCenterY + bodyScale.y * 0.29, 18, dt);
    face.position.z = damp(face.position.z, -bodyScale.z * 0.66, 18, dt);
    const weaponPose = getWeaponPose(
      definition.weapon,
      bodyScale,
      bodyCenterY,
      motion.actionTimer,
      motion.action,
      warriorSwordReadyTimer,
      weaponTuning,
      bobPhaseRef.current,
      movingAmount,
    );
    weapon.visible = !(definition.weapon === 'sword' && motion.action === 'attack' && motion.actionTimer > 0);
    const editingThisWeapon = weaponEditing.active && weaponEditing.weaponKind === definition.weapon;
    if (editingThisWeapon) {
      weapon.position.copy(weaponPose.position);
      weapon.scale.copy(weaponPose.scale);
      weapon.rotation.set(weaponPose.rotation[0], weaponPose.rotation[1], weaponPose.rotation[2]);
    } else {
      weapon.position.lerp(weaponPose.position, 1 - Math.exp(-weaponPose.smoothing * dt));
      weapon.scale.lerp(weaponPose.scale, 1 - Math.exp(-weaponPose.smoothing * dt));
      weapon.rotation.x = damp(weapon.rotation.x, weaponPose.rotation[0], weaponPose.smoothing, dt);
      weapon.rotation.y = damp(weapon.rotation.y, weaponPose.rotation[1], weaponPose.smoothing, dt);
      weapon.rotation.z = damp(weapon.rotation.z, weaponPose.rotation[2], weaponPose.smoothing, dt);
    }
  });

  const syncEditedWeaponPose = () => {
    const weapon = weaponRef.current;
    if (!weapon || !weaponEditing.active || weaponEditing.weaponKind !== definition.weapon) return;
    const bodyScale = visualScaleRef.current;
    setWeaponPoseTransform(
      weaponEditing.weaponKind,
      weaponEditing.poseKey,
      [
        roundPoseValue(weapon.position.x / bodyScale.x),
        roundPoseValue((weapon.position.y - bodyCenterY) / bodyScale.y),
        roundPoseValue(weapon.position.z / bodyScale.z),
      ],
      [
        roundPoseValue(weapon.rotation.x),
        roundPoseValue(weapon.rotation.y),
        roundPoseValue(weapon.rotation.z),
      ],
    );
  };

  return (
    <group ref={rootRef}>
      <mesh ref={bodyRef} position={[0, bodyCenterY, 0]} scale={[1.12, 0.82, 1.12]}>
        <sphereGeometry args={[1, 48, 26]} />
        <meshStandardMaterial color={definition.color} roughness={0.28} metalness={0.02} transparent opacity={0.82} emissive={highlight} emissiveIntensity={0.18} />
      </mesh>
      <group ref={faceRef} position={[0, 0.82, -0.72]}>
        <mesh position={[-0.32, 0, 0]} scale={[0.11, 0.16, 0.05]}>
          <sphereGeometry args={[1, 18, 10]} />
          <meshStandardMaterial color="#e6fbff" emissive="#67e8f9" emissiveIntensity={0.35} />
        </mesh>
        <mesh position={[0.32, 0, 0]} scale={[0.11, 0.16, 0.05]}>
          <sphereGeometry args={[1, 18, 10]} />
          <meshStandardMaterial color="#e6fbff" emissive="#67e8f9" emissiveIntensity={0.35} />
        </mesh>
      </group>
      <Weapon refObject={weaponRef} kind={definition.weapon} accent={definition.accentColor} />
      {weaponEditing.active && weaponEditing.weaponKind === definition.weapon && (
        <TransformControls object={weaponRef as unknown as React.RefObject<THREE.Object3D>} mode={weaponEditing.mode} space="local" size={0.82} onObjectChange={syncEditedWeaponPose} />
      )}
      {definition.weapon === 'sword' && motion.action === 'attack' && motion.actionTimer > 0 && (
        <SwordStarSlash arc={{ id: 'sword-action', life: motion.actionTimer, duration: 0.8 }} color={definition.accentColor} />
      )}
      {definition.weapon !== 'sword' && meleeArcs.map((arc) => (
        <SwordStarSlash key={arc.id} arc={arc} color={definition.accentColor} />
      ))}
    </group>
  );
}

function getWeaponPose(
  kind: WeaponKind,
  bodyScale: THREE.Vector3,
  bodyCenterY: number,
  actionTimer: number,
  action: string,
  warriorSwordReadyTimer: number,
  tuning: WeaponTuning,
  bobPhase: number,
  movingAmount: number,
) {
  const poseSet = tuning.weapons[kind];
  const isAttacking = kind === 'sword' && action === 'attack' && actionTimer > 0;
  if (!isAttacking && tuning.previewMode === 'default') return poseToRuntime(poseSet.defaultPose, bodyScale, bodyCenterY, 0, 10);
  if (!isAttacking && tuning.previewMode === 'attack') return poseToRuntime(poseSet.attackPose, bodyScale, bodyCenterY, 0, 14);

  if (kind !== 'sword') {
    return poseToRuntime(poseSet.defaultPose, bodyScale, bodyCenterY, -movingAmount * 0.08 * Math.sin(bobPhase), 12);
  }

  const ready = isAttacking || warriorSwordReadyTimer > 0;

  if (!ready) {
    return poseToRuntime(poseSet.defaultPose, bodyScale, bodyCenterY, movingAmount * 0.04 * Math.sin(bobPhase), 10);
  }

  return poseToRuntime(poseSet.defaultPose, bodyScale, bodyCenterY, movingAmount * 0.04 * Math.sin(bobPhase), isAttacking ? 18 : 12);
}

function poseToRuntime(pose: WeaponPose, bodyScale: THREE.Vector3, bodyCenterY: number, zRotationOffset: number, smoothing: number) {
  return {
    position: new THREE.Vector3(pose.position[0] * bodyScale.x, bodyCenterY + pose.position[1] * bodyScale.y, pose.position[2] * bodyScale.z),
    rotation: [pose.rotation[0], pose.rotation[1], pose.rotation[2] + zRotationOffset] as [number, number, number],
    scale: new THREE.Vector3(...pose.scale),
    smoothing,
  };
}

function SwordStarSlash({ arc, color }: { arc: { id: string; life: number; duration: number }; color: string }) {
  const progress = 1 - THREE.MathUtils.clamp(arc.life / arc.duration, 0, 1);
  const eased = easeOutCubic(progress);
  const opacity = Math.sin(progress * Math.PI);
  const head = getSlashPoint(eased);
  const tangent = getSlashTangent(eased);
  const headAngle = Math.atan2(tangent.y, tangent.x);
  const seed = hashString(arc.id);
  const trailSamples = Array.from({ length: 9 }, (_, index) => {
    const age = index / 8;
    const sampleProgress = THREE.MathUtils.clamp(eased - age * 0.24, 0, 1);
    return {
      age,
      point: getSlashPoint(sampleProgress),
      width: 1 - age,
    };
  });
  const sparkles = Array.from({ length: 14 }, (_, index) => {
    const randomA = seededNoise(seed + index * 17);
    const randomB = seededNoise(seed + index * 29);
    const randomC = seededNoise(seed + index * 43);
    const sampleProgress = THREE.MathUtils.clamp(eased - randomA * 0.36, 0, 1);
    const point = getSlashPoint(sampleProgress);
    return {
      id: index,
      point: [
        point[0] + (randomB - 0.5) * 0.18,
        point[1] + (randomC - 0.5) * 0.18,
        point[2] + (randomA - 0.5) * 0.08,
      ] as [number, number, number],
      scale: 0.025 + randomC * 0.045,
      opacity: opacity * (0.25 + randomB * 0.65),
    };
  });

  return (
    <group renderOrder={20}>
      {trailSamples.map((sample, index) => (
        <group key={`trail-${index}`} position={sample.point} rotation={[0, 0, THREE.MathUtils.degToRad(18 - sample.age * 34)]}>
          <mesh scale={[0.46 * sample.width, 0.055 * sample.width, 1]}>
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial color={color} transparent opacity={opacity * sample.width * 0.42} side={THREE.DoubleSide} depthWrite={false} depthTest={false} blending={THREE.AdditiveBlending} />
          </mesh>
          <mesh scale={[0.28 * sample.width, 0.025 * sample.width, 1]} position={[0, 0, 0.006]}>
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial color="#f8fbff" transparent opacity={opacity * sample.width * 0.5} side={THREE.DoubleSide} depthWrite={false} depthTest={false} blending={THREE.AdditiveBlending} />
          </mesh>
        </group>
      ))}
      {sparkles.map((sparkle) => (
        <mesh key={`spark-${sparkle.id}`} position={sparkle.point} scale={[sparkle.scale, sparkle.scale, sparkle.scale]}>
          <sphereGeometry args={[1, 8, 6]} />
          <meshBasicMaterial color={sparkle.id % 3 === 0 ? '#ffffff' : color} transparent opacity={sparkle.opacity} depthWrite={false} depthTest={false} blending={THREE.AdditiveBlending} />
        </mesh>
      ))}
      <group position={head} rotation={[0, 0, headAngle]}>
        <mesh scale={[0.22 + opacity * 0.06, 0.22 + opacity * 0.06, 1]}>
          <shapeGeometry args={[starShape]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={opacity} side={THREE.DoubleSide} depthWrite={false} depthTest={false} blending={THREE.AdditiveBlending} />
        </mesh>
        <mesh scale={[0.34 + opacity * 0.12, 0.34 + opacity * 0.12, 1]} position={[0, 0, -0.004]}>
          <shapeGeometry args={[starShape]} />
          <meshBasicMaterial color={color} transparent opacity={opacity * 0.42} side={THREE.DoubleSide} depthWrite={false} depthTest={false} blending={THREE.AdditiveBlending} />
        </mesh>
        <mesh scale={[0.46 + opacity * 0.16, 0.04, 1]} position={[-0.08, 0, -0.006]}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={opacity * 0.55} side={THREE.DoubleSide} depthWrite={false} depthTest={false} blending={THREE.AdditiveBlending} />
        </mesh>
      </group>
    </group>
  );
}

const starShape = createStarShape();

function createStarShape() {
  const shape = new THREE.Shape();
  const points = 10;
  for (let index = 0; index <= points; index += 1) {
    const angle = (index / points) * Math.PI * 2 - Math.PI / 2;
    const radius = index % 2 === 0 ? 1 : 0.42;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  return shape;
}

function getSlashPoint(progress: number): [number, number, number] {
  const angle = THREE.MathUtils.degToRad(-60 + progress * 120);
  const lift = Math.sin(progress * Math.PI);
  return [
    Math.sin(angle) * 0.86,
    0.78 + lift * 0.12,
    0.92 + Math.cos(angle) * 0.12,
  ];
}

function getSlashTangent(progress: number) {
  const before = getSlashPoint(THREE.MathUtils.clamp(progress - 0.01, 0, 1));
  const after = getSlashPoint(THREE.MathUtils.clamp(progress + 0.01, 0, 1));
  return { x: after[0] - before[0], y: after[1] - before[1] };
}

function hashString(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededNoise(seed: number) {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

function Weapon({ kind, accent, refObject }: { kind: WeaponKind; accent: string; refObject: React.RefObject<THREE.Group | null> }) {
  if (kind === 'bow') {
    return (
      <group ref={refObject}>
        <mesh position={[0.18, 0.05, 0]} rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[0.48, 0.025, 10, 40, Math.PI * 1.3]} />
          <meshStandardMaterial color={accent} roughness={0.32} />
        </mesh>
        <mesh position={[0.18, 0.05, -0.01]} scale={[0.018, 0.62, 0.018]}>
          <cylinderGeometry args={[1, 1, 1, 8]} />
          <meshStandardMaterial color="#e2e8f0" />
        </mesh>
        <mesh position={[-0.08, -0.06, 0]} rotation={[0.1, 0, -0.55]} scale={[0.09, 0.42, 0.09]}>
          <cylinderGeometry args={[1, 1, 1, 12]} />
          <meshStandardMaterial color="#6ee7d8" transparent opacity={0.72} />
        </mesh>
      </group>
    );
  }

  if (kind === 'staff') {
    return (
      <group ref={refObject}>
        <mesh position={[0.08, 0.36, 0]} scale={[0.04, 0.92, 0.04]}>
          <cylinderGeometry args={[1, 1, 1, 12]} />
          <meshStandardMaterial color="#cbd5e1" />
        </mesh>
        <mesh position={[0.08, 0.9, 0]} scale={[0.18, 0.18, 0.18]}>
          <sphereGeometry args={[1, 24, 16]} />
          <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.55} />
        </mesh>
        <mesh position={[-0.12, -0.04, 0]} rotation={[0.1, 0, -0.55]} scale={[0.08, 0.36, 0.08]}>
          <cylinderGeometry args={[1, 1, 1, 12]} />
          <meshStandardMaterial color="#c4b5fd" transparent opacity={0.7} />
        </mesh>
      </group>
    );
  }

  return (
    <group ref={refObject}>
      <WarriorSwordModel accent={accent} />
    </group>
  );
}

function WarriorSwordModel({ accent }: { accent: string }) {
  return <LoadedWarriorSword fallbackAccent={accent} />;
}

function LoadedWarriorSword({ fallbackAccent }: { fallbackAccent: string }) {
  const gltf = useGLTF(warriorSwordUrl);
  const scene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  if (!scene) return <FallbackSword accent={fallbackAccent} />;
  return (
    <primitive
      object={scene}
      position={[0, 0, 0]}
      rotation={[0, Math.PI * 0.5, -Math.PI * 0.5]}
      scale={[1.85, 1.85, 1.85]}
    />
  );
}

function FallbackSword({ accent }: { accent: string }) {
  return (
    <>
      <mesh position={[0.1, 0.34, 0]} scale={[0.055, 0.72, 0.025]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.45} roughness={0.22} />
      </mesh>
      <mesh position={[0.1, -0.08, 0]} scale={[0.18, 0.05, 0.05]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={accent} />
      </mesh>
    </>
  );
}

useGLTF.preload(warriorSwordUrl);

function damp(current: number, target: number, smoothing: number, dt: number) {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-smoothing * dt));
}

function roundPoseValue(value: number) {
  return Number(value.toFixed(4));
}

function easeOutCubic(value: number) {
  return 1 - Math.pow(1 - value, 3);
}

function ProjectileLayer() {
  const projectiles = useConfiguratorStore((state) => state.projectiles);
  return (
    <>
      {projectiles.map((projectile) => (
        <mesh key={projectile.id} position={projectile.position} rotation={[Math.PI / 2, 0, 0]}>
          {projectile.kind === 'arrow' ? <coneGeometry args={[0.08, 0.6, 12]} /> : <sphereGeometry args={[0.18, 24, 16]} />}
          <meshStandardMaterial
            color={projectile.kind === 'arrow' ? '#f7c35c' : '#67e8f9'}
            emissive={projectile.kind === 'arrow' ? '#5a3710' : '#155e75'}
            emissiveIntensity={0.35}
          />
        </mesh>
      ))}
    </>
  );
}
