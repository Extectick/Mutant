import { useRef, useState } from 'react';
import JSZip from 'jszip';
import { toBlob, toPng } from 'html-to-image';
import { TopBar } from '../components/layout/TopBar';
import { WorkspaceShell, type WorkspaceApi } from '../workspace/WorkspaceShell';
import type { WorkspacePreset } from '../workspace/workspaceTypes';
import { applyConfiguratorSnapshot, getConfiguratorSnapshot, selectSelectedCharacter, useConfiguratorStore } from '../store/useConfiguratorStore';
import { classOrder } from '../game/classes';
import { initialMotion } from '../game/movement';
import type { SlimeClassId } from '../game/types';

export function App() {
  const workspaceRef = useRef<WorkspaceApi | null>(null);
  const [preset, setPreset] = useState<WorkspacePreset>('default');
  const [layoutSaveStatus, setLayoutSaveStatus] = useState<'idle' | 'saved' | 'error'>('idle');
  const setWorkspacePreset = useConfiguratorStore((state) => state.setWorkspacePreset);
  const setAiScreenshotStatus = useConfiguratorStore((state) => state.setAiScreenshotStatus);
  const setAiScreenshotLabel = useConfiguratorStore((state) => state.setAiScreenshotLabel);
  const setAiScreenshotNote = useConfiguratorStore((state) => state.setAiScreenshotNote);
  const selectedClassId = useConfiguratorStore((state) => selectSelectedCharacter(state)?.character?.classId ?? 'archer');
  const isPopoutWindow = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('gl-window');

  const loadPreset = (nextPreset: WorkspacePreset) => {
    setPreset(nextPreset);
    setWorkspacePreset(nextPreset);
    workspaceRef.current?.loadPreset(nextPreset);
  };

  const saveLayout = () => {
    const saved = workspaceRef.current?.saveLayout() ?? false;
    setLayoutSaveStatus(saved ? 'saved' : 'error');
    window.setTimeout(() => setLayoutSaveStatus('idle'), saved ? 1400 : 2200);
  };

  const captureAiScreenshot = async () => {
    setAiScreenshotStatus('preparing');
    setAiScreenshotLabel(`${selectedClassId}/manual`);
    setAiScreenshotNote('single manual screenshot');
    loadPreset('ai_screenshot');
    await waitForPaint(280);
    const target = document.getElementById('ai-screenshot-target');
    if (!target) {
      setAiScreenshotStatus('error');
      return;
    }

    try {
      setAiScreenshotStatus('capturing');
      const dataUrl = await toPng(target, {
        cacheBust: true,
        pixelRatio: Math.max(1.5, window.devicePixelRatio || 1),
        backgroundColor: '#0a1018',
      });
      downloadImage(`mutant-ai-shot-${selectedClassId}-${timestampForFilename()}.png`, dataUrl);
      setAiScreenshotStatus('saved');
      window.setTimeout(() => {
        setAiScreenshotStatus('idle');
        setAiScreenshotLabel('');
        setAiScreenshotNote('');
      }, 1600);
    } catch {
      setAiScreenshotStatus('error');
      window.setTimeout(() => {
        setAiScreenshotStatus('idle');
        setAiScreenshotLabel('');
        setAiScreenshotNote('');
      }, 2200);
    }
  };

  const captureAiBatch = async () => {
    await captureBatch('animation');
  };

  const captureQaBatch = async () => {
    await captureBatch('qa');
  };

  const captureBatch = async (profile: CaptureProfile) => {
    const snapshot = getConfiguratorSnapshot();
    const previousPreset = preset;
    const target = () => document.getElementById('ai-screenshot-target');
    const zip = new JSZip();
    const manifest: Array<{ file: string; classId: SlimeClassId; scenario: CaptureScenario; note: string }> = [];
    const cases = getCaptureCases(profile);

    try {
      setAiScreenshotStatus('preparing');
      loadPreset('ai_screenshot');
      await waitForPaint(320);

      for (const classId of classOrder) {
        for (const testCase of cases) {
          setAiScreenshotLabel(`${profile}/${classId}/${testCase.scenario}`);
          setAiScreenshotNote(testCase.note);
          applyCaptureScenario(classId, testCase.scenario);
          await waitForPaint(260);
          const node = target();
          if (!node) throw new Error('Screenshot target missing');
          setAiScreenshotStatus('capturing');
          const blob = await toBlob(node, {
            cacheBust: true,
            pixelRatio: Math.max(1.5, window.devicePixelRatio || 1),
            backgroundColor: '#0a1018',
          });
          if (!blob) throw new Error(`Blob capture failed for ${classId}/${testCase.scenario}`);
          const file = `mutant-${profile}-shot-${classId}-${testCase.scenario}.png`;
          zip.file(file, blob);
          manifest.push({ file, classId, scenario: testCase.scenario, note: testCase.note });
        }
      }

      zip.file('manifest.json', JSON.stringify({
        createdAt: new Date().toISOString(),
        preset: 'ai_screenshot',
        profile,
        scenarios: cases.map((item) => item.scenario),
        files: manifest,
      }, null, 2));

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(`mutant-${profile}-batch-${timestampForFilename()}.zip`, zipBlob);
      setAiScreenshotStatus('saved');
    } catch {
      setAiScreenshotStatus('error');
    } finally {
      applyConfiguratorSnapshot(snapshot);
      setPreset(previousPreset);
      workspaceRef.current?.loadPreset(previousPreset);
      window.setTimeout(() => {
        setAiScreenshotStatus('idle');
        setAiScreenshotLabel('');
        setAiScreenshotNote('');
      }, 1800);
    }
  };

  return (
    <div className="flex h-screen min-h-screen flex-col overflow-hidden bg-slate-950 text-slate-100">
      {!isPopoutWindow && (
        <TopBar
          workspacePreset={preset}
          onWorkspacePresetChange={loadPreset}
          onSaveLayout={saveLayout}
          onResetLayout={() => workspaceRef.current?.resetLayout()}
          onRestorePanels={() => workspaceRef.current?.restoreClosedPanels()}
          onClosePopouts={() => workspaceRef.current?.closePopouts()}
          onCaptureAiScreenshot={() => void captureAiScreenshot()}
          onCaptureAiBatch={() => void captureAiBatch()}
          onCaptureQaBatch={() => void captureQaBatch()}
          layoutSaveStatus={layoutSaveStatus}
        />
      )}
      <WorkspaceShell ref={workspaceRef} />
    </div>
  );
}

