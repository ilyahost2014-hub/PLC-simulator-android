extends Control

const PlcCore = preload("res://scripts/PlcCore.gd")
const FactoryWorld3D = preload("res://scripts/FactoryWorld3D.gd")
const Missions = preload("res://scripts/Missions.gd")
const AcademyData = preload("res://scripts/AcademyData.gd")
const TraceGraph = preload("res://scripts/TraceGraph.gd")
const LadNetworkView = preload("res://scripts/LadNetworkView.gd")
const VirtualJoystick = preload("res://scripts/VirtualJoystick.gd")

# S7-1200 3D Studio — Step 1: Separated TIA Portal IDE Mode vs On-Demand 3D Factory Mode
# 3D Factory is NOT loaded while writing programs in TIA Portal (zero GPU drain, 100% space for LAD/SCL/HMI!)

var plc
var world3d = null
var missions: Array = []
var lessons: Array = []
var active_mission_idx: int = 0

# App Mode: "tia" (Pure TIA Portal IDE) | "factory" (Full 3D Workshop with loaded PLC program)
var app_mode: String = "tia"
var active_tab: String = "editor"
var editor_lang: String = "LAD"
var sidebar_visible: bool = true

var panel_inputs: Dictionary = {
	"start_btn": false,
	"stop_btn": false,
	"estop_nc": true,
	"reset_btn": false,
	"speed_pot": 18500.0
}
var last_inputs: Dictionary = {}
var last_outputs: Dictionary = {}

# Two top-level full-screen containers (only one visible at a time)
var tia_root: Control
var factory_root: Control

# TIA Portal UI refs
var tia_status_lbl: Label
var tia_sidebar: PanelContainer
var tia_content_box: VBoxContainer
var tab_buttons: Dictionary = {}
var trace_graph = null
var trace_buffer: Array[Dictionary] = []

# Factory 3D UI refs (created lazily on demand!)
var factory_vp_holder: Control
var factory_run_btn: Button
var factory_status_lbl: Label
var factory_estop_btn: Button
var factory_pot_box: HBoxContainer
var factory_pot_lbl: Label
var joystick = null
var cam_mode_btn: Button
var factory_overlay_panel: PanelContainer
var factory_overlay_box: VBoxContainer
var factory_overlay_mode: String = ""
var factory_mission_pill: PanelContainer
var factory_mission_lbl: Label

# TIA Element Inspector Overlay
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

	_build_tia_portal_screen()
	_build_factory_screen_shell()
	_build_inspector_overlay()

	_select_mission(0)
	_switch_to_tia()

func _sb(bg: Color, border: Color = Color(0.28, 0.38, 0.52, 0.55), radius: int = 10, bw: int = 1) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = bg
	s.border_color = border
	s.set_border_width_all(bw)
	s.set_corner_radius_all(radius)
	s.content_margin_left = 12
	s.content_margin_right = 12
	s.content_margin_top = 8
	s.content_margin_bottom = 8
	return s

func _btn(txt: String, bg: Color = Color(0.12, 0.16, 0.24), min_h: int = 44, font_sz: int = 16) -> Button:
	var b := Button.new()
	b.text = txt
	b.custom_minimum_size = Vector2(0, min_h)
	b.add_theme_font_size_override("font_size", font_sz)
	b.add_theme_color_override("font_color", Color(0.96, 0.98, 1.0))
	b.add_theme_stylebox_override("normal", _sb(bg, Color(0.42, 0.54, 0.70, 0.45), 10, 1))
	b.add_theme_stylebox_override("pressed", _sb(bg.lightened(0.22), Color(0.0, 0.90, 0.85), 10, 2))
	b.add_theme_stylebox_override("hover", _sb(bg.lightened(0.10), Color(0.42, 0.54, 0.70, 0.65), 10, 1))
	return b

