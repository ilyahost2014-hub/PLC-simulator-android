extends PanelContainer

# Authentic TIA Portal LAD / FBD Network Card Widget (Godot 4.3)
# Draws real power rail, connecting wires, parallel OR branches, classic LAD symbols & IEC function boxes

signal element_tapped(ctx: Dictionary)
signal network_changed()

var net_idx: int = 0
var net: Dictionary = {}
var plc
var editor_lang: String = "LAD"

const TAG_NAMES := {
	"I0.0": "Start_Btn", "I0.1": "Stop_Btn", "I0.2": "E_Stop_NC", "I0.3": "Photo_Exit",
	"I0.4": "Height_Sens", "I0.5": "Reset_Btn", "I0.6": "Robot_Zone", "I0.7": "Robot_Busy",
	"Q0.0": "Conv1_Motor", "Q0.1": "Lamp_Run", "Q0.2": "Pusher_Cyl", "Q0.3": "Lamp_Ready",
	"Q0.4": "Lamp_Fault", "Q0.5": "Conv2_Motor", "Q0.6": "Robot_Start", "Q0.7": "Drain_Pump",
	"M0.0": "M_AutoRun", "IW64": "Pot_Speed", "QW64": "VFD_Speed", "IW66": "Tank_Level", "QW66": "Inlet_Valve"
}

func setup(p_idx: int, p_net: Dictionary, p_plc, p_lang: String) -> void:
	net_idx = p_idx
	net = p_net
	plc = p_plc
	editor_lang = p_lang
	_build()

func _sb(bg: Color, border: Color, radius: int = 8, bw: int = 1) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = bg
	s.border_color = border
	s.set_border_width_all(bw)
	s.set_corner_radius_all(radius)
	s.content_margin_left = 10
	s.content_margin_right = 10
	s.content_margin_top = 6
	s.content_margin_bottom = 6
	return s

func _mini_btn(txt: String, bg: Color, border: Color) -> Button:
	var b := Button.new()
	b.text = txt
	b.custom_minimum_size = Vector2(0, 34)
	b.add_theme_font_size_override("font_size", 14)
	b.add_theme_color_override("font_color", Color(0.95, 0.97, 1.0))
	b.add_theme_stylebox_override("normal", _sb(bg, border, 8, 1))
	b.add_theme_stylebox_override("pressed", _sb(bg.lightened(0.2), Color(0.0, 0.9, 0.85), 8, 2))
	b.add_theme_stylebox_override("hover", _sb(bg.lightened(0.1), border, 8, 1))
	return b

func _wire(hot: bool, w: int = 18) -> ColorRect:
	var r := ColorRect.new()
	r.custom_minimum_size = Vector2(w, 3)
	r.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	r.color = Color(0.15, 0.92, 0.38) if hot else Color(0.32, 0.45, 0.62)
	return r

