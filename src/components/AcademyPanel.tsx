import React, { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, Play } from 'lucide-react';

interface AcademyPanelProps {
  onTrySclExample?: (code: string) => void;
}

interface LessonItem {
  id: string;
  category: 'basics' | 'lad' | 'fbd' | 'scl' | 'timers' | 'analog';
  badge: string;
  title: string;
  summary: string;
  points: string[];
  codeExample?: string;
  showTimerDiagram?: boolean;
}

const LESSONS: LessonItem[] = [
  {
    id: 'scan-cycle',
    category: 'basics',
    badge: 'Основы S7-1200',
    title: 'Как работает цикл сканирования OB1',
    summary:
      'ПЛК не ждёт событий как обычный смартфон — он бесконечно крутит один и тот же цикл сотни раз в секунду (каждые 1–20 мс).',
    points: [
      'Шаг 1 (Чтение входов I): контроллер считывает физические кнопки и датчики (I0.0..I0.7, IW64) и записывает их снимок в память.',
      'Шаг 2 (Выполнение OB1): сверху вниз выполняются все сети LAD/FBD, а затем блок FC_SCL. В памяти можно свободно использовать флаги M и блоки данных DB.',
      'Шаг 3 (Запись выходов Q): итоговые значения Q0.0..Q0.6 и QW64 подаются на двигатели, лампы, пневмоклапаны и робот.',
      'Важно: в режиме STOP контроллер принудительно обнуляет все выходы Q в 0 ради безопасности оборудования.'
    ]
  },
  {
    id: 'lad-basics',
    category: 'lad',
    badge: 'Язык LAD',
    title: 'Релейная логика: NO, NC, самоподхват и E-Stop',
    summary:
      'LAD (Ladder Diagram) — графический язык, похожий на электрическую схему. Ток «течёт» слева направо от шины питания к катушкам.',
    points: [
      '—| |— (NO, нормально-открытый): пропускает сигнал, когда тег равен 1 (кнопка нажата или датчик сработал).',
      '—|/|— (NC, нормально-замкнутый): пропускает сигнал, когда тег равен 0. Идеален для кнопки СТОП или блокировки по аварии.',
      'Самоподхват (Latching): кнопка ПУСК (I0.0) работает только пока ты держишь палец. Чтобы конвейер не встал, параллельно I0.0 ставят ветку OR с контактом самого выхода Q0.0.',
      'Почему E-Stop (I0.2) в схеме ставят как NO? В реальной промышленности грибок E-Stop физически замкнут (даёт 1 в норме). Если провод оборвётся, придёт 0 — и линия безопасно встанет!'
    ]
  },
  {
    id: 'fbd-basics',
    category: 'fbd',
    badge: 'Язык FBD',
    title: 'Функциональные блоки: AND, OR и цепочки',
    summary:
      'FBD (Function Block Diagram) показывает ту же самую программу в виде логических микросхем и блоков — в симуляторе можно переключаться между LAD и FBD в один тап.',
    points: [
      'Блок & (AND): выход станет 1 только если ВСЕ входы равны 1 (эквивалент последовательных контактов в LAD).',
      'Блок >=1 (OR): выход станет 1, если ХОТЯ БЫ ОДИН вход равен 1 (эквивалент параллельной ветки в LAD).',
      'Знак ! перед тегом (например !I0.1) означает инверсию (НЕ / NC).',
      'FBD особенно удобен для цепочек обработки данных: датчики -> таймеры -> счётчики -> выходы.'
    ]
  },
  {
    id: 'timers-iec',
    category: 'timers',
    badge: 'Таймеры и счётчики',
    title: 'Разница между TON, TOF и TP (+ счётчик CTU)',
    summary:
      'В Siemens S7-1200 каждый таймер хранит своё состояние в экземплярном блоке данных (T1, T2) с выходом Q и текущим временем ET.',
    points: [
      'TON (Задержка включения): ждёт время PT пока на входе 1, и только потом включает Q=1. Идеален для контроля затора (если датчик перекрыт дольше 2.5 сек -> авария).',
      'TOF (Задержка выключения): сразу включает Q=1, а когда вход пропадает — держит Q=1 ещё время PT. Удобен для выбега вентилятора или конвейера.',
      'TP (Импульс): по фронту на входе выдаёт ровно один чёткий импульс длительностью PT (например 800 мс на пневмотолкатель Q0.2).',
      'CTU (Счётчик вверх): прибавляет +1 к CV на каждый фронт входа. Когда CV >= PV, включает выход Q=1. Сброс в 0 — по входу R.'
    ],
    showTimerDiagram: true
  },
  {
    id: 'scl-guide',
    category: 'scl',
    badge: 'Язык SCL',
    title: 'Текстовый язык SCL: IF/THEN, := и таймеры',
    summary:
      'SCL (Structured Control Language) — современный текстовый язык Siemens, похожий на Pascal/Python. Сложные расчёты, условия и алгоритмы на нём пишутся в 3 раза быстрее, чем в LAD.',
    points: [
      'Присваивание пишется через двоеточие и равно (:=), а сравнение — через обычное равно (=). В конце команды ставится точка с запятой (;).',
      'Условия: IF <условие> THEN ... ELSIF ... ELSE ... END_IF;',
      'Таймеры вызываются как функции: TON("T1", I0.3, 2000); а результат читается через T1.Q или T1.ET.',
      'Нажми кнопку ниже, чтобы сразу загрузить рабочий пример SCL в симулятор и посмотреть, как он управляет 3D-конвейером!'
    ],
    codeExample: `// Полный пример на Siemens SCL:
// 1. Самоподхват конвейера (с пульта I0.0 или с экрана HMI M0.0)
IF (I0.0 OR M0.0 OR Q0.0) AND NOT I0.1 AND I0.2 THEN
  Q0.0 := TRUE;
  Q0.1 := TRUE;
ELSE
  Q0.0 := FALSE;
  Q0.1 := FALSE;
END_IF;

// 2. Пневмотолкатель брака по датчику высоты (импульс 800 мс)
TP("T2", I0.4, 800);
Q0.2 := T2.Q;

// 3. Масштабирование скорости ЧРП с потенциометра IW64
DB1.NormVal := NORM_X(IW64, 0, 27648);
QW64 := SCALE_X(DB1.NormVal, 6000, 27648);`
  },
  {
    id: 'analog-hmi',
    category: 'analog',
    badge: 'Аналоги и HMI',
    title: 'Число 27648 в Siemens и связка с экраном HMI',
    summary:
      'В реальных модулях Siemens S7-1200 аналоговые сигналы 0–10В или 4–20мА всегда оцифровываются в целочисленный диапазон от 0 до 27648.',
    points: [
      'NORM_X переводит «сырое» число с входа IW64 (0..27648) в долю от 0.0 до 1.0 (Real) и кладёт в DB1.NormVal.',
      'SCALE_X превращает 0.0..1.0 в нужный тебе диапазон (например 0..50 Гц или 6000..27648 для выхода частотника QW64).',
      'Как связать свой экран HMI с ПЛК: на вкладке HMI в режиме «Дизайнер» нарисуй кнопку и назначь ей маркер M0.0 (SET/RESET). В LAD или SCL добавь M0.0 в цепь пуска — и твоя нарисованная кнопка начнёт запускать 3D-линию!'
    ]
  }
];