# ==============================================================================
# SCREEN 1: PURE TIA PORTAL STUDIO (NO 3D LOADED -> 100% SPACE FOR ENGINEERING)
# ==============================================================================
func _build_tia_portal_screen() -> void:
	tia_root = Control.new()
	tia_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(tia_root)

	var bg := ColorRect.new()
	bg.color = Color(0.05, 0.07, 0.11)
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	tia_root.add_child(bg)

	var main_vbox := VBoxContainer.new()
	main_vbox.set_anchors_preset(Control.PRESET_FULL_RECT)
	main_vbox.add_theme_constant_override("separation", 0)
	tia_root.add_child(main_vbox)

	# Top TIA Portal Ribbon
	var top_bar_panel := PanelContainer.new()
	top_bar_panel.add_theme_stylebox_override("panel", _sb(Color(0.08, 0.11, 0.18), Color(0.0, 0.65, 0.62, 0.75), 0, 2))
	main_vbox.add_child(top_bar_panel)

	var top_hbox := HBoxContainer.new()
	top_hbox.add_theme_constant_override("separation", 10)
	top_bar_panel.add_child(top_hbox)

	var b_tree := _btn("☰ Проект", Color(0.12, 0.18, 0.28), 44, 16)
	b_tree.custom_minimum_size = Vector2(118, 44)
	b_tree.pressed.connect(func():
		sidebar_visible = not sidebar_visible
		tia_sidebar.visible = sidebar_visible
	)
	top_hbox.add_child(b_tree)

	tia_status_lbl = Label.new()
	tia_status_lbl.text = "TIA Portal V19 · S7-1200 CPU 1214C · Ур.1"
	tia_status_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	tia_status_lbl.add_theme_font_size_override("font_size", 18)
	tia_status_lbl.add_theme_color_override("font_color", Color(0.40, 0.94, 0.86))
	top_hbox.add_child(tia_status_lbl)

	var b_go_3d := _btn("📥 Загрузить в ПЛК → В ЦЕХ 3D", Color(0.0, 0.54, 0.50), 46, 17)
	b_go_3d.custom_minimum_size = Vector2(280, 46)
	b_go_3d.add_theme_stylebox_override("normal", _sb(Color(0.0, 0.52, 0.48), Color(0.35, 0.98, 0.90), 10, 2))
	b_go_3d.pressed.connect(_switch_to_factory)
	top_hbox.add_child(b_go_3d)

	# Body Split: Collapsible Left Project Tree + Main Engineering Area
	var body_hbox := HBoxContainer.new()
	body_hbox.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body_hbox.add_theme_constant_override("separation", 0)
	main_vbox.add_child(body_hbox)

	tia_sidebar = PanelContainer.new()
	tia_sidebar.custom_minimum_size = Vector2(220, 0)
	tia_sidebar.add_theme_stylebox_override("panel", _sb(Color(0.07, 0.10, 0.16), Color(0.22, 0.30, 0.42, 0.6), 0, 1))
	body_hbox.add_child(tia_sidebar)

	var tree_vbox := VBoxContainer.new()
	tree_vbox.add_theme_constant_override("separation", 6)
	tia_sidebar.add_child(tree_vbox)

	var tree_hdr := Label.new()
	tree_hdr.text = "ДЕРЕВО ПРОЕКТА"
	tree_hdr.add_theme_font_size_override("font_size", 13)
	tree_hdr.add_theme_color_override("font_color", Color(0.55, 0.66, 0.80))
	tree_vbox.add_child(tree_hdr)

	for item in [
		["mission", "🎯 Задания (Ур.1–6)"],
		["editor", "⚡ Main [OB1] LAD/FBD"],
		["scl", "💻 FC_SCL [SCL]"],
		["hmi", "🖥 HMI KTP700"],
		["watch", "📋 PLC Tags / Watch"],
		["academy", "📚 Академия ПЛК"]
	]:
		var tab_id: String = str(item[0])
		var tb := _btn(str(item[1]), Color(0.10, 0.14, 0.22), 46, 15)
		tb.alignment = HORIZONTAL_ALIGNMENT_LEFT
		tb.pressed.connect(func():
			active_tab = tab_id
			inspector_panel.visible = false
			_refresh_tab_styles()
			_rebuild_tia_workspace()
		)
		tab_buttons[tab_id] = tb
		tree_vbox.add_child(tb)

	# Main Scrollable Engineering Workspace
	var scroll := ScrollContainer.new()
	scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body_hbox.add_child(scroll)

	var margin := MarginContainer.new()
	margin.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	margin.add_theme_constant_override("margin_left", 14)
	margin.add_theme_constant_override("margin_right", 14)
	margin.add_theme_constant_override("margin_top", 12)
	margin.add_theme_constant_override("margin_bottom", 14)
	scroll.add_child(margin)

	tia_content_box = VBoxContainer.new()
	tia_content_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	tia_content_box.add_theme_constant_override("separation", 12)
	margin.add_child(tia_content_box)

