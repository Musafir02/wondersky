extends Node3D

var solids := StaticBody3D.new()
var grassland := ShaderMaterial.new()
var rotor: MeshInstance3D
var flag: Node3D
var reflection: SubViewport
var mirror: Camera3D
var last_capture := Transform3D.IDENTITY
var refresh := 0.0

func _ready():
	add_child(solids)
	create_sky()
	grassland.shader = preload("res://turf.gdshader")
	grassland.set_shader_parameter("rock",preload("res://rock_face_03.jpg"))
	grassland.set_shader_parameter("gravel",preload("res://gravelly_sand.jpg"))
	surface("valley",grassland).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var paint := ShaderMaterial.new()
	paint.shader = preload("res://architecture.gdshader")
	surface("village",paint)
	surface("mill",paint)
	rotor = surface("sails",paint)
	rotor.position = Vector3(-23.714,22.13,-0.609)
	rotor.rotation = Vector3(0,0.48,0.57)
	var wood := StandardMaterial3D.new()
	wood.vertex_color_use_as_albedo = true
	surface("trunks",wood)
	var atlases := [preload("res://fir.png"),preload("res://leaves.png"),null]
	for i in 3:
		var leaves := ShaderMaterial.new()
		leaves.shader = preload("res://foliage.gdshader")
		leaves.set_shader_parameter("kind",i)
		leaves.set_shader_parameter("atlas",atlases[i])
		var trees := surface(["firgrove","canopy","grass"][i],leaves)
		if i != 1:
			trees.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var plane := PlaneMesh.new()
	plane.size = Vector2(1300,1300)
	var water := MeshInstance3D.new()
	water.mesh = plane
	var waves := ShaderMaterial.new()
	waves.shader = preload("res://river.gdshader")
	waves.set_shader_parameter("waves",preload("res://ripples.png"))
	water.material_override = waves
	water.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(water)
	reflection = SubViewport.new()
	reflection.size = Vector2i(432,243)
	reflection.render_target_update_mode = SubViewport.UPDATE_ONCE
	add_child(reflection)
	mirror = Camera3D.new()
	mirror.cull_mask = 2
	mirror.fov = 54
	mirror.far = 320
	reflection.add_child(mirror)
	waves.set_shader_parameter("reflection",reflection.get_texture())
	collision()
	create_flag()

func surface(label: String, material: Material) -> MeshInstance3D:
	var node := MeshInstance3D.new()
	node.name = label
	node.mesh = load("res://"+label+".res")
	node.material_override = material
	if label in ["mill","village","sails","canopy","trunks","firgrove"]:
		node.layers = 3
	add_child(node)
	return node

func create_sky():
	var paint := ProceduralSkyMaterial.new()
	paint.sky_top_color = Color("2b85cc")
	paint.sky_horizon_color = Color("c3e8ff")
	paint.sky_curve = 0.2
	paint.ground_horizon_color = paint.sky_horizon_color
	var sky := Sky.new()
	sky.sky_material = paint
	var env := Environment.new()
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("bfdcff")
	env.ambient_light_energy = 0.65
	env.fog_enabled = true
	env.fog_mode = Environment.FOG_MODE_DEPTH
	env.fog_depth_begin = 12
	env.fog_depth_end = 1040
	env.fog_depth_curve = 0.55
	env.fog_light_color = Color("85b7dc")
	var world := WorldEnvironment.new()
	world.environment = env
	add_child(world)

func collider(shape: Shape3D, pos: Vector3) -> CollisionShape3D:
	var body := CollisionShape3D.new()
	body.shape = shape
	body.position = pos
	solids.add_child(body)
	return body

func collision():
	var heightmap := HeightMapShape3D.new()
	heightmap.map_width = 193
	heightmap.map_depth = 193
	heightmap.map_data = FileAccess.get_file_as_bytes("res://ground.bin").to_float32_array()
	collider(heightmap,Vector3(0,0,64))
	for obj in JSON.parse_string(FileAccess.get_file_as_string("res://solids.json")):
		var center := Vector3(obj.x,(obj.top+obj.bottom)*0.5,obj.z)
		if obj.has("r"):
			var trunk := CylinderShape3D.new()
			trunk.radius = obj.r
			trunk.height = obj.top-obj.bottom
			collider(trunk,center)
		else:
			var box := BoxShape3D.new()
			box.size = Vector3(obj.halfX*2,obj.top-obj.bottom,obj.halfZ*2)
			collider(box,center).rotation.y = atan2(obj.s,obj.c)
	# A continuous collision surface follows the arched deck between the rails.
	var deck := ConcavePolygonShape3D.new()
	var triangles := PackedVector3Array()
	for x in range(-4,50):
		var a := Vector3(x,6.18-pow(x-23,2)/162.0,53.75)
		var b := Vector3(x+1,6.18-pow(x-22,2)/162.0,53.75)
		var span := Vector3.BACK*4.5
		triangles.append_array([a,b,b+span,a,b+span,a+span])
	deck.set_faces(triangles)
	collider(deck,Vector3.ZERO)

func create_flag():
	var g := preload("res://geometry.gd").new()
	g.beam(Vector3.ZERO,Vector3.UP*3,0.06,0.05,Color("684631"))
	g.quad(Vector3(0,2.96,0),Vector3(1.25,2.84,0),Vector3(1.25,2.21,0),Vector3(0,2.31,0),Color("ffaf31"))
	g.stone(Vector3.UP*3,Vector3.ONE*0.095,Color("ffcc77"))
	flag = g.build(self,"WillowBend")
	flag.position = Vector3(-12,1.36,57)

func _process(delta: float):
	grassland.set_shader_parameter("player_position",get_parent().player.position)
	rotor.rotation.z -= delta*0.32
	var camera := get_viewport().get_camera_3d()
	refresh -= delta
	if camera == null or refresh > 0.0:
		return
	var view := camera.global_transform
	if view.is_equal_approx(last_capture):
		return
	last_capture = view
	refresh = 0.08
	var view_size := get_viewport().get_visible_rect().size
	reflection.size = Vector2i(roundi(243*view_size.x/view_size.y),243)
	mirror.global_position = view.origin * Vector3(1,-1,1)
	mirror.look_at(mirror.global_position-view.basis.z*Vector3(1,-1,1))
	reflection.render_target_update_mode = SubViewport.UPDATE_ONCE
