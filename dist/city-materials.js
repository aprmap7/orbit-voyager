import * as T from './vendor/three.module.min.js';
import {rng} from './random.js';

const fog=`
 vec3 airlight(vec3 d){
   vec3 dir=normalize(d);
   float w=smoothstep(-.22,.82,dir.y);
   return mix(vec3(.024,.065,.118),vec3(.003,.005,.032),w)+vec3(.089,.01,.084)*pow(max(0.,dot(dir,normalize(vec3(.9,.35,-.51)))),4.);
 }
 vec3 haze(vec3 col,vec3 p){
   vec3 d=p-cameraPosition;float t=length(d);
   float f=exp(-max(0.,t-7.)*.0071);
   return mix(airlight(d),col,f);
 }
`;
const vertexShader=`
 attribute vec4 data;
 varying vec4 paint;
 varying vec3 P,N,S;
 varying vec2 st;
 void main(){
    vec4 pos=modelMatrix*instanceMatrix*vec4(position,1.);
    S=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
    P=pos.xyz;st=uv;paint=data;N=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*normal);
    gl_Position=projectionMatrix*viewMatrix*pos;
 }`;
const building=`
 varying vec4 paint;
 varying vec3 P,N,S;
 varying vec2 st;
 uniform float tick;
 ${fog}
 float hash(vec2 p){vec3 a=fract(p.xyx*vec3(.13787,.11969,.12173));a+=dot(a,a.yzx+19.19);return fract((a.x+a.y)*a.z);}
 void main(){
   float d=length(P-cameraPosition);
   float face=abs(N.y);
   vec2 raw=st*vec2(dot(abs(N.xz),S.zx),S.y);
   vec3 tint=paint.rgb;
   float f=.71+.17*N.z+.31*N.y-.16*N.x;
   vec3 col=tint*f*.51;
   float kind=paint.w;
   if(kind>1.5&&kind<2.5){
     col=tint*(.89+.115*sin(tick*1.7+.63*floor(P.z*.14)));
   }else if(kind>3.5){
     vec2 pane=fract(raw*vec2(.56,.71));
     float bars=step(.08,pane.x)*step(.055,pane.y);
     float interior=hash(floor(raw*vec2(1.91,3.32)));
     float bands=step(.094,fract(raw.y*2.68));
     col=tint*(.071+bars*(.23+bands*interior)*(.65+.36*cos(P.x*3.8+P.z*1.31)));
     col+=vec3(.07,.18,.28)*smoothstep(.62,1.,st.y);
   }else if(kind>2.5){
     float n=hash(floor(vec2(dot(P.xz,vec2(1.,1.)),P.y)*vec2(.28,.7)));
     col=vec3(.014,.024,.048)+tint*(.34+1.23*n);
     col*=.40+.6*step(.085,fract(dot(P.xz,vec2(.23,.36))));
   }else if(kind>.5&&face<.6){
     vec2 grid=raw*vec2(.598,.334);
     vec2 tile=floor(grid),u=fract(grid);
     vec2 seed=tile+floor(P.xz*.013)*5.3;
     float n=hash(seed),occupy=hash(vec2(floor(seed.x*.21),seed.y));
     float shade=step(.175,u.x)*step(.16,u.y)*step(u.y,.84)*step(u.x,.921);
     float shell=step(.06,u.x)*step(.07,u.y);
     vec3 stone=vec3(.008,.016,.034)*f;
     float refl=.023+.025*sin(P.x*.17+P.z*.094)*sin(P.y*.14);
     col=stone+vec3(.13,.52,.81)*refl*shell;
     vec3 warm=vec3(.96,.49,.16);
     vec3 lamp=mix(tint,warm,step(.84,n));
     float powered=step(.45,occupy*.51+n*.49);
     float slit=step(.73,u.y)*1.51+.43+.22*step(.55,u.x);
     float section=step(.075,fract(grid.x*.18))*step(.085,fract(grid.y*.09));
     col+=lamp*shade*slit*section*(.009+powered*(.045+.88*pow(n,5.)))*(.27+occupy);
     col*=.78+.22*step(.14,fract(P.y*2.17));
     col+=.013*vec3(.23,.44,.87)*(1.-step(.03,u.x));
     col=mix(col,stone+tint*.044,smoothstep(175.,415.,d));
   }else{
     float base=exp(-P.y*.086);
     col+=base*(vec3(.013,.038,.067)*(.51+.46*sin(P.z*.48))+vec3(.042,.003,.029)*(.5+.49*cos(P.x*.4+P.z*.29)));
   }
   gl_FragColor=vec4(haze(col,P),1.);
 }`;
