import * as T from './vendor/three.module.min.js';
import {makeGarage} from './garage.js';

// All geometry is in vehicle space. The sill, intakes, wheel shrouds and
// swept canopy share a single draw with per-face enamel / glass / lamp tags.
function body(style){
 const xyz=[],inks=[],tags=[];
 const paints=[[.09,.35,.56],[.77,.115,.24],[.91,.39,.038]];
 const accent=[[.041,1.95,3.1],[2.66,.095,1.17],[2.99,1.07,.041]][style];
 const paint=paints[style],black=[.008,.014,.025],rim=[.15,.19,.24],glass=[.008,.032,.063];
 const cold=[.72,2.3,3.1],tail=[4.6,.014,.084],jet=[.024,.62,1.95];
 const tri=(a,b,c,color,kind=0)=>{
   xyz.push(...a,...b,...c);inks.push(...color,...color,...color);tags.push(kind,kind,kind);
 };
 const panel=(a,b,c,d,color,kind=0)=>{tri(a,b,c,color,kind);tri(c,d,a,color,kind);};
 function bridge(a,b,coat,kind){
   for(let i=0;i<a.length;i++){const j=(i+1)%a.length;
     panel(a[i],a[j],b[j],b[i],typeof coat==='function'?coat(i):coat,kind);
   }
 }
 function box(x,y,z,w,h,d,col,kind=0,r=0){
   const face=k=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>[x+w*.5*a,y+h*.5*b+k*d*.5*r,z+k*d*.5]);
   const p=face(1),m=face(-1);bridge(p,m,col,kind);panel(...p,col,kind);panel(...m,col,kind);
 }
 function rail(a,b,width,col,kind=1){
   const u=new T.Vector3(...a),v=new T.Vector3(...b),dir=v.clone().sub(u).normalize();
   const ax=new T.Vector3(0,1,0);if(Math.abs(dir.y)>.94)ax.set(1,0,0);
   const n=ax.cross(dir).normalize(),m=dir.clone().cross(n);
   const end=p=>Array.from({length:6},(_,j)=>p.clone().addScaledVector(n,width*Math.sin(j*1.0472)).addScaledVector(m,width*Math.cos(j*1.0472)).toArray());
   bridge(end(u),end(v),col,kind);
 }
 const shell=[
  [-2.58,.81,.26,.41],[-2.41,1.03,.21,.525],[-1.85,1.115,.22,.685],[-1.24,1.135,.23,.81],[-.75,1.044,.214,.81],
  [.28,1.012,.201,.78],[.93,1.135,.202,.91],[1.58,1.181,.213,.975],[2.14,1.131,.222,.89],[2.39,1.046,.345,.84]];
 let previous;
 for(const [z,w,low,high] of shell){
   const band=[[0,high-.025],[.58*w,high],[.82*w,high+.052],[w,high-.07],[.94*w,low+.12],[.76*w,low],[0,low-.021]];
   const outline=[...band,...band.slice(1,-1).reverse().map(([x,y])=>[-x,y])].map(([x,y])=>[x,y,z]);
   if(previous)bridge(previous,outline,i=>i>=4&&i<8?black:paint);
   else for(let j=1;j<outline.length-1;j++)tri(outline[0],outline[j],outline[j+1],black);
   previous=outline;
 }
 for(let j=1;j<previous.length-1;j++)tri(previous[0],previous[j],previous[j+1],black);
 // A continuous curved canopy and narrow A-pillars.
 previous=null;
 const deck=style===1?.06:0;
 for(const [z,w,base,top] of [[-1.45,.71,.695,.72],[-.62,.837,.729,1.118],[-.32,.852,.75,1.267],[.17,.852,.735,1.342],[.6,.83,.779,1.304],[1.18,.799,.828,1.151],[1.75,.75,.886,.96]]){
   const line=Array.from({length:15},(_,i)=>{const th=Math.PI*i/14;return [-w*Math.cos(th),base+(top-base+deck)*Math.pow(Math.sin(th),.62),z];});
   if(previous){
     for(let j=0;j<14;j++)panel(previous[j],previous[j+1],line[j+1],line[j],glass,2);
     for(const j of [1,13])rail(previous[j],line[j],.035,paint,0);
     if(z>-.6&&z<.8)for(const j of [3,11])rail(previous[j],line[j],.026,rim,0);
   }
   previous=line;
 }
 for(const s of [-1,1]){
   // Splitters, side intakes and the blade-shaped running lights.
   const X=x=>x*s;
   rail([X(.29),.447,-2.551],[X(.921),.525,-2.44],.034,cold);
   rail([X(.921),.525,-2.44],[X(1.082),.688,-1.77],.029,cold);
   rail([X(.16),.26,-2.605],[X(1.07),.24,-2.414],.036,accent);
   rail([X(.38),.525,-2.34],[X(.58),.846,-1.13],.035,black,0);
   rail([X(1.045),.217,-1.46],[X(1.1),.21,1.6],.035,accent);
   rail([X(1.05),.257,-1.46],[X(1.11),.261,1.6],.059,black,0);
   rail([X(.827),.775,-.83],[X(.801),.845,.81],.018,accent);
   rail([X(.826),.784,-.49],[X(1.16),.896,-.55],.031,black,0);
   box(X(1.175),.91,-.57,.214,.093,.218,paint);
   panel([X(1.046),.651,.139],[X(1.154),.77,.98],[X(1.183),.32,1.28],[X(1.075),.34,.62],black);
   for(let j=0;j<4;j++)box(X(1.138),.437+j*.066,.84,.063,.028,.31,rim);
   // Four faired magnetic hubs. The rotor rings remain visible from the side.
   for(const z of [-1.59,1.56]){
     const ring=(r,x)=>Array.from({length:26},(_,j)=>{const a=j*Math.PI/13;return [X(x),.483+r*Math.cos(a),z+r*Math.sin(a)];});
     bridge(ring(.424,1.037),ring(.394,1.163),black);
     bridge(ring(.394,1.163),ring(.332,1.198),rim);
     bridge(ring(.332,1.198),ring(.297,1.202),accent,1);
     bridge(ring(.297,1.202),ring(.137,1.205),black);
     bridge(ring(.137,1.205),ring(.05,1.23),paint);
     bridge(ring(.059,1.23),ring(.001,1.24),cold,1);
     for(let j=0;j<9;j++){
       const th=j*2*Math.PI/9;
       rail([X(1.206),.483+.148*Math.cos(th),z+.148*Math.sin(th)],[X(1.209),.483+.283*Math.cos(th+.24),z+.283*Math.sin(th+.24)],.014,rim,0);
     }
   }
   // Rear light signature, diffuser blades, paired thrusters, active aero.
   box(X(.664),.852,2.38,.786,.157,.104,black);
   rail([X(.071),.81,2.445],[X(.818),.856,2.446],.037,tail,3);
   rail([X(.82),.856,2.445],[X(1.064),.767,2.416],.038,tail,3);
   rail([X(1.061),.766,2.415],[X(.824),.719,2.448],.025,tail,3);
   for(let j=0;j<5;j++)box(X(.493+j*.068),.764,2.452,.029,.049,.022,tail,3);
   box(X(.652),.494,2.401,.71,.192,.111,rim);
   box(X(.652),.487,2.47,.673,.146,.097,black);
   box(X(.652),.487,2.525,.564,.063,.023,jet,4);
   for(let j=0;j<4;j++)box(X(.24+j*.163),.289,2.313,.047,.171,.58,black,0,-.04);
   for(let j=0;j<4;j++)box(X(.393),.994-j*.015,1.661+j*.118,.675,.045,.07,black);
   box(X(.74),1.012,2.06,.074,.234,.17,black);
   box(X(1.107),1.156,2.02,.042,.24,.39,paint,0,-.21);
 }
 box(0,1.126,2.024,2.19,.067,.325,black,0,.18);box(0,1.157,2.191,2.204,.025,.033,accent);
 box(0,.594,2.423,.458,.179,.052,rim);box(0,.596,2.459,.389,.138,.032,black);
 for(let j=-2;j<=2;j++)box(j*.065,.602,2.482,.031,.066,.015,cold);
 const geom=new T.BufferGeometry();
 geom.setAttribute('position',new T.Float32BufferAttribute(xyz,3));geom.setAttribute('ink',new T.Float32BufferAttribute(inks,3));geom.setAttribute('tag',new T.Float32BufferAttribute(tags,1));geom.computeVertexNormals();
 return {geom,accent};
}
const vertexShader=`attribute vec3 ink;attribute float tag;varying vec3 N,P,shade;varying float mode;
 void main(){vec4 p=modelMatrix*vec4(position,1.);P=p.xyz;N=mat3(modelMatrix)*normal;shade=ink;mode=tag;gl_Position=projectionMatrix*viewMatrix*p;}`;
