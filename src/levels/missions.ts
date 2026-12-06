import { PhysicalInputs, PhysicalOutputs, PlcProgram, PlcTag } from '../plc/types';

export interface SimulationMetrics {
  goodBoxesDelivered: number;
  rejectBoxesSorted: number;
  rejectBoxesMissed: number;
  goodBoxesWronglyPushed: number;
  boxesPalletized: number;
  conveyorRanAfterStartRelease: boolean;
  stopOrEstopVerified: boolean;
  analogSpeedAdjusted: boolean;
  jamFaultTriggeredAndReset: boolean;
  currentBeltSpeedPct: number;
  tankLevelPct: number;
  tankStableSec: number;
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
  /** When true, Conveyor #2 (Q0.5) & Robot Palletizer (Q0.6) are controlled by PLC program */
  enableRobotLine?: boolean;
  stationType?: 'conveyor' | 'tank';
  isSandbox?: boolean;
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
  { name: 'Photo_Exit', address: 'I0.3', dataType: 'Bool', comment: 'Фотодатчик выхода Конв.1' },
  { name: 'Height_Sens', address: 'I0.4', dataType: 'Bool', comment: 'Датчик высокого брака' },
  { name: 'Reset_Btn', address: 'I0.5', dataType: 'Bool', comment: 'Кнопка сброса аварии' },
  { name: 'Robot_Zone', address: 'I0.6', dataType: 'Bool', comment: 'Датчик коробки в зоне робота' },
  { name: 'Robot_Busy', address: 'I0.7', dataType: 'Bool', comment: 'Робот занят циклом укладки' },
  { name: 'Pot_Speed', address: 'IW64', dataType: 'Int', comment: 'Задатчик скорости 0..27648' },
  { name: 'Conv_Motor', address: 'Q0.0', dataType: 'Bool', comment: 'Двигатель конвейера #1' },
  { name: 'Lamp_Run', address: 'Q0.1', dataType: 'Bool', comment: 'Зелёная лампа РАБОТА' },
  { name: 'Pusher_Cyl', address: 'Q0.2', dataType: 'Bool', comment: 'Пневмотолкатель брака' },
  { name: 'Lamp_Ready', address: 'Q0.3', dataType: 'Bool', comment: 'Жёлтая лампа ПАРТИЯ ГОТОВА' },
  { name: 'Lamp_Fault', address: 'Q0.4', dataType: 'Bool', comment: 'Красная лампа АВАРИЯ' },
  { name: 'Conv2_Motor', address: 'Q0.5', dataType: 'Bool', comment: 'Отводящий конвейер #2' },
  { name: 'Robot_Start', address: 'Q0.6', dataType: 'Bool', comment: 'Команда роботу: уложить' },
  { name: 'VFD_Speed', address: 'QW64', dataType: 'Int', comment: 'Задание ЧРП 0..27648' },
  { name: 'M_AutoRun', address: 'M0.0', dataType: 'Bool', comment: 'Флаг авторежима / HMI' },
  { name: 'M_RejectLatch', address: 'M0.1', dataType: 'Bool', comment: 'Защёлка брака' },
  { name: 'M_Fault', address: 'M0.2', dataType: 'Bool', comment: 'Флаг аварии затора' },
  { name: 'DB1.NormVal', address: 'DB1.NormVal', dataType: 'Real', comment: 'Нормализованное 0.0..1.0' },
  { name: 'Tank_Level', address: 'IW66', dataType: 'Int', comment: 'Уровень бака 0..27648 (0..100%)' },
  { name: 'Inlet_Valve', address: 'QW66', dataType: 'Int', comment: 'Клапан подачи 0..27648' },
  { name: 'Drain_Pump', address: 'Q0.7', dataType: 'Bool', comment: 'Насос откачки бака' },
  { name: 'DB1.LevelSP', address: 'DB1.LevelSP', dataType: 'Real', comment: 'Уставка уровня ПИД (0..100%)' }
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
    hint: 'В цепи конвейера поставь NC T1.Q. В отдельной цепи: NO I0.3 -> CTU C1 (PV=4, R=I0.5) -> TON T1 (1500мс) -> COIL Q0.3.',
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
    hint: 'Во второй цепи поставь NO I0.4 -> TP T2 (800 мс) -> COIL Q0.2.',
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
      'Конвейер управляется через частотный преобразователь SINAMICS G120 (QW64: 0..27648). Передай задание с потенциометра оператора (IW64) в частотник через NORM_X и SCALE_X, наблюдая частоту Гц прямо на 3D-экране ЧРП.',
    hint: 'Используй NORM_X (IW64, 0..27648 -> DB1.NormVal) и SCALE_X (DB1.NormVal, 6000..27648 -> QW64).',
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
      { id: 'vfd', label: `Частотник получил задание QW64 (${Math.round((o.vfdSpeedAnalog / 27648) * 100)}%)`, done: o.vfdSpeedAnalog > 2000 },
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
      'Если фотодатчик выхода (I0.3) перекрыт дольше 2.5 секунд (затор — нажми «ИМИТ. ЗАТОРА» на пульте), установи аварию (SET M0.2 и Q0.4) и останови конвейер. Сброс аварии — только кнопкой Reset (I0.5).',
    hint: 'NO I0.3 -> TON T3 (2500 мс) -> SET M0.2. Сброс: NO I0.5 -> RESET M0.2. В цепи конвейера добавь NC M0.2, а M0.2 выведи на Q0.4.',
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
              title: 'Сброс аварии',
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
  },
  {
    id: 'lvl-6-robot-palletizer',
    level: 6,
    title: 'Робот-паллетайзер и 2 конвейера (PRO)',
    subtitle: 'Конвейер #2 (Q0.5), датчик зоны робота (I0.6) и укладка на паллету (Q0.6)',
    description:
      'Запусти основной конвейер (Q0.0) и отводящий поперечный конвейер #2 (Q0.5). Отсортируй высокий брак толкателем (Q0.2). Когда годная коробка доходит до датчика зоны робота (I0.6) и робот свободен (NC I0.7), подай команду укладки Q0.6 — 3D-манипулятор перенесёт её на европаллету!',
    hint: 'Включи Q0.5 вместе с Q0.0 (с блокировкой NC I0.6, чтобы коробка остановилась точно под захватом). В новой цепи: NO I0.6 + NC I0.7 -> COIL Q0.6.',
    sceneConfig: {
      spawnRejects: true,
      rejectRatio: 0.35,
      useAnalogSpeed: false,
      spawnIntervalSec: 3.3,
      enableJamButton: false,
      enableRobotLine: true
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
              title: 'Пуск конвейера #1',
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
              title: 'Пуск конвейера #1 (пауза пока робот занят)',
              inputBranches: [
                [{ id: 's1', type: 'NO', operand: 'I0.0' }],
                [{ id: 's2', type: 'NO', operand: 'M0.0' }]
              ],
              seriesNodes: [
                { id: 's3', type: 'NC', operand: 'I0.1' },
                { id: 's4', type: 'NO', operand: 'I0.2' }
              ],
              outputs: [
                { id: 's5', type: 'COIL', operand: 'M0.0' },
                { id: 's6', type: 'COIL', operand: 'Q0.1' }
              ]
            },
            {
              id: 'net-2',
              title: 'Двигатели Конв.1 (Q0.0) и Конв.2 (Q0.5)',
              inputBranches: [[{ id: 's7', type: 'NO', operand: 'M0.0' }]],
              seriesNodes: [
                { id: 's8', type: 'NC', operand: 'I0.6' },
                { id: 's9', type: 'NC', operand: 'I0.7' }
              ],
              outputs: [
                { id: 's10', type: 'COIL', operand: 'Q0.0' },
                { id: 's11', type: 'COIL', operand: 'Q0.5' }
              ]
            },
            {
              id: 'net-3',
              title: 'Сброс брака толкателем',
              inputBranches: [[{ id: 's12', type: 'NO', operand: 'I0.4' }]],
              seriesNodes: [{ id: 's13', type: 'TP', operand: 'T2', preset: 800, instanceDb: 'T2' }],
              outputs: [{ id: 's14', type: 'COIL', operand: 'Q0.2' }]
            },
            {
              id: 'net-4',
              title: 'Запуск цикла робота-укладчика Q0.6',
              inputBranches: [[{ id: 's15', type: 'NO', operand: 'I0.6' }]],
              seriesNodes: [{ id: 's16', type: 'NC', operand: 'I0.7' }],
              outputs: [{ id: 's17', type: 'COIL', operand: 'Q0.6' }]
            }
          ]
        }
      ]
    },
    evaluate: (m) => [
      { id: 'pallet', label: `Робот уложил на паллету: ${m.boxesPalletized} / 4`, done: m.boxesPalletized >= 4 },
      { id: 'rejects', label: `Отсортировано брака до робота: ${m.rejectBoxesSorted} / 1`, done: m.rejectBoxesSorted >= 1 },
      { id: 'clean', label: 'Брак не попал на паллету', done: m.boxesPalletized >= 4 && m.rejectBoxesMissed === 0 }
    ]
  }
