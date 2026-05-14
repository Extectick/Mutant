import type React from 'react';
import { Activity, ArrowUp, Axis3d, CircleDot, Crosshair, Eye, Flame, Rotate3D, RotateCcw, Save, Shield, Sparkles, SquareMousePointer, Swords, Wand2 } from 'lucide-react';
import { classOrder, slimeClasses } from '../game/classes';
import { characterModelDefinitions, characterModelOrder } from '../game/models';
import { weaponDefinitions } from '../game/weapons';
import type { SlimeClassId, SlimeStats, WeaponKind, WeaponPose } from '../game/types';
import { ConfiguratorScene } from '../three/ConfiguratorScene';
import { selectSelectedCharacter, selectTrainingDummy, useConfiguratorStore } from '../store/useConfiguratorStore';
import { Button } from '../components/ui/Button';
import { weaponKinds } from '../game/weaponTuning';

const statLabels: Record<keyof SlimeStats, string> = {
  health: 'Health',
  speed: 'Speed',
  defense: 'Defense',
  physicalDamage: 'Physical DMG',
  magicDamage: 'Magic DMG',
  attackRange: 'Range',
};

export function PanelScroll({ children }: { children: React.ReactNode }) {
  return <div className="h-full min-h-0 overflow-auto p-3">{children}</div>;
}

export function CharacterPreviewPanel() {
  return (
    <div id="ai-screenshot-target" className="h-full min-h-0">
      <ConfiguratorScene />
    </div>
  );
}

