export type PlcDataType = 'Bool' | 'Byte' | 'Int' | 'DInt' | 'Real' | 'Time';
export type PlcMode = 'STOP' | 'RUN';
export type EditorLanguage = 'LAD' | 'FBD';

export interface PlcTag {
  name: string;
  address: string;
  dataType: PlcDataType;
  comment?: string;
}

export type InstructionType =
  | 'NO'
  | 'NC'
  | 'P_TRIG'
  | 'N_TRIG'
  | 'COIL'
  | 'SET'
  | 'RESET'
  | 'TON'
  | 'TOF'
  | 'TP'
  | 'CTU'
  | 'CTD'
  | 'CMP_EQ'
  | 'CMP_NE'
  | 'CMP_GT'
  | 'CMP_GE'
  | 'CMP_LT'
  | 'CMP_LE'
  | 'MOVE'
  | 'ADD'
  | 'SUB'
  | 'MUL'
  | 'DIV'
  | 'NORM_X'
  | 'SCALE_X'
  | 'PID_COMPACT';

export interface PlcNode {
  id: string;
  type: InstructionType;
  operand: string;
  operand2?: string;
  outOperand?: string;
  preset?: number;
  minVal?: number;
  maxVal?: number;
  instanceDb?: string;
}

export interface PlcNetwork {
  id: string;
  title: string;
  comment?: string;
  inputBranches: PlcNode[][];
  seriesNodes: PlcNode[];
  outputs: PlcNode[];
}

export interface PlcBlock {
  id: string;
  name: string;
  kind: 'OB' | 'FC' | 'FB';
  title: string;
  networks: PlcNetwork[];
}

export interface PlcProgram {
  blocks: PlcBlock[];
  tags: PlcTag[];
  sclEnabled?: boolean;
  sclCode?: string;
}

export interface TimerInstanceState {
  inPrev: boolean;
  q: boolean;
  etMs: number;
  ptMs: number;
  running: boolean;
}

export interface CounterInstanceState {
  cuPrev: boolean;
  cdPrev: boolean;
  q: boolean;
  cv: number;
  pv: number;
}

export interface NodeMonitorInfo {
  energizedIn: boolean;
  energizedOut: boolean;
  valueText?: string;
}

export interface NetworkMonitorInfo {
  branchStates: boolean[];
  rloAfterOr: boolean;
  rloFinal: boolean;
  nodes: Record<string, NodeMonitorInfo>;
}

export interface PlcDiagnostics {
  mode: PlcMode;
  cycleTimeMs: number;
  scanCount: number;
  uptimeMs: number;
  errorFlag: boolean;
  lastError?: string;
}

export interface PhysicalInputs {
  /** I0.0 Start button (NO) */
  startBtn: boolean;
  /** I0.1 Stop button (NO) */
  stopBtn: boolean;
  /** I0.2 Emergency Stop (NC: 1 = healthy) */
  eStopNc: boolean;
  /** I0.3 Exit / counting photoelectric sensor */
  photoSensor: boolean;
  /** I0.4 Height / reject sensor */
  heightSensor: boolean;
  /** I0.5 Fault Reset button */
  resetBtn: boolean;
  /** I0.6 Box arrived at Robot Pick-up Zone */
  robotPickupSensor: boolean;
  /** I0.7 Robot Busy / Cycling feedback */
  robotBusy: boolean;
  /** IW64 Analog speed potentiometer (0..27648) */
  speedPotAnalog: number;
  /** IW66 Ultrasonic Tank Level Sensor (0..27648 = 0..100%) */
  tankLevelAnalog: number;
}

export interface PhysicalOutputs {
  /** Q0.0 Main Conveyor #1 motor */
  conveyorMotor: boolean;
  /** Q0.1 Green RUN pilot lamp */
  lampRun: boolean;
  /** Q0.2 Pneumatic reject pusher cylinder */
  pusherExtend: boolean;
  /** Q0.3 Amber BATCH READY pilot lamp */
  lampReady: boolean;
  /** Q0.4 Red FAULT beacon & buzzer */
  lampFault: boolean;
  /** Q0.5 Outfeed Conveyor #2 motor */
  conveyor2Motor: boolean;
  /** Q0.6 Start Robot Palletizer cycle */
  robotStartCycle: boolean;
  /** Q0.7 Tank Drain Pump */
  drainPump: boolean;
  /** QW64 VFD Analog speed command (0..27648) */
  vfdSpeedAnalog: number;
  /** QW66 Proportional Inlet Valve command (0..27648 = 0..100% open) */
  inletValveAnalog: number;
}

export interface FaultInjectionState {
  photoSensorBroken: boolean;
  motorOverheat: boolean;
  valveStuckClosed: boolean;
}

export interface InspectedObjectInfo {
  id: 'plc' | 'motor' | 'photo' | 'pusher' | 'robot' | 'tank';
  title: string;
  tag: string;
  status: string;
  faultKey?: keyof FaultInjectionState;
  faultLabel?: string;
}

export type HmiWidgetKind = 'button' | 'lamp' | 'slider' | 'iofield' | 'bargraph' | 'label';
export type HmiButtonAction = 'momentary' | 'toggle' | 'set' | 'reset';

export interface HmiWidget {
  id: string;
  kind: HmiWidgetKind;
  label: string;
  tag: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  action?: HmiButtonAction;
  min?: number;
  max?: number;
  unit?: string;
  editable?: boolean;
}

export interface HmiScreen {
  title: string;
  widgets: HmiWidget[];
}

export interface AlarmEntry {
  id: string;
  time: string;
  tag: string;
  message: string;
  acked: boolean;
}

export interface TraceSample {
  t: number;
  i00: number;
  i03: number;
  i04: number;
  i06: number;
  q00: number;
  q02: number;
  q04: number;
  q06: number;
  vfdPct: number;
}
