extends RefCounted

# Bake the static low-poly scenery into a single draw surface per material.
var points := PackedVector3Array()
var normals := PackedVector3Array()
var colors := PackedColorArray()
var uvs := PackedVector2Array()

func tri(a: Vector3, b: Vector3, c: Vector3, tint: Color, uv := Vector3.ZERO):
	var normal := (c - a).cross(b - a).normalized()
	points.append(a)
	points.append(b)
	points.append(c)
	for i in 3:
		normals.append(normal)
		colors.append(tint)
		uvs.append(Vector2(uv[i], 0))

func quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, tint: Color):
	tri(a, b, c, tint)
	tri(a, c, d, tint)

func beam(a: Vector3, b: Vector3, radius: float, top: float, tint: Color, sides := 6):
	var axis := (b - a).normalized()
	var right := axis.cross(Vector3.FORWARD if absf(axis.z) < 0.9 else Vector3.RIGHT).normalized()
	var front := right.cross(axis)
	var last := right
	for i in range(1, sides + 1):
		var theta := TAU * i / sides
		var next := right * cos(theta) + front * sin(theta)
		var edge := a + last * radius
		var corner := a + next * radius
		tri(edge, corner, b + last * top, tint)
		if top > 0.0:
			tri(corner, b + next * top, b + last * top, tint)
			tri(b, b + last * top, b + next * top, tint)
		tri(a, corner, edge, tint)
		last = next

func stone(p: Vector3, size: Vector3, tint: Color, sides := 7):
	var prev := p + Vector3(size.x, 0, 0)
	var high := prev.lerp(p, 0.34) + Vector3.UP * size.y * 0.76
	for i in range(1, sides + 1):
		var angle := TAU * i / sides
		var radial := Vector3(cos(angle), 0.0, sin(angle)) * size
		var next := p + radial
		var upper := p + radial * 0.66 + Vector3.UP * size.y * (0.76 + sin(angle * 2.0) * 0.15)
		quad(prev, next, upper, high, tint)
		tri(high, upper, p + Vector3.UP * size.y, tint)
		tri(next, prev, p - Vector3.UP * size.y * 0.78, tint)
		prev = next
		high = upper

func build(parent: Node3D, label: String, material: Material = null) -> MeshInstance3D:
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = points
	arrays[Mesh.ARRAY_NORMAL] = normals
	arrays[Mesh.ARRAY_COLOR] = colors
	arrays[Mesh.ARRAY_TEX_UV] = uvs
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	var instance := MeshInstance3D.new()
	instance.name = label
	instance.mesh = mesh
	if material == null:
		var paint := StandardMaterial3D.new()
		paint.vertex_color_use_as_albedo = true
		paint.cull_mode = BaseMaterial3D.CULL_DISABLED
		material = paint
	instance.material_override = material
	parent.add_child(instance)
	return instance
