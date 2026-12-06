extends Control

const PlcCore = preload("res://scripts/PlcCore.gd")
const FactoryWorld3D = preload("res://scripts/FactoryWorld3D.gd")
const Missions = preload("res://scripts/Missions.gd")
const AcademyData = preload("res://scripts/AcademyData.gd")
const TraceGraph = preload("res://scripts/TraceGraph.gd")

# S7-1200 3D PLC Simulator — Fullscreen Landscape Mobile HUD + Collapsible Left Sidebar + Slide-Out TIA Drawer

var plc
var world3d
var missions: Array = []
var lessons: Array = []
var active_mission_idx: int = 0
var active_tab: String = "mission"
var editor_lang: String = "LAD"
var sidebar_open: bool = true
var drawer_open: bool = true

var panel_inputs: Dictionary = {
	"start_btn": false,
	"stop_btn": false,
	"estop_nc": true,
	"reset_btn": false,
	"speed_pot": 18500.0
}
var last_inputs: Dictionary = {}
var last_outputs: Dictionary = {}

# UI references
var run_btn: Button
var status_lbl: Label
var sidebar_panel: PanelContainer
var right_drawer: PanelContainer
var content_box: VBoxContainer
var estop_btn: Button
var pot_box: HBoxContainer
var pot_lbl: Label
var tab_buttons: Dictionary = {}
var trace_graph = null
var trace_buffer: Array[Dictionary] = []

# TIA Inspector Popup
var inspector_panel: PanelContainer
var inspector_box: VBoxContainer
var inspect_ctx: Dictionary = {}

var quiz_answers: Dictionary = {}
var open_lesson_id: String = "ob1"

var ui_sync_accum: float = 0.0
var is_dragging_3d: bool = false

var hmi_widgets: Array = [
	{"label": "ПУСК HMI\n(M0.0 = 1)", "tag": "M0.0", "action": "set", "color": Color(0.12, 0.72, 0.34)},
	{"label": "СТОП HMI\n(M0.0 = 0)", "tag": "M0.0", "action": "reset", "color": Color(0.85, 0.22, 0.22)},
	{"label": "ТОЛКАТЕЛЬ\n(Q0.2)", "tag": "Q0.2", "action": "momentary", "color": Color(0.92, 0.58, 0.08)}
]

const QUICK_TAGS := [
	["I0.0", "ПУСК"], ["I0.1", "СТОП"], ["I0.2", "E-Stop"], ["I0.3", "Фото"],
	["I0.4", "Высота"], ["I0.5", "Reset"], ["I0.6", "РоботЗона"], ["I0.7", "РоботЗанят"],
	["Q0.0", "Конв.1"], ["Q0.1", "Лампа"], ["Q0.2", "Толкат."], ["Q0.3", "Готово"],
	["Q0.4", "Авария"], ["Q0.5", "Конв.2"], ["Q0.6", "Робот"], ["Q0.7", "Насос"],
	["M0.0", "Авто"], ["T1.Q", "Тайм.1"], ["C1.Q", "Счёт.1"],
	["IW64", "Потенц."], ["QW64", "ЧРП"], ["IW66", "Уровень"], ["QW66", "Клапан"]
]

func _ready() -> void:
	plc = PlcCore.new()
	missions = Missions.get_all()
	lessons = AcademyData.get_lessons()

	_build_ui_layout()
	_select_mission(0)

func _style_box(bg: Color, border: Color = Color(0.28, 0.38, 0.52, 0.55), radius: int = 10, bw: int = 2) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(bw)
	sb.set_corner_radius_all(radius)
	sb.content_margin_left = 12
	sb.content_margin_right = 12
	sb.content_margin_top = 8
	sb.content_margin_bottom = 8
	return sb

func _make_btn(txt: String, bg: Color = Color(0.12, 0.16, 0.24), min_h: int = 44, font_sz: int = 17) -> Button:
	var b := Button.new()
	b.text = txt
	b.custom_minimum_size = Vector2(0, min_h)
	b.add_theme_font_size_override("font_size", font_sz)
	b.add_theme_color_override("font_color", Color(0.96, 0.98, 1.0))
	b.add_theme_stylebox_override("normal", _style_box(bg, Color(0.45, 0.58, 0.74, 0.45), 10, 2))
	b.add_theme_stylebox_override("pressed", _style_box(bg.lightened(0.22), Color(0.0, 0.90, 0.85), 10, 2))
	b.add_theme_stylebox_override("hover", _style_box(bg.lightened(0.10), Color(0.45, 0.58, 0.74, 0.65), 10, 2))
	return b

