import React, { useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { InstructionType, PlcNode, PlcTag } from '../plc/types';

interface ElementModalProps {
  node: PlcNode;
  isNew: boolean;
  tags: PlcTag[];
  onSave: (updated: PlcNode) => void;
  onDelete?: () => void;
  onClose: () => void;
}

const INSTRUCTION_GROUPS: { label: string; items: { type: InstructionType; name: string }[] }[] = [
  {
    label: 'Контакты и фронты',
    items: [
      { type: 'NO', name: '—| |— Контакт NO' },
      { type: 'NC', name: '—|/|— Контакт NC' },
      { type: 'P_TRIG', name: '—|P|— Фронт (R_TRIG)' },
      { type: 'N_TRIG', name: '—|N|— Спад (F_TRIG)' }
    ]
  },
  {
    label: 'Катушки',
    items: [
      { type: 'COIL', name: '—( )— Катушка (Присвоить)' },
      { type: 'SET', name: '—(S)— Установить (SET)' },
      { type: 'RESET', name: '—(R)— Сбросить (RESET)' }
    ]
  },
  {
    label: 'Таймеры и счётчики IEC',
    items: [
      { type: 'TON', name: 'TON — Задержка включения' },
      { type: 'TOF', name: 'TOF — Задержка выключения' },
      { type: 'TP', name: 'TP — Импульсный таймер' },
      { type: 'CTU', name: 'CTU — Счётчик вверх' },
      { type: 'CTD', name: 'CTD — Счётчик вниз' }
    ]
  },
  {
    label: 'Сравнение и математика / Аналоги',
    items: [
      { type: 'CMP_EQ', name: '== Равно' },
      { type: 'CMP_GT', name: '> Больше' },
      { type: 'CMP_LT', name: '< Меньше' },
      { type: 'MOVE', name: 'MOVE — Копировать значение' },
      { type: 'ADD', name: 'ADD — Сложение' },
      { type: 'SUB', name: 'SUB — Вычитание' },
      { type: 'NORM_X', name: 'NORM_X — Нормализация 0..1' },
      { type: 'SCALE_X', name: 'SCALE_X — Масштабирование' },
      { type: 'PID_COMPACT', name: 'PID_Compact — ПИД-регулятор' }
    ]
  }
];

export const ElementModal: React.FC<ElementModalProps> = ({
  node,
  isNew,
  tags,
  onSave,
  onDelete,
  onClose
}) => {
  const [type, setType] = useState<InstructionType>(node.type);
  const [operand, setOperand] = useState<string>(node.operand);
  const [operand2, setOperand2] = useState<string>(node.operand2 ?? '');
  const [outOperand, setOutOperand] = useState<string>(node.outOperand ?? '');
  const [preset, setPreset] = useState<number>(node.preset ?? 1000);
  const [minVal, setMinVal] = useState<number>(node.minVal ?? 0);
  const [maxVal, setMaxVal] = useState<number>(node.maxVal ?? 27648);

  const isTimer = type === 'TON' || type === 'TOF' || type === 'TP';
  const isCounter = type === 'CTU' || type === 'CTD';
  const isCompare = type.startsWith('CMP_') || type === 'PID_COMPACT';
  const isMath = type === 'ADD' || type === 'SUB' || type === 'MUL' || type === 'DIV';
  const isScale = type === 'NORM_X' || type === 'SCALE_X' || type === 'PID_COMPACT';
  const isMove = type === 'MOVE';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...node,
      type,
      operand: operand.trim() || 'I0.0',
      operand2: operand2.trim() || undefined,
      outOperand: outOperand.trim() || undefined,
      preset: isTimer || isCounter ? Number(preset) || 0 : undefined,
      minVal: isScale ? Number(minVal) : undefined,
      maxVal: isScale ? Number(maxVal) : undefined,
      instanceDb: isTimer || isCounter ? operand.trim() || node.id : node.instanceDb
    });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form
        className="modal-sheet"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 12
          }}
        >
          <strong style={{ fontSize: 15 }}>
            {isNew ? 'Добавить элемент ПЛК' : 'Настройка элемента'}
          </strong>
          <button type="button" className="btn btn-icon" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="field-group">
          <label className="field-label">Инструкция S7-1200</label>
          <select
            className="field-select"
            value={type}
            onChange={(e) => {
              const next = e.target.value as InstructionType;
              setType(next);
              if (next === 'TON' || next === 'TOF' || next === 'TP') {
                if (!operand.startsWith('T')) setOperand('T1');
                setPreset(1500);
              } else if (next === 'CTU' || next === 'CTD') {
                if (!operand.startsWith('C')) setOperand('C1');
                setPreset(4);
              }
            }}
          >
            {INSTRUCTION_GROUPS.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.items.map((it) => (
                  <option key={it.type} value={it.type}>
                    {it.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        <div className="field-group">
          <label className="field-label">
            {isTimer
              ? 'Экземпляр таймера (например T1, T2)'
              : isCounter
                ? 'Экземпляр счётчика (например C1)'
                : 'Операнд / Тег (I0.0, Q0.0, M0.0, T1.Q, IW64, DB1.Val)'}
          </label>
          <input
            className="field-input"
            value={operand}
            onChange={(e) => setOperand(e.target.value)}
            placeholder="Например: I0.0 или Q0.0"
          />
          {!isTimer && !isCounter && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
              {tags.slice(0, 13).map((t) => (
                <button
                  key={t.address}
                  type="button"
                  className="hud-pill"
                  onClick={() => setOperand(t.address)}
                >
                  {t.address} ({t.name})
                </button>
              ))}
              <button type="button" className="hud-pill" onClick={() => setOperand('T1.Q')}>
                T1.Q
              </button>
              <button type="button" className="hud-pill" onClick={() => setOperand('C1.Q')}>
                C1.Q
              </button>
            </div>
          )}
        </div>

        {(isTimer || isCounter) && (
          <div className="field-group">
            <label className="field-label">
              {isTimer ? 'Уставка времени PT (миллисекунды)' : 'Уставка счёта PV (штук)'}
            </label>
            <input
              type="number"
              className="field-input"
              value={preset}
              onChange={(e) => setPreset(Number(e.target.value))}
            />
          </div>
        )}

        {(isCounter || isCompare || isMath) && (
          <div className="field-group">
            <label className="field-label">
              {isCounter ? 'Вход сброса R (например I0.5)' : 'Второй операнд / число (IN2)'}
            </label>
            <input
              className="field-input"
              value={operand2}
              onChange={(e) => setOperand2(e.target.value)}
              placeholder={isCounter ? 'I0.5' : '1000'}
            />
          </div>
        )}

        {(isMove || isMath || isScale) && (
          <div className="field-group">
            <label className="field-label">Куда записать результат (OUT, например QW64 или DB1.NormVal)</label>
            <input
              className="field-input"
              value={outOperand}
              onChange={(e) => setOutOperand(e.target.value)}
              placeholder="QW64"
            />
          </div>
        )}

        {isScale && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div className="field-group">
              <label className="field-label">MIN</label>
              <input
                type="number"
                className="field-input"
                value={minVal}
                onChange={(e) => setMinVal(Number(e.target.value))}
              />
            </div>
            <div className="field-group">
              <label className="field-label">MAX</label>
              <input
                type="number"
                className="field-input"
                value={maxVal}
                onChange={(e) => setMaxVal(Number(e.target.value))}
              />
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
          {!isNew && onDelete && (
            <button type="button" className="btn btn-danger" onClick={onDelete}>
              <Trash2 size={14} /> Удалить
            </button>
          )}
          <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>
            Сохранить
          </button>
        </div>
      </form>
    </div>
  );
};
