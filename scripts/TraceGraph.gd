class_name TraceGraph
extends Control

# Native 120 FPS TIA Portal Trace Oscilloscope drawn directly on Godot CanvasItem

var samples: Array[Dictionary] = []

func push_sample(s: Dictionary) -> void:
	samples.append(s)
	if samples.size() > 90:
		samples.pop_front()
	queue_redraw()

func clear_trace() -> void:
	samples.clear()
	queue_redraw()

func _draw() -> void:
	var w := size.x
	var h := size.y
	if w < 10 or h < 10:
		return

	draw_rect(Rect2(0, 0, w, h), Color(0.03, 0.05, 0.09), true)
	draw_rect(Rect2(0, 0, w, h), Color(0.22, 0.74, 0.97, 0.35), false, 2.0)

	# Vertical time grid
	for gx in range(1, 5):
		var x := w * float(gx) / 5.0
		draw_line(Vector2(x, 0), Vector2(x, h), Color(0.55, 0.65, 0.78, 0.14), 1.0)

	if samples.size() < 2:
		return

	var channels := [
		["i03", Color(0.98, 0.65, 0.08)],
		["i04", Color(0.68, 0.38, 0.98)],
		["q00", Color(0.15, 0.88, 0.38)],
		["q02", Color(0.98, 0.45, 0.12)]
	]
	var row_h := (h - 56.0) / float(channels.size())

	for c_idx in range(channels.size()):
		var key: String = channels[c_idx][0]
		var col: Color = channels[c_idx][1]
		var y_base := (c_idx + 1) * row_h
		draw_line(Vector2(0, y_base), Vector2(w, y_base), Color(0.5, 0.6, 0.7, 0.16), 1.0)

		var prev_pt := Vector2.ZERO
		for i in range(samples.size()):
			var x := (float(i) / float(samples.size() - 1)) * w
			var y := y_base - (row_h * 0.62 if bool(samples[i].get(key, false)) else 3.0)
			var pt := Vector2(x, y)
			if i > 0:
				draw_line(prev_pt, Vector2(pt.x, prev_pt.y), col, 3.0)
				draw_line(Vector2(pt.x, prev_pt.y), pt, col, 3.0)
			prev_pt = pt

	# Analog speed / tank curve at bottom
	var a_base := h - 8.0
	var prev_a := Vector2.ZERO
	for i in range(samples.size()):
		var x := (float(i) / float(samples.size() - 1)) * w
		var pct := clampf(float(samples[i].get("pct", 0.0)), 0.0, 100.0)
		var pt := Vector2(x, a_base - (pct / 100.0) * 42.0)
		if i > 0:
			draw_line(prev_a, pt, Color(0.22, 0.78, 0.98), 3.0)
		prev_a = pt
