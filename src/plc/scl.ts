import { PlcMemory } from './memory';

type TokKind =
  | 'IDENT'
  | 'NUMBER'
  | 'STRING'
  | 'OP'
  | 'LPAREN'
  | 'RPAREN'
  | 'COMMA'
  | 'SEMI'
  | 'ASSIGN'
  | 'EOF';

interface Token {
  kind: TokKind;
  val: string;
  line: number;
}

export type SclStmt =
  | { kind: 'assign'; target: string; expr: SclExpr }
  | {
      kind: 'if';
      branches: { cond: SclExpr; body: SclStmt[] }[];
      elseBody: SclStmt[];
    }
  | { kind: 'call'; name: string; args: SclExpr[] };

export type SclExpr =
  | { kind: 'num'; val: number }
  | { kind: 'bool'; val: boolean }
  | { kind: 'str'; val: string }
  | { kind: 'var'; name: string }
  | { kind: 'unary'; op: 'NOT' | '-'; arg: SclExpr }
  | { kind: 'binary'; op: string; left: SclExpr; right: SclExpr }
  | { kind: 'call'; name: string; args: SclExpr[] };

export interface SclCompileResult {
  stmts: SclStmt[];
  error?: string;
}

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;

  while (i < src.length) {
    const ch = src[i];
    if (ch === '\n') {
      line++;
      i++;
      continue;
    }
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    // Single-line comment //
    if (ch === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    // Block comment (* ... *)
    if (ch === '(' && src[i + 1] === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === ')')) {
        if (src[i] === '\n') line++;
        i++;
      }
      i += 2;
      continue;
    }
    // Quoted identifier / string "T1" or 'T1'
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      let s = '';
      while (i < src.length && src[i] !== quote) {
        s += src[i++];
      }
      i++;
      tokens.push({ kind: 'STRING', val: s, line });
      continue;
    }
    // Numbers
    if (/\d/.test(ch)) {
      let s = '';
      while (i < src.length && /[\d.]/.test(src[i])) s += src[i++];
      tokens.push({ kind: 'NUMBER', val: s, line });
      continue;
    }
    // Identifiers (including I0.0, DB1.NormVal, T1.Q)
    if (/[A-Za-z_]/.test(ch)) {
      let s = '';
      while (i < src.length && /[A-Za-z0-9_.]/.test(src[i])) s += src[i++];
      tokens.push({ kind: 'IDENT', val: s, line });
      continue;
    }
    // Two-char operators
    const two = src.slice(i, i + 2);
    if (two === ':=') {
      tokens.push({ kind: 'ASSIGN', val: ':=', line });
      i += 2;
      continue;
    }
    if (two === '<>' || two === '<=' || two === '>=') {
      tokens.push({ kind: 'OP', val: two, line });
      i += 2;
      continue;
    }
    if (ch === '(') {
      tokens.push({ kind: 'LPAREN', val: '(', line });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ kind: 'RPAREN', val: ')', line });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ kind: 'COMMA', val: ',', line });
      i++;
      continue;
    }
    if (ch === ';') {
      tokens.push({ kind: 'SEMI', val: ';', line });
      i++;
      continue;
    }
    if ('=<>+-*/'.includes(ch)) {
      tokens.push({ kind: 'OP', val: ch, line });
      i++;
      continue;
    }
    throw new Error(`Строка ${line}: неизвестный символ '${ch}'`);
  }

  tokens.push({ kind: 'EOF', val: '', line });
  return tokens;
}

class SclParser {
  private pos = 0;
  constructor(private readonly tokens: Token[]) {}

  private peek(): Token {
    return this.tokens[this.pos] ?? this.tokens[this.tokens.length - 1];
  }

  private next(): Token {
    const t = this.peek();
    if (this.pos < this.tokens.length - 1) this.pos++;
    return t;
  }

  private matchKeyword(kw: string): boolean {
    const t = this.peek();
    if (t.kind === 'IDENT' && t.val.toUpperCase() === kw) {
      this.next();
      return true;
    }
    return false;
  }

  private expectKeyword(kw: string): void {
    const t = this.peek();
    if (t.kind === 'IDENT' && t.val.toUpperCase() === kw) {
      this.next();
      return;
    }
    throw new Error(`Строка ${t.line}: ожидалось '${kw}', получено '${t.val || 'конец файла'}'`);
  }

