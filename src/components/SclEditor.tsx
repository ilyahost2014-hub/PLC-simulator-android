import React from 'react';
import { CheckCircle2, Code2, Sparkles, XCircle } from 'lucide-react';
import { compileScl, SclCompileResult } from '../plc/scl';

interface SclEditorProps {
  enabled: boolean;
  code: string;
  onChange: (enabled: boolean, code: string) => void;
}

const SAMPLE_SCL = `// Блок FC_SCL выполняется каждый цикл после OB1
// Пример: управление с HMI (M0.0) или кнопкой ПУСК (I0.0)
IF (I0.0 OR M0.0 OR Q0.0) AND NOT I0.1 AND I0.2 THEN
  Q0.0 := TRUE;
  Q0.1 := TRUE;
ELSE
  Q0.0 := FALSE;
  Q0.1 := FALSE;
END_IF;

// Импульсный сброс высокого брака (I0.4 -> Q0.2)
TP("T2", I0.4, 800);
Q0.2 := T2.Q;
`;

const SNIPPETS: { label: string; text: string }[] = [
  { label: 'IF..END_IF', text: 'IF I0.0 THEN\n  Q0.0 := TRUE;\nEND_IF;\n' },
  { label: 'TON()', text: 'TON("T1", I0.3, 2000);\n' },
  { label: 'TP()', text: 'TP("T2", I0.4, 800);\n' },
  { label: 'CTU()', text: 'CTU("C1", I0.3, I0.5, 5);\n' },
  { label: 'SCALE', text: 'DB1.NormVal := NORM_X(IW64, 0, 27648);\nQW64 := SCALE_X(DB1.NormVal, 6000, 27648);\n' },
  { label: ':=', text: ' := ' },
  { label: 'AND', text: ' AND ' },
  { label: 'OR', text: ' OR ' },
  { label: 'NOT', text: ' NOT ' }
];

export const SclEditor: React.FC<SclEditorProps> = ({ enabled, code, onChange }) => {
  const compileCheck: SclCompileResult = enabled && code.trim().length > 0 ? compileScl(code) : { stmts: [] };

  const insertSnippet = (text: string) => {
    const next = code.endsWith('\n') || code.length === 0 ? code + text : `${code}\n${text}`;
    onChange(true, next);
  };

  return (
    <div>
      <div className="editor-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className={`btn ${enabled ? 'btn-run' : ''}`}
            onClick={() => onChange(!enabled, code)}
          >
            <Code2 size={14} />
            {enabled ? 'FC_SCL: ВКЛ в цикле' : 'FC_SCL: ВЫКЛ'}
          </button>

          {enabled && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 11,
                fontWeight: 700,
                color: compileCheck.error ? '#fca5a5' : '#86efac'
              }}
            >
              {compileCheck.error ? <XCircle size={13} /> : <CheckCircle2 size={13} />}
              {compileCheck.error ? 'Ошибка' : 'SCL ОК'}
            </span>
          )}
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => onChange(true, SAMPLE_SCL)}
        >
          <Sparkles size={13} /> Пример SCL
        </button>
      </div>

      {/* Quick-insert mobile toolbar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
        {SNIPPETS.map((s) => (
          <button
            key={s.label}
            type="button"
            className="hud-pill"
            onClick={() => insertSnippet(s.text)}
          >
            + {s.label}
          </button>
        ))}
      </div>

      {compileCheck.error && (
        <div
          style={{
            marginBottom: 8,
            padding: '8px 10px',
            borderRadius: 8,
            background: 'rgba(239, 68, 68, 0.16)',
            border: '1px solid rgba(239, 68, 68, 0.5)',
            color: '#fca5a5',
            fontSize: 11,
            fontFamily: 'monospace'
          }}
        >
          {compileCheck.error}
        </div>
      )}

      <textarea
        value={code}
        onChange={(e) => onChange(enabled, e.target.value)}
        spellCheck={false}
        placeholder="// Напиши код на Siemens SCL (IF / THEN / TON / CTU / :=)..."
        style={{
          width: '100%',
          minHeight: 220,
          padding: 12,
          borderRadius: 10,
          background: '#090d16',
          border: '1px solid rgba(148, 163, 184, 0.28)',
          color: '#e2e8f0',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          fontSize: 12.5,
          lineHeight: 1.5,
          resize: 'vertical',
          outline: 'none'
        }}
      />

      <div style={{ marginTop: 6, fontSize: 11, color: '#94a3b8' }}>
        Поддерживаются теги (I0.0, Q0.0, M0.0, IW64, QW64, DB1.Val), таймеры TON/TOF/TP, счётчик CTU,
        чтение T1.Q / C1.CV, NORM_X и SCALE_X.
      </div>
    </div>
  );
};
