extends Node3D

var animator: AnimationPlayer

func _ready():
	var model := preload("res://Mixamo.glb").instantiate()
	add_child(model)
	model.scale = Vector3.ONE*0.01
	model.rotation.y = PI
	animator = model.get_node("AnimationPlayer")
	for name_key in ["Idle","Running","Fast Run","Running Jump","Falling"]:
		var clip := animator.get_animation(name_key)
		if name_key != "Running Jump":
			clip.loop_mode = Animation.LOOP_LINEAR
		# Physics owns displacement. Keep the sway and vertical bounce in each take.
		var track := clip.find_track("Skeleton3D:mixamorigHips",Animation.TYPE_POSITION_3D)
		var count := clip.track_get_key_count(track)
		var start: Vector3 = clip.track_get_key_value(track,0)
		var end: Vector3 = clip.track_get_key_value(track,count-1)
		for key in count:
			var pos: Vector3 = clip.track_get_key_value(track,key)
			var baseline := start.lerp(end,clip.track_get_key_time(track,key)/clip.length)
			pos.x = clampf(pos.x-baseline.x,-10,10)
			pos.z = clampf(pos.z-baseline.z,-9,9)
			if name_key == "Running Jump":
				pos.y = clampf(pos.y,84,99)
			clip.track_set_key_value(track,key,pos)
	animator.play("Idle")

func animate(_dt: float, speed: float, airborne: bool):
	var clip := "Idle"
	if airborne:
		clip = "Running Jump" if get_parent().velocity.y > -2.0 else "Falling"
	elif speed > 5.1:
		clip = "Fast Run"
	elif speed > 0.16:
		clip = "Running"
	if animator.current_animation != clip:
		animator.play(clip,0.13)
		if clip=="Running Jump":
			animator.seek(0.28,true)
	match clip:
		"Fast Run": animator.speed_scale = speed/5.70
		"Running": animator.speed_scale = clampf(speed/4.75,0.55,1.25)
		_: animator.speed_scale = 1.0