func _build_ui_layout() -> void:
	# 1. FULLSCREEN 3D FACTORY BACKGROUND (100% of screen!)
	var svc := SubViewportContainer.new()
	svc.stretch = true
	svc.set_anchors_preset(Control.PRESET_FULL_RECT)
	svc.gui_input.connect(_on_3d_gui_input)
	add_child(svc)

	var sv := SubViewport.new()
	sv.own_world_3d = true
	sv.handle_input_locally = false
	sv.msaa_3d = Viewport.MSAA_2X
	svc.add_child(sv)

	world3d = FactoryWorld3D.new()
	sv.add_child(world3d)

	# 2. TOP COMPACT FLOATING HUD BAR (Menu toggle + Status + Camera + RUN/STOP)
	var top_bar := HBoxContainer.new()
	top_bar.anchor_left = 0.0
	top_bar.anchor_right = 1.0
	top_bar.anchor_top = 0.0
	top_bar.offset_left = 12
	top_bar.offset_right = -12
	top_bar.offset_top = 10
	top_bar.offset_bottom = 60
	top_bar.add_theme_constant_override("separation", 8)
	add_child(top_bar)

	var menu_btn := _make_btn("☰ Меню", Color(0.08, 0.13, 0.22, 0.92), 48, 18)
	menu_btn.custom_minimum_size = Vector2(118, 48)
	menu_btn.pressed.connect(func():
		sidebar_open = not sidebar_open
		sidebar_panel.visible = sidebar_open
	)
	top_bar.add_child(menu_btn)

	var status_pill := PanelContainer.new()
	status_pill.add_theme_stylebox_override("panel", _style_box(Color(0.06, 0.10, 0.17, 0.88), Color(0.0, 0.70, 0.68, 0.7), 10, 2))
	top_bar.add_child(status_pill)
	status_lbl = Label.new()
	status_lbl.text = "S7-1200 Ур.1 · STOP"
	status_lbl.add_theme_font_size_override("font_size", 18)
	status_lbl.add_theme_color_override("font_color", Color(0.40, 0.95, 0.88))
	status_pill.add_child(status_lbl)

	# Camera Presets
	for pair in [["overview", "Общий"], ["plc", "Шкаф"], ["conveyor", "Лента"], ["robot", "Робот"]]:
		var cb := _make_btn(pair[1], Color(0.07, 0.11, 0.19, 0.86), 48, 16)
		var preset_id: String = pair[0]
		cb.pressed.connect(func(): world3d.set_camera_preset(preset_id))
		top_bar.add_child(cb)

	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top_bar.add_child(spacer)

	run_btn = _make_btn("▶ RUN", Color(0.09, 0.56, 0.26), 48, 18)
	run_btn.custom_minimum_size = Vector2(116, 48)
	run_btn.pressed.connect(_toggle_run_stop)
	top_bar.add_child(run_btn)

	var rst_btn := _make_btn("↺ Сброс", Color(0.18, 0.23, 0.32, 0.92), 48, 17)
	rst_btn.custom_minimum_size = Vector2(104, 48)
	rst_btn.pressed.connect(_reset_all)
	top_bar.add_child(rst_btn)

	# 3. LEFT COLLAPSIBLE VERTICAL SIDEBAR (User's exact request!)
	sidebar_panel = PanelContainer.new()
	sidebar_panel.anchor_left = 0.0
	sidebar_panel.anchor_top = 0.0
	sidebar_panel.anchor_bottom = 1.0
	sidebar_panel.offset_left = 12
	sidebar_panel.offset_top = 68
	sidebar_panel.offset_right = 178
	sidebar_panel.offset_bottom = -82
	sidebar_panel.add_theme_stylebox_override("panel", _style_box(Color(0.06, 0.09, 0.15, 0.90), Color(0.0, 0.65, 0.62, 0.55), 14, 2))
	add_child(sidebar_panel)

	var side_vbox := VBoxContainer.new()
	side_vbox.add_theme_constant_override("separation", 8)
	sidebar_panel.add_child(side_vbox)

	for pair in [["mission", "🎯 Задачи"], ["editor", "⚡ TIA LAD"], ["scl", "💻 SCL"], ["hmi", "🖥 HMI"], ["academy", "📚 Учёба"], ["watch", "📈 Trace"]]:
		var tb := _make_btn(pair[1], Color(0.10, 0.14, 0.22), 52, 18)
		tb.alignment = HORIZONTAL_ALIGNMENT_LEFT
		var tab_id: String = pair[0]
		tb.pressed.connect(func():
			if active_tab == tab_id and drawer_open:
				drawer_open = false
				right_drawer.visible = false
			else:
				active_tab = tab_id
				drawer_open = true
				right_drawer.visible = true
				inspector_panel.visible = false
				_rebuild_workspace()
			_refresh_tab_styles()
		)
		tab_buttons[tab_id] = tb
		side_vbox.add_child(tb)

	var side_sp := Control.new()
	side_sp.size_flags_vertical = Control.SIZE_EXPAND_FILL
	side_vbox.add_child(side_sp)

	var zoom_row := HBoxContainer.new()
	zoom_row.add_theme_constant_override("separation", 6)
	side_vbox.add_child(zoom_row)
	var zin := _make_btn("🔍+", Color(0.11, 0.16, 0.26), 44, 17)
	zin.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	zin.pressed.connect(func(): world3d.zoom_step(-1.2))
	zoom_row.add_child(zin)
	var zout := _make_btn("🔍-", Color(0.11, 0.16, 0.26), 44, 17)
	zout.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	zout.pressed.connect(func(): world3d.zoom_step(1.2))
	zoom_row.add_child(zout)

	# 4. BOTTOM-LEFT FLOATING OPERATOR CONTROL DOCK
	var op_panel := PanelContainer.new()
	op_panel.anchor_left = 0.0
	op_panel.anchor_bottom = 1.0
	op_panel.offset_left = 12
	op_panel.offset_right = 630
	op_panel.offset_top = -72
	op_panel.offset_bottom = -10
	op_panel.add_theme_stylebox_override("panel", _style_box(Color(0.06, 0.09, 0.16, 0.90), Color(0.32, 0.42, 0.56, 0.55), 14, 2))
	add_child(op_panel)

	var op_row := HBoxContainer.new()
	op_row.add_theme_constant_override("separation", 8)
	op_panel.add_child(op_row)

	var b_start := _make_btn("ПУСК I0.0", Color(0.09, 0.56, 0.25), 46, 17)
	b_start.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	b_start.button_down.connect(func(): panel_inputs["start_btn"] = true)
	b_start.button_up.connect(func(): panel_inputs["start_btn"] = false)
	op_row.add_child(b_start)

	var b_stop := _make_btn("СТОП I0.1", Color(0.70, 0.14, 0.14), 46, 17)
	b_stop.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	b_stop.button_down.connect(func(): panel_inputs["stop_btn"] = true)
	b_stop.button_up.connect(func(): panel_inputs["stop_btn"] = false)
	op_row.add_child(b_stop)

	estop_btn = _make_btn("E-STOP", Color(0.38, 0.06, 0.08), 46, 17)
	estop_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	estop_btn.pressed.connect(_toggle_estop)
	op_row.add_child(estop_btn)

	var b_rst := _make_btn("RESET I0.5", Color(0.04, 0.44, 0.68), 46, 17)
	b_rst.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	b_rst.button_down.connect(func(): panel_inputs["reset_btn"] = true)
	b_rst.button_up.connect(func(): panel_inputs["reset_btn"] = false)
	op_row.add_child(b_rst)

	pot_box = HBoxContainer.new()
	pot_box.visible = false
	op_row.add_child(pot_box)
	pot_lbl = Label.new()
	pot_lbl.text = "IW64:67%"
	pot_lbl.add_theme_font_size_override("font_size", 15)
	pot_box.add_child(pot_lbl)
	var pot_slider := HSlider.new()
	pot_slider.min_value = 0
	pot_slider.max_value = 27648
	pot_slider.value = 18500
	pot_slider.custom_minimum_size = Vector2(110, 32)
	pot_slider.value_changed.connect(func(v: float):
		panel_inputs["speed_pot"] = v
		pot_lbl.text = "IW64:%d%%" % int((v / 27648.0) * 100.0)
	)
	pot_box.add_child(pot_slider)

	# 5. RIGHT SLIDE-OUT TIA ENGINEERING DRAWER (48% width, leaves 3D visible on left!)
	right_drawer = PanelContainer.new()
	right_drawer.anchor_left = 0.50
	right_drawer.anchor_right = 1.0
	right_drawer.anchor_top = 0.0
	right_drawer.anchor_bottom = 1.0
	right_drawer.offset_left = 0
	right_drawer.offset_right = -12
	right_drawer.offset_top = 68
	right_drawer.offset_bottom = -12
	right_drawer.add_theme_stylebox_override("panel", _style_box(Color(0.06, 0.09, 0.16, 0.94), Color(0.0, 0.72, 0.70, 0.65), 16, 2))
	add_child(right_drawer)

	var drawer_vbox := VBoxContainer.new()
	drawer_vbox.add_theme_constant_override("separation", 8)
	right_drawer.add_child(drawer_vbox)

	var drawer_hdr := HBoxContainer.new()
	drawer_vbox.add_child(drawer_hdr)
	var d_title := Label.new()
	d_title.text = "Инженерная панель TIA Portal"
	d_title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	d_title.add_theme_font_size_override("font_size", 18)
	d_title.add_theme_color_override("font_color", Color(0.45, 0.85, 1.0))
	drawer_hdr.add_child(d_title)

	var b_hide := _make_btn("✕ Свернуть 3D", Color(0.18, 0.22, 0.30), 38, 15)
	b_hide.pressed.connect(func():
		drawer_open = false
		right_drawer.visible = false
		_refresh_tab_styles()
	)
	drawer_hdr.add_child(b_hide)

	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	drawer_vbox.add_child(scroll)

	content_box = VBoxContainer.new()
	content_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	content_box.add_theme_constant_override("separation", 10)
	scroll.add_child(content_box)

	# 6. TIA Element Inspector Modal (Overlay over right drawer)
	inspector_panel = PanelContainer.new()
	inspector_panel.visible = false
	inspector_panel.anchor_left = 0.34
	inspector_panel.anchor_right = 0.99
	inspector_panel.anchor_top = 0.10
	inspector_panel.anchor_bottom = 0.96
	inspector_panel.add_theme_stylebox_override("panel", _style_box(Color(0.07, 0.11, 0.19, 0.98), Color(0.0, 0.88, 0.84), 16, 3))
	add_child(inspector_panel)

	var isp_scroll := ScrollContainer.new()
	inspector_panel.add_child(isp_scroll)
	inspector_box = VBoxContainer.new()
	inspector_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	inspector_box.add_theme_constant_override("separation", 8)
	isp_scroll.add_child(inspector_box)

	_refresh_tab_styles()

