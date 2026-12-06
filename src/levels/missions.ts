import { PhysicalInputs, PhysicalOutputs, PlcProgram, PlcTag } from '../plc/types';

export interface SimulationMetrics {
  goodBoxesDelivered: number;
  rejectBoxesSorted: number;
  rejectBoxesMissed: number;
  goodBoxesWronglyPushed: number;
  conveyorRanAfterStartRelease: boolean;
  stopOrEstopVerified: boolean;
  analogSpeedAdjusted: boolean;
  jamFaultTriggeredAndReset: boolean;
  currentBeltSpeedPct: number;
}

export interface MissionObjective {
  id: string;
  label: string;
  done: boolean;
}

export interface MissionSceneConfig {
  spawnRejects: boolean;
  rejectRatio: number;
  useAnalogSpeed: boolean;
  spawnIntervalSec: number;
  enableJamButton: boolean;
}

export interface MissionDefinition {
  id: string;
  level: number;
  title: string;
  subtitle: string;
  description: string;
  hint: string;
  sceneConfig: MissionSceneConfig;
  starterProgram: PlcProgram;
  solutionProgram: PlcProgram;
  evaluate: (
    metrics: SimulationMetrics,
    inputs: PhysicalInputs,
    outputs: PhysicalOutputs
  ) => MissionObjective[];
}

export const COMMON_TAGS: PlcTag[] = [
  { name: 'Start_Btn', address: 'I0.0', dataType: 'Bool', comment: 'Кнопка ПУСК (NO)' },
  { name: 'Stop_Btn', address: 'I0.1', dataType: 'Bool', comment: 'Кнопка СТОП (NO)' },
  { name: 'E_Stop_NC', address: 'I0.2', dataType: 'Bool', comment: 'Аварийный стоп (NC: 1=норма)' },
  { name: 'Photo_Exit', address: 'I0.3', dataType: 'Bool', comment: 'Фотодатчик на выходе' },
  { name: 'Height_Sens', address: 'I0.4', dataType: 'Bool', comment: 'Датчик высокого брака' },
  { name: 'Reset_Btn', address: 'I0.5', dataType: 'Bool', comment: 'Кнопка сброса аварии' },
  { name: 'Pot_Speed', address: 'IW64', dataType: 'Int', comment: 'Задатчик скорости 0..27648' },
  { name: 'Conv_Motor', address: 'Q0.0', dataType: 'Bool', comment: 'Пуск двигателя конвейера' },
  { name: 'Lamp_Run', address: 'Q0.1', dataType: 'Bool', comment: 'Зелёная лампа РАБОТА' },
  { name: 'Pusher_Cyl', address: 'Q0.2', dataType: 'Bool', comment: 'Пневмотолкатель брака' },
  { name: 'Lamp_Ready', address: 'Q0.3', dataType: 'Bool', comment: 'Жёлтая лампа ПАРТИЯ ГОТОВА' },
  { name: 'Lamp_Fault', address: 'Q0.4', dataType: 'Bool', comment: 'Красная лампа АВАРИЯ' },
  { name: 'VFD_Speed', address: 'QW64', dataType: 'Int', comment: 'Задание ЧРП 0..27648' },
  { name: 'M_AutoRun', address: 'M0.0', dataType: 'Bool', comment: 'Флаг авторежима' },
  { name: 'M_RejectLatch', address: 'M0.1', dataType: 'Bool', comment: 'Защёлка брака' },
  { name: 'M_Fault', address: 'M0.2', dataType: 'Bool', comment: 'Флаг аварии затора' },
  { name: 'DB1.NormVal', address: 'DB1.NormVal', dataType: 'Real', comment: 'Нормализованное 0.0..1.0' }
];