const signs=`
 uniform sampler2D ads;
 uniform float tick;
 varying vec2 st;
 varying vec3 P;
 varying vec4 paint;
 ${fog}
 void main(){
    float id=floor(paint.w+.5);
    bool banner=id>=16.;if(banner)id-=16.;
    vec2 uv=(vec2(mod(id,4.),4.-floor(id*.25))+.008+st*.984)/vec2(4.,5.);
    if(banner)uv.y=(1.-floor((id-8.)*.25)+.013+st.y*.974)*.1;
    vec3 poster=texture2D(ads,uv).rgb;
    float scan=.91+.085*sin(st.y*427.+tick*4.);
    float pass=pow(max(0.,cos(st.y*4.1+tick*1.74+id)),33.);
    vec3 color=poster*paint.rgb*(scan+.23*pass)+vec3(.003,.006,.01);
    gl_FragColor=vec4(haze(color,P),1.);
 }`;
const floorShader=`
 uniform sampler2D mirrorMap,grit;
 uniform float tick;
 varying vec3 P;
 varying vec4 proj;
 ${fog}
 float grain(vec2 xy){return texture2D(grit,xy).r;}
 float edge(float d,float s){return 1.-smoothstep(s,s+.035+fwidth(d)*.53,d);}
 void main(){
   vec2 w=P.xz;
   float dist=length(P-cameraPosition);
   vec2 cell=mod(w+28.,56.)-28.;
   vec2 a=abs(cell);
   float lane=min(a.x,a.y),along=max(a.x,a.y);
   float side=smoothstep(7.9,8.08,lane);
   float paving=grain(w*.018)+.53*grain(w*.049);
   vec2 noise=texture2D(grit,w*vec2(.11,.57)).rg-.5;
   vec2 fine=texture2D(grit,w*vec2(1.6,3.7)).rg-.5;
   float grainy=grain(w*vec2(.91,1.8));
   float wet=smoothstep(.35,1.05,paving);
   vec2 u=proj.xy/proj.w*.5+.5;u.y=1.-u.y;
   vec2 puddle=fract(w*.741)-.5;
   float ripple=length(puddle)-.46*fract(tick*1.8+grain(floor(w*.741)*.052));
   float rainRing=exp(-abs(ripple)*71.)*smoothstep(.53,.91,grain(floor(w*.741)*.054))*(1.-smoothstep(3.,36.,dist));
   float roughness=(1.-.46*wet)*(.75+.65*grainy);
   vec2 jitter=(noise+fine*.73+rainRing*.23)*vec2(.011,.066)*roughness;
   vec2 v=clamp(u+jitter,vec2(.002),vec2(.998));
   vec2 blur=vec2(.00083,.0096)*roughness;
   vec3 r=texture2D(mirrorMap,v).rgb*.38;
   r+=.2*(texture2D(mirrorMap,v+blur).rgb+texture2D(mirrorMap,v-blur).rgb);
   r+=.11*(texture2D(mirrorMap,v+2.7*blur).rgb+texture2D(mirrorMap,v-2.7*blur).rgb);
   float fresnel=pow(1.-clamp(abs(normalize(P-cameraPosition).y),0.,1.),3.);
   float road=(.17+.55*wet)*(.16+.78*fresnel);
   vec3 diffuse=vec3(.007,.012,.024)*(.38+.7*paving);
   float curb=edge(abs(lane-8.14),.17);
   float stripe=edge(abs(lane-7.25),.072)+edge(abs(lane-3.94),.042)*step(.4,fract(along*.119));
   float center=edge(abs(lane-.118),.041);
   float zebra=step(8.45,along)*step(along,10.88)*step(lane,7.09)*step(.44,fract(lane*1.12));
   float solid=step(11.21,along)*step(along,11.45)*step(lane,7.14);
   float crack=step(.005,fract(w.x*.64))*step(.008,fract(w.y*.64));
   diffuse=mix(diffuse,vec3(.013,.022,.046)*(.15+crack*(.6+.73*grainy)),side);
   diffuse+=vec3(.10,.165,.214)*(stripe*step(11.2,along)+zebra+solid)*(.15+.8*grainy);
   diffuse+=vec3(.35,.152,.028)*(center*step(11.5,along)+curb*.76)*(.19+grainy);
   diffuse+=vec3(.008,.034,.055)*rainRing;
   float drains=step(7.65,lane)*step(lane,7.97)*step(.24,fract(along*7.1));
   diffuse*=1.-drains*.89;
   vec3 color=diffuse+r*road*(1.-.46*side)*(.55+.92*grainy);
   color+=vec3(.07,.031,.009)*exp(-abs(lane-7.7)*.55);
   gl_FragColor=vec4(haze(color,P),1.);
 }`;
