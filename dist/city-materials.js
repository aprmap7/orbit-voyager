import * as T from './vendor/three.module.min.js';
import {rng} from './random.js';

// The rain haze lies in the streets. It thins out for a pilot high above them.
export const clarity={value:0};
const fog=`
 uniform float clarity;
 vec3 airlight(vec3 d){
   vec3 dir=normalize(d);
   float w=smoothstep(-.22,.82,dir.y);
   return mix(vec3(.024,.065,.118),vec3(.003,.005,.032),w)+vec3(.089,.01,.084)*pow(max(0.,dot(dir,normalize(vec3(.9,.35,-.51)))),4.);
 }
 vec3 haze(vec3 col,vec3 p){
   vec3 d=p-cameraPosition;float t=length(d);
   float f=exp(-max(0.,t-7.)*(.0071-.0042*clarity));
   f*=1.-.9*smoothstep(150.,222.,mix(t,length(d.xz),clarity))*(1.-smoothstep(9.,30.,p.y));
   return mix(airlight(d),col,f);
 }
`;
const vertexShader=`
 attribute vec4 data;
 varying vec4 paint;
 varying vec3 P,N,S;
 varying vec2 st;
 void main(){
    #ifdef USE_INSTANCING
    mat4 M=modelMatrix*instanceMatrix;
    S=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
    N=normalize(mat3(M)*(normal/(S*S)));
    #else
    mat4 M=modelMatrix;S=vec3(1.);N=normalize(mat3(M)*normal+vec3(0.,1e-5,0.));
    #endif
    vec4 pos=M*vec4(position,1.);
    P=pos.xyz;st=uv;paint=data;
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
   }else if(kind>5.5){
     // Runway and rooftop beacons.
     col=tint*(.08+1.5*pow(max(0.,sin(tick*2.6+P.x*.7+P.z*.43)),6.));
   }else if(kind>4.5){
     // Chasing light: pulses run along tunnels, hoops and tower rings. They
     // are weak at arm's length, where one pulse would flood the picture.
     float run=fract((P.x+P.z)*.021+P.y*.013-tick*.52);
     col=tint*(.24+(1.35*exp(-run*7.)+.5*exp(-abs(run-.5)*26.))*mix(.15,1.,smoothstep(.6,6.5,d)));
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
 float hash(vec2 p){vec3 a=fract(p.xyx*vec3(.13787,.11969,.12173));a+=dot(a,a.yzx+19.19);return fract((a.x+a.y)*a.z);}
 vec3 sheet(float id,vec2 q){return texture2D(ads,(vec2(mod(id,4.),4.-floor(id*.25))+.008+clamp(q,0.,1.)*.984)/vec2(4.,5.)).rgb;}
 void main(){
    float id=floor(paint.w+.5);
    bool live=id>=64.;if(live)id-=64.;
    bool banner=id>=16.;if(banner)id-=16.;
    vec3 poster;
    if(live){
      // Big screens cut between posters every few seconds.
      float t=tick*.142+id*.377,k=fract(t),n=floor(t);
      float cut=smoothstep(0.,.075,k),noise=hash(vec2(floor(st.y*23.),floor(tick*17.)));
      float tear=(1.-cut)*(noise-.5)*.42+step(.985,hash(vec2(floor(tick*9.),id)))*(noise-.5)*.1;
      vec2 q=vec2(st.x+tear,st.y);
      vec2 drift=vec2(.5)+(q-.5)*(1.-.035*sin(k*3.14159));
      float now=mod(id+5.*n,16.),old=mod(id+5.*(n-1.),16.);
      float show=step(noise*.8+st.y*.2,cut*1.02);
      poster=mix(sheet(old,drift),sheet(now,drift),show);
      float shift=.006+.03*(1.-cut);
      poster.r=mix(sheet(old,drift+vec2(shift,0.)).r,sheet(now,drift+vec2(shift,0.)).r,show);
      float bar=floor(st.x*22.),amp=.035+.085*abs(sin(bar*1.73+tick*3.1)*sin(bar*.61-tick*2.3));
      float meter=step(st.y,amp)*step(.22,fract(st.x*22.))*step(.3,fract(st.y*86.));
      poster+=meter*mix(vec3(.05,.85,1.1),vec3(1.2,.08,.5),st.x)*.9;
      poster+=vec3(.5,.9,1.)*exp(-abs(st.y-fract(tick*.23+id*.31))*46.)*.12;
    }else{
      vec2 uv=(vec2(mod(id,4.),4.-floor(id*.25))+.008+st*.984)/vec2(4.,5.);
      if(banner)uv.y=(1.-floor((id-8.)*.25)+.013+st.y*.974)*.1;
      poster=texture2D(ads,uv).rgb;
      // A tired tube here and there drops out for a frame or two.
      float worn=step(.8,hash(vec2(floor(P.x*.31+P.z*.17),id)));
      poster*=1.-.72*worn*step(.86,hash(vec2(floor(tick*11.),floor(P.x+P.z))));
    }
    float scan=.91+.085*sin(st.y*427.+tick*4.);
    float pass=pow(max(0.,cos(st.y*4.1+tick*1.74+id)),33.);
    vec3 color=poster*paint.rgb*(scan+.23*pass)+vec3(.003,.006,.01);
    gl_FragColor=vec4(haze(color,P),1.);
 }`;
