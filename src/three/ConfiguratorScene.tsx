import { useEffect, useMemo, useRef } from 'react';
import type React from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, TransformControls } from '@react-three/drei';
import { BallCollider, CuboidCollider, Physics, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { getWeaponComboField } from '../game/combat';
import { slimeClasses } from '../game/classes';
import { ECS } from '../game/ecsReact';
import { projectSoftBodyVertex } from '../game/softBody';
import type { ActiveMeleeAttackState, GameEntity, MeleeArcState, MovementInput, SlimeMotionState, SoftBodyContact, WeaponKind, WeaponPose, WeaponTuning } from '../game/types';
import { selectMeleeArcs, selectProjectiles, selectRenderableCharacters, selectSelectedCharacter, selectTrainingDummy, useConfiguratorStore } from '../store/useConfiguratorStore';

export function ConfiguratorScene() {
  const debugMode = useConfiguratorStore((state) => state.debugMode);
  const workspacePreset = useConfiguratorStore((state) => state.workspacePreset);
  const aiScreenshotMode = workspacePreset === 'ai_screenshot';
  const gameCameraMode = workspacePreset !== 'ai_screenshot';
  const showDebug = debugMode || aiScreenshotMode;

  return (
    <div className="relative h-full min-h-0 overflow-hidden bg-slate-950">
      <Canvas camera={{ position: [4.8, 4.1, 6.2], fov: 42 }} dpr={[1, 2]} gl={{ preserveDrawingBuffer: true }}>
        <color attach="background" args={['#0a1018']} />
        <fog attach="fog" args={['#0a1018', 18, 42]} />
        <ambientLight intensity={0.82} />
        <directionalLight position={[4, 7, 5]} intensity={1.4} />
        <pointLight position={[-4, 3, -4]} intensity={0.6} color="#67e8f9" />
        <TestArena />
        <ObstacleLayer />
        <Physics gravity={[0, -12, 0]} timeStep="vary">
          <PhysicsSandbox />
        </Physics>
        {showDebug && <gridHelper args={[10, 20, '#4fc3dc', '#17283a']} position={[0, -0.02, 0]} />}
        {debugMode && <axesHelper args={[2.5]} />}
        <SimulationDriver />
        <CharacterLayer />
        <TrainingDummy />
        {showDebug && <ArenaGuides />}
        <ProjectileLayer />
        {aiScreenshotMode ? <SceneCameraRig aiScreenshotMode={aiScreenshotMode} /> : <PlayerFollowCameraRig />}
        {gameCameraMode && <GameInputDriver />}
      </Canvas>
      {showDebug && <SceneHud />}
      {gameCameraMode && <EscMenuOverlay />}
    </div>
  );
}

function SceneCameraRig({ aiScreenshotMode }: { aiScreenshotMode: boolean }) {
  const { camera } = useThree();

  useEffect(() => {
    if (!aiScreenshotMode) return;
    camera.position.set(4.9, 4.0, 5.7);
    camera.lookAt(0, 0.98, -1.42);
    camera.updateProjectionMatrix();
  }, [aiScreenshotMode, camera]);

  return null;
}

function PlayerFollowCameraRig() {
  const { camera } = useThree();
  const player = useConfiguratorStore((state) => {
    void state.worldRevision;
    return selectSelectedCharacter(state);
  });
  const cameraState = useConfiguratorStore((state) => state.camera);
  const targetRef = useRef(new THREE.Vector3(0, 0.95, 0));
  const liftRef = useRef(0);

  useFrame((_, dt) => {
    const playerPosition = player?.transform?.position ?? [0, 0, 0];
    const motion = player?.motion;
    const horizontalSpeed = motion ? Math.hypot(motion.velocity[0], motion.velocity[2]) : 0;
    const maxSpeed = Math.max(1, player?.stats?.speed ?? 1);
    const moveFactor = THREE.MathUtils.clamp((horizontalSpeed - maxSpeed * 0.62) / (maxSpeed * 1.2), 0, 1);
    const airborneFactor = motion && !motion.grounded ? THREE.MathUtils.clamp(0.22 + Math.abs(motion.velocity[1]) / 10, 0, 1) : 0;
    const closeFactor = THREE.MathUtils.clamp((5.2 - cameraState.targetDistance) / 2.8, 0, 1);
    const lowAngleFactor = THREE.MathUtils.clamp((0.5 - cameraState.pitch) / 0.34, 0, 1);
    const desiredLift = Math.max(moveFactor * 0.18, airborneFactor * 0.46, closeFactor * lowAngleFactor * 0.28);
    liftRef.current = THREE.MathUtils.lerp(liftRef.current, desiredLift, 1 - Math.exp(-3.6 * dt));

    const leadScale = moveFactor * 0.055;
    const desiredTarget = new THREE.Vector3(
      playerPosition[0] + (motion?.velocity[0] ?? 0) * leadScale,
      playerPosition[1] + 0.95 + liftRef.current,
      playerPosition[2] + (motion?.velocity[2] ?? 0) * leadScale,
    );
    const targetAlpha = 1 - Math.exp(-5.2 * dt);
    targetRef.current.lerp(desiredTarget, targetAlpha);

    const distance = THREE.MathUtils.lerp(cameraState.distance, cameraState.targetDistance, 1 - Math.exp(-8 * dt));
    if (Math.abs(distance - cameraState.distance) > 0.001) {
      useConfiguratorStore.setState((state) => ({
        camera: {
          ...state.camera,
          distance,
        },
      }));
    }

    const horizontal = Math.cos(cameraState.pitch) * distance;
    const offset = new THREE.Vector3(
      Math.sin(cameraState.yaw) * horizontal,
      Math.sin(cameraState.pitch) * distance,
      Math.cos(cameraState.yaw) * horizontal,
    );
    const desiredPosition = targetRef.current.clone().add(offset);
    camera.position.lerp(desiredPosition, 1 - Math.exp(-7.2 * dt));
    camera.lookAt(targetRef.current);
    camera.updateProjectionMatrix();
  });

  return null;
}

function GameInputDriver() {
  const { gl } = useThree();
  const triggerAttack = useConfiguratorStore((state) => state.triggerAttack);
  const triggerForwardHop = useConfiguratorStore((state) => state.triggerForwardHop);
  const rotateCamera = useConfiguratorStore((state) => state.rotateCamera);
  const zoomCamera = useConfiguratorStore((state) => state.zoomCamera);
  const openEscMenu = useConfiguratorStore((state) => state.openEscMenu);
  const setGameInputLocked = useConfiguratorStore((state) => state.setGameInputLocked);
  const weaponEditingActive = useConfiguratorStore((state) => state.weaponEditing.active);
  const escMenuOpen = useConfiguratorStore((state) => state.escMenuOpen);
  const altHeldRef = useRef(false);
  const wasLockedRef = useRef(false);

  useEffect(() => {
    const canvas = gl.domElement;
    const requestLock = () => {
      if (weaponEditingActive || useConfiguratorStore.getState().escMenuOpen || altHeldRef.current) return;
      void canvas.requestPointerLock();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.button === 0) {
        if (document.pointerLockElement === canvas) {
          triggerAttack();
          event.preventDefault();
          return;
        }
        requestLock();
      }
    };
    const onWheel = (event: WheelEvent) => {
      zoomCamera(event.deltaY);
      event.preventDefault();
    };
    const onMouseMove = (event: MouseEvent) => {
      if (document.pointerLockElement !== canvas) return;
      rotateCamera(event.movementX, event.movementY);
    };
    const onPointerLockChange = () => {
      const locked = document.pointerLockElement === canvas;
      const wasLocked = wasLockedRef.current;
      wasLockedRef.current = locked;
      setGameInputLocked(locked);
      if (!locked && wasLocked && !altHeldRef.current && !useConfiguratorStore.getState().escMenuOpen && !useConfiguratorStore.getState().weaponEditing.active) {
        openEscMenu();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Escape') {
        openEscMenu();
        if (document.pointerLockElement === canvas) document.exitPointerLock();
        return;
      }
      if (event.code === 'AltLeft') {
        altHeldRef.current = true;
        if (document.pointerLockElement === canvas) document.exitPointerLock();
        return;
      }
      if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
        if (document.pointerLockElement === canvas && !event.repeat) {
          triggerForwardHop(useConfiguratorStore.getState().camera.yaw);
          event.preventDefault();
        }
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code !== 'AltLeft') return;
      altHeldRef.current = false;
      if (!useConfiguratorStore.getState().escMenuOpen && !useConfiguratorStore.getState().weaponEditing.active) requestLock();
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('wheel', onWheel);
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [gl, openEscMenu, rotateCamera, setGameInputLocked, triggerAttack, triggerForwardHop, weaponEditingActive, zoomCamera]);

  useEffect(() => {
    if (escMenuOpen && document.pointerLockElement === gl.domElement) document.exitPointerLock();
  }, [escMenuOpen, gl]);

  return null;
}

function EscMenuOverlay() {
  const escMenuOpen = useConfiguratorStore((state) => state.escMenuOpen);
  const closeEscMenu = useConfiguratorStore((state) => state.closeEscMenu);
  if (!escMenuOpen) return null;
  const continueGame = () => {
    closeEscMenu();
    const canvas = document.querySelector('canvas');
    if (canvas instanceof HTMLCanvasElement) void canvas.requestPointerLock();
  };
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/55">
      <div className="w-56 rounded border border-slate-600 bg-slate-950/95 p-3 shadow-2xl">
        <div className="mb-3 text-center text-sm font-semibold text-slate-100">Paused</div>
        <button
          type="button"
          className="h-9 w-full rounded border border-cyan-400/50 bg-cyan-400/12 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-400/22"
          onClick={continueGame}
        >
          Continue
        </button>
      </div>
    </div>
  );
}

