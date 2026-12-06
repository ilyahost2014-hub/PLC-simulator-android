class_name PlcCore
extends RefCounted

# Siemens S7-1200 CPU 1214C Native GDScript 2.0 Engine
# Supports I/Q/M/IW/QW/DB memory, OB1/FC scan cycle, LAD/FBD networks, SCL, TON/TOF/TP, CTU, NORM_X/SCALE_X, PID_Compact

var mode: String = "STOP" # "STOP" or "RUN"
var bits: Dictionary = {}
var nums: Dictionary = {}
var timers: Dictionary = {} # id -> {in_prev, q, et_ms, pt_ms, running}
var counters: Dictionary = {} # id -> {cu_prev, q, cv, pv}
var edges: Dictionary = {}
var pid_integrals: Dictionary = {}
var forced: Dictionary = {}

var networks: Array = []
var scl_enabled: bool = false
var scl_code: String = ""
var scl_error: String = ""
var monitor: Dictionary = {}
var scan_count: int = 0

func reset_all() -> void:
	bits.clear()
	nums.clear()
	timers.clear()
	counters.clear()
	edges.clear()
	pid_integrals.clear()
	forced.clear()
	monitor.clear()
	scan_count = 0

func set_mode(new_mode: String) -> void:
	mode = new_mode
	if mode == "STOP":
		clear_outputs()
		monitor.clear()

func clear_outputs() -> void:
	for i in range(8):
		bits["Q0.%d" % i] = false
	nums["QW64"] = 0.0
	nums["QW66"] = 0.0

func set_force(addr: String, val) -> void:
	var k := addr.strip_edges().to_upper()
	if val == null:
		forced.erase(k)
	else:
		forced[k] = val

func is_forced(addr: String) -> bool:
	return forced.has(addr.strip_edges().to_upper())

func read_bool(addr: String) -> bool:
	var k := addr.strip_edges().to_upper()
	if k == "TRUE" or k == "1":
		return true
	if k == "FALSE" or k == "0":
		return false
	if forced.has(k):
		return bool(forced[k])
	if k.ends_with(".Q"):
		var base := k.substr(0, k.length() - 2)
		if timers.has(base):
			return bool(timers[base]["q"])
		if counters.has(base):
			return bool(counters[base]["q"])
		return false
	return bool(bits.get(k, false))

func write_bool(addr: String, val: bool) -> void:
	var k := addr.strip_edges().to_upper()
	if forced.has(k):
		return
	bits[k] = val

func read_num(addr: String) -> float:
	var raw := addr.strip_edges()
	if raw.is_valid_float():
		return raw.to_float()
	var k := raw.to_upper()
	if forced.has(k):
		return float(forced[k])
	if k.ends_with(".ET"):
		var base := k.substr(0, k.length() - 3)
		return float(timers[base]["et_ms"]) if timers.has(base) else 0.0
	if k.ends_with(".CV"):
		var base := k.substr(0, k.length() - 3)
		return float(counters[base]["cv"]) if counters.has(base) else 0.0
	if bits.has(k):
		return 1.0 if bool(bits[k]) else 0.0
	return float(nums.get(k, 0.0))

func write_num(addr: String, val: float) -> void:
	var k := addr.strip_edges().to_upper()
	if forced.has(k):
		return
	nums[k] = val

func _get_timer(id: String, pt_ms: float) -> Dictionary:
	var k := id.strip_edges().to_upper()
	if not timers.has(k):
		timers[k] = {"in_prev": false, "q": false, "et_ms": 0.0, "pt_ms": pt_ms, "running": false}
	else:
		timers[k]["pt_ms"] = pt_ms
	return timers[k]

func _get_counter(id: String, pv: int) -> Dictionary:
	var k := id.strip_edges().to_upper()
	if not counters.has(k):
		counters[k] = {"cu_prev": false, "q": false, "cv": 0, "pv": pv}
	else:
		counters[k]["pv"] = pv
	return counters[k]

