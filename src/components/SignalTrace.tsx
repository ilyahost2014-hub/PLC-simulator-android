import React, { useState } from 'react';
import { Pause, Play, Trash2 } from 'lucide-react';
import { TraceSample } from '../plc/types';

interface SignalTraceProps {
  samples: TraceSample[];
  paused: boolean;
  onTogglePause: () => void;
  onClear: () => void;
}

const DIGITAL_CHANNELS: { key: keyof TraceSample; label: string; color: string }[] = [
  { key: 'i00', label: 'I0.0 ПУСК', color: '#38bdf8' },
  { key: 'i03', label: 'I0.3 ФОТО', color: '#f59e0b' },
  { key: 'i04', label: 'I0.4 ВЫСОТА', color: '#a855f7' },
  { key: 'i06', label: 'I0.6 РОБОТ-ЗОНА', color: '#fb7185' },
  { key: 'q00', label: 'Q0.0 КОНВ.1', color: '#22c55e' },
  { key: 'q02', label: 'Q0.2 ТОЛКАТ.', color: '#f97316' },
  { key: 'q06', label: 'Q0.6 РОБОТ', color: '#2dd4bf' },
  { key: 'q04', label: 'Q0.4 АВАРИЯ', color: '#ef4444' }
];

export const SignalTrace: React.FC<SignalTraceProps> = ({
  samples,
  paused,
  onTogglePause,
  onClear
}) => {
  const [selectedKeys, setSelectedKeys] = useState<(keyof TraceSample)[]>([
    'i03',
    'i04',
    'q00',
    'q02',
    'q06'
  ]);

  const toggleChannel = (k: keyof TraceSample) => {
    setSelectedKeys((prev) =>
      prev.includes(k) ? prev.filter((item) => item !== k) : [...prev, k]
    );
  };

  const width = 340;
  const maxPoints = Math.max(2, samples.length);

  const buildStepPath = (key: keyof TraceSample, yBase: number, amp: number): string => {
    if (samples.length === 0) return '';
    let d = '';
    samples.forEach((s, idx) => {
      const x = (idx / (maxPoints - 1)) * width;
      const y = yBase - (Number(s[key]) > 0 ? amp : 0);
      if (idx === 0) {
        d += `M ${x.toFixed(1)} ${y.toFixed(1)}`;
      } else {
        const prevY = yBase - (Number(samples[idx - 1][key]) > 0 ? amp : 0);
        d += ` L ${x.toFixed(1)} ${prevY.toFixed(1)} L ${x.toFixed(1)} ${y.toFixed(1)}`;
      }
    });
    return d;
  };

  const buildAnalogPath = (yBase: number, amp: number): string => {
    if (samples.length === 0) return '';
    return samples
      .map((s, idx) => {
        const x = (idx / (maxPoints - 1)) * width;
        const y = yBase - (Math.max(0, Math.min(100, s.vfdPct)) / 100) * amp;
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const activeChannels = DIGITAL_CHANNELS.filter((c) => selectedKeys.includes(c.key));
  const rowH = 34;
  const svgH = Math.max(120, activeChannels.length * rowH + 64);

  return (
    <div>
      <div className="editor-toolbar">
        <span style={{ fontSize: 12, fontWeight: 700, color: '#5eead4' }}>
          TIA Trace — Осциллограф ({samples.length} точек)
        </span>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className={`btn ${paused ? 'btn-run' : 'btn-stop'}`}
            onClick={onTogglePause}
          >
            {paused ? <Play size={12} /> : <Pause size={12} />}
            {paused ? 'Запись' : 'Пауза'}
          </button>
          <button type="button" className="btn btn-icon" onClick={onClear} title="Очистить буфер">
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {/* Channel Filter Pills */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
        {DIGITAL_CHANNELS.map((ch) => {
          const active = selectedKeys.includes(ch.key);
          return (
            <button
              key={ch.key}
              type="button"
              className="hud-pill"
              onClick={() => toggleChannel(ch.key)}
              style={{
                borderColor: active ? ch.color : 'rgba(148,163,184,0.2)',
                color: active ? ch.color : '#64748b'
              }}
            >
              {ch.label}
            </button>
          );
        })}
      </div>

      {/* Live Oscilloscope Viewport */}
      <div
        style={{
          background: '#070b14',
          border: '1px solid rgba(56, 189, 248, 0.28)',
          borderRadius: 10,
          padding: 8,
          overflowX: 'auto'
        }}
      >
        <svg viewBox={`0 0 ${width} ${svgH}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
          {/* Vertical time grid */}
          {[0.2, 0.4, 0.6, 0.8].map((f) => (
            <line
              key={f}
              x1={width * f}
              y1={0}
              x2={width * f}
              y2={svgH}
              stroke="rgba(148,163,184,0.12)"
              strokeDasharray="3 3"
            />
          ))}

          {/* Digital Tracks */}
          {activeChannels.map((ch, idx) => {
            const yBase = (idx + 1) * rowH;
            return (
              <g key={ch.key}>
                <line x1={0} y1={yBase} x2={width} y2={yBase} stroke="rgba(148,163,184,0.16)" />
                <text x={4} y={yBase - 18} fill={ch.color} fontSize={9} fontFamily="monospace" fontWeight={700}>
                  {ch.label}
                </text>
                <path
                  d={buildStepPath(ch.key, yBase - 2, 14)}
                  fill="none"
                  stroke={ch.color}
                  strokeWidth={2}
                />
              </g>
            );
          })}

          {/* Analog Speed Track at bottom */}
          <g>
            <line
              x1={0}
              y1={svgH - 8}
              x2={width}
              y2={svgH - 8}
              stroke="rgba(56, 189, 248, 0.35)"
            />
            <text
              x={4}
              y={svgH - 42}
              fill="#38bdf8"
              fontSize={9}
              fontFamily="monospace"
              fontWeight={700}
            >
              СКОРОСТЬ ЧРП (0..100%)
            </text>
            <path
              d={buildAnalogPath(svgH - 10, 32)}
              fill="none"
              stroke="#38bdf8"
              strokeWidth={2}
            />
          </g>
        </svg>
      </div>
    </div>
  );
};
