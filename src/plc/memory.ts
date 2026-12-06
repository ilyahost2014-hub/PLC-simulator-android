import { CounterInstanceState, PlcTag, TimerInstanceState } from './types';

/**
 * Siemens S7-1200 Process Image & Data Block Memory.
 * Supports I, Q, M (bit, byte, word, dword/real in Big-Endian S7 order)
 * plus symbolic DB variables and IEC Timer/Counter instance DBs.
 */
export class PlcMemory {
  public readonly I = new Uint8Array(128);
  public readonly Q = new Uint8Array(128);
  public readonly M = new Uint8Array(256);

  private readonly viewI = new DataView(this.I.buffer);
  private readonly viewQ = new DataView(this.Q.buffer);
  private readonly viewM = new DataView(this.M.buffer);

  public readonly dbValues = new Map<string, number | boolean>();
  public readonly timers = new Map<string, TimerInstanceState>();
  public readonly counters = new Map<string, CounterInstanceState>();
  public readonly edgeMem = new Map<string, boolean>();
  public readonly forcedValues = new Map<string, number | boolean>();

  private tagMap = new Map<string, PlcTag>();

  public setTags(tags: PlcTag[]): void {
    this.tagMap.clear();
    for (const t of tags) {
      this.tagMap.set(t.name.toUpperCase(), t);
    }
  }

  public resetAll(): void {
    this.I.fill(0);
    this.Q.fill(0);
    this.M.fill(0);
    this.dbValues.clear();
    this.timers.clear();
    this.counters.clear();
    this.edgeMem.clear();
    this.forcedValues.clear();
  }

  public clearOutputs(): void {
    this.Q.fill(0);
  }

  public resolveAddress(operand: string): string {
    const trimmed = operand.trim();
    const tag = this.tagMap.get(trimmed.toUpperCase());
    return tag ? tag.address.trim() : trimmed;
  }

  public setForce(addressOrTag: string, value: number | boolean | null): void {
    const addr = this.resolveAddress(addressOrTag).toUpperCase();
    if (value === null) {
      this.forcedValues.delete(addr);
    } else {
      this.forcedValues.set(addr, value);
      if (typeof value === 'boolean') {
        this.writeBoolRaw(addr, value);
      } else {
        this.writeNumberRaw(addr, value);
      }
    }
  }

  public isForced(addressOrTag: string): boolean {
    const addr = this.resolveAddress(addressOrTag).toUpperCase();
    return this.forcedValues.has(addr);
  }

  public applyForces(): void {
    for (const [addr, val] of this.forcedValues.entries()) {
      if (typeof val === 'boolean') {
        this.writeBoolRaw(addr, val);
      } else {
        this.writeNumberRaw(addr, val);
      }
    }
  }

  public readBool(operand: string): boolean {
    const addr = this.resolveAddress(operand).toUpperCase();
    if (addr === 'TRUE' || addr === '1') return true;
    if (addr === 'FALSE' || addr === '0') return false;

    if (this.forcedValues.has(addr)) {
      return Boolean(this.forcedValues.get(addr));
    }

    // Timer / Counter .Q access (e.g. T1.Q, C1.Q)
    if (addr.endsWith('.Q')) {
      const base = addr.slice(0, -2);
      const t = this.timers.get(base);
      if (t) return t.q;
      const c = this.counters.get(base);
      if (c) return c.q;
    }

    const bitMatch = /^([IQM])(\d+)\.([0-7])$/.exec(addr);
    if (bitMatch) {
      const area = bitMatch[1];
      const byteIdx = parseInt(bitMatch[2], 10);
      const bitIdx = parseInt(bitMatch[3], 10);
      const buf = area === 'I' ? this.I : area === 'Q' ? this.Q : this.M;
      if (byteIdx >= 0 && byteIdx < buf.length) {
        return ((buf[byteIdx] >> bitIdx) & 1) === 1;
      }
      return false;
    }

    if (addr.startsWith('DB')) {
      return Boolean(this.dbValues.get(addr));
    }

    return this.readNumber(addr) !== 0;
  }

  public writeBool(operand: string, value: boolean): void {
    const addr = this.resolveAddress(operand).toUpperCase();
    if (this.forcedValues.has(addr)) return;
    this.writeBoolRaw(addr, value);
  }