func step(dt_ms: float, inputs: Dictionary) -> Dictionary:
	# 1. Read physical inputs into Process Image I / IW
	bits["I0.0"] = bool(inputs.get("start_btn", false))
	bits["I0.1"] = bool(inputs.get("stop_btn", false))
	bits["I0.2"] = bool(inputs.get("estop_nc", true))
	bits["I0.3"] = bool(inputs.get("photo_sensor", false))
	bits["I0.4"] = bool(inputs.get("height_sensor", false))
	bits["I0.5"] = bool(inputs.get("reset_btn", false))
	bits["I0.6"] = bool(inputs.get("robot_zone", false))
	bits["I0.7"] = bool(inputs.get("robot_busy", false))
	nums["IW64"] = clampf(float(inputs.get("speed_pot", 18500.0)), 0.0, 27648.0)
	nums["IW66"] = clampf(float(inputs.get("tank_level", 7740.0)), 0.0, 27648.0)

	# Apply Watch Table forces
	for fk in forced.keys():
		if typeof(forced[fk]) == TYPE_BOOL:
			bits[fk] = forced[fk]
		else:
			nums[fk] = float(forced[fk])

	if mode == "RUN":
		scan_count += 1
		var next_mon: Dictionary = {}
		for net in networks:
			next_mon[net["id"]] = _eval_network(net, dt_ms)
		monitor = next_mon

		if scl_enabled and scl_code.strip_edges().length() > 0:
			_run_scl(dt_ms)
	else:
		clear_outputs()

	# Re-apply output forces
	for fk in forced.keys():
		if typeof(forced[fk]) == TYPE_BOOL:
			bits[fk] = forced[fk]
		else:
			nums[fk] = float(forced[fk])

	return {
		"conveyor_motor": read_bool("Q0.0"),
		"lamp_run": read_bool("Q0.1"),
		"pusher_extend": read_bool("Q0.2"),
		"lamp_ready": read_bool("Q0.3"),
		"lamp_fault": read_bool("Q0.4"),
		"conveyor2_motor": read_bool("Q0.5"),
		"robot_start": read_bool("Q0.6"),
		"drain_pump": read_bool("Q0.7"),
		"vfd_speed": clampf(read_num("QW64"), 0.0, 27648.0),
		"inlet_valve": clampf(read_num("QW66"), 0.0, 27648.0)
	}

func _eval_network(net: Dictionary, dt_ms: float) -> Dictionary:
	var nodes_mon: Dictionary = {}
	var branches: Array = net.get("branches", [])
	var rlo_after_or: bool = branches.is_empty()

	for br in branches:
		var br_rlo := true
		for node in br:
			br_rlo = _eval_node(node, br_rlo, dt_ms, nodes_mon)
		if br_rlo:
			rlo_after_or = true

	var rlo := rlo_after_or
	for node in net.get("series", []):
		rlo = _eval_node(node, rlo, dt_ms, nodes_mon)

	for out_node in net.get("outputs", []):
		_eval_node(out_node, rlo, dt_ms, nodes_mon)

	return {"rlo": rlo, "nodes": nodes_mon}