function SceneHud() {
  const selected = useConfiguratorStore((state) => {
    void state.worldRevision;
    return selectSelectedCharacter(state);
  });
  const dummy = useConfiguratorStore((state) => {
    void state.worldRevision;
    return selectTrainingDummy(state);
  });
  const projectiles = useConfiguratorStore((state) => selectProjectiles(state).length);
  const meleeArcs = useConfiguratorStore((state) => selectMeleeArcs(state).length);
  const showCombatDebug = useConfiguratorStore((state) => state.showCombatDebug);
  const workspacePreset = useConfiguratorStore((state) => state.workspacePreset);
  const aiScreenshotStatus = useConfiguratorStore((state) => state.aiScreenshotStatus);
  const aiScreenshotLabel = useConfiguratorStore((state) => state.aiScreenshotLabel);
  const aiScreenshotNote = useConfiguratorStore((state) => state.aiScreenshotNote);
  const selectedClassId = selected?.character?.classId ?? 'archer';
  const selectedWeaponId = selected?.equipment?.mainHandWeaponId ?? slimeClasses[selectedClassId].defaultWeaponId;
  const motion = selected?.motion ?? fallbackMotion;
  const activeMeleeAttack = selected?.combat?.activeMeleeAttack ?? null;
  const dummyPosition = dummy?.transform?.position ?? [0, 0, -2.85];
  const dummyHealth = dummy?.health;
  const distance = Math.hypot(dummyPosition[0] - motion.position[0], dummyPosition[2] - motion.position[2]);
  const horizontalSpeed = Math.hypot(motion.velocity[0], motion.velocity[2]);
  const debugMode = useConfiguratorStore((state) => state.debugMode);
  const aiScreenshotMode = workspacePreset === 'ai_screenshot';
  const showDebug = debugMode || aiScreenshotMode;
  if (!showDebug) return null;

  return (
    <>
      <div className={`pointer-events-none absolute left-3 top-3 rounded border border-slate-700/80 bg-slate-950/88 p-3 font-mono text-[11px] leading-5 text-slate-200 shadow-xl ${aiScreenshotMode ? 'w-[26rem]' : 'w-[22rem]'}`}>
        <div className="mb-2 flex items-center justify-between gap-3 text-cyan-100">
          <span>{aiScreenshotMode ? 'AI Screenshot Mode' : 'AI Test HUD'}</span>
          <span className={showCombatDebug ? 'text-emerald-300' : 'text-slate-500'}>{showCombatDebug ? 'debug=on' : 'debug=off'}</span>
        </div>
        <p>class={selectedClassId} weapon={selectedWeaponId}</p>
        <p>action={motion.action} grounded={String(motion.grounded)}</p>
        <p>pos={formatVec(motion.position)}</p>
        <p>vel={formatVec(motion.velocity)} speed={horizontalSpeed.toFixed(2)}</p>
        <p>dummy.hp={dummyHealth?.current ?? 0}/{dummyHealth?.max ?? 0} dist={distance.toFixed(2)} lastHit={dummyHealth?.lastDamage ?? 0}</p>
        <p>projectiles={projectiles} arcs={meleeArcs}</p>
        <p>melee={activeMeleeAttack ? `step=${activeMeleeAttack.comboIndex + 1} hitbox=${String(activeMeleeAttack.hitbox.active)} queued=${String(activeMeleeAttack.queued)}` : 'idle'}</p>
        {aiScreenshotMode && (
          <>
            <p className="mt-1 text-amber-200">capture=scene+hud only status={aiScreenshotStatus}</p>
            {aiScreenshotLabel && <p className="text-amber-100">scenario={aiScreenshotLabel}</p>}
            {aiScreenshotNote && <p className="max-w-[24rem] text-[10px] leading-4 text-slate-300">note={aiScreenshotNote}</p>}
          </>
        )}
      </div>
      {!aiScreenshotMode && (
        <div className="pointer-events-none absolute bottom-3 left-3 rounded border border-slate-700/80 bg-slate-950/88 px-3 py-2 font-mono text-[11px] leading-5 text-slate-300 shadow-xl">
          <p>controls: WASD move, Space jump</p>
          <p>scene: cyan=start, amber=dummy, white=line=distance, blue=combo field, rose=active hit</p>
        </div>
      )}
    </>
  );
}

function CharacterLayer() {
  const revision = useConfiguratorStore((state) => state.worldRevision);
  const characters = useConfiguratorStore((state) => selectRenderableCharacters(state));
  void revision;
  return (
    <ECS.Entities in={characters}>
      {(entity) => <SlimeCharacter key={entity.identity.id} entity={entity} />}
    </ECS.Entities>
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
      cameraYaw: useConfiguratorStore.getState().camera.yaw,
    };
    updateSimulation(dt, inputRef.current);
  });

  return null;
}

