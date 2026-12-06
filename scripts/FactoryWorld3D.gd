extends Node3D

const ProceduralTextures = preload("res://scripts/ProceduralTextures.gd")

# Native Godot 4.3 3D Industrial Factory with real RigidBody3D physics,
# Realistic Siemens S7-1200 CPU 1214C + SINAMICS G120 + Conveyor #1/#2 + Robot Palletizer + Process Tank

var camera: Camera3D
var cam_yaw: float = 0.62
var cam_pitch: float = -0.46
var cam_dist: float = 8.4
var cam_target: Vector3 = Vector3(0.4, 1.1, 0.0)
var target_yaw: float = 0.62
var target_pitch: float = -0.46
var target_dist: float = 8.4
var target_look: Vector3 = Vector3(0.4, 1.1, 0.0)
var camera_mode: String = "walk" # "walk" (1st person) or "orbit"
var fp_pos: Vector3 = Vector3(-1.2, 1.72, 4.3)
var fp_yaw: float = -0.22
var fp_pitch: float = -0.14

# Scene groups
var conveyor_root: Node3D
var conv2_root: Node3D
var robot_root: Node3D
var exit_bin_root: Node3D
var tank_root: Node3D

# Dynamic parts & materials
var pusher_rod: Node3D
var pusher_ext: float = 0.0
var belt_mat: StandardMaterial3D
var rollers: Array[MeshInstance3D] = []
var air_particles: CPUParticles3D
var prev_pusher_cmd: bool = false
var exit_laser: MeshInstance3D
var height_laser: MeshInstance3D
var exit_led_mat: StandardMaterial3D
var height_led_mat: StandardMaterial3D

var stack_green_mat: StandardMaterial3D
var stack_amber_mat: StandardMaterial3D
var stack_red_mat: StandardMaterial3D
var stack_omni: OmniLight3D

var plc_run_mat: StandardMaterial3D
var plc_err_mat: StandardMaterial3D
var plc_in_mats: Array[StandardMaterial3D] = []
var plc_out_mats: Array[StandardMaterial3D] = []
var vfd_label: Label3D

# Robot joints
var robot_yaw: Node3D
var robot_shoulder: Node3D
var robot_elbow: Node3D
var robot_vac_mat: StandardMaterial3D
var robot_state: String = "idle"
var robot_timer: float = 0.0
var robot_box: RigidBody3D = null
var pallet_slot: int = 0

# Tank refs
var tank_liquid: MeshInstance3D
var tank_label: Label3D
var tank_valve_mat: StandardMaterial3D
var tank_pump_mat: StandardMaterial3D
var tank_level_pct: float = 28.0
var tank_stable_sec: float = 0.0

# Physics boxes
var boxes: Array[Dictionary] = [] # {body: RigidBody3D, is_reject: bool, counted: bool, on_belt2: bool, palletized: bool, age: float}
var spawn_timer: float = 0.6
var current_speed: float = 0.0
var current_speed2: float = 0.0

# Mission config & metrics
var station_type: String = "conveyor"
var spawn_rejects: bool = false
var use_analog: bool = false
var enable_robot: bool = false

var good_delivered: int = 0
var rejects_sorted: int = 0
var rejects_missed: int = 0
var boxes_palletized: int = 0
var current_speed_pct: int = 0

var mat_good_box: StandardMaterial3D
var mat_reject_box: StandardMaterial3D

func _ready() -> void:
	_setup_environment_and_camera()
	_build_factory_hall()
	_build_conveyor_and_sensors()
	_build_control_cabinet_s71200()
	_build_robot_and_conv2()
	_build_tank_station()

	mat_good_box = _make_mat(Color(1, 1, 1), 0.05, 0.78)
	mat_good_box.albedo_texture = ProceduralTextures.create_box_texture(false)
	mat_reject_box = _make_mat(Color(1, 1, 1), 0.25, 0.38)
	mat_reject_box.albedo_texture = ProceduralTextures.create_box_texture(true)

func _make_mat(col: Color, met: float = 0.2, rough: float = 0.5, emit_col: Color = Color.BLACK, emit_e: float = 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = col
	m.metallic = met
	m.roughness = rough
	if emit_e > 0.0:
		m.emission_enabled = true
		m.emission = emit_col
		m.emission_energy_multiplier = emit_e
	return m

func _add_box(parent: Node3D, sz: Vector3, pos: Vector3, mat: Material, with_collider: bool = false) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = sz
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	parent.add_child(mi)
	if with_collider:
		var sb := StaticBody3D.new()
		sb.position = pos
		var cs := CollisionShape3D.new()
		var shape := BoxShape3D.new()
		shape.size = sz
		cs.shape = shape
		sb.add_child(cs)
		parent.add_child(sb)
	return mi

func _add_cyl(parent: Node3D, r: float, h: float, pos: Vector3, mat: Material, rot_deg: Vector3 = Vector3.ZERO) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := CylinderMesh.new()
	mesh.top_radius = r
	mesh.bottom_radius = r
	mesh.height = h
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	mi.rotation_degrees = rot_deg
	parent.add_child(mi)
	return mi

func _setup_environment_and_camera() -> void:
	var we := WorldEnvironment.new()
	var env := Environment.new()
	var sky := Sky.new()
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.05, 0.08, 0.14)
	sky_mat.sky_horizon_color = Color(0.14, 0.20, 0.30)
	sky_mat.ground_bottom_color = Color(0.03, 0.05, 0.08)
	sky_mat.ground_horizon_color = Color(0.10, 0.14, 0.20)
	sky.sky_material = sky_mat
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = 0.85
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.glow_enabled = true
	env.glow_intensity = 0.6
	env.glow_bloom = 0.25
	env.glow_hdr_threshold = 0.9
	we.environment = env
	add_child(we)

	var sun := DirectionalLight3D.new()
	sun.light_energy = 1.65
	sun.light_color = Color(1.0, 0.97, 0.92)
	sun.shadow_enabled = true
	add_child(sun)
	sun.look_at_from_position(Vector3(6, 10, 6), Vector3.ZERO, Vector3.UP)

	var rim := DirectionalLight3D.new()
	rim.light_color = Color(0.25, 0.72, 1.0)
	rim.light_energy = 0.75
	add_child(rim)
	rim.look_at_from_position(Vector3(-6, 5, -5), Vector3.ZERO, Vector3.UP)

	camera = Camera3D.new()
	camera.fov = 46.0
	camera.near = 0.1
	camera.far = 80.0
	add_child(camera)
	_update_camera_transform()