# ==============================================================================
# SCREEN 2: 3D WORKSHOP (LAZILY LOADED ONLY WHEN ENTERING FACTORY!)
# ==============================================================================
func _build_factory_screen_shell() -> void:
	factory_root = Control.new()
	factory_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	factory_root.visible = false
	add_child(factory_root)

	# Fullscreen container where SubViewportContainer is mounted ONLY while in factory mode
	factory_vp_holder = Control.new()
	factory_vp_holder.set_anchors_preset(Control.PRESET_FULL_RECT)
	factory_root.add_child(factory_vp_holder)

	# Clean container-based HUD overlay (ZERO broken anchor offsets!)
	var hud_vbox := VBoxContainer.new()
	hud_vbox.set_anchors_preset(Control.PRESET_FULL_RECT)
	hud_vbox.mouse_filter = Control.MOUSE_FILTER_IGNORE
	factory_root.add_child(hud_vbox)

	# Top HUD Bar
	var top_margin := MarginContainer.new()
	top_margin.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top_margin.add_theme_constant_override("margin_left", 12)
	top_margin.add_theme_constant_override("margin_right", 12)
	top_margin.add_theme_constant_override("margin_top", 10)
	hud_vbox.add_child(top_margin)

	var f_top := HBoxContainer.new()
	f_top.add_theme_constant_override("separation", 8)
	top_margin.add_child(f_top)

	var b_back := _btn("← В TIA Portal", Color(0.08, 0.13, 0.22, 0.92), 46, 16)
	b_back.custom_minimum_size = Vector2(150, 46)
	b_back.pressed.connect(_switch_to_tia)
	f_top.add_child(b_back)

	var pill := PanelContainer.new()
	pill.add_theme_stylebox_override("panel", _sb(Color(0.06, 0.10, 0.17, 0.88), Color(0.0, 0.72, 0.70, 0.7), 10, 2))
	f_top.add_child(pill)
	factory_status_lbl = Label.new()
	factory_status_lbl.text = "ЦЕХ · Ур.1 · RUN"
	factory_status_lbl.add_theme_font_size_override("font_size", 16)
	factory_status_lbl.add_theme_color_override("font_color", Color(0.40, 0.95, 0.88))
	pill.add_child(factory_status_lbl)

	for pair in [["overview", "Общий"], ["plc", "Шкаф S7"], ["conveyor", "Лента"], ["robot", "Робот"]]:
		var cb := _btn(str(pair[1]), Color(0.07, 0.11, 0.19, 0.86), 46, 15)
		var pid: String = str(pair[0])
		cb.pressed.connect(func():
			if is_instance_valid(world3d):
				world3d.set_camera_preset(pid)
		)
		f_top.add_child(cb)

	cam_mode_btn = _btn("🚶 Ходьба", Color(0.12, 0.22, 0.34, 0.90), 46, 15)
	cam_mode_btn.pressed.connect(_toggle_cam_mode)
	f_top.add_child(cam_mode_btn)

	var b_hmi := _btn("🖥 HMI", Color(0.0, 0.44, 0.44, 0.90), 46, 15)
	b_hmi.pressed.connect(func(): _toggle_factory_overlay("hmi"))
	f_top.add_child(b_hmi)

	var b_onl := _btn("⚡ Онлайн", Color(0.10, 0.38, 0.22, 0.90), 46, 15)
	b_onl.pressed.connect(func(): _toggle_factory_overlay("online"))
	f_top.add_child(b_onl)

	var sp := Control.new()
	sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	sp.mouse_filter = Control.MOUSE_FILTER_IGNORE
	f_top.add_child(sp)

	factory_run_btn = _btn("■ STOP", Color(0.78, 0.46, 0.05), 46, 16)
	factory_run_btn.custom_minimum_size = Vector2(114, 46)
	factory_run_btn.pressed.connect(_toggle_run_stop)
	f_top.add_child(factory_run_btn)

	var b_rst := _btn("↺ Сброс", Color(0.18, 0.23, 0.32, 0.92), 46, 16)
	b_rst.custom_minimum_size = Vector2(102, 46)
	b_rst.pressed.connect(_reset_all)
	f_top.add_child(b_rst)

	# Middle Row: left transparent 3D touch pass-through + optional right slide-out HMI / Online LAD overlay
	var mid_hbox := HBoxContainer.new()
	mid_hbox.size_flags_vertical = Control.SIZE_EXPAND_FILL
	mid_hbox.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud_vbox.add_child(mid_hbox)

	var left_pass := VBoxContainer.new()
	left_pass.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	left_pass.mouse_filter = Control.MOUSE_FILTER_IGNORE
	mid_hbox.add_child(left_pass)

	var mp_margin := MarginContainer.new()
	mp_margin.mouse_filter = Control.MOUSE_FILTER_IGNORE
	mp_margin.add_theme_constant_override("margin_left", 14)
	mp_margin.add_theme_constant_override("margin_top", 8)
	left_pass.add_child(mp_margin)

	factory_mission_pill = PanelContainer.new()
	factory_mission_pill.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	factory_mission_pill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	factory_mission_pill.add_theme_stylebox_override("panel", _sb(Color(0.06, 0.10, 0.17, 0.80), Color(0.32, 0.45, 0.62, 0.6), 10, 1))
	mp_margin.add_child(factory_mission_pill)

	factory_mission_lbl = Label.new()
	factory_mission_lbl.text = "Доставлено: 0 | Лента: 0%"
	factory_mission_lbl.add_theme_font_size_override("font_size", 15)
	factory_mission_lbl.add_theme_color_override("font_color", Color(0.96, 0.88, 0.45))
	factory_mission_pill.add_child(factory_mission_lbl)

	factory_overlay_panel = PanelContainer.new()
	factory_overlay_panel.visible = false
	factory_overlay_panel.custom_minimum_size = Vector2(540, 0)
	factory_overlay_panel.add_theme_stylebox_override("panel", _sb(Color(0.06, 0.09, 0.16, 0.92), Color(0.0, 0.78, 0.75, 0.75), 14, 2))
	mid_hbox.add_child(factory_overlay_panel)

	var ov_scroll := ScrollContainer.new()
	factory_overlay_panel.add_child(ov_scroll)
	factory_overlay_box = VBoxContainer.new()
	factory_overlay_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	factory_overlay_box.add_theme_constant_override("separation", 8)
	ov_scroll.add_child(factory_overlay_box)

	# Bottom Compact Operator Panel (guaranteed compact height via VBoxContainer!)
	var bot_margin := MarginContainer.new()
	bot_margin.mouse_filter = Control.MOUSE_FILTER_IGNORE
	bot_margin.add_theme_constant_override("margin_left", 14)
	bot_margin.add_theme_constant_override("margin_right", 14)
	bot_margin.add_theme_constant_override("margin_bottom", 12)
	hud_vbox.add_child(bot_margin)

	var bot_hbox := HBoxContainer.new()
	bot_hbox.add_theme_constant_override("separation", 14)
	bot_hbox.mouse_filter = Control.MOUSE_FILTER_IGNORE
	bot_margin.add_child(bot_hbox)

	joystick = VirtualJoystick.new()
	joystick.size_flags_vertical = Control.SIZE_SHRINK_END
	bot_hbox.add_child(joystick)

	var op_panel := PanelContainer.new()
	op_panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	op_panel.size_flags_vertical = Control.SIZE_SHRINK_END
	op_panel.add_theme_stylebox_override("panel", _sb(Color(0.06, 0.09, 0.16, 0.88), Color(0.32, 0.44, 0.58, 0.6), 14, 2))
	bot_hbox.add_child(op_panel)

	var op_row := HBoxContainer.new()
	op_row.add_theme_constant_override("separation", 8)
	op_panel.add_child(op_row)

	var b_start := _btn("ПУСК I0.0", Color(0.09, 0.56, 0.25), 48, 16)
	b_start.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	b_start.button_down.connect(func(): panel_inputs["start_btn"] = true)
	b_start.button_up.connect(func(): panel_inputs["start_btn"] = false)
	op_row.add_child(b_start)

	var b_stop := _btn("СТОП I0.1", Color(0.70, 0.14, 0.14), 48, 16)
	b_stop.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	b_stop.button_down.connect(func(): panel_inputs["stop_btn"] = true)
	b_stop.button_up.connect(func(): panel_inputs["stop_btn"] = false)
	op_row.add_child(b_stop)

	factory_estop_btn = _btn("E-STOP", Color(0.38, 0.06, 0.08), 48, 16)
	factory_estop_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	factory_estop_btn.pressed.connect(_toggle_estop)
	op_row.add_child(factory_estop_btn)

	var b_r := _btn("RESET I0.5", Color(0.04, 0.44, 0.68), 48, 16)
	b_r.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	b_r.button_down.connect(func(): panel_inputs["reset_btn"] = true)
	b_r.button_up.connect(func(): panel_inputs["reset_btn"] = false)
	op_row.add_child(b_r)

	factory_pot_box = HBoxContainer.new()
	factory_pot_box.visible = false
	op_row.add_child(factory_pot_box)
	factory_pot_lbl = Label.new()
	factory_pot_lbl.text = "IW64:67%"
	factory_pot_lbl.add_theme_font_size_override("font_size", 15)
	factory_pot_box.add_child(factory_pot_lbl)
	var sl := HSlider.new()
	sl.min_value = 0
	sl.max_value = 27648
	sl.value = 18500
	sl.custom_minimum_size = Vector2(140, 32)
	sl.value_changed.connect(func(v: float):
		panel_inputs["speed_pot"] = v
		factory_pot_lbl.text = "IW64:%d%%" % int((v / 27648.0) * 100.0)
	)
	factory_pot_box.add_child(sl)

