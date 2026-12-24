import * as T from './vendor/three.module.min.js';
import {rng} from './random.js';
import {createCitizens} from './citizens.js';
import {blocks,tower,legAt,garden,market,harbor,isLot,railPiers,railLines} from './layout.js';

const {clamp,smoothstep}=T.MathUtils,TAU=Math.PI*2;
const cyan=[.032,1.68,2.74],pink=[2.34,.037,.56],orange=[2.5,.53,.037],violet=[.69,.19,2.38],lime=[.14,1.65,.83];
const accents=[cyan,pink,orange,violet,lime];
const coats=[[.03,.045,.085],[.37,.038,.136],[.035,.127,.23],[.42,.28,.15],[.091,.05,.19],[.3,.34,.38],[.053,.23,.23],[.5,.33,.028],[.46,.105,.03],[.022,.09,.055],[.16,.17,.2]];
const cottons=[[.018,.032,.067],[.067,.09,.15],[.1,.075,.06],[.03,.03,.04],[.055,.1,.15]];
const complexions=[[.38,.146,.073],[.72,.39,.24],[.23,.085,.038],[.59,.32,.226],[.8,.5,.36],[.12,.046,.024]];
const hairs=[[.014,.012,.017],[.09,.032,.016],[.008,.011,.028],[.33,.19,.09],[.42,.06,.2],[.05,.24,.34],[.4,.42,.46]];
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a)),follow=(a,b,k,dt)=>a+(b-a)*(1-Math.exp(-k*dt));
const bit=(...list)=>list.reduce((s,k)=>s+2**k,0);
const opt={short:1,bob:2,long:3,cap:4,hood:5,beanie:6,visor:7,mask:8,phones:9,pack:10,phone:11};

