import * as T from './vendor/three.module.min.js';
import {blocks} from './surface.js';
import {rng} from './random.js';

// Perimeter districts share the 56 m street grid of Mir City. Only the visible
// neighbourhood is kept in memory. Tile origins wrap below the horizon haze.
const vertex=`
 attribute vec4 parcel;
 uniform vec2 origin;
 uniform float span,cell;
 varying vec3 face,unit,dimensions;
 varying float ident,range;
 void main(){
   vec2 tile=parcel.xy+origin;
   vec2 n=mod(tile+span*.5,span)-span*.5;
   vec2 id=floor((n-origin)/cell);
   float seed=fract(dot(fract(id*vec2(.3183099,.4142136)),vec2(14.4,6.87)));
   float f=parcel.z;
   float width=parcel.w;
   dimensions=vec3(width,f,width*.915);
   face=normal;
   ident=seed;
   unit=position+.5;
   vec3 p=position*dimensions+vec3(n.x,f*.5,n.y);
   range=length(p-cameraPosition);
   gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
 }`;
const fragment=`
 varying vec3 face,unit,dimensions;
 varying float ident,range;
 uniform float time,ceiling,span,cell;
 uniform vec2 origin;
 float hash(vec2 p){vec3 v=fract(p.xyx*.1031);v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
 void main(){
   float roof=step(.5,face.y);
   float u=abs(face.x)>.5?unit.z:unit.x;
   vec2 grid=vec2(u*12.,unit.y*dimensions.y*.23);
   vec2 fw=fwidth(grid);
   vec2 line=abs(fract(grid)-.5);
   float lit=hash(floor(grid)+ident*105.);
   float cut=(1.-smoothstep(.29,.46,line.y))*(1.-smoothstep(.34,.48,line.x));
   float windows=mix(cut*step(.53,lit),.235,smoothstep(.34,1.72,fw.y));
   vec3 neon=mix(vec3(.023,.35,.84),vec3(.82,.041,.235),smoothstep(.42,.77,ident));
   if(ident>.81)neon=vec3(1.24,.478,.068);
   float edge=min(u,1.-u);
   vec3 glass=vec3(.005,.012,.032)*(.75+unit.y*1.41);
   glass+=mix(vec3(.125,.28,.53),neon,lit)*windows*(.136+.56*lit);
   glass+=neon*(1.-smoothstep(.015,.077,edge))*step(.52,ident)*.69;
   float crown=1.-smoothstep(.007,.036,abs(unit.y-.944));
   glass+=neon*crown*(.23+ident*.93);
   vec2 r=abs(unit.xz-.5);
   float rim=max(r.x,r.y);
   float bar=step(.39,rim)*(1.-smoothstep(.445,.51,rim));
   float beacon=step(.94,ident)*step(.72,sin(time*3.+ident*77.));
   vec3 top=vec3(.012,.028,.059)+neon*(bar*(.18+.54*ident)+.11*step(.25,rim));
   top+=vec3(3.2,.07,.024)*beacon*(1.-smoothstep(0.,.114,rim));
   vec3 color=mix(glass,top,roof);
   float d=cameraPosition.y;
   float farEdge=sqrt(max(0.,range*range-d*d));
   float fade=(1.-smoothstep(.28,.48,farEdge/span))*ceiling;
   if(cell>100.)fade*=smoothstep(1010.,1510.,farEdge);else fade*=1.-smoothstep(1050.,1520.,farEdge);
   if(fade<.003)discard;
   float haze=exp(-max(0.,range-110.)*.00054);
   gl_FragColor=vec4(mix(vec3(.019,.063,.154),color,.14+.86*haze),fade);
 }`;

function district(scene,cell,count,tick,ceiling){
 const seed=rng(cell*8851),units=[],width=cell*count;
 const core=new Map(blocks.map(o=>[o.x+','+o.z,o.h]));
 for(let i=-count/2;i<count/2;i++)for(let j=-count/2;j<count/2;j++){
   const x=(i+.5)*cell,z=(j+.5)*cell;
   let h=core.get(x+','+z)??(18+seed()*61+Math.pow(seed(),7)*170)*(cell/56)**.53;
   const size=cell*(core.has(x+','+z)?.638:.39+.34*seed());
   units.push(x,z,h,size);
   if(h>101)units.push(x,z,h*(1.04+.16*seed()),size*.52);
   if(h>152)units.push(x,z,h*1.19,2.15);
 }
 const geo=new T.InstancedBufferGeometry().copy(new T.BoxGeometry());
 geo.instanceCount=units.length/4;
 geo.setAttribute('parcel',new T.InstancedBufferAttribute(new Float32Array(units),4));
 const origin=new T.Vector2();
 const material=new T.ShaderMaterial({uniforms:{time:tick,ceiling,span:{value:width},cell:{value:cell},origin:{value:origin}},
   vertexShader:vertex,fragmentShader:fragment,transparent:true,depthWrite:true});
 const mesh=new T.Mesh(geo,material);mesh.name='Mir · '+cell+' m district';mesh.frustumCulled=false;
 mesh.renderOrder=cell===56?2:1;scene.add(mesh);
 return origin;
}