func _build_factory_hall() -> void:
	var floor_mat := _make_mat(Color(1, 1, 1), 0.22, 0.38)
	floor_mat.albedo_texture = ProceduralTextures.create_factory_floor_texture()
	floor_mat.uv1_scale = Vector3(14, 14, 1)
	_add_box(self, Vector3(30, 0.2, 30), Vector3(0, -0.1, 0), floor_mat, true)

	var wall_mat := _make_mat(Color(0.07, 0.10, 0.16), 0.15, 0.8)
	_add_box(self, Vector3(18, 6.0, 0.2), Vector3(1.0, 3.0, -4.5), wall_mat)

	var sign_lbl := Label3D.new()
	sign_lbl.text = "SECTOR A-12 // SIMATIC S7-1200 AUTOMATION CELL"
	sign_lbl.font_size = 42
	sign_lbl.modulate = Color(0.0, 0.82, 0.78)
	sign_lbl.position = Vector3(1.0, 3.6, -4.35)
	add_child(sign_lbl)

	var steel := _make_mat(Color(0.14, 0.18, 0.25), 0.7, 0.35)
	var led_mat := _make_mat(Color(0.85, 0.95, 1.0), 0.0, 0.2, Color(0.7, 0.9, 1.0), 2.4)
	for cx in [-6.0, 8.0]:
		for cz in [-4.2, 4.6]:
			_add_box(self, Vector3(0.32, 6.0, 0.32), Vector3(cx, 3.0, cz), steel)
	for bx in [-2.8, 3.4]:
		_add_box(self, Vector3(0.35, 0.08, 1.8), Vector3(bx, 5.4, 0), led_mat)

