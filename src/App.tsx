import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Code2,
  Cpu,
  Download,
  LayoutDashboard,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Target,
  Upload,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import { MISSIONS, MissionDefinition, MissionObjective } from './levels/missions';
import { S71200Engine } from './plc/engine';
import {
  AlarmEntry,
  FaultInjectionState,
  HmiScreen,
  InspectedObjectInfo,
  PhysicalInputs,
  PhysicalOutputs,
  PlcMode,
  PlcProgram,
  PlcTag,
  TraceSample
} from './plc/types';
import { CameraPreset, FactoryScene } from './scene/FactoryScene';
import { IndustrialAudio } from './scene/IndustrialAudio';
import { PlcEditor } from './components/PlcEditor';
import { SclEditor } from './components/SclEditor';
import { DEFAULT_HMI_SCREEN, HmiDesigner } from './components/HmiDesigner';
import { WatchTable } from './components/WatchTable';
import { MissionPanel } from './components/MissionPanel';
import { SignalTrace } from './components/SignalTrace';
import { AcademyPanel } from './components/AcademyPanel';

type MainTab = 'mission' | 'editor' | 'scl' | 'hmi' | 'academy' | 'tools';
type ToolsSubTab = 'trace' | 'watch' | 'alarms' | 'backup';

const HMI_STORAGE_KEY = 's7_1200_hmi_v5';