const fragmentShader=`varying vec3 N,P,shade;varying float mode;uniform float power,braking;
 void main(){
   vec3 v=normalize(cameraPosition-P),n=normalize(N);if(dot(v,n)<0.)n=-n;
   vec3 r=reflect(-v,n);float rim=pow(max(0.,1.-max(0.,dot(n,v))),3.);
   vec3 tube=mix(vec3(1.,.026,.19),vec3(.016,.55,.99),.5+.5*sin(r.x*4.+r.z*2.));
   float stripe=pow(max(0.,1.-abs(r.y-.12+.08*sin(r.x*11.))*4.9),3.);
   float sign=pow(max(0.,cos(16.*r.x+7.*r.z)),22.)*smoothstep(-.38,.5,r.y);
   vec3 gloss=tube*(stripe*.69+sign*.33+rim*.41)+vec3(.36,.61,.97)*pow(max(r.y,0.),8.)*.49;
   vec3 color=shade*(.45+.28*n.y+.2*n.z)+gloss;
   if(mode>.5)color=shade;
   if(mode>1.5)color=shade*.4+gloss*.83+vec3(.013,.028,.056);
   if(mode>2.5)color=shade*(.88+1.3*braking);
   if(mode>3.5)color=shade*(.81+2.31*power);
   gl_FragColor=vec4(mix(vec3(.027,.069,.097),color,exp(-.007*max(0.,distance(cameraPosition,P)-8.))),1.);
 }`;
