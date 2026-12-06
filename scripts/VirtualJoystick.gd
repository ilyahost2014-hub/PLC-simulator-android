extends Control

# Native Multi-Touch Virtual Joystick for First-Person Walking in 3D Factory (Godot 4.3)

var output: Vector2 = Vector2.ZERO
var _touch_idx: int = -1
var _mouse_down: bool = false
var _knob_offset: Vector2 = Vector2.ZERO

func _ready() -> void:
	custom_minimum_size = Vector2(148, 148)
	mouse_filter = Control.MOUSE_FILTER_STOP

func _gui_input(ev: InputEvent) -> void:
	var center := size * 0.5
	var max_r := minf(size.x, size.y) * 0.38

	if ev is InputEventScreenTouch:
		if ev.pressed and _touch_idx == -1:
			_touch_idx = ev.index
			_update_knob(ev.position - center, max_r)
			accept_event()
		elif (not ev.pressed) and ev.index == _touch_idx:
			_reset()
			accept_event()
	elif ev is InputEventScreenDrag and ev.index == _touch_idx:
		_update_knob(ev.position - center, max_r)
		accept_event()
	elif ev is InputEventMouseButton and ev.button_index == MOUSE_BUTTON_LEFT:
		if ev.pressed:
			_mouse_down = true
			_update_knob(ev.position - center, max_r)
			accept_event()
		else:
			_mouse_down = false
			_reset()
			accept_event()
	elif ev is InputEventMouseMotion and _mouse_down:
		_update_knob(ev.position - center, max_r)
		accept_event()

func _update_knob(delta: Vector2, max_r: float) -> void:
	if max_r <= 1.0:
		return
	var clamped := delta.limit_length(max_r)
	_knob_offset = clamped
	output = clamped / max_r
	queue_redraw()

func _reset() -> void:
	_touch_idx = -1
	_knob_offset = Vector2.ZERO
	output = Vector2.ZERO
	queue_redraw()

func _draw() -> void:
	var center := size * 0.5
	var outer_r := minf(size.x, size.y) * 0.44
	var knob_r := outer_r * 0.40

	# Outer translucent ring
	draw_circle(center, outer_r, Color(0.06, 0.10, 0.17, 0.68))
	draw_arc(center, outer_r, 0.0, TAU, 36, Color(0.0, 0.78, 0.75, 0.75), 3.0)

	# Crosshair guides
	draw_line(center - Vector2(outer_r * 0.5, 0), center + Vector2(outer_r * 0.5, 0), Color(0.4, 0.55, 0.7, 0.25), 2.0)
	draw_line(center - Vector2(0, outer_r * 0.5), center + Vector2(0, outer_r * 0.5), Color(0.4, 0.55, 0.7, 0.25), 2.0)

	# Movable thumbstick knob
	var knob_pos := center + _knob_offset
	draw_circle(knob_pos, knob_r, Color(0.0, 0.68, 0.65, 0.90))
	draw_arc(knob_pos, knob_r, 0.0, TAU, 28, Color(0.55, 0.98, 0.95, 0.95), 2.5)
