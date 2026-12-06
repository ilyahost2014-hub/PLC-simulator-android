import { PlcMemory } from './memory';
import { compileScl, executeScl, SclStmt } from './scl';
import {
  NetworkMonitorInfo,
  NodeMonitorInfo,
  PhysicalInputs,
  PhysicalOutputs,
  PlcDiagnostics,
  PlcMode,
  PlcNetwork,
  PlcNode,
  PlcProgram
} from './types';

/**
 * Siemens S7-1200 CPU 1214C Scan Cycle Engine (v3.0).
 * Supports LAD/FBD networks in OB1 + compiled SCL block (FC_SCL),
 * plus Dual Conveyor (Q0.0/Q0.5) & Robot Palletizer (Q0.6, I0.6, I0.7).
 */
export class S71200Engine {
  public readonly memory = new PlcMemory();
  public mode: PlcMode = 'STOP';
  public program: PlcProgram = { blocks: [], tags: [] };
  public monitor: Record<string, NetworkMonitorInfo> = {};
  public diagnostics: PlcDiagnostics = {
    mode: 'STOP',
    cycleTimeMs: 0,
    scanCount: 0,
    uptimeMs: 0,
    errorFlag: false
  };

  private compiledScl: SclStmt[] = [];
  private pidIntegrals = new Map<string, number>();

  public loadProgram(program: PlcProgram): void {
    this.program = program;
    this.memory.setTags(program.tags);

    if (program.sclEnabled && program.sclCode && program.sclCode.trim().length > 0) {
      const res = compileScl(program.sclCode);
      if (res.error) {
        this.compiledScl = [];
        this.diagnostics.errorFlag = true;
        this.diagnostics.lastError = `SCL: ${res.error}`;
      } else {
        this.compiledScl = res.stmts;
        this.diagnostics.errorFlag = false;
        this.diagnostics.lastError = undefined;
      }
    } else {
      this.compiledScl = [];
      this.diagnostics.errorFlag = false;
      this.diagnostics.lastError = undefined;
    }
  }

  public setMode(mode: PlcMode): void {
    this.mode = mode;
    this.diagnostics.mode = mode;
    if (mode === 'STOP') {
      this.memory.clearOutputs();
      this.monitor = {};
    }
  }

  public coldReset(): void {
    this.memory.resetAll();
    this.memory.setTags(this.program.tags);
    this.diagnostics.scanCount = 0;
    this.diagnostics.uptimeMs = 0;
    this.pidIntegrals.clear();
    this.monitor = {};
  }

  public step(dtMs: number, inputs: PhysicalInputs): PhysicalOutputs {
    const t0 = performance.now();

    // 1. Copy physical field inputs into Process Image I / IW
    this.memory.writeBoolRaw('I0.0', inputs.startBtn);
    this.memory.writeBoolRaw('I0.1', inputs.stopBtn);
    this.memory.writeBoolRaw('I0.2', inputs.eStopNc);
    this.memory.writeBoolRaw('I0.3', inputs.photoSensor);
    this.memory.writeBoolRaw('I0.4', inputs.heightSensor);
    this.memory.writeBoolRaw('I0.5', inputs.resetBtn);
    this.memory.writeBoolRaw('I0.6', inputs.robotPickupSensor);
    this.memory.writeBoolRaw('I0.7', inputs.robotBusy);
    this.memory.writeNumberRaw('IW64', Math.max(0, Math.min(27648, Math.round(inputs.speedPotAnalog))));
    this.memory.writeNumberRaw('IW66', Math.max(0, Math.min(27648, Math.round(inputs.tankLevelAnalog))));

    this.memory.applyForces();

    if (this.mode === 'RUN') {
      this.diagnostics.uptimeMs += dtMs;
      this.diagnostics.scanCount += 1;

      const nextMonitor: Record<string, NetworkMonitorInfo> = {};
      for (const blk of this.program.blocks) {
        for (const net of blk.networks) {
          nextMonitor[net.id] = this.evaluateNetwork(net, dtMs);
        }
      }
      this.monitor = nextMonitor;

      if (this.program.sclEnabled && this.compiledScl.length > 0) {
        executeScl(this.compiledScl, this.memory, dtMs);
      }

      this.memory.applyForces();
    } else {
      this.memory.clearOutputs();
    }

    const elapsed = performance.now() - t0;
    this.diagnostics.cycleTimeMs = Math.max(0.2, Number(elapsed.toFixed(2)));
    this.diagnostics.mode = this.mode;

    return {
      conveyorMotor: this.memory.readBool('Q0.0'),
      lampRun: this.memory.readBool('Q0.1'),
      pusherExtend: this.memory.readBool('Q0.2'),
      lampReady: this.memory.readBool('Q0.3'),
      lampFault: this.memory.readBool('Q0.4'),
      conveyor2Motor: this.memory.readBool('Q0.5'),
      robotStartCycle: this.memory.readBool('Q0.6'),
      drainPump: this.memory.readBool('Q0.7'),
      vfdSpeedAnalog: Math.max(0, Math.min(27648, this.memory.readNumber('QW64'))),
      inletValveAnalog: Math.max(0, Math.min(27648, this.memory.readNumber('QW66')))
    };
  }

