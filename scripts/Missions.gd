class_name Missions
extends RefCounted

static func get_all() -> Array:
	return [
		{
			"level": 1,
			"title": "Пуск и самоподхват конвейера",
			"desc": "Запусти конвейер (Q0.0) кнопкой ПУСК (I0.0) и удерживай самоподхватом. Останавливай по СТОП (I0.1) или E-Stop (I0.2 NC). Включай зелёную лампу (Q0.1).",
			"hint": "Добавь ветку OR с Q0.0, последовательно NC I0.1 и NO I0.2, на выход — Q0.0 и Q0.1.",
			"station": "conveyor",
			"spawn_rejects": false,
			"use_analog": false,
			"enable_robot": false,
			"starter": [
				{
					"id": "nw1",
					"title": "Пуск конвейера",
					"branches": [[{"id": "n1", "type": "NO", "op": "I0.0"}]],
					"series": [{"id": "n2", "type": "NO", "op": "I0.2"}],
					"outputs": [{"id": "n3", "type": "COIL", "op": "Q0.0"}]
				}
			],
			"solution": [
				{
					"id": "nw1",
					"title": "Пуск/Стоп с самоподхватом",
					"branches": [
						[{"id": "s1", "type": "NO", "op": "I0.0"}],
						[{"id": "s2", "type": "NO", "op": "Q0.0"}]
					],
					"series": [
						{"id": "s3", "type": "NC", "op": "I0.1"},
						{"id": "s4", "type": "NO", "op": "I0.2"}
					],
					"outputs": [
						{"id": "s5", "type": "COIL", "op": "Q0.0"},
						{"id": "s6", "type": "COIL", "op": "Q0.1"}
					]
				}
			]
		},
		{
			"level": 2,
			"title": "Счётчик партии и таймер выбега",
			"desc": "Считай коробки фотодатчиком I0.3 (CTU C1, PV=4). После 4-й коробки выдержи выбег TON T1 (1.5с), останови ленту и зажги лампу Q0.3.",
			"hint": "В цепи конвейера добавь NC T1.Q. Во второй цепи: NO I0.3 -> CTU C1 (4, сброс I0.5) -> TON T1 (1500мс) -> COIL Q0.3.",
			"station": "conveyor",
			"spawn_rejects": false,
			"use_analog": false,
			"enable_robot": false,
			"starter": [
				{
					"id": "nw1",
					"title": "Пуск конвейера",
					"branches": [
						[{"id": "n1", "type": "NO", "op": "I0.0"}],
						[{"id": "n2", "type": "NO", "op": "Q0.0"}]
					],
					"series": [
						{"id": "n3", "type": "NC", "op": "I0.1"},
						{"id": "n4", "type": "NO", "op": "I0.2"}
					],
					"outputs": [
						{"id": "n5", "type": "COIL", "op": "Q0.0"},
						{"id": "n6", "type": "COIL", "op": "Q0.1"}
					]
				}
			],
			"solution": [
				{
					"id": "nw1",
					"title": "Пуск до завершения партии (T1.Q)",
					"branches": [
						[{"id": "s1", "type": "NO", "op": "I0.0"}],
						[{"id": "s2", "type": "NO", "op": "Q0.0"}]
					],
					"series": [
						{"id": "s3", "type": "NC", "op": "I0.1"},
						{"id": "s4", "type": "NO", "op": "I0.2"},
						{"id": "s5", "type": "NC", "op": "T1.Q"}
					],
					"outputs": [
						{"id": "s6", "type": "COIL", "op": "Q0.0"},
						{"id": "s7", "type": "COIL", "op": "Q0.1"}
					]
				},
				{
					"id": "nw2",
					"title": "Счётчик CTU (4 шт.) + выбег TON 1.5с",
					"branches": [[{"id": "s8", "type": "NO", "op": "I0.3"}]],
					"series": [
						{"id": "s9", "type": "CTU", "op": "C1", "op2": "I0.5", "preset": 4},
						{"id": "s10", "type": "TON", "op": "T1", "preset": 1500}
					],
					"outputs": [{"id": "s11", "type": "COIL", "op": "Q0.3"}]
				}
			]
		},
		{
			"level": 3,
			"title": "Сортировка брака пневмотолкателем",
			"desc": "Высокие красные ящики (брак) перекрывают датчик высоты I0.4. Подай импульс TP (800 мс) на пневмоцилиндр Q0.2, чтобы сбросить брак в боковой лоток.",
			"hint": "Сеть 2: NO I0.4 -> TP T2 (800 мс) -> COIL Q0.2.",
			"station": "conveyor",
			"spawn_rejects": true,
			"use_analog": false,
			"enable_robot": false,
			"starter": [
				{
					"id": "nw1",
					"title": "Пуск конвейера",
					"branches": [
						[{"id": "n1", "type": "NO", "op": "I0.0"}],
						[{"id": "n2", "type": "NO", "op": "Q0.0"}]
					],
					"series": [
						{"id": "n3", "type": "NC", "op": "I0.1"},
						{"id": "n4", "type": "NO", "op": "I0.2"}
					],
					"outputs": [
						{"id": "n5", "type": "COIL", "op": "Q0.0"},
						{"id": "n6", "type": "COIL", "op": "Q0.1"}
					]
				}
			],
			"solution": [
				{
					"id": "nw1",
					"title": "Пуск конвейера",
					"branches": [
						[{"id": "s1", "type": "NO", "op": "I0.0"}],
						[{"id": "s2", "type": "NO", "op": "Q0.0"}]
					],
					"series": [
						{"id": "s3", "type": "NC", "op": "I0.1"},
						{"id": "s4", "type": "NO", "op": "I0.2"}
					],
					"outputs": [
						{"id": "s5", "type": "COIL", "op": "Q0.0"},
						{"id": "s6", "type": "COIL", "op": "Q0.1"}
					]
				},
				{
					"id": "nw2",
					"title": "Сброс брака импульсом TP",
					"branches": [[{"id": "s7", "type": "NO", "op": "I0.4"}]],
					"series": [{"id": "s8", "type": "TP", "op": "T2", "preset": 800}],
					"outputs": [{"id": "s9", "type": "COIL", "op": "Q0.2"}]
				}
			]
		},
		{
			"level": 4,
			"title": "Аналоговый частотник SINAMICS G120",
			"desc": "Масштабируй аналоговый вход потенциометра IW64 (0..27648) через NORM_X и SCALE_X на выход ЧРП QW64 для плавной регулировки скорости ленты.",
			"hint": "Сеть 2: NO Q0.0 -> NORM_X (IW64 -> DB1.Norm) -> SCALE_X (DB1.Norm -> QW64, 6000..27648).",
			"station": "conveyor",
			"spawn_rejects": false,
			"use_analog": true,
			"enable_robot": false,
			"starter": [
				{
					"id": "nw1",
					"title": "Пуск ЧРП",
					"branches": [
						[{"id": "n1", "type": "NO", "op": "I0.0"}],
						[{"id": "n2", "type": "NO", "op": "Q0.0"}]
					],
					"series": [
						{"id": "n3", "type": "NC", "op": "I0.1"},
						{"id": "n4", "type": "NO", "op": "I0.2"}
					],
					"outputs": [
						{"id": "n5", "type": "COIL", "op": "Q0.0"},
						{"id": "n6", "type": "COIL", "op": "Q0.1"}
					]
				}
			],
			"solution": [
				{
					"id": "nw1",
					"title": "Пуск ЧРП",
					"branches": [
						[{"id": "s1", "type": "NO", "op": "I0.0"}],
						[{"id": "s2", "type": "NO", "op": "Q0.0"}]
					],
					"series": [
						{"id": "s3", "type": "NC", "op": "I0.1"},
						{"id": "s4", "type": "NO", "op": "I0.2"}
					],
					"outputs": [
						{"id": "s5", "type": "COIL", "op": "Q0.0"},
						{"id": "s6", "type": "COIL", "op": "Q0.1"}
					]
				},
				{
					"id": "nw2",
					"title": "Масштабирование IW64 -> QW64",
					"branches": [[{"id": "s7", "type": "NO", "op": "Q0.0"}]],
					"series": [{"id": "s8", "type": "NORM_X", "op": "IW64", "out": "DB1.Norm", "min": 0, "max": 27648}],
					"outputs": [{"id": "s9", "type": "SCALE_X", "op": "DB1.Norm", "out": "QW64", "min": 6000, "max": 27648}]
				}
			]
		},
		{
			"level": 5,
			"title": "Робот-паллетайзер и 2 конвейера (PRO)",
			"desc": "Запусти оба конвейера (Q0.0, Q0.5), отсортируй брак (Q0.2) и запускай цикл 3D-робота (Q0.6), когда коробка приходит на датчик I0.6 и робот свободен (NC I0.7).",
			"hint": "Останавливай Q0.0/Q0.5 по NC I0.6 и NC I0.7. Для робота: NO I0.6 + NC I0.7 -> COIL Q0.6.",
			"station": "conveyor",
			"spawn_rejects": true,
			"use_analog": false,
			"enable_robot": true,
			"starter": [
				{
					"id": "nw1",
					"title": "Пуск линии",
					"branches": [
						[{"id": "n1", "type": "NO", "op": "I0.0"}],
						[{"id": "n2", "type": "NO", "op": "M0.0"}]
					],
					"series": [
						{"id": "n3", "type": "NC", "op": "I0.1"},
						{"id": "n4", "type": "NO", "op": "I0.2"}
					],
					"outputs": [
						{"id": "n5", "type": "COIL", "op": "M0.0"},
						{"id": "n6", "type": "COIL", "op": "Q0.1"}
					]
				}
			],
			"solution": [
				{
					"id": "nw1",
					"title": "Авторежим линии M0.0",
					"branches": [
						[{"id": "s1", "type": "NO", "op": "I0.0"}],
						[{"id": "s2", "type": "NO", "op": "M0.0"}]
					],
					"series": [
						{"id": "s3", "type": "NC", "op": "I0.1"},
						{"id": "s4", "type": "NO", "op": "I0.2"}
					],
					"outputs": [
						{"id": "s5", "type": "COIL", "op": "M0.0"},
						{"id": "s6", "type": "COIL", "op": "Q0.1"}
					]
				},
				{
					"id": "nw2",
					"title": "Конвейеры Q0.0 и Q0.5",
					"branches": [[{"id": "s7", "type": "NO", "op": "M0.0"}]],
					"series": [
						{"id": "s8", "type": "NC", "op": "I0.6"},
						{"id": "s9", "type": "NC", "op": "I0.7"}
					],
					"outputs": [
						{"id": "s10", "type": "COIL", "op": "Q0.0"},
						{"id": "s11", "type": "COIL", "op": "Q0.5"}
					]
				},
				{
					"id": "nw3",
					"title": "Сброс брака Q0.2",
					"branches": [[{"id": "s12", "type": "NO", "op": "I0.4"}]],
					"series": [{"id": "s13", "type": "TP", "op": "T2", "preset": 800}],
					"outputs": [{"id": "s14", "type": "COIL", "op": "Q0.2"}]
				},
				{
					"id": "nw4",
					"title": "Команда роботу Q0.6",
					"branches": [[{"id": "s15", "type": "NO", "op": "I0.6"}]],
					"series": [{"id": "s16", "type": "NC", "op": "I0.7"}],
					"outputs": [{"id": "s17", "type": "COIL", "op": "Q0.6"}]
				}
			]
		},
		{
			"level": 6,
			"title": "Процессный бак и ПИД-регулятор (PID_Compact)",
			"desc": "Включи насос откачки Q0.7 и удерживай уровень жидкости в прозрачном 3D-баке (IW66) на 65% с помощью блока PID_COMPACT и клапана QW66.",
			"hint": "Сеть 1: NO I0.2 -> PID_COMPACT (65, IW66 -> QW66) и катушка Q0.7.",
			"station": "tank",
			"spawn_rejects": false,
			"use_analog": false,
			"enable_robot": false,
			"starter": [
				{
					"id": "nw1",
					"title": "Насос Q0.7 (добавь PID_COMPACT)",
					"branches": [[{"id": "n1", "type": "NO", "op": "I0.2"}]],
					"series": [],
					"outputs": [{"id": "n2", "type": "COIL", "op": "Q0.7"}]
				}
			],
			"solution": [
				{
					"id": "nw1",
					"title": "ПИД-регулирование уровня 65% + насос Q0.7",
					"branches": [[{"id": "s1", "type": "NO", "op": "I0.2"}]],
					"series": [
						{"id": "s2", "type": "PID_COMPACT", "op": "65", "op2": "IW66", "out": "QW66", "min": 3.5, "max": 0.65}
					],
					"outputs": [
						{"id": "s3", "type": "COIL", "op": "Q0.7"},
						{"id": "s4", "type": "COIL", "op": "Q0.1"}
					]
				}
			]
		}
	]
