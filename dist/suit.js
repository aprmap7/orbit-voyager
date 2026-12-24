import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/loaders/GLTFLoader.js';
import {makePlumes,makeWake} from './velocity.js';

const V=T.Vector3,Q=T.Quaternion;
const {clamp,lerp}=T.MathUtils;
async function character(){
 const loader=new GLTFLoader();
 const data=document.getElementById('flightSuit');
 if(!data)return loader.loadAsync('./assets/Soldier.glb');
 const binary=atob(data.textContent.trim()),buf=new Uint8Array(binary.length);
 for(let j=0;j<buf.length;j++)buf[j]=binary.charCodeAt(j);
 return loader.parseAsync(buf.buffer,'');
}
// The city shaders use a conventional local depth range. Keep the standard
// physically based BRDF, normal maps and skinning, and use that same depth range.
export function cityFinish(mat,fade={value:1},glow=false){
 mat.onBeforeCompile=s=>{
   s.uniforms.reveal=fade;
   s.vertexShader=s.vertexShader.replace('#include <logdepthbuf_vertex>','');
   s.fragmentShader='uniform float reveal;\n'+s.fragmentShader.replace('#include <logdepthbuf_fragment>',`
    if(reveal<.999&&fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005838))))>reveal)discard;
   `).replace('#include <metalnessmap_fragment>',`
    #include <metalnessmap_fragment>
    #ifdef USE_MAP
      float luma=dot(texture2D(map,vMapUv).rgb,vec3(.24,.67,.09));
      metalnessFactor=clamp(metalnessFactor+.42*luma,.05,.91);
      roughnessFactor=clamp(roughnessFactor+.088-.4*luma,.18,.69);
    #endif
   `).replace('#include <opaque_fragment>',`
    vec3 E=normalize(vViewPosition);
    float edge=pow(clamp(1.-dot(E,normal),0.,1.),2.7);
    vec3 sheen=mix(vec3(1.15,.028,.23),vec3(.027,1.03,1.36),smoothstep(-.44,.52,normal.x));
    vec3 reflection=reflect(-E,normal);
    float sky=pow(max(0.,1.-abs(reflection.y-.32)*3.),6.);
    outgoingLight+=sheen*(.22+.91*metalnessFactor)*edge+(.018+.12*sky)*sheen*(.32+metalnessFactor);
    ${glow?'outgoingLight=vec3(.003,.17,.27)+vec3(.018,1.36,2.16)*(.3+edge+sky)+.18*outgoingLight;':''}
    #include <opaque_fragment>
   `);
 };
 mat.customProgramCacheKey=()=>glow?'polarized-visor':'night-metal';
 return mat;
}
function projectedShadow(renderer,scene,skin){
 const target=new T.WebGLRenderTarget(256,256,{depthBuffer:false});
 const silhouettes=new T.Scene(),origin={value:new V()};
 silhouettes.background=new T.Color(0);
 const mat=new T.ShaderMaterial({depthTest:false,depthWrite:false,side:T.DoubleSide,uniforms:{origin},
   vertexShader:`
   #include <common>
   #include <skinning_pars_vertex>
   uniform vec3 origin;
   void main(){
     #include <skinbase_vertex>
     #include <begin_vertex>
     #include <skinning_vertex>
     vec3 p=(modelMatrix*vec4(transformed,1.)).xyz-origin;
     gl_Position=vec4((p.xz+vec2(.62,.42)*max(0.,p.y))/3.,0.,1.);
   }`,fragmentShader:'void main(){gl_FragColor=vec4(1.);}'});
 const copy=skin.clone(false);copy.material=mat;copy.matrixAutoUpdate=false;copy.frustumCulled=false;silhouettes.add(copy);
 const power={value:0};
 const plane=new T.Mesh(new T.PlaneGeometry(6,6),new T.ShaderMaterial({
   uniforms:{footprint:{value:target.texture},power},transparent:true,depthWrite:false,
   vertexShader:`varying vec2 coord;void main(){coord=vec2(uv.x,1.-uv.y);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:`uniform sampler2D footprint;uniform float power;varying vec2 coord;
    void main(){float shade=0.;
     for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
       shade+=texture2D(footprint,coord+vec2(x,y)*.0044).r;
     }
     gl_FragColor=vec4(.003,.005,.014,shade*power*.09);}`
 }));
 plane.name='Pilot · live skin projection';plane.rotation.x=-Math.PI*.5;scene.add(plane);
 return (w,cam,strength)=>{
   const ground=w.base||0,above=w.actorY-ground;
   plane.visible=strength>.02&&above<2.9;
   if(!plane.visible)return;
   plane.position.set(w.x,ground+.03,w.z);origin.value.set(w.x,ground,w.z);power.value=strength*(1-T.MathUtils.smoothstep(above,0,2.9));
   copy.matrix.copy(skin.matrixWorld);
   const back=renderer.getRenderTarget();renderer.setRenderTarget(target);renderer.render(silhouettes,cam);renderer.setRenderTarget(back);
 };
}
export async function createPilot(scene,renderer){
 const gltf=await character(),model=gltf.scene,avatar=new T.Group();
 avatar.name='Mir · flight suit';avatar.add(model);scene.add(avatar);
 const bones={},skins=[],fade={value:1};
 model.traverse(o=>{
   if(o.isBone)bones[o.name.replace(/^mixamorig:?/,'')]=o;
   if(o.isSkinnedMesh){
     skins.push(o);o.frustumCulled=false;
     const visor=/visor/i.test(o.name);
     const mat=o.material;mat.color.set(visor?0x00badd:0xbbcde9);
     mat.roughness=visor?.19:.365;mat.metalness=visor?.72:.38;
     mat.normalScale?.setScalar(.77);cityFinish(mat,fade,visor);
   }
 });
 if(!bones.Spine2||!bones.Head||!skins.length)throw Error('Pilot skeleton missing');
 const mixer=new T.AnimationMixer(model),actions={};
 for(const clip of gltf.animations){
   if(!['Idle','Walk','Run','TPose'].includes(clip.name))continue;
   const action=actions[clip.name]=mixer.clipAction(clip);
   action.setEffectiveWeight(clip.name==='Idle'?1:0);action.play();
 }
 const shadow=projectedShadow(renderer,scene,skins.find(s=>s.geometry.attributes.position.count>1000));
 scene.add(new T.HemisphereLight(0xbddfff,0x644276,1.46));
 for(const [x,y,z,color,power] of [[3,5,2,0xffdec8,2.11],[-3,2,-2,0x44eaff,3.03],[3,2,-3,0xff2068,2.08]]){
   const l=new T.DirectionalLight(color,power);l.position.set(x,y,z);scene.add(l);
 }
 // Attach in centimetre bone space so the propulsion rig follows the spine,
 // head and soles through the original GLB animation clips.
 const cell=new T.Group();cell.position.set(0,-4,-18.7);bones.Spine2.add(cell);
 const lit=hex=>cityFinish(new T.MeshStandardMaterial({color:hex,metalness:.74,roughness:.31}),fade);
 const emit=(r,g,b)=>cityFinish(new T.MeshStandardMaterial({color:0x081120,emissive:new T.Color(r,g,b),roughness:.3}),fade);
 const dark=lit(0x122236),silver=lit(0x8298b4),teal=emit(.02,1.84,3.51),ember=emit(2.8,.27,.022);
 const housing=new T.CylinderGeometry(.83,1,1,10),box=new T.BoxGeometry();
 function piece(parent,geo,mat,x,y,z,a,b,c,tilt=0){
   const mesh=new T.Mesh(geo,mat);mesh.position.set(x,y,z);mesh.scale.set(a,b,c);mesh.rotation.z=tilt;parent.add(mesh);return mesh;
 }
 piece(cell,box,dark,0,0,0,22,26,7.2);
 piece(cell,box,silver,0,-1,-3.7,13,21,1.46);
 piece(cell,box,dark,0,-1,-4.68,11,18,1.35);
 const nozzles=[];
 for(const s of [-1,1]){
   piece(cell,box,teal,s*2.2,2,-5.44,1.28,7,1.1,s*.64);
   piece(cell,box,ember,s*2,-8,-5.4,2.97,1.19,1.21);
   const pod=new T.Group();pod.position.set(s*13,0,-1.75);pod.rotation.z=-s*.085;cell.add(pod);
   piece(pod,housing,dark,0,.2,0,5,31,5);
   piece(pod,housing,silver,0,10,0,5.44,7,5.44);
   piece(pod,housing,silver,0,-11,0,5.29,5,5.29);
   piece(pod,housing,teal,0,-13.81,0,5,1.81,5);
   piece(pod,box,teal,0,.44,-4.52,1.42,16.2,1.14);
   piece(pod,box,ember,s*3.74,8,-2.7,1.03,4.79,1.59);
   const exhaust=new T.Object3D();exhaust.position.set(0,-15.38,0);pod.add(exhaust);nozzles.push(exhaust);
   const boot=new T.Object3D();boot.position.set(0,6,11.2);
   bones[s<0?'LeftFoot':'RightFoot'].add(boot);nozzles.push(boot);
 }
 const fx=makePlumes(scene,nozzles),wake=makeWake(scene);
 const v=new V(),p=new V(),aim=new V(),q=new Q(),parent=new Q();
 const pairs=[];
 for(const side of ['Left','Right'])for(const [joint,end] of [['Arm','ForeArm'],['ForeArm','Hand'],['UpLeg','Leg'],['Leg','Foot']]){
   const bone=bones[side+joint];pairs.push({side:side==='Left'?-1:1,bone,end:bones[side+end],joint,raw:bone.quaternion.clone()});
 }
 let time=-1,prior,weight=0,flight=0,sprint=0;
 const state={source:'Soldier.glb',bones:Object.keys(bones).length,skins:skins.length,clips:Object.keys(actions),active:'Idle',shadow:false};
 function update(w,cam){
   if(prior!==w){prior=w;time=-1;weight=flight=sprint=0;fx.reset();}
   const dt=time<0?1/60:clamp(w.clock-time,0,.1);time=w.clock;
   const visible=w.reveal*(1-T.MathUtils.smoothstep(w.seat||0,.04,.52));
   fade.value=visible;avatar.visible=visible>.001;
   const mix=1-Math.exp(-12*dt);
   flight=lerp(flight,+(!w.grounded||w.beam>.03),mix);
   weight=lerp(weight,clamp(w.speed/3.5,0,1)*(1-flight),mix);
   sprint=lerp(sprint,clamp((w.speed-6.7)/3,0,1),mix);
   actions.Idle.setEffectiveWeight((1-weight)*(1-flight));
   actions.TPose.setEffectiveWeight((1-weight)*flight);
   actions.Walk.setEffectiveWeight(weight*(1-sprint)).setEffectiveTimeScale(clamp(w.speed*.215,.73,1.68));
   actions.Run.setEffectiveWeight(weight*sprint).setEffectiveTimeScale(clamp(w.speed*.118,.83,1.67));
   state.active=flight>.56?'Flight':weight<.46?'Idle':sprint>.48?'Run':'Walk';
   for(const j of pairs)j.bone.quaternion.copy(j.raw);
   mixer.update(dt);
   for(const j of pairs)j.raw.copy(j.bone.quaternion);
   const dive=flight*clamp(w.speed/41,0,1),tilt=-.14*flight-.97*dive;
   avatar.rotation.set(tilt,w.face,-.12*dive*Math.sin(w.yaw-w.face),'YXZ');
   avatar.position.set(w.x,w.actorY+1.04,w.z);
   model.position.y=-1.015+(w.flightBlend||0)*.058;
   avatar.updateMatrixWorld(true);
   if(flight>.003){
     for(const j of pairs){
       const {bone,end,side,joint}=j;
       if(joint==='Arm')aim.set(side*(.45-.29*dive),-.88,.22+dive*.18);
       else if(joint==='ForeArm')aim.set(side*.18,-.98,.09+dive*.34);
       else if(joint==='UpLeg')aim.set(side*.12,-1,(side===1?-.48:-.07)*(1-dive));
       else aim.set(side*.08,-.96,.33-.23*dive);
       aim.normalize().applyQuaternion(avatar.quaternion);
       v.subVectors(end.getWorldPosition(p),bone.getWorldPosition(v)).normalize();
       bone.parent.getWorldQuaternion(parent).invert();
       q.setFromUnitVectors(v.applyQuaternion(parent),aim.applyQuaternion(parent));
       bone.quaternion.slerp(q.multiply(j.raw),flight);bone.updateMatrixWorld(true);
     }
   }
   for(const s of skins)s.skeleton.update();
   shadow(w,cam,visible);state.shadow=visible>.02&&w.actorY-(w.base||0)<2.9;
   fx.update(w,cam,dt,visible);wake(w,cam);
 }
 return {update,state,model,avatar,mixer,actions,fx};
}