// Rain on asphalt, shared by the streets, the skyway decks and the helipads.
const wetland=`
 uniform sampler2D mirrorMap,grit;
 uniform float tick,shine;
 uniform vec4 beam;
 uniform vec4 lamps;
 float grain(vec2 xy){return texture2D(grit,xy).r;}
 float edge(float d,float s){return 1.-smoothstep(s,s+.035+fwidth(d)*.53,d);}
 // Expanding drop rings. Returns a slope for the reflection and a glint. Reads
 // one texture level, so distant pixels can skip the whole branch.
 vec3 drops(vec2 w,float scale,float speed){
   vec2 q=w*scale,id=floor(q);
   float r1=textureLod(grit,id*.0137+scale*.31,0.).r,r2=textureLod(grit,id*.0291+.17+scale*.11,0.).r;
   float life=fract(tick*speed+r1*7.3);
   vec2 f=fract(q)-.5-(vec2(r1,r2)-.5)*.62;
   float d=length(f),x=d-life*.46;
   float wave=sin(x*58.)*exp(-abs(x)*27.)*(1.-life)*(1.-life)*step(.36,r2);
   return vec3(f/max(d,.02)*wave,exp(-abs(x)*64.)*(1.-life)*step(.36,r2));
 }
 // Blurred screen-space lookup of the mirrored city. Water keeps it crisp,
 // damp asphalt pulls every light into a long vertical streak.
 vec3 reflection(vec4 proj,vec2 slope,float roughness,float pool){
   vec2 u=proj.xy/proj.w*.5+.5;u.y=1.-u.y;
   vec2 v=clamp(u+slope,vec2(.002),vec2(.998)),blur=vec2(.00083,.0096)*roughness;
   vec3 r=texture2D(mirrorMap,v).rgb*.38;
   r+=.2*(texture2D(mirrorMap,v+blur).rgb+texture2D(mirrorMap,v-blur).rgb);
   r+=.11*(texture2D(mirrorMap,v+2.7*blur).rgb+texture2D(mirrorMap,v-2.7*blur).rgb);
   #ifdef LITE
   return r*1.12*shine;
   #endif
   vec2 pull=vec2(.0011,.047)*roughness;
   vec3 far=texture2D(mirrorMap,v+pull).rgb+texture2D(mirrorMap,v-pull).rgb;
   far+=.62*(texture2D(mirrorMap,v+2.1*pull).rgb+texture2D(mirrorMap,v-2.1*pull).rgb);
   return (r+far*far/(far+.7)*.3*(1.-pool))*shine;
 }
 // Head and tail lamps of the driven car on the surface below it.
 vec3 carLight(vec3 p,float rough){
   if(lamps.w<.001||abs(p.y-lamps.z)>1.9)return vec3(0.);
   vec2 rel=p.xz-beam.xy;
   float ahead=dot(rel,beam.zw),side=dot(rel,vec2(-beam.w,beam.z)),x=(abs(side)-.62-.045*max(ahead,0.))/(.36+.115*max(ahead,0.));
   float throwFar=exp(-x*x)*smoothstep(1.4,3.6,ahead)*exp(-max(ahead,0.)*.055);
   float behind=max(0.,-ahead-2.),red=exp(-side*side*.34)*smoothstep(0.,.7,behind)*exp(-behind*.42);
   return vec3(.62,.86,1.12)*throwFar*(.13+.34*rough)*lamps.w+vec3(1.4,.03,.06)*red*(.022+.07*rough)*lamps.w*(1.+3.4*lamps.x)+vec3(.05,.5,1.3)*red*.13*rough*lamps.y;
 }`;