// --- who lives here ----------------------------------------------------------
// Every route is a closed walk along pavements, crossings, plazas or decks.
function path(points,y=0){
 const s=[0],n=points.length,way=points.map(([x,z],i)=>{const [u,v]=points[(i+1)%n],l=Math.hypot(u-x,v-z);s.push(s[i]+l);return [(u-x)/l,(v-z)/l,l];});
 // How far from each corner the walk starts to curve.
 const turn=way.map((w,i)=>Math.min(1.7,w[2]*.5,way[(i+n-1)%n][2]*.5));
 return {points,s,way,turn,y,total:s[n]};
}
// Monorail piers stand on some of the crossings. Walk round them.
function skirt(list){
 return list.flatMap((p,i)=>{
   const q=list[(i+1)%list.length],way=Math.sign(q[1]-p[1]),pier=Math.abs(p[0]-q[0])<.01&&railPiers.find(x=>Math.abs(x-p[0])<1.9);
   if(!pier)return [p];
   const aside=pier+Math.sign(Math.round(pier/56)*56-pier)*1.95,out=[p];
   for(const z of way>0?railLines:[...railLines].reverse())if((z-p[1])*way>3&&(q[1]-z)*way>3)out.push([p[0],z-way*3.1],[aside,z-way*1.2],[aside,z+way*1.2],[p[0],z+way*3.1]);
   return out;
 });
}
function around(x0,z0,x1,z1){
 const list=[],corner=[[x0,z0,0,1],[x1,z0,1,0],[x1,z1,0,-1],[x0,z1,-1,0]],into=[[0,-1],[1,0],[0,1],[-1,0]];
 corner.forEach(([x,z],i)=>{
   const [ax,az]=into[i],[bx,bz]=into[(i+1)%4],leg=legAt(1);
   // The tower stands on four corners. Step around its feet at the crossing.
   if(Math.abs(Math.abs(x-tower.x)-leg)<2&&Math.abs(Math.abs(z-tower.z)-leg)<2){
     const ox=Math.sign(tower.x-x)*1.5,oz=Math.sign(tower.z-z)*1.5;
     list.push([x-ax*5,z-az*5],[x-ax*5+(ax?0:ox),z-az*5+(ax?oz:0)],[x+ox,z+oz],[x+bx*5+(bx?0:ox),z+bz*5+(bx?oz:0)],[x+bx*5,z+bz*5]);
   }else list.push([x,z]);
 });
 return path(skirt(list));
}
const circle=(x,z,r,y=0,n=28)=>path(Array.from({length:n},(_,i)=>[x+r*Math.cos(i/n*TAU),z+r*Math.sin(i/n*TAU)]),y);
function population(){
 const roll=rng(804119),all=[],pick=list=>list[Math.floor(roll()*list.length)];
 function person(o){
   const i=all.length,r=roll(),outfit=o.outfit||(r<.31?'coat':r<.62?'puffer':r<.83?'mei':'android');
   const a={id:i,outfit,x:0,y:0,z:0,yaw:0,seed:roll(),nerve:roll(),coat:pick(coats),legs:pick(cottons),accent:accents[i%5],skin:pick(complexions),hair:pick(hairs),
     size:(outfit==='mei'?.98:.915)+.135*roll(),build:.93+.17*roll(),rate:0,tempo:.88+.26*roll(),lane:(roll()-.5)*1.05,umbrella:false,options:1,
     ox:0,oz:0,ex:0,ez:0,tx:0,tz:0,dx:0,dz:0,vx:0,vz:0,pushX:0,pushZ:0,pace:1,gaze:0,lean:0,fade:0,mode:'walk',hold:0,debt:0,seg:0,along:0,still:null,home:null,...o};
   const human=outfit==='coat'||outfit==='puffer';
   if(human){
     const top=roll(),hat=top<.1?opt.cap:top<.2?opt.beanie:top<(outfit==='coat'?.36:.3)?opt.hood:0;
     a.options+=bit(hat||[opt.short,opt.short,opt.bob,opt.long][Math.floor(roll()*4)]);
     if(roll()<.24)a.options+=bit(opt.visor);else if(roll()<.2)a.options+=bit(opt.mask);
     if(hat!==opt.hood&&roll()<.18)a.options+=bit(opt.phones);
     if(roll()<.24)a.options+=bit(opt.pack);
     a.umbrella=!o.dry&&hat!==opt.hood&&roll()<.5;
   }else if(outfit==='android'){
     if(roll()<.3)a.options+=bit(opt.hood);else if(roll()<.2)a.options+=bit(opt.phones);
     if(roll()<.2)a.options+=bit(opt.pack);a.umbrella=!o.dry&&roll()<.14;
   }else a.umbrella=!o.dry&&roll()<.3;
   if(a.still==='phone'){a.umbrella=false;if(human)a.options+=bit(opt.phone);}
   all.push(a);return a;
 }
 function stroll(route,count,first=0,extra={}){
   for(let j=0;j<count;j++)person({route,along:(first+route.total*(j+.5*roll())/count)%route.total,rate:(1.02+.55*roll())*((j+all.length)%2?1:-1),...extra});
 }
 // Small groups face each other: one nods, one disagrees, one checks a phone.
 function group(x,z,count,y=0,extra={}){
   const spin=roll()*TAU;
   for(let j=0;j<count;j++){
     const a=spin+j/count*TAU,d=count===1?0:.5+.1*count;
     person({home:[x+Math.cos(a)*d,z+Math.sin(a)*d,count===1?spin:Math.atan2(Math.cos(a),Math.sin(a))],y,rate:0,pace:0,still:count===1?'phone':['nod','shake','idle','phone'][(j+Math.floor(spin*3))%4],mode:'stand',...extra});
   }
 }
 const homes=blocks.filter(b=>Math.max(Math.abs(b.x),Math.abs(b.z))<260);
 for(const b of homes){
   const centre=Math.max(Math.abs(b.x),Math.abs(b.z))<90;
   stroll(around(b.x-18.13,b.z-18.13,b.x+18.13,b.z+18.13),centre?4:2,roll()*30);
 }
 stroll(around(-9.68,-9.68,9.68,9.68),8,4);
 stroll(around(-46.25,9.62,46.25,46.38),8,25);
 stroll(around(-9.67,-97.4,9.67,46.26),11,15);
 stroll(around(-46.27,-46.22,46.22,-9.72),8,7);
 for(const s of [-1,1])for(const k of [-112,-56,56,112])stroll(around(k-9.68,s*56-9.68,k+9.68,s*56+9.68),4,9);
 for(const [x,z] of [[0,168],[0,-168],[168,-56],[-168,56],[-224,112],[224,-112],[-112,-224],[112,224]])stroll(around(x-9.68,z-9.68,x+9.68,z+9.68),4,6);
 // Districts: terminal, garden, night market, harbour, observatory.
 stroll(around(-62,-261,62,-243),13,0);
 for(const [x,z,k] of [[-24,-258,3],[13,-262,2],[38,-255,3],[-46,-264,1],[4,-247,2],[-10,-271,3],[30,-271,2]])group(x,z,k);
 stroll(circle(garden.x,garden.z,8.6),6,0,{dry:true});
 group(garden.x+4,garden.z+11.6,2,0,{dry:true});group(garden.x-10.5,garden.z-5,3,0,{dry:true});
 stroll(around(market.x-20.5,market.z-5.8,market.x+20.5,market.z+5.8),10,3,{dry:true});
 for(const [i,j,k] of [[0,0,2],[2,0,1],[1,1,2],[3,2,3],[0,2,1],[2,2,2]])group(market.x-14.4+i*9.6,market.z-8.9+j*11.5,k,0,{dry:true});
 stroll(around(harbor.x-34,250.6,harbor.x+34,259.6),5,2);group(harbor.x+12,256,2);
 stroll(circle(tower.x,tower.z,11.5,tower.deck,30),8,0);
 for(const [a,k] of [[.2,1],[1.9,2],[3,1],[4.2,2],[5.3,1]])group(tower.x+Math.cos(a)*16.6,tower.z+Math.sin(a)*16.6,k,tower.deck);
 for(const [x,z,k] of [[-10.2,16.5,2],[10.4,30.5,1],[-10.6,-14.4,3],[10.5,-33,2],[-10.3,38,1],[33,-10.2,2],[-31,10.4,2]])group(x,z,k);
 return all;
}
// Position on the route, plus the walker's own lane across the pavement. The
// lane bends around corners with the walker instead of flipping to a new side.
function route(a,dt){
 if(a.home){a.tx=a.home[0];a.tz=a.home[1];a.dx=-Math.sin(a.home[2]);a.dz=-Math.cos(a.home[2]);return;}
 const {points,s,way,turn,total}=a.route,n=points.length,sign=Math.sign(a.rate),lane=a.lane;
 const d=a.along=((a.along+a.rate*a.pace*dt)%total+total)%total;
 let k=a.seg;if(d<s[k]||d>=s[k+1]){k=0;while(k<n-1&&d>=s[k+1])k++;a.seg=k;}
 const from=d-s[k],left=s[k+1]-d,next=(k+1)%n,c=from<turn[k]?k:left<turn[next]?next:-1;
 if(c<0){
   const p=points[k],[dx,dz]=way[k];
   a.tx=p[0]+dx*from-dz*lane;a.tz=p[1]+dz*from+dx*lane;a.dx=dx*sign;a.dz=dz*sign;return;
 }
 const r=turn[c],t=((c===k?from:-left)+r)/(2*r),u=1-t,[ex,ez]=way[(c+n-1)%n],[fx,fz]=way[c],[px,pz]=points[c],m=lane/Math.max(.35,1+ex*fx+ez*fz);
 const ax=px-ex*r-ez*lane,az=pz-ez*r+ex*lane,cx=px-(ez+fz)*m,cz=pz+(ex+fx)*m,bx=px+fx*r-fz*lane,bz=pz+fz*r+fx*lane;
 a.tx=u*u*ax+2*u*t*cx+t*t*bx;a.tz=u*u*az+2*u*t*cz+t*t*bz;
 const gx=u*(cx-ax)+t*(bx-cx),gz=u*(cz-az)+t*(bz-cz),g=Math.hypot(gx,gz)||1;a.dx=gx/g*sign;a.dz=gz/g*sign;
}
// Is this point clear of facades? Used before anyone steps aside.
function open(x,z){
 if(isLot(x,z))return true;
 const u=Math.abs(x-(Math.floor(x/56)+.5)*56),v=Math.abs(z-(Math.floor(z/56)+.5)*56);
 return Math.max(u,v)>16.75;
}
const buckets=new Int32Array(2048),chain=new Int32Array(1024);
const slot=(x,z)=>((Math.floor(x/3)*73856093)^(Math.floor(z/3)*19349663))&2047;
function index(list){
 buckets.fill(-1);
 for(const a of list){const k=slot(a.x,a.z);chain[a.id]=buckets[k];buckets[k]=a.id;}
}
// Hover car bearing down on the crowd, in the car's own axes.
const danger={on:false,x:0,y:0,z:0,fx:0,fz:0,speed:0,reach:0};
function watchCar(w){
 const c=w.driving&&!w.transfer?w.driving:null;danger.on=!!c&&c.speed>1.4;
 if(!danger.on)return;
 danger.x=c.x;danger.y=c.y;danger.z=c.z;danger.speed=c.speed;danger.fx=c.vx/c.speed;danger.fz=c.vz/c.speed;danger.reach=clamp(9+c.speed*1.25,14,64);
}
function think(a,w,list,dt,beat){
 route(a,dt);
 const settleRate=1-Math.exp(-dt*5.25);
 a.pushX=a.pushZ=0;
 let near=false,mode=a.home?'stand':'walk',lookX=0,lookZ=0,look=false,lean=0;
 if(danger.on&&Math.abs(a.y-danger.y)<2.6){
   const rx=a.x-danger.x,rz=a.z-danger.z,ahead=rx*danger.fx+rz*danger.fz,side=rz*danger.fx-rx*danger.fz,d=Math.hypot(rx,rz);
   if(d<danger.reach){
     const time=ahead/danger.speed,inLine=Math.abs(side)<2.4+danger.speed*.012;
     if(ahead>-2.4&&inLine&&(time<1.25+a.nerve*.55||d<5.4)){
       // Step out of the lane on the side that has room.
       const need=3.15+danger.speed*.014-Math.abs(side);let s=Math.sign(side)||(a.seed>.5?1:-1);
       if(!open(a.x-danger.fz*s*need,a.z+danger.fx*s*need))s=-s;
       const reach=s===Math.sign(side)?need:need+2*Math.abs(side);
       a.ex=clamp(a.x-a.tx-danger.fz*s*reach,-6,6);a.ez=clamp(a.z-a.tz+danger.fx*s*reach,-6,6);
       mode='dodge';a.hold=.5+a.nerve*.9;
     }else if(ahead>-3&&Math.abs(side)<6.4&&danger.speed>4&&time<.95+a.nerve*.85){
       mode='watch';a.hold=.35+a.nerve*.85;lean=.13*clamp(1.2-Math.abs(side)/6,0,1);
     }
     if(d<danger.reach*.8){look=true;lookX=-rx;lookZ=-rz;}
     near=true;
   }
 }
 if(a.hold>0){a.hold-=dt;if(mode==='walk'||mode==='stand')mode=a.mode==='dodge'?'watch':a.mode==='watch'?'watch':mode;}
 a.mode=mode;
 const avoid=(x,z,range,gain=1)=>{
   const dx=a.tx+a.ox-x,dz=a.tz+a.oz-z,r2=dx*dx+dz*dz;
   if(r2>=range*range)return;
   const dist=Math.sqrt(r2)||.01,f=(range-dist)/range*gain,turn=Math.sign(dz*a.dx-dx*a.dz)||1;
   a.pushX+=f*(dx/dist*.91-turn*a.dz*.83);a.pushZ+=f*(dz/dist*.91+turn*a.dx*.83);
 };
 if(Math.abs(w.h-a.y)<2.45){
   avoid(w.x+w.vx*.12,w.z+w.vz*.12,w.driving?3.6:a.home?1.25:2.21);
   const dx=w.x-a.x,dz=w.z-a.z,d=Math.hypot(dx,dz);
   if(!look&&d<4.6&&a.seed>.35){look=true;lookX=dx;lookZ=dz;}
   // A hard suit landing makes people stop and look.
   if(w.impact&&w.clock-w.impact.time<.12&&d<8.5&&w.impact.force>.55){a.mode=mode='watch';a.hold=.5+a.nerve;lean=.12;}
 }else if(!look&&w.hover&&a.nerve>.45&&Math.hypot(w.x-a.x,w.z-a.z)<17){look=true;lookX=w.x-a.x;lookZ=w.z-a.z;}
 for(const car of w.cars)if(car!==w.driving&&Math.abs(car.y-a.y)<2)avoid(car.x,car.z,3.2);
 const gx=Math.floor(a.x/3),gz=Math.floor(a.z/3);
 for(let i=-1;i<2;i++)for(let j=-1;j<2;j++)for(let k=buckets[slot((gx+i)*3+1,(gz+j)*3+1)];k>=0;k=chain[k]){
   const b=list[k];if(b===a||Math.abs(b.y-a.y)>2||Math.abs(b.x-a.x)>2.6||Math.abs(b.z-a.z)>2.6)continue;
   if(a.home&&b.home)continue;
   avoid(b.x+b.dx*.39*b.pace,b.z+b.dz*.39*b.pace,b.umbrella&&a.umbrella?1.9:1.36,a.home?.35:1);
 }
 if(!a.home&&!a.y){
   const poleX=Math.round(a.tx/56)*56,poleZ=Math.round(a.tz/56)*56;
   for(const s of [-1,1])avoid(poleX+s*8.64,poleZ+s*10.4,1.22);
 }
 const evading=mode==='dodge',calm=mode==='walk'||mode==='stand';
 if(calm){a.ex=Math.abs(a.ex)<.02?0:a.ex*Math.exp(-dt*1.1);a.ez=Math.abs(a.ez)<.02?0:a.ez*Math.exp(-dt*1.1);}
 const goalX=clamp(a.pushX,-1.2,1.2)*(calm?1:.4)+a.ex,goalZ=clamp(a.pushZ,-1.2,1.2)*(calm?1:.4)+a.ez;
 // Sidesteps are fast but bounded, so nobody jumps between two frames.
 const top=evading?(5.6+danger.speed*.03)*Math.min(dt,beat):1.9*dt,mx=goalX-a.ox,mz=goalZ-a.oz,ml=Math.hypot(mx,mz)||1,step=Math.min(top,ml*(evading?1-Math.exp(-dt*13):settleRate));
 a.ox+=mx/ml*step;a.oz+=mz/ml*step;
 a.pace=follow(a.pace,mode==='walk'?1:0,mode==='walk'?2.6:9,dt);
 let x=a.tx+a.ox,z=a.tz+a.oz;
 if(!a.y&&!open(x,z)){ // stay on the pavement side of every facade
   const cx=(Math.floor(x/56)+.5)*56,cz=(Math.floor(z/56)+.5)*56;
   if(Math.abs(x-cx)>Math.abs(z-cz))x=cx+Math.sign(x-cx)*16.76;else z=cz+Math.sign(z-cz)*16.76;
   a.ox=x-a.tx;a.oz=z-a.tz;
 }
 if(a.fresh){a.vx=(x-a.x)/dt;a.vz=(z-a.z)/dt;}else{a.fresh=true;a.vx=a.vz=0;}
 a.x=x;a.z=z;
 const speed=Math.min(7,Math.hypot(a.vx,a.vz));
 let azimuth=Math.atan2(-a.dx-a.pushX*.52,-a.dz-a.pushZ*.52);
 if(evading&&speed>1.2)azimuth=Math.atan2(-a.vx,-a.vz);
 else if(mode==='watch'&&look)azimuth=Math.atan2(-lookX,-lookZ);
 else if(a.home&&speed<.35)azimuth=a.home[2];
 if(a.started===undefined){a.started=true;a.yaw=azimuth;}
 a.yaw+=wrap(azimuth-a.yaw)*(1-Math.exp(-dt*(evading?14:mode==='watch'?7:5.25)));
 let gaze=0;if(look)gaze=clamp(wrap(Math.atan2(-lookX,-lookZ)-a.yaw),-1.15,1.15);
 a.gaze=follow(a.gaze,gaze,look?8:3,dt);a.lean=follow(a.lean,lean,lean?16:4,dt);a.near=near;
 // Pick a clip from what the feet are really doing.
 const name=speed>2.9&&!a.umbrella?'run':speed>.32?(a.umbrella?'walk_umbrella':'walk'):a.umbrella?'idle_umbrella':mode==='watch'||evading?'idle':a.still||'idle';
 return {name,speed};
}
function animate(a,clips,name,speed,dt){
 const clip=clips(name),moving=/^(walk|run)/.test(name);
 if(a.now.clip!==clip){
   if(a.blend>.5||a.was.clip===clip){const t=a.was;a.was=a.now;a.now=t;}
   a.now.clip=clip;a.now.phase=moving&&/walk|run/.test(a.was.kind||'')?a.was.phase:a.seed;a.now.kind=name;a.blend=1-Math.min(1,a.blend>.5?1:a.blend);
 }
 a.blend=Math.min(1,a.blend+dt*(moving?5.2:4.2));
 for(const s of [a.was,a.now]){
   const walk=/^(walk|run)/.test(s.kind||''),d=walk?Math.max(.25,speed)/(s.clip.stride*a.size):a.tempo/s.clip.duration;
   s.phase=(s.phase+d*dt)%1;
 }
}
function transferLight(scene){
 const u={power:{value:0},clock:{value:0}};
 const material=new T.ShaderMaterial({uniforms:u,transparent:true,side:T.DoubleSide,blending:T.AdditiveBlending,depthWrite:false,
 vertexShader:`varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`varying vec2 st;uniform float power,clock;void main(){
   float fine=pow(max(0.,sin(st.x*452.39)),11.);
   float rings=pow(max(0.,cos(14.*st.y-clock*8.)),36.);
   float light=(.052+.47*pow(st.y,4.)+.12*fine+.48*rings+.8*exp(-st.y*54.));
   gl_FragColor=vec4(.035,.74,1.27,light*power);
 }`});
 const beam=new T.Mesh(new T.CylinderGeometry(.52,1.12,1,44,1,true),material);scene.add(beam);
 return w=>{
   beam.visible=w.beam>.001;
   if(!beam.visible)return;
   const height=Math.max(.1,w.shipY-w.takeHeight-.31);
   beam.scale.y=height;beam.position.set(w.x,w.takeHeight+.036+height*.5,w.z);
   u.power.value=w.beam;u.clock.value=w.q;
 };
}
// Distance bands in metres. Each band has its own mesh detail and its own
// refresh interval; people in the path of a car are always refreshed at once.
export const bands=[{to:12.5,every:1},{to:33,every:2},{to:62,every:4},{to:Infinity,every:8}];
export async function createPeople(scene,pilot,tick,mobile=false){
 const walkers=population(),capacity=mobile?80:168,citizens=await createCitizens(scene,tick,capacity),beam=transferLight(scene);
 const idle=citizens.clip('idle');
 for(const a of walkers){a.was={clip:idle,phase:a.seed,kind:'idle'};a.now={clip:idle,phase:a.seed,kind:'idle'};a.blend=1;route(a,0);a.x=a.tx;a.z=a.tz;if(a.route)a.y=a.route.y;}
 citizens.dress(walkers);
 const shade=new T.ShaderMaterial({transparent:true,depthWrite:false,vertexShader:`
   varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);}`,
   fragmentShader:`varying vec2 st;void main(){float r=length((st-.5)*2.);gl_FragColor=vec4(.002,.004,.011,.83*(1.-smoothstep(.06,.99,r)));}`});
 const shadows=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),shade,capacity),local=new T.Matrix4();
 shadows.frustumCulled=false;shadows.name='Pavement shadows';scene.add(shadows);
 const state={total:walkers.length,visible:0,umbrellas:0,pose:'idle',player:false,near:0,mid:0,far:0,updates:0,watching:0,dodging:0,source:citizens.source,budget:capacity};
 const shown=[],order=(a,b)=>a.range-b.range;
 let last=null,previous=null,frame=0;
 function update(w,camera,view={}){
   if(previous!==w){last=null;previous=w;}
   const dt=last===null?1/60:clamp(w.clock-last,0,.1);last=w.clock;frame++;
   const light=w.beam||0;beam(w);shadows.count=0;
   const c=camera.position,e=camera.matrixWorld.elements;
   // Auto quality lowers its render scale when frames run long. Follow it.
   const strain=view.quality==='low'?.55:view.quality==='auto'?clamp((view.scale||1)*1.25-.25,.5,1):1;
   const limit=Math.round(capacity*strain),reach=83*(.72+.28*strain),detail=.62+.38*strain;
   const wide=Math.tan(camera.fov*Math.PI/360)*camera.aspect;
   if(w.cars)watchCar(w);else danger.on=false;
   if(w.cars)index(walkers);
   shown.length=0;state.updates=state.watching=state.dodging=0;
   for(const a of walkers){
     const dx=a.x-c.x,dy=a.y+1-c.y,dz=a.z-c.z,range=Math.hypot(dx,dy,dz);
     const depth=-(dx*e[8]+dy*e[9]+dz*e[10]),across=Math.abs(dx*e[0]+dy*e[1]+dz*e[2]);
     const visible=range<reach&&depth>-1.5&&across<Math.max(0,depth)*wide+2.2;
     a.range=range;a.debt+=dt;
     const alert=danger.on&&Math.abs(a.x-danger.x)<danger.reach&&Math.abs(a.z-danger.z)<danger.reach;
     let band=0;while(range>bands[band].to*(band<2?detail:1))band++;
     a.band=Math.min(2,band);
     const every=!visible&&!alert?8:alert||a.mode==='dodge'||a.mode==='watch'?1:bands[band].every;
     if(w.cars&&((frame+a.id)%every===0||a.fresh===undefined)){
       const step=Math.min(.14,a.debt);
       if(range<150||alert){const {name,speed}=think(a,w,walkers,step,dt);animate(a,citizens.clip,name,speed,step);}
       else{route(a,a.debt);a.x=a.tx+a.ox;a.z=a.tz+a.oz;a.fresh=false;}
       a.debt=0;state.updates++;
     }
     if(a.mode==='dodge')state.dodging++;else if(a.mode==='watch')state.watching++;
     // Fade in at the edge of view, and out of the lens when it brushes past.
     a.fade=follow(a.fade,visible?1:0,visible?7:99,dt)*smoothstep(range,.55,1.15);
     if(visible)shown.push(a);
   }
   shown.sort(order);
   if(shown.length>limit)shown.length=limit;
   citizens.begin();state.near=state.mid=state.far=state.umbrellas=0;
   for(const a of shown){
     const x=a.x+a.vx*a.debt,z=a.z+a.vz*a.debt,soft=1-smoothstep(a.range,reach*.88,reach),keep=a.fade;
     a.fade=Math.min(keep,soft);citizens.add(a,a.band,x,z);a.fade=keep;
     if(a.band===0)state.near++;else if(a.band===1)state.mid++;else state.far++;
     if(a.umbrella)state.umbrellas++;
     const r=a.size*.98;local.makeScale(r*1.16,1,r*.8);local.setPosition(x,a.y+.019,z);shadows.setMatrixAt(shadows.count++,local);
   }
   citizens.finish();state.visible=shown.length;state.budget=limit;
   pilot.update(w,camera);
   state.player=pilot.avatar.visible;
   const motion=clamp(w.speed/5.6,0,1);
   state.pose=w.driving?'drive':light>.2?'boarding':w.hover?'hover':!w.grounded?'jump':motion>.1?w.run>.55?'run':'walk':'idle';
   shadows.instanceMatrix.needsUpdate=true;
 }
 return {update,state,walkers,citizens,mirror:on=>citizens.mirror(on)};
}