func _build_inspector_overlay() -> void:
	inspector_panel = PanelContainer.new()
	inspector_panel.visible = false
	inspector_panel.anchor_left = 0.22
	inspector_panel.anchor_right = 0.96
	inspector_panel.anchor_top = 0.08
	inspector_panel.anchor_bottom = 0.94
	inspector_panel.add_theme_stylebox_override("panel", _sb(Color(0.07, 0.11, 0.19, 0.98), Color(0.0, 0.88, 0.84), 16, 3))
	add_child(inspector_panel)

	var sc := ScrollContainer.new()
	inspector_panel.add_child(sc)
	inspector_box = VBoxContainer.new()
	inspector_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	inspector_box.add_theme_constant_override("separation", 10)
	sc.add_child(inspector_box)

# ==============================================================================
# MODE SWITCHING: LAZY LOAD & UNLOAD OF 3D FACTORY
# ==============================================================================
func _switch_to_tia() -> void:
	app_mode = "tia"
	factory_root.visible = false
	tia_root.visible = true
	inspector_panel.visible = false
	factory_overlay_panel.visible = false
	factory_overlay_mode = ""

	# Unload 3D world completely to save 100% GPU & battery while programming!
	for c in factory_vp_holder.get_children():
		c.queue_free()
	world3d = null

	_refresh_tab_styles()
	_rebuild_tia_workspace()

func _switch_to_factory() -> void:
	app_mode = "factory"
	tia_root.visible = false
	inspector_panel.visible = false
	factory_root.visible = true

	# Mount fresh 3D Factory on demand & load current PLC program into RUN!
	for c in factory_vp_holder.get_children():
		c.queue_free()

	var svc := SubViewportContainer.new()
	svc.stretch = true
	svc.set_anchors_preset(Control.PRESET_FULL_RECT)
	svc.gui_input.connect(_on_3d_gui_input)
	factory_vp_holder.add_child(svc)

	var sv := SubViewport.new()
	sv.own_world_3d = true
	sv.handle_input_locally = false
	sv.msaa_3d = Viewport.MSAA_2X
	svc.add_child(sv)

	world3d = FactoryWorld3D.new()
	sv.add_child(world3d)

	var m: Dictionary = missions[active_mission_idx]
	world3d.configure_mission(m)
	factory_pot_box.visible = bool(m.get("use_analog", false))

	plc.reset_all()
	plc.set_mode("RUN")
	_update_headers()

func _refresh_tab_styles() -> void:
	for k in tab_buttons.keys():
		var b: Button = tab_buttons[k]
		if k == active_tab:
			b.add_theme_stylebox_override("normal", _sb(Color(0.0, 0.48, 0.46), Color(0.35, 0.96, 0.88), 10, 2))
		else:
			b.add_theme_stylebox_override("normal", _sb(Color(0.10, 0.14, 0.22), Color(0.24, 0.32, 0.44, 0.4), 10, 1))

