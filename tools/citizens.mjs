// Builds dist/assets/Citizens.glb: one 22-joint skeleton layout, two body
// proportions, four outfits, three levels of detail and eight looping clips.
// Sources: Xbot.glb and Michelle.glb from the official three.js r180 examples.
// Development only, the game never runs this. In an empty folder:
//   npm i three@0.180 @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4 meshoptimizer@1
//   node citizens.mjs Xbot.glb Michelle.glb Citizens.glb
import fs from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {Document,NodeIO,Accessor} from '@gltf-transform/core';
import {ALL_EXTENSIONS,KHRMeshQuantization} from '@gltf-transform/extensions';
import {prune,dedup} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';

globalThis.self=globalThis;
await MeshoptSimplifier.ready;
const [srcX='Xbot.glb',srcM='Michelle.glb',out='Citizens.glb']=process.argv.slice(2);
const V=T.Vector3,Q=T.Quaternion,FPS=30;
const joints=['Hips','Spine','Spine1','Spine2','Neck','Head','LeftShoulder','LeftArm','LeftForeArm','LeftHand','RightShoulder','RightArm','RightForeArm','RightHand','LeftUpLeg','LeftLeg','LeftFoot','LeftToeBase','RightUpLeg','RightLeg','RightFoot','RightToeBase'];
const J=Object.fromEntries(joints.map((n,i)=>[n,i]));
const parent=[-1,0,1,2,3,4,3,6,7,8,3,10,11,12,0,14,15,16,0,18,19,20];
const fold=n=>n.replace(/^mixamorig:?/,'').replace(/(Hand)[A-Z].*$/,'$1').replace(/Toe_End$/,'ToeBase').replace(/(HeadTop_End|LeftEye|RightEye)$/,'Head');

// --- sources ----------------------------------------------------------------
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);
let cloth;
async function open(file){
 const d=await io.read(file),r=d.getRoot();
 for(const t of r.listTextures())if(/Diffuse/i.test(t.getName()))cloth=t.getImage();
 for(const m of r.listMaterials()){
  m.setBaseColorTexture(null).setNormalTexture(null).setMetallicRoughnessTexture(null).setOcclusionTexture(null).setEmissiveTexture(null);
  for(const e of m.listExtensions())e.dispose();
 }
 for(const t of r.listTextures())t.dispose();
 const b=await io.writeBinary(d),g=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
 g.scene.updateMatrixWorld(true);
 const skins=[],rest={},spin={},up={};
 g.scene.traverse(o=>{if(o.isSkinnedMesh)skins.push(o);});
 const s=skins[0],m=new T.Matrix4(),x=new V();
 s.skeleton.bones.forEach((o,i)=>{
  m.copy(s.skeleton.boneInverses[i]).invert().premultiply(s.bindMatrixInverse).premultiply(s.matrixWorld);
  const n=o.name.replace(/^mixamorig:?/,'');rest[n]=new V();spin[n]=new Q();m.decompose(rest[n],spin[n],x);
  up[n]=o.parent.name.replace(/^mixamorig:?/,'');
 });
 return {g,skins,rest,spin,up,bones:Object.fromEntries(s.skeleton.bones.map(o=>[o.name.replace(/^mixamorig:?/,''),o]))};
}
const X=await open(srcX),M=await open(srcM);

// --- motion: world-space rotation deltas from the T pose --------------------
const clip=n=>X.g.animations.find(a=>a.name===n);
function sample(name,duration,tracks){
 const mixer=new T.AnimationMixer(X.g.scene),frames=Math.round(duration*FPS),list=[];
 const acts=tracks.map(([c,scale])=>{const a=mixer.clipAction(c);a.play();a.setEffectiveTimeScale(scale);return a;});
 for(let f=0;f<frames;f++){
  mixer.setTime(f/frames*duration);X.g.scene.updateMatrixWorld(true);
  const pose={d:{},hip:X.bones.Hips.getWorldPosition(new V()).sub(X.rest.Hips)};
  for(const n of Object.keys(X.bones)){
   if(!X.spin[n])continue;
   pose.d[n]=X.bones[n].getWorldQuaternion(new Q()).multiply(X.spin[n].clone().invert()).normalize();
  }
  list.push(pose);
 }
 mixer.stopAllAction();acts.forEach(a=>mixer.uncacheClip(a.getClip()));
 return {name,frames:list};
}
const nod=T.AnimationUtils.makeClipAdditive(clip('agree').clone()),shake=T.AnimationUtils.makeClipAdditive(clip('headShake').clone());
const dur=n=>clip(n).duration;
const idle=sample('idle',dur('idle'),[[clip('idle'),1]]);
const walk=sample('walk',dur('walk'),[[clip('walk'),1]]);
const run=sample('run',dur('run'),[[clip('run'),1]]);
const talk=sample('nod',dur('idle'),[[clip('idle'),1],[nod,dur('agree')/dur('idle')]]);
const deny=sample('shake',dur('idle'),[[clip('idle'),1],[shake,dur('headShake')/dur('idle')]]);
const curl=idle.frames[0];
const aim=(from,x,y,z)=>new Q().setFromUnitVectors(from,new V(x,y,z).normalize());
const turn=(x,y,z,a)=>new Q().setFromAxisAngle(new V(x,y,z),a);
// Raise one forearm. Everything else keeps its captured motion.
function gesture(src,name,change){
 return {name,frames:src.frames.map(p=>{const d={...p.d};change(d,d.Spine2);return {d,hip:p.hip};})};
}
const R=new V(-1,0,0),L=new V(1,0,0);
const parasol=(d,s)=>{
 d.RightShoulder=s.clone();
 d.RightArm=s.clone().multiply(aim(R,-.2,-.9,.38));
 d.RightForeArm=s.clone().multiply(aim(R,.1,.79,.6));
 d.RightHand=d.RightForeArm.clone().multiply(turn(1,0,0,-1.5));
};
const idleU=gesture(idle,'idle_umbrella',parasol),walkU=gesture(walk,'walk_umbrella',parasol);
const phone=gesture(idle,'phone',(d,s)=>{
 d.LeftArm=s.clone().multiply(aim(L,.17,-.93,.33));
 d.LeftForeArm=s.clone().multiply(aim(L,-.33,.4,.85));
 d.LeftHand=d.LeftForeArm.clone().multiply(turn(1,0,0,1.35));
 d.Neck=d.Neck.clone().multiply(turn(1,0,0,.17));d.Head=d.Neck.clone().multiply(turn(1,0,0,.27));
});
const clips=[idle,walk,run,talk,deny,idleU,walkU,phone];

