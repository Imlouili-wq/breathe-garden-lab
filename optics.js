// The depth texture contains opaque terrain, fish and stones in the same camera as the lake.
export const pondFragment = `
uniform sampler2D refraction,reflection,sceneDepth;
uniform mat4 mirrorVP;
uniform vec3 tint;
uniform float time,flow,night,hasMirror,clarity;
uniform vec2 planes;
uniform vec4 taps[12];
varying float vDepth;
varying vec3 vWorld;
varying vec4 vClip;
float viewDistance(vec2 uv){
 float z=texture2D(sceneDepth,uv).r;
 return planes.x*planes.y/(planes.y-z*(planes.y-planes.x));
}
float caustic(vec2 q,float t){
 vec2 warp=vec2(sin(q.y*1.6+t),cos(q.x*1.3-t*.8));
 q+=.58*warp+.22*sin(q.yx*2.7+t*.4);
 float d=sin(q.x+t*.63)+.74*sin(dot(q,vec2(.65,1.42))-t*.65)+.57*cos(q.y*1.7+t);
 return exp(-d*d*39.)*(.46+.33*sin(q.x*.64+q.y*.5+t));
}
void main(){
 vec2 uv=vClip.xy/vClip.w*.5+.5,p=vWorld.xz;
 vec3 v=normalize(cameraPosition-vWorld);
 float t=time*(.34+flow*.71),shore=smoothstep(.0,.046,vDepth);
 vec2 slope=.011*vec2(sin(6.*p.x+3.*p.y+t)+.6*sin(14.*p.y-t),cos(8.*p.y-3.*p.x-t)+.54*cos(11.*p.x+t));
 float rip=0.;
 for(int i=0;i<12;i++){
 vec4 a=taps[i];float age=time-a.z;if(age<0.||age>3.)continue;
 vec2 delta=p-a.xy;float d=length(delta);float e=d-age*.75;
 float wave=exp(-36.*e*e-age*1.1)*a.w;
 rip+=sin(e*36.)*wave;slope+=delta/max(.001,d)*cos(e*36.)*wave*.042;
 }
 vec3 n=normalize(vec3(slope.x,1.,slope.y));
 float f=pow(1.-clamp(dot(n,v),0.,1.),3.8);
 vec2 bent=clamp(uv+slope*.145*shore,.001,.999);
 float z=viewDistance(bent);
 if(z<vClip.w){bent=uv;z=viewDistance(uv);}
 float path=clamp((z-vClip.w)*length(cameraPosition-vWorld)/vClip.w,0.,2.);
 float thickness=path*mix(2.15,.33,clarity);
 vec3 trans=exp(-vec3(3.9,2.1,1.63)*thickness);
 vec3 bottom=texture2D(refraction,bent).rgb;
 vec2 bed=p-path*v.xz;
 float light=caustic(bed*9.,t*.74)+.42*caustic(bed.yx*13.4,-t*.47);
 bottom*=1.+.33*light*exp(-1.6*path)*smoothstep(.0,.1,path)*(1.-night*.9);
 vec3 scatter=tint*vec3(.21,.32,.38)*mix(1.,.22,night);
 vec3 col=mix(scatter,bottom,trans);
 vec4 m=mirrorVP*vec4(vWorld,1.);
 vec2 mu=m.xy/max(.001,m.w)*.5+.5+slope*.37;
 vec3 sky=mix(vec3(.48,.74,.9),vec3(.055,.105,.2),night);
 vec3 refl=mix(sky,texture2D(reflection,clamp(mu,.001,.999)).rgb,hasMirror);
 float spec=pow(max(0.,dot(reflect(-normalize(vec3(-.5,1.,.4)),n),v)),240.);
 col=mix(col,refl,.045+.71*f)+spec*.29*(1.-night)+rip*.072+tint*night*.014;
 gl_FragColor=vec4(max(col,vec3(0.)),shore*(.94-.16*clarity));
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