func _refresh_tab_styles() -> void:
	for k in tab_buttons.keys():
		var b: Button = tab_buttons[k]
		if k == active_tab and drawer_open:
			b.add_theme_stylebox_override("normal", _style_box(Color(0.0, 0.50, 0.48), Color(0.35, 0.95, 0.88), 10, 2))
		else:
			b.add_theme_stylebox_override("normal", _style_box(Color(0.10, 0.14, 0.22), Color(0.28, 0.36, 0.48, 0.45), 10, 1))

func _on_3d_gui_input(ev: InputEvent) -> void:
	if ev is InputEventMouseButton:
		if ev.button_index == MOUSE_BUTTON_LEFT:
			is_dragging_3d = ev.pressed
		elif ev.button_index == MOUSE_BUTTON_WHEEL_UP:
			world3d.zoom_step(-0.8)
		elif ev.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			world3d.zoom_step(0.8)
	elif ev is InputEventMouseMotion and is_dragging_3d:
		world3d.orbit_drag(ev.relative)
	elif ev is InputEventScreenDrag:
		world3d.orbit_drag(ev.relative)

func _toggle_run_stop() -> void:
	plc.set_mode("STOP" if plc.mode == "RUN" else "RUN")
	_update_header()
	_rebuild_workspace()

func _toggle_estop() -> void:
	panel_inputs["estop_nc"] = not bool(panel_inputs["estop_nc"])
	var tripped: bool = not bool(panel_inputs["estop_nc"])
	estop_btn.text = "E-STOP (!)" if tripped else "E-STOP"
	estop_btn.add_theme_stylebox_override("normal", _style_box(Color(0.92, 0.12, 0.12) if tripped else Color(0.38, 0.06, 0.08), Color(1, 0.35, 0.35), 10, 2))