func _build() -> void:
	add_theme_stylebox_override("panel", _sb(Color(0.09, 0.12, 0.19), Color(0.24, 0.34, 0.48, 0.7), 12, 2))

	var mon: Dictionary = plc.monitor.get(net.get("id", ""), {})
	var nodes_mon: Dictionary = mon.get("nodes", {})
	var is_run: bool = (plc.mode == "RUN")

	var root := VBoxContainer.new()
	root.add_theme_constant_override("separation", 8)
	add_child(root)

	# 1. TIA Portal Network Header Strip
	var hdr := HBoxContainer.new()
	hdr.add_theme_constant_override("separation", 6)
	root.add_child(hdr)

	var title_lbl := Label.new()
	title_lbl.text = "Network %d:  %s" % [net_idx + 1, str(net.get("title", ""))]
	title_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	title_lbl.add_theme_font_size_override("font_size", 16)
	title_lbl.add_theme_color_override("font_color", Color(0.45, 0.84, 1.0))
	hdr.add_child(title_lbl)

	var b_or := _mini_btn("+ Ветка OR", Color(0.13, 0.20, 0.30), Color(0.3, 0.45, 0.65))
	b_or.pressed.connect(func():
		net["branches"].append([{"id": "b_%d" % Time.get_ticks_msec(), "type": "NO", "op": "Q0.0"}])
		network_changed.emit()
	)
	hdr.add_child(b_or)

	var b_ser := _mini_btn("+ Блок/Конт.", Color(0.13, 0.20, 0.30), Color(0.3, 0.45, 0.65))
	b_ser.pressed.connect(func():
		net["series"].append({"id": "s_%d" % Time.get_ticks_msec(), "type": "NO", "op": "I0.2"})
		network_changed.emit()
	)
	hdr.add_child(b_ser)

	var b_out := _mini_btn("+ Выход", Color(0.13, 0.20, 0.30), Color(0.3, 0.45, 0.65))
	b_out.pressed.connect(func():
		net["outputs"].append({"id": "o_%d" % Time.get_ticks_msec(), "type": "COIL", "op": "Q0.1"})
		network_changed.emit()
	)
	hdr.add_child(b_out)

	var b_del := _mini_btn("✕", Color(0.42, 0.12, 0.15), Color(0.8, 0.25, 0.25))
	b_del.custom_minimum_size = Vector2(36, 34)
	b_del.pressed.connect(func():
		plc.networks.remove_at(net_idx)
		network_changed.emit()
	)
	hdr.add_child(b_del)

	# 2. LAD / FBD Canvas Area (horizontally scrollable)
	var scroll := ScrollContainer.new()
	scroll.custom_minimum_size = Vector2(0, 114)
	scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	root.add_child(scroll)

	var rung := HBoxContainer.new()
	rung.add_theme_constant_override("separation", 0)
	scroll.add_child(rung)

	# Left Power Rail (always green in RUN!)
	var rail := ColorRect.new()
	rail.custom_minimum_size = Vector2(5, 96)
	rail.color = Color(0.15, 0.92, 0.38) if is_run else Color(0.38, 0.50, 0.66)
	rung.add_child(rail)

	# Parallel OR Branches
	var br_list: Array = net.get("branches", [])
	var br_col := VBoxContainer.new()
	br_col.add_theme_constant_override("separation", 8)
	br_col.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	rung.add_child(br_col)

	var any_br_hot: bool = false
	for b_idx in range(br_list.size()):
		var br: Array = br_list[b_idx]
		var br_row := HBoxContainer.new()
		br_row.add_theme_constant_override("separation", 0)
		br_col.add_child(br_row)
		br_row.add_child(_wire(is_run, 16))
		var last_hot: bool = is_run
		for i in range(br.size()):
			var node: Dictionary = br[i]
			var nmon: Dictionary = nodes_mon.get(node.get("id", ""), {})
			last_hot = bool(nmon.get("out", false)) and is_run
			br_row.add_child(_build_element_widget("branches", b_idx, i, node, nmon, is_run))
			br_row.add_child(_wire(last_hot, 14))
		if last_hot:
			any_br_hot = true

	# OR Merge Vertical Bus (if > 1 branch)
	if br_list.size() > 1:
		var merge_bar := ColorRect.new()
		merge_bar.custom_minimum_size = Vector2(3, 86)
		merge_bar.color = Color(0.15, 0.92, 0.38) if any_br_hot else Color(0.32, 0.45, 0.62)
		rung.add_child(merge_bar)

	# Series Elements (AND / Timers / Counters / Math / PID)
	var cur_hot: bool = any_br_hot if br_list.size() > 0 else is_run
	rung.add_child(_wire(cur_hot, 16))
	var series_list: Array = net.get("series", [])
	for i in range(series_list.size()):
		var node: Dictionary = series_list[i]
		var nmon: Dictionary = nodes_mon.get(node.get("id", ""), {})
		cur_hot = bool(nmon.get("out", false)) and is_run
		rung.add_child(_build_element_widget("series", -1, i, node, nmon, is_run))
		rung.add_child(_wire(cur_hot, 16))

	# Parallel Outputs Column
	var out_list: Array = net.get("outputs", [])
	if out_list.size() > 1:
		var out_bar := ColorRect.new()
		out_bar.custom_minimum_size = Vector2(3, 86)
		out_bar.color = Color(0.15, 0.92, 0.38) if cur_hot else Color(0.32, 0.45, 0.62)
		rung.add_child(out_bar)

	var out_col := VBoxContainer.new()
	out_col.add_theme_constant_override("separation", 8)
	out_col.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	rung.add_child(out_col)
	for i in range(out_list.size()):
		var out_node: Dictionary = out_list[i]
		var omon: Dictionary = nodes_mon.get(out_node.get("id", ""), {})
		var orow := HBoxContainer.new()
		orow.add_theme_constant_override("separation", 0)
		out_col.add_child(orow)
		orow.add_child(_wire(cur_hot, 14))
		orow.add_child(_build_element_widget("outputs", -1, i, out_node, omon, is_run))

