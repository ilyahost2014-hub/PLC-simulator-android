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
  /** Optional SCL FC1 block executed every OB1 scan cycle when enabled */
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
  startBtn: boolean;
  stopBtn: boolean;
  eStopNc: boolean;
  photoSensor: boolean;
  heightSensor: boolean;
  resetBtn: boolean;
  speedPotAnalog: number;
}

export interface PhysicalOutputs {
  conveyorMotor: boolean;
  lampRun: boolean;
  pusherExtend: boolean;
  lampReady: boolean;
  lampFault: boolean;
  vfdSpeedAnalog: number;
}

/* ===== HMI Designer & Runtime Types (WinCC / KTP700 Style) ===== */
export type HmiWidgetKind = 'button' | 'lamp' | 'slider' | 'iofield' | 'bargraph' | 'label';
export type HmiButtonAction = 'momentary' | 'toggle' | 'set' | 'reset';

export interface HmiWidget {
  id: string;
  kind: HmiWidgetKind;
  label: string;
  /** Bound PLC tag or address (e.g. M0.0, Q0.0, QW64, C1.CV, DB1.Target) */
  tag: string;
  /** Position and size in percentage (0..100) of the HMI canvas for responsive scaling */
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  /** For buttons */
  action?: HmiButtonAction;
  /** For slider / bargraph / iofield */
  min?: number;
  max?: number;
  unit?: string;
  editable?: boolean;
}

export interface HmiScreen {
  title: string;
  widgets: HmiWidget[];
}
