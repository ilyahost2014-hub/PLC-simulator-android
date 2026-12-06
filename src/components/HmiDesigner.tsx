import React, { useRef, useState } from 'react';
import {
  Edit3,
  Gauge,
  Hash,
  Lightbulb,
  Play,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Type,
  X
} from 'lucide-react';
import { S71200Engine } from '../plc/engine';
import { HmiButtonAction, HmiScreen, HmiWidget, HmiWidgetKind, PlcTag } from '../plc/types';

interface HmiDesignerProps {
  screen: HmiScreen;
  engine: S71200Engine;
  tags: PlcTag[];
  tick: number;
  onChangeScreen: (next: HmiScreen) => void;
}

export const DEFAULT_HMI_SCREEN: HmiScreen = {
  title: 'KTP700 — Панель оператора линии',
  widgets: [
    {
      id: 'hmi-lbl-1',
      kind: 'label',
      label: 'ЛИНИЯ КОНВЕЙЕРА #1 (S7-1200)',
      tag: '',
      x: 4,
      y: 4,
      w: 92,
      h: 12,
      color: '#5eead4'
    },
    {
      id: 'hmi-btn-start',
      kind: 'button',
      label: 'ПУСК (M0.0)',
      tag: 'M0.0',
      action: 'set',
      x: 4,
      y: 20,
      w: 28,
      h: 22,
      color: '#22c55e'
    },
    {
      id: 'hmi-btn-stop',
      kind: 'button',
      label: 'СТОП (M0.0)',
      tag: 'M0.0',
      action: 'reset',
      x: 36,
      y: 20,
      w: 28,
      h: 22,
      color: '#ef4444'
    },
    {
      id: 'hmi-lamp-run',
      kind: 'lamp',
      label: 'РАБОТА',
      tag: 'Q0.0',
      x: 70,
      y: 20,
      w: 26,
      h: 22,
      color: '#22c55e'
    },
    {
      id: 'hmi-lamp-fault',
      kind: 'lamp',
      label: 'АВАРИЯ',
      tag: 'Q0.4',
      x: 70,
      y: 46,
      w: 26,
      h: 22,
      color: '#ef4444'
    },
    {
      id: 'hmi-io-cnt',
      kind: 'iofield',
      label: 'Счётчик C1',
      tag: 'C1.CV',
      x: 4,
      y: 46,
      w: 30,
      h: 22,
      color: '#38bdf8',
      unit: 'шт'
    },
    {
      id: 'hmi-bar-vfd',
      kind: 'bargraph',
      label: 'ЧРП QW64',
      tag: 'QW64',
      x: 38,
      y: 46,
      w: 28,
      h: 22,
      color: '#00a19c',
      min: 0,
      max: 27648
    },
    {
      id: 'hmi-sld-vfd',
      kind: 'slider',
      label: 'Задание ЧРП (QW64)',
      tag: 'QW64',
      x: 4,
      y: 74,
      w: 92,
      h: 22,
      color: '#38bdf8',
      min: 0,
      max: 27648
    }
  ]
};

const COLORS = ['#22c55e', '#ef4444', '#38bdf8', '#f59e0b', '#00a19c', '#a855f7', '#e2e8f0'];