const floorShader=`
 varying vec3 P;
 varying vec4 proj;
 ${fog}
 ${wetland}
 float box(vec2 p,vec2 c,vec2 h){vec2 d=abs(p-c)-h;return max(d.x,d.y);}
 void main(){
   vec2 w=P.xz;
   float dist=length(P-cameraPosition);
   vec2 cell=mod(w+28.,56.)-28.;
   vec2 a=abs(cell);
   float lane=min(a.x,a.y),along=max(a.x,a.y);
   // Open districts have no kerbs or lane paint. They get their own markings.
   float port=1.-smoothstep(-.4,.4,box(w,vec2(0.,-262.),vec2(103.5,29.)));
   float yard=1.-smoothstep(-.4,.4,box(w,vec2(56.,258.),vec2(43.5,25.)));
   float lawn=1.-smoothstep(-.4,.4,box(w,vec2(252.,-84.),vec2(20.,20.)));
   float bazaar=1.-smoothstep(-.4,.4,box(w,vec2(-252.,84.),vec2(20.,20.)));
   float plain=max(max(port,yard),max(lawn,bazaar));
   float side=smoothstep(7.9,8.08,lane)*(1.-plain);
   float paving=grain(w*.018)+.53*grain(w*.049);
   vec2 noise=texture2D(grit,w*vec2(.11,.57)).rg-.5;
   vec2 fine=texture2D(grit,w*vec2(1.6,3.7)).rg-.5;
   float grainy=grain(w*vec2(.91,1.8));
   float wet=smoothstep(.35,1.05,paving);
   // Standing water collects in the low spots and along the gutters.
   float gutter=(1.-smoothstep(.0,1.25,abs(lane-7.35)))*(1.-plain);
   float pool=smoothstep(.84,.965,paving+.12*(grainy-.5)+.17*gutter)*(1.-.55*side);
   float close=1.-smoothstep(9.,46.,dist);
   vec3 rain=vec3(0.);
   if(close>0.){
     rain=drops(w,.741,1.1);
     #ifndef LITE
     rain+=.7*drops(w+vec2(3.7,1.9),1.37,1.43);
     #endif
     rain*=close;
   }
   float roughness=(1.-.46*wet)*(.75+.65*grainy)*mix(1.,.2,pool);
   vec2 jitter=(noise+fine*.73)*vec2(.011,.066)*roughness+rain.xy*vec2(.018,.034)*(.35+pool);
   jitter+=vec2(sin(w.y*2.1+tick*1.3),cos(w.x*1.7-tick*1.1))*.0011*pool*close;
   vec3 r=reflection(proj,jitter,roughness,pool);
   float fresnel=pow(1.-clamp(abs(normalize(P-cameraPosition).y),0.,1.),3.);
   float road=mix((.17+.55*wet)*(.16+.78*fresnel),.2+.72*fresnel,pool);
   vec3 diffuse=vec3(.007,.012,.024)*(.38+.7*paving);
   float street=1.-plain;
   float curb=edge(abs(lane-8.14),.17)*street;
   float stripe=edge(abs(lane-7.25),.072)+edge(abs(lane-3.94),.042)*step(.4,fract(along*.119));
   float center=edge(abs(lane-.118),.041);
   float zebra=step(8.45,along)*step(along,10.88)*step(lane,7.09)*step(.44,fract(lane*1.12));
   float solid=step(11.21,along)*step(along,11.45)*step(lane,7.14);
   float crack=step(.005,fract(w.x*.64))*step(.008,fract(w.y*.64));
   diffuse=mix(diffuse,vec3(.013,.022,.046)*(.15+crack*(.6+.73*grainy)),max(side,plain*.8));
   diffuse+=vec3(.10,.165,.214)*(stripe*step(11.2,along)+zebra+solid)*street*(.15+.8*grainy);
   diffuse+=vec3(.35,.152,.028)*(center*step(11.5,along)*street+curb*.76)*(.19+grainy);
   if(port>0.){
     vec2 q=vec2(abs(w.x)-82.,w.y+256.);
     float ring=length(q),taxi=edge(abs(abs(w.x)-35.),.09)*step(-258.,-abs(w.y+258.)-239.);
     float mark=edge(abs(ring-17.),.13)+edge(abs(ring-15.9),.045)+edge(abs(ring-6.2),.07)*step(.42,fract(atan(q.y,q.x)*3.183));
     float guide=edge(abs(w.x),.12)*step(.38,fract(w.y*.23))+edge(abs(abs(w.x)-9.),.07);
     float pulse=pow(max(0.,sin(ring*.42-tick*2.1)),18.)*(1.-smoothstep(6.,17.,ring));
     diffuse+=port*(vec3(.42,.2,.035)*mark*(.3+grainy)+vec3(.05,.3,.4)*guide*(.3+grainy)+vec3(.02,.34,.52)*pulse*.55);
   }
   if(yard>0.){
     diffuse+=yard*vec3(.36,.24,.02)*(edge(abs(abs(w.y-255.)-6.1),.07)+edge(abs(w.x-56.),.05)*step(.5,fract(w.y*.31)))*(.25+grainy);
     // Sodium floodlights: two masts at the crane, two on the quay, one below the hoist.
     vec2 q=vec2(abs(w.x-56.),w.y),a=q-vec2(36.,255.5),b=q-vec2(18.,274.),c=q-vec2(0.,255.5);
     diffuse+=yard*(vec3(1.,.55,.16)*(exp(-dot(a,a)*.011)+exp(-dot(b,b)*.013))+vec3(.5,.75,.9)*exp(-dot(c,c)*.008))*(.07+.16*grainy);
   }
   if(lawn+bazaar>0.){
     vec2 q=w-(lawn>0.?vec2(252.,-84.):vec2(-252.,84.));float ring=length(q);
     diffuse+=lawn*vec3(.012,.2,.13)*(edge(abs(ring-18.6),.09)+edge(abs(ring-11.4),.05)+edge(abs(min(abs(q.x),abs(q.y))-2.7),.045)*step(11.4,ring));
     diffuse+=bazaar*vec3(.3,.09,.02)*edge(abs(max(abs(q.x),abs(q.y))-19.4),.08);
   }
   diffuse*=1.-.45*pool;
   diffuse+=vec3(.012,.05,.08)*rain.z*(.4+pool);
   float drains=step(7.65,lane)*step(lane,7.97)*step(.24,fract(along*7.1))*street;
   diffuse*=1.-drains*.89;
   vec3 color=diffuse+r*road*(1.-.4*side)*mix(.55+.92*grainy,1.06,pool);
   color+=vec3(.07,.031,.009)*exp(-abs(lane-7.7)*.55)*street;
   color+=carLight(P,grainy)*(1.-.55*pool);
   if(clarity>.01){
     // Seen from above, shopfronts and lamps colour the pavements below them.
     vec3 spill=mix(vec3(1.25,.07,.4),vec3(.04,.6,1.05),smoothstep(.25,.75,.5+.5*sin(w.x*.043+2.*sin(w.y*.057))));
     spill=mix(spill,vec3(1.15,.5,.1),smoothstep(.55,1.,.5+.5*sin(w.y*.091-w.x*.067)));
     float kerb=(lane-10.6)*.21,lamp=mod(along,56.)-10.4;
     color+=clarity*street*(spill*exp(-kerb*kerb)*(.2+.16*grainy)+vec3(.2,.34,.44)*exp(-lamp*lamp*.05)*exp(-abs(lane-7.)*.3)*.5);
   }
   gl_FragColor=vec4(haze(color,P),1.);
 }`;