function SlimeCharacter({ entity }: { entity: GameEntity }) {
  const meleeArcEntities = useConfiguratorStore((state) => selectMeleeArcs(state));
  const dummyHitFlash = useConfiguratorStore((state) => selectTrainingDummy(state)?.health?.hitFlash ?? 0);
  const debugMode = useConfiguratorStore((state) => state.debugMode);
  const workspacePreset = useConfiguratorStore((state) => state.workspacePreset);
  const weaponTuning = useConfiguratorStore((state) => state.weaponTuning);
  const weaponEditing = useConfiguratorStore((state) => state.weaponEditing);
  const setWeaponPoseTransform = useConfiguratorStore((state) => state.setWeaponPoseTransform);
  const selectedClassId = entity.character?.classId ?? 'archer';
  const definition = slimeClasses[selectedClassId];
  const motion = entity.motion ?? fallbackMotion;
  const activeMeleeAttack = entity.combat?.activeMeleeAttack ?? null;
  const weaponId = entity.equipment?.mainHandWeaponId ?? definition.defaultWeaponId;
  const meleeArcs = meleeArcEntities.filter((arcEntity) => arcEntity.meleeArc.ownerId === entity.identity?.id);
  const bodyCenterY = 0.58;
  const highlight = motion.action === 'hurt' ? '#fca5a5' : '#102c35';
  const field = getWeaponComboField(weaponId);
  const rootRef = useRef<THREE.Group>(null);
  const visualRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Mesh>(null);
  const faceRef = useRef<THREE.Group>(null);
  const weaponCoreRef = useRef<THREE.Group>(null);
  const weaponRef = useRef<THREE.Group>(null);
  const bodyGeometry = useMemo(() => new THREE.SphereGeometry(1, 64, 36), []);
  const baseBodyPositions = useMemo(() => Float32Array.from(bodyGeometry.getAttribute('position').array), [bodyGeometry]);
  const smoothedBodyPositionsRef = useRef<Float32Array | null>(null);
  const visualScaleRef = useRef(new THREE.Vector3(1.12, 0.82, 1.12));
  const bobPhaseRef = useRef(0);

  useFrame((_, dt) => {
    const root = rootRef.current;
    const visual = visualRef.current;
    const body = bodyRef.current;
    const face = faceRef.current;
    const weaponCore = weaponCoreRef.current;
    const weapon = weaponRef.current;
    if (!root || !visual || !body || !face || !weaponCore || !weapon) return;

    const speed = Math.hypot(motion.velocity[0], motion.velocity[2]);
    const movingAmount = THREE.MathUtils.clamp(speed / Math.max(1, definition.stats.speed), 0, 1);
    bobPhaseRef.current += dt * (4.2 + movingAmount * 5.8);
    const hop = motion.grounded ? Math.abs(Math.sin(bobPhaseRef.current)) * 0.075 * movingAmount : 0;
    const landingPulse = motion.action === 'land' ? Math.sin(Math.max(0, motion.actionTimer) * 26) * 0.035 : 0;
    const attackProgress = activeMeleeAttack ? THREE.MathUtils.clamp(activeMeleeAttack.elapsed / activeMeleeAttack.duration, 0, 1) : 0;
    const attackPulse = Math.sin(attackProgress * Math.PI);
    const attackSwayX = activeMeleeAttack ? activeMeleeAttack.direction * 0.07 * attackPulse : 0;
    const attackSwayZ = activeMeleeAttack ? -0.11 * attackPulse : 0;
    const airborneAmount = motion.grounded ? 0 : 1;
    const impactPulse = THREE.MathUtils.clamp(dummyHitFlash, 0, 1);
    const hurtProgress = motion.action === 'hurt' ? 1 - THREE.MathUtils.clamp(motion.actionTimer / 0.42, 0, 1) : 0;
    const hurtPulse = Math.sin(hurtProgress * Math.PI);
    const deformable = entity.deformable;
    const yaw = entity.transform?.rotation[1] ?? 0;
    const worldCompression = deformable?.lateralCompression ?? [0, 0];
    const localXCompression = THREE.MathUtils.clamp(Math.abs(Math.cos(yaw)) * worldCompression[0] + Math.abs(Math.sin(yaw)) * worldCompression[1], 0, 1);
    const localZCompression = THREE.MathUtils.clamp(Math.abs(Math.sin(yaw)) * worldCompression[0] + Math.abs(Math.cos(yaw)) * worldCompression[1], 0, 1);
    const groundSquash = deformable?.groundSquash ?? 0;
    const wallCompression = deformable?.wallCompression ?? 0;
    const contactManifold = entity.contactManifold;

    root.position.lerp(new THREE.Vector3(motion.position[0], motion.position[1], motion.position[2]), 1 - Math.exp(-14 * dt));
    root.rotation.x = damp(root.rotation.x, 0, 10, dt);
    root.rotation.y = dampAngle(root.rotation.y, entity.transform?.rotation[1] ?? 0, 12, dt);
    root.rotation.z = damp(root.rotation.z, 0, 10, dt);
    visual.position.lerp(new THREE.Vector3(attackSwayX, hop + landingPulse, attackSwayZ), 1 - Math.exp(-14 * dt));
    visual.rotation.x = damp(visual.rotation.x, THREE.MathUtils.clamp(motion.velocity[2] * 0.035, -0.22, 0.22) + attackPulse * 0.08 - hurtPulse * 0.18, 9, dt);
    visual.rotation.y = damp(visual.rotation.y, (activeMeleeAttack ? activeMeleeAttack.bodyTilt * attackPulse : 0) + hurtPulse * 0.12, 10, dt);
    visual.rotation.z = damp(visual.rotation.z, THREE.MathUtils.clamp(-motion.velocity[0] * 0.035, -0.22, 0.22) + hurtPulse * 0.16, 9, dt);

    const targetSquash = motion.squash - movingAmount * 0.035 * Math.max(0, Math.sin(bobPhaseRef.current)) - attackPulse * 0.04 - hurtPulse * 0.06 - groundSquash * 0.08;
    const targetStretch = motion.stretch + movingAmount * 0.045 * Math.max(0, Math.sin(bobPhaseRef.current + Math.PI * 0.5)) + attackPulse * 0.02 + hurtPulse * 0.05 + wallCompression * 0.08;
    const targetScale = new THREE.Vector3(
      1 - localXCompression * 0.03,
      1,
      1 - localZCompression * 0.03,
    );
    visualScaleRef.current.lerp(targetScale, 1 - Math.exp(-16 * dt));
    body.scale.copy(visualScaleRef.current);
    updateSoftSlimeGeometry({
      geometry: bodyGeometry,
      basePositions: baseBodyPositions,
      smoothedPositionsRef: smoothedBodyPositionsRef,
      contacts: contactManifold?.contacts ?? [],
      deformable: deformable ?? fallbackDeformable,
      rootPosition: [root.position.x, root.position.y, root.position.z],
      rootYaw: root.rotation.y,
      motionSquash: targetSquash,
      motionStretch: targetStretch,
      movingAmount,
      smoothing: deformable?.smoothing ?? 16,
      dt,
    });

    const localContacts = (contactManifold?.contacts ?? []).map((contact) => ({
      ...contact,
      point: worldToRootLocal(contact.point, [root.position.x, root.position.y, root.position.z], root.rotation.y),
      normal: rotateYawVector(contact.normal, -root.rotation.y),
    }));
    const faceTarget = constrainSocketToContacts(
      [0, (deformable?.baseHeight ?? fallbackDeformable.baseHeight) * 0.68, -Math.max(0.58, (deformable?.baseRadius ?? 0.75) * 0.88)],
      localContacts,
      0.09,
    );
    face.position.y = damp(face.position.y, faceTarget[1], 18, dt);
    face.position.z = damp(face.position.z, faceTarget[2], 18, dt);
    const coreFloat = Math.sin(bobPhaseRef.current * 0.8) * 0.05 + Math.cos(bobPhaseRef.current * 0.5) * 0.02;
    const coreOrbit = Math.sin(bobPhaseRef.current * 0.55) * 0.08;
    const rawCoreTarget: [number, number, number] = [
      coreOrbit + motion.velocity[0] * 0.014 + attackSwayX * 0.7,
      (deformable?.baseHeight ?? fallbackDeformable.baseHeight) * 0.52 + coreFloat + airborneAmount * 0.12 + impactPulse * 0.06,
      -0.08 + motion.velocity[2] * 0.01 + attackSwayZ * 0.55,
    ];
    const constrainedCoreTarget = constrainSocketToContacts(rawCoreTarget, localContacts, 0.14);
    const coreTarget = new THREE.Vector3(constrainedCoreTarget[0], constrainedCoreTarget[1], constrainedCoreTarget[2]);
    weaponCore.position.lerp(coreTarget, 1 - Math.exp(-10 * dt));
    weaponCore.rotation.x = damp(weaponCore.rotation.x, motion.velocity[2] * 0.045 + attackPulse * 0.16, 8, dt);
    weaponCore.rotation.y = damp(weaponCore.rotation.y, Math.sin(bobPhaseRef.current * 0.35) * 0.32 + attackPulse * activeAttackDirection(activeMeleeAttack) * 0.18, 8, dt);
    weaponCore.rotation.z = damp(weaponCore.rotation.z, -motion.velocity[0] * 0.04 + Math.cos(bobPhaseRef.current * 0.6) * 0.1 + impactPulse * 0.14, 8, dt);
    const coreScale = 1 + attackPulse * 0.08 + impactPulse * 0.12 + airborneAmount * 0.05 + hurtPulse * 0.1;
    weaponCore.scale.lerp(new THREE.Vector3(coreScale, coreScale, coreScale), 1 - Math.exp(-8 * dt));
    const editingThisWeapon = weaponEditing.active && weaponEditing.weaponKind === weaponId;
    const weaponPose = getWeaponPose(
      weaponId,
      visualScaleRef.current,
      bodyCenterY,
      weaponTuning,
      bobPhaseRef.current,
      movingAmount,
      motion,
      activeMeleeAttack,
      dummyHitFlash,
      editingThisWeapon,
    );
    weapon.visible = true;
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
    if (!weapon || !weaponEditing.active || weaponEditing.weaponKind !== weaponId) return;
    setWeaponPoseTransform(
      weaponEditing.weaponKind,
      weaponEditing.poseKey,
      [
        roundPoseValue(weapon.position.x),
        roundPoseValue(weapon.position.y - bodyCenterY),
        roundPoseValue(weapon.position.z),
      ],
      [
        roundPoseValue(weapon.rotation.x),
        roundPoseValue(weapon.rotation.y),
        roundPoseValue(weapon.rotation.z),
      ],
    );
  };

  return (
    <>
      <group ref={rootRef}>
        <group ref={visualRef}>
          <mesh ref={bodyRef} geometry={bodyGeometry} position={[0, 0, 0]}>
            <meshPhysicalMaterial
              color={definition.color}
              roughness={0.18}
              metalness={0.02}
              transparent
              opacity={0.72}
              transmission={0.18}
              thickness={0.72}
              ior={1.32}
              emissive={highlight}
              emissiveIntensity={0.16}
            />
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
          <group ref={weaponCoreRef}>
            <WeaponBubble accent={definition.accentColor} impact={dummyHitFlash} attacking={Boolean(activeMeleeAttack)} />
            <Weapon refObject={weaponRef} kind={weaponId} accent={definition.accentColor} />
          </group>
          {weaponEditing.active && weaponEditing.weaponKind === weaponId && (
            <TransformControls object={weaponRef as unknown as React.RefObject<THREE.Object3D>} mode={weaponEditing.mode} space="local" size={0.82} onObjectChange={syncEditedWeaponPose} />
          )}
          {(debugMode || workspacePreset === 'ai_screenshot') && weaponId === 'sword' && field && (
            <AttackFieldPreview
              field={field}
              activeAttack={activeMeleeAttack}
            />
          )}
        </group>
      </group>
      {meleeArcs.map((arcEntity) => (
        <SwordStarSlash key={arcEntity.identity.id} arc={arcEntity.meleeArc} color={definition.accentColor} origin={arcEntity.transform.position} />
      ))}
      {debugMode && entity.contactManifold && <SoftBodyContactDebug contacts={entity.contactManifold.contacts} />}
    </>
  );
}

function SoftBodyContactDebug({ contacts }: { contacts: SoftBodyContact[] }) {
  const geometry = useMemo(() => {
    const points: number[] = [];
    for (const contact of contacts) {
      points.push(contact.point[0], contact.point[1], contact.point[2]);
      points.push(
        contact.point[0] + contact.normal[0] * 0.58,
        contact.point[1] + contact.normal[1] * 0.58,
        contact.point[2] + contact.normal[2] * 0.58,
      );
    }
    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    return lineGeometry;
  }, [contacts]);

  return (
    <>
      <lineSegments geometry={geometry}>
        <lineBasicMaterial color="#fbbf24" transparent opacity={0.9} depthWrite={false} />
      </lineSegments>
      {contacts.map((contact, index) => (
        <mesh key={`${contact.obstacleId}-${index}`} position={contact.point}>
          <sphereGeometry args={[0.035 + contact.compression * 0.035, 10, 8]} />
          <meshBasicMaterial color={contact.type === 'ground' ? '#22c55e' : '#f59e0b'} />
        </mesh>
      ))}
    </>
  );
}

function AttackFieldPreview({
  field,
  activeAttack,
}: {
  field: ReturnType<typeof getWeaponComboField>;
  activeAttack: ActiveMeleeAttackState | null;
}) {
  if (!field) return null;
  const activeOffset = activeAttack ? rotateYawVector(activeAttack.hitbox.offset, -activeAttack.hitbox.facingYaw) : null;
  return (
    <group>
      <group position={[field.offsetX, 0.02, field.offsetZ]}>
        <SectorMesh radius={field.range + field.radius * 0.42} angle={field.angle} color="#7dd3fc" opacity={0.08} />
      </group>
      {activeAttack && activeOffset && activeAttack.hitbox.active && (
        <>
          <group position={[activeOffset[0], 0.02, activeOffset[2]]}>
            <SectorMesh radius={activeAttack.hitbox.range + activeAttack.hitbox.radius * 0.45} angle={activeAttack.hitbox.angle} color="#fda4af" opacity={0.26} />
          </group>
          <mesh position={[activeOffset[0], activeOffset[1], activeOffset[2]]}>
            <sphereGeometry args={[activeAttack.hitbox.radius, 18, 12]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.18} depthWrite={false} />
          </mesh>
        </>
      )}
    </group>
  );
}

function updateSoftSlimeGeometry({
  geometry,
  basePositions,
  smoothedPositionsRef,
  contacts,
  deformable,
  rootPosition,
  rootYaw,
  motionSquash,
  motionStretch,
  movingAmount,
  smoothing,
  dt,
}: {
  geometry: THREE.BufferGeometry;
  basePositions: Float32Array;
  smoothedPositionsRef: React.MutableRefObject<Float32Array | null>;
  contacts: SoftBodyContact[];
  deformable: NonNullable<GameEntity['deformable']>;
  rootPosition: [number, number, number];
  rootYaw: number;
  motionSquash: number;
  motionStretch: number;
  movingAmount: number;
  smoothing: number;
  dt: number;
}) {
  const positionAttribute = geometry.getAttribute('position') as THREE.BufferAttribute;
  if (!smoothedPositionsRef.current || smoothedPositionsRef.current.length !== positionAttribute.array.length) {
    smoothedPositionsRef.current = Float32Array.from(positionAttribute.array);
  }
  const smoothed = smoothedPositionsRef.current;
  const target = positionAttribute.array as Float32Array;
  const contactLocal = contacts.map((contact) => ({
    ...contact,
    point: worldToRootLocal(contact.point, rootPosition, rootYaw),
    normal: rotateYawVector(contact.normal, -rootYaw),
  }));
  const alpha = 1 - Math.exp(-Math.max(1, smoothing) * dt * Math.max(0.2, deformable.damping));

  for (let index = 0; index < target.length; index += 3) {
    const projected = projectSoftBodyVertex({
      base: [basePositions[index], basePositions[index + 1], basePositions[index + 2]],
      motionSquash,
      motionStretch,
      movingAmount,
      contacts: contactLocal,
      deformable,
    });
    smoothed[index] += (projected[0] - smoothed[index]) * alpha;
    smoothed[index + 1] += (projected[1] - smoothed[index + 1]) * alpha;
    smoothed[index + 2] += (projected[2] - smoothed[index + 2]) * alpha;
    target[index] = smoothed[index];
    target[index + 1] = smoothed[index + 1];
    target[index + 2] = smoothed[index + 2];
  }

  positionAttribute.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
}

function worldToRootLocal(point: [number, number, number], rootPosition: [number, number, number], yaw: number): [number, number, number] {
  const translated: [number, number, number] = [point[0] - rootPosition[0], point[1] - rootPosition[1], point[2] - rootPosition[2]];
  return rotateYawVector(translated, -yaw);
}

function constrainSocketToContacts(position: [number, number, number], contacts: SoftBodyContact[], skin: number): [number, number, number] {
  let result: [number, number, number] = [...position];
  for (const contact of contacts) {
    if (contact.type === 'ground') continue;
    const normal = normalizeTuple(contact.normal);
    const signed = (result[0] - contact.point[0]) * normal[0] + (result[1] - contact.point[1]) * normal[1] + (result[2] - contact.point[2]) * normal[2];
    if (signed >= skin) continue;
    const push = skin - signed;
    result = [
      result[0] + normal[0] * push,
      result[1] + normal[1] * push,
      result[2] + normal[2] * push,
    ];
  }
  return result;
}

function normalizeTuple(vector: [number, number, number]): [number, number, number] {
  const length = Math.hypot(vector[0], vector[1], vector[2]);
  if (length <= 0.0001) return [0, 1, 0];
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}

function rotateYawVector(vector: [number, number, number], yaw: number): [number, number, number] {
  const sinYaw = Math.sin(yaw);
  const cosYaw = Math.cos(yaw);
  return [
    vector[0] * cosYaw + vector[2] * sinYaw,
    vector[1],
    -vector[0] * sinYaw + vector[2] * cosYaw,
  ];
}

function SectorMesh({ radius, angle, color, opacity }: { radius: number; angle: number; color: string; opacity: number }) {
  const geometry = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    const steps = 28;
    for (let index = 0; index <= steps; index += 1) {
      const t = index / steps;
      const theta = -angle * 0.5 + angle * t;
      shape.lineTo(Math.sin(theta) * radius, Math.cos(theta) * radius);
    }
    shape.closePath();
    return new THREE.ShapeGeometry(shape);
  }, [angle, radius]);

  return (
    <mesh geometry={geometry} rotation={[-Math.PI / 2, 0, 0]}>
      <meshBasicMaterial color={color} transparent opacity={opacity} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  );
}