export function ClassSelectorPanel() {
  const selectedClassId = useConfiguratorStore((state) => selectSelectedCharacter(state)?.character?.classId ?? 'archer');
  const selectClass = useConfiguratorStore((state) => state.selectClass);

  return (
    <section className="space-y-3">
      <h2 className="panel-title">Character Classes</h2>
      <div className="space-y-2">
        {classOrder.map((classId) => {
          const definition = slimeClasses[classId];
          return (
            <button
              key={classId}
              className={`w-full rounded border p-3 text-left transition ${
                selectedClassId === classId ? 'border-cyan-300/60 bg-cyan-300/12' : 'border-slate-700 bg-slate-900/70 hover:border-cyan-300/45'
              }`}
              onClick={() => selectClass(classId)}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-50">{definition.name}</span>
                <WeaponIcon weapon={definition.weapon} className="size-4 text-cyan-200" />
              </div>
              <p className="mt-2 text-xs leading-5 text-slate-400">{definition.attackDescription}</p>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function CharacterDetailsPanel() {
  return (
    <section className="space-y-5">
      <ClassSelectorPanel />
      <ModelSelectorPanel />
      <WeaponPreviewPanel />
      <StatsTablePanel />
    </section>
  );
}

export function ModelSelectorPanel() {
  const selectedModelId = useConfiguratorStore((state) => selectSelectedCharacter(state)?.character?.modelId ?? 'slime');
  const selectModel = useConfiguratorStore((state) => state.selectModel);
  return (
    <section className="space-y-3">
      <h2 className="panel-title">Character Model</h2>
      <div className="grid grid-cols-2 gap-2">
        {characterModelOrder.map((modelId) => {
          const definition = characterModelDefinitions[modelId];
          return (
            <Button key={modelId} variant={selectedModelId === modelId ? 'primary' : 'secondary'} onClick={() => selectModel(modelId)}>
              {definition.name}
            </Button>
          );
        })}
      </div>
    </section>
  );
}

export function WeaponPreviewPanel() {
  const selectedWeapon = useConfiguratorStore((state) => selectSelectedCharacter(state)?.equipment?.mainHandWeaponId ?? 'bow');
  const equipWeapon = useConfiguratorStore((state) => state.equipWeapon);
  const definition = weaponDefinitions[selectedWeapon];
  return (
    <section className="space-y-4">
      <h2 className="panel-title">Weapon</h2>
      <div className="grid grid-cols-3 gap-2">
        {weaponKinds.map((weapon) => (
          <Button
            key={weapon}
            icon={<WeaponIcon weapon={weapon} className="size-4" />}
            variant={selectedWeapon === weapon ? 'primary' : 'secondary'}
            onClick={() => equipWeapon(weapon)}
          >
            {weaponLabel[weapon]}
          </Button>
        ))}
      </div>
      <div className="rounded border border-slate-700 bg-slate-900/70 p-4">
        <div className="flex items-center gap-3">
          <WeaponIcon weapon={definition.kind} className="size-8 text-cyan-200" />
          <div>
            <p className="text-lg font-semibold capitalize text-slate-50">{definition.name}</p>
            <p className="text-sm text-slate-400">{definition.attackName}</p>
          </div>
        </div>
        <p className="mt-4 text-sm leading-6 text-slate-300">{definition.attackDescription}</p>
      </div>
    </section>
  );
}

export function StatsTablePanel() {
  const stats = useConfiguratorStore((state) => selectSelectedCharacter(state)?.stats ?? slimeClasses.archer.stats);
  return (
    <section className="space-y-3">
      <h2 className="panel-title">Stats Table</h2>
      <div className="space-y-2">
        {(Object.entries(stats) as Array<[keyof SlimeStats, number]>).map(([key, value]) => (
          <div key={key} className="grid grid-cols-[1fr_auto] items-center gap-3 rounded border border-slate-800 bg-slate-950/70 px-3 py-2 text-sm">
            <span className="text-slate-300">{statLabels[key]}</span>
            <span className="font-mono text-cyan-100">{value}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function MovementTestPanel() {
  const triggerMoveTest = useConfiguratorStore((state) => state.triggerMoveTest);
  const triggerJumpTest = useConfiguratorStore((state) => state.triggerJumpTest);
  const triggerHurtTest = useConfiguratorStore((state) => state.triggerHurtTest);
  const motion = useConfiguratorStore((state) => selectSelectedCharacter(state)?.motion ?? null);
  return (
    <section className="space-y-3">
      <h2 className="panel-title">Movement System</h2>
      <div className="grid grid-cols-3 gap-2">
        <Button icon={<Activity className="size-4" />} onClick={triggerMoveTest}>Hop Test</Button>
        <Button icon={<ArrowUp className="size-4" />} onClick={triggerJumpTest}>Jump</Button>
        <Button icon={<Flame className="size-4" />} onClick={triggerHurtTest}>Hurt</Button>
      </div>
      <div className="rounded border border-slate-700 bg-slate-950/70 p-3 font-mono text-xs text-slate-300">
        <p>WASD movement</p>
        <p>Space jump</p>
        <p>Action: {motion?.action ?? 'idle'}</p>
        <p>Position: {(motion?.position ?? [0, 0, 0]).map((value) => value.toFixed(2)).join(', ')}</p>
        <p>Horizontal speed: {motion ? Math.hypot(motion.velocity[0], motion.velocity[2]).toFixed(2) : '0.00'}</p>
        <p>Grounded: {String(motion?.grounded ?? true)}</p>
      </div>
    </section>
  );
}

export function CombatTestPanel() {
  const selectedClassId = useConfiguratorStore((state) => selectSelectedCharacter(state)?.character?.classId ?? 'archer');
  const selectedWeapon = useConfiguratorStore((state) => selectSelectedCharacter(state)?.equipment?.mainHandWeaponId ?? 'bow');
  const triggerAttack = useConfiguratorStore((state) => state.triggerAttack);
  const activeMeleeAttack = useConfiguratorStore((state) => selectSelectedCharacter(state)?.combat?.activeMeleeAttack ?? null);
  const dummy = useConfiguratorStore((state) => selectTrainingDummy(state)?.health ?? null);
  const showCombatDebug = useConfiguratorStore((state) => state.showCombatDebug);
  const toggleCombatDebug = useConfiguratorStore((state) => state.toggleCombatDebug);
  const resetDummy = useConfiguratorStore((state) => state.resetDummy);
  const definition = weaponDefinitions[selectedWeapon];
  return (
    <section className="space-y-3">
      <h2 className="panel-title">Combat System</h2>
      <Button icon={<Flame className="size-4" />} variant="primary" className="w-full" onClick={triggerAttack}>
        Test {definition.attackName}
      </Button>
      <div className="grid grid-cols-2 gap-2">
        <Button icon={<Eye className="size-4" />} variant={showCombatDebug ? 'primary' : 'secondary'} onClick={toggleCombatDebug}>
          {showCombatDebug ? 'Hide Debug' : 'Show Debug'}
        </Button>
        <Button icon={<RotateCcw className="size-4" />} onClick={resetDummy}>Reset Dummy</Button>
      </div>
      <div className="rounded border border-slate-700 bg-slate-950/70 p-3 text-sm leading-6 text-slate-300">
        {definition.attack.type === 'melee'
          ? 'Three-step grounded combo. Blue shows design range, rose shows active hitbox, white line shows exact dummy distance.'
          : `Spawns a ${definition.attack.projectileKind === 'arrow' ? 'physical arrow' : 'magic orb'} projectile.`}
      </div>
      <div className="rounded border border-slate-700 bg-slate-950/70 p-3 font-mono text-xs text-slate-300">
        <p>Class: {selectedClassId}</p>
        <p>Dummy HP: {dummy?.current ?? 0}/{dummy?.max ?? 0}</p>
        <p>Melee step: {activeMeleeAttack ? `${activeMeleeAttack.comboIndex + 1} - ${activeMeleeAttack.label}` : 'idle'}</p>
        <p>Queued: {activeMeleeAttack ? String(activeMeleeAttack.queued) : 'false'}</p>
      </div>
    </section>
  );
}

export function PlaytestControlsPanel() {
  return (
    <section className="space-y-5">
      <MovementTestPanel />
      <CombatTestPanel />
    </section>
  );
}

export function WeaponTuningPanel() {
  const tuning = useConfiguratorStore((state) => state.weaponTuning);
  const editing = useConfiguratorStore((state) => state.weaponEditing);
  const saveState = useConfiguratorStore((state) => state.weaponTuningSave);
  const setPoseValue = useConfiguratorStore((state) => state.setWeaponPoseValue);
  const setPreviewMode = useConfiguratorStore((state) => state.setWeaponPreviewMode);
  const resetTuning = useConfiguratorStore((state) => state.resetWeaponTuning);
  const beginEditing = useConfiguratorStore((state) => state.beginWeaponEditing);
  const endEditing = useConfiguratorStore((state) => state.endWeaponEditing);
  const setEditMode = useConfiguratorStore((state) => state.setWeaponEditMode);
  const saveDefaults = useConfiguratorStore((state) => state.saveWeaponTuningDefaults);
  const equipWeapon = useConfiguratorStore((state) => state.equipWeapon);
  const selectedWeapon = useConfiguratorStore((state) => selectSelectedCharacter(state)?.equipment?.mainHandWeaponId ?? 'bow');
  const poseSet = tuning.weapons[selectedWeapon];

  const testSwing = () => {
    useConfiguratorStore.getState().equipWeapon('sword');
    window.setTimeout(() => useConfiguratorStore.getState().triggerAttack(), 0);
  };
  const selectWeaponForTuning = (weapon: WeaponKind) => {
    equipWeapon(weapon);
    if (editing.active) {
      beginEditing(weapon, editing.poseKey);
      return;
    }
  };

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="panel-title">Weapon Tuning</h2>
        <Button icon={<RotateCcw className="size-4" />} onClick={resetTuning}>Reset</Button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {weaponKinds.map((weapon) => (
          <Button
            key={weapon}
            icon={<WeaponIcon weapon={weapon} className="size-4" />}
            variant={selectedWeapon === weapon ? 'primary' : 'secondary'}
            onClick={() => selectWeaponForTuning(weapon)}
          >
            {weaponLabel[weapon]}
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Button variant={tuning.previewMode === 'auto' ? 'primary' : 'secondary'} onClick={() => setPreviewMode('auto')}>Auto</Button>
        <Button icon={<Eye className="size-4" />} variant={tuning.previewMode === 'default' ? 'primary' : 'secondary'} onClick={() => setPreviewMode('default')}>
          Default
        </Button>
        <Button icon={<Eye className="size-4" />} variant={tuning.previewMode === 'attack' ? 'primary' : 'secondary'} onClick={() => setPreviewMode('attack')}>
          Attack
        </Button>
      </div>
      <Button icon={<Flame className="size-4" />} variant="primary" className="w-full" onClick={testSwing}>
        Test Warrior Swing
      </Button>
      {editing.active && (
        <div className="space-y-2 rounded border border-cyan-300/40 bg-cyan-300/10 p-3">
          <div className="grid grid-cols-3 gap-2">
            <Button icon={<Axis3d className="size-4" />} variant={editing.mode === 'translate' ? 'primary' : 'secondary'} onClick={() => setEditMode('translate')}>
              Move
            </Button>
            <Button icon={<Rotate3D className="size-4" />} variant={editing.mode === 'rotate' ? 'primary' : 'secondary'} onClick={() => setEditMode('rotate')}>
              Rotate
            </Button>
            <Button variant="ghost" onClick={endEditing}>Stop</Button>
          </div>
          <p className="text-xs text-cyan-100">
            Editing {weaponLabel[editing.weaponKind]} {editing.poseKey === 'defaultPose' ? 'Default' : 'Attack'}
          </p>
        </div>
      )}
      <PoseEditor
        title="Default pose"
        weaponKind={selectedWeapon}
        poseKey="defaultPose"
        pose={poseSet.defaultPose}
        isEditing={editing.active && editing.weaponKind === selectedWeapon && editing.poseKey === 'defaultPose'}
        onBeginEdit={beginEditing}
        onChange={setPoseValue}
      />
      <PoseEditor
        title="Attack pose"
        weaponKind={selectedWeapon}
        poseKey="attackPose"
        pose={poseSet.attackPose}
        isEditing={editing.active && editing.weaponKind === selectedWeapon && editing.poseKey === 'attackPose'}
        onBeginEdit={beginEditing}
        onChange={setPoseValue}
      />
      <Button icon={<Save className="size-4" />} variant="primary" className="w-full" disabled={saveState.status === 'saving'} onClick={() => void saveDefaults()}>
        {saveState.status === 'saving' ? 'Saving...' : 'Save to files'}
      </Button>
      {saveState.message && (
        <p className={`rounded border px-3 py-2 text-xs ${saveState.status === 'error' ? 'border-rose-400/40 bg-rose-500/10 text-rose-100' : 'border-cyan-300/40 bg-cyan-300/10 text-cyan-100'}`}>
          {saveState.message}
        </p>
      )}
      <div className="rounded border border-slate-700 bg-slate-950/70 p-3 text-xs leading-5 text-slate-400">
        Coordinates are relative to the slime body. Rotation uses radians. Scene gizmos edit position and rotation; scale stays numeric-only.
      </div>
    </section>
  );
}

function PoseEditor({
  title,
  weaponKind,
  poseKey,
  pose,
  isEditing,
  onBeginEdit,
  onChange,
}: {
  title: string;
  weaponKind: WeaponKind;
  poseKey: 'defaultPose' | 'attackPose';
  pose: WeaponPose;
  isEditing: boolean;
  onBeginEdit: (weaponKind: WeaponKind, poseKey: 'defaultPose' | 'attackPose') => void;
  onChange: (weaponKind: WeaponKind, poseKey: 'defaultPose' | 'attackPose', transformKey: keyof WeaponPose, axis: 0 | 1 | 2, value: number) => void;
}) {
  return (
    <div className="space-y-3 rounded border border-slate-700 bg-slate-900/70 p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-cyan-100">{title}</h3>
        <Button
          icon={<SquareMousePointer className="size-4" />}
          variant={isEditing ? 'primary' : 'secondary'}
          onClick={() => onBeginEdit(weaponKind, poseKey)}
        >
          Start Editing
        </Button>
      </div>
      <VectorInput label="Position" values={pose.position} step={0.01} onChange={(axis, value) => onChange(weaponKind, poseKey, 'position', axis, value)} />
      <VectorInput label="Rotation" values={pose.rotation} step={0.01} onChange={(axis, value) => onChange(weaponKind, poseKey, 'rotation', axis, value)} />
      <VectorInput label="Scale" values={pose.scale} step={0.01} onChange={(axis, value) => onChange(weaponKind, poseKey, 'scale', axis, value)} />
    </div>
  );
}

function VectorInput({
  label,
  values,
  step,
  onChange,
}: {
  label: string;
  values: [number, number, number];
  step: number;
  onChange: (axis: 0 | 1 | 2, value: number) => void;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-xs uppercase text-slate-500">{label}</span>
      <div className="grid grid-cols-3 gap-2">
        {(['X', 'Y', 'Z'] as const).map((axisLabel, index) => (
          <input
            key={axisLabel}
            className="min-w-0 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-cyan-100 outline-none transition focus:border-cyan-300"
            type="number"
            step={step}
            value={formatNumber(values[index])}
            aria-label={`${label} ${axisLabel}`}
            onChange={(event) => onChange(index as 0 | 1 | 2, Number(event.target.value))}
          />
        ))}
      </div>
    </label>
  );
}

function formatNumber(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
}

export function EventLogPanel() {
  const log = useConfiguratorStore((state) => state.log);
  return (
    <section className="space-y-3">
      <h2 className="panel-title">Dev Log</h2>
      <div className="rounded border border-slate-700 bg-slate-950/70 p-3">
        <div className="mb-2 font-mono text-[11px] text-slate-500">Newest first. Short machine-readable entries.</div>
        <div className="space-y-1 font-mono text-xs text-slate-300">
          {log.map((entry, index) => (
            <p key={`${entry}-${index}`} className="break-all">
              <span className="mr-2 text-slate-500">{String(index + 1).padStart(2, '0')}</span>
              {entry}
            </p>
          ))}
        </div>
      </div>
    </section>
  );
}

export function DebugPanel() {
  const debugMode = useConfiguratorStore((state) => state.debugMode);
  const toggleDebug = useConfiguratorStore((state) => state.toggleDebug);
  const selected = useConfiguratorStore((state) => selectSelectedCharacter(state));
  const projectiles = useConfiguratorStore((state) => state.gameWorld.world.with('projectile').entities.length);
  const meleeArcs = useConfiguratorStore((state) => state.gameWorld.world.with('meleeArc').entities.length);
  const dummyEntity = useConfiguratorStore((state) => selectTrainingDummy(state));
  const showCombatDebug = useConfiguratorStore((state) => state.showCombatDebug);
  const aiScreenshotStatus = useConfiguratorStore((state) => state.aiScreenshotStatus);
  const aiScreenshotLabel = useConfiguratorStore((state) => state.aiScreenshotLabel);
  const selectedClassId = selected?.character?.classId ?? 'archer';
  const motion = selected?.motion ?? slimeDefaultMotion;
  const activeMeleeAttack = selected?.combat?.activeMeleeAttack ?? null;
  const comboRestartTimer = selected?.combat?.comboRestartTimer ?? 0;
  const dummy = dummyEntity?.health;
  const dummyPosition = dummyEntity?.transform?.position ?? [0, 0, -2.85];
  const horizontalSpeed = Math.hypot(motion.velocity[0], motion.velocity[2]);
  const dummyDistance = Math.hypot(dummyPosition[0] - motion.position[0], dummyPosition[2] - motion.position[2]);
  const digest = {
    class: selectedClassId,
    action: motion.action,
    grounded: motion.grounded,
    position: motion.position.map((value) => value.toFixed(2)),
    velocity: motion.velocity.map((value) => value.toFixed(2)),
    horizontalSpeed: horizontalSpeed.toFixed(2),
    projectiles,
    meleeArcs,
    comboRestartTimer: comboRestartTimer.toFixed(2),
    melee: activeMeleeAttack
      ? {
          step: activeMeleeAttack.comboIndex + 1,
          label: activeMeleeAttack.label,
          elapsed: activeMeleeAttack.elapsed.toFixed(2),
          duration: activeMeleeAttack.duration.toFixed(2),
          queued: activeMeleeAttack.queued,
          hitbox: activeMeleeAttack.hitbox.active,
        }
      : null,
    dummy: {
      hp: `${dummy?.current ?? 0}/${dummy?.max ?? 0}`,
      distance: dummyDistance.toFixed(2),
      hitFlash: (dummy?.hitFlash ?? 0).toFixed(2),
      lastDamage: dummy?.lastDamage ?? 0,
    },
    showCombatDebug,
    aiScreenshotStatus,
    aiScreenshotLabel,
  };
  const snapshot = {
    selectedClassId,
    motion,
    projectiles,
    meleeArcs,
    activeMeleeAttack,
    comboRestartTimer,
    dummy: dummyEntity,
    showCombatDebug,
  };

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="panel-title">Debug</h2>
        <Button variant={debugMode ? 'primary' : 'secondary'} onClick={toggleDebug}>{debugMode ? 'On' : 'Off'}</Button>
      </div>
      <pre className="overflow-auto rounded border border-slate-700 bg-slate-950 p-3 text-xs text-cyan-100">{JSON.stringify(digest, null, 2)}</pre>
      <details className="rounded border border-slate-700 bg-slate-950/70 p-3 text-xs text-slate-300">
        <summary className="cursor-pointer font-medium text-slate-100">Full snapshot</summary>
        <pre className="mt-3 max-h-[36rem] overflow-auto text-cyan-100">{JSON.stringify(snapshot, null, 2)}</pre>
      </details>
    </section>
  );
}

export function DiagnosticsPanel() {
  return (
    <section className="space-y-5">
      <EventLogPanel />
      <DebugPanel />
    </section>
  );
}

function WeaponIcon({ weapon, className }: { weapon: WeaponKind; className?: string }) {
  if (weapon === 'bow') return <Crosshair className={className} />;
  if (weapon === 'staff') return <Wand2 className={className} />;
  return <Swords className={className} />;
}

const weaponLabel: Record<WeaponKind, string> = {
  bow: 'Bow',
  staff: 'Staff',
  sword: 'Sword',
};

const slimeDefaultMotion = {
  position: [0, 0, 0],
  velocity: [0, 0, 0],
  grounded: true,
  squash: 1,
  stretch: 1,
  action: 'idle',
  actionTimer: 0,
} as const;

export function ClassBadge({ classId }: { classId: SlimeClassId }) {
  const definition = slimeClasses[classId];
  const icon = classId === 'mage' ? <Sparkles className="size-4" /> : classId === 'warrior' ? <Shield className="size-4" /> : <CircleDot className="size-4" />;
  return (
    <span className="inline-flex items-center gap-2 rounded border border-cyan-300/40 px-2 py-1 text-xs uppercase text-cyan-100">
      {icon}
      {definition.name}
    </span>
  );
}