func _reset_all() -> void:
	plc.reset_all()
	world3d.reset_simulation()
	panel_inputs["estop_nc"] = true
	estop_btn.text = "E-STOP"
	trace_buffer.clear()
	_rebuild_workspace()

func _select_mission(idx: int) -> void:
	active_mission_idx = clampi(idx, 0, missions.size() - 1)
	var m: Dictionary = missions[active_mission_idx]
	plc.set_mode("STOP")
	plc.reset_all()
	plc.networks = m["starter"].duplicate(true)
	world3d.configure_mission(m)
	pot_box.visible = bool(m.get("use_analog", false))
	_update_header()
	_rebuild_workspace()

func _load_solution() -> void:
	var m: Dictionary = missions[active_mission_idx]
	plc.networks = m["solution"].duplicate(true)
	plc.reset_all()
	world3d.reset_simulation()
	plc.set_mode("RUN")
	_update_header()
	active_tab = "editor"
	drawer_open = true
	right_drawer.visible = true
	_refresh_tab_styles()
	_rebuild_workspace()

func _update_header() -> void:
	var m: Dictionary = missions[active_mission_idx]
	status_lbl.text = "S7-1200 Ур.%d · %s" % [int(m["level"]), plc.mode]
	run_btn.text = "■ STOP" if plc.mode == "RUN" else "▶ RUN"
	run_btn.add_theme_stylebox_override("normal", _style_box(
		Color(0.78, 0.46, 0.05) if plc.mode == "RUN" else Color(0.09, 0.56, 0.26),
		Color(0.85, 0.95, 1.0, 0.45), 10, 2
	))

func _process(delta: float) -> void:
	var dt_ms: float = clampf(delta * 1000.0, 1.0, 50.0)
	last_outputs = plc.step(dt_ms, last_inputs)
	last_inputs = world3d.step_world(delta, plc.mode, last_outputs, panel_inputs)

	ui_sync_accum += delta
	if ui_sync_accum >= 0.22:
		ui_sync_accum = 0.0
		var sample: Dictionary = {
			"i03": bool(last_inputs.get("photo_sensor", false)),
			"i04": bool(last_inputs.get("height_sensor", false)),
			"q00": bool(last_outputs.get("conveyor_motor", false)),
			"q02": bool(last_outputs.get("pusher_extend", false)),
			"pct": world3d.tank_level_pct if world3d.station_type == "tank" else float(world3d.current_speed_pct)
		}
		trace_buffer.append(sample)
		if trace_buffer.size() > 90:
			trace_buffer.pop_front()
		if is_instance_valid(trace_graph):
			trace_graph.samples = trace_buffer.duplicate()
			trace_graph.queue_redraw()

		if drawer_open and (not inspector_panel.visible) and (active_tab in ["mission", "editor", "hmi", "watch"]):
			_rebuild_workspace()

func _clear_workspace() -> void:
	trace_graph = null
	for c in content_box.get_children():
		c.queue_free()

func _rebuild_workspace() -> void:
	_clear_workspace()
	match active_tab:
		"mission": _render_mission_tab()
		"editor": _render_editor_tab()
		"scl": _render_scl_tab()
		"hmi": _render_hmi_tab()
		"academy": _render_academy_tab()
		"watch": _render_watch_tab()

