shader_type spatial;
render_mode diffuse_lambert, specular_disabled;
uniform sampler2D gravel : repeat_enable, filter_linear_mipmap;
uniform sampler2D rock : repeat_enable, filter_linear_mipmap;
uniform vec3 player_position;
varying vec3 p;
varying float slope;
void vertex() {
	p=VERTEX;
	slope=NORMAL.y;
}
void fragment() {
	vec2 uv=p.xz*0.20;
	float grains=texture(gravel,uv).r;
	float large=texture(rock,uv*0.2).r;
	float ripple=texture(rock,uv*1.7).r;
	float road=smoothstep(.10,.80,UV.x+(grains-.5)*.42);
	vec3 sand=mix(vec3(.68,.45,.28),vec3(.96,.78,.54),grains);
	vec3 turf=mix(vec3(.115,.40,.235),vec3(.59,.76,.30),clamp((large-.3)*1.85+grains*.42,0.,1.));
	turf*=.86+.24*ripple;
	vec3 color=mix(turf,sand,road);
	color=mix(vec3(.49,.63,.44),color,smoothstep(-.15,.36,p.y));
	float distance_to_eye=distance(CAMERA_POSITION_WORLD,p);
	vec3 cliff=mix(vec3(.23,.41,.47),vec3(.53,.62,.64),ripple);
	cliff=mix(cliff,vec3(.61,.77,.89),smoothstep(160.,300.,p.y+75.*slope));
	color=mix(color,cliff,max(1.-smoothstep(.58,.90,slope),smoothstep(95.,300.,distance_to_eye)));
	vec3 delta = p-player_position;
	float contact=1.-smoothstep(.03,.65,length(delta.xz*vec2(1.,1.2)));
	ALBEDO=color*(1.-.48*contact*(1.-smoothstep(.08,1.5,abs(delta.y))));
}