  public writeBoolRaw(addrUpper: string, value: boolean): void {
    const bitMatch = /^([IQM])(\d+)\.([0-7])$/.exec(addrUpper);
    if (bitMatch) {
      const area = bitMatch[1];
      const byteIdx = parseInt(bitMatch[2], 10);
      const bitIdx = parseInt(bitMatch[3], 10);
      const buf = area === 'I' ? this.I : area === 'Q' ? this.Q : this.M;
      if (byteIdx >= 0 && byteIdx < buf.length) {
        if (value) {
          buf[byteIdx] |= 1 << bitIdx;
        } else {
          buf[byteIdx] &= ~(1 << bitIdx);
        }
      }
      return;
    }

    if (addrUpper.startsWith('DB')) {
      this.dbValues.set(addrUpper, value);
    }
  }

  public readNumber(operand: string): number {
    const trimmed = operand.trim();
    // Numeric literal
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
      return parseFloat(trimmed);
    }

    const addr = this.resolveAddress(trimmed).toUpperCase();

    if (this.forcedValues.has(addr)) {
      return Number(this.forcedValues.get(addr));
    }

    // Timer .ET or Counter .CV
    if (addr.endsWith('.ET')) {
      const t = this.timers.get(addr.slice(0, -3));
      return t ? Math.round(t.etMs) : 0;
    }
    if (addr.endsWith('.CV')) {
      const c = this.counters.get(addr.slice(0, -3));
      return c ? c.cv : 0;
    }

    // Bit read as 0/1
    if (/^([IQM])(\d+)\.([0-7])$/.test(addr)) {
      return this.readBool(addr) ? 1 : 0;
    }

    // Byte / Word / DWord / Real (e.g., IB0, IW64, QW64, MW10, MD20)
    const memMatch = /^([IQM])([BWD])(\d+)$/.exec(addr);
    if (memMatch) {
      const area = memMatch[1];
      const size = memMatch[2];
      const idx = parseInt(memMatch[3], 10);
      const view = area === 'I' ? this.viewI : area === 'Q' ? this.viewQ : this.viewM;
      const maxLen = area === 'M' ? this.M.length : this.I.length;
      if (size === 'B' && idx < maxLen) return view.getUint8(idx);
      if (size === 'W' && idx + 1 < maxLen) return view.getInt16(idx, false);
      if (size === 'D' && idx + 3 < maxLen) {
        // Check if tag is Real
        const tag = this.tagMap.get(trimmed.toUpperCase());
        if (tag && tag.dataType === 'Real') {
          return view.getFloat32(idx, false);
        }
        return view.getInt32(idx, false);
      }
      return 0;
    }

    if (addr.startsWith('DB')) {
      const v = this.dbValues.get(addr);
      return typeof v === 'number' ? v : v ? 1 : 0;
    }

    return 0;
  }

  public writeNumber(operand: string, value: number): void {
    const addr = this.resolveAddress(operand).toUpperCase();
    if (this.forcedValues.has(addr)) return;
    this.writeNumberRaw(addr, value, operand.trim());
  }

  public writeNumberRaw(addrUpper: string, value: number, originalOperand?: string): void {
    const memMatch = /^([IQM])([BWD])(\d+)$/.exec(addrUpper);
    if (memMatch) {
      const area = memMatch[1];
      const size = memMatch[2];
      const idx = parseInt(memMatch[3], 10);
      const view = area === 'I' ? this.viewI : area === 'Q' ? this.viewQ : this.viewM;
      const maxLen = area === 'M' ? this.M.length : this.I.length;
      if (size === 'B' && idx < maxLen) {
        view.setUint8(idx, Math.max(0, Math.min(255, Math.round(value))));
      } else if (size === 'W' && idx + 1 < maxLen) {
        view.setInt16(idx, Math.max(-32768, Math.min(32767, Math.round(value))), false);
      } else if (size === 'D' && idx + 3 < maxLen) {
        const tag = originalOperand ? this.tagMap.get(originalOperand.toUpperCase()) : undefined;
        if (tag && tag.dataType === 'Real') {
          view.setFloat32(idx, value, false);
        } else {
          view.setInt32(idx, Math.round(value), false);
        }
      }
      return;
    }

    if (addrUpper.startsWith('DB')) {
      this.dbValues.set(addrUpper, value);
    }
  }

  public getOrCreateTimer(id: string, ptMs: number): TimerInstanceState {
    const key = id.toUpperCase();
    let t = this.timers.get(key);
    if (!t) {
      t = { inPrev: false, q: false, etMs: 0, ptMs, running: false };
      this.timers.set(key, t);
    } else {
      t.ptMs = ptMs;
    }
    return t;
  }

  public getOrCreateCounter(id: string, pv: number): CounterInstanceState {
    const key = id.toUpperCase();
    let c = this.counters.get(key);
    if (!c) {
      c = { cuPrev: false, cdPrev: false, q: false, cv: 0, pv };
      this.counters.set(key, c);
    } else {
      c.pv = pv;
    }
    return c;
  }
}