func _on_3d_gui_input(ev: InputEvent) -> void:
	if not is_instance_valid(world3d):
		return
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
	_update_headers()

func _toggle_estop() -> void:
	panel_inputs["estop_nc"] = not bool(panel_inputs["estop_nc"])
	var tripped: bool = not bool(panel_inputs["estop_nc"])
	factory_estop_btn.text = "E-STOP (!)" if tripped else "E-STOP"
	factory_estop_btn.add_theme_stylebox_override("normal", _sb(Color(0.92, 0.12, 0.12) if tripped else Color(0.38, 0.06, 0.08), Color(1, 0.35, 0.35), 10, 2))

func _reset_all() -> void:
	plc.reset_all()
	if is_instance_valid(world3d):
		world3d.reset_simulation()
	panel_inputs["estop_nc"] = true
	factory_estop_btn.text = "E-STOP"

func _select_mission(idx: int) -> void:
	active_mission_idx = clampi(idx, 0, missions.size() - 1)
	var m: Dictionary = missions[active_mission_idx]
	plc.set_mode("STOP")
	plc.reset_all()
	plc.networks = m["starter"].duplicate(true)
	_update_headers()
	_rebuild_tia_workspace()

func _load_solution() -> void:
	var m: Dictionary = missions[active_mission_idx]
	plc.networks = m["solution"].duplicate(true)
	plc.reset_all()
	active_tab = "editor"
	_refresh_tab_styles()
	_rebuild_tia_workspace()

func _update_headers() -> void:
	var m: Dictionary = missions[active_mission_idx]
	tia_status_lbl.text = "TIA Portal V19 · S7-1200 CPU 1214C · Ур.%d: %s" % [int(m["level"]), str(m["title"])]
	factory_status_lbl.text = "ЦЕХ · Ур.%d · %s" % [int(m["level"]), plc.mode]
	factory_run_btn.text = "■ STOP" if plc.mode == "RUN" else "▶ RUN"
	factory_run_btn.add_theme_stylebox_override("normal", _sb(
		Color(0.78, 0.46, 0.05) if plc.mode == "RUN" else Color(0.09, 0.56, 0.26),
		Color(0.85, 0.95, 1.0, 0.45), 10, 2
	))

func _process(delta: float) -> void:
	if app_mode != "factory" or not is_instance_valid(world3d):
		return
	var dt_ms: float = clampf(delta * 1000.0, 1.0, 50.0)
	if is_instance_valid(joystick):
		world3d.move_first_person(joystick.output, delta)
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
		_update_factory_mission_pill()
		if factory_overlay_panel.visible:
			_rebuild_factory_overlay()

func _rebuild_tia_workspace() -> void:
	trace_graph = null
	for c in tia_content_box.get_children():
		c.queue_free()
	match active_tab:
		"mission": _render_mission_tab()
		"editor": _render_editor_tab()
		"scl": _render_scl_tab()
		"hmi": _render_hmi_tab()
		"academy": _render_academy_tab()
		"watch": _render_watch_tab()

func _render_mission_tab() -> void:
	var lvl_row := HBoxContainer.new()
	lvl_row.add_theme_constant_override("separation", 8)
	tia_content_box.add_child(lvl_row)
	for i in range(missions.size()):
		var b := _btn("Уровень %d" % (i + 1), Color(0.0, 0.54, 0.52) if i == active_mission_idx else Color(0.12, 0.17, 0.26), 46, 16)
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var idx: int = i
		b.pressed.connect(func(): _select_mission(idx))
		lvl_row.add_child(b)

	var m: Dictionary = missions[active_mission_idx]
	var card := PanelContainer.new()
	card.add_theme_stylebox_override("panel", _sb(Color(0.09, 0.14, 0.22), Color(0.28, 0.38, 0.55, 0.55), 14, 2))
	tia_content_box.add_child(card)

	var cv := VBoxContainer.new()
	cv.add_theme_constant_override("separation", 12)
	card.add_child(cv)

	var title := Label.new()
	title.text = "Уровень %d: %s" % [int(m["level"]), str(m["title"])]
	title.add_theme_font_size_override("font_size", 22)
	title.add_theme_color_override("font_color", Color(0.38, 0.94, 0.85))
	cv.add_child(title)

	var desc := Label.new()
	desc.text = str(m["desc"])
	desc.add_theme_font_size_override("font_size", 17)
	desc.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	cv.add_child(desc)

	var hint := Label.new()
	hint.text = "Инженерная подсказка: " + str(m["hint"])
	hint.add_theme_font_size_override("font_size", 16)
	hint.add_theme_color_override("font_color", Color(0.98, 0.86, 0.44))
	hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	cv.add_child(hint)

	var actions := HBoxContainer.new()
	actions.add_theme_constant_override("separation", 10)
	cv.add_child(actions)

	var b_sol := _btn("⚡ Загрузить эталонную схему в LAD", Color(0.0, 0.50, 0.48), 50, 16)
	b_sol.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	b_sol.pressed.connect(_load_solution)
	actions.add_child(b_sol)

	var b_test := _btn("📥 Перейти в 3D Цех", Color(0.09, 0.52, 0.25), 50, 16)
	b_test.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	b_test.pressed.connect(_switch_to_factory)
	actions.add_child(b_test)

