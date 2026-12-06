import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Cpu,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Square,
  Target
} from 'lucide-react';
import { MISSIONS, MissionDefinition, MissionObjective } from './levels/missions';
import { S71200Engine } from './plc/engine';
import { PhysicalInputs, PhysicalOutputs, PlcMode, PlcProgram } from './plc/types';
import { CameraPreset, FactoryScene } from './scene/FactoryScene';
import { PlcEditor } from './components/PlcEditor';
import { WatchTable } from './components/WatchTable';
import { MissionPanel } from './components/MissionPanel';

type WorkspaceTab = 'mission' | 'editor' | 'watch';

export const App: React.FC = () => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<FactoryScene | null>(null);
  const engineRef = useRef<S71200Engine>(new S71200Engine());

  const [activeMission, setActiveMission] = useState<MissionDefinition>(MISSIONS[0]);
  const [program, setProgram] = useState<PlcProgram>(MISSIONS[0].starterProgram);
  const [plcMode, setPlcMode] = useState<PlcMode>('STOP');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('mission');
  const [expanded3D, setExpanded3D] = useState<boolean>(false);
  const [camPreset, setCamPreset] = useState<CameraPreset>('overview');

  // Interactive operator panel state
  const panelRef = useRef({
    startBtn: false,
    stopBtn: false,
    eStopNc: true,
    resetBtn: false,
    speedPotAnalog: 18500
  });
  const [eStopTripped, setEStopTripped] = useState(false);
  const [jamActive, setJamActive] = useState(false);
  const [speedPot, setSpeedPot] = useState(18500);

  // Periodic UI sync for live monitoring & mission checklist (10 Hz to keep React ultra-fast)
  const [uiTick, setUiTick] = useState(0);
  const [objectives, setObjectives] = useState<MissionObjective[]>([]);

  // Load program into engine whenever edited
  useEffect(() => {
    engineRef.current.loadProgram(program);
  }, [program]);

  // Mount Three.js 3D Factory & run 60Hz deterministic simulation loop
  useEffect(() => {
    if (!viewportRef.current) return;
    const factory = new FactoryScene(viewportRef.current);
    factory.setMissionConfig(activeMission.sceneConfig);
    sceneRef.current = factory;

    let rafId = 0;
    let lastTime = performance.now();
    let uiAccum = 0;

    let lastInputs: PhysicalInputs = {
      startBtn: false,
      stopBtn: false,
      eStopNc: true,
      photoSensor: false,
      heightSensor: false,
      resetBtn: false,
      speedPotAnalog: 18500
    };
    let lastOutputs: PhysicalOutputs = {
      conveyorMotor: false,
      lampRun: false,
      pusherExtend: false,
      lampReady: false,
      lampFault: false,
      vfdSpeedAnalog: 0
    };

    const loop = (now: number) => {
      const dtMs = Math.min(50, Math.max(1, now - lastTime));
      lastTime = now;

      // 1. Run S7-1200 scan cycle
      lastOutputs = engineRef.current.step(dtMs, lastInputs);

      // 2. Advance 3D physics & read physical sensors
      lastInputs = factory.update(
        dtMs / 1000,
        engineRef.current.mode,
        lastOutputs,
        panelRef.current
      );

      // 3. Throttled React HUD/Editor sync (~10 Hz)
      uiAccum += dtMs;
      if (uiAccum >= 100) {
        uiAccum = 0;
        setUiTick((t) => (t + 1) % 100000);
        setObjectives(activeMission.evaluate(factory.metrics, lastInputs, lastOutputs));
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      factory.dispose();
      sceneRef.current = null;
    };
  }, [activeMission]);

  const toggleRunStop = () => {
    const next: PlcMode = plcMode === 'RUN' ? 'STOP' : 'RUN';
    engineRef.current.setMode(next);
    setPlcMode(next);
  };

  const handleResetAll = () => {
    engineRef.current.coldReset();
    sceneRef.current?.resetSimulation();
    setJamActive(false);
    setEStopTripped(false);
    panelRef.current.eStopNc = true;
  };

  const handleSelectMission = (mission: MissionDefinition) => {
    engineRef.current.setMode('STOP');
    setPlcMode('STOP');
    engineRef.current.coldReset();
    setActiveMission(mission);
    setProgram(structuredClone(mission.starterProgram));
    setJamActive(false);
    setEStopTripped(false);
    panelRef.current.eStopNc = true;
  };

  const handleLoadSolution = () => {
    setProgram(structuredClone(activeMission.solutionProgram));
    engineRef.current.coldReset();
    sceneRef.current?.resetSimulation();
    engineRef.current.setMode('RUN');
    setPlcMode('RUN');
    setActiveTab('editor');
  };

  const handleCamera = (preset: CameraPreset) => {
    setCamPreset(preset);
    sceneRef.current?.setCameraPreset(preset);
  };

  return (
    <div className="app-shell">
      {/* Top Industrial PLC Bar */}
      <header className="top-bar">
        <div className="brand-chip">
          <span className={`brand-dot ${plcMode === 'RUN' ? 'run' : ''}`} />
          <span>S7-1200 3D</span>
          <span style={{ fontSize: 10, color: '#94a3b8', fontWeight: 500 }}>
            Ур.{activeMission.level}
          </span>
        </div>

        <div className="plc-controls">
          <button
            type="button"
            className={`btn ${plcMode === 'RUN' ? 'btn-stop' : 'btn-run'}`}
            onClick={toggleRunStop}
          >
            {plcMode === 'RUN' ? <Square size={12} /> : <Play size={12} />}
            {plcMode === 'RUN' ? 'STOP' : 'RUN'}
          </button>
          <button type="button" className="btn btn-icon" onClick={handleResetAll} title="Сброс сцены и ПЛК">
            <RotateCcw size={14} />
          </button>
        </div>
      </header>

      {/* 3D Industrial Factory Viewport */}
      <section className={`viewport-section ${expanded3D ? 'expanded' : ''}`}>
        <div ref={viewportRef} className="viewport-canvas" />

        {/* Camera Preset Pills */}
        <div className="hud-top-left">
          {(
            [
              ['overview', 'Общий'],
              ['conveyor', 'Конвейер'],
              ['plc', 'ПЛК S7'],
              ['sorting', 'Толкатель']
            ] as [CameraPreset, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`hud-pill ${camPreset === id ? 'active' : ''}`}
              onClick={() => handleCamera(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="hud-top-right">
          <button
            type="button"
            className="hud-pill"
            onClick={() => setExpanded3D((v) => !v)}
            title="Развернуть 3D"
          >
            {expanded3D ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
        </div>

        {/* Physical Operator Control Panel Overlay */}
        <div className="operator-dock">
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <button
              type="button"
              className="op-btn op-start"
              onPointerDown={() => {
                panelRef.current.startBtn = true;
              }}
              onPointerUp={() => {
                panelRef.current.startBtn = false;
              }}
              onPointerLeave={() => {
                panelRef.current.startBtn = false;
              }}
            >
              ПУСК (I0.0)
            </button>

            <button
              type="button"
              className="op-btn op-stop"
              onPointerDown={() => {
                panelRef.current.stopBtn = true;
              }}
              onPointerUp={() => {
                panelRef.current.stopBtn = false;
              }}
              onPointerLeave={() => {
                panelRef.current.stopBtn = false;
              }}
            >
              СТОП (I0.1)
            </button>

            <button
              type="button"
              className={`op-btn op-estop ${eStopTripped ? 'tripped' : ''}`}
              onClick={() => {
                const next = !eStopTripped;
                setEStopTripped(next);
                panelRef.current.eStopNc = !next;
              }}
            >
              E-STOP {eStopTripped ? '(НАЖАТ)' : ''}
            </button>

            <button
              type="button"
              className="op-btn op-reset"
              onPointerDown={() => {
                panelRef.current.resetBtn = true;
              }}
              onPointerUp={() => {
                panelRef.current.resetBtn = false;
              }}
              onPointerLeave={() => {
                panelRef.current.resetBtn = false;
              }}
            >
              RESET (I0.5)
            </button>

            {activeMission.sceneConfig.enableJamButton && (
              <button
                type="button"
                className={`op-btn op-jam ${jamActive ? 'active' : ''}`}
                onClick={() => {
                  const next = !jamActive;
                  setJamActive(next);
                  sceneRef.current?.setJamSimulated(next);
                }}
              >
                {jamActive ? 'ЗАТОР ВКЛ' : 'ИМИТ. ЗАТОРА'}
              </button>
            )}
          </div>

          {activeMission.sceneConfig.useAnalogSpeed && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 130 }}>
              <span style={{ fontSize: 10, color: '#94a3b8', whiteSpace: 'nowrap' }}>
                IW64: {Math.round((speedPot / 27648) * 100)}%
              </span>
              <input
                type="range"
                min={0}
                max={27648}
                step={256}
                value={speedPot}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setSpeedPot(v);
                  panelRef.current.speedPotAnalog = v;
                }}
                style={{ width: 82 }}
              />
            </div>
          )}
        </div>
      </section>

      {/* Bottom Engineering Workspace (Missions / LAD-FBD Editor / Watch Table) */}
      <section className="workspace-section">
        <nav className="tab-bar">
          <button
            type="button"
            className={`tab-btn ${activeTab === 'mission' ? 'active' : ''}`}
            onClick={() => setActiveTab('mission')}
          >
            <Target size={14} /> Задание
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'editor' ? 'active' : ''}`}
            onClick={() => setActiveTab('editor')}
          >
            <Cpu size={14} /> LAD / FBD
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'watch' ? 'active' : ''}`}
            onClick={() => setActiveTab('watch')}
          >
            <Activity size={14} /> Watch Table
          </button>
        </nav>

        <div className="workspace-body">
          {activeTab === 'mission' && (
            <MissionPanel
              missions={MISSIONS}
              activeMission={activeMission}
              objectives={objectives}
              onSelectMission={handleSelectMission}
              onLoadSolution={handleLoadSolution}
              onResetStarter={() => setProgram(structuredClone(activeMission.starterProgram))}
            />
          )}

          {activeTab === 'editor' && (
            <PlcEditor
              program={program}
              monitor={engineRef.current.monitor}
              isRunning={plcMode === 'RUN'}
              onChangeProgram={setProgram}
            />
          )}

          {activeTab === 'watch' && (
            <WatchTable engine={engineRef.current} tags={program.tags} tick={uiTick} />
          )}
        </div>
      </section>
    </div>
  );
};