// Skyway surface. uv holds the offset from the centreline and the distance
// along it; trait holds the half width, the enclosed flag and the lane plan.
const deckShader=`
 varying vec3 P,trait;
 varying vec4 proj;
 varying vec2 lane;
 ${fog}
 ${wetland}
 void main(){
   vec2 w=vec2(lane.x,lane.y);
   float dist=length(P-cameraPosition),hw=trait.x,tube=trait.y;
   float grainy=grain(w*vec2(1.8,.71)),paving=grain(w*vec2(.049,.018))+.53*grain(w*.061);
   float pool=smoothstep(.86,.99,paving+.1*(grainy-.5))*(1.-tube),close=1.-smoothstep(9.,46.,dist);
   vec2 noise=texture2D(grit,w*vec2(.57,.11)).rg-.5;
   vec3 rain=vec3(0.);if(close>0.&&tube<.99)rain=drops(P.xz,.741,1.1)*close*(1.-tube);
   float roughness=(.62+.5*grainy)*mix(1.,.24,pool)*mix(1.,.55,tube);
   vec3 r=reflection(proj,noise*vec2(.012,.05)*roughness+rain.xy*vec2(.018,.034),roughness,pool);
   float fresnel=pow(1.-clamp(abs(normalize(P-cameraPosition).y),0.,1.),3.);
   vec3 color=vec3(.008,.013,.026)*(.4+.75*paving)+r*mix(.2+.6*fresnel,.24+.72*fresnel,pool)*(.6+.8*grainy);
   float a=abs(lane.x),rim=hw-.82;
   float flow=fract(lane.y*.026-tick*.5*(lane.x>0.?1.:-1.));
   vec3 neon=lane.x>0.?vec3(.03,1.05,1.62):vec3(1.72,.05,.42);
   color+=neon*edge(abs(a-rim),.055)*(.34+1.3*exp(-flow*8.));
   color+=neon*exp(-abs(a-rim)*2.7)*(.022+.07*exp(-flow*8.));
   if(trait.z<.5){
     color+=vec3(.62,.27,.04)*edge(abs(a-.13),.04)*(.35+.7*grainy);
   }else{
     float chevron=fract((lane.y-a*1.15)*.105);
     color+=vec3(.05,.42,.55)*step(a,1.35)*(1.-smoothstep(.06,.09,abs(chevron-.5)))*(.3+.6*exp(-fract(lane.y*.026-tick*.42)*6.));
   }
   // Expansion joints and the light of the tunnel rings on the floor.
   color*=1.-.6*(1.-smoothstep(.02,.05,abs(fract(lane.y/12.)-.5)*12.))*step(.5,1.-tube);
   float hoop=exp(-abs(fract(lane.y/5.2)-.5)*9.);
   color+=tube*mix(vec3(.02,.42,.72),vec3(.7,.03,.4),.5+.5*sin(lane.y*.12-tick*.9))*(.05+.19*hoop)*(.6+.5*grainy);
   color+=vec3(.012,.05,.08)*rain.z;
   color+=carLight(P,grainy);
   gl_FragColor=vec4(haze(color,P),1.);
 }`;