func _build_conveyor_and_sensors() -> void:
	conveyor_root = Node3D.new()
	add_child(conveyor_root)

	var alu := _make_mat(Color(0.76, 0.81, 0.86), 0.85, 0.25)
	var dark_steel := _make_mat(Color(0.13, 0.17, 0.24), 0.65, 0.38)
	belt_mat = _make_mat(Color(1, 1, 1), 0.12, 0.72)
	belt_mat.albedo_texture = ProceduralTextures.create_conveyor_belt_texture()
	belt_mat.uv1_scale = Vector3(1.0, 6.0, 1.0)
	var siemens_teal := _make_mat(Color(0.0, 0.60, 0.60), 0.45, 0.32)

	# Conveyor #1 belt surface (with physics collider!)
	_add_box(conveyor_root, Vector3(8.4, 0.1, 1.12), Vector3(0, 0.95, 0), belt_mat, true)
	# Side aluminum frame rails
	_add_box(conveyor_root, Vector3(8.6, 0.2, 0.08), Vector3(0, 0.98, 0.62), alu)
	_add_box(conveyor_root, Vector3(8.6, 0.2, 0.08), Vector3(0, 0.98, -0.62), alu)

	# Steel legs
	for lx in [-3.6, -1.2, 1.2, 3.6]:
		for lz in [-0.58, 0.58]:
			_add_box(conveyor_root, Vector3(0.09, 0.92, 0.09), Vector3(lx, 0.46, lz), dark_steel)

	# 3-phase Siemens drive motor + cooling fins
	_add_cyl(conveyor_root, 0.18, 0.48, Vector3(-3.9, 0.86, -0.95), siemens_teal, Vector3(90, 0, 0))
	_add_box(conveyor_root, Vector3(0.28, 0.28, 0.26), Vector3(-3.9, 0.86, -0.62), dark_steel)

	# Exit Photoelectric Sensor (I0.3) at x = 2.6
	for pz in [-0.74, 0.74]:
		_add_box(conveyor_root, Vector3(0.06, 1.35, 0.06), Vector3(2.6, 0.675, pz), alu)
	exit_led_mat = _make_mat(Color(0.95, 0.62, 0.05), 0.2, 0.3, Color(1.0, 0.65, 0.0), 0.2)
	_add_cyl(conveyor_root, 0.04, 0.06, Vector3(2.6, 1.38, -0.74), exit_led_mat)
	exit_laser = _add_cyl(
		conveyor_root, 0.014, 1.36, Vector3(2.6, 1.22, 0),
		_make_mat(Color(1, 0.15, 0.15), 0.0, 0.2, Color(1, 0.1, 0.1), 3.0),
		Vector3(90, 0, 0)
	)

	# Height Sensor Gantry (I0.4) at x = -0.35
	for pz in [-0.78, 0.78]:
		_add_box(conveyor_root, Vector3(0.08, 1.95, 0.08), Vector3(-0.35, 0.975, pz), alu)
	_add_box(conveyor_root, Vector3(0.08, 0.08, 1.64), Vector3(-0.35, 1.92, 0), alu)
	height_led_mat = _make_mat(Color(0.22, 0.74, 0.97), 0.2, 0.3, Color(0.22, 0.74, 0.97), 0.2)
	_add_cyl(conveyor_root, 0.045, 0.06, Vector3(-0.35, 1.98, 0), height_led_mat)
	height_laser = _add_cyl(
		conveyor_root, 0.014, 1.48, Vector3(-0.35, 1.64, 0),
		_make_mat(Color(0.2, 0.75, 1.0), 0.0, 0.2, Color(0.2, 0.75, 1.0), 3.0),
		Vector3(90, 0, 0)
	)

	# Pneumatic Pusher Cylinder (Q0.2) at x = 0.05
	_add_box(conveyor_root, Vector3(0.26, 0.26, 0.95), Vector3(0.05, 1.24, -1.24), dark_steel)
	_add_box(conveyor_root, Vector3(0.16, 1.15, 0.16), Vector3(0.05, 0.575, -1.24), alu)
	pusher_rod = Node3D.new()
	pusher_rod.position = Vector3(0.05, 1.24, -0.72)
	conveyor_root.add_child(pusher_rod)
	var chrome := _make_mat(Color(0.95, 0.97, 1.0), 0.95, 0.12)
	_add_cyl(pusher_rod, 0.04, 1.1, Vector3(0, 0, -0.5), chrome, Vector3(90, 0, 0))
	var haz_mat := _make_mat(Color(1, 1, 1), 0.2, 0.4)
	haz_mat.albedo_texture = ProceduralTextures.create_hazard_texture()
	_add_box(pusher_rod, Vector3(0.56, 0.32, 0.07), Vector3(0, 0, 0.06), haz_mat)

	# Spinning stainless steel end rollers
	for rx in [-4.2, 4.2]:
		rollers.append(_add_cyl(conveyor_root, 0.11, 1.16, Vector3(rx, 0.93, 0), chrome, Vector3(90, 0, 0)))

	# Transparent polycarbonate safety hood over sorting zone
	var hood_mat := _make_mat(Color(0.75, 0.92, 1.0, 0.22), 0.08, 0.08)
	hood_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_add_box(conveyor_root, Vector3(1.1, 0.03, 1.5), Vector3(0.05, 1.92, 0), hood_mat)

	# Native CPUParticles3D compressed-air burst on pneumatic pusher
	air_particles = CPUParticles3D.new()
	air_particles.position = Vector3(0.05, 1.32, -1.08)
	air_particles.emitting = false
	air_particles.one_shot = true
	air_particles.amount = 18
	air_particles.lifetime = 0.45
	air_particles.explosiveness = 0.9
	air_particles.initial_velocity_min = 0.8
	air_particles.initial_velocity_max = 2.0
	air_particles.direction = Vector3(0, 1, 0.4)
	air_particles.spread = 45.0
	var p_mesh := SphereMesh.new()
	p_mesh.radius = 0.045
	p_mesh.height = 0.09
	var p_mat := _make_mat(Color(0.88, 0.96, 1.0, 0.55), 0.0, 0.5)
	p_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	p_mesh.material = p_mat
	air_particles.mesh = p_mesh
	conveyor_root.add_child(air_particles)

	# Reject Chute + Side Bin
	var chute := _add_box(conveyor_root, Vector3(0.95, 0.06, 1.2), Vector3(0.05, 0.74, 1.2), alu, true)
	chute.rotation_degrees = Vector3(18, 0, 0)
	var rbin_mat := _make_mat(Color(0.32, 0.11, 0.14), 0.35, 0.5)
	_add_box(conveyor_root, Vector3(1.4, 0.08, 1.2), Vector3(0.05, 0.04, 2.15), rbin_mat, true)

	# Stack Light Tower (Q0.1 Green, Q0.3 Amber, Q0.4 Red)
	_add_cyl(conveyor_root, 0.032, 2.2, Vector3(3.55, 1.1, -0.82), alu)
	stack_green_mat = _make_mat(Color(0.1, 0.65, 0.28), 0.1, 0.2, Color(0.13, 0.85, 0.36), 0.1)
	stack_amber_mat = _make_mat(Color(0.85, 0.52, 0.05), 0.1, 0.2, Color(0.98, 0.62, 0.05), 0.1)
	stack_red_mat = _make_mat(Color(0.85, 0.14, 0.14), 0.1, 0.2, Color(1.0, 0.15, 0.15), 0.1)
	_add_cyl(conveyor_root, 0.095, 0.18, Vector3(3.55, 2.24, -0.82), stack_green_mat)
	_add_cyl(conveyor_root, 0.095, 0.18, Vector3(3.55, 2.44, -0.82), stack_amber_mat)
	_add_cyl(conveyor_root, 0.095, 0.18, Vector3(3.55, 2.64, -0.82), stack_red_mat)
	stack_omni = OmniLight3D.new()
	stack_omni.position = Vector3(3.55, 2.5, -0.82)
	stack_omni.omni_range = 5.5
	stack_omni.light_energy = 0.0
	conveyor_root.add_child(stack_omni)

	# Exit Delivery Bin (hidden when Robot Line is active)
	exit_bin_root = Node3D.new()
	add_child(exit_bin_root)
	var teal_wall := _make_mat(Color(0.06, 0.46, 0.43), 0.4, 0.45)
	_add_box(exit_bin_root, Vector3(1.6, 0.1, 1.6), Vector3(5.05, 0.05, 0), dark_steel, true)
	_add_box(exit_bin_root, Vector3(1.6, 0.6, 0.08), Vector3(5.05, 0.35, 0.76), teal_wall, true)
	_add_box(exit_bin_root, Vector3(1.6, 0.6, 0.08), Vector3(5.05, 0.35, -0.76), teal_wall, true)
	_add_box(exit_bin_root, Vector3(0.08, 0.6, 1.6), Vector3(5.81, 0.35, 0), teal_wall, true)