// --- geometry ---------------------------------------------------------------
// Merge the 67-bone hands into relaxed 1-bone hands, dropping finger joints.
function gather(src,tagOf,keepUV=false){
 const mesh={p:[],n:[],uv:[],j:[],w:[],t:[],i:[]};
 const chain={};
 const finger=n=>{ // rest position and rotation of a curled finger, hand at rest
  if(chain[n])return chain[n];
  if(fold(n)===n||!/Hand[A-Z]/.test(n))return chain[n]={p:src.rest[n].clone(),q:new Q()};
  const h=fold(n),up=finger(src.up[n]);
  const q=curl.d[h].clone().invert().multiply(curl.d[n]);
  return chain[n]={p:src.rest[n].clone().sub(src.rest[src.up[n]]).applyQuaternion(up.q).add(up.p),q};
 };
 for(const s of src.skins){
  const a=s.geometry.attributes,base=mesh.p.length/3,v=new V(),n=new V(),acc=new V(),an=new V(),tmp=new V();
  const names=s.skeleton.bones.map(b=>b.name.replace(/^mixamorig:?/,''));
  const nm=new T.Matrix3().getNormalMatrix(s.matrixWorld),bind=new T.Matrix4();
  for(let i=0;i<a.position.count;i++){
   v.fromBufferAttribute(a.position,i);n.fromBufferAttribute(a.normal,i);
   s.applyBoneTransform(i,v);v.applyMatrix4(s.matrixWorld);n.applyMatrix3(nm).normalize();
   const w={};acc.set(0,0,0);an.set(0,0,0);let sum=0;
   for(let k=0;k<4;k++){
    const x=a.skinWeight.getComponent(i,k);if(x<.004)continue;
    const name=names[a.skinIndex.getComponent(i,k)],f=finger(name),o=src.rest[name];
    acc.addScaledVector(tmp.copy(v).sub(o).applyQuaternion(f.q).add(f.p),x);
    an.addScaledVector(tmp.copy(n).applyQuaternion(f.q),x);sum+=x;
    const c=J[fold(name)];w[c]=(w[c]||0)+x;
   }
   acc.divideScalar(sum);an.normalize();
   const list=Object.entries(w).map(([c,x])=>[+c,x/sum]).sort((x,y)=>y[1]-x[1]).slice(0,4);
   mesh.p.push(acc.x,acc.y,acc.z);mesh.n.push(an.x,an.y,an.z);
   mesh.uv.push(keepUV?a.uv.getX(i):0,keepUV?a.uv.getY(i):0);
   for(let k=0;k<4;k++){mesh.j.push(list[k]?.[0]??0);mesh.w.push(list[k]?.[1]??0);}
   mesh.t.push(tagOf(s,acc,list[0][0]));
  }
  const idx=s.geometry.index;for(let i=0;i<idx.count;i++)mesh.i.push(base+idx.getX(i));
 }
 return weld(mesh,keepUV);
}
function weld(m,uv){
 const map=new Map(),o={p:[],n:[],uv:[],j:[],w:[],t:[],i:[]},re=[];
 for(let i=0;i<m.t.length;i++){
  const key=[...m.p.slice(i*3,i*3+3).map(x=>Math.round(x*2e4)),...m.n.slice(i*3,i*3+3).map(x=>Math.round(x*9)),...(uv?m.uv.slice(i*2,i*2+2).map(x=>Math.round(x*4e3)):[]),m.t[i]].join();
  let k=map.get(key);
  if(k===undefined){k=o.t.length;map.set(key,k);o.p.push(...m.p.slice(i*3,i*3+3));o.n.push(...m.n.slice(i*3,i*3+3));o.uv.push(...m.uv.slice(i*2,i*2+2));o.j.push(...m.j.slice(i*4,i*4+4));o.w.push(...m.w.slice(i*4,i*4+4));o.t.push(m.t[i]);}
  re.push(k);
 }
 for(let i=0;i<m.i.length;i+=3){const a=re[m.i[i]],b=re[m.i[i+1]],c=re[m.i[i+2]];if(a!==b&&b!==c&&a!==c)o.i.push(a,b,c);}
 return o;
}
function pick(m,test){ // sub-mesh by dominant joint
 const o={p:[],n:[],uv:[],j:[],w:[],t:[],i:[]},re=new Map();
 for(let i=0;i<m.i.length;i+=3){
  const f=[m.i[i],m.i[i+1],m.i[i+2]];if(!f.every(k=>test(m.j[k*4],m.t[k],m.p.slice(k*3,k*3+3))))continue;
  for(const k of f){
   if(!re.has(k)){re.set(k,o.t.length);o.p.push(...m.p.slice(k*3,k*3+3));o.n.push(...m.n.slice(k*3,k*3+3));o.uv.push(...m.uv.slice(k*2,k*2+2));o.j.push(...m.j.slice(k*4,k*4+4));o.w.push(...m.w.slice(k*4,k*4+4));o.t.push(m.t[k]);}
   o.i.push(re.get(k));
  }
 }
 return o;
}
function reduce(m,tris,{uv=false,error=.06,sloppy=false,nw=.35}={}){
 const n=m.t.length,idx=new Uint32Array(m.i),pos=new Float32Array(m.p),size=uv?5:3,attr=new Float32Array(n*size);
 for(let i=0;i<n;i++){attr.set(m.n.slice(i*3,i*3+3),i*size);if(uv)attr.set(m.uv.slice(i*2,i*2+2),i*size+3);}
 const target=tris*3;
 let [res]=MeshoptSimplifier.simplifyWithAttributes(idx,pos,3,attr,size,uv?[nw,nw,nw,.9,.9]:[nw,nw,nw],null,target,error,sloppy?[]:['Prune']);
 if(sloppy&&res.length>target*1.4)[res]=MeshoptSimplifier.simplifySloppy(idx,pos,3,null,target,.2);
 const o=pick({...m,i:Array.from(res)},()=>true);return o;
}
function join(...list){
 const o={p:[],n:[],uv:[],j:[],w:[],t:[],i:[]};
 for(const m of list){if(!m)continue;const b=o.t.length;for(const k of ['p','n','uv','j','w','t'])for(const x of m[k])o[k].push(x);for(const x of m.i)o.i.push(b+x);}
 return o;
}
const relabel=(m,f)=>({...m,t:m.t.map((t,i)=>f(m.p.slice(i*3,i*3+3),t))});
// material + 16 * option. Options are switched per citizen in the shader.
const mt={skin:0,hair:1,coat:2,legs:3,shoe:4,glow:5,shell:6,joint:7,print:8,fabric:9,glass:10,quilt:11,screen:12};
const op={always:0,short:1,bob:2,long:3,cap:4,hood:5,beanie:6,visor:7,mask:8,phones:9,pack:10,phone:11};
const tag=(m,o='always')=>mt[m]+16*op[o];