func _render_mission_tab() -> void:
	var lvl_row := HBoxContainer.new()
	lvl_row.add_theme_constant_override("separation", 6)
	content_box.add_child(lvl_row)
	for i in range(missions.size()):
		var b := _make_btn("Ур.%d" % (i + 1), Color(0.0, 0.54, 0.52) if i == active_mission_idx else Color(0.12, 0.17, 0.26), 44, 17)
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var idx: int = i
		b.pressed.connect(func(): _select_mission(idx))
		lvl_row.add_child(b)

	var m: Dictionary = missions[active_mission_idx]
	var card := PanelContainer.new()
	card.add_theme_stylebox_override("panel", _style_box(Color(0.09, 0.14, 0.22), Color(0.28, 0.38, 0.55, 0.5), 12, 2))
	content_box.add_child(card)

	var cv := VBoxContainer.new()
	cv.add_theme_constant_override("separation", 10)
	card.add_child(cv)

	var title := Label.new()
	title.text = "Уровень %d: %s" % [int(m["level"]), m["title"]]
	title.add_theme_font_size_override("font_size", 21)
	title.add_theme_color_override("font_color", Color(0.38, 0.94, 0.85))
	title.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	cv.add_child(title)

	var desc := Label.new()
	desc.text = m["desc"]
	desc.add_theme_font_size_override("font_size", 17)
	desc.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	cv.add_child(desc)

	var stat := Label.new()
	if m["station"] == "tank":
		stat.text = "Уровень IW66: %d%% | Удержание ПИД: %.1f / 4.0с" % [int(round(world3d.tank_level_pct)), world3d.tank_stable_sec]
	else:
		stat.text = "Доставлено: %d | Брак: %d | Паллета: %d | Лента: %d%%" % [
			world3d.good_delivered, world3d.rejects_sorted, world3d.boxes_palletized, world3d.current_speed_pct
		]
	stat.add_theme_font_size_override("font_size", 17)
	stat.add_theme_color_override("font_color", Color(0.98, 0.86, 0.42))
	stat.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	cv.add_child(stat)

	var hint := Label.new()
	hint.text = "Подсказка: " + m["hint"]
	hint.add_theme_font_size_override("font_size", 16)
	hint.add_theme_color_override("font_color", Color(0.68, 0.78, 0.90))
	hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	cv.add_child(hint)

	var btn_sol := _make_btn("⚡ Загрузить эталон и запустить RUN", Color(0.0, 0.52, 0.50), 52, 18)
	btn_sol.pressed.connect(_load_solution)
	cv.add_child(btn_sol)

func _render_editor_tab() -> void:
	var bar := HBoxContainer.new()
	bar.add_theme_constant_override("separation", 8)
	content_box.add_child(bar)

	var b_lang := _make_btn("Вид: %s" % editor_lang, Color(0.0, 0.48, 0.46), 44, 17)
	b_lang.pressed.connect(func():
		editor_lang = "FBD" if editor_lang == "LAD" else "LAD"
		_rebuild_workspace()
	)
	bar.add_child(b_lang)

	var b_add := _make_btn("+ Новая сеть (NW)", Color(0.14, 0.25, 0.40), 44, 17)
	b_add.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	b_add.pressed.connect(func():
		plc.networks.append({
			"id": "nw_%d" % Time.get_ticks_msec(),
			"title": "Сеть %d" % (plc.networks.size() + 1),
			"branches": [[{"id": "n_%d" % Time.get_ticks_msec(), "type": "NO", "op": "I0.0"}]],
			"series": [],
			"outputs": [{"id": "o_%d" % Time.get_ticks_msec(), "type": "COIL", "op": "M0.0"}]
		})
		_rebuild_workspace()
	)
	bar.add_child(b_add)

	for nw_idx in range(plc.networks.size()):
		var net: Dictionary = plc.networks[nw_idx]
		var mon: Dictionary = plc.monitor.get(net["id"], {})
		var nodes_mon: Dictionary = mon.get("nodes", {})

		var card := PanelContainer.new()
		card.add_theme_stylebox_override("panel", _style_box(Color(0.09, 0.14, 0.22), Color(0.28, 0.38, 0.55, 0.5), 12, 2))
		content_box.add_child(card)

		var nv := VBoxContainer.new()
		nv.add_theme_constant_override("separation", 8)
		card.add_child(nv)

		var hdr_row := HBoxContainer.new()
		hdr_row.add_theme_constant_override("separation", 6)
		nv.add_child(hdr_row)

		var hdr := Label.new()
		hdr.text = "NW %d: %s" % [nw_idx + 1, net.get("title", "")]
		hdr.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		hdr.add_theme_font_size_override("font_size", 16)
		hdr.add_theme_color_override("font_color", Color(0.48, 0.84, 1.0))
		hdr_row.add_child(hdr)

		var n_i: int = nw_idx
		var b_or := _make_btn("+OR", Color(0.14, 0.21, 0.32), 36, 15)
		b_or.pressed.connect(func():
			plc.networks[n_i]["branches"].append([{"id": "b_%d" % Time.get_ticks_msec(), "type": "NO", "op": "Q0.0"}])
			_rebuild_workspace()
		)
		hdr_row.add_child(b_or)

		var b_ser := _make_btn("+Блок", Color(0.14, 0.21, 0.32), 36, 15)
		b_ser.pressed.connect(func():
			plc.networks[n_i]["series"].append({"id": "s_%d" % Time.get_ticks_msec(), "type": "TON", "op": "T1", "preset": 1500})
			_rebuild_workspace()
		)
		hdr_row.add_child(b_ser)

		var b_out := _make_btn("+Вых", Color(0.14, 0.21, 0.32), 36, 15)
		b_out.pressed.connect(func():
			plc.networks[n_i]["outputs"].append({"id": "o_%d" % Time.get_ticks_msec(), "type": "COIL", "op": "Q0.1"})
			_rebuild_workspace()
		)
		hdr_row.add_child(b_out)

		var sc := ScrollContainer.new()
		sc.custom_minimum_size = Vector2(0, 88)
		nv.add_child(sc)

		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 8)
		sc.add_child(row)

		var rail := ColorRect.new()
		rail.color = Color(0.15, 0.90, 0.38) if plc.mode == "RUN" else Color(0.35, 0.45, 0.60)
		rail.custom_minimum_size = Vector2(6, 76)
		row.add_child(rail)

		var br_box := VBoxContainer.new()
		br_box.add_theme_constant_override("separation", 6)
		row.add_child(br_box)
		for b_idx in range(net.get("branches", []).size()):
			var br: Array = net["branches"][b_idx]
			var bl := HBoxContainer.new()
			bl.add_theme_constant_override("separation", 6)
			br_box.add_child(bl)
			for i in range(br.size()):
				bl.add_child(_make_plc_chip(n_i, "branches", b_idx, i, br[i], nodes_mon.get(br[i]["id"], {})))

		for i in range(net.get("series", []).size()):
			var node: Dictionary = net["series"][i]
			row.add_child(_make_plc_chip(n_i, "series", -1, i, node, nodes_mon.get(node["id"], {})))

		var out_box := VBoxContainer.new()
		out_box.add_theme_constant_override("separation", 6)
		row.add_child(out_box)
		for i in range(net.get("outputs", []).size()):
			var out_node: Dictionary = net["outputs"][i]
			out_box.add_child(_make_plc_chip(n_i, "outputs", -1, i, out_node, nodes_mon.get(out_node["id"], {})))