func _render_editor_tab() -> void:
	var bar := HBoxContainer.new()
	bar.add_theme_constant_override("separation", 8)
	tia_content_box.add_child(bar)

	var b_lang := _btn("Язык отображения: %s" % editor_lang, Color(0.0, 0.48, 0.46), 44, 16)
	b_lang.pressed.connect(func():
		editor_lang = "FBD" if editor_lang == "LAD" else "LAD"
		_rebuild_tia_workspace()
	)
	bar.add_child(b_lang)

	var b_add := _btn("+ Добавить сеть (Network)", Color(0.14, 0.25, 0.40), 44, 16)
	b_add.pressed.connect(func():
		plc.networks.append({
			"id": "nw_%d" % Time.get_ticks_msec(),
			"title": "Новая сеть %d" % (plc.networks.size() + 1),
			"branches": [[{"id": "n_%d" % Time.get_ticks_msec(), "type": "NO", "op": "I0.0"}]],
			"series": [],
			"outputs": [{"id": "o_%d" % Time.get_ticks_msec(), "type": "COIL", "op": "M0.0"}]
		})
		_rebuild_tia_workspace()
	)
	bar.add_child(b_add)

	var b_sol := _btn("Эталон уровня", Color(0.20, 0.24, 0.34), 44, 15)
	b_sol.pressed.connect(_load_solution)
	bar.add_child(b_sol)

	for nw_idx in range(plc.networks.size()):
		var nw_view := LadNetworkView.new()
		nw_view.setup(nw_idx, plc.networks[nw_idx], plc, editor_lang)
		nw_view.element_tapped.connect(_open_inspector)
		nw_view.network_changed.connect(_rebuild_tia_workspace)
		tia_content_box.add_child(nw_view)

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
	ttl.text = "TIA Inspector: %s (%s)" % [str(node.get("type", "")), str(node.get("op", ""))]
	ttl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	ttl.add_theme_font_size_override("font_size", 20)
	ttl.add_theme_color_override("font_color", Color(0.38, 0.94, 0.85))
	top.add_child(ttl)

	var b_close := _btn("✓ Готово", Color(0.0, 0.52, 0.50), 42, 16)
	b_close.pressed.connect(func():
		inspector_panel.visible = false
		_rebuild_tia_workspace()
	)
	top.add_child(b_close)

	var l1 := Label.new()
	l1.text = "Выберите инструкцию S7-1200:"
	l1.add_theme_font_size_override("font_size", 15)
	inspector_box.add_child(l1)
	var instr_grid := HFlowContainer.new()
	inspector_box.add_child(instr_grid)
	for itype in ["NO", "NC", "P_TRIG", "COIL", "SET", "RESET", "TON", "TOF", "TP", "CTU", "CMP_LT", "CMP_GE", "MOVE", "NORM_X", "SCALE_X", "PID_COMPACT"]:
		var t_val: String = str(itype)
		var ib := _btn(t_val, Color(0.0, 0.54, 0.52) if node["type"] == t_val else Color(0.14, 0.19, 0.28), 38, 15)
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
	l2.text = "Выберите тег / адрес:"
	l2.add_theme_font_size_override("font_size", 15)
	inspector_box.add_child(l2)
	var tag_grid := HFlowContainer.new()
	inspector_box.add_child(tag_grid)
	for tp in QUICK_TAGS:
		var addr: String = str(tp[0])
		var tb := _btn("%s %s" % [addr, str(tp[1])], Color(0.0, 0.54, 0.52) if node["op"] == addr else Color(0.14, 0.19, 0.28), 36, 14)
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
		var bm := _btn("-%d" % step_v, Color(0.28, 0.16, 0.18), 40, 16)
		bm.pressed.connect(func():
			node["preset"] = maxi(1, int(node.get("preset", 1000)) - step_v)
			_rebuild_inspector()
		)
		p_row.add_child(bm)
		var bp := _btn("+%d" % step_v, Color(0.10, 0.36, 0.20), 40, 16)
		bp.pressed.connect(func():
			node["preset"] = int(node.get("preset", 1000)) + step_v
			_rebuild_inspector()
		)
		p_row.add_child(bp)

	var b_del := _btn("🗑 Удалить этот элемент", Color(0.62, 0.14, 0.16), 42, 15)
	b_del.pressed.connect(func():
		var net: Dictionary = plc.networks[inspect_ctx["nw"]]
		var sec: String = str(inspect_ctx["sec"])
		var idx: int = int(inspect_ctx["idx"])
		if sec == "branches":
			var br: Array = net["branches"][inspect_ctx["br"]]
			br.remove_at(idx)
			if br.is_empty():
				net["branches"].remove_at(inspect_ctx["br"])
		else:
			net[sec].remove_at(idx)
		inspector_panel.visible = false
		_rebuild_tia_workspace()
	)
	inspector_box.add_child(b_del)