const padShader=`
 varying vec3 P,trait;
 varying vec4 proj;
 varying vec2 lane;
 ${fog}
 ${wetland}
 float bar(vec2 p,vec2 h){vec2 d=abs(p)-h;return 1.-smoothstep(0.,.05+fwidth(d.x),max(d.x,d.y));}
 void main(){
   vec2 q=lane;float ring=length(q),dist=length(P-cameraPosition);
   float grainy=grain(P.xz*.9),paving=grain(P.xz*.06);
   float pool=smoothstep(.5,.66,paving);
   vec3 rain=vec3(0.);if(dist<40.)rain=drops(P.xz,.8,1.1)*(1.-smoothstep(9.,40.,dist));
   float roughness=(.55+.5*grainy)*mix(1.,.25,pool);
   vec3 r=reflection(proj,(vec2(grainy)-.5)*vec2(.008,.03)*roughness+rain.xy*vec2(.018,.034),roughness,pool);
   float fresnel=pow(1.-clamp(abs(normalize(P-cameraPosition).y),0.,1.),3.);
   vec3 color=vec3(.009,.014,.028)*(.5+.8*grainy)+r*(.2+.66*fresnel);
   float sweep=pow(max(0.,cos(atan(q.y,q.x)*2.-tick*2.2)),22.);
   if(trait.y<.5){
     float glyph=max(bar(vec2(abs(q.x)-1.65,q.y),vec2(.42,2.9)),bar(q,vec2(1.65,.42)));
     color+=vec3(.5,.62,.68)*glyph*(.34+.4*grainy);
     color+=vec3(1.5,.42,.05)*edge(abs(ring-8.3),.13)*(.28+1.1*sweep);
     color+=vec3(.03,1.,1.55)*(edge(abs(ring-7.75),.035)*.5+edge(abs(max(abs(q.x),abs(q.y))-10.1),.06)*(.35+.8*pow(max(0.,sin(tick*2.4+trait.x)),8.)));
     color+=vec3(.02,.3,.48)*pow(max(0.,sin(ring*1.1-tick*2.6)),20.)*(1.-smoothstep(3.6,7.6,ring))*.5;
   }else{ // observatory: a compass rose and a slow radar sweep
     float th=atan(q.x,q.y),tick8=edge(abs(sin(th*4.))*ring*.25,.03)*step(14.6,ring)*step(ring,16.4),slab=step(.012,fract(ring*.42))*step(.01,fract(th*7.6394));
     color*=.72+.28*slab;
     color+=vec3(.03,1.,1.55)*(edge(abs(ring-17.9),.05)*.6+edge(abs(ring-8.2),.04)*.4+tick8*.55);
     color+=vec3(1.5,.42,.05)*edge(abs(ring-13.1),.045)*(.25+sweep);
   }
   color+=vec3(.012,.05,.08)*rain.z;
   gl_FragColor=vec4(haze(color,P),1.);
 }`;