func _make_plc_chip(nw_idx: int, sec: String, br_idx: int, n_idx: int, node: Dictionary, nmon: Dictionary) -> Button:
	var hot: bool = bool(nmon.get("out", false)) and plc.mode == "RUN"
	var t: String = node.get("type", "NO")
	var sym: String = "| |" if t == "NO" else ("|/|" if t == "NC" else ("( )" if t == "COIL" else t))
	if editor_lang == "FBD":
		sym = "[%s]" % t
	var val_str: String = nmon.get("val", "")
	var txt: String = "%s\n%s" % [sym, node.get("op", "")]
	if val_str != "":
		txt += "\n" + val_str
	var b := _make_btn(txt, Color(0.08, 0.34, 0.16) if hot else Color(0.13, 0.18, 0.27), 70, 15)
	if hot:
		b.add_theme_stylebox_override("normal", _style_box(Color(0.08, 0.38, 0.18), Color(0.15, 0.94, 0.40), 10, 3))
	b.pressed.connect(func():
		_open_inspector({"nw": nw_idx, "sec": sec, "br": br_idx, "idx": n_idx, "node": node})
	)
	return b

func _open_inspector(ctx: Dictionary) -> void:
	inspect_ctx = ctx
	inspector_panel.visible = true
	_rebuild_inspector()

func _rebuild_inspector() -> void:
	for c in inspector_box.get_children():
		c.queue_free()

	var node: Dictionary = inspect_ctx["node"]
	var top := HBoxContainer.new()
	inspector_box.add_child(top)
	var ttl := Label.new()
	ttl.text = "TIA Inspector: %s (%s)" % [node.get("type", ""), node.get("op", "")]
	ttl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	ttl.add_theme_font_size_override("font_size", 20)
	ttl.add_theme_color_override("font_color", Color(0.38, 0.94, 0.85))
	top.add_child(ttl)

	var b_close := _make_btn("✓ Готово", Color(0.0, 0.52, 0.50), 42, 17)
	b_close.pressed.connect(func():
		inspector_panel.visible = false
		_rebuild_workspace()
	)
	top.add_child(b_close)

	var l1 := Label.new()
	l1.text = "Инструкция:"
	l1.add_theme_font_size_override("font_size", 16)
	inspector_box.add_child(l1)
	var instr_grid := HFlowContainer.new()
	inspector_box.add_child(instr_grid)
	for itype in ["NO", "NC", "P_TRIG", "COIL", "SET", "RESET", "TON", "TOF", "TP", "CTU", "CMP_LT", "CMP_GE", "MOVE", "NORM_X", "SCALE_X", "PID_COMPACT"]:
		var t_val: String = str(itype)
		var ib := _make_btn(t_val, Color(0.0, 0.54, 0.52) if node["type"] == t_val else Color(0.14, 0.19, 0.28), 40, 15)
		ib.pressed.connect(func():
			node["type"] = t_val
			if t_val in ["TON", "TOF", "TP"] and not str(node["op"]).begins_with("T"):
				node["op"] = "T1"
				node["preset"] = 1500
			elif t_val == "CTU" and not str(node["op"]).begins_with("C"):
				node["op"] = "C1"
				node["preset"] = 4
			_rebuild_inspector()
		)
		instr_grid.add_child(ib)

	var l2 := Label.new()
	l2.text = "Тег / Операнд:"
	l2.add_theme_font_size_override("font_size", 16)
	inspector_box.add_child(l2)
	var tag_grid := HFlowContainer.new()
	inspector_box.add_child(tag_grid)
	for tp in QUICK_TAGS:
		var addr: String = str(tp[0])
		var tb := _make_btn("%s %s" % [addr, tp[1]], Color(0.0, 0.54, 0.52) if node["op"] == addr else Color(0.14, 0.19, 0.28), 38, 14)
		tb.pressed.connect(func():
			node["op"] = addr
			_rebuild_inspector()
		)
		tag_grid.add_child(tb)

	if node["type"] in ["TON", "TOF", "TP", "CTU"]:
		var p_row := HBoxContainer.new()
		p_row.add_theme_constant_override("separation", 8)
		inspector_box.add_child(p_row)
		var is_t: bool = node["type"] != "CTU"
		var step_v: int = 500 if is_t else 1
		var pl := Label.new()
		pl.text = ("Уставка PT: %d мс" if is_t else "Уставка PV: %d шт") % int(node.get("preset", 1000))
		pl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		pl.add_theme_font_size_override("font_size", 17)
		p_row.add_child(pl)
		var bm := _make_btn("-%d" % step_v, Color(0.28, 0.16, 0.18), 42, 17)
		bm.pressed.connect(func():
			node["preset"] = maxi(1, int(node.get("preset", 1000)) - step_v)
			_rebuild_inspector()
		)
		p_row.add_child(bm)
		var bp := _make_btn("+%d" % step_v, Color(0.10, 0.36, 0.20), 42, 17)
		bp.pressed.connect(func():
			node["preset"] = int(node.get("preset", 1000)) + step_v
			_rebuild_inspector()
		)
		p_row.add_child(bp)

	var b_del := _make_btn("🗑 Удалить этот элемент", Color(0.62, 0.14, 0.16), 44, 16)
	b_del.pressed.connect(func():
		var net: Dictionary = plc.networks[inspect_ctx["nw"]]
		var sec: String = inspect_ctx["sec"]
		var idx: int = inspect_ctx["idx"]
		if sec == "branches":
			var br: Array = net["branches"][inspect_ctx["br"]]
			br.remove_at(idx)
			if br.is_empty():
				net["branches"].remove_at(inspect_ctx["br"])
		else:
			net[sec].remove_at(idx)
		inspector_panel.visible = false
		_rebuild_workspace()
	)
	inspector_box.add_child(b_del)

