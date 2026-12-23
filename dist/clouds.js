import * as T from './vendor/three.module.min.js';
import {ringBasis} from './bodies.js';
import {createApproach} from './arcology.js';
import {rng} from './random.js';

// Periodic solid noise, shared by the weather, heat sheath and suspended dust.
// Bake once: cloud rays need no per-frame CPU geometry, network or voxel uploads.
function weatherVolume(){
 const N=64,random=rng(0x5fa341),grid=Float32Array.from({length:N*N*N},()=>random());
 const data=new Uint8Array(N*N*N*2);
 const smooth=v=>v*v*(3-2*v),mix=(a,b,t)=>a+(b-a)*t;
 function octave(x,y,z,hz){
   const s=hz/N,mask=hz-1;
   x*=s;y*=s;z*=s;
   const a=x|0,b=y|0,c=z|0;
   const fx=smooth(x-a),fy=smooth(y-b),fz=smooth(z-c);
   const get=(i,j,k)=>grid[(i&mask)+64*(j&mask)+4096*(k&mask)];
   const face=k=>mix(mix(get(a,b,k),get(a+1,b,k),fx),mix(get(a,b+1,k),get(a+1,b+1,k),fx),fy);
   return mix(face(c),face(c+1),fz);
 }
 let at=0;
 for(let z=0;z<N;z++)for(let y=0;y<N;y++)for(let x=0;x<N;x++){
   const a=octave(x,y,z,4),b=octave(x,y,z,8),c=octave(x,y,z,16),d=octave(x,y,z,32);
   data[at++]=Math.min(255,Math.max(0,255*(.5+1.32*(.5*a+.285*b+.145*c+.07*d-.5))));
   data[at++]=255*(.56*b+.30*c+.14*d);
 }
 const tex=new T.Data3DTexture(data,N,N,N);
 tex.format=T.RGFormat;tex.type=T.UnsignedByteType;
 tex.wrapS=tex.wrapT=tex.wrapR=T.RepeatWrapping;
 tex.minFilter=tex.magFilter=T.LinearFilter;tex.unpackAlignment=1;tex.needsUpdate=true;
 return tex;
}
const vertexShader=`
 varying vec2 st;
 void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}
`;
const weather=`
 precision highp sampler3D;
 uniform sampler3D field;
 uniform sampler2D surfaceMap,cityMap;
 uniform bool mapped,litMap;
 uniform float h,radius,deck,base,edge,time,flash,lean,shudder,zoom,aspect,spin;
 uniform int kind;
 uniform mat3 viewRay,ground;
 uniform vec3 light;
 uniform vec2 positionKm;
 varying vec2 st;
 const float PI=3.14159265;
 float sq(float x){return x*x;}
 float sat(float x){return clamp(x,0.,1.);}
 float hash(vec2 p){vec3 v=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));v+=dot(v,v.yzx+19.19);return fract((v.x+v.y)*v.z);}
 mat2 rot(float a){float s=sin(a),c=cos(a);return mat2(c,s,-s,c);}
 vec2 fieldAt(vec3 p){return textureLod(field,p,0.).rg;}
 float n2(vec2 p){return fieldAt(vec3(p,.437)).r;}
 float fb(vec2 p){
   vec2 f=fieldAt(vec3(p,.13));
   return .55*f.x+.19*f.y+.18*n2(rot(.74)*p*3.45)+.08*n2(p*9.77);
 }
 // Multi-scale relief is confined to the local flight cell. The orbital
 // texture supplies regional colour while headlands break up its texels.
 float bed(vec2 w){
   vec2 q=w*.014+vec2(.32,.49);
   float shelf=fb(q+vec2(.096*fb(q*2.3),.083*fb(q*3.7)));
   float ridge=1.-abs(2.*n2(q*2.73+vec2(.02,.12))-1.);
   float peak=pow(max(0.,shelf*.96+.22*ridge),3.);
   if(kind==1)return .04+1.69*peak+.22*ridge*ridge;
   return clamp((peak-.129)*2.65,-.5,.466);
 }
 float hit(float mu,float level);
 float levelAt(vec3 ray,float d);
 float reliefHit(vec3 ray,float stop){
   float size=kind==1?2.05:.47;
   float dist=hit(ray.y,min(h-.002,size));
   if(dist>min(96.,stop))return stop;
   for(int i=0;i<21;i++){
     float gap=levelAt(ray,dist)-bed(positionKm+ray.xz*dist);
     if(gap<.002)return dist;
     dist+=max(.009,gap/(max(0.,-ray.y)+.31));
     if(dist>=stop||dist>110.)break;
   }
   return stop;
 }
 // Positive ray intersection with a spherical level relative to the gas giant
 // reference radius, or to mean sea level on terrestrial planets.
 float hit(float mu,float level){
   float b=(radius+h)*mu,d=b*b-(h-level)*(2.*radius+h+level);
   if(d<0.)return 1.e6;
   float z=sqrt(d);return -b-z>.0001?-b-z:-b+z>.0001?-b+z:1.e6;
 }
 float levelAt(vec3 ray,float d){
   float r=radius+h;float dh=d*(2.*r*ray.y+d);
   return h+dh/(sqrt(max(.001,r*r+dh))+r);
 }
 vec2 geographic(vec3 ray,float d){
   vec3 norm=normalize(vec3(0.,radius+h,0.)+ray*d);
   vec3 p=ground*norm;p.xz=rot(spin)*p.xz;
   return vec2(fract(.5+atan(p.x,p.z)/(2.*PI)),.5+asin(clamp(p.y,-1.,1.))/PI);
 }
 // Angles and cell sizes are independent at each scale. Derivatives filter
 // the sub-pixel streets during the initial hundreds of kilometres of descent.
 float lane(float x,float width,float px){
   float e=max(width,px);
   return (1.-smoothstep(width*.22,e*1.32,abs(x)))*min(1.,width/max(px,.00001));
 }
 float roadGrid(vec2 p,float width,float px){
   vec2 a=abs(fract(p+.5)-.5);
   return lane(min(a.x,a.y),width,px);
 }
 vec3 conurbation(vec3 ray,float d){
   vec2 w=positionKm+ray.xz*d;
   vec2 coord=geographic(ray,d);
   float footprint=.00135*d*zoom*1.8;
   float scale=1.;
   vec2 uv=w/scale;
   float px=max(.0004,footprint/scale);
   float cloud=n2(uv*.009+vec2(.32,.86));
   float district=fb(uv*.062+vec2(.33,.61));
   float pulse=n2(uv*.041+vec2(.19,.22));
   vec2 mainGrid=uv*.893;
   vec2 tile=floor(mainGrid+.5);
   vec2 block=rot(.593*step(.58,hash(tile))-.29*step(.77,hash(tile-1.)))*uv;
   float density=smoothstep(.21,.71,.61*district+.39*cloud);
   float accent=hash(floor(block*vec2(11.,21.)));
   float high=hash(floor(block*vec2(21.,19.)));
   float urban=litMap?textureLod(cityMap,coord,0.).r:0.;
   float sea=1.-smoothstep(.032,.265,abs(uv.x-2.83+sin(uv.y*.73+.7)*.81+.7*sin(uv.y*.43)));
   vec3 glow=mix(vec3(.079,.41,.93),vec3(.84,.145,.26),smoothstep(.53,.78,pulse));
   float minor=roadGrid(block*vec2(8.92857,17.8571),.045,px*13.);
   float spoke=roadGrid(uv*vec2(.892857,1.488095),.011,px*1.18);
   vec2 family=uv*.139+vec2(.29,.25);
   float borough=hash(floor(family)+.303);
   vec2 node=fract(family)-.5+vec2(hash(floor(family)),borough)*.19-.095;
   float radius=length(node)*(.77+.68*borough);
   float orbital=lane(radius-.21,.00165,px*.182)+.56*lane(radius-.219,.001,px*.182);
   float core=exp(-radius*20.);
   float diagonal=uv.x*.293-uv.y*.138+.123*sin(uv.y*1.38+uv.x*.36)+.051*cos(uv.x*.8+uv.y*.62)+.26;
   float fwy=abs(fract(diagonal*.57)-.5);
   float bypass=lane(fwy,.0055,px*.4)+lane(fwy-.012,.00195,px*.4);
   float interchange=roadGrid(uv*.2232,.0027,px*.2232);
   orbital*=smoothstep(.39,.5,borough);
   spoke*=.08+.83*smoothstep(.31,.62,cloud*district+.24*hash(tile));
   float moving=sin(uv.y*38.+time*2.8+uv.x*9.)*.42+.58;
   float lit=(.27+.99*density+1.46*core)*(.58+1.23*urban);
   vec3 arterial=vec3(1.54,.406,.052)*(spoke*(.56+.29*moving)+.75*interchange);
   vec3 lamps=vec3(.045,.322,.81)*minor*(.24+.77*accent);
   lamps+=mix(glow,vec3(1.13,.532,.21),step(.76,accent))*pow(high,6.)*(.58+1.32*core);
   vec3 pavement=vec3(.006,.012,.042)+(.076+.51*core)*glow*(.25+.71*district);
   vec3 roads=vec3(.056,.96,1.9)*orbital+vec3(1.92,.292,.065)*bypass;
   roads+=vec3(.035,.12,.44)*exp(-fwy*91.)+vec3(.016,.25,.66)*exp(-abs(radius-.21)*61.)*step(.43,borough);
   vec3 city=mix(pavement+lamps*lit+arterial*(.47+lit),vec3(.002,.018,.043)+glow*.093*high,sea);
   vec2 world=uv*.032;
   vec2 delta=world+vec2(.22*fb(world*.39+.18),.26*fb(world*.42+.32));
   float link=roadGrid(rot(.47)*delta,.009,px*.034);
   float radial=1.-smoothstep(.029,.52,length(fract(delta+.5)-.5));
   float settlement=smoothstep(.27,.68,cloud*.46+.4*pulse+.21*district);
   float lights=pow(hash(floor(uv*1.83)),4.)*settlement;
   vec3 arterialWide=vec3(.12,.46,1.)*(radial*.33+link*.34)*(.22+settlement)+
     vec3(1.32,.36,.066)*(.37*lights+.83*radial*lights+link*.55*settlement);
   return mix(city+roads+vec3(.16,.32,.88)*core,
     vec3(.003,.008,.032)+.15*city+arterialWide+glow*.124*density,smoothstep(.017,.156,px));
 }
 vec3 rock(vec3 ray,float d,float sunUp,float glitter){
   vec2 uv=geographic(ray,d),w=positionKm+ray.xz*d;
   vec3 texel=mapped?textureLod(surfaceMap,uv,0.).rgb:vec3(.04,.10,.13);
   float m=n2(w*.004),p=n2(w*.025+4.),fine=n2(w*.18),grit=n2(w*1.7);
   float v=m*.4+p*.29+fine*.21+grit*.1;
   float relief=.6+.53*v+.34*(n2(w*.028+.007)-p)+.23*(n2(w*.33)-fine);
   float elev=bed(w);
   vec2 g=vec2(bed(w+vec2(.042,0.)),bed(w+vec2(0.,.042)))-elev;
   vec3 normal=normalize(vec3(-g.x,.021,-g.y));
   float reliefLight=.42+.95*max(0.,dot(normal,light));
   relief*=reliefLight*(.48+.62*fine+.37*grit);
   if(kind==1){
     vec3 sand=mix(vec3(.115,.014,.005),vec3(.48,.147,.041),smoothstep(.16,.82,v));
     float dune=sin(dot(w,vec2(1.,.5))*7.+fine*12.+p*33.+m*9.);
     return (sand*(.96+.12*dune*exp(-d*.026))+texel*.18)*relief*(.052+1.24*sunUp);
   }
   if(kind==2)return vec3(.33,.124,.017)*relief;
   return texel;
 }
 // Planet-specific cloud belts. Rotate warped longitude/latitude around a
 // storm eye, compress the outer bands and carry the detail downwind.
 vec3 belts(vec2 w,out float core,out float stripe){
   float unit=kind==4?1.65:1.;
   vec2 center=kind==3?vec2(51.,185.):kind==4?vec2(-85.,232.):kind==5?vec2(94.,279.):vec2(-43.,222.);
   vec2 p=(w-center*unit)/(unit*(kind==3?vec2(82.,47.):kind==4?vec2(54.,31.):kind==5?vec2(80.,29.):vec2(66.,45.)));
   p+=.108*(fieldAt(vec3(w*.006,.11))-.5)+.037*(fieldAt(vec3(w*.018,.25))-.5);
   float r=length(p);
   float storm=exp(-.55*r*r);
   vec2 swirl=rot((kind==6?-6.6:8.7)*storm+time*.11*storm)*p;
   vec2 uv=vec2(w.x*.00088,w.y*.0046)/unit;
   vec2 whirl=fieldAt(vec3(uv*2.,.59))-.5;
   uv+=whirl*.26+vec2(0.,.19*sin(w.x*.009)+.075*sin(w.x*.025));
   vec2 cyclone=swirl*vec2(.56,1.4)+.06*whirl;
   float wave=fb(uv*1.35+.078*fieldAt(vec3(uv*2.43,.18)));
   float arc=fb(cyclone+.18*fieldAt(vec3(cyclone*1.35,.23)));
   float filaments=fb(cyclone*vec2(1.25,4.4));
   float jet=fb(uv*vec2(2.1,5.5)+wave*.7);
   stripe=mix(.6*wave+.4*jet,.6*arc+.4*filaments,smoothstep(.1,.57,storm));
   core=1.-smoothstep(.71,1.37,r+.34*(filaments-.4));
   stripe=sat((stripe-.485)*2.85+.48);
   vec3 dark=vec3(.34,.11,.049),pale=vec3(1.14,.86,.62),spot=vec3(.84,.093,.033);
   if(kind==4){dark=vec3(.45,.24,.093);pale=vec3(1.19,.98,.61);spot=vec3(.92,.67,.29);}
   if(kind==5){dark=vec3(.027,.28,.33);pale=vec3(.31,.92,.94);spot=vec3(.08,.56,.66);}
   if(kind==6){dark=vec3(.007,.032,.24);pale=vec3(.155,.342,1.11);spot=vec3(.005,.016,.12);}
   vec3 albedo=mix(mix(dark,pale,stripe),spot*(.37+stripe*1.2)+vec3(.32,.208,.16)*stripe,core*.94);
   return albedo*(.73+.58*fb(w*.036));
 }
 float vapor(vec3 p,float level){
   float density=0.;
   if(kind==0){
     // Separate wind fields and vertical envelopes for the fractured anvils,
     // the cumulus banks and the upper sheets. p is in cloud-deck units.
     vec3 q=p*vec3(.42,.51,.42);
     // Rotate and bend the large weather fronts independently of the
     // smaller billows so a repeating noise tile never reads as rows.
     vec2 front=fieldAt(vec3(p.x*.022+.141,p.z*.017-.36,.09+time*.00087));
     q.xz=rot(.627)*q.xz+vec2(front.x,front.y)*1.48;
     q.y+=.518*(front.x-.5);
     float lower=smoothstep(.0,.094,level)*(1.-smoothstep(.21,.44,level));
     float mid=smoothstep(.34,.54,level)*(1.-smoothstep(.61,.735,level));
     float cirrus=smoothstep(.74,.88,level)*(1.-smoothstep(.91,1.,level));
     vec3 w=q+vec3(.004*time,.03,-.003*time);
     vec2 mass=fieldAt(w*.48+vec3(.81,.23,.11));
     vec2 billow=fieldAt(w*1.53+mass.x*.091);
     float edgeNoise=fieldAt(w*4.61+billow.y*.06).g;
     float puff=mass.x*.52+billow.x*.34+billow.y*.14+(edgeNoise-.5)*.22+(front.x-.5)*.41;
     float bank=smoothstep(.433,.647,puff-.13*(1.-lower))*lower;
     vec2 jet=fieldAt(q*vec3(.48,1.74,1.14)+vec3(-.012*time,.69,.38));
     float high=smoothstep(.406,.686,jet.x*.64+jet.y*.19+.17*edgeNoise+(front.y-.5)*.28)*mid;
     float wisps=smoothstep(.39,.7,fieldAt(q*vec3(.27,2.,1.44)+vec3(.03,.17,.009*time)).r);
     density=1.62*bank+.74*high+.31*cirrus*wisps;
   }else{
   float a=smoothstep(.0,.19,level)*(1.-smoothstep(.59,1.,level));
   vec3 k=p*vec3(.163,.14,.163);
   if(kind>=3)k=vec3(k.x*2.28,k.y*1.51,k.z*3.1)+.076*fieldAt(k).xyx;
   else if(kind==2)k*=2.57;
   vec2 f=fieldAt(k);
   float broad=fieldAt(k*.31+vec3(.17,.19,.52)).r;
   float detail=fieldAt(k*3.62+.23*f.r).g;
   float value=f.r*.5+broad*.37+f.g*.13+.14*(detail-.5);
   float threshold=kind==0?.502:kind==2?.401:.437;
   density=smoothstep(threshold,threshold+.225,value-.19*(1.-a))*a;
   }
   return density;
 }
 float bolt(vec2 p){
   float y=p.y;
   float jag=(n2(vec2(.8,y*1.1))-.5)*.095+(n2(vec2(.4,5.*y))-.5)*.029;
   float delta=abs(p.x-.24-.21*y-jag);
   return (exp(-delta*370.)+.25*exp(-delta*46.))*smoothstep(-.15,.12,y)*(1.-smoothstep(.46,.66,y));
 }
 void main(){
   vec2 nd=st*2.-1.;nd.x*=aspect;
   nd+=shudder*vec2(sin(77.*time),cos(94.*time))*.002;
   vec3 ray=normalize(viewRay*vec3(nd*zoom,-1.));
   bool giant=kind>=3;
   float section=deck-base;
   float below=1.-smoothstep(base,deck+section*1.5,h);
   float air=1.-smoothstep(.03,1.06,h/edge);
   float skyAmt=exp(-max(0.,h)/(kind==1?18.:kind==0?22.:edge*.33));
   float mu=ray.y,sun=dot(ray,light);
   float day=smoothstep(-.16,.26,light.y);
   float illum=.025+.975*day;
   float glow=pow(sat(sun),12.);
   float elevation=mu+sqrt(max(0.,2.*max(h,0.)/radius));
   vec3 zen=vec3(.009,.165,.72),rim=vec3(.49,.77,1.32),fog=vec3(.42,.69,1.03);
   if(kind==1){zen=vec3(.42,.094,.048);rim=vec3(1.14,.49,.239);fog=vec3(.84,.30,.114);}
   if(kind==2){zen=vec3(.62,.258,.043);rim=vec3(1.43,.93,.293);fog=vec3(1.29,.628,.134);}
   if(kind==3){zen=vec3(.24,.105,.072);rim=vec3(1.24,.73,.42);fog=vec3(.82,.344,.168);}
   if(kind==4){zen=vec3(.30,.205,.109);rim=vec3(1.35,1.12,.62);fog=vec3(1.09,.74,.32);}
   if(kind==5){zen=vec3(.015,.25,.33);rim=vec3(.62,1.39,1.37);fog=vec3(.19,.77,.85);}
   if(kind==6){zen=vec3(.009,.024,.175);rim=vec3(.25,.56,1.38);fog=vec3(.044,.176,.69);}
   if(kind==0){
     zen=vec3(.002,.009,.056);rim=vec3(.021,.305,.691);
     fog=vec3(.024,.07,.185);
     illum=.78+.22*day;
   }
   float haze=exp(-abs(elevation)*(kind==1?3.7:9.1));
   float sunset=exp(-abs(light.y)*8.);
   vec3 warm=mix(vec3(1.,.77,.47),vec3(.86,.175,.035),sunset);
   rim=mix(rim,vec3(1.05,.31,.08),sunset*.72);
   float night=1.-day;
   float stars=step(.9986,hash(floor((ray.xy/(abs(ray.z)+.27))*640.)));
   float edgeGlow=exp(-abs(elevation)*mix(67.,9.,air));
   vec3 sky=mix(zen*skyAmt,rim*max(skyAmt,air*.33),haze)*illum;
   sky+=vec3(.004,.013,.041)*night*air;
   sky+=rim*edgeGlow*(1.-skyAmt)*illum*.71;
   sky+=warm*(.57*glow*air+pow(sat(sun),530.)*.82+smoothstep(.99984,.99998,sun)*6.)*day;
   sky+=stars*(1.-air*day)*.32;
   if(kind==0){
     float limb=exp(-abs(elevation)*32.);
     float amber=pow(sat(dot(normalize(ray.xz),vec2(-.84,.54))),8.);
     sky=mix(vec3(.00045,.001,.007),zen,sat(skyAmt*1.32));
     sky+=vec3(.018,.125,.365)*haze+vec3(.11,.57,1.25)*limb*(.52+.44*skyAmt);
     sky+=vec3(.72,.085,.09)*haze*(.11+.94*amber);
     sky+=stars*(1.-.69*skyAmt)*.51;
   }
   fog*=illum;
   float groundDist=hit(mu,giant?base-section*.43:0.);
   if(kind==1&&h<31.&&mu<.08)groundDist=reliefHit(ray,groundDist);
   vec3 col=sky;
   float glitter=pow(sat(dot(ray,vec3(light.x,-light.y,light.z))),134.)*sunset;
   if(groundDist<99999.){
     vec3 under;
     if(giant){
       float core,lines;
       vec2 pos=positionKm+ray.xz*min(groundDist,1250.);
       under=belts(pos,core,lines)*(.46+.77*n2(pos*.006))*illum;
     }else if(kind==0)under=conurbation(ray,groundDist);else under=rock(ray,groundDist,day,glitter);
     float thick=kind==1?.011:kind==2?.038:giant?.00067:.004;
     float path=groundDist*min(1.,(giant?182.:kind==2?85.:26.)/max(1.,h));
     float mist=1.-exp(-path*thick);
     col=mix(under,fog,mist*.89);
     col=mix(col,rim*illum,edgeGlow*.55);
     if(kind==0){
       float pathLength=groundDist/(8.9+h*1.8);
       vec3 trans=exp(-pathLength*vec3(.68,.44,.27));
       col=under*trans*.84+fog*(1.-trans)+vec3(.017,.076,.181)*haze;
       col+=vec3(.027,.102,.285)*edgeGlow;
     }
   }
   if(kind!=1){
     // Intersect the ray with the two curved deck boundaries, then integrate
     // a front-to-back volume with directional extinction and soft self-shadow.
     float high=hit(mu,deck),low=hit(mu,base);
     float first=h>deck?high:h<base?low:.0;
     float last=h>deck?low:h<base?high:min(high,low);
     float farLimit=giant?1360.:kind==2?675.:535.;
     last=min(min(last,groundDist),min(first+section*17.,farLimit));
     float len=last-first;
     if(len>.0001&&first<farLimit){
       int samples=kind!=0?STEPS:h>13.4?12:h<2.18?16:STEPS;
       float stepD=len/float(samples);
       float d=first+stepD*(.295+.41*hash(floor(gl_FragCoord.xy)));
       float trans=1.;
       vec3 scattered=vec3(0.);
       vec2 horizontal=positionKm+vec2(time*.114,time*.039);
       float distFog=1.-exp(-first/(giant?880.:kind==2?195.:365.));
       vec3 cloudBase=vec3(.103,.159,.27),cloudTop=vec3(1.54,1.56,1.64);
       if(kind==2){cloudBase=vec3(.39,.155,.026);cloudTop=vec3(1.67,1.145,.463);}
       if(giant){
         float core,line;
         vec3 band=belts(horizontal+ray.xz*(first+min(section*.66,len*.52)),core,line);
         band=mix(.77*fog+.18*zen,band,smoothstep(.0,.72,(h-base)/section));
         cloudTop=band*1.45+vec3(.103,.073,.041);
         cloudBase=band*.247;
       }
       if(kind==0){cloudBase=vec3(.017,.023,.096);cloudTop=vec3(.31,.51,.89);}
       vec3 ambient=cloudBase*illum+vec3(.008,.014,.028)*night;
       vec3 highlight=cloudTop*illum*(.84+.23*glow);
       for(int j=0;j<STEPS;j++){
         if(j>=samples)break;
         float height=levelAt(ray,d),v=(height-base)/section;
         if(v>-.01&&v<1.01){
           vec3 p=vec3((horizontal.x+ray.x*d)/section,v,(horizontal.y+ray.z*d)/section);
           if(giant)p.x=p.x*.61-v*.27+sin(p.z*2.)*.17;
           float den=vapor(p,v);
           if(den>.005){
             float sunShade;
             if(kind==0)sunShade=smoothstep(.36,.73,fieldAt(p*vec3(.33,.56,.33)+vec3(.071,.085,.05)).r);
             else sunShade=vapor(p+light*.28,v+.28*light.y);
             float shade=exp(-2.36*sunShade-.71*den);
             vec3 tint=mix(ambient,highlight,sat(.055+.49*v+shade*.57-.21*den));
             tint+=warm*(.17+.62*glow)*shade*day*(1.-den);
             if(kind==0){
               float lobe=exp(-2.4*sunShade-.73*den);
               float lightEdge=pow(max(0.,lobe-den*.8),2.);
               tint=mix(vec3(.013,.017,.065),vec3(.168,.298,.528),sat(.49*v+.36*shade+.25*lobe-.42*den));
               tint+=vec3(.34,.205,.165)*lightEdge*(.28+.73*sat(-ray.x));
               tint+=vec3(.061,.012,.064)*(1.-v)*(.62+.38*sin(p.z*7.))+vec3(.007,.041,.09)*(1.-v);
             }
             tint+=flash*vec3(.7,.51,.4);
             float alpha=1.-exp(-den*stepD/section*(kind==2?8.3:kind==0?6.28:5.35));
             scattered+=trans*alpha*tint;
             trans*=1.-alpha;
             if(trans<.017)break;
           }
         }
         d+=stepD;
       }
       if(kind==0){
         float distanceHaze=smoothstep(14.,175.,first);
         vec3 fading=mix(vec3(.033,.084,.207),vec3(.017,.041,.102),smoothstep(0.,48.,h));
         vec3 volume=mix(scattered,fading*(1.-trans),distanceHaze*.53);
         col=col*trans+volume;
       }else col=col*trans+mix(scattered,fog*(1.-trans),distFog*.82);
     }
   }
   if(kind==2){
     float acid=fb(ray.xz*1.1+vec2(ray.y*.61,time*.012)+positionKm*.011);
     col=mix(col,fog*(.36+acid*1.14),(.14+.43*below)*air);
     col*=.75+acid*.47;
     col+=flash*(vec3(.53,.38,.24)*(.4+.65*haze)+vec3(6.,5.5,4.7)*(bolt(nd)+.31*bolt(vec2(.73-nd.x+.28*nd.y,nd.y+.18))));
   }
   if(giant){
     float deep=1.-smoothstep(-section*.32,section*.51,h);
     float churn=fieldAt(ray*1.75+vec3(time*.026,.31,time*.037)).r;
     col=mix(col,fog*(.23+.59*churn),(.34+.38*exp(-abs(elevation)*4.))*deep)*mix(1.,.43,deep);
   }
   if(kind==1){
     float dust=fieldAt(vec3(ray.xz*1.3+positionKm*.013,ray.y*.77+time*.039)).r;
     col=mix(col,fog*(.56+.48*dust),sat(dust*.54*air));
   }
   // Perspective particles stream away from the direction of flight.
   if(kind==1||shudder>.03||below>.1){
     float specks=0.;
     for(int k=0;k<4;k++){
       float z=fract(float(k)*.25-time*(.45+.4*shudder));
       vec2 g=(nd+vec2(lean*.24,.09))*z*19.+float(k)*36.;
       vec2 delta=fract(g)-.5;
       float size=hash(floor(g));
       specks+=smoothstep(.91,1.,size)*(1.-smoothstep(0.,.064,length(delta)))*z*(1.-z);
     }
     col+=specks*vec3(2.,1.3,.81)*max(shudder,below*(kind==1?1.:.18))*illum;
   }
   gl_FragColor=vec4(max(col,0.),1.);
 }
`;
const plasma=`
 precision highp sampler3D;
 uniform sampler3D field;
 uniform vec2 projected;
 uniform float power,moment,aspect,size,roll;
 uniform bool cabin;
 varying vec2 st;
 void main(){
   vec2 q=st*2.-1.;
   vec2 p=cabin?q:(q-projected)*vec2(aspect,1.)/size;
   if(!cabin)p=mat2(cos(roll),-sin(roll),sin(roll),cos(roll))*p;
   p.y*=cabin?.93:1.58;
   vec2 a=abs(p);
   float len=cabin?pow(pow(a.x,3.)+pow(a.y,3.),.333):length(p);
   float angle=atan(p.y,p.x);
   vec2 dir=vec2(cos(angle),sin(angle));
   float wave=texture(field,vec3(.63*dir,len*.4-moment*.89)).r;
   float filament=texture(field,vec3(2.15*dir,len*.73-moment*1.85)).g;
   float threshold=(cabin?.89:.96)+.29*(wave-.5)+.09*(filament-.5);
   float edge=len-threshold;
   float front=exp(-abs(edge)*12.)*(.49+filament*.77);
   float tail=smoothstep(-.16,.09,edge)*exp(-max(0.,edge)*(cabin?1.1:2.67));
   float flare=pow(wave+.47*filament,3.);
   vec3 color=vec3(2.49,.39,.046)*tail*flare+vec3(.14,.81,2.54)*front*(1.-smoothstep(-.08,.03,edge));
   color+=vec3(2.4,.72,.13)*front*(.47+.55*wave);
   color+=vec3(.132,.026,.005)*smoothstep(.53,1.14,len)*exp(-max(0.,len-1.1)*2.2);
   float notch=texture(field,vec3(dir*4.1,len*1.6-moment*3.9)).r;
   float stream=smoothstep(.4,.83,notch+filament*.23)*exp(-abs(edge-.24)*2.6);
   vec3 trail=vec3(3.7,.112,.018)*stream*(.48+.53*wave);
   float lip=pow(clamp(1.-abs(edge+.048)*20.,0.,1.),3.);
   float forward=smoothstep(.53,1.56,len);
   color=color*vec3(1.42,.52,.33)+trail*.71+lip*vec3(1.26,.67,.5);
   color+=vec3(.19,.014,.006)*forward*pow(wave,2.);
   gl_FragColor=vec4(color*power,1.);
 }`;