func _build_control_cabinet_s71200() -> void:
	var cab := Node3D.new()
	cab.position = Vector3(-2.35, 0, 1.95)
	cab.rotation_degrees = Vector3(0, 14, 0)
	add_child(cab)

	var slate := _make_mat(Color(0.20, 0.25, 0.33), 0.45, 0.45)
	var dark := _make_mat(Color(0.11, 0.15, 0.22), 0.5, 0.4)
	var grey_plc := _make_mat(Color(0.62, 0.66, 0.70), 0.2, 0.45)
	var siemens := _make_mat(Color(0.0, 0.62, 0.60), 0.25, 0.35)
	var term_green := _make_mat(Color(0.09, 0.52, 0.24), 0.15, 0.55)

	_add_box(cab, Vector3(1.5, 1.12, 0.44), Vector3(0, 0.56, 0), slate)
	_add_box(cab, Vector3(1.58, 0.82, 0.05), Vector3(0, 1.5, -0.06), dark)
	# Blue slotted cable ducts
	var duct := _make_mat(Color(0.11, 0.30, 0.85), 0.15, 0.55)
	_add_box(cab, Vector3(1.48, 0.06, 0.06), Vector3(0, 1.82, 0.02), duct)
	_add_box(cab, Vector3(1.48, 0.06, 0.06), Vector3(0, 1.18, 0.02), duct)

	# Realistic Siemens SIMATIC S7-1200 CPU 1214C DC/DC/DC
	var px := -0.28
	_add_box(cab, Vector3(0.58, 0.44, 0.18), Vector3(px, 1.5, 0.08), grey_plc)
	_add_box(cab, Vector3(0.52, 0.30, 0.02), Vector3(px, 1.5, 0.175), dark)
	_add_box(cab, Vector3(0.52, 0.05, 0.025), Vector3(px, 1.63, 0.178), siemens)
	# Top & bottom green screw terminal strips
	_add_box(cab, Vector3(0.46, 0.045, 0.04), Vector3(px, 1.685, 0.165), term_green)
	_add_box(cab, Vector3(0.46, 0.045, 0.04), Vector3(px, 1.315, 0.165), term_green)

	var lbl := Label3D.new()
	lbl.text = "SIEMENS  S7-1200\nCPU 1214C DC/DC/DC"
	lbl.font_size = 18
	lbl.pixel_size = 0.0022
	lbl.position = Vector3(px, 1.59, 0.195)
	cab.add_child(lbl)

	plc_run_mat = _make_mat(Color(0.95, 0.62, 0.05), 0.1, 0.2, Color(0.98, 0.65, 0.05), 2.2)
	plc_err_mat = _make_mat(Color(0.3, 0.05, 0.05), 0.1, 0.2, Color(1.0, 0.1, 0.1), 0.0)
	_add_box(cab, Vector3(0.032, 0.02, 0.015), Vector3(px - 0.19, 1.53, 0.19), plc_run_mat)
	_add_box(cab, Vector3(0.032, 0.02, 0.015), Vector3(px - 0.13, 1.53, 0.19), plc_err_mat)

	for i in range(8):
		var im := _make_mat(Color(0.05, 0.25, 0.12), 0.1, 0.2, Color(0.13, 0.9, 0.35), 0.0)
		plc_in_mats.append(im)
		_add_box(cab, Vector3(0.022, 0.016, 0.015), Vector3(px - 0.17 + i * 0.048, 1.48, 0.19), im)

		var om := _make_mat(Color(0.05, 0.25, 0.12), 0.1, 0.2, Color(0.13, 0.9, 0.35), 0.0)
		plc_out_mats.append(om)
		_add_box(cab, Vector3(0.022, 0.016, 0.015), Vector3(px - 0.17 + i * 0.048, 1.41, 0.19), om)

	# Adjacent SM 1234 Analog Module
	_add_box(cab, Vector3(0.16, 0.44, 0.17), Vector3(0.12, 1.5, 0.075), grey_plc)
	_add_box(cab, Vector3(0.13, 0.045, 0.02), Vector3(0.12, 1.63, 0.165), siemens)

	# SINAMICS G120 Frequency Inverter with live Label3D Hz readout!
	_add_box(cab, Vector3(0.32, 0.46, 0.18), Vector3(0.42, 1.5, 0.08), slate)
	_add_box(cab, Vector3(0.24, 0.16, 0.02), Vector3(0.42, 1.56, 0.175), dark)
	vfd_label = Label3D.new()
	vfd_label.text = "G120\n0.0 Hz"
	vfd_label.font_size = 24
	vfd_label.pixel_size = 0.0024
	vfd_label.modulate = Color(0.15, 0.95, 0.45)
	vfd_label.position = Vector3(0.42, 1.56, 0.19)
	cab.add_child(vfd_label)

	# SITOP PSU100S 24V DC + green 24V OK LED
	_add_box(cab, Vector3(0.16, 0.36, 0.16), Vector3(0.68, 1.5, 0.07), _make_mat(Color(0.62, 0.68, 0.74), 0.78, 0.25))
	_add_box(cab, Vector3(0.028, 0.028, 0.02), Vector3(0.68, 1.62, 0.155), _make_mat(Color(0.15, 0.9, 0.35), 0.1, 0.2, Color(0.15, 0.95, 0.35), 2.5))

	# 3 Miniature Circuit Breakers (MCBs) on left of DIN rail
	for bi in range(3):
		var bx := -0.68 + bi * 0.045
		_add_box(cab, Vector3(0.036, 0.22, 0.14), Vector3(bx, 1.5, 0.06), _make_mat(Color(0.88, 0.9, 0.93), 0.1, 0.45))
		_add_box(cab, Vector3(0.024, 0.035, 0.04), Vector3(bx, 1.52, 0.14), _make_mat(Color(0.9, 0.15, 0.15) if bi == 0 else Color(0.15, 0.38, 0.9), 0.1, 0.35))

