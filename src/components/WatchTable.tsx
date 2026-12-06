import React from 'react';
import { Lock, Unlock } from 'lucide-react';
import { S71200Engine } from '../plc/engine';
import { PlcTag } from '../plc/types';

interface WatchTableProps {
  engine: S71200Engine;
  tags: PlcTag[];
  tick: number;
}

export const WatchTable: React.FC<WatchTableProps> = ({ engine, tags }) => {
  const mem = engine.memory;

  const toggleForceBool = (addr: string) => {
    if (mem.isForced(addr)) {
      mem.setForce(addr, null);
    } else {
      const cur = mem.readBool(addr);
      mem.setForce(addr, !cur);
    }
  };

  return (
    <div>
      <div
        style={{
          fontSize: 11,
          color: '#94a3b8',
          marginBottom: 8,
          display: 'flex',
          justifyContent: 'space-between'
        }}
      >
        <span>Таблица наблюдения (Watch Table) — онлайн</span>
        <span>Цикл: {engine.diagnostics.cycleTimeMs} мс</span>
      </div>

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
              <div style={{ fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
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

      {/* Live Timers & Counters DBs */}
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
