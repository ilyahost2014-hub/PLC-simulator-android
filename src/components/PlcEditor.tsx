import React, { useState } from 'react';
import { Eye, Plus, Trash2 } from 'lucide-react';
import {
  EditorLanguage,
  NetworkMonitorInfo,
  PlcNetwork,
  PlcNode,
  PlcProgram
} from '../plc/types';
import { ElementModal } from './ElementModal';

interface PlcEditorProps {
  program: PlcProgram;
  monitor: Record<string, NetworkMonitorInfo>;
  isRunning: boolean;
  onChangeProgram: (next: PlcProgram) => void;
}

type EditTarget =
  | {
      netId: string;
      section: 'branch' | 'series' | 'output';
      branchIdx?: number;
      nodeIdx?: number;
      node: PlcNode;
      isNew: boolean;
    }
  | null;

function symbolForNode(node: PlcNode): string {
  switch (node.type) {
    case 'NO':
      return '—| |—';
    case 'NC':
      return '—|/|—';
    case 'P_TRIG':
      return '—|P|—';
    case 'N_TRIG':
      return '—|N|—';
    case 'COIL':
      return '—( )—';
    case 'SET':
      return '—(S)—';
    case 'RESET':
      return '—(R)—';
    default:
      return node.type;
  }
}

export const PlcEditor: React.FC<PlcEditorProps> = ({
  program,
  monitor,
  isRunning,
  onChangeProgram
}) => {
  const [lang, setLang] = useState<EditorLanguage>('LAD');
  const [activeBlockIdx, setActiveBlockIdx] = useState<number>(0);
  const [onlineMon, setOnlineMon] = useState<boolean>(true);
  const [editTarget, setEditTarget] = useState<EditTarget>(null);

  const safeIdx = Math.min(activeBlockIdx, Math.max(0, program.blocks.length - 1));
  const ob1 = program.blocks[safeIdx];
  if (!ob1) return null;

  const addFcBlock = () => {
    const fcNum = program.blocks.filter((b) => b.kind === 'FC').length + 1;
    const nextBlock = {
      id: `fc-${Date.now()}`,
      name: `FC${fcNum}`,
      kind: 'FC' as const,
      title: `Logic_FC${fcNum} [FC${fcNum}]`,
      networks: [
        {
          id: `net-${Date.now()}`,
          title: `Сеть 1 (FC${fcNum})`,
          inputBranches: [[{ id: `n-${Date.now()}-1`, type: 'NO' as const, operand: 'M0.0' }]],
          seriesNodes: [],
          outputs: [{ id: `n-${Date.now()}-2`, type: 'COIL' as const, operand: 'Q0.1' }]
        }
      ]
    };
    onChangeProgram({ ...program, blocks: [...program.blocks, nextBlock] });
    setActiveBlockIdx(program.blocks.length);
  };

  const updateNetworks = (updater: (nets: PlcNetwork[]) => PlcNetwork[]) => {
    const nextBlocks = program.blocks.map((b, i) =>
      i === safeIdx ? { ...b, networks: updater(b.networks) } : b
    );
    onChangeProgram({ ...program, blocks: nextBlocks });
  };

  const addNetwork = () => {
    const id = `net-${Date.now()}`;
    updateNetworks((nets) => [
      ...nets,
      {
        id,
        title: `Сеть ${nets.length + 1}`,
        inputBranches: [[{ id: `n-${Date.now()}-1`, type: 'NO', operand: 'I0.0' }]],
        seriesNodes: [],
        outputs: [{ id: `n-${Date.now()}-2`, type: 'COIL', operand: 'M0.0' }]
      }
    ]);
  };

  const deleteNetwork = (netId: string) => {
    updateNetworks((nets) => nets.filter((n) => n.id !== netId));
  };

  const addOrBranch = (netId: string) => {
    updateNetworks((nets) =>
      nets.map((n) =>
        n.id === netId
          ? {
              ...n,
              inputBranches: [
                ...n.inputBranches,
                [{ id: `b-${Date.now()}`, type: 'NO', operand: 'Q0.0' }]
              ]
            }
          : n
      )
    );
  };

  const handleSaveNode = (updated: PlcNode) => {
    if (!editTarget) return;
    updateNetworks((nets) =>
      nets.map((net) => {
        if (net.id !== editTarget.netId) return net;
        if (editTarget.section === 'branch') {
          const bIdx = editTarget.branchIdx ?? 0;
          const nextBranches = net.inputBranches.map((br, idx) => {
            if (idx !== bIdx) return br;
            if (editTarget.isNew) return [...br, updated];
            return br.map((el, i) => (i === editTarget.nodeIdx ? updated : el));
          });
          return { ...net, inputBranches: nextBranches };
        }
        if (editTarget.section === 'series') {
          const nextSeries = editTarget.isNew
            ? [...net.seriesNodes, updated]
            : net.seriesNodes.map((el, i) => (i === editTarget.nodeIdx ? updated : el));
          return { ...net, seriesNodes: nextSeries };
        }
        const nextOutputs = editTarget.isNew
          ? [...net.outputs, updated]
          : net.outputs.map((el, i) => (i === editTarget.nodeIdx ? updated : el));
        return { ...net, outputs: nextOutputs };
      })
    );
    setEditTarget(null);
  };

  const handleDeleteNode = () => {
    if (!editTarget || editTarget.isNew) return;
    updateNetworks((nets) =>
      nets.map((net) => {
        if (net.id !== editTarget.netId) return net;
        if (editTarget.section === 'branch') {
          const bIdx = editTarget.branchIdx ?? 0;
          const nextBranches = net.inputBranches
            .map((br, idx) =>
              idx === bIdx ? br.filter((_, i) => i !== editTarget.nodeIdx) : br
            )
            .filter((br) => br.length > 0);
          return { ...net, inputBranches: nextBranches };
        }
        if (editTarget.section === 'series') {
          return {
            ...net,
            seriesNodes: net.seriesNodes.filter((_, i) => i !== editTarget.nodeIdx)
          };
        }
        return {
          ...net,
          outputs: net.outputs.filter((_, i) => i !== editTarget.nodeIdx)
        };
      })
    );
    setEditTarget(null);
  };

  const showLive = isRunning && onlineMon;

  return (
    <div>
      {/* TIA Portal Project Tree Block Tabs (OB1 / FC1 / FC2...) */}
      <div style={{ display: 'flex', gap: 5, overflowX: 'auto', paddingBottom: 8, marginBottom: 6 }}>
        {program.blocks.map((blk, idx) => (
          <button
            key={blk.id}
            type="button"
            className={`hud-pill ${idx === safeIdx ? 'active' : ''}`}
            onClick={() => setActiveBlockIdx(idx)}
          >
            {blk.name} ({blk.networks.length})
          </button>
        ))}
        <button type="button" className="hud-pill" onClick={addFcBlock}>
          + Блок FC
        </button>
      </div>
      <div className="editor-toolbar">
        <div className="lang-switch">
          <button
            type="button"
            className={`lang-opt ${lang === 'LAD' ? 'active' : ''}`}
            onClick={() => setLang('LAD')}
          >
            LAD
          </button>
          <button
            type="button"
            className={`lang-opt ${lang === 'FBD' ? 'active' : ''}`}
            onClick={() => setLang('FBD')}
          >
            FBD
          </button>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className={`btn ${onlineMon ? 'btn-primary' : ''}`}
            onClick={() => setOnlineMon((v) => !v)}
          >
            <Eye size={13} /> {onlineMon ? 'Онлайн' : 'Офлайн'}
          </button>
          <button type="button" className="btn btn-primary" onClick={addNetwork}>
            <Plus size={13} /> Сеть
          </button>
        </div>
      </div>

      {ob1.networks.map((net, nIdx) => {
        const mon = showLive ? monitor[net.id] : undefined;

        return (
          <div key={net.id} className="net-card">
            <div className="net-header">
              <span>
                <span style={{ color: '#38bdf8', marginRight: 6 }}>NW {nIdx + 1}:</span>
                {net.title}
              </span>
              <div style={{ display: 'flex', gap: 4 }}>
                <button
                  type="button"
                  className="btn"
                  style={{ padding: '3px 7px', fontSize: 10 }}
                  onClick={() => addOrBranch(net.id)}
                >
                  + Ветка OR
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  style={{ padding: '3px 6px' }}
                  onClick={() => deleteNetwork(net.id)}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>

            <div className="net-canvas">
              {lang === 'LAD' ? (
                <div className="lad-row">
                  <div className="lad-rail" />

                  {/* Parallel OR Input Branches */}
                  <div className={`lad-branches ${mon?.rloAfterOr ? 'hot' : ''}`}>
                    {net.inputBranches.map((branch, bIdx) => {
                      const brHot = mon?.branchStates[bIdx] ?? false;
                      return (
                        <div key={bIdx} className="lad-branch-line">
                          <div className={`lad-wire ${showLive ? 'hot' : ''}`} />
                          {branch.map((node, i) => {
                            const nMon = mon?.nodes[node.id];
                            return (
                              <React.Fragment key={node.id}>
                                <div
                                  className={`lad-node ${nMon?.energizedOut ? 'hot' : ''}`}
                                  onClick={() =>
                                    setEditTarget({
                                      netId: net.id,
                                      section: 'branch',
                                      branchIdx: bIdx,
                                      nodeIdx: i,
                                      node,
                                      isNew: false
                                    })
                                  }
                                >
                                  <span className="lad-node-sym">{symbolForNode(node)}</span>
                                  <span className="lad-node-op">{node.operand}</span>
                                  {nMon?.valueText && (
                                    <span className="lad-node-val">{nMon.valueText}</span>
                                  )}
                                </div>
                                <div className={`lad-wire ${nMon?.energizedOut ? 'hot' : ''}`} />
                              </React.Fragment>
                            );
                          })}
                          <button
                            type="button"
                            className="add-chip"
                            onClick={() =>
                              setEditTarget({
                                netId: net.id,
                                section: 'branch',
                                branchIdx: bIdx,
                                node: { id: `n-${Date.now()}`, type: 'NO', operand: 'I0.0' },
                                isNew: true
                              })
                            }
                          >
                            +
                          </button>
                          <div className={`lad-wire ${brHot ? 'hot' : ''}`} />
                        </div>
                      );
                    })}
                  </div>

                  {/* Common Series Nodes (AND / Timers / Counters / Math) */}
                  <div className={`lad-wire ${mon?.rloAfterOr ? 'hot' : ''}`} />
                  {net.seriesNodes.map((node, i) => {
                    const nMon = mon?.nodes[node.id];
                    return (
                      <React.Fragment key={node.id}>
                        <div
                          className={`lad-node ${nMon?.energizedOut ? 'hot' : ''}`}
                          onClick={() =>
                            setEditTarget({
                              netId: net.id,
                              section: 'series',
                              nodeIdx: i,
                              node,
                              isNew: false
                            })
                          }
                        >
                          <span className="lad-node-sym">{symbolForNode(node)}</span>
                          <span className="lad-node-op">
                            {node.operand}
                            {node.outOperand ? `→${node.outOperand}` : ''}
                          </span>
                          {nMon?.valueText && (
                            <span className="lad-node-val">{nMon.valueText}</span>
                          )}
                        </div>
                        <div className={`lad-wire ${nMon?.energizedOut ? 'hot' : ''}`} />
                      </React.Fragment>
                    );
                  })}

                  <button
                    type="button"
                    className="add-chip"
                    title="Добавить последовательный элемент (контакт, таймер, счётчик)"
                    onClick={() =>
                      setEditTarget({
                        netId: net.id,
                        section: 'series',
                        node: { id: `n-${Date.now()}`, type: 'TON', operand: 'T1', preset: 1500 },
                        isNew: true
                      })
                    }
                  >
                    +
                  </button>
                  <div className={`lad-wire ${mon?.rloFinal ? 'hot' : ''}`} />

                  {/* Parallel Output Coils / Math */}
                  <div className={`lad-outputs ${mon?.rloFinal ? 'hot' : ''}`}>
                    {net.outputs.map((out, i) => {
                      const oMon = mon?.nodes[out.id];
                      return (
                        <div key={out.id} style={{ display: 'flex', alignItems: 'center' }}>
                          <div className={`lad-wire ${mon?.rloFinal ? 'hot' : ''}`} />
                          <div
                            className={`lad-node ${oMon?.energizedOut ? 'hot' : ''}`}
                            onClick={() =>
                              setEditTarget({
                                netId: net.id,
                                section: 'output',
                                nodeIdx: i,
                                node: out,
                                isNew: false
                              })
                            }
                          >
                            <span className="lad-node-sym">{symbolForNode(out)}</span>
                            <span className="lad-node-op">
                              {out.outOperand ? `${out.operand}→${out.outOperand}` : out.operand}
                            </span>
                            {oMon?.valueText && (
                              <span className="lad-node-val">{oMon.valueText}</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    <button
                      type="button"
                      className="add-chip"
                      title="Добавить выходную катушку"
                      onClick={() =>
                        setEditTarget({
                          netId: net.id,
                          section: 'output',
                          node: { id: `n-${Date.now()}`, type: 'COIL', operand: 'Q0.1' },
                          isNew: true
                        })
                      }
                    >
                      +
                    </button>
                  </div>
                </div>
              ) : (
                /* FBD (Function Block Diagram) View of the exact same network */
                <div className="fbd-flow">
                  <div className={`fbd-box ${mon?.rloAfterOr ? 'hot' : ''}`}>
                    <div className="fbd-box-head">
                      {net.inputBranches.length > 1 ? '>=1 (OR)' : '& (AND)'}
                    </div>
                    <div className="fbd-box-body">
                      {net.inputBranches.map((br, bIdx) => (
                        <div key={bIdx} style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {br.map((n, i) => (
                            <span
                              key={n.id}
                              style={{
                                color: mon?.nodes[n.id]?.energizedOut ? '#86efac' : '#7dd3fc',
                                textDecoration: 'underline',
                                cursor: 'pointer'
                              }}
                              onClick={() =>
                                setEditTarget({
                                  netId: net.id,
                                  section: 'branch',
                                  branchIdx: bIdx,
                                  nodeIdx: i,
                                  node: n,
                                  isNew: false
                                })
                              }
                            >
                              {n.type === 'NC' ? '!' : ''}
                              {n.operand}
                            </span>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>

                  {net.seriesNodes.map((n, i) => {
                    const nMon = mon?.nodes[n.id];
                    return (
                      <React.Fragment key={n.id}>
                        <div className={`lad-wire ${nMon?.energizedIn ? 'hot' : ''}`} />
                        <div
                          className={`fbd-box ${nMon?.energizedOut ? 'hot' : ''}`}
                          onClick={() =>
                            setEditTarget({
                              netId: net.id,
                              section: 'series',
                              nodeIdx: i,
                              node: n,
                              isNew: false
                            })
                          }
                        >
                          <div className="fbd-box-head">{n.type}</div>
                          <div className="fbd-box-body">
                            <span>IN: {n.operand}</span>
                            {n.preset !== undefined && <span>P: {n.preset}</span>}
                            {n.outOperand && <span>OUT: {n.outOperand}</span>}
                            {nMon?.valueText && (
                              <span style={{ color: '#fde68a' }}>{nMon.valueText}</span>
                            )}
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })}

                  <div className={`lad-wire ${mon?.rloFinal ? 'hot' : ''}`} />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {net.outputs.map((o, i) => {
                      const oMon = mon?.nodes[o.id];
                      return (
                        <div
                          key={o.id}
                          className={`fbd-box ${oMon?.energizedOut ? 'hot' : ''}`}
                          onClick={() =>
                            setEditTarget({
                              netId: net.id,
                              section: 'output',
                              nodeIdx: i,
                              node: o,
                              isNew: false
                            })
                          }
                        >
                          <div className="fbd-box-head">
                            {o.type === 'COIL' ? '= ASSIGN' : o.type}
                          </div>
                          <div className="fbd-box-body">
                            <span>{o.outOperand ?? o.operand}</span>
                            {oMon?.valueText && (
                              <span style={{ color: '#fde68a' }}>{oMon.valueText}</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })}

      {editTarget && (
        <ElementModal
          node={editTarget.node}
          isNew={editTarget.isNew}
          tags={program.tags}
          onSave={handleSaveNode}
          onDelete={editTarget.isNew ? undefined : handleDeleteNode}
          onClose={() => setEditTarget(null)}
        />
      )}
    </div>
  );
};