function TestArena() {
  const debugMode = useConfiguratorStore((state) => state.debugMode);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.03, 0]} receiveShadow>
        <planeGeometry args={[54, 54]} />
        <meshStandardMaterial color="#0d1520" roughness={0.95} metalness={0.02} />
      </mesh>
      <mesh position={[0, -0.019, -1.4]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.72, 8.2]} />
        <meshBasicMaterial color="#1d4ed8" transparent opacity={0.12} depthWrite={false} />
      </mesh>
      <mesh position={[0, -0.018, -1.4]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.08, 8.2]} />
        <meshBasicMaterial color="#f8fafc" transparent opacity={0.2} depthWrite={false} />
      </mesh>
      <mesh position={[0, -0.018, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.42, 0.48, 40]} />
        <meshBasicMaterial color="#22d3ee" transparent opacity={0.72} side={THREE.DoubleSide} />
      </mesh>
      {debugMode && (
        <>
          <Html position={[0, 0.02, 0.64]} center>
            <div className="pointer-events-none rounded border border-cyan-400/50 bg-slate-950/85 px-2 py-1 font-mono text-[10px] text-cyan-100">PLAYER START</div>
          </Html>
          <Html position={[0, 0.02, -5.1]} center>
            <div className="pointer-events-none rounded border border-slate-700/70 bg-slate-950/85 px-2 py-1 font-mono text-[10px] text-slate-300">FORWARD -Z</div>
          </Html>
        </>
      )}
    </group>
  );
}