func _build_element_widget(sec: String, br_idx: int, idx: int, node: Dictionary, nmon: Dictionary, is_run: bool) -> Button:
	var t: String = str(node.get("type", "NO"))
	var op: String = str(node.get("op", "I0.0"))
	var sym_name: String = str(TAG_NAMES.get(op, op))
	var hot: bool = bool(nmon.get("out", false)) and is_run
	var val_s: String = str(nmon.get("val", ""))

	var is_block: bool = t in ["TON", "TOF", "TP", "CTU", "CMP_LT", "CMP_GE", "MOVE", "NORM_X", "SCALE_X", "PID_COMPACT"]
	var glyph: String = "—|  |—"
	match t:
		"NO": glyph = "—|  |—"
		"NC": glyph = "—| / |—"
		"P_TRIG": glyph = "—| P |—"
		"COIL": glyph = "—(  )—"
		"SET": glyph = "—( S )—"
		"RESET": glyph = "—( R )—"
		_: glyph = "[ %s ]" % t

	if editor_lang == "FBD" and not is_block:
		glyph = "[ %s ]" % ("&" if t == "NO" else ("!&" if t == "NC" else "="))

	var lines: String = "\"%s\" (%s)\n%s" % [sym_name, op, glyph]
	if is_block and node.has("preset"):
		lines += "\nP=%s" % str(node["preset"])
	if is_block and str(node.get("out", "")) != "":
		lines += " → %s" % str(node["out"])
	if is_run and val_s != "":
		lines += "\n[%s]" % val_s

	var bg := Color(0.07, 0.30, 0.15) if hot else (Color(0.11, 0.17, 0.28) if is_block else Color(0.12, 0.15, 0.22))
	var brd := Color(0.15, 0.94, 0.40) if hot else (Color(0.28, 0.65, 0.92) if is_block else Color(0.38, 0.48, 0.62))

	var b := Button.new()
	b.text = lines
	b.custom_minimum_size = Vector2(126 if is_block else 112, 82)
	b.add_theme_font_size_override("font_size", 13)
	b.add_theme_color_override("font_color", Color(0.86, 1.0, 0.90) if hot else Color(0.94, 0.97, 1.0))
	b.add_theme_stylebox_override("normal", _sb(bg, brd, 10, 2 if hot else 1))
	b.add_theme_stylebox_override("pressed", _sb(bg.lightened(0.2), Color(0.0, 0.9, 0.85), 10, 2))
	b.add_theme_stylebox_override("hover", _sb(bg.lightened(0.08), brd, 10, 2))
	b.pressed.connect(func():
		element_tapped.emit({"nw": net_idx, "sec": sec, "br": br_idx, "idx": idx, "node": node})
	)
	return b