func _render_scl_tab() -> void:
	var bar := HBoxContainer.new()
	bar.add_theme_constant_override("separation", 8)
	content_box.add_child(bar)

	var b_en := _make_btn("FC_SCL: %s" % ("ВКЛ" if plc.scl_enabled else "ВЫКЛ"), Color(0.09, 0.52, 0.25) if plc.scl_enabled else Color(0.18, 0.22, 0.3), 44, 17)
	b_en.pressed.connect(func():
		plc.scl_enabled = not plc.scl_enabled
		_rebuild_workspace()
	)
	bar.add_child(b_en)

	var b_ex := _make_btn("Пример SCL", Color(0.0, 0.48, 0.46), 44, 17)
	b_ex.pressed.connect(func():
		plc.scl_enabled = true
		plc.scl_code = "// Управление с HMI (M0.0) или ПУСК (I0.0)\nIF I0.0 OR M0.0 OR Q0.0 THEN\n  Q0.0 := TRUE;\n  Q0.1 := TRUE;\nEND_IF;\nIF I0.1 OR NOT I0.2 THEN\n  Q0.0 := FALSE;\n  Q0.1 := FALSE;\nEND_IF;\nTP(\"T2\", I0.4, 800);\nQ0.2 := T2.Q;"
		plc.set_mode("RUN")
		_update_header()
		_rebuild_workspace()
	)
	bar.add_child(b_ex)

	var te := TextEdit.new()
	te.text = plc.scl_code
	te.custom_minimum_size = Vector2(0, 320)
	te.add_theme_font_size_override("font_size", 17)
	te.text_changed.connect(func(): plc.scl_code = te.text)
	content_box.add_child(te)

func _render_hmi_tab() -> void:
	var hdr := Label.new()
	hdr.text = "SIMATIC HMI KTP700 — Панель оператора"
	hdr.add_theme_font_size_override("font_size", 19)
	hdr.add_theme_color_override("font_color", Color(0.38, 0.94, 0.85))
	content_box.add_child(hdr)

	var grid := HBoxContainer.new()
	grid.add_theme_constant_override("separation", 8)
	content_box.add_child(grid)
	for w in hmi_widgets:
		var hb := _make_btn(w["label"], w["color"].darkened(0.40), 76, 16)
		hb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var tag: String = str(w["tag"])
		var act: String = str(w["action"])
		hb.button_down.connect(func():
			if act == "set" or act == "momentary": plc.write_bool(tag, true)
			elif act == "reset": plc.write_bool(tag, false)
		)
		hb.button_up.connect(func():
			if act == "momentary": plc.write_bool(tag, false)
		)
		grid.add_child(hb)

	var status_row := Label.new()
	status_row.text = "ЛАМПЫ: Q0.0=%s | АВАРИЯ Q0.4=%s | БАК=%d%% | ЧРП=%d" % [
		"ВКЛ" if plc.read_bool("Q0.0") else "ВЫКЛ",
		"ДА" if plc.read_bool("Q0.4") else "НЕТ",
		int(round(world3d.tank_level_pct)),
		int(plc.read_num("QW64"))
	]
	status_row.add_theme_font_size_override("font_size", 17)
	status_row.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	content_box.add_child(status_row)

	var sl_lbl := Label.new()
	sl_lbl.text = "HMI Слайдер задания ЧРП (QW64: 0..27648)"
	sl_lbl.add_theme_font_size_override("font_size", 16)
	content_box.add_child(sl_lbl)

	var hmi_sl := HSlider.new()
	hmi_sl.min_value = 0
	hmi_sl.max_value = 27648
	hmi_sl.value = plc.read_num("QW64")
	hmi_sl.custom_minimum_size = Vector2(0, 36)
	hmi_sl.value_changed.connect(func(v: float): plc.write_num("QW64", v))
	content_box.add_child(hmi_sl)