function PhysicsSandbox() {
  const obstacleEntities = useMemo(
    () => useConfiguratorStore.getState().gameWorld.world.with('collider', 'transform', 'identity').entities.filter((entity) => entity.collider.kind === 'box'),
    [],
  );
  return (
    <>
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[27, 0.04, 27]} position={[0, -0.04, 0]} />
        {obstacleEntities.map((entity) => {
          const halfExtents = entity.collider.halfExtents ?? [0.1, 0.5, 0.1];
          return <CuboidCollider key={entity.identity.id} args={halfExtents} position={entity.transform.position} />;
        })}
        <CuboidCollider args={[2.6, 0.18, 1.0]} position={[-7.2, 0.18, 4.2]} rotation={[0, 0, -0.28]} />
        <CuboidCollider args={[2.4, 0.16, 0.9]} position={[7.3, 0.16, -1.2]} rotation={[0, 0, 0.32]} />
      </RigidBody>
      {fallingBodies.map((body) => (
        <RigidBody key={body.id} position={body.position} colliders={false} restitution={body.restitution} friction={0.82} linearDamping={0.1} angularDamping={0.18}>
          {body.kind === 'sphere' ? <BallCollider args={[body.radius]} /> : <CuboidCollider args={body.halfExtents} />}
          <mesh>
            {body.kind === 'sphere' ? <sphereGeometry args={[body.radius, 24, 16]} /> : <boxGeometry args={[body.halfExtents[0] * 2, body.halfExtents[1] * 2, body.halfExtents[2] * 2]} />}
            <meshStandardMaterial color={body.color} roughness={0.46} metalness={0.08} />
          </mesh>
        </RigidBody>
      ))}
    </>
  );
}

function ObstacleLayer() {
  const revision = useConfiguratorStore((state) => state.worldRevision);
  const obstacles = useMemo(
    () => {
      void revision;
      return useConfiguratorStore.getState().gameWorld.world.with('collider', 'transform', 'identity').entities.filter((entity) => entity.collider.kind === 'box');
    },
    [revision],
  );
  return (
    <>
      {obstacles.map((entity) => {
        const halfExtents = entity.collider.halfExtents ?? [0.1, 0.5, 0.1];
        const isPassage = entity.identity.id.startsWith('wall-left') || entity.identity.id.startsWith('wall-right');
        return (
          <mesh key={entity.identity.id} position={entity.transform.position}>
            <boxGeometry args={[halfExtents[0] * 2, halfExtents[1] * 2, halfExtents[2] * 2]} />
            <meshStandardMaterial color={isPassage ? '#164e63' : '#172033'} roughness={0.76} metalness={0.04} transparent opacity={isPassage ? 0.88 : 0.64} />
          </mesh>
        );
      })}
    </>
  );
}

function ArenaGuides() {
  const selected = useConfiguratorStore((state) => {
    void state.worldRevision;
    return selectSelectedCharacter(state);
  });
  const dummy = useConfiguratorStore((state) => {
    void state.worldRevision;
    return selectTrainingDummy(state);
  });
  const debugMode = useConfiguratorStore((state) => state.debugMode);
  const motion = selected?.motion ?? fallbackMotion;
  const weaponId = selected?.equipment?.mainHandWeaponId ?? slimeClasses[selected?.character?.classId ?? 'archer'].defaultWeaponId;
  const activeMeleeAttack = selected?.combat?.activeMeleeAttack ?? null;
  const dummyPosition = dummy?.transform?.position ?? [0, 0, -2.85];
  const field = getWeaponComboField(weaponId);
  const bodyRadius = selected?.deformable?.effectiveRadius ?? selected?.targetable?.radius ?? 0.52;
  const dx = dummyPosition[0] - motion.position[0];
  const dz = dummyPosition[2] - motion.position[2];
  const length = Math.max(0.001, Math.hypot(dx, dz));
  const midpoint: [number, number, number] = [motion.position[0] + dx * 0.5, 0.05, motion.position[2] + dz * 0.5];
  const yaw = Math.atan2(dx, dz);

  return (
    <group>
      <mesh position={[motion.position[0], 0.04, motion.position[2]]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[Math.max(0.08, bodyRadius - 0.03), bodyRadius + 0.03, 40]} />
        <meshBasicMaterial color="#22d3ee" transparent opacity={0.42} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={midpoint} rotation={[0, yaw, 0]}>
        <boxGeometry args={[0.03, 0.03, length]} />
        <meshBasicMaterial color="#f8fafc" transparent opacity={0.42} depthWrite={false} />
      </mesh>
      <Html position={[midpoint[0], 0.24, midpoint[2]]} center>
        <div className="pointer-events-none rounded border border-slate-700/80 bg-slate-950/90 px-2 py-1 font-mono text-[10px] text-slate-100">
          DIST {length.toFixed(2)}
        </div>
      </Html>
      {debugMode && field && (
        <Html position={[field.offsetX, 0.1, field.offsetZ - 0.42]} center>
          <div className="pointer-events-none rounded border border-sky-400/50 bg-slate-950/90 px-2 py-1 font-mono text-[10px] text-sky-100">
            COMBO FIELD
          </div>
        </Html>
      )}
      {debugMode && activeMeleeAttack?.hitbox.active && (
        <Html position={[activeMeleeAttack.hitbox.offset[0], activeMeleeAttack.hitbox.offset[1] + 0.28, activeMeleeAttack.hitbox.offset[2]]} center>
          <div className="pointer-events-none rounded border border-rose-400/50 bg-slate-950/90 px-2 py-1 font-mono text-[10px] text-rose-100">
            ACTIVE HITBOX
          </div>
        </Html>
      )}
    </group>
  );
}