export const HmiDesigner: React.FC<HmiDesignerProps> = ({
  screen,
  engine,
  tags,
  onChangeScreen
}) => {
  const [designMode, setDesignMode] = useState<boolean>(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  const mem = engine.memory;
  const selectedWidget = screen.widgets.find((w) => w.id === selectedId) ?? null;

  const addWidget = (kind: HmiWidgetKind) => {
    const id = `hmi-${Date.now()}`;
    const base: HmiWidget = {
      id,
      kind,
      label:
        kind === 'button'
          ? 'Кнопка'
          : kind === 'lamp'
            ? 'Лампа'
            : kind === 'slider'
              ? 'Слайдер'
              : kind === 'bargraph'
                ? 'Шкала'
                : kind === 'iofield'
                  ? 'Значение'
                  : 'Заголовок',
      tag:
        kind === 'button'
          ? 'M0.0'
          : kind === 'lamp'
            ? 'Q0.0'
            : kind === 'slider' || kind === 'bargraph'
              ? 'QW64'
              : kind === 'iofield'
                ? 'C1.CV'
                : '',
      x: 8,
      y: 16,
      w: kind === 'slider' || kind === 'label' ? 60 : 28,
      h: kind === 'label' ? 12 : 22,
      color: kind === 'lamp' ? '#22c55e' : '#38bdf8',
      action: kind === 'button' ? 'momentary' : undefined,
      min: kind === 'slider' || kind === 'bargraph' ? 0 : undefined,
      max: kind === 'slider' || kind === 'bargraph' ? 27648 : undefined
    };
    onChangeScreen({ ...screen, widgets: [...screen.widgets, base] });
    setSelectedId(id);
    setDesignMode(true);
  };

  const updateWidget = (id: string, patch: Partial<HmiWidget>) => {
    onChangeScreen({
      ...screen,
      widgets: screen.widgets.map((w) => (w.id === id ? { ...w, ...patch } : w))
    });
  };

  const deleteWidget = (id: string) => {
    onChangeScreen({
      ...screen,
      widgets: screen.widgets.filter((w) => w.id !== id)
    });
    if (selectedId === id) setSelectedId(null);
  };

  // Drag handler in Design Mode
  const handlePointerDown = (e: React.PointerEvent, w: HmiWidget) => {
    if (!designMode) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      id: w.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: w.x,
      origY: w.y,
      moved: false
    };
    setSelectedId(w.id);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const dxPct = ((e.clientX - d.startX) / rect.width) * 100;
    const dyPct = ((e.clientY - d.startY) / rect.height) * 100;
    if (Math.abs(dxPct) > 1 || Math.abs(dyPct) > 1) d.moved = true;

    const w = screen.widgets.find((item) => item.id === d.id);
    if (!w) return;
    const nx = Math.max(0, Math.min(100 - w.w, Math.round((d.origX + dxPct) / 2) * 2));
    const ny = Math.max(0, Math.min(100 - w.h, Math.round((d.origY + dyPct) / 2) * 2));
    updateWidget(d.id, { x: nx, y: ny });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  // Runtime HMI actions -> write directly into PLC memory
  const handleButtonDown = (w: HmiWidget) => {
    if (designMode || !w.tag) return;
    const act = w.action ?? 'momentary';
    if (act === 'momentary' || act === 'set') {
      mem.writeBool(w.tag, true);
    } else if (act === 'reset') {
      mem.writeBool(w.tag, false);
    } else if (act === 'toggle') {
      mem.writeBool(w.tag, !mem.readBool(w.tag));
    }
  };

  const handleButtonUp = (w: HmiWidget) => {
    if (designMode || !w.tag) return;
    if ((w.action ?? 'momentary') === 'momentary') {
      mem.writeBool(w.tag, false);
    }
  };

  return (
    <div>
      {/* Top HMI Mode Toolbar */}
      <div className="editor-toolbar">
        <div className="lang-switch">
          <button
            type="button"
            className={`lang-opt ${!designMode ? 'active' : ''}`}
            onClick={() => {
              setDesignMode(false);
              setSelectedId(null);
            }}
          >
            <Play size={11} style={{ marginRight: 4, verticalAlign: -1 }} />
            Runtime
          </button>
          <button
            type="button"
            className={`lang-opt ${designMode ? 'active' : ''}`}
            onClick={() => setDesignMode(true)}
          >
            <Edit3 size={11} style={{ marginRight: 4, verticalAlign: -1 }} />
            Дизайнер
          </button>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => onChangeScreen(JSON.parse(JSON.stringify(DEFAULT_HMI_SCREEN)))}
        >
          <Sparkles size={13} /> Шаблон HMI
        </button>
      </div>

      {/* Palette when in Design Mode */}
      {designMode && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 8 }}>
          <button type="button" className="btn" onClick={() => addWidget('button')}>
            <Square size={12} /> + Кнопка
          </button>
          <button type="button" className="btn" onClick={() => addWidget('lamp')}>
            <Lightbulb size={12} /> + Лампа
          </button>
          <button type="button" className="btn" onClick={() => addWidget('slider')}>
            <Sliders size={12} /> + Слайдер
          </button>
          <button type="button" className="btn" onClick={() => addWidget('bargraph')}>
            <Gauge size={12} /> + Шкала
          </button>
          <button type="button" className="btn" onClick={() => addWidget('iofield')}>
            <Hash size={12} /> + I/O Поле
          </button>
          <button type="button" className="btn" onClick={() => addWidget('label')}>
            <Type size={12} /> + Текст
          </button>
        </div>
      )}

      {/* Siemens KTP700 Bezel & Canvas */}
      <div
        style={{
          background: '#1e293b',
          border: '3px solid #334155',
          borderRadius: 14,
          padding: 8,
          boxShadow: 'inset 0 0 18px rgba(0,0,0,0.65)'
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 10,
            color: '#94a3b8',
            marginBottom: 6,
            padding: '0 4px'
          }}
        >
          <span style={{ fontWeight: 800, color: '#00a19c', letterSpacing: '0.06em' }}>
            SIMATIC HMI // KTP700
          </span>
          <span>{designMode ? 'Перетаскивай элементы пальцем' : 'Интерактивный режим'}</span>
        </div>

        <div
          ref={canvasRef}
          onClick={() => designMode && setSelectedId(null)}
          style={{
            position: 'relative',
            width: '100%',
            height: 250,
            background: designMode
              ? 'radial-gradient(circle, rgba(148,163,184,0.22) 1px, #090d16 1px) 0 0 / 16px 16px'
              : '#090d16',
            borderRadius: 8,
            border: '1px solid rgba(56, 189, 248, 0.25)',
            overflow: 'hidden',
            touchAction: designMode ? 'none' : 'manipulation'
          }}
        >
          {screen.widgets.map((w) => {
            const isSel = designMode && selectedId === w.id;
            const boolVal = w.tag ? mem.readBool(w.tag) : false;
            const numVal = w.tag ? mem.readNumber(w.tag) : 0;
            const minV = w.min ?? 0;
            const maxV = w.max ?? 27648;
            const pct = Math.max(0, Math.min(100, ((numVal - minV) / (maxV - minV || 1)) * 100));

            return (
              <div
                key={w.id}
                onPointerDown={(e) => handlePointerDown(e, w)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onClick={(e) => {
                  if (designMode) {
                    e.stopPropagation();
                    setSelectedId(w.id);
                  }
                }}
                style={{
                  position: 'absolute',
                  left: `${w.x}%`,
                  top: `${w.y}%`,
                  width: `${w.w}%`,
                  height: `${w.h}%`,
                  outline: isSel ? '2px dashed #38bdf8' : 'none',
                  outlineOffset: 2,
                  borderRadius: 8,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: designMode ? 'grab' : 'pointer'
                }}
              >
                {w.kind === 'label' && (
                  <div
                    style={{
                      width: '100%',
                      textAlign: 'center',
                      fontSize: 12,
                      fontWeight: 800,
                      color: w.color,
                      letterSpacing: '0.04em'
                    }}
                  >
                    {w.label}
                  </div>
                )}

                {w.kind === 'button' && (
                  <button
                    type="button"
                    onPointerDown={() => handleButtonDown(w)}
                    onPointerUp={() => handleButtonUp(w)}
                    onPointerLeave={() => handleButtonUp(w)}
                    style={{
                      width: '100%',
                      height: '100%',
                      borderRadius: 8,
                      border: `1.5px solid ${w.color}`,
                      background: boolVal ? w.color : `${w.color}28`,
                      color: boolVal ? '#04120a' : '#f8fafc',
                      fontWeight: 800,
                      fontSize: 11,
                      boxShadow: boolVal ? `0 0 14px ${w.color}88` : 'none',
                      pointerEvents: designMode ? 'none' : 'auto'
                    }}
                  >
                    {w.label}
                  </button>
                )}

                {w.kind === 'lamp' && (
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      borderRadius: 8,
                      background: '#111827',
                      border: '1px solid rgba(148,163,184,0.22)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 4
                    }}
                  >
                    <span
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: '50%',
                        background: boolVal ? w.color : '#1e293b',
                        border: `2px solid ${w.color}`,
                        boxShadow: boolVal ? `0 0 14px ${w.color}` : 'none'
                      }}
                    />
                    <span style={{ fontSize: 10, fontWeight: 700, color: '#cbd5e1' }}>
                      {w.label}
                    </span>
                  </div>
                )}

                {w.kind === 'iofield' && (
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      borderRadius: 8,
                      background: '#0f172a',
                      border: `1px solid ${w.color}80`,
                      padding: '4px 6px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      alignItems: 'center'
                    }}
                  >
                    <span style={{ fontSize: 9, color: '#94a3b8' }}>{w.label}</span>
                    <span
                      style={{
                        fontFamily: 'monospace',
                        fontSize: 14,
                        fontWeight: 800,
                        color: w.color
                      }}
                    >
                      {Math.round(numVal)} {w.unit ?? ''}
                    </span>
                  </div>
                )}

                {w.kind === 'bargraph' && (
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      borderRadius: 8,
                      background: '#0f172a',
                      border: '1px solid rgba(148,163,184,0.25)',
                      padding: 6,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between'
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 9,
                        color: '#cbd5e1'
                      }}
                    >
                      <span>{w.label}</span>
                      <span>{Math.round(pct)}%</span>
                    </div>
                    <div
                      style={{
                        width: '100%',
                        height: 12,
                        background: '#1e293b',
                        borderRadius: 4,
                        overflow: 'hidden'
                      }}
                    >
                      <div
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          background: w.color,
                          transition: 'width 0.1s linear'
                        }}
                      />
                    </div>
                  </div>
                )}

                {w.kind === 'slider' && (
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      borderRadius: 8,
                      background: '#111827',
                      border: '1px solid rgba(148,163,184,0.22)',
                      padding: '4px 10px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      gap: 2
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 10,
                        color: '#cbd5e1'
                      }}
                    >
                      <span>{w.label}</span>
                      <span style={{ fontFamily: 'monospace', color: w.color }}>
                        {Math.round(numVal)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={minV}
                      max={maxV}
                      value={Math.max(minV, Math.min(maxV, numVal))}
                      disabled={designMode}
                      onChange={(e) => {
                        if (w.tag) mem.writeNumber(w.tag, Number(e.target.value));
                      }}
                      style={{ width: '100%', accentColor: w.color }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Selected Widget Property Inspector in Design Mode */}
      {designMode && selectedWidget && (
        <div className="net-card" style={{ marginTop: 10, padding: 12 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 8
            }}
          >
            <strong style={{ fontSize: 13, color: '#5eead4' }}>
              Свойства: {selectedWidget.kind.toUpperCase()}
            </strong>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-danger"
                style={{ padding: '4px 8px' }}
                onClick={() => deleteWidget(selectedWidget.id)}
              >
                <Trash2 size={13} />
              </button>
              <button
                type="button"
                className="btn btn-icon"
                onClick={() => setSelectedId(null)}
              >
                <X size={14} />
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div className="field-group" style={{ marginBottom: 6 }}>
              <label className="field-label">Подпись</label>
              <input
                className="field-input"
                value={selectedWidget.label}
                onChange={(e) => updateWidget(selectedWidget.id, { label: e.target.value })}
              />
            </div>

            {selectedWidget.kind !== 'label' && (
              <div className="field-group" style={{ marginBottom: 6 }}>
                <label className="field-label">Привязка к тегу ПЛК</label>
                <input
                  className="field-input"
                  value={selectedWidget.tag}
                  onChange={(e) => updateWidget(selectedWidget.id, { tag: e.target.value })}
                  placeholder="M0.0 / Q0.0 / QW64"
                />
              </div>
            )}
          </div>

          {selectedWidget.kind !== 'label' && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
              {tags.slice(0, 12).map((t) => (
                <button
                  key={t.address}
                  type="button"
                  className="hud-pill"
                  onClick={() => updateWidget(selectedWidget.id, { tag: t.address })}
                >
                  {t.address}
                </button>
              ))}
              <button
                type="button"
                className="hud-pill"
                onClick={() => updateWidget(selectedWidget.id, { tag: 'C1.CV' })}
              >
                C1.CV
              </button>
            </div>
          )}

          {selectedWidget.kind === 'button' && selectedWidget.tag.trim().toUpperCase().startsWith('I') && (
            <div style={{ fontSize: 11, color: '#fde68a', background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.35)', borderRadius: 8, padding: '6px 8px', marginBottom: 8 }}>
              В реальном S7-1200 физические входы I0.* перезаписываются датчиками каждый цикл. Для кнопок HMI используй маркеры M0.0 или DB1!
            </div>
          )}
          {selectedWidget.kind === 'button' && (
            <div className="field-group" style={{ marginBottom: 8 }}>
              <label className="field-label">Действие кнопки</label>
              <select
                className="field-select"
                value={selectedWidget.action ?? 'momentary'}
                onChange={(e) =>
                  updateWidget(selectedWidget.id, { action: e.target.value as HmiButtonAction })
                }
              >
                <option value="momentary">Моментная (1 пока нажата)</option>
                <option value="toggle">Переключатель (Toggle 0/1)</option>
                <option value="set">Установить 1 (SET)</option>
                <option value="reset">Сбросить в 0 (RESET)</option>
              </select>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
            <div>
              <label className="field-label">Ширина ({selectedWidget.w}%)</label>
              <input
                type="range"
                min={16}
                max={96}
                value={selectedWidget.w}
                onChange={(e) => updateWidget(selectedWidget.id, { w: Number(e.target.value) })}
                style={{ width: '100%' }}
              />
            </div>
            <div>
              <label className="field-label">Высота ({selectedWidget.h}%)</label>
              <input
                type="range"
                min={10}
                max={50}
                value={selectedWidget.h}
                onChange={(e) => updateWidget(selectedWidget.id, { h: Number(e.target.value) })}
                style={{ width: '100%' }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="field-label" style={{ margin: 0 }}>
              Цвет:
            </span>
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => updateWidget(selectedWidget.id, { color: c })}
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: '50%',
                  background: c,
                  border: selectedWidget.color === c ? '2px solid #fff' : '1px solid #334155',
                  cursor: 'pointer'
                }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
