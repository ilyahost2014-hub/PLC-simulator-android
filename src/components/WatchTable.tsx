import React, { useState } from 'react';
import { Lock, Plus, Unlock } from 'lucide-react';
import { S71200Engine } from '../plc/engine';
import { PlcDataType, PlcTag } from '../plc/types';

interface WatchTableProps {
  engine: S71200Engine;
  tags: PlcTag[];
  tick: number;
  onAddTag?: (tag: PlcTag) => void;
}

export const WatchTable: React.FC<WatchTableProps> = ({ engine, tags, onAddTag }) => {
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAddr, setNewAddr] = useState('DB1.MyVar');
  const [newType, setNewType] = useState<PlcDataType>('Int');

  const mem = engine.memory;

  const toggleForceBool = (addr: string) => {
    if (mem.isForced(addr)) {
      mem.setForce(addr, null);
    } else {
      const cur = mem.readBool(addr);
      mem.setForce(addr, !cur);
    }
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddTag || !newAddr.trim()) return;
    onAddTag({
      name: newName.trim() || newAddr.trim(),
      address: newAddr.trim(),
      dataType: newType,
      comment: 'Пользовательский тег / DB'
    });
    setNewName('');
    setNewAddr('DB1.Var2');
    setShowAdd(false);
  };

  return (
    <div>
      <div
        style={{
          fontSize: 11,
          color: '#94a3b8',
          marginBottom: 8,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}
      >
        <span>Watch Table — цикл {engine.diagnostics.cycleTimeMs} мс</span>
        {onAddTag && (
          <button
            type="button"
            className="btn btn-primary"
            style={{ padding: '4px 8px', fontSize: 11 }}
            onClick={() => setShowAdd((v) => !v)}
          >
            <Plus size={12} /> Тег / DB
          </button>
        )}
      </div>

      {showAdd && (
        <form className="net-card" style={{ padding: 10, marginBottom: 10 }} onSubmit={handleCreate}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 6 }}>
            <input
              className="field-input"
              placeholder="Имя (SpeedSP)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <input
              className="field-input"
              placeholder="Адрес (M1.0 / DB1.X)"
              value={newAddr}
              onChange={(e) => setNewAddr(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <select
              className="field-select"
              value={newType}
              onChange={(e) => setNewType(e.target.value as PlcDataType)}
              style={{ flex: 1 }}
            >
              <option value="Bool">Bool</option>
              <option value="Int">Int</option>
              <option value="Real">Real</option>
              <option value="DInt">DInt</option>
            </select>
            <button type="submit" className="btn btn-primary">
              Добавить
            </button>
          </div>
        </form>
      )}

      {tags.map((tag) => {
        const isBool = tag.dataType === 'Bool';
        const val = isBool ? mem.readBool(tag.address) : mem.readNumber(tag.address);
        const forced = mem.isForced(tag.address);

        return (
          <div key={tag.address} className="watch-row">
            <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#38bdf8' }}>
              {tag.address}
            </span>
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontWeight: 600,
                  fontSize: 12,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis'
                }}
              >
                {tag.name}
              </div>
              <div style={{ fontSize: 10, color: '#94a3b8' }}>{tag.comment}</div>
            </div>
            <span className={`badge-val ${isBool ? (val ? 'on' : '') : ''}`}>
              {isBool ? (val ? 'TRUE (1)' : 'FALSE') : Number(val).toFixed(tag.dataType === 'Real' ? 2 : 0)}
            </span>
            {isBool ? (
              <button
                type="button"
                className={`btn ${forced ? 'btn-stop' : ''}`}
                style={{ padding: '4px 6px', fontSize: 10 }}
                onClick={() => toggleForceBool(tag.address)}
                title="Форсировать бит"
              >
                {forced ? <Lock size={11} /> : <Unlock size={11} />}
                {forced ? 'Снять' : 'Форс'}
              </button>
            ) : (
              <span style={{ fontSize: 10, color: '#64748b', textAlign: 'center' }}>{tag.dataType}</span>
            )}
          </div>
        );
      })}

      {(mem.timers.size > 0 || mem.counters.size > 0) && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#5eead4', marginBottom: 6 }}>
            Экземпляры таймеров и счётчиков (Instance DB)
          </div>
          {Array.from(mem.timers.entries()).map(([id, t]) => (
            <div key={id} className="watch-row">
              <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#fde68a' }}>{id}</span>
              <span style={{ fontSize: 11, color: '#cbd5e1' }}>
                ET: {(t.etMs / 1000).toFixed(2)}с / PT: {(t.ptMs / 1000).toFixed(2)}с
              </span>
              <span className={`badge-val ${t.q ? 'on' : ''}`}>Q={t.q ? '1' : '0'}</span>
              <span style={{ fontSize: 10, color: '#94a3b8' }}>IEC</span>
            </div>
          ))}
          {Array.from(mem.counters.entries()).map(([id, c]) => (
            <div key={id} className="watch-row">
              <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#c4b5fd' }}>{id}</span>
              <span style={{ fontSize: 11, color: '#cbd5e1' }}>
                CV: {c.cv} / PV: {c.pv}
              </span>
              <span className={`badge-val ${c.q ? 'on' : ''}`}>Q={c.q ? '1' : '0'}</span>
              <span style={{ fontSize: 10, color: '#94a3b8' }}>IEC</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