type CaptureScenario =
  | 'idle'
  | 'move'
  | 'attack'
  | 'hurt'
  | 'jump'
  | 'baseline_idle'
  | 'move_drift'
  | 'attack_first_frame'
  | 'attack_contact'
  | 'hurt_containment'
  | 'jump_peak';
type CaptureProfile = 'animation' | 'qa';
type CaptureCase = {
  scenario: CaptureScenario;
  note: string;
};

function getCaptureCases(profile: CaptureProfile): readonly CaptureCase[] {
  if (profile === 'qa') {
    return [
      { scenario: 'baseline_idle', note: 'baseline silhouette, weapon containment, HUD readability' },
      { scenario: 'move_drift', note: 'diagonal motion drift, internal weapon stability, floor contact' },
      { scenario: 'attack_first_frame', note: 'first visible attack frame; check spawn alignment and pose framing' },
      { scenario: 'attack_contact', note: 'contact frame; check projectile/dummy overlap or melee hitbox edge coverage' },
      { scenario: 'hurt_containment', note: 'hurt recoil; check weapon remains inside slime and body stays readable' },
      { scenario: 'jump_peak', note: 'airborne peak; check camera framing and vertical containment' },
    ] as const;
  }
  return [
    { scenario: 'idle', note: 'neutral pose reference' },
    { scenario: 'move', note: 'locomotion reference' },
    { scenario: 'attack', note: 'attack reference' },
    { scenario: 'hurt', note: 'hurt reference' },
    { scenario: 'jump', note: 'jump reference' },
  ] as const;
}