  public parseProgram(): SclStmt[] {
    const stmts: SclStmt[] = [];
    while (this.peek().kind !== 'EOF') {
      if (this.peek().kind === 'SEMI') {
        this.next();
        continue;
      }
      stmts.push(this.parseStmt());
    }
    return stmts;
  }

  private parseStmt(): SclStmt {
    const t = this.peek();
    if (t.kind === 'IDENT' && t.val.toUpperCase() === 'IF') {
      return this.parseIf();
    }
    if (t.kind === 'IDENT' || t.kind === 'STRING') {
      const id = this.next();
      if (this.peek().kind === 'ASSIGN') {
        this.next();
        const expr = this.parseOr();
        if (this.peek().kind === 'SEMI') this.next();
        return { kind: 'assign', target: id.val, expr };
      }
      if (this.peek().kind === 'LPAREN') {
        const args = this.parseArgList();
        if (this.peek().kind === 'SEMI') this.next();
        return { kind: 'call', name: id.val.toUpperCase(), args };
      }
      throw new Error(`Строка ${id.line}: ожидалось ':=' или '(' после '${id.val}'`);
    }
    throw new Error(`Строка ${t.line}: неожиданная конструкция '${t.val}'`);
  }

  private parseIf(): SclStmt {
    this.expectKeyword('IF');
    const branches: { cond: SclExpr; body: SclStmt[] }[] = [];
    const firstCond = this.parseOr();
    this.expectKeyword('THEN');
    branches.push({ cond: firstCond, body: this.parseBlock(['ELSIF', 'ELSE', 'END_IF']) });

    while (this.matchKeyword('ELSIF')) {
      const cond = this.parseOr();
      this.expectKeyword('THEN');
      branches.push({ cond, body: this.parseBlock(['ELSIF', 'ELSE', 'END_IF']) });
    }

    let elseBody: SclStmt[] = [];
    if (this.matchKeyword('ELSE')) {
      elseBody = this.parseBlock(['END_IF']);
    }
    this.expectKeyword('END_IF');
    if (this.peek().kind === 'SEMI') this.next();
    return { kind: 'if', branches, elseBody };
  }

  private parseBlock(terminators: string[]): SclStmt[] {
    const list: SclStmt[] = [];
    while (this.peek().kind !== 'EOF') {
      const t = this.peek();
      if (t.kind === 'IDENT' && terminators.includes(t.val.toUpperCase())) {
        break;
      }
      if (t.kind === 'SEMI') {
        this.next();
        continue;
      }
      list.push(this.parseStmt());
    }
    return list;
  }

  private parseArgList(): SclExpr[] {
    this.next(); // '('
    const args: SclExpr[] = [];
    if (this.peek().kind !== 'RPAREN') {
      while (true) {
        args.push(this.parseOr());
        if (this.peek().kind === 'COMMA') {
          this.next();
        } else {
          break;
        }
      }
    }
    if (this.peek().kind !== 'RPAREN') {
      throw new Error(`Строка ${this.peek().line}: ожидалась ')'`);
    }
    this.next();
    return args;
  }

  private parseOr(): SclExpr {
    let left = this.parseXor();
    while (this.matchKeyword('OR')) {
      left = { kind: 'binary', op: 'OR', left, right: this.parseXor() };
    }
    return left;
  }

  private parseXor(): SclExpr {
    let left = this.parseAnd();
    while (this.matchKeyword('XOR')) {
      left = { kind: 'binary', op: 'XOR', left, right: this.parseAnd() };
    }
    return left;
  }

  private parseAnd(): SclExpr {
    let left = this.parseCompare();
    while (this.matchKeyword('AND')) {
      left = { kind: 'binary', op: 'AND', left, right: this.parseCompare() };
    }
    return left;
  }

  private parseCompare(): SclExpr {
    let left = this.parseAdd();
    const t = this.peek();
    if (t.kind === 'OP' && ['=', '<>', '<', '<=', '>', '>='].includes(t.val)) {
      this.next();
      left = { kind: 'binary', op: t.val, left, right: this.parseAdd() };
    }
    return left;
  }

  private parseAdd(): SclExpr {
    let left = this.parseMul();
    while (this.peek().kind === 'OP' && (this.peek().val === '+' || this.peek().val === '-')) {
      const op = this.next().val;
      left = { kind: 'binary', op, left, right: this.parseMul() };
    }
    return left;
  }