func _eval_node(node: Dictionary, rlo_in: bool, dt_ms: float, mon: Dictionary) -> bool:
	var t: String = node.get("type", "NO")
	var op: String = node.get("op", "I0.0")
	var op2: String = node.get("op2", "")
	var out_op: String = node.get("out", "")
	var rlo_out := rlo_in
	var val_txt := ""

	match t:
		"NO":
			var v := read_bool(op)
			rlo_out = rlo_in and v
			val_txt = "1" if v else "0"
		"NC":
			var v := read_bool(op)
			rlo_out = rlo_in and (not v)
			val_txt = "1" if v else "0"
		"P_TRIG":
			var key := "%s_P" % node.get("id", op)
			var sig := rlo_in and read_bool(op)
			var prev := bool(edges.get(key, false))
			edges[key] = sig
			rlo_out = sig and (not prev)
			val_txt = "UP" if rlo_out else "0"
		"COIL":
			write_bool(op, rlo_in)
			rlo_out = rlo_in
			val_txt = "1" if rlo_in else "0"
		"SET":
			if rlo_in:
				write_bool(op, true)
			rlo_out = read_bool(op)
			val_txt = "S=1" if rlo_out else "0"
		"RESET":
			if rlo_in:
				write_bool(op, false)
			rlo_out = rlo_in
			val_txt = "R"
		"TON":
			var pt := maxf(0.0, float(node.get("preset", 1000.0)))
			var inst := _get_timer(op, pt)
			if rlo_in:
				inst["et_ms"] = minf(pt, float(inst["et_ms"]) + dt_ms)
				inst["q"] = float(inst["et_ms"]) >= pt
			else:
				inst["et_ms"] = 0.0
				inst["q"] = false
			inst["in_prev"] = rlo_in
			rlo_out = bool(inst["q"])
			val_txt = "%.1f/%.1fs" % [float(inst["et_ms"]) / 1000.0, pt / 1000.0]
		"TOF":
			var pt := maxf(0.0, float(node.get("preset", 1000.0)))
			var inst := _get_timer(op, pt)
			if rlo_in:
				inst["q"] = true
				inst["et_ms"] = 0.0
			elif bool(inst["q"]):
				inst["et_ms"] = minf(pt, float(inst["et_ms"]) + dt_ms)
				if float(inst["et_ms"]) >= pt:
					inst["q"] = false
			inst["in_prev"] = rlo_in
			rlo_out = bool(inst["q"])
			val_txt = "%.1f/%.1fs" % [float(inst["et_ms"]) / 1000.0, pt / 1000.0]
		"TP":
			var pt := maxf(0.0, float(node.get("preset", 800.0)))
			var inst := _get_timer(op, pt)
			if rlo_in and (not bool(inst["in_prev"])) and (not bool(inst["running"])):
				inst["running"] = true
				inst["et_ms"] = 0.0
				inst["q"] = true
			if bool(inst["running"]):
				inst["et_ms"] = minf(pt, float(inst["et_ms"]) + dt_ms)
				if float(inst["et_ms"]) >= pt:
					inst["running"] = false
					inst["q"] = false
			elif not rlo_in:
				inst["et_ms"] = 0.0
			inst["in_prev"] = rlo_in
			rlo_out = bool(inst["q"])
			val_txt = "%.1f/%.1fs" % [float(inst["et_ms"]) / 1000.0, pt / 1000.0]
		"CTU":
			var pv := int(node.get("preset", 4))
			var inst := _get_counter(op, pv)
			var rst := read_bool(op2) if op2 != "" else false
			if rst:
				inst["cv"] = 0
			elif rlo_in and (not bool(inst["cu_prev"])):
				inst["cv"] = int(inst["cv"]) + 1
			inst["cu_prev"] = rlo_in
			inst["q"] = int(inst["cv"]) >= pv
			rlo_out = bool(inst["q"])
			val_txt = "%d/%d" % [int(inst["cv"]), pv]
		"CMP_LT":
			var a := read_num(op)
			var b := read_num(op2)
			rlo_out = rlo_in and (a < b)
			val_txt = "%d<%d" % [int(a), int(b)]
		"CMP_GE":
			var a := read_num(op)
			var b := read_num(op2)
			rlo_out = rlo_in and (a >= b)
			val_txt = "%d>=%d" % [int(a), int(b)]
		"MOVE":
			var v := read_num(op)
			if rlo_in and out_op != "":
				write_num(out_op, v)
			val_txt = "%d" % int(v)
		"NORM_X":
			var mn := float(node.get("min", 0.0))
			var mx := float(node.get("max", 27648.0))
			var norm := (read_num(op) - mn) / (mx - mn) if mx != mn else 0.0
			if rlo_in and out_op != "":
				write_num(out_op, norm)
			val_txt = "%d%%" % int(norm * 100.0)
		"SCALE_X":
			var mn := float(node.get("min", 0.0))
			var mx := float(node.get("max", 27648.0))
			var sc := mn + read_num(op) * (mx - mn)
			if rlo_in and out_op != "":
				write_num(out_op, sc)
			val_txt = "%d" % int(sc)
		"PID_COMPACT":
			var sp := read_num(op)
			var pv_pct := (read_num(op2 if op2 != "" else "IW66") / 27648.0) * 100.0
			var kp := float(node.get("min", 3.5))
			var ki := float(node.get("max", 0.65))
			var key: String = node.get("id", "PID1")
			var integ := float(pid_integrals.get(key, 0.0))
			var out_pct := 0.0
			if rlo_in:
				var err := sp - pv_pct
				integ = clampf(integ + err * ki * (dt_ms / 1000.0), -40.0, 100.0)
				pid_integrals[key] = integ
				out_pct = clampf(kp * err + integ, 0.0, 100.0)
				if out_op != "":
					write_num(out_op, (out_pct / 100.0) * 27648.0)
			else:
				pid_integrals[key] = 0.0
				if out_op != "":
					write_num(out_op, 0.0)
			val_txt = "%d%%->%d%%" % [int(pv_pct), int(out_pct)]

	mon[node.get("id", op)] = {"in": rlo_in, "out": rlo_out, "val": val_txt}
	return rlo_out