const mix=(a,b,t)=>a+(b-a)*t,sat=x=>Math.min(1,Math.max(0,x)),smooth=(a,b,x)=>{const t=sat((x-a)/(b-a));return t*t*(3-2*t);};
function weights(list){
 const m={};for(const [j,w] of list)if(w>.004)m[j]=(m[j]||0)+w;
 const a=Object.entries(m).map(([j,w])=>[+j,w]).sort((x,y)=>y[1]-x[1]).slice(0,4),s=a.reduce((x,y)=>x+y[1],0);
 return a.map(([j,w])=>[j,w/s]);
}
// Loft smooth elliptical cross sections. keys: [centre xyz, radius u, radius v, squareness]
function loft(keys,count,seg,[u,v],skin,label,{cap=[true,true],arc=null}={}){
 const o={p:[],n:[],uv:[],j:[],w:[],t:[],i:[]},rows=[];
 const key=t=>{
  const f=t*(keys.length-1),i=Math.min(keys.length-2,Math.floor(f)),k=f-i,at=j=>keys[Math.min(keys.length-1,Math.max(0,j))];
  const [a,b,c,d]=[at(i-1),at(i),at(i+1),at(i+2)],cr=j=>{const x=[a,b,c,d].map(y=>y[j]);return .5*(2*x[1]+(x[2]-x[0])*k+(2*x[0]-5*x[1]+4*x[2]-x[3])*k*k+(3*x[1]-x[0]-3*x[2]+x[3])*k*k*k);};
  return keys[0].map((_,j)=>cr(j));
 };
 const [a0,a1]=arc||[0,Math.PI*2],cols=arc?seg+1:seg;
 for(let r=0;r<count;r++){
  const [x,y,z,ru,rv,sq=2]=key(r/(count-1)),row=[];
  for(let s=0;s<cols;s++){
   const th=a0+(a1-a0)*s/seg,c=Math.cos(th),n=Math.sin(th),e=2/sq;
   const du=Math.sign(c)*Math.pow(Math.abs(c),e)*Math.max(.0001,ru),dv=Math.sign(n)*Math.pow(Math.abs(n),e)*Math.max(.0001,rv);
   const p=[x+u[0]*du+v[0]*dv,y+u[1]*du+v[1]*dv,z+u[2]*du+v[2]*dv];
   row.push(o.t.length);o.p.push(...p);o.uv.push(0,0);
   const w=weights(skin(p,r/(count-1)));for(let k=0;k<4;k++){o.j.push(w[k]?.[0]??0);o.w.push(w[k]?.[1]??0);}
   o.t.push(typeof label==='function'?label(p,r/(count-1)):label);
  }
  rows.push(row);
 }
 const quad=(a,b,c,d)=>o.i.push(a,b,c,a,c,d);
 for(let r=1;r<count;r++)for(let s=0;s<seg;s++){const e=arc?s+1:(s+1)%seg;quad(rows[r-1][s],rows[r-1][e],rows[r][e],rows[r][s]);}
 const lid=(row,flip)=>{for(let s=1;s<seg-1;s++)flip?o.i.push(row[0],row[s+1],row[s]):o.i.push(row[0],row[s],row[s+1]);};
 if(cap[0]&&!arc)lid(rows[0],true);if(cap[1]&&!arc)lid(rows.at(-1),false);
 return outward(o);
}
function outward(o){ // smooth normals, triangles facing away from the loft axis
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(o.p,3));g.setIndex(o.i);
 let vol=0;const a=new V(),b=new V(),c=new V();
 const mid=new V();for(let i=0;i<o.p.length;i+=3)mid.add(a.set(o.p[i],o.p[i+1],o.p[i+2]));mid.multiplyScalar(3/o.p.length);
 for(let i=0;i<o.i.length;i+=3){const f=k=>new V(...o.p.slice(o.i[i+k]*3,o.i[i+k]*3+3)).sub(mid);a.copy(f(0));b.copy(f(1));c.copy(f(2));vol+=a.dot(b.cross(c));}
 if(vol<0)for(let i=0;i<o.i.length;i+=3)[o.i[i+1],o.i[i+2]]=[o.i[i+2],o.i[i+1]];
 g.setIndex(o.i);g.computeVertexNormals();o.n=Array.from(g.attributes.normal.array);return o;
}
function mirror(m){ // right-hand copy of a left-hand part
 const swap=j=>{const n=joints[j];return J[n.startsWith('Left')?n.replace('Left','Right'):n.startsWith('Right')?n.replace('Right','Left'):n];};
 const o={...m,p:m.p.map((x,i)=>i%3?x:-x),n:m.n.map((x,i)=>i%3?x:-x),j:m.j.map(swap),i:[]};
 for(let i=0;i<m.i.length;i+=3)o.i.push(m.i[i],m.i[i+2],m.i[i+1]);return o;
}
const spine=y=>{
 const k=[[1.02,J.Hips],[1.15,J.Spine],[1.25,J.Spine1],[1.36,J.Spine2]];
 if(y<=k[0][0])return [[J.Hips,1]];
 for(let i=0;i<3;i++)if(y<k[i+1][0]){const t=smooth(k[i][0],k[i+1][0],y);return [[k[i][1],1-t],[k[i+1][1],t]];}
 return [[J.Spine2,1]];
};
const UY=[[1,0,0],[0,0,1]],UX=[[0,1,0],[0,0,1]],UZ=[[1,0,0],[0,1,0]];
const onHead=()=>[[J.Head,1]];
const seg=(q,a,b,c)=>[a,b,c][q];

