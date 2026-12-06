export type PlcDataType = 'Bool' | 'Byte' | 'Int' | 'DInt' | 'Real' | 'Time';
export type PlcMode = 'STOP' | 'RUN';
export type EditorLanguage = 'LAD' | 'FBD';

export interface PlcTag {
  name: string;
  address: string; // e.g. I0.0, Q0.0, M0.0, IW64, QW64, DB1.Count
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
  | 'SCALE_X';

export interface PlcNode {
  id: string;
  type: InstructionType;
  /** Primary operand (tag name or address, e.g. 'I0.0', 'Q0.0', 'T1', 'C1') */
  operand: string;
  /** Optional secondary operand (e.g. compare right-hand value, reset tag for CTU, IN2 for math) */
  operand2?: string;
  /** Optional third operand (e.g. output destination for math/MOVE/NORM_X/SCALE_X) */
  outOperand?: string;
  /** Preset time in ms for TON/TOF/TP or preset value for CTU/CTD */
  preset?: number;
  /** Min value for NORM_X / SCALE_X */
  minVal?: number;
  /** Max value for NORM_X / SCALE_X */
  maxVal?: number;
  /** Instance DB name for stateful instructions (TON/TOF/TP/CTU/CTD/P_TRIG/N_TRIG) */
  instanceDb?: string;
}

export interface PlcNetwork {
  id: string;
  title: string;
  comment?: string;
  /** Parallel OR branches on the input side (elements inside each branch are ANDed) */
  inputBranches: PlcNode[][];
  /** Common series elements evaluated after the OR merge */
  seriesNodes: PlcNode[];
  /** Parallel output coils / math / move instructions driven by RLO */
  outputs: PlcNode[];
}

export interface PlcBlock {
  id: string;
  name: string; // e.g. 'OB1', 'FC1', 'FB1'
  kind: 'OB' | 'FC' | 'FB';
  title: string;
  networks: PlcNetwork[];
}

export interface PlcProgram {
  blocks: PlcBlock[];
  tags: PlcTag[];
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
  /** I0.1 Stop button (NO in panel, active when pressed) */
  stopBtn: boolean;
  /** I0.2 Emergency Stop (NC: true = healthy/released, false = pressed/tripped) */
  eStopNc: boolean;
  /** I0.3 Photoelectric sensor at exit / counting zone */
  photoSensor: boolean;
  /** I0.4 Height / reject sensor */
  heightSensor: boolean;
  /** I0.5 Fault Reset button */
  resetBtn: boolean;
  /** IW64 Analog speed potentiometer (0..27648) */
  speedPotAnalog: number;
}

export interface PhysicalOutputs {
  /** Q0.0 Main conveyor motor */
  conveyorMotor: boolean;
  /** Q0.1 Green RUN pilot lamp */
  lampRun: boolean;
  /** Q0.2 Pneumatic reject pusher cylinder */
  pusherExtend: boolean;
  /** Q0.3 Amber BATCH READY pilot lamp */
  lampReady: boolean;
  /** Q0.4 Red FAULT beacon */
  lampFault: boolean;
  /** QW64 VFD Analog speed command (0..27648 -> 0..100%) */
  vfdSpeedAnalog: number;
}