func _build_robot_and_conv2() -> void:
	conv2_root = Node3D.new()
	conv2_root.visible = false
	add_child(conv2_root)

	var alu := _make_mat(Color(0.76, 0.81, 0.86), 0.85, 0.25)
	var belt_mat := _make_mat(Color(0.11, 0.13, 0.16), 0.1, 0.78)
	_add_box(conv2_root, Vector3(1.12, 0.1, 3.0), Vector3(4.9, 0.92, 0.9), belt_mat, true)
	_add_box(conv2_root, Vector3(0.08, 0.18, 3.1), Vector3(4.3, 0.96, 0.9), alu)
	_add_box(conv2_root, Vector3(0.08, 0.18, 3.1), Vector3(5.5, 0.96, 0.9), alu)

	robot_root = Node3D.new()
	robot_root.visible = false
	add_child(robot_root)

	var kuka := _make_mat(Color(0.96, 0.45, 0.08), 0.38, 0.3)
	var joint := _make_mat(Color(0.10, 0.12, 0.16), 0.75, 0.28)
	_add_cyl(robot_root, 0.4, 0.9, Vector3(6.3, 0.45, 1.15), joint)

	robot_yaw = Node3D.new()
	robot_yaw.position = Vector3(6.3, 0.92, 1.15)
	robot_root.add_child(robot_yaw)
	_add_cyl(robot_yaw, 0.32, 0.34, Vector3(0, 0.17, 0), kuka)

	robot_shoulder = Node3D.new()
	robot_shoulder.position = Vector3(0, 0.34, 0)
	robot_yaw.add_child(robot_shoulder)
	_add_box(robot_shoulder, Vector3(0.22, 1.35, 0.22), Vector3(0, 0.65, 0), kuka)

	robot_elbow = Node3D.new()
	robot_elbow.position = Vector3(0, 1.32, 0)
	robot_shoulder.add_child(robot_elbow)
	_add_box(robot_elbow, Vector3(1.35, 0.18, 0.18), Vector3(-0.65, 0, 0), kuka)
	robot_vac_mat = _make_mat(Color(0.18, 0.85, 0.75), 0.2, 0.2, Color(0.18, 0.95, 0.85), 0.3)
	_add_cyl(robot_elbow, 0.22, 0.08, Vector3(-1.32, -0.32, 0), robot_vac_mat)

	# Euro Pallet
	var wood := _make_mat(Color(0.62, 0.42, 0.12), 0.05, 0.85)
	_add_box(robot_root, Vector3(1.5, 0.14, 1.5), Vector3(6.9, 0.07, -0.6), wood, true)

func _build_tank_station() -> void:
	tank_root = Node3D.new()
	tank_root.position = Vector3(0.4, 0, 0)
	tank_root.visible = false
	add_child(tank_root)

	var steel := _make_mat(Color(0.78, 0.82, 0.86), 0.85, 0.22)
	var dark := _make_mat(Color(0.13, 0.17, 0.24), 0.7, 0.35)
	var glass := _make_mat(Color(0.85, 0.95, 1.0, 0.26), 0.1, 0.08)
	glass.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA

	_add_cyl(tank_root, 1.08, 0.1, Vector3(0, 0.82, 0), steel)
	_add_cyl(tank_root, 1.08, 0.1, Vector3(0, 3.12, 0), steel)
	_add_cyl(tank_root, 0.96, 2.22, Vector3(0, 1.97, 0), glass)
	for lx in [-0.72, 0.72]:
		for lz in [-0.72, 0.72]:
			_add_cyl(tank_root, 0.06, 0.82, Vector3(lx, 0.41, lz), dark)

	var liq_mat := _make_mat(Color(0.05, 0.72, 0.85, 0.82), 0.1, 0.15, Color(0.05, 0.65, 0.85), 0.45)
	liq_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	tank_liquid = _add_cyl(tank_root, 0.90, 2.1, Vector3(0, 1.93, 0), liq_mat)

	tank_label = Label3D.new()
	tank_label.text = "IW66: 28%"
	tank_label.font_size = 44
	tank_label.modulate = Color(0.22, 0.92, 0.98)
	tank_label.position = Vector3(0, 3.48, 0.2)
	tank_root.add_child(tank_label)

	tank_valve_mat = _make_mat(Color(0.15, 0.42, 0.92), 0.3, 0.3, Color(0.15, 0.9, 0.35), 0.2)
	_add_box(tank_root, Vector3(0.36, 0.42, 0.3), Vector3(-1.55, 2.8, 0), tank_valve_mat)

	tank_pump_mat = _make_mat(Color(0.0, 0.62, 0.60), 0.4, 0.3, Color(0.15, 0.9, 0.35), 0.1)
	_add_cyl(tank_root, 0.26, 0.4, Vector3(1.85, 0.45, 0), tank_pump_mat, Vector3(0, 0, 90))