function sleeve(q,k,label){
 const at=[[.1,1.436,-.045,.064*k,.066*k],[.135,1.44,-.049,.076*k,.074*k],[.2,1.438,-.05,.073*k,.071*k],[.3,1.438,-.05,.064*k,.063*k],[.43,1.438,-.05,.056*k,.057*k],[.56,1.438,-.05,.052*k,.053*k],[.665,1.438,-.05,.049*k,.05*k],[.7,1.438,-.05,.051*k,.052*k]];
 const skin=([x])=>{
  const s=smooth(.1,.19,x),e=smooth(.375,.485,x);
  return [[J.Spine2,.4*(1-s)],[J.LeftShoulder,.6*(1-s)],[J.LeftArm,s*(1-e)],[J.LeftForeArm,s*e]];
 };
 const m=loft(at,seg(q,11,7,4),seg(q,10,7,5),UX,skin,label,{cap:[false,true]});
 return join(m,mirror(m));
}
function trousers(q,k,hidden){
 const at=[[.07,1.0,.004,.09*k,.112*k],[.078,.93,.004,.1*k,.118*k],[.084,.82,.006,.094*k,.104*k],[.084,.68,.008,.08*k,.09*k],[.084,.53,.01,.069*k,.078*k],[.084,.36,-.004,.066*k,.074*k],[.084,.2,-.014,.061*k,.069*k],[.084,.1,-.018,.064*k,.072*k]];
 const skin=([x,y])=>{const h=smooth(.86,1.02,y),n=smooth(.47,.6,y),a=1-smooth(.06,.15,y);return [[J.Hips,h],[J.LeftUpLeg,(1-h)*n],[J.LeftLeg,(1-h)*(1-n)*(1-a*.5)],[J.LeftFoot,(1-n)*a*.5]];};
 if(hidden){at.splice(0,3);at[0]=[.084,.7,.008,.064,.07];}
 const m=loft(at,seg(q,12,7,4)-(hidden&&q<2?2:0),seg(q,10,7,5),UY,skin,tag('legs'),{cap:[!!hidden,true]});
 return join(m,mirror(m));
}
function boots(q){
 const at=[[.084,.045,-.088,.02,.03],[.084,.052,-.076,.042,.048],[.084,.062,-.03,.05,.06],[.084,.052,.03,.053,.05],[.084,.04,.09,.056,.039],[.084,.033,.145,.05,.032],[.084,.028,.182,.024,.022]];
 const skin=([,,z])=>{const t=smooth(.05,.12,z);return [[J.LeftFoot,1-t],[J.LeftToeBase,t]];};
 const m=loft(at,seg(q,8,5,3),seg(q,10,7,5),UZ,skin,tag('shoe'));
 if(q>1)return join(m,mirror(m));
 const shaft=loft([[.084,.05,-.02,.06,.068],[.084,.13,-.02,.063,.071],[.084,.235,-.012,.071,.079]],3,seg(q,10,7,5),UY,([,y])=>{const t=smooth(.07,.17,y);return [[J.LeftFoot,1-t],[J.LeftLeg,t]];},tag('shoe'),{cap:[false,false]});
 return join(m,shaft,mirror(m),mirror(shaft));
}
function longCoat(q){
 const at=[[0,1.5,-.02,.088,.083,2],[0,1.465,-.022,.142,.098,2.2],[0,1.425,-.02,.187,.118,2.5],[0,1.35,-.006,.2,.137,2.6],[0,1.24,.002,.191,.139,2.5],[0,1.12,.004,.177,.131,2.4],[0,1.0,.003,.19,.15,2.4],[0,.86,.002,.212,.174,2.4],[0,.7,0,.232,.194,2.3],[0,.55,-.004,.25,.21,2.3]];
 const skin=([x,y])=>{
  if(y>1)return [...spine(y),...(y>1.38?[[J.LeftShoulder,.5*smooth(.09,.18,x)],[J.RightShoulder,.5*smooth(.09,.18,-x)]]:[])];
  const g=.94*smooth(1.02,.68,y),s=smooth(-.1,.1,x);
  return [[J.Hips,1-g],[J.LeftUpLeg,g*s],[J.RightUpLeg,g*(1-s)]];
 };
 const body=loft(at,seg(q,18,10,6),seg(q,18,11,7),UY,skin,tag('coat'),{cap:[false,false]});
 if(q>1)return body;
 const collar=loft([[0,1.455,-.022,.118,.1],[0,1.5,-.03,.093,.088],[0,1.541,-.044,.109,.1]],seg(q,4,3),seg(q,15,9),UY,()=>[[J.Spine2,.7],[J.Neck,.3]],tag('coat'),{cap:[false,false]});
 const belt=loft([[0,1.095,.004,.185,.139,2.4],[0,1.06,.004,.187,.141,2.4]],2,seg(q,18,11),UY,([,y])=>spine(y),tag('fabric'),{cap:[false,false]});
 return join(body,collar,q?null:belt);
}
function puffer(q){
 const at=[[0,1.51,-.022,.097,.092,2],[0,1.475,-.022,.156,.112,2.2],[0,1.43,-.018,.208,.14,2.5],[0,1.35,-.004,.226,.166,2.6],[0,1.24,.004,.224,.17,2.5],[0,1.12,.006,.216,.163,2.4],[0,1.02,.006,.212,.158,2.4],[0,.955,.005,.192,.142,2.4]];
 const skin=([x,y])=>[...spine(y),...(y>1.38?[[J.LeftShoulder,.5*smooth(.1,.19,x)],[J.RightShoulder,.5*smooth(.1,.19,-x)]]:[])];
 const body=loft(at,seg(q,17,9,5),seg(q,18,11,7),UY,skin,tag('quilt'),{cap:[false,true]});
 if(q>1)return body;
 return join(body,loft([[0,1.462,-.022,.135,.112],[0,1.505,-.03,.112,.104],[0,1.538,-.038,.106,.1]],seg(q,4,3),seg(q,15,9),UY,()=>[[J.Spine2,.65],[J.Neck,.35]],tag('quilt'),{cap:[false,false]}));
}
// Distance from the skull centre to the real head surface along a direction.
let caster;
const skullAt=[0,1.69,-.002];
function skull(d,from=skullAt){
 if(!caster){
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(headSrc.p,3));g.setIndex(headSrc.i);
  caster={mesh:new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide})),ray:new T.Raycaster()};
 }
 caster.ray.set(new V(...from),new V(...d).normalize());
 const hit=caster.ray.intersectObject(caster.mesh);return hit.length?hit.at(-1).distance:.1;
}
// Closed scalp shell. Where there is no hair its radius dips under the skin.
function scalp(q,shape,label,radius=null){
 const c=skullAt,o={p:[],n:[],uv:[],j:[],w:[],t:[],i:[]},cols=seg(q,16,11,7),rows=seg(q,11,7,5);
 for(let r=0;r<=rows;r++)for(let s=0;s<cols;s++){
  const a=Math.PI*r/rows,b=2*Math.PI*s/cols,d=[Math.sin(a)*Math.sin(b),Math.cos(a),Math.sin(a)*Math.cos(b)],[lift,drop=0]=shape(d);
  const e=radius?radius.map((x,i)=>x*d[i]):d.map(x=>x*(Math.min(.15,skull(d))+lift));
  o.p.push(c[0]+e[0],c[1]+e[1]-drop,c[2]+e[2]);o.uv.push(0,0);o.j.push(J.Head,0,0,0);o.w.push(1,0,0,0);o.t.push(label);
  if(r)o.i.push(...(e=>[(r-1)*cols+s,(r-1)*cols+e,r*cols+e,(r-1)*cols+s,r*cols+e,r*cols+s])((s+1)%cols));
 }
 return outward(o);
}
const soft=(a,b,x)=>smooth(a,b,x);
function options(q){
 const hair=o=>tag('hair',o),face=d=>soft(.08,.4,d[2]);
 // Hairline: a low fringe, sideburns in front of the ears and a tapered nape.
 const line=(d,low)=>soft(low,low+.22,d[1])*(1-face(d)*(1-soft(.4,.56,d[1]+.1*Math.abs(d[0]))));
 const under=-.02;
 const short=scalp(q,d=>[mix(under,.012+.014*soft(.3,1,d[1]),line(d,-.42))],hair('short'));
 const bob=scalp(q,d=>[mix(under,.022+.01*Math.abs(d[0]),1-soft(.2,.52,d[2])*(1-soft(.4,.58,d[1]))),.05*soft(.1,-.9,d[1])],hair('bob'));
 const crown=scalp(q,d=>[mix(under,.014,line(d,-.42))],hair('long'));
 const tail=loft([[0,1.75,-.12,.05,.035],[0,1.66,-.155,.075,.044],[0,1.52,-.165,.088,.043],[0,1.38,-.168,.08,.035],[0,1.27,-.16,.045,.018]],seg(q,7,4,3),seg(q,8,6,4),UY,([,y])=>{const t=smooth(1.42,1.66,y);return [[J.Head,t],[J.Spine2,1-t]];},hair('long'));
 const hood=loft([[0,1.672,.106,.098,.142],[0,1.676,.07,.118,.165],[0,1.678,0,.134,.177],[0,1.672,-.075,.13,.172],[0,1.655,-.135,.1,.142],[0,1.63,-.168,.04,.07]],seg(q,9,6,4),seg(q,14,9,6),UZ,([,y])=>{const t=smooth(1.5,1.62,y);return [[J.Head,t],[J.Spine2,.6*(1-t)],[J.Neck,.4*(1-t)]];},tag('coat','hood'),{cap:[false,true]});
 if(q>1)return join(short,bob,join(crown,tail),hood);
 const dome=scalp(q,d=>[mix(-.02,.013,soft(.3,.42,d[1]))],tag('fabric','cap'));
 const brim=loft([[0,1.752,.08,.088,.012],[0,1.744,.155,.083,.01],[0,1.73,.215,.046,.007]],seg(q,4,3),seg(q,10,6),UZ,onHead,tag('fabric','cap'));
 const knit=scalp(q,d=>[mix(-.02,.02+.014*soft(.6,1,d[1]),soft(.2,.34,d[1]))],tag('quilt','beanie'));
 // Wrap a band around the measured face, a few millimetres off the skin.
 function band(y0,y1,rows,a,gap,label){
  const o={p:[],n:[],uv:[],j:[],w:[],t:[],i:[]},cols=seg(q,14,8);
  for(let r=0;r<rows;r++)for(let c=0;c<=cols;c++){
   const y=mix(y0,y1,r/(rows-1)),b=mix(-a,a,c/cols),d=[Math.sin(b),0,Math.cos(b)],k=skull(d,[0,y,.0])+gap+(rows>2&&r%2?.004:0);
   o.p.push(d[0]*k,y,d[2]*k);o.uv.push(0,0);o.j.push(J.Head,0,0,0);o.w.push(1,0,0,0);o.t.push(label);
   if(r&&c){const e=r*(cols+1)+c,f=e-cols-1;o.i.push(f-1,f,e,f-1,e,e-1);}
  }
  return outward(o);
 }
 const visor=band(1.674,1.72,2,1.5,.009,tag('glass','visor'));
 const mask=band(1.565,1.66,3,1.25,.006,tag('fabric','mask'));
 const cup=loft([[.09,1.685,-.006,.034,.036],[.108,1.685,-.006,.045,.047],[.126,1.685,-.006,.036,.038]],3,seg(q,10,6),UX,onHead,tag('fabric','phones'));
 const ring=loft([[.1255,1.685,-.006,.027,.029],[.131,1.685,-.006,.022,.024]],2,seg(q,10,6),UX,onHead,tag('glow','phones'));
 const arch=loft([[0,1.69,.012,.115,.141],[0,1.69,-.006,.118,.144],[0,1.69,-.024,.115,.141]],3,seg(q,12,7),UZ,onHead,tag('fabric','phones'),{arc:[.05,Math.PI-.05]});
 const back=([,y])=>spine(Math.max(1.2,y));
 const pack=loft([[0,1.47,-.205,.1,.05,3],[0,1.43,-.225,.142,.083,3.2],[0,1.28,-.232,.15,.095,3.4],[0,1.12,-.228,.148,.091,3.3],[0,1.07,-.215,.12,.06,3]],seg(q,7,5),seg(q,14,8),UY,back,tag('fabric','pack'));
 const strip=loft([[0,1.38,-.322,.052,.012,3],[0,1.345,-.327,.055,.012,3]],2,seg(q,8,5),UY,back,tag('glow','pack'));
 const slab=loft([[.0,0,0,.034,.0055,6],[0,.14,0,.034,.0055,6]],2,8,[[1,0,0],[0,0,1]],()=>[[J.LeftHand,1]],tag('screen','phone'));
 // The phone lies along the palm of the resting left hand.
 for(let i=0;i<slab.p.length;i+=3){const [x,y,z]=slab.p.slice(i,i+3);slab.p[i]=.765+y;slab.p[i+1]=1.402+z;slab.p[i+2]=-.046+x;}
 return join(short,bob,join(crown,tail),hood,join(dome,brim),knit,visor,mask,join(cup,mirror(cup),q?null:ring,q?null:mirror(ring),arch),join(pack,strip),outward(slab));
}
X.g.scene.updateMatrixWorld(true);
const botAll=gather(X,s=>s.material.name.includes('Joints')?tag('joint'):tag('shell'));
const meiAll=gather(M,()=>tag('print'),true);
const isHand=j=>j===J.LeftHand||j===J.RightHand;
const headSrc=pick(botAll,(j,t,p)=>j===J.Head||j===J.Neck||(p[1]>1.47&&Math.abs(p[0])<.055));
// The bot's fingers are dozens of loose shells. Borrow the continuous hands of
// the second model, scaled onto the bot's wrists.
const handSrc=(()=>{
 const m=pick(meiAll,(j,t,p)=>isHand(j)&&Math.abs(p[0])>M.rest.LeftHand.x-.012),o={...m,p:[...m.p]};
 for(let i=0;i<o.p.length;i+=3){
  const s=Math.sign(o.p[i]),n=s>0?'LeftHand':'RightHand',a=M.rest[n],b=X.rest[n];
  o.p[i]=b.x+(o.p[i]-a.x)*1.13;o.p[i+1]=b.y+(o.p[i+1]-a.y)*1.13;o.p[i+2]=b.z+(o.p[i+2]-a.z)*1.13;
 }
 for(let i=0;i<o.t.length;i++){const h=o.p[i*3]>0?J.LeftHand:J.RightHand;for(let k=0;k<4;k++){o.j[i*4+k]=k?0:h;o.w[i*4+k]=k?0:1;}}
 return weld({...o,uv:o.uv.map(()=>0)},false);
})();
const handless=pick(botAll,(j,t,p)=>!isHand(j)&&Math.abs(p[0])<.72);
const skinned=m=>relabel(m,()=>tag('skin'));
function person(q,top){
 const [k,arm,label]=top===longCoat?[.96,1,tag('coat')]:[1.08,1.27,tag('quilt')];
 const head=q<2?skinned(reduce(headSrc,seg(q,620,190),{error:.3})):scalp(2,()=>[-.004],tag('skin'));
 const neck=q<2?null:loft([[0,1.46,-.025,.05,.05],[0,1.6,-.015,.048,.05]],2,5,UY,()=>[[J.Neck,1]],tag('skin'),{cap:[false,false]});
 const hands=q<2?skinned(reduce(handSrc,seg(q,460,150),{error:.5})):(m=>join(m,mirror(m)))(loft([[.69,1.436,-.05,.03,.034],[.83,1.42,-.045,.022,.034]],2,4,UX,()=>[[J.LeftHand,1]],tag('skin')));
 return join(head,neck,hands,trousers(q,k,top===longCoat),boots(q),top(q),sleeve(q,arm,label),options(q));
}
const outfits={
 coat:[0,1,2].map(q=>['x',person(q,longCoat)]),
 puffer:[0,1,2].map(q=>['x',person(q,puffer)]),
 android:[[4700,.05],[1350,.2],[340,.6]].map(([n,error],q)=>['x',join(reduce(handless,n,{error,sloppy:q===2,nw:q?.12:.3}),relabel(reduce(handSrc,seg(q,460,130,28),{error:.8}),()=>tag('joint')),q<2?pick(options(q),(j,t)=>[op.pack,op.hood,op.phones].includes(t>>4)):null)]),
 mei:[[4700,.05],[1400,.2],[520,1]].map(([n,error],q)=>['m',join(reduce(meiAll,n,{uv:true,error,sloppy:q===2,nw:q?.06:.25}))])
};

