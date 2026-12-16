extends Control

signal look(delta: Vector2)
signal jump
signal restart

const WHITE := Color("fffdf1")
const HONEY := Color("ffcf64")
const GLASS := Color(0.025,0.105,0.14,0.52)
const EDGE := Color(1,1,1,0.68)
var stick := Vector2.ZERO
var running := false
var walk_id := -1
var camera_id := -1
var jumping_id := -1
var inset := 0.0
var heading := 0.0:
	set(value):
		if heading != value:
			heading = value
			queue_redraw()
var font := ThemeDB.fallback_font
var title_font := preload("res://DejaVuSerif.ttf")
var surveyed := false
var target := Vector2.ZERO:
	set(value):
		if target != value:
			target = value
			queue_redraw()

func _ready():
	process_mode = Node.PROCESS_MODE_ALWAYS
	resized.connect(layout)
	layout()

func layout():
	if OS.has_feature("android"):
		var safe := DisplayServer.get_display_safe_area()
		var window := DisplayServer.window_get_size()
		inset = maxf(safe.position.x,window.x-safe.end.x)*size.x/maxi(window.x,1)
	clear()

func clear():
	running = false
	stick = Vector2.ZERO
	walk_id = -1
	camera_id = -1
	jumping_id = -1
	queue_redraw()

func joystick() -> Vector2:
	return Vector2(148+inset,size.y-142)

func leap() -> Vector2:
	return size - Vector2(115+inset,126)

func run_button() -> Vector2:
	return size - Vector2(244+inset,106)

func pause_button() -> Vector2:
	return Vector2(size.x-70-inset,64)

func set_pause(value: bool):
	clear()
	get_tree().paused = value
	queue_redraw()

func _notification(what):
	if not is_node_ready():
		return
	if what == NOTIFICATION_APPLICATION_FOCUS_OUT:
		set_pause(true)
	if what == NOTIFICATION_WM_GO_BACK_REQUEST:
		set_pause(not get_tree().paused)

func steer(point: Vector2):
	var input := (point - joystick())/72
	stick = input.limit_length() if input.length() > 0.10 else Vector2.ZERO
	queue_redraw()

func _input(event: InputEvent):
	if event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_ESCAPE:
		set_pause(not get_tree().paused)
	if event is InputEventScreenTouch:
		var point: Vector2 = event.position
		var id: int = event.index
		if not event.pressed:
			if walk_id == id:
				walk_id = -1
				stick = Vector2.ZERO
			if camera_id == id:
				camera_id = -1
			if jumping_id == id:
				jumping_id = -1
		elif get_tree().paused:
			var offset := point - size/2
			if absf(offset.x) < 145:
				if absf(offset.y-10) < 32:
					set_pause(false)
				elif absf(offset.y-91) < 32:
					set_pause(false)
					restart.emit()
		elif point.distance_to(pause_button()) < 47:
			set_pause(true)
		elif point.distance_to(joystick()) < 117 and walk_id == -1:
			walk_id = id
			steer(point)
		elif point.distance_to(leap()) < 68:
			jumping_id = id
			jump.emit()
		elif point.distance_to(run_button()) < 57:
			running = not running
		elif camera_id == -1:
			camera_id = id
		queue_redraw()
	elif event is InputEventScreenDrag and not get_tree().paused:
		if event.index == walk_id:
			steer(event.position)
		elif event.index == camera_id:
			look.emit(event.relative)

func label(word: String, center: Vector2, pixels: int, tint := WHITE):
	var face: Font = title_font if pixels==29 or pixels==21 else font
	var width := face.get_string_size(word,HORIZONTAL_ALIGNMENT_LEFT,-1,pixels).x
	var at := center - Vector2(width*0.5,-pixels*0.34)
	draw_string_outline(face,at,word,HORIZONTAL_ALIGNMENT_LEFT,-1,pixels,5,Color(0.04,0.11,0.16,0.32))
	draw_string(face,at,word,HORIZONTAL_ALIGNMENT_LEFT,-1,pixels,tint)

func ring(p: Vector2,r: float,active := false):
	draw_circle(p,r,HONEY if active else GLASS,true,-1,true)
	draw_circle(p,r,EDGE,false,2,true)

func stroke(p: Vector2, path: PackedVector2Array, ink: Color, width := 4.5):
	for i in path.size():
		path[i] += p
	draw_polyline(path,ink,width,true)