  private parseMul(): SclExpr {
    let left = this.parseUnary();
    while (this.peek().kind === 'OP' && (this.peek().val === '*' || this.peek().val === '/')) {
      const op = this.next().val;
      left = { kind: 'binary', op, left, right: this.parseUnary() };
    }
    return left;
  }

  private parseUnary(): SclExpr {
    if (this.matchKeyword('NOT')) {
      return { kind: 'unary', op: 'NOT', arg: this.parseUnary() };
    }
    if (this.peek().kind === 'OP' && this.peek().val === '-') {
      this.next();
      return { kind: 'unary', op: '-', arg: this.parseUnary() };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): SclExpr {
    const t = this.peek();
    if (t.kind === 'NUMBER') {
      this.next();
      return { kind: 'num', val: parseFloat(t.val) };
    }
    if (t.kind === 'STRING') {
      this.next();
      return { kind: 'str', val: t.val };
    }
    if (t.kind === 'IDENT') {
      const upper = t.val.toUpperCase();
      if (upper === 'TRUE') {
        this.next();
        return { kind: 'bool', val: true };
      }
      if (upper === 'FALSE') {
        this.next();
        return { kind: 'bool', val: false };
      }
      this.next();
      if (this.peek().kind === 'LPAREN') {
        const args = this.parseArgList();
        return { kind: 'call', name: upper, args };
      }
      return { kind: 'var', name: t.val };
    }
    if (t.kind === 'LPAREN') {
      this.next();
      const expr = this.parseOr();
      if (this.peek().kind !== 'RPAREN') {
        throw new Error(`Строка ${this.peek().line}: ожидалась закрывающая ')'`);
      }
      this.next();
      return expr;
    }
    throw new Error(`Строка ${t.line}: неожиданное выражение '${t.val}'`);
  }
}

export function compileScl(source: string): SclCompileResult {
  try {
    const tokens = tokenize(source);
    const parser = new SclParser(tokens);
    return { stmts: parser.parseProgram() };
  } catch (err) {
    return { stmts: [], error: err instanceof Error ? err.message : String(err) };
  }
}

function toBool(v: number | boolean | string): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  return v.length > 0 && v !== '0' && v.toUpperCase() !== 'FALSE';
}

function toNum(v: number | boolean | string): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const n = parseFloat(v);
  return Number.isNaN(n) ? 0 : n;
}

function exprName(expr: SclExpr): string {
  if (expr.kind === 'str') return expr.val;
  if (expr.kind === 'var') return expr.name;
  return 'T1';
}

function evalExpr(expr: SclExpr, mem: PlcMemory): number | boolean | string {
  switch (expr.kind) {
    case 'num':
      return expr.val;
    case 'bool':
      return expr.val;
    case 'str': {
      // Support real TIA Portal quoted symbolic tag names like "Start_Btn" or "Conv_Motor"
      const resolved = mem.resolveAddress(expr.val).toUpperCase();
      if (resolved !== expr.val.toUpperCase() || /^([IQM])(\d+)\.([0-7])$/.test(resolved) || resolved.startsWith('DB') || resolved.endsWith('.Q')) {
        if (resolved.endsWith('.Q') || /^([IQM])(\d+)\.([0-7])$/.test(resolved)) {
          return mem.readBool(expr.val);
        }
        return mem.readNumber(expr.val);
      }
      return expr.val;
    }
    case 'var': {
      const addr = mem.resolveAddress(expr.name).toUpperCase();
      if (addr.endsWith('.Q') || /^([IQM])(\d+)\.([0-7])$/.test(addr)) {
        return mem.readBool(expr.name);
      }
      return mem.readNumber(expr.name);
    }
    case 'unary': {
      const v = evalExpr(expr.arg, mem);
      return expr.op === 'NOT' ? !toBool(v) : -toNum(v);
    }
    case 'binary': {
      const l = evalExpr(expr.left, mem);
      const r = evalExpr(expr.right, mem);
      switch (expr.op) {
        case 'AND':
          return toBool(l) && toBool(r);
        case 'OR':
          return toBool(l) || toBool(r);
        case 'XOR':
          return toBool(l) !== toBool(r);
        case '=':
          return toNum(l) === toNum(r);
        case '<>':
          return toNum(l) !== toNum(r);
        case '<':
          return toNum(l) < toNum(r);
        case '<=':
          return toNum(l) <= toNum(r);
        case '>':
          return toNum(l) > toNum(r);
        case '>=':
          return toNum(l) >= toNum(r);
        case '+':
          return toNum(l) + toNum(r);
        case '-':
          return toNum(l) - toNum(r);
        case '*':
          return toNum(l) * toNum(r);
        case '/': {
          const d = toNum(r);
          return d !== 0 ? toNum(l) / d : 0;
        }
        default:
          return 0;
      }
    }
    case 'call': {
      if (expr.name === 'NORM_X' && expr.args.length >= 3) {
        const val = toNum(evalExpr(expr.args[0], mem));
        const mn = toNum(evalExpr(expr.args[1], mem));
        const mx = toNum(evalExpr(expr.args[2], mem));
        return mx !== mn ? (val - mn) / (mx - mn) : 0;
      }
      if (expr.name === 'SCALE_X' && expr.args.length >= 3) {
        const norm = toNum(evalExpr(expr.args[0], mem));
        const mn = toNum(evalExpr(expr.args[1], mem));
        const mx = toNum(evalExpr(expr.args[2], mem));
        return mn + norm * (mx - mn);
      }
      if (expr.name === 'LIMIT' && expr.args.length >= 3) {
        const mn = toNum(evalExpr(expr.args[0], mem));
        const val = toNum(evalExpr(expr.args[1], mem));
        const mx = toNum(evalExpr(expr.args[2], mem));
        return Math.max(mn, Math.min(mx, val));
      }
      return 0;
    }
  }
}

