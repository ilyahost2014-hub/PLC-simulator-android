class_name ProceduralTextures
extends RefCounted

# Generates crisp offline PBR ImageTextures natively in Godot 4.3 (no external assets required)

static func create_conveyor_belt_texture() -> ImageTexture:
	var w := 256
	var h := 256
	var img := Image.create(w, h, false, Image.FORMAT_RGB8)
	img.fill(Color(0.10, 0.12, 0.15))

	# Chevron grip ribs + side track stripes
	for y in range(h):
		for x in range(w):
			if x < 12 or x >= w - 12:
				img.set_pixel(x, y, Color(0.06, 0.08, 0.10))
				continue
			var dist_center := absf(float(x) - float(w) * 0.5)
			var rib_phase := int(y + int(dist_center * 0.45)) % 42
			if rib_phase < 7:
				img.set_pixel(x, y, Color(0.19, 0.22, 0.27))
			elif (x + y) % 13 == 0:
				img.set_pixel(x, y, Color(0.12, 0.14, 0.18))
	return ImageTexture.create_from_image(img)

static func create_factory_floor_texture() -> ImageTexture:
	var sz := 256
	var img := Image.create(sz, sz, false, Image.FORMAT_RGB8)
	img.fill(Color(0.11, 0.14, 0.19))

	for y in range(sz):
		for x in range(sz):
			if x < 3 or y < 3:
				img.set_pixel(x, y, Color(0.05, 0.07, 0.10))
			elif x % 64 == 0 or y % 64 == 0:
				img.set_pixel(x, y, Color(0.14, 0.18, 0.24))
			elif ((x * 37 + y * 17) % 97) == 0:
				img.set_pixel(x, y, Color(0.13, 0.16, 0.22))
	return ImageTexture.create_from_image(img)

static func create_box_texture(is_reject: bool) -> ImageTexture:
	var sz := 256
	var img := Image.create(sz, sz, false, Image.FORMAT_RGB8)
	if is_reject:
		img.fill(Color(0.62, 0.14, 0.18))
		for y in range(sz):
			for x in range(sz):
				# Border
				if x < 6 or y < 6 or x >= sz - 6 or y >= sz - 6:
					img.set_pixel(x, y, Color(0.35, 0.07, 0.10))
				# Yellow/Black hazard stripe band near bottom
				elif y >= 190 and y < 232:
					var stripe := ((x + y) / 18) % 2
					img.set_pixel(x, y, Color(0.95, 0.72, 0.08) if stripe == 0 else Color(0.08, 0.10, 0.14))
				# White label patch
				elif x >= 24 and x < 140 and y >= 24 and y < 86:
					img.set_pixel(x, y, Color(0.92, 0.94, 0.96))
	else:
		img.fill(Color(0.73, 0.54, 0.34))
		for y in range(sz):
			for x in range(sz):
				if x < 5 or y < 5 or x >= sz - 5 or y >= sz - 5:
					img.set_pixel(x, y, Color(0.48, 0.34, 0.20))
				# Packing tape stripe across middle
				elif y >= 112 and y < 144:
					img.set_pixel(x, y, Color(0.84, 0.69, 0.48))
				# Shipping barcode sticker
				elif x >= 24 and x < 130 and y >= 24 and y < 92:
					var is_bar := (y >= 40 and y < 80 and ((x * 3) % 7 < 3))
					img.set_pixel(x, y, Color(0.08, 0.10, 0.14) if is_bar else Color(0.95, 0.96, 0.98))
				elif (x * 13 + y * 29) % 41 == 0:
					img.set_pixel(x, y, Color(0.66, 0.48, 0.29))
	return ImageTexture.create_from_image(img)

static func create_hazard_texture() -> ImageTexture:
	var sz := 128
	var img := Image.create(sz, sz, false, Image.FORMAT_RGB8)
	for y in range(sz):
		for x in range(sz):
			var s := ((x + y) / 16) % 2
			img.set_pixel(x, y, Color(0.95, 0.68, 0.06) if s == 0 else Color(0.08, 0.10, 0.14))
	return ImageTexture.create_from_image(img)