func configure_mission(m: Dictionary) -> void:
	station_type = m.get("station", "conveyor")
	spawn_rejects = bool(m.get("spawn_rejects", false))
	use_analog = bool(m.get("use_analog", false))
	enable_robot = bool(m.get("enable_robot", false))

	var is_tank := (station_type == "tank")
	conveyor_root.visible = not is_tank
	exit_bin_root.visible = (not is_tank) and (not enable_robot)
	conv2_root.visible = (not is_tank) and enable_robot
	robot_root.visible = (not is_tank) and enable_robot
	tank_root.visible = is_tank
	reset_simulation()

func reset_simulation() -> void:
	for b in boxes:
		var body: RigidBody3D = b["body"]
		if is_instance_valid(body):
			body.queue_free()
	boxes.clear()
	spawn_timer = 0.6
	current_speed = 0.0
	current_speed2 = 0.0
	pusher_ext = 0.0
	tank_level_pct = 28.0
	tank_stable_sec = 0.0
	robot_state = "idle"
	robot_box = null
	pallet_slot = 0
	good_delivered = 0
	rejects_sorted = 0
	rejects_missed = 0
	boxes_palletized = 0

func set_camera_mode(m: String) -> void:
	camera_mode = m
	_update_camera_transform()

func move_first_person(joy: Vector2, delta: float) -> void:
	if camera_mode != "walk" or joy.length() < 0.05:
		return
	var fwd := Vector3(-sin(fp_yaw), 0.0, -cos(fp_yaw))
	var right := Vector3(cos(fp_yaw), 0.0, -sin(fp_yaw))
	var move_dir := (right * joy.x - fwd * joy.y)
	fp_pos += move_dir * delta * 3.8
	fp_pos.x = clampf(fp_pos.x, -5.6, 7.6)
	fp_pos.z = clampf(fp_pos.z, -3.9, 4.7)
	fp_pos.y = 1.72

func set_camera_preset(preset: String) -> void:
	match preset:
		"overview":
			target_yaw = 0.62
			target_pitch = -0.46
			target_dist = 8.4
			target_look = Vector3(0.4, 1.1, 0.0)
			fp_pos = Vector3(-0.8, 1.72, 4.4)
			fp_yaw = -0.18
			fp_pitch = -0.16
		"conveyor":
			target_yaw = 0.15
			target_pitch = -0.42
			target_dist = 6.2
			target_look = Vector3(0.2, 1.0, 0.0)
			fp_pos = Vector3(1.2, 1.68, 2.75)
			fp_yaw = 0.18
			fp_pitch = -0.22
		"plc":
			target_yaw = 0.22
			target_pitch = -0.22
			target_dist = 2.6
			target_look = Vector3(-2.15, 1.48, 1.95)
			fp_pos = Vector3(-2.05, 1.56, 3.35)
			fp_yaw = 0.16
			fp_pitch = -0.06
		"robot":
			target_yaw = 0.85
			target_pitch = -0.48
			target_dist = 5.4
			target_look = Vector3(5.6, 1.2, 0.5)
			fp_pos = Vector3(6.8, 1.75, 3.6)
			fp_yaw = 0.42
			fp_pitch = -0.18

func orbit_drag(delta_px: Vector2) -> void:
	if camera_mode == "walk":
		fp_yaw -= delta_px.x * 0.0055
		fp_pitch = clampf(fp_pitch - delta_px.y * 0.0045, -0.95, 0.75)
	else:
		target_yaw -= delta_px.x * 0.007
		target_pitch = clampf(target_pitch - delta_px.y * 0.006, -1.35, -0.08)

func zoom_step(delta_dist: float) -> void:
	target_dist = clampf(target_dist + delta_dist, 2.0, 16.0)

func _update_camera_transform() -> void:
	if camera_mode == "walk":
		camera.position = fp_pos
		camera.rotation = Vector3(fp_pitch, fp_yaw, 0.0)
	else:
		var offset := Vector3(
			sin(cam_yaw) * cos(cam_pitch) * cam_dist,
			-sin(cam_pitch) * cam_dist,
			cos(cam_yaw) * cos(cam_pitch) * cam_dist
		)
		camera.look_at_from_position(cam_target + offset, cam_target, Vector3.UP)