,
  {
    id: 'lvl-7-tank-fill',
    level: 7,
    title: 'Процессный бак: налив и откачка',
    subtitle: '3D-станция бака: датчик уровня IW66, клапан QW66 и насос Q0.7',
    description:
      'Переключаемся на процессную автоматизацию! Открой клапан подачи воды (QW66 = 22000), пока уровень в баке (IW66) меньше 20000 (~72%). При достижении уровня закрой клапан (0) и включи насос откачки Q0.7 кнопкой Reset (I0.5) или в автомате.',
    hint: 'В сети 1: NO I0.2 + CMP_LT (IW66 < 20000) -> MOVE 22000 в QW66. В сети 2: CMP_GE (IW66 >= 20000) -> MOVE 0 в QW66 и COIL Q0.3.',
    sceneConfig: {
      spawnRejects: false,
      rejectRatio: 0,
      useAnalogSpeed: false,
      spawnIntervalSec: 3.0,
      enableJamButton: false,
      stationType: 'tank'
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
              title: 'Открыть клапан подачи QW66 при низком уровне',
              inputBranches: [[{ id: 'n1', type: 'NO', operand: 'I0.2' }]],
              seriesNodes: [{ id: 'n2', type: 'CMP_LT', operand: 'IW66', operand2: '20000' }],
              outputs: [{ id: 'n3', type: 'MOVE', operand: '22000', outOperand: 'QW66' }]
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
              title: 'Налив бака (IW66 < 20000 -> QW66 = 22000)',
              inputBranches: [[{ id: 's1', type: 'NO', operand: 'I0.2' }]],
              seriesNodes: [{ id: 's2', type: 'CMP_LT', operand: 'IW66', operand2: '20000' }],
              outputs: [{ id: 's3', type: 'MOVE', operand: '22000', outOperand: 'QW66' }]
            },
            {
              id: 'net-2',
              title: 'Закрытие клапана при заполнении (IW66 >= 20000)',
              inputBranches: [[{ id: 's4', type: 'NO', operand: 'I0.2' }]],
              seriesNodes: [{ id: 's5', type: 'CMP_GE', operand: 'IW66', operand2: '20000' }],
              outputs: [
                { id: 's6', type: 'MOVE', operand: '0', outOperand: 'QW66' },
                { id: 's7', type: 'COIL', operand: 'Q0.3' }
              ]
            },
            {
              id: 'net-3',
              title: 'Ручная откачка насосом Q0.7 по кнопке RESET (I0.5)',
              inputBranches: [[{ id: 's8', type: 'NO', operand: 'I0.5' }]],
              seriesNodes: [],
              outputs: [{ id: 's9', type: 'COIL', operand: 'Q0.7' }]
            }
          ]
        }
      ]
    },
    evaluate: (m, _i, o) => [
      { id: 'fill', label: `Уровень бака достигнут: ${Math.round(m.tankLevelPct)}% / 72%`, done: m.tankLevelPct >= 70 },
      { id: 'closed', label: 'Клапан QW66 закрыт при заполнении', done: m.tankLevelPct >= 70 && o.inletValveAnalog < 1000 },
      { id: 'ready', label: 'Зажглась лампа «Готово» (Q0.3)', done: o.lampReady && m.tankLevelPct >= 70 }
    ]
  },
  {
    id: 'lvl-8-pid-level',
    level: 8,
    title: 'ПИД-регулятор уровня (PID_Compact PRO)',
    subtitle: 'Стабилизация уровня воды 65% при включённом насосе откачки Q0.7',
    description:
      'Включи насос откачки (Q0.7) и используй блок PID_Compact (уставка 65%, датчик IW66, выход на клапан QW66), чтобы автоматически удерживать уровень воды в баке ровно на 65% ± 5% в течение 4 секунд.',
    hint: 'В сети 1: NO I0.2 -> PID_COMPACT (operand=65, operand2=IW66, outOperand=QW66, MIN Kp=3.5, MAX Ki=0.6) и катушка Q0.7.',
    sceneConfig: {
      spawnRejects: false,
      rejectRatio: 0,
      useAnalogSpeed: false,
      spawnIntervalSec: 3.0,
      enableJamButton: false,
      stationType: 'tank'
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
              title: 'Запусти насос Q0.7 и добавь PID_COMPACT',
              inputBranches: [[{ id: 'n1', type: 'NO', operand: 'I0.2' }]],
              seriesNodes: [],
              outputs: [{ id: 'n2', type: 'COIL', operand: 'Q0.7' }]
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
              title: 'ПИД-регулятор уровня 65% + насос откачки Q0.7',
              inputBranches: [[{ id: 's1', type: 'NO', operand: 'I0.2' }]],
              seriesNodes: [
                {
                  id: 's2',
                  type: 'PID_COMPACT',
                  operand: '65',
                  operand2: 'IW66',
                  outOperand: 'QW66',
                  minVal: 3.5,
                  maxVal: 0.65,
                  instanceDb: 'PID_1'
                }
              ],
              outputs: [
                { id: 's3', type: 'COIL', operand: 'Q0.7' },
                { id: 's4', type: 'COIL', operand: 'Q0.1' }
              ]
            }
          ]
        }
      ]
    },
    evaluate: (m, _i, o) => [
      { id: 'pump', label: 'Насос откачки Q0.7 работает под нагрузкой', done: o.drainPump },
      { id: 'level', label: `Текущий уровень: ${Math.round(m.tankLevelPct)}% (цель 60–70%)`, done: m.tankLevelPct >= 60 && m.tankLevelPct <= 70 },
      { id: 'stable', label: `Стабильное удержание ПИД: ${m.tankStableSec.toFixed(1)} / 4.0 сек`, done: m.tankStableSec >= 4.0 }
    ]
  },
  {
    id: 'lvl-9-sandbox',
    level: 9,
    title: 'Свободная Песочница (Sandbox)',
    subtitle: 'Все узлы активны: робот, ЧРП, толкатель, затор и свободные эксперименты',
    description:
      'Никаких ограничений! Тестируй любые программы на LAD, FBD и SCL, рисуй свой экран HMI, создавай блоки FC и нажимай прямо по 3D-оборудованию для имитации неисправностей (Troubleshooting).',
    hint: 'Попробуй тапнуть прямо по 3D-датчику, двигателю или ПЛК S7-1200, чтобы открыть карточку диагностики и имитировать обрыв!',
    sceneConfig: {
      spawnRejects: true,
      rejectRatio: 0.35,
      useAnalogSpeed: true,
      spawnIntervalSec: 3.0,
      enableJamButton: true,
      enableRobotLine: true,
      isSandbox: true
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
              title: 'Свободная логика линии',
              inputBranches: [
                [{ id: 'n1', type: 'NO', operand: 'I0.0' }],
                [{ id: 'n2', type: 'NO', operand: 'M0.0' }]
              ],
              seriesNodes: [
                { id: 'n3', type: 'NC', operand: 'I0.1' },
                { id: 'n4', type: 'NO', operand: 'I0.2' }
              ],
              outputs: [
                { id: 'n5', type: 'COIL', operand: 'Q0.0' },
                { id: 'n6', type: 'COIL', operand: 'Q0.5' },
                { id: 'n7', type: 'COIL', operand: 'Q0.1' }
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
              title: 'Свободная линия + ЧРП + Робот',
              inputBranches: [
                [{ id: 's1', type: 'NO', operand: 'I0.0' }],
                [{ id: 's2', type: 'NO', operand: 'M0.0' }]
              ],
              seriesNodes: [
                { id: 's3', type: 'NC', operand: 'I0.1' },
                { id: 's4', type: 'NO', operand: 'I0.2' }
              ],
              outputs: [
                { id: 's5', type: 'COIL', operand: 'M0.0' },
                { id: 's6', type: 'COIL', operand: 'Q0.1' }
              ]
            },
            {
              id: 'net-2',
              title: 'Управление двигателями и частотником',
              inputBranches: [[{ id: 's7', type: 'NO', operand: 'M0.0' }]],
              seriesNodes: [{ id: 's8', type: 'NC', operand: 'I0.6' }],
              outputs: [
                { id: 's9', type: 'COIL', operand: 'Q0.0' },
                { id: 's10', type: 'COIL', operand: 'Q0.5' },
                { id: 's11', type: 'MOVE', operand: 'IW64', outOperand: 'QW64' }
              ]
            },
            {
              id: 'net-3',
              title: 'Сортировка и робот',
              inputBranches: [[{ id: 's12', type: 'NO', operand: 'I0.4' }]],
              seriesNodes: [{ id: 's13', type: 'TP', operand: 'T2', preset: 800, instanceDb: 'T2' }],
              outputs: [{ id: 's14', type: 'COIL', operand: 'Q0.2' }]
            },
            {
              id: 'net-4',
              title: 'Укладка роботом',
              inputBranches: [[{ id: 's15', type: 'NO', operand: 'I0.6' }]],
              seriesNodes: [{ id: 's16', type: 'NC', operand: 'I0.7' }],
              outputs: [{ id: 's17', type: 'COIL', operand: 'Q0.6' }]
            }
          ]
        }
      ]
    },
    evaluate: (m) => [
      { id: 'sb1', label: `Свободный режим: доставлено ${m.goodBoxesDelivered} / отсортировано ${m.rejectBoxesSorted}`, done: m.goodBoxesDelivered >= 1 || m.boxesPalletized >= 1 }
    ]
  }
];