function applyCaptureScenario(classId: SlimeClassId, scenario: CaptureScenario) {
  const state = useConfiguratorStore.getState();
  const attack = scenario === 'attack' || scenario === 'attack_first_frame' || scenario === 'attack_contact';
  const hurt = scenario === 'hurt' || scenario === 'hurt_containment';
  const jump = scenario === 'jump' || scenario === 'jump_peak';
  const moving = scenario === 'move' || scenario === 'move_drift';
  const isWarrior = classId === 'warrior';
  const contactScenario = scenario === 'attack_contact';
  const firstFrameScenario = scenario === 'attack_first_frame';
  const baselineIdle = scenario === 'baseline_idle';

  const moveMotion = {
    ...initialMotion,
    velocity: scenario === 'move_drift' ? [1.25, 0, -1.95] as [number, number, number] : [0, 0, -1.9] as [number, number, number],
    action: 'move' as const,
    actionTimer: 0.18,
    squash: 0.95,
    stretch: 1.03,
  };
  const attackMotion = {
    ...initialMotion,
    action: 'attack' as const,
    actionTimer: isWarrior ? (contactScenario ? 0.22 : 0.34) : (firstFrameScenario ? 0.22 : 0.16),
    squash: 0.9,
    stretch: 1.08,
  };
  const jumpMotion = {
    ...initialMotion,
    position: [0, scenario === 'jump_peak' ? 1.18 : 0.86, 0] as [number, number, number],
    velocity: [0, scenario === 'jump_peak' ? 0.6 : 3.2, -1.2] as [number, number, number],
    grounded: false,
    action: 'jump' as const,
    actionTimer: 0.22,
    squash: 0.96,
    stretch: 1.2,
  };
  const hurtMotion = {
    ...initialMotion,
    position: [0, 0.22, 0.18] as [number, number, number],
    velocity: [0.35, 2.2, 2.6] as [number, number, number],
    grounded: false,
    action: 'hurt' as const,
    actionTimer: 0.42,
    squash: 0.8,
    stretch: 1.14,
  };
  const dummyPosition: [number, number, number] =
    contactScenario && isWarrior
      ? [0.52, 0, -2.08]
      : baselineIdle
        ? [0, 0, -2.85]
        : [0, 0, -2.85];
  const projectilePosition: [number, number, number] =
    contactScenario
      ? [0, 0.85, -2.32]
      : firstFrameScenario
        ? [0, 0.85, -1.02]
        : [0, 0.85, -1.05];
  const projectileVelocity: [number, number, number] =
    contactScenario ? [0, 0, -2.2] : [0, 0, -6.5];

  state.setCaptureRuntime({
    classId,
    motion: moving ? moveMotion : attack ? attackMotion : hurt ? hurtMotion : jump ? jumpMotion : initialMotion,
    projectiles: attack && !isWarrior
      ? [{
          kind: classId === 'archer' ? 'arrow' : 'magic_orb',
          position: projectilePosition,
          velocity: projectileVelocity,
          life: 1.1,
        }]
      : [],
    meleeArcs: attack && isWarrior
      ? [{
          life: 0.18,
          duration: 0.34,
          comboIndex: 0,
          facingYaw: 0,
          direction: -1,
          radius: 0.92,
          verticalLift: 0.2,
          forwardOffset: -1.05,
          hitOffset: [-0.18, 0.78, -0.58],
          hitAngle: Math.PI * 0.52,
          hitRange: 2.05,
        }]
      : [],
    activeMeleeAttack: attack && isWarrior
      ? {
          comboIndex: 0,
          label: contactScenario ? 'Edge Contact' : 'Combo 1',
          elapsed: contactScenario ? 0.24 : 0.18,
          duration: 0.54,
          hitStart: 0.16,
          hitEnd: 0.29,
          chainStart: 0.22,
          queued: false,
          hitApplied: contactScenario,
          direction: -1,
          bodyTilt: 0.24,
          impactScale: 0.98,
          hitbox: {
            active: true,
            range: 2.05,
            angle: Math.PI * 0.52,
            radius: 0.62,
            offset: [-0.18, 0.78, -0.58],
            facingYaw: 0,
          },
        }
      : undefined,
    comboRestartTimer: 0,
    dummy: {
      position: dummyPosition,
      health: 260 - (contactScenario && isWarrior ? 18 : 0),
      hitFlash: hurt || (contactScenario && isWarrior) ? 1 : 0,
      lastDamage: hurt || (contactScenario && isWarrior) ? 18 : 0,
    },
  });
  useConfiguratorStore.setState({ showCombatDebug: true });
}

function timestampForFilename() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function downloadImage(filename: string, dataUrl: string) {
  const anchor = document.createElement('a');
  anchor.href = dataUrl;
  anchor.download = filename;
  anchor.click();
}

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function waitForPaint(delayMs: number) {
  await new Promise((resolve) => window.setTimeout(resolve, delayMs));
  await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
}