export function executeScl(stmts: SclStmt[], mem: PlcMemory, dtMs: number): void {
  for (const s of stmts) {
    if (s.kind === 'assign') {
      const val = evalExpr(s.expr, mem);
      const addr = mem.resolveAddress(s.target).toUpperCase();
      if (/^([IQM])(\d+)\.([0-7])$/.test(addr)) {
        mem.writeBool(s.target, toBool(val));
      } else if (typeof val === 'boolean' && addr.startsWith('DB')) {
        mem.writeBool(s.target, val);
      } else {
        mem.writeNumber(s.target, toNum(val));
      }
    } else if (s.kind === 'if') {
      let matched = false;
      for (const b of s.branches) {
        if (toBool(evalExpr(b.cond, mem))) {
          executeScl(b.body, mem, dtMs);
          matched = true;
          break;
        }
      }
      if (!matched && s.elseBody.length > 0) {
        executeScl(s.elseBody, mem, dtMs);
      }
    } else if (s.kind === 'call') {
      // IEC Timers & Counters in SCL: TON("T1", IN, PT_MS), TP("T2", IN, PT_MS), CTU("C1", CU, R, PV)
      if ((s.name === 'TON' || s.name === 'TOF' || s.name === 'TP') && s.args.length >= 3) {
        const id = exprName(s.args[0]);
        const inp = toBool(evalExpr(s.args[1], mem));
        const pt = Math.max(0, toNum(evalExpr(s.args[2], mem)));
        const inst = mem.getOrCreateTimer(id, pt);
        if (s.name === 'TON') {
          if (inp) {
            inst.etMs = Math.min(pt, inst.etMs + dtMs);
            inst.q = inst.etMs >= pt;
            inst.running = !inst.q;
          } else {
            inst.etMs = 0;
            inst.q = false;
            inst.running = false;
          }
        } else if (s.name === 'TOF') {
          if (inp) {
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
        } else if (s.name === 'TP') {
          if (inp && !inst.inPrev && !inst.running) {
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
          } else if (!inp) {
            inst.etMs = 0;
          }
        }
        inst.inPrev = inp;
      } else if (s.name === 'CTU' && s.args.length >= 4) {
        const id = exprName(s.args[0]);
        const cu = toBool(evalExpr(s.args[1], mem));
        const rst = toBool(evalExpr(s.args[2], mem));
        const pv = toNum(evalExpr(s.args[3], mem));
        const inst = mem.getOrCreateCounter(id, pv);
        if (rst) inst.cv = 0;
        else if (cu && !inst.cuPrev) inst.cv += 1;
        inst.cuPrev = cu;
        inst.q = inst.cv >= pv;
      }
    }
  }
}
