shader_type spatial;
render_mode cull_disabled, unshaded;
uniform sampler2D atlas : filter_linear_mipmap;
uniform int kind;
varying vec3 pigment;
void vertex(){
	vec3 center=VERTEX-vec3(UV2,0.);
	vec3 side=normalize(vec3(INV_VIEW_MATRIX[0].x,0.,INV_VIEW_MATRIX[0].z));
	vec3 up=kind==1 ? INV_VIEW_MATRIX[1].xyz : vec3(0.,1.,0.);
	VERTEX=center+side*UV2.x+up*UV2.y;
	VERTEX.x+=.035*sin(TIME*1.7+center.z+center.x)*(1.-UV.y);
	pigment=COLOR.rgb;
}
void fragment() {
	vec3 paint=pigment;
	float a=1.;
	if(kind==0) {
		float index=round(pigment.r*8.);
		vec2 cell=(vec2(mod(index,4.),floor(index/4.))+clamp(UV,vec2(.005),vec2(.995)))*vec2(.25,.5);
		vec4 leaf=texture(atlas,cell);
		a=leaf.a;
		paint=mix(vec3(.065,.245,.24),vec3(.39,.66,.38),smoothstep(.12,.55,leaf.g/max(.1,a)));
		paint*=mix(.82,1.22,pigment.b)*(1.1-UV.y*.25);
	} else if(kind==1) {
		vec4 leaf=texture(atlas,UV);
		a=leaf.a;
		float sunlight=leaf.r + .23*(.65-UV.y)-.16*(UV.x-.5);
		paint*=mix(vec3(.45,.67,.79),vec3(1.04,1.,1.),smoothstep(.43,.57,sunlight));
		paint+=vec3(.20,.15,.04)*smoothstep(.79,.98,sunlight);
	} else {
		vec2 q=UV-vec2(.5,.5);
		float phase=pigment.r*52.;
		float spread=q.x*(.83+.44*UV.y)+sin(phase)*q.y*.25;
		float offset=sin(phase+floor(spread*5.)*8.);
		float blades=abs(fract(spread*5.+offset*(q.y-.45)*.35)-.5);
		a=step(blades,.19+q.y*.32)*step(abs(spread),.49);
		a*=step(.18*(1.+sin(phase+floor(spread*5.))),UV.y);
		paint*=vec3(1.0,1.02,1.0)*(.98-.09*UV.y);
		if(COLOR.a<.5) {
			vec2 bud=vec2(q.x,q.y+.30)*vec2(1.55,1.);
			float radius=length(bud);
			a=step(radius,.135+.032*cos(atan(bud.y,bud.x)*5.));
			if(q.y>-.27 && abs(q.x)<.019) { a=1.; paint=vec3(.23,.52,.14); }
			if(radius<.041) paint=vec3(1.,.62,.04);
		}
	}
	ALPHA=a;
	ALPHA_SCISSOR_THRESHOLD=.38;
	float haze=smoothstep(50.,380.,length(VERTEX));
	ALBEDO=mix(paint,vec3(.48,.69,.83),haze*.65);
}