func _render_academy_tab() -> void:
	var hdr := Label.new()
	hdr.text = "Академия TIA Portal & S7-1200"
	hdr.add_theme_font_size_override("font_size", 20)
	hdr.add_theme_color_override("font_color", Color(0.38, 0.94, 0.85))
	content_box.add_child(hdr)

	for les in lessons:
		var lid: String = str(les["id"])
		var is_open: bool = (lid == open_lesson_id)
		var card := PanelContainer.new()
		card.add_theme_stylebox_override("panel", _style_box(Color(0.09, 0.14, 0.22), Color(0.0, 0.65, 0.62, 0.55) if is_open else Color(0.28, 0.38, 0.55, 0.45), 12, 2))
		content_box.add_child(card)

		var vb := VBoxContainer.new()
		vb.add_theme_constant_override("separation", 8)
		card.add_child(vb)

		var head_btn := _make_btn("[%s] %s" % [les["badge"], les["title"]], Color(0.11, 0.16, 0.26), 46, 17)
		head_btn.alignment = HORIZONTAL_ALIGNMENT_LEFT
		head_btn.pressed.connect(func():
			open_lesson_id = "" if is_open else lid
			_rebuild_workspace()
		)
		vb.add_child(head_btn)

		if is_open:
			var body := Label.new()
			body.text = les["body"]
			body.add_theme_font_size_override("font_size", 16)
			body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			vb.add_child(body)

			if les.has("scl_example"):
				var b_try := _make_btn("▶ Загрузить этот SCL и RUN", Color(0.0, 0.50, 0.48), 46, 16)
				var ex_code: String = str(les["scl_example"])
				b_try.pressed.connect(func():
					plc.scl_enabled = true
					plc.scl_code = ex_code
					plc.set_mode("RUN")
					_update_header()
					active_tab = "scl"
					_refresh_tab_styles()
					_rebuild_workspace()
				)
				vb.add_child(b_try)

			var q_lbl := Label.new()
			q_lbl.text = "Мини-тест: " + str(les["quiz_q"])
			q_lbl.add_theme_font_size_override("font_size", 16)
			q_lbl.add_theme_color_override("font_color", Color(0.98, 0.86, 0.42))
			q_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			vb.add_child(q_lbl)

			var chosen: int = int(quiz_answers.get(lid, -1))
			var opts: Array = les["quiz_opts"]
			for oi in range(opts.size()):
				var col := Color(0.14, 0.19, 0.28)
				if chosen == oi:
					col = Color(0.09, 0.52, 0.25) if oi == int(les["quiz_ans"]) else Color(0.68, 0.14, 0.16)
				var ob := _make_btn(str(opts[oi]), col, 42, 16)
				var opt_i: int = oi
				ob.pressed.connect(func():
					quiz_answers[lid] = opt_i
					_rebuild_workspace()
				)
				vb.add_child(ob)

			if chosen >= 0:
				var exp := Label.new()
				exp.text = str(les["quiz_exp"])
				exp.add_theme_font_size_override("font_size", 15)
				exp.add_theme_color_override("font_color", Color(0.45, 0.95, 0.62) if chosen == int(les["quiz_ans"]) else Color(0.98, 0.55, 0.55))
				exp.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
				vb.add_child(exp)

func _render_watch_tab() -> void:
	var diag := Label.new()
	diag.text = "TIA Trace · Циклов OB1: %d · I0.3(жёлт) I0.4(фиол) Q0.0(зел) Q0.2(оранж)" % plc.scan_count
	diag.add_theme_font_size_override("font_size", 15)
	diag.add_theme_color_override("font_color", Color(0.48, 0.84, 1.0))
	diag.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	content_box.add_child(diag)

	trace_graph = TraceGraph.new()
	trace_graph.custom_minimum_size = Vector2(0, 175)
	trace_graph.samples = trace_buffer.duplicate()
	content_box.add_child(trace_graph)

	var tags := ["I0.0", "I0.1", "I0.2", "I0.3", "I0.4", "I0.5", "I0.6", "I0.7", "Q0.0", "Q0.1", "Q0.2", "Q0.3", "Q0.4", "Q0.5", "Q0.6", "Q0.7", "M0.0"]
	for addr in tags:
		var a: String = str(addr)
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 8)
		content_box.add_child(row)
		var val: bool = plc.read_bool(a)
		var l := Label.new()
		l.text = "%s = %s %s" % [a, "1 (TRUE)" if val else "0 (FALSE)", "[FORCED]" if plc.is_forced(a) else ""]
		l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		l.add_theme_font_size_override("font_size", 17)
		l.add_theme_color_override("font_color", Color(0.25, 0.95, 0.45) if val else Color(0.78, 0.85, 0.92))
		row.add_child(l)

		var fb := _make_btn("Снять" if plc.is_forced(a) else "Форс", Color(0.48, 0.30, 0.06) if plc.is_forced(a) else Color(0.14, 0.19, 0.28), 38, 15)
		fb.custom_minimum_size = Vector2(96, 38)
		fb.pressed.connect(func():
			if plc.is_forced(a): plc.set_force(a, null)
			else: plc.set_force(a, not plc.read_bool(a))
			_rebuild_workspace()
		)
		row.add_child(fb)