// Segmented habitats in metres. Both faces of each solar rack are visible.
function halo(scene,scale,x,y,z,tilt,seed){
 const wheel=new T.Group();scene.add(wheel);wheel.position.set(x,y,z);wheel.scale.setScalar(scale);
 wheel.rotation.set(tilt,.14,seed,'YXZ');
 const count=112,parts=[];
 const steel=[.099,.174,.279],aqua=[.09,1.78,3.04],copper=[2.84,.42,.039],white=[.637,.751,.847],dark=[.015,.036,.073];
 function add(angle,r,dx,dy,dz,ink,height=0){
   parts.push({angle,x:Math.cos(angle)*r,z:Math.sin(angle)*r,height,dx,dy,dz,ink});
 }
 for(let j=0;j<count;j++){
   const a=Math.PI*2*j/count;
   add(a,1,.082,.069,.057,j%4?steel:white);
   add(a,1.043,.013,.012,.054,j%8===0?copper:aqua,.011);
   add(a,.856,.012,.022,.049,j%3?steel:aqua);
   if(j%4===0){add(a,1.098,.13,.025,.095,dark);add(a,1.153,.012,.027,.094,white);}
   if(j%14===0){
     add(a,.56,.828,.016,.022,white);
     add(a,.287,.129,.031,.045,copper);
     add(a,1.018,.133,.127,.084,steel);add(a,1.018,.08,.019,.086,aqua,.046);
   }
 }
 add(0,0,.32,.123,.32,steel);add(0,0,.17,.185,.17,white);add(0,0,.081,.61,.081,steel);add(0,0,.088,.029,.088,copper,.311);
 const geo=new T.BoxGeometry(),mat=new T.ShaderMaterial({
   vertexShader:`varying vec3 tint;void main(){vec3 v=normalize(mat3(modelMatrix*instanceMatrix)*normal);
     tint=instanceColor*(.34+.925*max(0.,dot(v,normalize(vec3(-.5,.8,.4)))));
     gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.);}`,
   fragmentShader:`varying vec3 tint;uniform float amount;void main(){gl_FragColor=vec4(tint,amount);}`,
   transparent:true,uniforms:{amount:{value:0}}});
 const mesh=new T.InstancedMesh(geo,mat,parts.length),pose=new T.Object3D();
 parts.forEach((a,i)=>{
   pose.position.set(a.x,a.height,a.z);pose.rotation.y=-a.angle;pose.scale.set(a.dx,a.dy,a.dz);pose.updateMatrix();
   mesh.setMatrixAt(i,pose.matrix);mesh.setColorAt(i,new T.Color(...a.ink));
 });
 mesh.frustumCulled=false;mesh.renderOrder=3;wheel.add(mesh);wheel.name='Orbital relay';
 return (t,amount,observer)=>{
   wheel.visible=amount>.001;mat.uniforms.amount.value=amount;wheel.rotation.y=t*.036+seed;
   wheel.position.set(x-observer.x,y,z-observer.z);
 };
}
export function createApproach(renderer,mobile){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(55,1,.34,680000);
 const time={value:0},ceiling={value:1},local=new T.Quaternion(),pose=new T.Matrix4();
 const grid=[district(scene,56,mobile?48:62,time,ceiling),district(scene,168,mobile?46:62,time,ceiling)];
 const ring1=halo(scene,17300,-49200,62300,-84100,.33,.27);
 const ring2=halo(scene,8700,36100,32100,-53000,.6,-.62);
 const ring3=halo(scene,435,-1320,1550,-6250,.45,.25);
 const rig=new T.Vector3(),axis=new T.Matrix3().set(1,0,0,0,1,0,0,0,-1);
 const {smoothstep:e,lerp}=T.MathUtils;
 function align(u,walk,eye,t){
   const h=u.h.value*1000;
   time.value=t;
   u.viewRay.value.premultiply(axis);
   pose.setFromMatrix3(u.viewRay.value);
   local.setFromRotationMatrix(pose).normalize();
   rig.set(u.positionKm.value.x*1000,h,-u.positionKm.value.y*1000);
   const landing=walk?1-e(walk.q,4.52,7.6):0;
   if(walk){
     const dx=eye.position.x-walk.x,dz=eye.position.z-walk.z;
     const targetX=Math.round(rig.x/336)*336+walk.x;
     const targetZ=Math.round(rig.z/336)*336+walk.z;
     rig.x=lerp(rig.x,targetX+dx,landing);
     rig.z=lerp(rig.z,targetZ+dz,landing);
     rig.y=lerp(rig.y,eye.position.y,landing);
     local.slerp(eye.quaternion,landing);
   }
   u.positionKm.value.set(rig.x*.001,-rig.z*.001);
   u.h.value=rig.y*.001;
   camera.quaternion.copy(local);
   camera.position.set(0,rig.y,0);
   for(const v of grid)v.set(-rig.x,-rig.z);
   camera.aspect=u.aspect.value;camera.fov=2*Math.atan(u.zoom.value)*180/Math.PI;
   camera.near=Math.max(.13,rig.y*.018);camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
   u.viewRay.value.setFromMatrix4(camera.matrixWorld).premultiply(axis);
   ceiling.value=1-e(h,2050,4480);
   for(const o of scene.children)if(o.isMesh)o.visible=ceiling.value>.001;
   const shown=1-e(h,167000,224000);
   ring1(t,shown*e(h,53000,78700),rig);
   ring2(t,shown*e(h,27800,49300)*(1-e(h,105000,138000)),rig);
   ring3(t,(1-e(h,2460,3400))*e(h,265,970)*(1-e(Math.hypot(rig.x,rig.z+5800),3450,8000)),rig);
 }
 function render(){
   const previous=renderer.autoClear;renderer.autoClear=false;
   renderer.render(scene,camera);renderer.autoClear=previous;
 }
 return {align,render,camera,scene};
}