func _draw():
	var logo := Vector2(68+inset,61)
	draw_circle(logo+Vector2(10,-10),8,HONEY)
	stroke(logo,[Vector2(-26,14),Vector2(-6,-16),Vector2(14,14)],WHITE,4)
	stroke(logo,[Vector2(5,2),Vector2(13,-5),Vector2(26,14),Vector2(-28,14)],WHITE,4)
	label("Wondersky",logo+Vector2(128,-9),29)
	label("RIVER VALLEY",logo+Vector2(95,18),15)
	var center := Vector2(size.x/2,52)
	for i in 36:
		var x := wrapf(i*10.0+rad_to_deg(heading),-180,180)*3.3
		if absf(x)>144:
			continue
		var top := center+Vector2(x,0)
		if i%9==0:
			label(["N","E","S","W"][int(i/9)],top,19)
		else:
			draw_line(top-Vector2(0,4),top+Vector2(0,4 if i%3==0 else 1),EDGE,2,true)
	draw_colored_polygon([center+Vector2(-7,16),center+Vector2(7,16),center+Vector2(0,24)],HONEY)
	var info := Vector2(50+inset,size.y-284)
	for j in 14:
		draw_rect(Rect2(Vector2(inset+10+j,info.y-34+j),Vector2(305-2*j,100-2*j)),Color(0.02,0.08,0.09,0.023))
	label("SURVEY FLAGS   " + ("1 / 1" if surveyed else "0 / 1"),info+Vector2(73,0),15,HONEY)
	label("Willow Bend surveyed" if surveyed else "Reach Willow Bend",info+Vector2(119 if surveyed else 99,29),21)
	if not surveyed:
		var bearing := wrapf(atan2(target.x,-target.y)+heading,-PI,PI)
		var marker := center+Vector2(clampf(rad_to_deg(bearing)*3.3,-160,160),48)
		var diamond := PackedVector2Array([Vector2.UP,Vector2.RIGHT,Vector2.DOWN,Vector2.LEFT,Vector2.UP])
		for i in diamond.size():
			diamond[i] *= 9
		stroke(marker,diamond.duplicate(),GLASS,7)
		stroke(marker,diamond,HONEY,3)
		label(str(roundi(target.length()))+" m",marker+Vector2(0,25),17)
	var pause := pause_button()
	ring(pause,33)
	for x in [-6,6]:
		draw_line(pause+Vector2(x,-10),pause+Vector2(x,10),WHITE,5,true)
	var base := joystick()
	ring(base,90)
	draw_circle(base,65,Color(1,1,1,0.18),false,1.8,true)
	for i in 4:
		var axis := Vector2.UP.rotated(i*PI/2)
		var edge := base+axis*78
		var side := axis.orthogonal()*6
		draw_colored_polygon([edge+axis*4,edge+side-axis*3,edge-side-axis*3],EDGE)
	draw_circle(base+stick*57,35,WHITE,true,-1,true)
	var p := leap()
	var pressed := jumping_id >= 0
	ring(p,60,pressed)
	var ink := GLASS if pressed else WHITE
	stroke(p,[Vector2(-18,-8),Vector2(0,-27),Vector2(18,-8)],ink,6)
	draw_line(p+Vector2(0,-25),p+Vector2(0,8),ink,6,true)
	label("JUMP",p+Vector2(0,27),16,ink)
	p = run_button()
	ring(p,48,running)
	ink = Color("153341") if running else WHITE
	draw_circle(p+Vector2(9,-24),5.5,ink)
	stroke(p,[Vector2(-16,-8),Vector2(-9,-16),Vector2(3,-14),Vector2(10,-6),Vector2(19,-11)],ink)
	stroke(p,[Vector2(3,-15),Vector2(-5,-2),Vector2(6,3),Vector2(3,13)],ink)
	stroke(p,[Vector2(-4,-2),Vector2(-12,9),Vector2(-23,8)],ink)
	label("RUN",p+Vector2(0,26),14,ink)
	if get_tree().paused:
		draw_rect(Rect2(Vector2.ZERO,size),Color(0.02,0.09,0.14,0.75))
		label("Paused",size/2-Vector2(0,78),42)
		for i in 2:
			var button := size/2+Vector2(0,10+81*i)
			var style := StyleBoxFlat.new()
			style.bg_color = HONEY if i==0 else GLASS
			style.set_corner_radius_all(28)
			draw_style_box(style,Rect2(button-Vector2(145,32),Vector2(290,64)))
			label("Resume" if i==0 else "Back to trailhead",button,22,Color("153341") if i==0 else WHITE)