function TrainingDummy() {
  const dummy = useConfiguratorStore((state) => {
    void state.worldRevision;
    return selectTrainingDummy(state);
  });
  const resetDummy = useConfiguratorStore((state) => state.resetDummy);
  const health = dummy?.health;
  const position = dummy?.transform?.position ?? [0, 0, -2.85];
  const healthRatio = health && health.max > 0 ? health.current / health.max : 0;
  const hitTint = new THREE.Color().lerpColors(new THREE.Color('#d1d5db'), new THREE.Color('#f43f5e'), health?.hitFlash ?? 0);

  return (
    <group position={position}>
      <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.52, 0.6, 40]} />
        <meshBasicMaterial color={(health?.current ?? 0) > 0 ? '#f59e0b' : '#ef4444'} transparent opacity={0.66} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0.9, 0]}>
        <cylinderGeometry args={[0.22, 0.26, 1.25, 18]} />
        <meshStandardMaterial color={hitTint} roughness={0.74} metalness={0.08} />
      </mesh>
      <mesh position={[0, 1.72, 0]}>
        <sphereGeometry args={[0.28, 18, 14]} />
        <meshStandardMaterial color={hitTint} roughness={0.7} metalness={0.08} />
      </mesh>
      <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.36, 0.42, 28]} />
        <meshBasicMaterial color={(health?.current ?? 0) > 0 ? '#f97316' : '#ef4444'} transparent opacity={0.7} side={THREE.DoubleSide} />
      </mesh>
      <Html position={[0, 2.2, 0]} center transform sprite>
        <button
          type="button"
          onClick={resetDummy}
          className="min-w-32 rounded border border-amber-400/40 bg-slate-950/92 px-3 py-1.5 text-center font-mono text-[10px] font-semibold text-slate-100 shadow-lg"
        >
          <div className="text-[11px] text-amber-100">DUMMY</div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-800">
            <div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${Math.max(0, Math.min(100, healthRatio * 100))}%` }} />
          </div>
          <div className="mt-1 text-[10px] text-cyan-100">hp={health?.current ?? 0}/{health?.max ?? 0}</div>
          <div className="mt-0.5 text-[9px] text-slate-400">{(health?.lastDamage ?? 0) > 0 ? `lastHit=${health?.lastDamage}` : 'click=reset'}</div>
        </button>
      </Html>
    </group>
  );
}

function getWeaponPose(
  kind: WeaponKind,
  bodyScale: THREE.Vector3,
  bodyCenterY: number,
  tuning: WeaponTuning,
  bobPhase: number,
  movingAmount: number,
  motion: SlimeMotionState,
  activeMeleeAttack: ActiveMeleeAttackState | null,
  dummyHitFlash: number,
  editingThisWeapon: boolean,
) {
  const poseSet = tuning.weapons[kind];
  if (editingThisWeapon && tuning.previewMode === 'default') return poseToRuntime(poseSet.defaultPose, bodyScale, bodyCenterY, 0, 10);
  if (editingThisWeapon && tuning.previewMode === 'attack') return poseToRuntime(poseSet.attackPose, bodyScale, bodyCenterY, 0, 14);
  return getAbsorbedWeaponPose(kind, bobPhase, movingAmount, motion, activeMeleeAttack, dummyHitFlash);
}

function getAbsorbedWeaponPose(
  kind: WeaponKind,
  bobPhase: number,
  movingAmount: number,
  motion: { grounded: boolean; velocity: [number, number, number] },
  activeMeleeAttack: ActiveMeleeAttackState | null,
  dummyHitFlash: number,
) {
  const attackProgress = activeMeleeAttack ? THREE.MathUtils.clamp(activeMeleeAttack.elapsed / activeMeleeAttack.duration, 0, 1) : 0;
  const attackPulse = Math.sin(attackProgress * Math.PI);
  const impactPulse = THREE.MathUtils.clamp(dummyHitFlash, 0, 1);
  const airborneAmount = motion.grounded ? 0 : 1;
  const base = absorbedWeaponBase[kind];
  const floatOffset = Math.sin(bobPhase * base.floatRate + base.phase) * base.floatAmplitude;
  const swayX = Math.sin(bobPhase * 0.7 + base.phase) * 0.045 + motion.velocity[0] * 0.008;
  const swayY = floatOffset + airborneAmount * 0.06 + impactPulse * 0.03;
  const swayZ = Math.cos(bobPhase * 0.52 + base.phase) * 0.035 + motion.velocity[2] * 0.006;
  return {
    position: new THREE.Vector3(
      base.position[0] + swayX + attackPulse * base.attackShift[0],
      base.position[1] + swayY + attackPulse * base.attackShift[1],
      base.position[2] + swayZ + attackPulse * base.attackShift[2],
    ),
    rotation: [
      base.rotation[0] + Math.sin(bobPhase * 0.44) * 0.22 + attackPulse * base.attackSpin[0],
      base.rotation[1] + Math.cos(bobPhase * 0.62 + base.phase) * 0.3 + activeAttackDirection(activeMeleeAttack) * attackPulse * base.attackSpin[1],
      base.rotation[2] + movingAmount * 0.18 * Math.sin(bobPhase) + impactPulse * 0.45 + attackPulse * base.attackSpin[2],
    ] as [number, number, number],
    scale: new THREE.Vector3(
      base.scale[0] * (1 + attackPulse * 0.06 + impactPulse * 0.08),
      base.scale[1] * (1 + attackPulse * 0.04 + airborneAmount * 0.03),
      base.scale[2] * (1 + attackPulse * 0.06 + impactPulse * 0.08),
    ),
    smoothing: 11,
  };
}

const absorbedWeaponBase: Record<
  WeaponKind,
  {
    position: [number, number, number];
    rotation: [number, number, number];
    scale: [number, number, number];
    attackShift: [number, number, number];
    attackSpin: [number, number, number];
    floatAmplitude: number;
    floatRate: number;
    phase: number;
  }
> = {
  bow: {
    position: [0.01, 0.03, -0.01],
    rotation: [0.12, 0.18, 0.56],
    scale: [0.7, 0.7, 0.7],
    attackShift: [0.02, 0.03, -0.04],
    attackSpin: [0.16, 0.28, -0.18],
    floatAmplitude: 0.032,
    floatRate: 0.8,
    phase: 0.2,
  },
  staff: {
    position: [0, 0.02, 0],
    rotation: [0.18, -0.12, 0.2],
    scale: [0.64, 0.64, 0.64],
    attackShift: [0.02, 0.04, -0.03],
    attackSpin: [0.12, 0.18, 0.14],
    floatAmplitude: 0.036,
    floatRate: 0.68,
    phase: 1.1,
  },
  sword: {
    position: [0, 0.02, 0.02],
    rotation: [0.36, -0.2, -0.92],
    scale: [0.72, 0.72, 0.72],
    attackShift: [0.06, -0.02, -0.08],
    attackSpin: [0.42, 0.62, -0.54],
    floatAmplitude: 0.045,
    floatRate: 0.76,
    phase: 2.2,
  },
};

function WeaponBubble({ accent, impact, attacking }: { accent: string; impact: number; attacking: boolean }) {
  const outerOpacity = 0.24 + impact * 0.18 + (attacking ? 0.08 : 0);
  const innerOpacity = 0.28 + impact * 0.22;
  return (
    <group>
      <mesh scale={[0.72, 0.72, 0.72]}>
        <sphereGeometry args={[0.42, 30, 22]} />
        <meshStandardMaterial color="#dbeafe" transparent opacity={outerOpacity} roughness={0.08} metalness={0.18} emissive={accent} emissiveIntensity={0.32 + impact * 0.48} />
      </mesh>
      <mesh scale={[0.54, 0.54, 0.54]}>
        <sphereGeometry args={[0.42, 24, 18]} />
        <meshBasicMaterial color={accent} transparent opacity={innerOpacity} depthWrite={false} />
      </mesh>
    </group>
  );
}

function activeAttackDirection(activeMeleeAttack: ActiveMeleeAttackState | null) {
  return activeMeleeAttack ? activeMeleeAttack.direction : 0;
}

function poseToRuntime(pose: WeaponPose, bodyScale: THREE.Vector3, bodyCenterY: number, zRotationOffset: number, smoothing: number) {
  return {
    position: new THREE.Vector3(pose.position[0] * bodyScale.x, bodyCenterY + pose.position[1] * bodyScale.y, pose.position[2] * bodyScale.z),
    rotation: [pose.rotation[0], pose.rotation[1], pose.rotation[2] + zRotationOffset] as [number, number, number],
    scale: new THREE.Vector3(...pose.scale),
    smoothing,
  };
}

function SwordStarSlash({ arc, color, origin }: { arc: MeleeArcState; color: string; origin: [number, number, number] }) {
  const style = getMeleeSlashStyle(arc.comboIndex);
  const progress = 1 - THREE.MathUtils.clamp(arc.life / arc.duration, 0, 1);
  const eased = easeOutCubic(progress);
  const opacity = Math.sin(progress * Math.PI);
  const head = getSlashPoint(arc, eased, origin);
  const tangent = getSlashTangent(arc, eased, origin);
  const headAngle = Math.atan2(tangent.y, tangent.x);
  const trailSamples = Array.from({ length: style.samples }, (_, index) => {
    const age = index / Math.max(1, style.samples - 1);
    const sampleProgress = THREE.MathUtils.clamp(eased - age * style.trailSpread, 0, 1);
    const sampleTangent = getSlashTangent(arc, sampleProgress, origin);
    return {
      age,
      point: getSlashPoint(arc, sampleProgress, origin),
      angle: Math.atan2(sampleTangent.y, sampleTangent.x),
      width: 1 - age,
    };
  });
  const impactScale = style.impactScale * (0.8 + opacity * 0.35);
  const glowOpacity = opacity * style.glowOpacity;
  const accentTint = style.coreColor;

  return (
    <group renderOrder={20}>
      {trailSamples.map((sample, index) => (
        <group key={`trail-${index}`} position={sample.point} rotation={[0, 0, sample.angle]}>
          <mesh scale={[style.ribbonLength * sample.width, style.ribbonWidth * sample.width, 1]}>
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial color={color} transparent opacity={opacity * sample.width * style.ribbonOpacity} side={THREE.DoubleSide} depthWrite={false} depthTest={false} blending={THREE.AdditiveBlending} />
          </mesh>
          <mesh scale={[style.coreLength * sample.width, style.coreWidth * sample.width, 1]} position={[0, 0, 0.004]}>
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial color={accentTint} transparent opacity={opacity * sample.width * style.coreOpacity} side={THREE.DoubleSide} depthWrite={false} depthTest={false} blending={THREE.AdditiveBlending} />
          </mesh>
        </group>
      ))}
      <group position={head} rotation={[0, 0, headAngle]}>
        <mesh scale={[impactScale, style.impactThickness, 1]}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial color="#f8fbff" transparent opacity={opacity * style.impactOpacity} side={THREE.DoubleSide} depthWrite={false} depthTest={false} blending={THREE.AdditiveBlending} />
        </mesh>
        <mesh scale={[impactScale * 0.72, style.impactThickness * 2.1, 1]} position={[0.02 * arc.direction, 0, -0.002]}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial color={color} transparent opacity={opacity * style.impactOpacity * 0.55} side={THREE.DoubleSide} depthWrite={false} depthTest={false} blending={THREE.AdditiveBlending} />
        </mesh>
        <mesh scale={[style.waveScale + opacity * 0.16, style.waveScale + opacity * 0.16, 1]} rotation={[0, 0, Math.PI / 2]}>
          <ringGeometry args={[0.48, 0.72, 28, 1, -Math.PI * 0.55, Math.PI * 1.1]} />
          <meshBasicMaterial color={color} transparent opacity={glowOpacity} side={THREE.DoubleSide} depthWrite={false} depthTest={false} blending={THREE.AdditiveBlending} />
        </mesh>
      </group>
    </group>
  );
}

function getMeleeSlashStyle(comboIndex: number) {
  if (comboIndex === 1) {
    return {
      samples: 6,
      trailSpread: 0.18,
      ribbonLength: 0.52,
      ribbonWidth: 0.05,
      ribbonOpacity: 0.32,
      coreLength: 0.3,
      coreWidth: 0.018,
      coreOpacity: 0.58,
      coreColor: '#ffffff',
      impactScale: 0.34,
      impactThickness: 0.032,
      impactOpacity: 0.72,
      glowOpacity: 0.2,
      waveScale: 0.3,
    } as const;
  }

  if (comboIndex >= 2) {
    return {
      samples: 7,
      trailSpread: 0.22,
      ribbonLength: 0.72,
      ribbonWidth: 0.075,
      ribbonOpacity: 0.4,
      coreLength: 0.4,
      coreWidth: 0.024,
      coreOpacity: 0.7,
      coreColor: '#f8fbff',
      impactScale: 0.5,
      impactThickness: 0.042,
      impactOpacity: 0.84,
      glowOpacity: 0.3,
      waveScale: 0.42,
    } as const;
  }

  return {
    samples: 5,
    trailSpread: 0.16,
    ribbonLength: 0.44,
    ribbonWidth: 0.045,
    ribbonOpacity: 0.28,
    coreLength: 0.24,
    coreWidth: 0.016,
    coreOpacity: 0.5,
    coreColor: '#f8fbff',
    impactScale: 0.28,
    impactThickness: 0.026,
    impactOpacity: 0.62,
    glowOpacity: 0.16,
    waveScale: 0.24,
  } as const;
}

function getSlashPoint(arc: MeleeArcState, progress: number, origin: [number, number, number]): [number, number, number] {
  const centerX = origin[0] + arc.hitOffset[0];
  const centerY = arc.hitOffset[1];
  const centerZ = origin[2] + arc.hitOffset[2];
  const sweepStart = -arc.hitAngle * 0.5 * arc.direction;
  const sweepEnd = arc.hitAngle * 0.5 * arc.direction;
  const angle = THREE.MathUtils.lerp(sweepStart, sweepEnd, progress);
  const lift = Math.sin(progress * Math.PI) * arc.verticalLift;
  const sweepRadius = Math.max(0.42, arc.hitRange - arc.radius * 0.1);
  const localPoint = rotateYawVector([Math.sin(angle) * sweepRadius, lift, -Math.cos(angle) * sweepRadius], arc.facingYaw);
  return [
    centerX + localPoint[0],
    centerY + localPoint[1],
    centerZ + localPoint[2],
  ];
}

function getSlashTangent(arc: MeleeArcState, progress: number, origin: [number, number, number]) {
  const before = getSlashPoint(arc, THREE.MathUtils.clamp(progress - 0.01, 0, 1), origin);
  const after = getSlashPoint(arc, THREE.MathUtils.clamp(progress + 0.01, 0, 1), origin);
  return { x: after[0] - before[0], y: after[1] - before[1] };
}

function formatVec(values: [number, number, number]) {
  return values.map((value) => value.toFixed(2)).join(', ');
}

function Weapon({ kind, accent, refObject }: { kind: WeaponKind; accent: string; refObject: React.RefObject<THREE.Group | null> }) {
  if (kind === 'bow') {
    return (
      <group ref={refObject} scale={[0.28, 0.28, 0.28]} rotation={[0.14, -0.08, 0]}>
        <mesh position={[0, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[0.42, 0.045, 14, 48, Math.PI * 1.18]} />
          <meshStandardMaterial color="#e7d7a6" emissive={accent} emissiveIntensity={0.08} roughness={0.54} metalness={0.08} />
        </mesh>
        <mesh position={[0, 0, 0.012]} scale={[0.024, 0.72, 0.024]}>
          <cylinderGeometry args={[1, 1, 1, 12]} />
          <meshStandardMaterial color="#f8fafc" emissive="#ffffff" emissiveIntensity={0.12} roughness={0.22} metalness={0.34} />
        </mesh>
        <mesh position={[0, 0.28, 0.018]} scale={[0.08, 0.12, 0.08]}>
          <capsuleGeometry args={[0.16, 0.16, 6, 10]} />
          <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.3} roughness={0.18} metalness={0.12} />
        </mesh>
        <mesh position={[0, -0.28, 0.018]} scale={[0.08, 0.12, 0.08]}>
          <capsuleGeometry args={[0.16, 0.16, 6, 10]} />
          <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.3} roughness={0.18} metalness={0.12} />
        </mesh>
        <mesh position={[0.1, -0.02, 0.04]} rotation={[0.18, 0, -0.38]} scale={[0.05, 0.24, 0.05]}>
          <cylinderGeometry args={[1, 1, 1, 10]} />
          <meshStandardMaterial color="#facc15" emissive="#713f12" emissiveIntensity={0.18} roughness={0.3} metalness={0.24} />
        </mesh>
      </group>
    );
  }

  if (kind === 'staff') {
    return (
      <group ref={refObject} scale={[0.3, 0.3, 0.3]} rotation={[0.18, 0.12, -0.08]}>
        <mesh position={[0, 0.02, 0]} scale={[0.055, 0.7, 0.055]}>
          <cylinderGeometry args={[1, 0.86, 1, 14]} />
          <meshStandardMaterial color="#e9d5ff" emissive={accent} emissiveIntensity={0.06} roughness={0.44} metalness={0.1} />
        </mesh>
        <mesh position={[0, 0.42, 0]} scale={[0.12, 0.12, 0.12]}>
          <sphereGeometry args={[1, 24, 16]} />
          <meshStandardMaterial color="#dbeafe" emissive={accent} emissiveIntensity={0.62} roughness={0.1} metalness={0.12} />
        </mesh>
        <mesh position={[0, 0.42, 0]} scale={[0.06, 0.06, 0.06]}>
          <sphereGeometry args={[1, 18, 12]} />
          <meshBasicMaterial color={accent} transparent opacity={0.54} depthWrite={false} />
        </mesh>
        <mesh position={[0.12, 0.28, 0]} rotation={[0, 0, 0.56]} scale={[0.03, 0.18, 0.03]}>
          <capsuleGeometry args={[0.42, 0.3, 4, 8]} />
          <meshStandardMaterial color="#c4b5fd" emissive={accent} emissiveIntensity={0.18} roughness={0.28} metalness={0.18} />
        </mesh>
        <mesh position={[-0.12, 0.28, 0]} rotation={[0, 0, -0.56]} scale={[0.03, 0.18, 0.03]}>
          <capsuleGeometry args={[0.42, 0.3, 4, 8]} />
          <meshStandardMaterial color="#c4b5fd" emissive={accent} emissiveIntensity={0.18} roughness={0.28} metalness={0.18} />
        </mesh>
        <mesh position={[0, -0.34, 0]} scale={[0.085, 0.085, 0.085]}>
          <sphereGeometry args={[1, 16, 12]} />
          <meshStandardMaterial color="#f8fafc" emissive={accent} emissiveIntensity={0.14} roughness={0.18} metalness={0.22} />
        </mesh>
      </group>
    );
  }

  return (
    <group ref={refObject}>
      <StylizedCoreSword accent={accent} />
    </group>
  );
}

function StylizedCoreSword({ accent }: { accent: string }) {
  return (
    <group position={[0, -0.04, 0]} rotation={[0.12, -0.16, -0.72]} scale={[0.82, 0.82, 0.82]}>
      <mesh position={[0, 0.2, 0]} scale={[0.11, 0.66, 0.045]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#f8fafc" emissive="#ffffff" emissiveIntensity={0.22} metalness={0.46} roughness={0.2} />
      </mesh>
      <mesh position={[0, 0.2, 0.018]} scale={[0.028, 0.54, 0.016]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.34} metalness={0.18} roughness={0.24} />
      </mesh>
      <mesh position={[0, -0.14, 0]} scale={[0.24, 0.05, 0.06]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#cbd5e1" emissive={accent} emissiveIntensity={0.12} metalness={0.38} roughness={0.32} />
      </mesh>
      <mesh position={[0, -0.3, 0]} scale={[0.07, 0.22, 0.05]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#f59e0b" emissive="#78350f" emissiveIntensity={0.18} metalness={0.12} roughness={0.56} />
      </mesh>
      <mesh position={[0, -0.45, 0]} scale={[0.09, 0.09, 0.09]}>
        <sphereGeometry args={[1, 16, 12]} />
        <meshStandardMaterial color="#fde68a" emissive={accent} emissiveIntensity={0.22} metalness={0.16} roughness={0.24} />
      </mesh>
    </group>
  );
}

function damp(current: number, target: number, smoothing: number, dt: number) {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-smoothing * dt));
}

function dampAngle(current: number, target: number, smoothing: number, dt: number) {
  return normalizeAngle(current + normalizeAngle(target - current) * (1 - Math.exp(-smoothing * dt)));
}

function normalizeAngle(angle: number) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function roundPoseValue(value: number) {
  return Number(value.toFixed(4));
}

function easeOutCubic(value: number) {
  return 1 - Math.pow(1 - value, 3);
}

const fallingBodies = [
  { id: 'drop-box-1', kind: 'box', position: [-7.4, 4.2, 3.8] as [number, number, number], halfExtents: [0.34, 0.34, 0.34] as [number, number, number], restitution: 0.28, color: '#38bdf8' },
  { id: 'drop-box-2', kind: 'box', position: [-7.0, 5.0, 4.3] as [number, number, number], halfExtents: [0.42, 0.24, 0.36] as [number, number, number], restitution: 0.18, color: '#a7f3d0' },
  { id: 'drop-ball-1', kind: 'sphere', position: [-6.7, 6.2, 3.9] as [number, number, number], radius: 0.32, restitution: 0.62, color: '#fbbf24' },
  { id: 'drop-ball-2', kind: 'sphere', position: [7.1, 4.8, -1.5] as [number, number, number], radius: 0.36, restitution: 0.48, color: '#f472b6' },
  { id: 'drop-box-3', kind: 'box', position: [7.4, 5.7, -0.8] as [number, number, number], halfExtents: [0.28, 0.52, 0.28] as [number, number, number], restitution: 0.2, color: '#c4b5fd' },
  { id: 'tower-1', kind: 'box', position: [3.2, 1.2, 6.4] as [number, number, number], halfExtents: [0.36, 0.36, 0.36] as [number, number, number], restitution: 0.12, color: '#67e8f9' },
  { id: 'tower-2', kind: 'box', position: [3.2, 2.0, 6.4] as [number, number, number], halfExtents: [0.36, 0.36, 0.36] as [number, number, number], restitution: 0.12, color: '#5eead4' },
  { id: 'tower-3', kind: 'box', position: [3.2, 2.8, 6.4] as [number, number, number], halfExtents: [0.36, 0.36, 0.36] as [number, number, number], restitution: 0.12, color: '#bef264' },
] as const;

const fallbackDeformable: NonNullable<GameEntity['deformable']> = {
  baseRadius: 0.75,
  minRadius: 0.34,
  effectiveRadius: 0.75,
  baseHeight: 1.42,
  height: 1.42,
  pressure: 0.72,
  stiffness: 0.92,
  damping: 0.78,
  smoothing: 16,
  volumePreservation: 0.84,
  maxCompression: 0.42,
  groundSquash: 0,
  wallCompression: 0,
  lateralCompression: [0, 0],
  squeeze: 0,
  contactNormal: [0, 0, 0],
};

const fallbackMotion: SlimeMotionState = {
  position: [0, 0, 0],
  velocity: [0, 0, 0],
  grounded: true,
  squash: 1,
  stretch: 1,
  action: 'idle',
  actionTimer: 0,
};

function ProjectileLayer() {
  const projectiles = useConfiguratorStore((state) => selectProjectiles(state));
  return (
    <>
      {projectiles.map((entity) => (
        <mesh key={entity.identity.id} position={entity.transform.position} rotation={[Math.PI / 2, 0, 0]}>
          {entity.projectile.kind === 'arrow' ? <coneGeometry args={[0.08, 0.6, 12]} /> : <sphereGeometry args={[0.18, 24, 16]} />}
          <meshStandardMaterial
            color={entity.projectile.kind === 'arrow' ? '#f7c35c' : '#67e8f9'}
            emissive={entity.projectile.kind === 'arrow' ? '#5a3710' : '#155e75'}
            emissiveIntensity={0.35}
          />
        </mesh>
      ))}
    </>
  );
}