export const MISSIONS: MissionDefinition[] = [
  {
    id: 'lvl-1-latch',
    level: 1,
    title: 'Пуск и самоподхват конвейера',
    subtitle: 'Базовая схема пуска, самоподхват и аварийный стоп',
    description:
      'Запусти конвейер (Q0.0) кнопкой ПУСК (I0.0) и удерживай его включённым после отпускания кнопки (самоподхват). Останавливай линию кнопкой СТОП (I0.1) или аварийным грибком E-Stop (I0.2, нормально-замкнутый). При работе двигателя зажигай зелёную лампу (Q0.1).',
    hint: 'В первой цепи сделай две параллельные ветки (OR): I0.0 и Q0.0. После них последовательно поставь NC I0.1 и NO I0.2, а на выход — катушки Q0.0 и Q0.1.',
    sceneConfig: {
      spawnRejects: false,
      rejectRatio: 0,
      useAnalogSpeed: false,
      spawnIntervalSec: 2.8,
      enableJamButton: false
    },
    starterProgram: {
      tags: COMMON_TAGS,
      blocks: [
        {
          id: 'ob1',
          name: 'OB1',
          kind: 'OB',
          title: 'Main [OB1]',
          networks: [
            {
              id: 'net-1',
              title: 'Пуск конвейера с самоподхватом',
              inputBranches: [[{ id: 'n1', type: 'NO', operand: 'I0.0' }]],
              seriesNodes: [{ id: 'n2', type: 'NO', operand: 'I0.2' }],
              outputs: [{ id: 'n3', type: 'COIL', operand: 'Q0.0' }]
            }
          ]
        }
      ]
    },
    solutionProgram: {
      tags: COMMON_TAGS,
      blocks: [
        {
          id: 'ob1',
          name: 'OB1',
          kind: 'OB',
          title: 'Main [OB1]',
          networks: [
            {
              id: 'net-1',
              title: 'Пуск/Стоп конвейера с самоподхватом',
              inputBranches: [
                [{ id: 's1', type: 'NO', operand: 'I0.0' }],
                [{ id: 's2', type: 'NO', operand: 'Q0.0' }]
              ],
              seriesNodes: [
                { id: 's3', type: 'NC', operand: 'I0.1' },
                { id: 's4', type: 'NO', operand: 'I0.2' }
              ],
              outputs: [
                { id: 's5', type: 'COIL', operand: 'Q0.0' },
                { id: 's6', type: 'COIL', operand: 'Q0.1' }
              ]
            }
          ]
        }
      ]
    },
    evaluate: (m, _i, o) => [
      { id: 'latch', label: 'Конвейер удерживается после отпускания ПУСК', done: m.conveyorRanAfterStartRelease },
      { id: 'lamp', label: 'Зелёная лампа РАБОТА (Q0.1) горит вместе с лентой', done: m.conveyorRanAfterStartRelease && (o.lampRun || m.goodBoxesDelivered >= 1) },
      { id: 'boxes', label: `Доставлено коробок: ${m.goodBoxesDelivered} / 3`, done: m.goodBoxesDelivered >= 3 },
      { id: 'stop', label: 'Проверена остановка кнопкой СТОП или E-Stop', done: m.stopOrEstopVerified }
    ]
  },
  {
    id: 'lvl-2-counter-timer',
    level: 2,
    title: 'Счётчик партии и таймер выбега',
    subtitle: 'Фотодатчик I0.3, счётчик CTU и таймер задержки TON',
    description:
      'Запускай линию кнопкой ПУСК (I0.0). Считай коробки на фотодатчике (I0.3) счётчиком CTU (C1, уставка 4). Когда партия набрана (C1.Q), включи таймер TON (T1, 1.5 сек), чтобы последняя коробка съехала с ленты, затем останови конвейер и зажги лампу «Партия готова» (Q0.3).',
    hint: 'Используй флаг M0.0 для авторежима, сбрасывай его по T1.Q (NC T1.Q). В отдельной цепи поставь NO I0.3 -> CTU C1 (PV=4, R=I0.5) -> TON T1 (1500мс) -> COIL Q0.3.',
    sceneConfig: {
      spawnRejects: false,
      rejectRatio: 0,
      useAnalogSpeed: false,
      spawnIntervalSec: 2.4,
      enableJamButton: false
    },
    starterProgram: {
      tags: COMMON_TAGS,
      blocks: [
        {
          id: 'ob1',
          name: 'OB1',
          kind: 'OB',
          title: 'Main [OB1]',
          networks: [
            {
              id: 'net-1',
              title: 'Управление конвейером',
              inputBranches: [
                [{ id: 'n1', type: 'NO', operand: 'I0.0' }],
                [{ id: 'n2', type: 'NO', operand: 'Q0.0' }]
              ],
              seriesNodes: [
                { id: 'n3', type: 'NC', operand: 'I0.1' },
                { id: 'n4', type: 'NO', operand: 'I0.2' }
              ],
              outputs: [
                { id: 'n5', type: 'COIL', operand: 'Q0.0' },
                { id: 'n6', type: 'COIL', operand: 'Q0.1' }
              ]
            },
            {
              id: 'net-2',
              title: 'Счётчик коробок (добавь TON и Q0.3)',
              inputBranches: [[{ id: 'n7', type: 'NO', operand: 'I0.3' }]],
              seriesNodes: [{ id: 'n8', type: 'CTU', operand: 'C1', operand2: 'I0.5', preset: 4, instanceDb: 'C1' }],
              outputs: [{ id: 'n9', type: 'COIL', operand: 'Q0.3' }]
            }
          ]
        }
      ]
    },
    solutionProgram: {
      tags: COMMON_TAGS,
      blocks: [
        {
          id: 'ob1',
          name: 'OB1',
          kind: 'OB',
          title: 'Main [OB1]',
          networks: [
            {
              id: 'net-1',
              title: 'Пуск конвейера до завершения партии (T1.Q)',
              inputBranches: [
                [{ id: 's1', type: 'NO', operand: 'I0.0' }],
                [{ id: 's2', type: 'NO', operand: 'Q0.0' }]
              ],
              seriesNodes: [
                { id: 's3', type: 'NC', operand: 'I0.1' },
                { id: 's4', type: 'NO', operand: 'I0.2' },
                { id: 's5', type: 'NC', operand: 'T1.Q' }
              ],
              outputs: [
                { id: 's6', type: 'COIL', operand: 'Q0.0' },
                { id: 's7', type: 'COIL', operand: 'Q0.1' }
              ]
            },
            {
              id: 'net-2',
              title: 'Счётчик партии CTU (4 шт.) + выбег TON 1.5с',
              inputBranches: [[{ id: 's8', type: 'NO', operand: 'I0.3' }]],
              seriesNodes: [
                { id: 's9', type: 'CTU', operand: 'C1', operand2: 'I0.5', preset: 4, instanceDb: 'C1' },
                { id: 's10', type: 'TON', operand: 'T1', preset: 1500, instanceDb: 'T1' }
              ],
              outputs: [{ id: 's11', type: 'COIL', operand: 'Q0.3' }]
            }
          ]
        }
      ]
    },
    evaluate: (m, _i, o) => [
      { id: 'batch', label: `Доставлено коробок: ${m.goodBoxesDelivered} / 4`, done: m.goodBoxesDelivered >= 4 },
      { id: 'ready', label: 'Зажглась лампа «Партия готова» (Q0.3)', done: o.lampReady && m.goodBoxesDelivered >= 4 },
      { id: 'stopped', label: 'Конвейер автоматически остановлен после выбега', done: o.lampReady && !o.conveyorMotor && m.goodBoxesDelivered >= 4 }
    ]
  },
  {
    id: 'lvl-3-sorting',
    level: 3,
    title: 'Сортировка брака пневмотолкателем',
    subtitle: 'Датчик высоты I0.4, импульс TP и сброс в боковой лоток',
    description:
      'По конвейеру идут стандартные коробки и высокие красные ящики (брак). Когда срабатывает датчик высоты (I0.4), активируй пневмоцилиндр (Q0.2) импульсным таймером TP (800 мс), чтобы столкнуть брак в боковой лоток, не задев годные коробки.',
    hint: 'Во второй цепи поставь NO I0.4 -> TP T2 (800 мс) -> COIL Q0.2. Датчик высоты установлен прямо напротив толкателя, поэтому импульс 700–900 мс чисто сбрасывает брак.',
    sceneConfig: {
      spawnRejects: true,
      rejectRatio: 0.45,
      useAnalogSpeed: false,
      spawnIntervalSec: 2.9,
      enableJamButton: false
    },
    starterProgram: {
      tags: COMMON_TAGS,
      blocks: [
        {
          id: 'ob1',
          name: 'OB1',
          kind: 'OB',
          title: 'Main [OB1]',
          networks: [
            {
              id: 'net-1',
              title: 'Пуск конвейера',
              inputBranches: [
                [{ id: 'n1', type: 'NO', operand: 'I0.0' }],
                [{ id: 'n2', type: 'NO', operand: 'Q0.0' }]
              ],
              seriesNodes: [
                { id: 'n3', type: 'NC', operand: 'I0.1' },
                { id: 'n4', type: 'NO', operand: 'I0.2' }
              ],
              outputs: [
                { id: 'n5', type: 'COIL', operand: 'Q0.0' },
                { id: 'n6', type: 'COIL', operand: 'Q0.1' }
              ]
            }
          ]
        }
      ]
    },
    solutionProgram: {
      tags: COMMON_TAGS,
      blocks: [
        {
          id: 'ob1',
          name: 'OB1',
          kind: 'OB',
          title: 'Main [OB1]',
          networks: [
            {
              id: 'net-1',
              title: 'Пуск конвейера',
              inputBranches: [
                [{ id: 's1', type: 'NO', operand: 'I0.0' }],
                [{ id: 's2', type: 'NO', operand: 'Q0.0' }]
              ],
              seriesNodes: [
                { id: 's3', type: 'NC', operand: 'I0.1' },
                { id: 's4', type: 'NO', operand: 'I0.2' }
              ],
              outputs: [
                { id: 's5', type: 'COIL', operand: 'Q0.0' },
                { id: 's6', type: 'COIL', operand: 'Q0.1' }
              ]
            },
            {
              id: 'net-2',
              title: 'Сброс высокого брака импульсом TP',
              inputBranches: [[{ id: 's7', type: 'NO', operand: 'I0.4' }]],
              seriesNodes: [{ id: 's8', type: 'TP', operand: 'T2', preset: 800, instanceDb: 'T2' }],
              outputs: [{ id: 's9', type: 'COIL', operand: 'Q0.2' }]
            }
          ]
        }
      ]
    },
    evaluate: (m) => [
      { id: 'rejects', label: `Отсортировано брака в лоток: ${m.rejectBoxesSorted} / 3`, done: m.rejectBoxesSorted >= 3 },
      { id: 'good', label: `Годных коробок на выходе: ${m.goodBoxesDelivered} / 3`, done: m.goodBoxesDelivered >= 3 },
      { id: 'clean', label: 'Нет пропущенного брака на выходе', done: m.rejectBoxesSorted >= 3 && m.rejectBoxesMissed === 0 }
    ]
  },
  {
    id: 'lvl-4-vfd-analog',
    level: 4,
    title: 'Аналоговое управление частотником (ЧРП)',
    subtitle: 'Вход IW64, масштабирование NORM_X / SCALE_X и выход QW64',
    description:
      'Конвейер теперь управляется через частотный преобразователь (QW64: 0..27648). Передай задание с потенциометра оператора (IW64) в частотник через NORM_X и SCALE_X (либо MOVE), чтобы управлять скоростью ленты в реальном времени.',
    hint: 'Используй NORM_X (IW64, 0..27648 -> DB1.NormVal) и SCALE_X (DB1.NormVal, 6000..27648 -> QW64), чтобы ограничить минимальную скорость ленты 22% при работе.',
    sceneConfig: {
      spawnRejects: false,
      rejectRatio: 0,
      useAnalogSpeed: true,
      spawnIntervalSec: 2.5,
      enableJamButton: false
    },
    starterProgram: {
      tags: COMMON_TAGS,
      blocks: [
        {
          id: 'ob1',
          name: 'OB1',
          kind: 'OB',
          title: 'Main [OB1]',
          networks: [
            {
              id: 'net-1',
              title: 'Пуск конвейера',
              inputBranches: [
                [{ id: 'n1', type: 'NO', operand: 'I0.0' }],
                [{ id: 'n2', type: 'NO', operand: 'Q0.0' }]
              ],
              seriesNodes: [
                { id: 'n3', type: 'NC', operand: 'I0.1' },
                { id: 'n4', type: 'NO', operand: 'I0.2' }
              ],
              outputs: [
                { id: 'n5', type: 'COIL', operand: 'Q0.0' },
                { id: 'n6', type: 'COIL', operand: 'Q0.1' }
              ]
            }
          ]
        }
      ]
    },
    solutionProgram: {
      tags: COMMON_TAGS,
      blocks: [
        {
          id: 'ob1',
          name: 'OB1',
          kind: 'OB',
          title: 'Main [OB1]',
          networks: [
            {
              id: 'net-1',
              title: 'Пуск ЧРП',
              inputBranches: [
                [{ id: 's1', type: 'NO', operand: 'I0.0' }],
                [{ id: 's2', type: 'NO', operand: 'Q0.0' }]
              ],
              seriesNodes: [
                { id: 's3', type: 'NC', operand: 'I0.1' },
                { id: 's4', type: 'NO', operand: 'I0.2' }
              ],
              outputs: [
                { id: 's5', type: 'COIL', operand: 'Q0.0' },
                { id: 's6', type: 'COIL', operand: 'Q0.1' }
              ]
            },
            {
              id: 'net-2',
              title: 'Масштабирование скорости IW64 -> QW64',
              inputBranches: [[{ id: 's7', type: 'NO', operand: 'Q0.0' }]],
              seriesNodes: [
                {
                  id: 's8',
                  type: 'NORM_X',
                  operand: 'IW64',
                  outOperand: 'DB1.NormVal',
                  minVal: 0,
                  maxVal: 27648
                }
              ],
              outputs: [
                {
                  id: 's9',
                  type: 'SCALE_X',
                  operand: 'DB1.NormVal',
                  outOperand: 'QW64',
                  minVal: 6000,
                  maxVal: 27648
                }
              ]
            }
          ]
        }
      ]
    },
    evaluate: (m, _i, o) => [
      { id: 'vfd', label: `Частотник получил аналоговое задание QW64 (${Math.round((o.vfdSpeedAnalog / 27648) * 100)}%)`, done: o.vfdSpeedAnalog > 2000 },
      { id: 'adjust', label: 'Скорость ленты изменена потенциометром IW64', done: m.analogSpeedAdjusted },
      { id: 'boxes', label: `Доставлено коробок на ЧРП: ${m.goodBoxesDelivered} / 4`, done: m.goodBoxesDelivered >= 4 }
    ]
  },
  {
    id: 'lvl-5-full-line',
    level: 5,
    title: 'Автоматическая линия с защитой от затора',
    subtitle: 'Сортировка + диагностика затора по TON + защёлка аварии SET/RESET',
    description:
      'Объедини сортировку брака и промышленную диагностику: если фотодатчик выхода (I0.3) перекрыт дольше 2.5 секунд (затор — можно сымитировать кнопкой «Затор» на пульте), установи аварию (SET M0.2 и Q0.4) и останови конвейер. Сброс аварии — только кнопкой Reset (I0.5).',
    hint: 'В цепи диагностики: NO I0.3 -> TON T3 (2500 мс) -> SET M0.2. В цепи сброса: NO I0.5 -> RESET M0.2. В цепи конвейера добавь NC M0.2, а M0.2 выведи на Q0.4.',
    sceneConfig: {
      spawnRejects: true,
      rejectRatio: 0.4,
      useAnalogSpeed: false,
      spawnIntervalSec: 2.8,
      enableJamButton: true
    },
    starterProgram: {
      tags: COMMON_TAGS,
      blocks: [
        {
          id: 'ob1',
          name: 'OB1',
          kind: 'OB',
          title: 'Main [OB1]',
          networks: [
            {
              id: 'net-1',
              title: 'Пуск конвейера (добавь блокировку NC M0.2)',
              inputBranches: [
                [{ id: 'n1', type: 'NO', operand: 'I0.0' }],
                [{ id: 'n2', type: 'NO', operand: 'Q0.0' }]
              ],
              seriesNodes: [
                { id: 'n3', type: 'NC', operand: 'I0.1' },
                { id: 'n4', type: 'NO', operand: 'I0.2' }
              ],
              outputs: [
                { id: 'n5', type: 'COIL', operand: 'Q0.0' },
                { id: 'n6', type: 'COIL', operand: 'Q0.1' }
              ]
            }
          ]
        }
      ]
    },
    solutionProgram: {
      tags: COMMON_TAGS,
      blocks: [
        {
          id: 'ob1',
          name: 'OB1',
          kind: 'OB',
          title: 'Main [OB1]',
          networks: [
            {
              id: 'net-1',
              title: 'Пуск конвейера с блокировкой аварии',
              inputBranches: [
                [{ id: 's1', type: 'NO', operand: 'I0.0' }],
                [{ id: 's2', type: 'NO', operand: 'Q0.0' }]
              ],
              seriesNodes: [
                { id: 's3', type: 'NC', operand: 'I0.1' },
                { id: 's4', type: 'NO', operand: 'I0.2' },
                { id: 's5', type: 'NC', operand: 'M0.2' }
              ],
              outputs: [
                { id: 's6', type: 'COIL', operand: 'Q0.0' },
                { id: 's7', type: 'COIL', operand: 'Q0.1' }
              ]
            },
            {
              id: 'net-2',
              title: 'Сортировка брака',
              inputBranches: [[{ id: 's8', type: 'NO', operand: 'I0.4' }]],
              seriesNodes: [{ id: 's9', type: 'TP', operand: 'T2', preset: 800, instanceDb: 'T2' }],
              outputs: [{ id: 's10', type: 'COIL', operand: 'Q0.2' }]
            },
            {
              id: 'net-3',
              title: 'Контроль затора на фотодатчике (2.5 сек)',
              inputBranches: [[{ id: 's11', type: 'NO', operand: 'I0.3' }]],
              seriesNodes: [{ id: 's12', type: 'TON', operand: 'T3', preset: 2500, instanceDb: 'T3' }],
              outputs: [{ id: 's13', type: 'SET', operand: 'M0.2' }]
            },
            {
              id: 'net-4',
              title: 'Сброс аварии и вывод на красный маяк',
              inputBranches: [[{ id: 's14', type: 'NO', operand: 'I0.5' }]],
              seriesNodes: [],
              outputs: [{ id: 's15', type: 'RESET', operand: 'M0.2' }]
            },
            {
              id: 'net-5',
              title: 'Индикация аварии Q0.4',
              inputBranches: [[{ id: 's16', type: 'NO', operand: 'M0.2' }]],
              seriesNodes: [],
              outputs: [{ id: 's17', type: 'COIL', operand: 'Q0.4' }]
            }
          ]
        }
      ]
    },
    evaluate: (m) => [
      { id: 'sort', label: `Отсортировано брака: ${m.rejectBoxesSorted} / 2`, done: m.rejectBoxesSorted >= 2 },
      { id: 'good', label: `Годных коробок: ${m.goodBoxesDelivered} / 3`, done: m.goodBoxesDelivered >= 3 },
      { id: 'jam', label: 'Отработан тест затора (Q0.4) и сброс кнопкой Reset', done: m.jamFaultTriggeredAndReset }
    ]
  }
];