// --- write -------------------------------------------------------------------
const doc=new Document(),buffer=doc.createBuffer(),scene=doc.createScene('Mir City citizens');
doc.createExtension(KHRMeshQuantization).setRequired(true);
doc.getRoot().getAsset().generator='orbit-voyager citizens.mjs';
doc.getRoot().getAsset().copyright='Xbot and Michelle: Adobe Mixamo characters from the three.js r180 examples; merged, simplified and re-dressed';
const flip=p=>[-p.x,p.y,-p.z],flipQ=q=>[-q.x,q.y,-q.z,q.w];
const acc=(type,array,normalized=false)=>doc.createAccessor().setType(type).setArray(array).setNormalized(normalized).setBuffer(buffer);
const rigs={};
for(const [id,src] of [['x',X],['m',M]]){
 const root=doc.createNode('rig_'+id),nodes=joints.map((n,j)=>{
  const o=src.rest[n].clone();if(parent[j]>=0)o.sub(src.rest[joints[parent[j]]]);
  return doc.createNode(id+'_'+n).setTranslation(flip(o));
 });
 nodes.forEach((n,j)=>(parent[j]<0?root:nodes[parent[j]]).addChild(n));
 const ibm=new Float32Array(joints.length*16);
 joints.forEach((n,j)=>new T.Matrix4().makeTranslation(...flip(src.rest[n]).map(v=>-v)).toArray(ibm,j*16));
 const skin=doc.createSkin('skin_'+id).setSkeleton(nodes[0]).setInverseBindMatrices(acc('MAT4',ibm));nodes.forEach(n=>skin.addJoint(n));
 scene.addChild(root);rigs[id]={root,nodes,skin,src};
}
const i16=a=>Int16Array.from(a,v=>Math.round(Math.max(-1,Math.min(1,v))*32767));
for(const c of clips){
 const n=c.frames.length,anim=doc.createAnimation(c.name);
 const time=acc('SCALAR',Float32Array.from({length:n+1},(_,i)=>i/FPS)),at=i=>c.frames[i%n];
 joints.forEach((name,j)=>{
  const q=[];let last=null;
  for(let i=0;i<=n;i++){
   const d=at(i).d,l=(j?d[joints[parent[j]]].clone().invert():new Q()).multiply(d[name]).normalize();
   const v=flipQ(l);if(last&&v.reduce((s,x,k)=>s+x*last[k],0)<0)v.forEach((x,k)=>v[k]=-x);last=v;q.push(...v);
  }
  const s=doc.createAnimationSampler().setInput(time).setOutput(acc('VEC4',i16(q),true)).setInterpolation('LINEAR');anim.addSampler(s);
  for(const r of Object.values(rigs))anim.addChannel(doc.createAnimationChannel().setTargetNode(r.nodes[j]).setTargetPath('rotation').setSampler(s));
 });
 for(const r of Object.values(rigs)){
  const k=r.src.rest.Hips.y/X.rest.Hips.y,p=[];
  for(let i=0;i<=n;i++)p.push(...flip(at(i).hip.clone().multiplyScalar(k).add(r.src.rest.Hips)));
  const s=doc.createAnimationSampler().setInput(time).setOutput(acc('VEC3',new Float32Array(p))).setInterpolation('LINEAR');
  anim.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(r.nodes[0]).setTargetPath('translation').setSampler(s));
 }
}
const sharp=(await import('/opt/npm-tools/node_modules/sharp/dist/index.cjs')).default;
const print=doc.createTexture('print').setMimeType('image/jpeg').setImage(new Uint8Array(await sharp(cloth).resize(384).jpeg({quality:82,mozjpeg:true}).toBuffer()));
const plain=doc.createMaterial('citizen'),printed=doc.createMaterial('printed').setBaseColorTexture(print);
const report=[];
for(const [name,levels] of Object.entries(outfits))levels.forEach(([rig,m],q)=>{
 const n=m.t.length,w=new Uint8Array(n*4),pos=new Float32Array(n*3),nor=new Int8Array(n*3);
 for(let i=0;i<n;i++){
  let left=255;for(let k=3;k>0;k--){w[i*4+k]=Math.round(m.w[i*4+k]*255);left-=w[i*4+k];}w[i*4]=left;
  pos.set([-m.p[i*3],m.p[i*3+1],-m.p[i*3+2]],i*3);nor.set([-m.n[i*3],m.n[i*3+1],-m.n[i*3+2]].map(v=>Math.round(v*127)),i*3);
 }
 const prim=doc.createPrimitive().setMaterial(rig==='m'?printed:plain).setIndices(acc('SCALAR',new Uint16Array(m.i)))
  .setAttribute('POSITION',acc('VEC3',pos)).setAttribute('NORMAL',acc('VEC3',nor,true))
  .setAttribute('JOINTS_0',acc('VEC4',new Uint8Array(m.j))).setAttribute('WEIGHTS_0',acc('VEC4',w,true))
  .setAttribute('_TAG',acc('SCALAR',new Uint8Array(m.t)));
 if(rig==='m')prim.setAttribute('TEXCOORD_0',acc('VEC2',Uint16Array.from(m.uv,v=>Math.round(Math.min(1,Math.max(0,v))*65535)),true));
 const node=doc.createNode(name+'_'+q).setMesh(doc.createMesh(name+'_'+q).addPrimitive(prim)).setSkin(rigs[rig].skin);
 scene.addChild(node);report.push({name:name+'_'+q,verts:n,tris:m.i.length/3});
});
await doc.transform(dedup({propertyTypes:['Accessor']}),prune({keepAttributes:true,keepLeaves:true}));
await io.write(out,doc);
console.table(report);console.log(clips.map(c=>c.name+':'+c.frames.length).join(' '),Math.round(fs.statSync(out).size/1024)+' KiB');
