extends Node3D

@onready var player: CharacterBody3D = $Player
@onready var boom: SpringArm3D = $Boom
@onready var hiker = $Player/Hiker
@onready var hud = $Interface/Hud
var yaw := -0.068
var pitch := -0.236
var grace := 0.0
var jump_buffer := 0.0

func _ready():
	hud.look.connect(look)
	hud.jump.connect(queue_jump)
	hud.restart.connect(reset)
	reset()

func reset():
	player.position = Vector3(-12.2,1.6,104)
	player.velocity = Vector3.ZERO
	yaw = -0.068
	pitch = -0.236
	hiker.rotation.y = yaw
	boom.position = player.position + Vector3.UP * 1.01
	boom.rotation = Vector3(pitch,yaw,0)
	$Boom/Camera.rotation.x = 0.081
	grace = 0
	jump_buffer = 0
	hud.clear()

func queue_jump():
	jump_buffer = 0.15

func look(motion: Vector2):
	yaw = wrapf(yaw - motion.x * 0.0046,-PI,PI)
	pitch = clampf(pitch - motion.y * 0.0042,-1.1,0.31)

func _unhandled_key_input(event: InputEvent):
	if event.pressed and not event.echo and event.keycode == KEY_SPACE:
		queue_jump()

func _physics_process(dt: float):
	var move: Vector2 = hud.stick
	move.x += float(Input.is_key_pressed(KEY_D))-float(Input.is_key_pressed(KEY_A))
	move.y += float(Input.is_key_pressed(KEY_S))-float(Input.is_key_pressed(KEY_W))
	move = move.limit_length()
	var direction := Vector3(move.x,0,move.y).rotated(Vector3.UP,yaw)
	var speed := 7.0 if hud.running or Input.is_key_pressed(KEY_SHIFT) else 3.65
	var velocity := player.velocity
	var flat := Vector3(velocity.x,0,velocity.z)
	flat = flat.move_toward(direction * speed, dt * (26.0 if player.is_on_floor() else 8.0))
	if direction.length_squared() > 0.01:
		hiker.rotation.y = lerp_angle(hiker.rotation.y,atan2(-direction.x,-direction.z),1.0-exp(-dt*13))
	if player.is_on_floor():
		grace = 0.095
		velocity.y = 0
	else:
		grace -= dt
		velocity.y -= dt * 21.0
	if jump_buffer > 0 and grace > 0:
		velocity.y = 7.65
		grace = 0
		jump_buffer = 0
	jump_buffer -= dt
	player.velocity = Vector3(flat.x,velocity.y,flat.z)
	player.move_and_slide()
	var p := player.position
	if absf(p.x)>92 or p.z > 156 or p.z < -28 or p.y < -0.54:
		reset()
		return
	hiker.animate(dt,player.get_real_velocity().length(),not player.is_on_floor())
	boom.position.x = p.x+0.53*cos(yaw)
	boom.position.z = p.z-0.53*sin(yaw)
	boom.position.y = lerpf(boom.position.y,p.y+1.01,1.0-exp(-dt*14))
	boom.rotation = Vector3(pitch,yaw,0.0)
	hud.heading = yaw
	hud.target = Vector2(-12-p.x,57-p.z)
	if hud.target.length()<4.0:
		hud.surveyed = true