function pass(scene,fragmentShader,values,opts={}){
 const uniforms=Object.fromEntries(Object.entries(values).map(([k,value])=>[k,{value}]));
 const mesh=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
   vertexShader,fragmentShader,uniforms,depthTest:false,depthWrite:false,...opts
 }));
 mesh.frustumCulled=false;mesh.renderOrder=9999;scene.add(mesh);
 return mesh;
}
export function createClouds(renderer,foreground,space,nav,targetType,mobile){
 const field=weatherVolume(),scene=new T.Scene(),solo=new T.Scene();
 const layer=new T.WebGLRenderTarget(32,18,{type:targetType,depthBuffer:true});
 const approach=createApproach(renderer,mobile);
 const quad=pass(scene,weather,{field,surfaceMap:null,cityMap:null,mapped:false,litMap:false,
   h:20,radius:6371,deck:11,base:4,edge:120,time:0,flash:0,lean:0,shudder:0,zoom:.54,aspect:1.6,spin:0,kind:0,
   viewRay:new T.Matrix3(),ground:new T.Matrix3(),light:new T.Vector3(0,1,0),positionKm:new T.Vector2()
 },{defines:{STEPS:mobile?20:32}});
 const overlay=pass(space.scene,`varying vec2 st;uniform sampler2D img;uniform float fade;
 void main(){gl_FragColor=vec4(texture2D(img,st).rgb,fade);}`,{img:layer.texture,fade:0},{transparent:true});
 const sheath=pass(foreground,plasma,{field,projected:new T.Vector2(),power:0,moment:0,aspect:1,size:.32,roll:0,cabin:false},
 {transparent:true,blending:T.AdditiveBlending});
 const pu=sheath.material.uniforms,u=quad.material.uniforms;
 const position=new T.Vector3(),east=new T.Vector3(),forward=new T.Vector3(),basis=new T.Matrix3(),rotation=new T.Matrix3(),coords=new T.Matrix3();
 overlay.visible=sheath.visible=false;
 const columns=(m,x,y,z)=>m.set(x.x,y.x,z.x,x.y,y.y,z.y,x.z,y.z,z.z);
 function prime(){
   const back=renderer.getRenderTarget();
   renderer.setRenderTarget(layer);renderer.render(scene,space.camera);
   approach.render();
   renderer.setRenderTarget(back);
   // Warm the final HDR composite as well as the cloud ray marcher. The
   // composite was hidden at startup and compiled on the first approach.
   solo.add(overlay);overlay.visible=true;
   renderer.render(solo,space.camera);overlay.visible=false;
   sheath.visible=true;renderer.render(foreground,space.camera);sheath.visible=false;
 }
 function render(view,camera,t,cabin,menu,reduced){
   const a=!menu&&nav.air;
   const heat=menu?0:(a?a.heat:nav.contactHeat);
   sheath.visible=heat>.003;
   if(sheath.visible){
     position.set(0,0,0).project(camera);
     pu.projected.value.set(position.x,position.y);pu.power.value=heat;pu.moment.value=t;
     pu.aspect.value=view.aspect;pu.roll.value=nav.roll;pu.cabin.value=cabin;
     pu.size.value=3.44/(Math.max(1,camera.position.z)*Math.tan(camera.fov*Math.PI/360));
   }
   overlay.visible=!!a&&a.blend>.0001;
   if(!overlay.visible)return space.scene;
   const full=a.blend>=.9999;
   const parent=full?solo:space.scene;
   if(overlay.parent!==parent)parent.add(overlay);
   overlay.material.uniforms.fade.value=a.blend;
   const lowEarth=a.kind===0&&a.h<2.18;
   const budget=view.quality==='high'?1600000:view.quality==='low'?275000:mobile?350000:lowEarth?1020000:a.kind===0?524000:715000;
   const scale=Math.min(1,Math.sqrt(budget/(view.width*view.height)));
   const w=Math.floor(view.width*scale),h=Math.floor(view.height*scale);
   if(layer.width!==w||layer.height!==h)layer.setSize(w,h);
   const b=a.body;
   if(a.frame===undefined)a.frame=ringBasis(b);
   east.copy(a.firstRight).addScaledVector(a.up,-a.up.dot(a.firstRight)).normalize();
   forward.crossVectors(a.up,east).normalize();
   columns(basis,east,a.up,forward);
   columns(coords,a.frame.east,a.frame.north,position.copy(a.frame.across).negate()).transpose();
   u.ground.value.multiplyMatrices(coords,basis);
   rotation.setFromMatrix4(space.camera.matrixWorld);
   basis.transpose();
   u.viewRay.value.multiplyMatrices(basis,rotation);
   u.light.value.copy(a.sun).applyMatrix3(basis);u.positionKm.value.set(a.x,a.z);
   u.h.value=nav.city?Math.max(.08,nav.city.height*.001):a.h;u.radius.value=b.radius;u.edge.value=a.top;
   u.deck.value=a.deck;u.base.value=a.base;u.kind.value=a.kind;
   u.spin.value=space.groups.get(b.id).userData.spin||0;
   u.time.value=t;u.lean.value=nav.yaw;u.flash.value=a.flash*(reduced?.4:1);
   u.shudder.value=reduced?0:a.heat;
   u.zoom.value=Math.tan(space.camera.fov*Math.PI/360);u.aspect.value=view.aspect;
   if(a.kind===0)approach.align(u,nav.city,camera,t);
   u.surfaceMap.value=space.maps[b.id]||null;u.cityMap.value=space.maps.night||null;
   u.mapped.value=!!u.surfaceMap.value;u.litMap.value=!!u.cityMap.value;
   const back=renderer.getRenderTarget();
   renderer.setRenderTarget(layer);renderer.render(scene,space.camera);
   if(a.kind===0)approach.render();
   renderer.setRenderTarget(back);
   return parent;
 }
 return {render,prime,layer,approach};
}
