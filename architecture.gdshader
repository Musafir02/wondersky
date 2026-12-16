shader_type spatial;
render_mode cull_disabled, diffuse_lambert, specular_disabled;
void fragment() {
	float kind=round(COLOR.a*10.);
	vec2 st=UV;
	float k=0.;
	if(kind==0.) { st*=vec2(.94,1.94); k=.16; }
	if(kind==1.) { st*=vec2(.22,3.4); k=.11; }
	if(kind==2. || kind==9.) { st=st.yx*vec2(2.62,3.0); k=.22; }
	st.x+=.5*mod(floor(st.y),2.);
	float grain=fract(sin(dot(floor(st),vec2(21.54,65.231)))*197.51);
	vec2 edge=abs(fract(st)-.5);
	float line=max(edge.x,edge.y);
	float pattern=1.+k*(grain-.5-smoothstep(.425,.495,line));
	ALBEDO=COLOR.rgb*mix(pattern,1.,smoothstep(.1,.75,length(fwidth(st))));
	EMISSION=COLOR.rgb*(kind==10. ? .4 : .12);
}