  private evaluateNetwork(net: PlcNetwork, dtMs: number): NetworkMonitorInfo {
    const nodesMon: Record<string, NodeMonitorInfo> = {};
    const branchStates: boolean[] = [];

    let rloAfterOr = net.inputBranches.length === 0;
    for (const branch of net.inputBranches) {
      let branchRlo = true;
      for (const node of branch) {
        branchRlo = this.evalNode(node, branchRlo, dtMs, nodesMon);
      }
      branchStates.push(branchRlo);
      if (branchRlo) rloAfterOr = true;
    }

    let rlo = rloAfterOr;
    for (const node of net.seriesNodes) {
      rlo = this.evalNode(node, rlo, dtMs, nodesMon);
    }

    for (const outNode of net.outputs) {
      this.evalNode(outNode, rlo, dtMs, nodesMon);
    }

    return { branchStates, rloAfterOr, rloFinal: rlo, nodes: nodesMon };
  }

  private evalNode(
    node: PlcNode,
    rloIn: boolean,
    dtMs: number,
    mon: Record<string, NodeMonitorInfo>
  ): boolean {
    let rloOut = rloIn;
    let valueText: string | undefined;

    switch (node.type) {
      case 'NO': {
        const val = this.memory.readBool(node.operand);
        rloOut = rloIn && val;
        valueText = val ? '1' : '0';
        break;
      }
      case 'NC': {
        const val = this.memory.readBool(node.operand);
        rloOut = rloIn && !val;
        valueText = val ? '1' : '0';
        break;
      }
      case 'P_TRIG': {
        const key = `${node.instanceDb ?? node.id}_P`;
        const sig = node.operand ? rloIn && this.memory.readBool(node.operand) : rloIn;
        const prev = this.memory.edgeMem.get(key) ?? false;
        this.memory.edgeMem.set(key, sig);
        rloOut = sig && !prev;
        valueText = rloOut ? '↑' : '0';
        break;
      }
      case 'N_TRIG': {
        const key = `${node.instanceDb ?? node.id}_N`;
        const sig = node.operand ? rloIn && this.memory.readBool(node.operand) : rloIn;
        const prev = this.memory.edgeMem.get(key) ?? false;
        this.memory.edgeMem.set(key, sig);
        rloOut = !sig && prev;
        valueText = rloOut ? '↓' : '0';
        break;
      }
      case 'COIL': {
        this.memory.writeBool(node.operand, rloIn);
        rloOut = rloIn;
        valueText = rloIn ? '1' : '0';
        break;
      }
      case 'SET': {
        if (rloIn) this.memory.writeBool(node.operand, true);
        const cur = this.memory.readBool(node.operand);
        rloOut = cur;
        valueText = cur ? 'S=1' : '0';
        break;
      }
      case 'RESET': {
        if (rloIn) this.memory.writeBool(node.operand, false);
        const cur = this.memory.readBool(node.operand);
        rloOut = rloIn;
        valueText = cur ? '1' : 'R=0';
        break;
      }
      case 'TON': {
        const pt = Math.max(0, node.preset ?? 1000);
        const inst = this.memory.getOrCreateTimer(node.instanceDb ?? node.operand, pt);
        if (rloIn) {
          inst.etMs = Math.min(pt, inst.etMs + dtMs);
          inst.q = inst.etMs >= pt;
          inst.running = !inst.q;
        } else {
          inst.etMs = 0;
          inst.q = false;
          inst.running = false;
        }
        inst.inPrev = rloIn;
        rloOut = inst.q;
        valueText = `${(inst.etMs / 1000).toFixed(1)}s / ${(pt / 1000).toFixed(1)}s`;
        break;
      }
      case 'TOF': {
        const pt = Math.max(0, node.preset ?? 1000);
        const inst = this.memory.getOrCreateTimer(node.instanceDb ?? node.operand, pt);
        if (rloIn) {
          inst.q = true;
          inst.etMs = 0;
          inst.running = false;
        } else if (inst.q) {
          inst.etMs = Math.min(pt, inst.etMs + dtMs);
          inst.running = inst.etMs < pt;
          if (inst.etMs >= pt) {
            inst.q = false;
            inst.running = false;
          }
        }
        inst.inPrev = rloIn;
        rloOut = inst.q;
        valueText = `${(inst.etMs / 1000).toFixed(1)}s / ${(pt / 1000).toFixed(1)}s`;
        break;
      }
      case 'TP': {
        const pt = Math.max(0, node.preset ?? 1000);
        const inst = this.memory.getOrCreateTimer(node.instanceDb ?? node.operand, pt);
        if (rloIn && !inst.inPrev && !inst.running) {
          inst.running = true;
          inst.etMs = 0;
          inst.q = true;
        }
        if (inst.running) {
          inst.etMs = Math.min(pt, inst.etMs + dtMs);
          if (inst.etMs >= pt) {
            inst.running = false;
            inst.q = false;
          }
        } else if (!rloIn) {
          inst.etMs = 0;
        }
        inst.inPrev = rloIn;
        rloOut = inst.q;
        valueText = `${(inst.etMs / 1000).toFixed(1)}s / ${(pt / 1000).toFixed(1)}s`;
        break;
      }
      case 'CTU': {
        const pv = node.preset ?? 5;
        const inst = this.memory.getOrCreateCounter(node.instanceDb ?? node.operand, pv);
        const resetSig = node.operand2 ? this.memory.readBool(node.operand2) : false;
        if (resetSig) inst.cv = 0;
        else if (rloIn && !inst.cuPrev) inst.cv += 1;
        inst.cuPrev = rloIn;
        inst.q = inst.cv >= pv;
        rloOut = inst.q;
        valueText = `CV=${inst.cv} / ${pv}`;
        break;
      }
      case 'CTD': {
        const pv = node.preset ?? 5;
        const inst = this.memory.getOrCreateCounter(node.instanceDb ?? node.operand, pv);
        const loadSig = node.operand2 ? this.memory.readBool(node.operand2) : false;
        if (loadSig) inst.cv = pv;
        else if (rloIn && !inst.cdPrev) inst.cv = Math.max(0, inst.cv - 1);
        inst.cdPrev = rloIn;
        inst.q = inst.cv <= 0;
        rloOut = inst.q;
        valueText = `CV=${inst.cv}`;
        break;
      }
      case 'CMP_EQ':
      case 'CMP_NE':
      case 'CMP_GT':
      case 'CMP_GE':
      case 'CMP_LT':
      case 'CMP_LE': {
        const a = this.memory.readNumber(node.operand);
        const b = this.memory.readNumber(node.operand2 ?? '0');
        let cmp = false;
        if (node.type === 'CMP_EQ') cmp = a === b;
        if (node.type === 'CMP_NE') cmp = a !== b;
        if (node.type === 'CMP_GT') cmp = a > b;
        if (node.type === 'CMP_GE') cmp = a >= b;
        if (node.type === 'CMP_LT') cmp = a < b;
        if (node.type === 'CMP_LE') cmp = a <= b;
        rloOut = rloIn && cmp;
        valueText = `${a} vs ${b}`;
        break;
      }
      case 'MOVE': {
        const val = this.memory.readNumber(node.operand);
        if (rloIn && node.outOperand) this.memory.writeNumber(node.outOperand, val);
        rloOut = rloIn;
        valueText = `${Math.round(val)}`;
        break;
      }
      case 'ADD':
      case 'SUB':
      case 'MUL':
      case 'DIV': {
        const a = this.memory.readNumber(node.operand);
        const b = this.memory.readNumber(node.operand2 ?? '0');
        let res = 0;
        if (node.type === 'ADD') res = a + b;
        if (node.type === 'SUB') res = a - b;
        if (node.type === 'MUL') res = a * b;
        if (node.type === 'DIV') res = b !== 0 ? a / b : 0;
        if (rloIn && node.outOperand) this.memory.writeNumber(node.outOperand, res);
        rloOut = rloIn;
        valueText = `=${Number(res.toFixed(2))}`;
        break;
      }
      case 'NORM_X': {
        const minV = node.minVal ?? 0;
        const maxV = node.maxVal ?? 27648;
        const val = this.memory.readNumber(node.operand);
        const norm = maxV !== minV ? (val - minV) / (maxV - minV) : 0;
        if (rloIn && node.outOperand) this.memory.writeNumber(node.outOperand, norm);
        rloOut = rloIn;
        valueText = `${(norm * 100).toFixed(0)}%`;
        break;
      }
      case 'SCALE_X': {
        const minV = node.minVal ?? 0;
        const maxV = node.maxVal ?? 27648;
        const norm = this.memory.readNumber(node.operand);
        const scaled = minV + norm * (maxV - minV);
        if (rloIn && node.outOperand) this.memory.writeNumber(node.outOperand, scaled);
        rloOut = rloIn;
        valueText = `${Math.round(scaled)}`;
        break;
      }
      case 'PID_COMPACT': {
        // Real PI Controller with anti-windup: operand = Setpoint (0..100%), operand2 = Process Value tag (IW66), outOperand = Output (QW66)
        const sp = this.memory.readNumber(node.operand);
        const pvRaw = this.memory.readNumber(node.operand2 ?? 'IW66');
        const pvPct = (pvRaw / 27648) * 100;
        const kp = node.minVal ?? 3.2;
        const ki = node.maxVal ?? 0.45;
        const key = node.instanceDb ?? node.id;
        let integral = this.pidIntegrals.get(key) ?? 0;
        let outPct = 0;
        if (rloIn) {
          const err = sp - pvPct;
          integral = Math.max(-40, Math.min(100, integral + err * ki * (dtMs / 1000)));
          this.pidIntegrals.set(key, integral);
          outPct = Math.max(0, Math.min(100, kp * err + integral));
          if (node.outOperand) {
            this.memory.writeNumber(node.outOperand, Math.round((outPct / 100) * 27648));
          }
        } else {
          this.pidIntegrals.set(key, 0);
          if (node.outOperand) this.memory.writeNumber(node.outOperand, 0);
        }
        rloOut = rloIn;
        valueText = `PV=${pvPct.toFixed(0)}% → ${outPct.toFixed(0)}%`;
        break;
      }
    }

    mon[node.id] = { energizedIn: rloIn, energizedOut: rloOut, valueText };
    return rloOut;
  }
}