func _spawn_box() -> void:
	for b in boxes:
		var body: RigidBody3D = b["body"]
		if is_instance_valid(body) and body.position.x < -2.6 and body.position.y > 0.8:
			return
	var is_rej := spawn_rejects and (randf() < 0.42)
	var sz := Vector3(0.56, 0.78, 0.56) if is_rej else Vector3(0.52, 0.44, 0.52)

	var rb := RigidBody3D.new()
	rb.mass = 1.5
	rb.position = Vector3(-3.8, 1.02 + sz.y * 0.5, randf_range(-0.08, 0.08))
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = sz
	mi.mesh = bm
	mi.material_override = mat_reject_box if is_rej else mat_good_box
	rb.add_child(mi)
	var cs := CollisionShape3D.new()
	var sh := BoxShape3D.new()
	sh.size = sz
	cs.shape = sh
	rb.add_child(cs)
	add_child(rb)

	boxes.append({"body": rb, "is_reject": is_rej, "counted": false, "on_belt2": false, "palletized": false, "age": 0.0})

func step_world(delta: float, plc_mode: String, out: Dictionary, panel: Dictionary) -> Dictionary:
	# Smooth camera interpolation
	cam_yaw = lerpf(cam_yaw, target_yaw, minf(1.0, delta * 8.0))
	cam_pitch = lerpf(cam_pitch, target_pitch, minf(1.0, delta * 8.0))
	cam_dist = lerpf(cam_dist, target_dist, minf(1.0, delta * 8.0))
	cam_target = cam_target.lerp(target_look, minf(1.0, delta * 8.0))
	_update_camera_transform()

	# Target belt speeds
	var tgt_spd := 0.0
	if bool(out["conveyor_motor"]):
		if use_analog or float(out["vfd_speed"]) > 0.0:
			tgt_spd = clampf(float(out["vfd_speed"]) / 27648.0, 0.0, 1.0) * 2.2
		else:
			tgt_spd = 1.5
	current_speed = move_toward(current_speed, tgt_spd, delta * 5.0)
	current_speed_pct = int(round((current_speed / 2.2) * 100.0))
	current_speed2 = move_toward(current_speed2, 1.5 if bool(out["conveyor2_motor"]) else 0.0, delta * 6.0)

	# Update VFD 3D OLED text
	var hz := (current_speed / 2.2) * 50.0
	vfd_label.text = "G120\n%.1f Hz" % hz

	# Scroll conveyor belt chevron texture & spin steel rollers
	if current_speed > 0.01:
		belt_mat.uv1_offset.y -= current_speed * delta * 0.7
		for r in rollers:
			r.rotation.z -= current_speed * delta * 8.0

	# Pusher motion + compressed-air particle burst
	var p_cmd := bool(out["pusher_extend"])
	if p_cmd and (not prev_pusher_cmd) and station_type == "conveyor":
		air_particles.restart()
		air_particles.emitting = true
	prev_pusher_cmd = p_cmd
	pusher_ext = move_toward(pusher_ext, 1.0 if p_cmd else 0.0, delta * 6.0)
	pusher_rod.position.z = -0.72 + pusher_ext * 1.16

	# Spawn boxes
	if station_type == "conveyor" and current_speed > 0.15:
		spawn_timer -= delta
		if spawn_timer <= 0.0:
			_spawn_box()
			spawn_timer = 2.7

	var photo_hit := false
	var height_hit := false
	var pickup_box: RigidBody3D = null

	for i in range(boxes.size() - 1, -1, -1):
		var b: Dictionary = boxes[i]
		var rb: RigidBody3D = b["body"]
		if not is_instance_valid(rb):
			boxes.remove_at(i)
			continue
		if bool(b["palletized"]):
			continue

		var p := rb.position
		# On Conveyor #1
		if p.x >= -4.2 and p.x <= 4.25 and p.y >= 0.95 and absf(p.z) < 0.7:
			rb.linear_velocity.x = move_toward(rb.linear_velocity.x, current_speed, delta * 14.0)
			if absf(p.x - 2.6) < 0.35:
				photo_hit = true
			if absf(p.x + 0.35) < 0.35 and bool(b["is_reject"]):
				height_hit = true
			if pusher_ext > 0.32 and absf(p.x - 0.05) < 0.45 and p.z < 0.55:
				rb.apply_central_impulse(Vector3(0.0, 0.8, 5.5) * delta * 12.0)
				if not bool(b["counted"]):
					b["counted"] = true
					if bool(b["is_reject"]):
						rejects_sorted += 1

		# Transfer to Conveyor #2 if robot line enabled
		elif enable_robot and p.x > 4.25 and p.x < 5.6 and p.y >= 0.9 and p.z >= -0.6 and p.z <= 2.3:
			if p.z < 2.0:
				rb.linear_velocity.z = move_toward(rb.linear_velocity.z, current_speed2, delta * 12.0)
			else:
				rb.linear_velocity.z = 0.0
				pickup_box = rb

		# Count delivered boxes in Exit Bin
		if (not enable_robot) and p.x > 4.35 and p.y < 0.7 and (not bool(b["counted"])):
			b["counted"] = true
			if bool(b["is_reject"]):
				rejects_missed += 1
			else:
				good_delivered += 1

		if p.y < 0.55:
			b["age"] = float(b["age"]) + delta
			if float(b["age"]) > 4.5:
				rb.queue_free()
				boxes.remove_at(i)

	# Robot Palletizer Cycle
	var robot_busy := false
	if enable_robot:
		robot_busy = _step_robot(delta, bool(out["robot_start"]), pickup_box)

	# Process Tank Physics (Level 6)
	if station_type == "tank":
		var valve := clampf(float(out["inlet_valve"]) / 27648.0, 0.0, 1.0)
		var inflow := valve * 26.0
		var outflow := 14.5 if bool(out["drain_pump"]) else 0.8
		tank_level_pct = clampf(tank_level_pct + (inflow - outflow) * delta, 2.0, 98.0)
		if tank_level_pct >= 60.0 and tank_level_pct <= 70.0 and bool(out["drain_pump"]):
			tank_stable_sec += delta
		else:
			tank_stable_sec = maxf(0.0, tank_stable_sec - delta * 0.5)
		var norm := tank_level_pct / 100.0
		tank_liquid.scale.y = maxf(0.03, norm)
		tank_liquid.position.y = 0.88 + (2.1 * tank_liquid.scale.y) * 0.5
		tank_label.text = "IW66: %d%%" % int(round(tank_level_pct))
		tank_valve_mat.emission_energy_multiplier = 2.6 if valve > 0.05 else 0.15
		tank_pump_mat.emission_energy_multiplier = 2.6 if bool(out["drain_pump"]) else 0.1

	# Visual LEDs & Stack Light
	exit_led_mat.emission_energy_multiplier = 3.0 if photo_hit else 0.2
	height_led_mat.emission_energy_multiplier = 3.0 if height_hit else 0.2
	stack_green_mat.emission_energy_multiplier = 2.8 if bool(out["lamp_run"]) else 0.1
	stack_amber_mat.emission_energy_multiplier = 2.8 if bool(out["lamp_ready"]) else 0.1
	stack_red_mat.emission_energy_multiplier = 3.2 if bool(out["lamp_fault"]) else 0.1
	stack_omni.light_energy = 1.8 if (bool(out["lamp_run"]) or bool(out["lamp_ready"]) or bool(out["lamp_fault"])) else 0.0

	if plc_mode == "RUN":
		plc_run_mat.albedo_color = Color(0.13, 0.85, 0.35)
		plc_run_mat.emission = Color(0.13, 0.95, 0.35)
	else:
		plc_run_mat.albedo_color = Color(0.95, 0.62, 0.05)
		plc_run_mat.emission = Color(0.98, 0.65, 0.05)
	plc_err_mat.emission_energy_multiplier = 3.0 if bool(out["lamp_fault"]) else 0.0

	var in_arr := [
		bool(panel["start_btn"]), bool(panel["stop_btn"]), bool(panel["estop_nc"]),
		photo_hit, height_hit, bool(panel["reset_btn"]), pickup_box != null, robot_busy
	]
	for i in range(8):
		plc_in_mats[i].emission_energy_multiplier = 2.8 if in_arr[i] else 0.0

	var out_arr := [
		bool(out["conveyor_motor"]), bool(out["lamp_run"]), bool(out["pusher_extend"]),
		bool(out["lamp_ready"]), bool(out["lamp_fault"]), bool(out["conveyor2_motor"]),
		bool(out["robot_start"]), bool(out["drain_pump"])
	]
	for i in range(8):
		plc_out_mats[i].emission_energy_multiplier = 2.8 if out_arr[i] else 0.0

	return {
		"start_btn": bool(panel["start_btn"]),
		"stop_btn": bool(panel["stop_btn"]),
		"estop_nc": bool(panel["estop_nc"]),
		"photo_sensor": photo_hit,
		"height_sensor": height_hit,
		"reset_btn": bool(panel["reset_btn"]),
		"robot_zone": pickup_box != null,
		"robot_busy": robot_busy,
		"speed_pot": float(panel["speed_pot"]),
		"tank_level": (tank_level_pct / 100.0) * 27648.0
	}

