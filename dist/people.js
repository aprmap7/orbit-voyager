import * as T from './vendor/three.module.min.js';
import {rng} from './random.js';

const TAU=Math.PI*2, {clamp,lerp,smoothstep}=T.MathUtils;
const cyan=[.032,1.68,2.74],pink=[2.34,.037,.56],orange=[2.5,.53,.037],violet=[.69,.19,2.38],lime=[.14,1.65,.83];
const accents=[cyan,pink,orange,violet,lime];
const graphite=[.018,.032,.067],rubber=[.008,.011,.028],ivory=[.68,.8,.91],slate=[.067,.117,.188],copper=[.61,.115,.021];
const coats=[graphite,[.37,.038,.136],[.035,.127,.23],[.39,.27,.17],[.091,.05,.19],[.23,.27,.31],[.053,.23,.23]];
const complexions=[[.38,.146,.073],[.72,.39,.24],[.23,.085,.038],[.59,.32,.226]];
const vert=`
 attribute vec4 tint;
 varying vec4 pigment;
 varying vec3 P,N,local;
 varying vec2 st;
 void main(){
   pigment=tint;local=position;st=uv;
   vec4 world=instanceMatrix*vec4(position,1.);
   P=world.xyz;
   mat3 m=mat3(instanceMatrix);
   N=normalize(m*(normal/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));
   gl_Position=projectionMatrix*viewMatrix*world;
 }`;
const frag=`
 uniform float alpha;
 varying vec4 pigment;
 varying vec3 P,N,local;
 varying vec2 st;
 void main(){
   if(alpha<.999&&fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005838))))>alpha)discard;
   vec3 n=normalize(N)*(gl_FrontFacing?1.:-1.);
   vec3 v=normalize(cameraPosition-P),r=reflect(-v,n);
   float rim=pow(1.-max(0.,dot(n,v)),2.7);
   vec3 edge=vec3(.025,.81,1.94)*max(0.,n.x)+vec3(1.86,.035,.42)*max(0.,-n.x);
   vec3 cloth=pigment.rgb*(.34+.31*n.y+.28*max(0.,dot(n,normalize(vec3(.56,.7,.43)))));
   cloth+=edge*(.047+.28*rim)+vec3(.077,.106,.209)*max(0.,r.y)*(.15+rim);
   cloth+=vec3(.44,.15,.037)*pow(max(0.,dot(r,normalize(vec3(-.62,.53,.6)))),20.);
   float mode=pigment.a;
   if(mode>.5&&mode<1.5)cloth=pigment.rgb*(.84+.44*rim);
   if(mode>1.5&&mode<2.5){
     float stripe=pow(max(0.,1.-abs(.13-r.y+.14*r.x)*4.),4.);
     cloth=vec3(.002,.023,.068)+vec3(.007,.43,.67)*max(0.,.64-r.y)+edge*rim*.73+stripe*vec3(.28,1.49,2.1);
   }
   if(mode>2.5&&mode<3.5&&local.z>0.){
     vec2 uv=local.xy*2.;
     float wing=abs(abs(uv.x)*.96+.07-uv.y);
     float print=(1.-smoothstep(.066,.123,wing))*step(abs(uv.x),.56);
     print+=step(abs(uv.x),.09)*step(-.53,uv.y)*step(uv.y,.15);
     cloth=mix(cloth,vec3(.22,1.4,1.93),clamp(print,0.,1.));
   }
   if(mode>3.5){
     float seams=abs(fract(st.x*10.+.5)-.5);
     cloth+=pigment.rgb*(.19+.11*sin(st.x*62.832))+.014;
     cloth+=pigment.rgb*(1.7*step(st.y,.043)+.53*(1.-smoothstep(.004,.026,seams)));
   }
   float d=length(P-cameraPosition);
   gl_FragColor=vec4(mix(vec3(.024,.062,.12),cloth,exp(-max(0.,d-6.)*.008)),1.);
 }`;