func _render_scl_tab() -> void:
	var bar := HBoxContainer.new()
	bar.add_theme_constant_override("separation", 8)
	tia_content_box.add_child(bar)

	var b_en := _btn("FC_SCL: %s" % ("ВКЛ в цикле OB1" if plc.scl_enabled else "ВЫКЛ"), Color(0.09, 0.52, 0.25) if plc.scl_enabled else Color(0.18, 0.22, 0.3), 44, 16)
	b_en.pressed.connect(func():
		plc.scl_enabled = not plc.scl_enabled
		_rebuild_tia_workspace()
	)
	bar.add_child(b_en)

	var b_ex := _btn("Вставить рабочий пример SCL", Color(0.0, 0.48, 0.46), 44, 16)
	b_ex.pressed.connect(func():
		plc.scl_enabled = true
		plc.scl_code = "// Управление с HMI (M0.0) или ПУСК (I0.0)\nIF I0.0 OR M0.0 OR Q0.0 THEN\n  Q0.0 := TRUE;\n  Q0.1 := TRUE;\nEND_IF;\nIF I0.1 OR NOT I0.2 THEN\n  Q0.0 := FALSE;\n  Q0.1 := FALSE;\nEND_IF;\nTP(\"T2\", I0.4, 800);\nQ0.2 := T2.Q;"
		_rebuild_tia_workspace()
	)
	bar.add_child(b_ex)

	var te := TextEdit.new()
	te.text = plc.scl_code
	te.custom_minimum_size = Vector2(0, 440)
	te.add_theme_font_size_override("font_size", 18)
	te.text_changed.connect(func(): plc.scl_code = te.text)
	tia_content_box.add_child(te)

func _render_hmi_tab() -> void:
	var hdr := Label.new()
	hdr.text = "SIMATIC HMI KTP700 — Настройка панели оператора"
	hdr.add_theme_font_size_override("font_size", 20)
	hdr.add_theme_color_override("font_color", Color(0.38, 0.94, 0.85))
	tia_content_box.add_child(hdr)

	var info := Label.new()
	info.text = "Эта панель будет доступна прямо в 3D-цеху (на Шаге 2 добавим выдвижной HMI поверх цеха). Кнопки ниже привязаны к тегам M0.0 и Q0.2."
	info.add_theme_font_size_override("font_size", 16)
	info.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	tia_content_box.add_child(info)

	var grid := HBoxContainer.new()
	grid.add_theme_constant_override("separation", 10)
	tia_content_box.add_child(grid)
	for w in hmi_widgets:
		var hb := _btn(str(w["label"]), w["color"].darkened(0.35), 84, 16)
		hb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		grid.add_child(hb)