export function makeRoad(mirrorMap,tick){
 const rng1=rng(3481);
 const pix=new Uint8Array(256*256*4);
 function fill(size,scale){
   const a=Float32Array.from({length:size*size},()=>rng1());
   const at=(x,y)=>a[(x%size)+size*(y%size)];
   for(let i=0,j=0;i<65536;i++,j+=4){
     const x=(i%256)*size/256,y=(i>>8)*size/256,a=x|0,b=y|0,u=x-a,v=y-b;
     const n=(1-v)*((1-u)*at(a,b)+u*at(a+1,b))+v*((1-u)*at(a,b+1)+u*at(a+1,b+1));
     pix[j]+=Math.floor(n*scale);pix[j+1]+=Math.floor((n*.53+rng1()*.47)*scale);pix[j+3]=255;
   }
 }
 fill(8,65);fill(32,48);fill(96,55);fill(256,86);
 const grit=new T.DataTexture(pix,256,256);grit.wrapS=grit.wrapT=T.RepeatWrapping;grit.magFilter=T.LinearFilter;grit.minFilter=T.LinearMipMapLinearFilter;grit.generateMipmaps=true;grit.needsUpdate=true;
 const surface=new T.Mesh(new T.PlaneGeometry(950,950),new T.ShaderMaterial({vertexShader:`
 varying vec3 P;varying vec4 proj;
 void main(){vec4 world=modelMatrix*vec4(position,1.);P=world.xyz;proj=projectionMatrix*viewMatrix*world;gl_Position=proj;}
 `,fragmentShader:floorShader,uniforms:{tick,grit:{value:grit},mirrorMap:{value:mirrorMap}}}));
 surface.rotation.x=-Math.PI/2;return surface;
}
export function makeMaterial(tick,ads){
 return new T.ShaderMaterial({vertexShader,fragmentShader:ads?signs:building,uniforms:{tick,ads:{value:ads}},side:ads?T.DoubleSide:T.FrontSide});
}
export function makeSky(){
 const sky=new T.Mesh(new T.SphereGeometry(570,24,16),new T.ShaderMaterial({
  side:T.BackSide,depthWrite:false,
  vertexShader:`varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 dir;${fog}
   void main(){vec3 v=normalize(dir);vec3 col=airlight(v);
   float glow=pow(max(dot(v,normalize(vec3(-.19,.45,-1.))),0.),98.);
   gl_FragColor=vec4(col+vec3(.055,.094,.11)*glow,1.);}`
 }));sky.renderOrder=-12;return sky;
}