func _step_robot(delta: float, start_cmd: bool, pickup_box: RigidBody3D) -> bool:
	if robot_state == "idle":
		robot_yaw.rotation.y = lerpf(robot_yaw.rotation.y, 0.55, delta * 4.0)
		robot_shoulder.rotation.z = lerpf(robot_shoulder.rotation.z, 0.15, delta * 4.0)
		robot_vac_mat.emission_energy_multiplier = 0.2
		if start_cmd and pickup_box != null:
			robot_box = pickup_box
			robot_box.freeze = true
			robot_state = "lift"
			robot_timer = 0.0
		return false

	robot_timer += delta
	if robot_state == "lift":
		robot_vac_mat.emission_energy_multiplier = 3.2
		if is_instance_valid(robot_box):
			robot_box.position = robot_box.position.lerp(Vector3(5.2, 2.2, 1.5), delta * 6.0)
		if robot_timer > 0.55:
			robot_state = "place"
			robot_timer = 0.0
	elif robot_state == "place":
		robot_yaw.rotation.y = lerpf(robot_yaw.rotation.y, -1.35, delta * 5.0)
		var slot := pallet_slot % 8
		var layer := int(slot / 4)
		var sx := ( -0.32 if (slot % 2 == 0) else 0.32 ) + 6.9
		var sz := ( -0.32 if (int(slot / 2) % 2 == 0) else 0.32 ) - 0.6
		if is_instance_valid(robot_box):
			robot_box.position = robot_box.position.lerp(Vector3(sx, 0.36 + layer * 0.46, sz), delta * 6.0)
		if robot_timer > 0.85:
			if is_instance_valid(robot_box):
				for b in boxes:
					if b["body"] == robot_box:
						b["palletized"] = true
						b["counted"] = true
						boxes_palletized += 1
						good_delivered += 1
			pallet_slot += 1
			robot_box = null
			robot_vac_mat.emission_energy_multiplier = 0.2
			robot_state = "idle"
	return true