export function createRoadsters(scene){
 const parked=makeGarage();
 const models=parked.map((c,i)=>{
   const {geom,accent}=body(i);
   const power={value:0},braking={value:0};
   const shell=new T.Mesh(geom,new T.ShaderMaterial({vertexShader,fragmentShader,side:T.DoubleSide,uniforms:{power,braking}}));
   shell.name=c.name;scene.add(shell);
   const floor=new T.Mesh(new T.PlaneGeometry(4.65,8.84),new T.ShaderMaterial({
     transparent:true,depthWrite:false,uniforms:{accent:{value:new T.Color(...accent)},power},
     vertexShader:`varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
     fragmentShader:`varying vec2 st;uniform vec3 accent;uniform float power;void main(){
       vec2 p=(st-.5)*2.;float d=length(p*vec2(1.11,1.));
       float mask=1.-smoothstep(.12,.99,d);float edge=exp(-abs(abs(p.x)-.422)*8.)*(1.-smoothstep(.41,.78,abs(p.y)));
       vec3 c=accent*edge*.41+vec3(1.,.018,.02)*exp(-abs(p.y+.68)*13.)+vec3(.27,.63,1.05)*exp(-abs(p.y-.68)*8.);
       gl_FragColor=vec4(c*(1.+power),min(.91,mask*1.47));
     }`}));
   floor.rotation.order='YXZ';floor.rotation.x=-Math.PI/2;scene.add(floor);
   return {shell,floor,power,braking};
 });
 function update(w){
   const cars=w.cars||parked;
   models.forEach(({shell,floor,power,braking},i)=>{
     const c=cars[i],t=w.clock;
     // Follow the deck: height, and nose up or down with its grade.
     const y=c.y||0,tilt=Math.atan(c.slope||0);
     shell.position.set(c.x,y+.166+.035*Math.sin(t*2.04+i)+.006*Math.cos(t*8),c.z);
     shell.rotation.set(tilt+.012*c.power,c.yaw-.11*c.slip,.09*c.slip-.036*c.steer,'YXZ');
     power.value=c.power;braking.value=c.stop;floor.position.set(c.x,y+.03,c.z);floor.rotation.y=c.yaw;floor.rotation.x=tilt-Math.PI/2;
   });
 }
 return {models,update};
}