const CATEGORIES: { id: string; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'basics', label: 'Основы' },
  { id: 'lad', label: 'LAD' },
  { id: 'fbd', label: 'FBD' },
  { id: 'scl', label: 'SCL' },
  { id: 'timers', label: 'Таймеры' },
  { id: 'analog', label: 'Аналоги/HMI' }
];

export const AcademyPanel: React.FC<AcademyPanelProps> = ({ onTrySclExample }) => {
  const [cat, setCat] = useState<string>('all');
  const [openId, setOpenId] = useState<string>('scan-cycle');

  const visible = cat === 'all' ? LESSONS : LESSONS.filter((l) => l.category === cat);

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
        <BookOpen size={15} color="#5eead4" />
        <strong style={{ fontSize: 13 }}>Академия S7-1200 — справочник и уроки</strong>
      </div>

      <div style={{ display: 'flex', gap: 5, overflowX: 'auto', paddingBottom: 8, marginBottom: 6 }}>
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`hud-pill ${cat === c.id ? 'active' : ''}`}
            style={{ whiteSpace: 'nowrap', padding: '6px 11px' }}
            onClick={() => setCat(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>

      {visible.map((lesson) => {
        const isOpen = openId === lesson.id;
        return (
          <div key={lesson.id} className="net-card" style={{ marginBottom: 10 }}>
            <button
              type="button"
              onClick={() => setOpenId(isOpen ? '' : lesson.id)}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '12px 12px',
                background: 'transparent',
                border: 'none',
                textAlign: 'left',
                cursor: 'pointer'
              }}
            >
              <div>
                <span
                  style={{
                    display: 'inline-block',
                    fontSize: 10,
                    fontWeight: 700,
                    color: '#5eead4',
                    background: 'rgba(0,161,156,0.18)',
                    padding: '2px 7px',
                    borderRadius: 999,
                    marginBottom: 4
                  }}
                >
                  {lesson.badge}
                </span>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#f8fafc' }}>
                  {lesson.title}
                </div>
              </div>
              {isOpen ? <ChevronUp size={18} color="#94a3b8" /> : <ChevronDown size={18} color="#94a3b8" />}
            </button>

            {isOpen && (
              <div style={{ padding: '0 12px 12px 12px', borderTop: '1px solid rgba(148,163,184,0.12)' }}>
                <p style={{ fontSize: 12.5, color: '#cbd5e1', lineHeight: 1.5, margin: '10px 0' }}>
                  {lesson.summary}
                </p>

                <ul style={{ margin: '0 0 10px 0', paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {lesson.points.map((pt, idx) => (
                    <li key={idx} style={{ fontSize: 12, color: '#e2e8f0', lineHeight: 1.45 }}>
                      {pt}
                    </li>
                  ))}
                </ul>

                {lesson.showTimerDiagram && (
                  <div
                    style={{
                      background: '#090d16',
                      border: '1px solid rgba(56,189,248,0.25)',
                      borderRadius: 8,
                      padding: 8,
                      marginBottom: 8
                    }}
                  >
                    <svg viewBox="0 0 320 124" style={{ width: '100%', height: 'auto', display: 'block' }}>
                      <text x={4} y={14} fill="#38bdf8" fontSize={10} fontFamily="monospace">IN (Вход)</text>
                      <path d="M 76 18 L 110 18 L 110 6 L 210 6 L 210 18 L 310 18" fill="none" stroke="#38bdf8" strokeWidth={2} />

                      <text x={4} y={46} fill="#22c55e" fontSize={10} fontFamily="monospace">TON (Q)</text>
                      <path d="M 76 50 L 155 50 L 155 38 L 210 38 L 210 50 L 310 50" fill="none" stroke="#22c55e" strokeWidth={2} />
                      <text x={122} y={47} fill="#94a3b8" fontSize={8} fontFamily="monospace">PT</text>

                      <text x={4} y={78} fill="#f59e0b" fontSize={10} fontFamily="monospace">TOF (Q)</text>
                      <path d="M 76 82 L 110 82 L 110 70 L 255 70 L 255 82 L 310 82" fill="none" stroke="#f59e0b" strokeWidth={2} />
                      <text x={225} y={79} fill="#94a3b8" fontSize={8} fontFamily="monospace">PT</text>

                      <text x={4} y={110} fill="#a855f7" fontSize={10} fontFamily="monospace">TP  (Q)</text>
                      <path d="M 76 114 L 110 114 L 110 102 L 165 102 L 165 114 L 310 114" fill="none" stroke="#a855f7" strokeWidth={2} />
                      <text x={130} y={111} fill="#94a3b8" fontSize={8} fontFamily="monospace">PT</text>
                    </svg>
                  </div>
                )}

                {lesson.codeExample && (
                  <div>
                    <pre
                      style={{
                        background: '#090d16',
                        border: '1px solid rgba(148,163,184,0.22)',
                        borderRadius: 8,
                        padding: 10,
                        fontSize: 11,
                        color: '#7dd3fc',
                        overflowX: 'auto',
                        margin: '0 0 8px 0'
                      }}
                    >
                      {lesson.codeExample}
                    </pre>
                    {onTrySclExample && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ width: '100%', padding: '9px 12px' }}
                        onClick={() => onTrySclExample(lesson.codeExample!)}
                      >
                        <Play size={13} /> Загрузить этот пример в SCL и запустить
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