export function makeGround(mirrorMap,tick,lite=false){
 const defines=lite?{LITE:1}:{};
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
 const uniforms={tick,clarity,grit:{value:grit},mirrorMap:{value:mirrorMap},shine:{value:1},beam:{value:new T.Vector4(0,0,0,-1)},lamps:{value:new T.Vector4()}};
 const surface=new T.Mesh(new T.PlaneGeometry(1010,1010),new T.ShaderMaterial({vertexShader:`
 varying vec3 P;varying vec4 proj;
 void main(){vec4 world=modelMatrix*vec4(position,1.);P=world.xyz;proj=projectionMatrix*viewMatrix*world;gl_Position=proj;}
 `,fragmentShader:floorShader,uniforms,defines}));
 surface.rotation.x=-Math.PI/2;surface.name='Wet streets';
 const raised=fragmentShader=>new T.ShaderMaterial({vertexShader:`
 attribute vec3 plan;varying vec3 P,trait;varying vec4 proj;varying vec2 lane;
 void main(){vec4 world=modelMatrix*vec4(position,1.);P=world.xyz;trait=plan;lane=uv;proj=projectionMatrix*viewMatrix*world;gl_Position=proj;}
 `,fragmentShader,uniforms,defines});
 return {surface,uniforms,deck:raised(deckShader),pad:raised(padShader)};
}
export function makeMaterial(tick,ads){
 return new T.ShaderMaterial({vertexShader,fragmentShader:ads?signs:building,uniforms:{tick,clarity,ads:{value:ads}},side:ads?T.DoubleSide:T.FrontSide});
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