# Lightweight native Siemens SCL line-by-line interpreter (IF/ELSE/END_IF, :=, TON/TP/CTU)
func _run_scl(dt_ms: float) -> void:
	scl_error = ""
	var lines := scl_code.split("\n")
	var cond_stack: Array[bool] = [true]
	for raw_line in lines:
		var line := raw_line.strip_edges()
		var cpos := line.find("//")
		if cpos >= 0:
			line = line.substr(0, cpos).strip_edges()
		if line.is_empty():
			continue
		if line.ends_with(";"):
			line = line.substr(0, line.length() - 1).strip_edges()
		var up := line.to_upper()

		if up.begins_with("IF ") and up.ends_with(" THEN"):
			var expr := line.substr(3, line.length() - 8).strip_edges()
			var active := cond_stack.back() and _eval_scl_bool(expr)
			cond_stack.append(active)
			continue
		if up == "ELSE":
			if cond_stack.size() > 1:
				var parent_ok := cond_stack[cond_stack.size() - 2]
				cond_stack[cond_stack.size() - 1] = parent_ok and (not cond_stack.back())
			continue
		if up == "END_IF":
			if cond_stack.size() > 1:
				cond_stack.pop_back()
			continue
		if not cond_stack.back():
			continue

		if line.find(":=") >= 0:
			var parts := line.split(":=", false, 1)
			var lhs := parts[0].strip_edges().replace("\"", "")
			var rhs := parts[1].strip_edges()
			if lhs.to_upper().begins_with("QW") or lhs.to_upper().begins_with("DB"):
				write_num(lhs, _eval_scl_num(rhs))
			else:
				write_bool(lhs, _eval_scl_bool(rhs))
		elif up.begins_with("TP(") or up.begins_with("TON("):
			var fn_name := "TP" if up.begins_with("TP(") else "TON"
			var inner := line.substr(fn_name.length() + 1, line.length() - fn_name.length() - 2)
			var args := inner.split(",")
			if args.size() >= 3:
				var tid := args[0].strip_edges().replace("\"", "")
				var tin := _eval_scl_bool(args[1].strip_edges())
				var tpt := args[2].strip_edges().to_float()
				var dummy := {}
				_eval_node({"id": tid, "type": fn_name, "op": tid, "preset": tpt}, tin, dt_ms, dummy)

func _eval_scl_bool(expr: String) -> bool:
	var e := expr.strip_edges()
	if e.begins_with("(") and e.ends_with(")"):
		e = e.substr(1, e.length() - 2).strip_edges()
	var or_parts := e.split(" OR ")
	if or_parts.size() > 1:
		for p in or_parts:
			if _eval_scl_bool(p):
				return true
		return false
	var and_parts := e.split(" AND ")
	if and_parts.size() > 1:
		for p in and_parts:
			if not _eval_scl_bool(p):
				return false
		return true
	if e.to_upper().begins_with("NOT "):
		return not _eval_scl_bool(e.substr(4))
	return read_bool(e.replace("\"", ""))

func _eval_scl_num(expr: String) -> float:
	var e := expr.strip_edges().replace("\"", "")
	return read_num(e)