function loadSavedHmi(): HmiScreen {
  try {
    const raw = localStorage.getItem(HMI_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as HmiScreen;
      if (parsed && Array.isArray(parsed.widgets)) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return JSON.parse(JSON.stringify(DEFAULT_HMI_SCREEN));
}

function loadSavedProgram(mission: MissionDefinition): PlcProgram {
  try {
    const raw = localStorage.getItem(`s7_1200_prog_${mission.id}`);
    if (raw) {
      const parsed = JSON.parse(raw) as PlcProgram;
      if (parsed && Array.isArray(parsed.blocks)) return parsed;
    }
  } catch {
    // ignore
  }
  return JSON.parse(JSON.stringify(mission.starterProgram));
}

export const App: React.FC = () => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<FactoryScene | null>(null);
  const engineRef = useRef<S71200Engine>(new S71200Engine());
  const audioRef = useRef<IndustrialAudio>(new IndustrialAudio());

  const [activeMission, setActiveMission] = useState<MissionDefinition>(MISSIONS[0]);
  const activeMissionRef = useRef<MissionDefinition>(MISSIONS[0]);
  activeMissionRef.current = activeMission;

  const [program, setProgram] = useState<PlcProgram>(() => loadSavedProgram(MISSIONS[0]));
  const [hmiScreen, setHmiScreen] = useState<HmiScreen>(loadSavedHmi);
  const [plcMode, setPlcMode] = useState<PlcMode>('STOP');
  const [activeTab, setActiveTab] = useState<MainTab>('mission');
  const [toolsSubTab, setToolsSubTab] = useState<ToolsSubTab>('trace');
  const [expanded3D, setExpanded3D] = useState<boolean>(false);
  const [ultraGfx, setUltraGfx] = useState<boolean>(true);
  const [soundOn, setSoundOn] = useState<boolean>(false);
  const [camPreset, setCamPreset] = useState<CameraPreset>('overview');

  const [inspectedObj, setInspectedObj] = useState<InspectedObjectInfo | null>(null);
  const [faults, setFaults] = useState<FaultInjectionState>({
    photoSensorBroken: false,
    motorOverheat: false,
    valveStuckClosed: false
  });
  const [alarms, setAlarms] = useState<AlarmEntry[]>([]);
  const prevFaultLampRef = useRef<boolean>(false);

  const [traceSamples, setTraceSamples] = useState<TraceSample[]>([]);
  const [tracePaused, setTracePaused] = useState<boolean>(false);
  const tracePausedRef = useRef<boolean>(false);
  tracePausedRef.current = tracePaused;

  const [jsonText, setJsonText] = useState<string>('');
  const [jsonStatus, setJsonStatus] = useState<string>('');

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

  const [uiTick, setUiTick] = useState(0);
  const [objectives, setObjectives] = useState<MissionObjective[]>([]);

  const pushAlarm = (tag: string, message: string) => {
    const nowStr = new Date().toLocaleTimeString('ru-RU', { hour12: false });
    setAlarms((prev) => [
      { id: `${Date.now()}-${Math.random()}`, time: nowStr, tag, message, acked: false },
      ...prev.slice(0, 29)
    ]);
  };

  useEffect(() => {
    engineRef.current.loadProgram(program);
    try {
      localStorage.setItem(`s7_1200_prog_${activeMission.id}`, JSON.stringify(program));
    } catch {
      // ignore
    }
  }, [program, activeMission.id]);

  useEffect(() => {
    try {
      localStorage.setItem(HMI_STORAGE_KEY, JSON.stringify(hmiScreen));
    } catch {
      // ignore
    }
  }, [hmiScreen]);

  useEffect(() => {
    const audio = audioRef.current;
    return () => audio.dispose();
  }, []);

  // Mount 3D Factory ONCE for zero-flicker level switching
  useEffect(() => {
    if (!viewportRef.current) return;
    let factory: FactoryScene;
    try {
      factory = new FactoryScene(viewportRef.current);
    } catch (err) {
      if (viewportRef.current) {
        viewportRef.current.innerHTML = `<div style="padding:16px;color:#fca5a5;font-size:12px;">WebGL init error: ${String(err)}</div>`;
      }
      return;
    }
    factory.setMissionConfig(activeMissionRef.current.sceneConfig);
    factory.setUltraGraphics(ultraGfx);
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
      robotPickupSensor: false,
      robotBusy: false,
      speedPotAnalog: 18500,
      tankLevelAnalog: 7740
    };
    let lastOutputs: PhysicalOutputs = {
      conveyorMotor: false,
      lampRun: false,
      pusherExtend: false,
      lampReady: false,
      lampFault: false,
      conveyor2Motor: false,
      robotStartCycle: false,
      drainPump: false,
      vfdSpeedAnalog: 0,
      inletValveAnalog: 0
    };

    const loop = (now: number) => {
      const dtMs = Math.min(50, Math.max(1, now - lastTime));
      lastTime = now;

      lastOutputs = engineRef.current.step(dtMs, lastInputs);
      lastInputs = factory.update(
        dtMs / 1000,
        engineRef.current.mode,
        lastOutputs,
        panelRef.current
      );

      audioRef.current.update(
        dtMs / 1000,
        factory.metrics.currentBeltSpeedPct,
        lastOutputs.pusherExtend,
        lastOutputs.lampFault
      );

      if (lastOutputs.lampFault && !prevFaultLampRef.current) {
        pushAlarm('Q0.4', 'Авария линии (затор или защитная блокировка)');
      }
      prevFaultLampRef.current = lastOutputs.lampFault;

      uiAccum += dtMs;
      if (uiAccum >= 100) {
        uiAccum = 0;
        setUiTick((t) => (t + 1) % 100000);
        setObjectives(activeMissionRef.current.evaluate(factory.metrics, lastInputs, lastOutputs));

        if (!tracePausedRef.current) {
          const sample: TraceSample = {
            t: now,
            i00: lastInputs.startBtn ? 1 : 0,
            i03: lastInputs.photoSensor ? 1 : 0,
            i04: lastInputs.heightSensor ? 1 : 0,
            i06: lastInputs.robotPickupSensor ? 1 : 0,
            q00: lastOutputs.conveyorMotor ? 1 : 0,
            q02: lastOutputs.pusherExtend ? 1 : 0,
            q04: lastOutputs.lampFault ? 1 : 0,
            q06: lastOutputs.robotStartCycle ? 1 : 0,
            vfdPct:
              activeMissionRef.current.sceneConfig.stationType === 'tank'
                ? Math.round(factory.metrics.tankLevelPct)
                : factory.metrics.currentBeltSpeedPct
          };
          setTraceSamples((prev) => {
            const next = prev.length >= 110 ? prev.slice(prev.length - 109) : prev;
            return [...next, sample];
          });
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      factory.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.setMissionConfig(activeMission.sceneConfig);
  }, [activeMission]);

  const toggleUltra = () => {
    const next = !ultraGfx;
    setUltraGfx(next);
    sceneRef.current?.setUltraGraphics(next);
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    audioRef.current.setEnabled(next);
  };

  const toggleRunStop = () => {
    audioRef.current.playClick();
    const next: PlcMode = plcMode === 'RUN' ? 'STOP' : 'RUN';
    engineRef.current.setMode(next);
    setPlcMode(next);
  };

  const handleResetAll = () => {
    audioRef.current.playClick();
    engineRef.current.coldReset();
    sceneRef.current?.resetSimulation();
    setJamActive(false);
    setEStopTripped(false);
    panelRef.current.eStopNc = true;
    const clearFaults: FaultInjectionState = {
      photoSensorBroken: false,
      motorOverheat: false,
      valveStuckClosed: false
    };
    setFaults(clearFaults);
    if (sceneRef.current) sceneRef.current.faults = clearFaults;
  };

  const handleSelectMission = (mission: MissionDefinition) => {
    engineRef.current.setMode('STOP');
    setPlcMode('STOP');
    engineRef.current.coldReset();
    setActiveMission(mission);
    setProgram(loadSavedProgram(mission));
    setJamActive(false);
    setEStopTripped(false);
    setInspectedObj(null);
    panelRef.current.eStopNc = true;
    setCamPreset('overview');
  };

  const handleLoadSolution = () => {
    audioRef.current.playClick();
    setProgram(JSON.parse(JSON.stringify(activeMission.solutionProgram)));
    engineRef.current.coldReset();
    sceneRef.current?.resetSimulation();
    engineRef.current.setMode('RUN');
    setPlcMode('RUN');
    setActiveTab('editor');
  };

  const handleTrySclFromAcademy = (code: string) => {
    audioRef.current.playClick();
    setProgram((prev) => ({ ...prev, sclEnabled: true, sclCode: code }));
    engineRef.current.setMode('RUN');
    setPlcMode('RUN');
    setActiveTab('scl');
  };

  const handleAddTag = (tag: PlcTag) => {
    setProgram((prev) => {
      if (prev.tags.some((t) => t.address.toUpperCase() === tag.address.toUpperCase())) return prev;
      return { ...prev, tags: [...prev.tags, tag] };
    });
  };

  const handleCamera = (preset: CameraPreset) => {
    setCamPreset(preset);
    sceneRef.current?.setCameraPreset(preset);
  };

  const handleViewportTap = (e: React.MouseEvent<HTMLDivElement>) => {
    const info = sceneRef.current?.inspectAtClientPoint(e.clientX, e.clientY) ?? null;
    if (info) {
      audioRef.current.playClick();
      setInspectedObj(info);
    }
  };

  const toggleFault = (key: keyof FaultInjectionState, label: string) => {
    const next = { ...faults, [key]: !faults[key] };
    setFaults(next);
    if (sceneRef.current) sceneRef.current.faults = next;
    if (next[key]) pushAlarm('FAULT', `Имитация неисправности: ${label}`);
    setInspectedObj(null);
  };

  const handleExportJson = () => {
    const payload = JSON.stringify({ program, hmiScreen }, null, 2);
    setJsonText(payload);
    setJsonStatus('Проект экспортирован — скопируй JSON ниже');
  };

  const handleImportJson = () => {
    try {
      const parsed = JSON.parse(jsonText) as { program?: PlcProgram; hmiScreen?: HmiScreen };
      if (parsed.program && Array.isArray(parsed.program.blocks)) {
        setProgram(parsed.program);
      }
      if (parsed.hmiScreen && Array.isArray(parsed.hmiScreen.widgets)) {
        setHmiScreen(parsed.hmiScreen);
      }
      setJsonStatus('Проект успешно загружен!');
    } catch {
      setJsonStatus('Ошибка JSON: проверь формат текста');
    }
  };

  const unackedCount = alarms.filter((a) => !a.acked).length;

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-chip">
          <span className={`brand-dot ${plcMode === 'RUN' ? 'run' : ''}`} />
          <span>S7-1200 STUDIO</span>
          <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600 }}>
            Ур.{activeMission.level}
          </span>
        </div>

        <div className="plc-controls">
          <button
            type="button"
            className={`btn btn-icon ${soundOn ? 'btn-primary' : ''}`}
            onClick={toggleSound}
            title="Промышленный звук"
          >
            {soundOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>
          <button
            type="button"
            className={`btn ${plcMode === 'RUN' ? 'btn-stop' : 'btn-run'}`}
            onClick={toggleRunStop}
          >
            {plcMode === 'RUN' ? <Square size={12} /> : <Play size={12} />}
            {plcMode === 'RUN' ? 'STOP' : 'RUN'}
          </button>
          <button type="button" className="btn btn-icon" onClick={handleResetAll} title="Сброс сцены и ПЛК">
            <RotateCcw size={15} />
          </button>
        </div>
      </header>

      <div className="main-split">
        <section className={`viewport-section ${expanded3D ? 'expanded' : ''}`}>
          <div ref={viewportRef} className="viewport-canvas" onClick={handleViewportTap} />

          <div className="hud-top-left">
            {(
              [
                ['overview', 'Общий'],
                ['plc', 'Шкаф S7'],
                ...(activeMission.sceneConfig.stationType !== 'tank'
                  ? [
                      ['conveyor', 'Конвейер'],
                      ['sorting', 'Толкатель']
                    ]
                  : []),
                ...(activeMission.sceneConfig.enableRobotLine ? [['robot', 'Робот']] : [])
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
              className={`hud-pill ${ultraGfx ? 'active' : ''}`}
              onClick={toggleUltra}
            >
              <Sparkles size={11} style={{ marginRight: 3, verticalAlign: -1 }} />
              {ultraGfx ? 'Ультра' : 'Баланс'}
            </button>
            <button
              type="button"
              className="hud-pill"
              onClick={() => setExpanded3D((v) => !v)}
            >
              {expanded3D ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </button>
          </div>

          {/* 3D Tap-to-Inspect Diagnostic Card */}
          {inspectedObj && (
            <div className="inspect-card" onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <strong style={{ fontSize: 12, color: '#5eead4' }}>{inspectedObj.title}</strong>
                <button
                  type="button"
                  className="btn btn-icon"
                  style={{ minHeight: 24, minWidth: 24, padding: 2 }}
                  onClick={() => setInspectedObj(null)}
                >
                  <X size={13} />
                </button>
              </div>
              <div style={{ fontSize: 11, fontFamily: 'monospace', color: '#38bdf8', marginBottom: 4 }}>
                {inspectedObj.tag}
              </div>
              <div style={{ fontSize: 11.5, color: '#e2e8f0', marginBottom: inspectedObj.faultKey ? 8 : 0 }}>
                {inspectedObj.status}
              </div>
              {inspectedObj.faultKey && inspectedObj.faultLabel && (
                <button
                  type="button"
                  className={`btn ${faults[inspectedObj.faultKey] ? 'btn-run' : 'btn-danger'}`}
                  style={{ width: '100%', minHeight: 30, fontSize: 11 }}
                  onClick={() => toggleFault(inspectedObj.faultKey!, inspectedObj.faultLabel!)}
                >
                  <AlertTriangle size={12} />
                  {faults[inspectedObj.faultKey] ? 'Починить узел' : `Сломать: ${inspectedObj.faultLabel}`}
                </button>
              )}
            </div>
          )}

          <div className="operator-dock">
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <button
                type="button"
                className="op-btn op-start"
                onPointerDown={() => {
                  audioRef.current.playClick();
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
                  audioRef.current.playClick();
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
                  audioRef.current.playClick();
                  const next = !eStopTripped;
                  setEStopTripped(next);
                  panelRef.current.eStopNc = !next;
                  if (next) pushAlarm('I0.2', 'Нажат аварийный грибок E-STOP');
                }}
              >
                E-STOP {eStopTripped ? '(НАЖАТ)' : ''}
              </button>

              <button
                type="button"
                className="op-btn op-reset"
                onPointerDown={() => {
                  audioRef.current.playClick();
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
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 132 }}>
                <span style={{ fontSize: 10.5, color: '#94a3b8', whiteSpace: 'nowrap' }}>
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

        <section className="workspace-section">
          <div className="workspace-body">
            {activeTab === 'mission' && (
              <MissionPanel
                missions={MISSIONS}
                activeMission={activeMission}
                objectives={objectives}
                onSelectMission={handleSelectMission}
                onLoadSolution={handleLoadSolution}
                onResetStarter={() => setProgram(JSON.parse(JSON.stringify(activeMission.starterProgram)))}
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

            {activeTab === 'scl' && (
              <SclEditor
                enabled={Boolean(program.sclEnabled)}
                code={program.sclCode ?? ''}
                onChange={(sclEnabled, sclCode) =>
                  setProgram((prev) => ({ ...prev, sclEnabled, sclCode }))
                }
              />
            )}

            {activeTab === 'hmi' && (
              <HmiDesigner
                screen={hmiScreen}
                engine={engineRef.current}
                tags={program.tags}
                tick={uiTick}
                onChangeScreen={setHmiScreen}
              />
            )}

            {activeTab === 'academy' && (
              <AcademyPanel onTrySclExample={handleTrySclFromAcademy} />
            )}

            {activeTab === 'tools' && (
              <div>
                <div
                  className="lang-switch"
                  style={{ marginBottom: 10, width: '100%', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)' }}
                >
                  <button
                    type="button"
                    className={`lang-opt ${toolsSubTab === 'trace' ? 'active' : ''}`}
                    style={{ padding: '6px 4px', fontSize: 11 }}
                    onClick={() => setToolsSubTab('trace')}
                  >
                    Trace
                  </button>
                  <button
                    type="button"
                    className={`lang-opt ${toolsSubTab === 'watch' ? 'active' : ''}`}
                    style={{ padding: '6px 4px', fontSize: 11 }}
                    onClick={() => setToolsSubTab('watch')}
                  >
                    Теги
                  </button>
                  <button
                    type="button"
                    className={`lang-opt ${toolsSubTab === 'alarms' ? 'active' : ''}`}
                    style={{ padding: '6px 4px', fontSize: 11 }}
                    onClick={() => setToolsSubTab('alarms')}
                  >
                    Аварии{unackedCount > 0 ? ` (${unackedCount})` : ''}
                  </button>
                  <button
                    type="button"
                    className={`lang-opt ${toolsSubTab === 'backup' ? 'active' : ''}`}
                    style={{ padding: '6px 4px', fontSize: 11 }}
                    onClick={() => setToolsSubTab('backup')}
                  >
                    JSON
                  </button>
                </div>

                {toolsSubTab === 'trace' && (
                  <SignalTrace
                    samples={traceSamples}
                    paused={tracePaused}
                    onTogglePause={() => setTracePaused((p) => !p)}
                    onClear={() => setTraceSamples([])}
                  />
                )}

                {toolsSubTab === 'watch' && (
                  <WatchTable
                    engine={engineRef.current}
                    tags={program.tags}
                    tick={uiTick}
                    onAddTag={handleAddTag}
                  />
                )}

                {toolsSubTab === 'alarms' && (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                      <strong style={{ fontSize: 12.5, color: '#fca5a5' }}>Журнал аварий WinCC</strong>
                      <button
                        type="button"
                        className="btn"
                        style={{ minHeight: 28, fontSize: 11 }}
                        onClick={() => setAlarms((prev) => prev.map((a) => ({ ...a, acked: true })))}
                      >
                        Квитировать все (ACK)
                      </button>
                    </div>
                    {alarms.length === 0 ? (
                      <div style={{ fontSize: 12, color: '#94a3b8', padding: 12, textAlign: 'center' }}>
                        Активных аварий нет. Попробуй нажать E-STOP или тапнуть по 3D-датчику!
                      </div>
                    ) : (
                      alarms.map((a) => (
                        <div
                          key={a.id}
                          className="net-card"
                          style={{
                            padding: '8px 10px',
                            marginBottom: 6,
                            borderColor: a.acked ? 'rgba(148,163,184,0.2)' : 'rgba(239,68,68,0.55)'
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                            <span style={{ fontFamily: 'monospace', color: '#fca5a5', fontWeight: 700 }}>
                              {a.time} · {a.tag}
                            </span>
                            <span style={{ color: a.acked ? '#64748b' : '#ef4444', fontWeight: 700 }}>
                              {a.acked ? 'ACK' : 'NEW'}
                            </span>
                          </div>
                          <div style={{ fontSize: 12, color: '#e2e8f0', marginTop: 2 }}>{a.message}</div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {toolsSubTab === 'backup' && (
                  <div>
                    <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                      <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={handleExportJson}>
                        <Download size={13} /> Экспорт JSON
                      </button>
                      <button type="button" className="btn" style={{ flex: 1 }} onClick={handleImportJson}>
                        <Upload size={13} /> Импорт JSON
                      </button>
                    </div>
                    {jsonStatus && (
                      <div style={{ fontSize: 11.5, color: '#5eead4', marginBottom: 6 }}>{jsonStatus}</div>
                    )}
                    <textarea
                      value={jsonText}
                      onChange={(e) => setJsonText(e.target.value)}
                      placeholder="Нажми «Экспорт JSON», чтобы получить бэкап всей программы и HMI..."
                      style={{
                        width: '100%',
                        minHeight: 160,
                        padding: 10,
                        borderRadius: 10,
                        background: '#090d16',
                        border: '1px solid rgba(148,163,184,0.25)',
                        color: '#cbd5e1',
                        fontFamily: 'monospace',
                        fontSize: 11
                      }}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      <nav className="bottom-nav">
        <button
          type="button"
          className={`nav-item ${activeTab === 'mission' ? 'active' : ''}`}
          onClick={() => setActiveTab('mission')}
        >
          <Target size={18} />
          <span>Задачи</span>
        </button>
        <button
          type="button"
          className={`nav-item ${activeTab === 'editor' ? 'active' : ''}`}
          onClick={() => setActiveTab('editor')}
        >
          <Cpu size={18} />
          <span>LAD/FBD</span>
        </button>
        <button
          type="button"
          className={`nav-item ${activeTab === 'scl' ? 'active' : ''}`}
          onClick={() => setActiveTab('scl')}
        >
          <Code2 size={18} />
          <span>SCL</span>
        </button>
        <button
          type="button"
          className={`nav-item ${activeTab === 'hmi' ? 'active' : ''}`}
          onClick={() => setActiveTab('hmi')}
        >
          <LayoutDashboard size={18} />
          <span>HMI</span>
        </button>
        <button
          type="button"
          className={`nav-item ${activeTab === 'academy' ? 'active' : ''}`}
          onClick={() => setActiveTab('academy')}
        >
          <BookOpen size={18} />
          <span>Учёба</span>
        </button>
        <button
          type="button"
          className={`nav-item ${activeTab === 'tools' ? 'active' : ''}`}
          onClick={() => setActiveTab('tools')}
        >
          <Activity size={18} />
          <span>Приборы</span>
        </button>
      </nav>
    </div>
  );
};
