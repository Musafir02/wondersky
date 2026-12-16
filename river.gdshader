shader_type spatial;
render_mode unshaded, cull_disabled;
uniform sampler2D waves : repeat_enable, filter_linear_mipmap;
uniform sampler2D reflection : filter_linear, repeat_disable;
varying vec3 p;
void vertex(){ p=(MODEL_MATRIX*vec4(VERTEX,1.)).xyz; }
void fragment(){
	vec2 uv=p.xz*vec2(.054,.094);
	vec2 a=texture(waves,uv+TIME*vec2(.006,-.025)).rg-.5;
	vec2 b=texture(waves,uv.yx*.67+TIME*vec2(.012,.007)).rg-.5;
	float rip=a.x+b.y;
	float glint=smoothstep(.38,.55,rip);
	float fresnel=1.-abs(normalize(CAMERA_POSITION_WORLD-p).y);
	vec3 sea=mix(vec3(.03,.55,.56),vec3(.36,.83,.81),.44+rip);
	sea=mix(sea,vec3(.49,.81,.97),pow(fresnel,6.)*.68);
	vec2 coords=vec2(SCREEN_UV.x,1.-SCREEN_UV.y)+(a+b)*vec2(.019,.045);
	vec3 reflected=texture(reflection,coords).rgb;
	ALBEDO=mix(sea,reflected,.22+.46*pow(fresnel,3.))+glint*vec3(.43,.5,.48);
}