func _render_academy_tab() -> void:
	var hdr := Label.new()
	hdr.text = "Академия TIA Portal & S7-1200 (Уроки + Квизы)"
	hdr.add_theme_font_size_override("font_size", 21)
	hdr.add_theme_color_override("font_color", Color(0.38, 0.94, 0.85))
	tia_content_box.add_child(hdr)

	for les in lessons:
		var lid: String = str(les["id"])
		var is_open: bool = (lid == open_lesson_id)
		var card := PanelContainer.new()
		card.add_theme_stylebox_override("panel", _sb(Color(0.09, 0.14, 0.22), Color(0.0, 0.65, 0.62, 0.55) if is_open else Color(0.28, 0.38, 0.55, 0.45), 12, 2))
		tia_content_box.add_child(card)

		var vb := VBoxContainer.new()
		vb.add_theme_constant_override("separation", 8)
		card.add_child(vb)

		var head_btn := _btn("[%s] %s" % [str(les["badge"]), str(les["title"])], Color(0.11, 0.16, 0.26), 46, 17)
		head_btn.alignment = HORIZONTAL_ALIGNMENT_LEFT
		head_btn.pressed.connect(func():
			open_lesson_id = "" if is_open else lid
			_rebuild_tia_workspace()
		)
		vb.add_child(head_btn)

		if is_open:
			var body := Label.new()
			body.text = str(les["body"])
			body.add_theme_font_size_override("font_size", 16)
			body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			vb.add_child(body)

			if les.has("scl_example"):
				var b_try := _btn("▶ Загрузить этот пример в FC_SCL", Color(0.0, 0.50, 0.48), 44, 16)
				var ex_code: String = str(les["scl_example"])
				b_try.pressed.connect(func():
					plc.scl_enabled = true
					plc.scl_code = ex_code
					active_tab = "scl"
					_refresh_tab_styles()
					_rebuild_tia_workspace()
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
				var ob := _btn(str(opts[oi]), col, 42, 16)
				var opt_i: int = oi
				ob.pressed.connect(func():
					quiz_answers[lid] = opt_i
					_rebuild_tia_workspace()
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
	var hdr := Label.new()
	hdr.text = "PLC Tags & Watch Table (последняя осциллограмма из цеха)"
	hdr.add_theme_font_size_override("font_size", 18)
	hdr.add_theme_color_override("font_color", Color(0.48, 0.84, 1.0))
	tia_content_box.add_child(hdr)

	trace_graph = TraceGraph.new()
	trace_graph.custom_minimum_size = Vector2(0, 160)
	trace_graph.samples = trace_buffer.duplicate()
	tia_content_box.add_child(trace_graph)

	for tp in QUICK_TAGS:
		var a: String = str(tp[0])
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 10)
		tia_content_box.add_child(row)
		var l := Label.new()
		l.text = "%s  (%s)" % [a, str(tp[1])]
		l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		l.add_theme_font_size_override("font_size", 16)
		row.add_child(l)

func _toggle_cam_mode() -> void:
	if not is_instance_valid(world3d):
		return
	var next_m: String = "orbit" if world3d.camera_mode == "walk" else "walk"
	world3d.set_camera_mode(next_m)
	cam_mode_btn.text = "🚶 Ходьба" if next_m == "walk" else "🎥 Орбита"
	if is_instance_valid(joystick):
		joystick.visible = (next_m == "walk")

func _toggle_factory_overlay(mode_name: String) -> void:
	if factory_overlay_panel.visible and factory_overlay_mode == mode_name:
		factory_overlay_panel.visible = false
		factory_overlay_mode = ""
	else:
		factory_overlay_mode = mode_name
		factory_overlay_panel.visible = true
		_rebuild_factory_overlay()

func _rebuild_factory_overlay() -> void:
	for c in factory_overlay_box.get_children():
		c.queue_free()

	var top := HBoxContainer.new()
	factory_overlay_box.add_child(top)
	var ttl := Label.new()
	ttl.text = "SIMATIC HMI KTP700" if factory_overlay_mode == "hmi" else "Онлайн-мониторинг LAD (LIVE)"
	ttl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	ttl.add_theme_font_size_override("font_size", 17)
	ttl.add_theme_color_override("font_color", Color(0.38, 0.94, 0.85))
	top.add_child(ttl)

	var b_x := _btn("✕", Color(0.22, 0.26, 0.36), 34, 15)
	b_x.custom_minimum_size = Vector2(38, 34)
	b_x.pressed.connect(func():
		factory_overlay_panel.visible = false
		factory_overlay_mode = ""
	)
	top.add_child(b_x)

	if factory_overlay_mode == "hmi":
		var grid := HBoxContainer.new()
		grid.add_theme_constant_override("separation", 8)
		factory_overlay_box.add_child(grid)
		for w in hmi_widgets:
			var hb := _btn(str(w["label"]), w["color"].darkened(0.35), 72, 15)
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

		var st := Label.new()
		var t_pct: int = int(round(world3d.tank_level_pct)) if is_instance_valid(world3d) else 0
		st.text = "Q0.0 Лента: %s | Q0.4 Авария: %s\nЧРП QW64: %d | Бак IW66: %d%%" % [
			"ВКЛ" if plc.read_bool("Q0.0") else "ВЫКЛ",
			"ДА" if plc.read_bool("Q0.4") else "НЕТ",
			int(plc.read_num("QW64")),
			t_pct
		]
		st.add_theme_font_size_override("font_size", 16)
		factory_overlay_box.add_child(st)

		var sl := HSlider.new()
		sl.min_value = 0
		sl.max_value = 27648
		sl.value = plc.read_num("QW64")
		sl.custom_minimum_size = Vector2(0, 34)
		sl.value_changed.connect(func(v: float): plc.write_num("QW64", v))
		factory_overlay_box.add_child(sl)
	elif factory_overlay_mode == "online":
		for nw_idx in range(plc.networks.size()):
			var nw_view := LadNetworkView.new()
			nw_view.setup(nw_idx, plc.networks[nw_idx], plc, editor_lang)
			factory_overlay_box.add_child(nw_view)

func _update_factory_mission_pill() -> void:
	if not is_instance_valid(world3d) or not is_instance_valid(factory_mission_lbl):
		return
	var m: Dictionary = missions[active_mission_idx]
	var lvl: int = int(m["level"])
	var done: bool = false
	if str(m["station"]) == "tank":
		done = world3d.tank_stable_sec >= 4.0
		factory_mission_lbl.text = ("✓ ПИД-ЗАДАНИЕ ВЫПОЛНЕНО! " if done else "") + "Уровень IW66: %d%% | ПИД: %.1f / 4.0с" % [int(round(world3d.tank_level_pct)), world3d.tank_stable_sec]
	elif lvl == 5:
		done = world3d.boxes_palletized >= 3 and world3d.rejects_sorted >= 1
		factory_mission_lbl.text = ("✓ РОБОТ-ЛИНИЯ ВЫПОЛНЕНА! " if done else "") + "Паллета: %d/3 | Брак: %d/1" % [world3d.boxes_palletized, world3d.rejects_sorted]
	elif lvl == 3:
		done = world3d.rejects_sorted >= 3 and world3d.good_delivered >= 3
		factory_mission_lbl.text = ("✓ СОРТИРОВКА ВЫПОЛНЕНА! " if done else "") + "Брак в лоток: %d/3 | Годные: %d/3" % [world3d.rejects_sorted, world3d.good_delivered]
	else:
		done = world3d.good_delivered >= 3
		factory_mission_lbl.text = ("✓ ЗАДАНИЕ ВЫПОЛНЕНО! " if done else "") + "Доставлено: %d/3 | Лента: %d%%" % [world3d.good_delivered, world3d.current_speed_pct]

	if done:
		factory_mission_pill.add_theme_stylebox_override("panel", _sb(Color(0.06, 0.34, 0.16, 0.90), Color(0.18, 0.96, 0.42), 10, 2))
		factory_mission_lbl.add_theme_color_override("font_color", Color(0.75, 1.0, 0.82))
	else:
		factory_mission_pill.add_theme_stylebox_override("panel", _sb(Color(0.06, 0.10, 0.17, 0.80), Color(0.32, 0.45, 0.62, 0.6), 10, 1))
		factory_mission_lbl.add_theme_color_override("font_color", Color(0.96, 0.88, 0.45))
