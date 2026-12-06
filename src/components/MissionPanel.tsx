import React, { useState } from 'react';
import { CheckCircle2, Circle, Lightbulb, Sparkles } from 'lucide-react';
import { MissionDefinition, MissionObjective } from '../levels/missions';

interface MissionPanelProps {
  missions: MissionDefinition[];
  activeMission: MissionDefinition;
  objectives: MissionObjective[];
  onSelectMission: (mission: MissionDefinition) => void;
  onLoadSolution: () => void;
  onResetStarter: () => void;
}

export const MissionPanel: React.FC<MissionPanelProps> = ({
  missions,
  activeMission,
  objectives,
  onSelectMission,
  onLoadSolution,
  onResetStarter
}) => {
  const [showHint, setShowHint] = useState(false);
  const allDone = objectives.length > 0 && objectives.every((o) => o.done);

  return (
    <div>
      {/* Mission Level Selector Pills */}
      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 8, marginBottom: 8 }}>
        {missions.map((m) => (
          <button
            key={m.id}
            type="button"
            className={`btn ${m.id === activeMission.id ? 'btn-primary' : ''}`}
            style={{ whiteSpace: 'nowrap' }}
            onClick={() => {
              setShowHint(false);
              onSelectMission(m);
            }}
          >
            Ур. {m.level}
          </button>
        ))}
      </div>

      {/* Mission Brief Card */}
      <div className="net-card" style={{ padding: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <strong style={{ fontSize: 14, color: '#f8fafc' }}>
            Уровень {activeMission.level}: {activeMission.title}
          </strong>
          {allDone && (
            <span className="badge-val on" style={{ fontSize: 10 }}>
              ВЫПОЛНЕНО
            </span>
          )}
        </div>
        <p style={{ margin: '0 0 10px 0', fontSize: 12, lineHeight: 1.45, color: '#cbd5e1' }}>
          {activeMission.description}
        </p>

        {/* Live Objectives Checklist */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
          {objectives.map((obj) => (
            <div
              key={obj.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 12,
                color: obj.done ? '#86efac' : '#e2e8f0'
              }}
            >
              {obj.done ? (
                <CheckCircle2 size={15} color="#22c55e" />
              ) : (
                <Circle size={15} color="#64748b" />
              )}
              <span>{obj.label}</span>
            </div>
          ))}
        </div>

        {/* Hint & Reference Solution Controls */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <button
            type="button"
            className="btn"
            onClick={() => setShowHint((v) => !v)}
          >
            <Lightbulb size={13} color="#f59e0b" /> {showHint ? 'Скрыть подсказку' : 'Подсказка'}
          </button>
          <button type="button" className="btn btn-primary" onClick={onLoadSolution}>
            <Sparkles size={13} /> Загрузить эталон
          </button>
          <button type="button" className="btn" onClick={onResetStarter}>
            Сбросить шаблон
          </button>
        </div>

        {showHint && (
          <div
            style={{
              marginTop: 10,
              padding: 10,
              borderRadius: 8,
              background: 'rgba(245, 158, 11, 0.12)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              fontSize: 12,
              color: '#fde68a',
              lineHeight: 1.45
            }}
          >
            {activeMission.hint}
          </div>
        )}
      </div>
    </div>
  );
};