const up=new T.Vector3(0,1,0),dir=new T.Vector3(),p=new T.Vector3(),scale=new T.Vector3();
const world=new T.Matrix4(),local=new T.Matrix4(),quat=new T.Quaternion(),rot=new T.Euler();
const signPow=(x,k)=>Math.sign(x)*Math.pow(Math.abs(x),k);
function suitForm(detail){
 const g=new T.SphereGeometry(.5,detail?18:9,detail?12:6),a=g.attributes.position;
 for(let i=0;i<a.count;i++){
   const x=a.getX(i),y=a.getY(i),z=a.getZ(i);
   a.setXYZ(i,signPow(2*x,.68)*.5,signPow(2*y,.59)*.5,signPow(2*z,.68)*.5);
 }
 g.computeVertexNormals();return g;
}
function canopy(){
 const g=new T.SphereGeometry(1,40,6,0,TAU,0,Math.PI*.5),a=g.attributes.position,uv=g.attributes.uv;
 for(let i=0;i<a.count;i++){
   const t=uv.getX(i)*TAU*10;
   a.setY(i,a.getY(i)*.32-.033*Math.cos(t)*(1-uv.getY(i)));
 }
 g.computeVertexNormals();return g;
}
function instances(scene,geo,mat,max,name){
 const mesh=new T.InstancedMesh(geo,mat,max);
 const paint=new T.InstancedBufferAttribute(new Float32Array(4*max),4).setUsage(T.DynamicDrawUsage);
 geo.setAttribute('tint',paint);mesh.frustumCulled=false;mesh.count=0;mesh.name=name;
 mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(mesh);
 return {mesh,paint};
}
function rig(scene){
 const mat=new T.ShaderMaterial({vertexShader:vert,fragmentShader:frag,side:T.DoubleSide,uniforms:{alpha:{value:1}}});
 const label='Commuters';
 const shells=instances(scene,suitForm(false),mat,128*36,label+' · tailoring');
 const tubes=instances(scene,new T.CylinderGeometry(.44,.5,1,7),mat,128*17,label+' · limbs');
 const shade=instances(scene,canopy(),mat,128,'Umbrellas');
 const sets=shade?[shells,tubes,shade]:[shells,tubes];
 function issue(set,paint,mode){
   local.compose(p,quat,scale).premultiply(world);
   const j=set.mesh.count++;
   set.mesh.setMatrixAt(j,local);
   set.paint.setXYZW(j,paint[0],paint[1],paint[2],mode);
 }
 function part(x,y,z,w,h,d,color,mode=0,rx=0,ry=0,rz=0,set=shells){
   p.set(x,y,z);scale.set(w,h,d);quat.setFromEuler(rot.set(rx,ry,rz,'YXZ'));issue(set,color,mode);
 }
 function link(ax,ay,az,bx,by,bz,width,color,mode=0){
   dir.set(bx-ax,by-ay,bz-az);
   scale.set(width,dir.length()+.012,width);quat.setFromUnitVectors(up,dir.normalize());
   p.set((ax+bx)*.5,(ay+by)*.5,(az+bz)*.5);issue(tubes,color,mode);
 }
 function pose(a){
   const {x,y,z,yaw,size,coat,accent,step,move,run,air,umbrella,skin}=a;
   const jump=a.jump||0,walk=move*(1-air),sway=Math.sin(step),cycle=Math.cos(step);
   const bob=.029*Math.cos(step*2)*walk+.008*Math.sin(a.time*2.1);
   const hips=.907+bob-.042*run-.057*air,lean=.057*walk+.119*run+.063*air;
   const twist=.15*sway*walk,spine=hips+.349,shoulders=hips+.469;
   world.makeRotationY(yaw);world.scale(scale.setScalar(size));world.setPosition(x,y,z);
   part(0,hips,.005,.356,.236,.248,graphite);
   part(0,hips+.142,-lean*.41,.37,.286,.247,coat,0,-lean);
   part(0,spine,-lean,.476,.398,.316,coat,0,-lean,twist,-sway*.036*walk);
   part(0,hips+.057,-lean*.27,.388,.067,.269,rubber);
   part(0,shoulders+.104,-lean,.297,.14,.271,coat,0,-.14);
   const head=shoulders+.267;
   {
     part(0,head-.023,-lean-.012,.239,.291,.253,skin);
     part(0,head+.059,-lean+.006,.264,.174,.272,a.hair);
     part(0,head-.005,-lean-.125,.251,.062,.065,accent,1);
     part(0,shoulders-.017,-lean+.15,.312,.033,.025,accent,1);
     part(0,spine+.018,-lean-.143,.042,.31,.04,accent,1);
     part(0,head+.104,-lean-.025,.286,.028,.218,graphite);
     part(.178,hips+.074,.004,.103,.15,.142,slate);
     if(a.long)part(0,hips-.028,.01,.448,.36,.32,coat);
     else part(.07,spine-.035,-lean+.171,.287,.28,.116,slate);
   }
   for(const s of [-1,1]){
     const phase=sway*s,footfall=Math.max(0,cycle*s);
     const stride=phase*walk*(.296+.104*run);
     const lift=walk*footfall*(.132+.099*run);
     const tuck=air*(s>0?.197:.074)+jump*(s>0?.12:.033);
     const ankleY=.124+lift+tuck,ankleZ=-stride+.031+air*(s>0?-.126:.177);
     const hipX=.104*s,footX=s*(.113+.054*air);
     const kneeY=(hips+ankleY)*.50+.018;
     const kneeZ=ankleZ*.49-.07-.168*lift-.157*air-.052*run;
     link(hipX,hips,.01,footX,kneeY,kneeZ,.185,a.legs);
     link(footX,kneeY,kneeZ,footX,ankleY,ankleZ,.139,a.legs);
     part(footX,ankleY-.05,ankleZ-.046,.157,.139,.276,rubber,0,.17*footfall*walk);
     const carry=umbrella&&s===1;
     const upperX=s*.226,upperZ=-lean-.051*s*twist;
     const swing=.203*phase*walk;
     const elbowX=s*(.289+.145*air+.046*run),elbowY=shoulders-.251+.059*run+.09*air;
     const elbowZ=upperZ+swing*.68+.043+.09*run+.048*air;
     const handX=s*(.303+.229*air+.027*run),handY=carry?shoulders-.093:elbowY-.232+.20*run+.116*air;
     const handZ=carry?-.28:elbowZ+swing*.71-.109-.132*run-.061*air;
     link(upperX,shoulders,upperZ,elbowX,elbowY,elbowZ,.155,coat);
     part(upperX,shoulders-.024,upperZ,.187,.037,.218,accent,1);
     part(upperX,shoulders,upperZ,.178,.168,.206,coat);
     link(elbowX,elbowY,elbowZ,handX,handY,handZ,.129,coat);
     part(handX,handY,handZ,.106,.137,.116,skin);
     if(carry){
       link(handX,handY-.075,handZ,.14,2.29+bob,-.137,.024,slate);
       part(.134,2.003+bob,-.115,.756,1,.756,a.parasol,4,.055,0,-.076,shade);
       part(.145,2.326+bob,-.11,.064,.078,.064,accent,1);
     }
   }
 }
 return {begin(a=1){mat.uniforms.alpha.value=a;for(const g of sets)g.mesh.count=0;},
   pose,finish(){for(const g of sets){
     const length=g.mesh.count;g.mesh.visible=length>0;
     if(length){g.mesh.instanceMatrix.clearUpdateRanges();g.mesh.instanceMatrix.addUpdateRange(0,length*16);
       g.paint.clearUpdateRanges();g.paint.addUpdateRange(0,length*4);
       g.paint.needsUpdate=g.mesh.instanceMatrix.needsUpdate=true;}
   }}};
}
// Each path stays on the 3 m pavement or a painted crossing at ±9.7 m.
// Distances run around a closed perimeter, independent of the render rate.
function pedestrians(){
 const random=rng(804119),all=[];
 function loop(x0,z0,x1,z1,count,first=0){
   const w=x1-x0,h=z1-z0,total=2*(w+h);
   for(let j=0;j<count;j++){
     const i=all.length,step=TAU*random(),k=i%5;
     const umbrella=i%3===0||i%7===5;
     const lane=(random()-.5)*1.05;
     const tint=accents[k];
     all.push({x0,z0,x1,z1,w,h,total,along:(first+total*j/count+random()*2.5)%total,
       rate:(1.03+.58*random())*((j+i%3)%2===0?1:-1),x:0,y:0,z:0,yaw:0,step,move:1,
       run:0,air:0,umbrella,accent:tint,parasol:tint.map(x=>x*(.16+.12*random())),
       hair:[graphite,[.15,.047,.024],rubber,[.39,.24,.13]][i%4],coat:coats[i%coats.length],
       skin:complexions[i%4],legs:i%2?slate:graphite,long:i%3===1,lane,ox:0,oz:0,
       size:.906+.13*random(),time:0});
   }
 }
 for(let x=-3;x<3;x++)for(let z=-3;z<3;z++){
   const near=Math.abs(x+.5)<1.55&&Math.abs(z+.5)<1.55;
   loop(x*56+9.87,z*56+9.87,x*56+46.13,z*56+46.13,near?4:2,random()*30);
 }
 loop(-9.68,-9.68,9.68,9.68,8,4);
 loop(-46.25,9.62,46.25,46.38,9,25);
 loop(-9.67,-102.32,9.67,46.26,11,15);
 loop(-46.27,-46.22,46.22,-9.72,9,7);
 for(const s of [-1,1])for(const k of [-112,-56,56,112])
   loop(k-9.68,s*56-9.68,k+9.68,s*56+9.68,4,9);
 return all;
}
function route(a,t){
 const d=a.along=(a.along+a.rate*t+a.total)%a.total;
 let x,z,dx=0,dz=0;
 if(d<a.w){x=a.x0+d;z=a.z0;dx=1;}
 else if(d<a.w+a.h){x=a.x1;z=a.z0+d-a.w;dz=1;}
 else if(d<2*a.w+a.h){x=a.x1-(d-a.w-a.h);z=a.z1;dx=-1;}
 else{x=a.x0;z=a.z1-(d-2*a.w-a.h);dz=-1;}
 a.tx=x-dz*a.lane;a.tz=z+dx*a.lane;
 a.dx=dx*Math.sign(a.rate);a.dz=dz*Math.sign(a.rate);
}
function crowdStep(list,w,dt){
 const avoid=(a,x,z,range)=>{
   const dx=a.tx+a.ox-x,dz=a.tz+a.oz-z,r2=dx*dx+dz*dz;
   if(r2>=range*range)return;
   const dist=Math.sqrt(r2)||.01,f=(range-dist)/range;
   const side=Math.sign(dz*a.dx-dx*a.dz)||1;
   a.pushX+=f*(dx/dist*.91-side*a.dz*.83);
   a.pushZ+=f*(dz/dist*.91+side*a.dx*.83);
 };
 for(const a of list)route(a,dt);
 const follow=1-Math.exp(-dt*5.25);
 for(const a of list){
   const nearby=Math.abs(w.x-a.tx)<69&&Math.abs(w.z-a.tz)<69;
   a.pushX=a.pushZ=0;
   if(nearby){
     if(w.h<2.45)avoid(a,w.x+w.vx*.12,w.z+w.vz*.12,w.driving?4.5:2.21);
     if(w.cars)for(const car of w.cars)avoid(a,car.x,car.z,3.54);
     for(const b of list){
       if(b===a||Math.abs(b.tx-a.tx)>2.6||Math.abs(b.tz-a.tz)>2.6)continue;
       avoid(a,b.tx+b.ox+b.dx*.39,b.tz+b.oz+b.dz*.39,b.umbrella&&a.umbrella?1.96:1.42);
     }
     const poleX=Math.round(a.tx/56)*56,poleZ=Math.round(a.tz/56)*56;
     for(const s of [-1,1])avoid(a,poleX+s*8.64,poleZ+s*10.4,1.22);
   }
   a.ox+=(clamp(a.pushX,-1.2,1.2)-a.ox)*follow;
   a.oz+=(clamp(a.pushZ,-1.2,1.2)-a.oz)*follow;
   const x=a.tx+a.ox,z=a.tz+a.oz;
   const azimuth=Math.atan2(-a.dx-a.pushX*.52,-a.dz-a.pushZ*.52);
   if(!a.time)a.yaw=azimuth;
   a.yaw+=Math.atan2(Math.sin(azimuth-a.yaw),Math.cos(azimuth-a.yaw))*follow;
   a.x=x;a.z=z;a.time+=dt;a.step+=Math.abs(a.rate)*dt*4.49;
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
export function createPeople(scene,pilot){
 const locals=rig(scene),walkers=pedestrians(),beam=transferLight(scene);
 const shade=new T.ShaderMaterial({transparent:true,depthWrite:false,vertexShader:`
   varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);}`,
   fragmentShader:`varying vec2 st;void main(){float r=length((st-.5)*2.);gl_FragColor=vec4(.002,.004,.011,.83*(1.-smoothstep(.06,.99,r)));}`});
 const shadows=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),shade,132);
 shadows.frustumCulled=false;shadows.name='Pavement shadows';scene.add(shadows);
 function shadow(x,z,r){local.makeScale(r*1.16,1,r*.8);local.setPosition(x,.019,z);shadows.setMatrixAt(shadows.count++,local);}
 const state={total:walkers.length,visible:0,umbrellas:0,pose:'idle',player:false};
 let last=null,previous=null;
 function update(w,camera){
   if(previous!==w){last=null;previous=w;}
   const dt=last===null?1/60:clamp(w.clock-last,0,.1);last=w.clock;
   const light=w.beam||0;beam(w);shadows.count=0;
   const c=camera.position;
   const e=camera.matrixWorld.elements;
   if(c.y<115)crowdStep(walkers,w,dt);
   locals.begin();let count=0,covers=0;
   if(c.y<88)for(const a of walkers){
     const dx=a.x-c.x,dz=a.z-c.z;
     if(dx*dx+dz*dz>83*83||dx*e[8]+dz*e[10]+(1-c.y)*e[9]>2.6||count>=124)continue;
     locals.pose(a);shadow(a.x,a.z,a.size);count++;if(a.umbrella)covers++;
   }
   locals.finish();state.visible=count;state.umbrellas=covers;
   pilot.update(w,camera);
   state.player=pilot.avatar.visible;
   const motion=clamp(w.speed/5.6,0,1);
   state.pose=w.driving?'drive':light>.2?'boarding':w.hover?'hover':!w.grounded?'jump':motion>.1?w.run>.55?'run':'walk':'idle';
   shadows.instanceMatrix.needsUpdate=true;
 }
 return {update,state};
}
