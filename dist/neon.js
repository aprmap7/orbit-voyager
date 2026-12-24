import * as T from './vendor/three.module.min.js';
import {pads,tower,reach,quay} from './layout.js';
import {courses,spots} from './tour.js';

// Light that has no surface of its own: tail-lamp ribbons, traffic streaks,
// headlight shafts, district beacons and the ring courses.
const additive={transparent:true,blending:T.AdditiveBlending,depthWrite:false};
const accents=[[.041,1.95,3.1],[2.66,.095,1.17],[2.99,1.07,.041]];

// Two tail-lamp ribbons and a wide glow on the ground, sampled by distance.
// They linger for about a second after the car has gone by.
export function createTrail(scene){
 const steps=72,lanes=3,verts=new Float32Array(steps*lanes*2*3),info=new Float32Array(steps*lanes*2*4),index=[];
 for(let l=0;l<lanes;l++)for(let i=1;i<steps;i++){const a=(l*steps+i)*2;index.push(a-2,a-1,a,a,a-1,a+1);}
 const g=new T.BufferGeometry(),pos=new T.BufferAttribute(verts,3).setUsage(T.DynamicDrawUsage),life=new T.BufferAttribute(info,4).setUsage(T.DynamicDrawUsage);
 g.setAttribute('position',pos);g.setAttribute('life',life);g.setIndex(index);
 const accent={value:new T.Color()},clock={value:0};
 const mesh=new T.Mesh(g,new T.ShaderMaterial({...additive,side:T.DoubleSide,uniforms:{accent,clock},
   vertexShader:`attribute vec4 life;varying vec4 k;varying vec3 P;void main(){k=life;P=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
   fragmentShader:`uniform vec3 accent;uniform float clock;varying vec4 k;varying vec3 P;
   void main(){
     // k: edge coordinate, age 0..1, turbo, lane kind
     float d=abs(k.x)*2.,fade=pow(max(0.,1.-k.y),1.65),core=exp(-d*d*7.),wide=exp(-d*d*2.4)*(1.-smoothstep(.82,1.,abs(k.x)));
     float spark=.86+.14*sin(P.x*7.3+P.z*8.1-clock*31.);
     vec3 lamp=mix(vec3(3.1,.045,.09),vec3(.12,1.2,3.2),.62*k.z*smoothstep(.0,.35,k.y));
     vec3 col=k.w<.5?lamp*core*spark+mix(vec3(1.9,.02,.12),accent,.35+.5*k.y)*wide*.3:mix(vec3(1.1,.02,.06),accent*.8,smoothstep(0.,.6,k.y))*wide*.085;
     gl_FragColor=vec4(col*fade*smoothstep(0.,.04,k.y+.012),1.);
     if(fade<.004)discard;
   }`}));
 mesh.frustumCulled=false;mesh.name='Tail-lamp trail';mesh.renderOrder=6;scene.add(mesh);
 const marks=[],spare=[],toward=new T.Vector3(),along=new T.Vector3(),wideAxis=new T.Vector3(),p=new T.Vector3(),n=new T.Vector3();
 let owner=null,last=0;
 const sample=c=>{
   const s=Math.sin(c.yaw),z=Math.cos(c.yaw),m=spare.pop()||{l:new T.Vector3(),r:new T.Vector3(),m:new T.Vector3()};
   const lift=c.y+.92,back=2.42,x=c.x+s*back,q=c.z+z*back,rise=-Math.sin(Math.atan(c.slope))*back;
   m.l.set(x-z*.86,lift+rise,q+s*.86);m.r.set(x+z*.86,lift+rise,q-s*.86);m.m.set(x,c.y+.05+rise,q);
   m.power=c.power;m.level=Math.min(1,Math.max(0,(c.speed-3.5)/17));return m;
 };
 // The ground glow lies on the mirror itself, and on a grade the ribbons dip
 // below its plane. Neither belongs in the reflection.
 const total=(steps-1)*6*lanes;
 return {mesh,mirror(on,slope=0){mesh.visible=marks.length>2&&!(on&&Math.abs(slope)>.04);g.setDrawRange(0,on?(steps-1)*12:total);},
 update(w,camera){
   const t=clock.value=w.clock,dt=Math.min(.1,Math.max(0,t-last));last=t;
   const c=w.driving&&!w.transfer?w.driving:null;
   if(c&&owner!==c){owner=c;while(marks.length)spare.push(marks.pop());accent.value.setRGB(...accents[c.id]);}
   for(const m of marks)m.age+=dt/(.62+.62*m.level+.2*m.power);
   while(marks.length&&(marks.at(-1).age>=1||marks.length>steps-1))spare.push(marks.pop());
   if(c&&c.speed>2.5){
     const now=sample(c);now.age=0;
     // The newest sample follows the lamps; it is fixed every 0.7 m.
     if(marks.length>1&&marks[0].m.distanceTo(marks[1].m)<.7)spare.push(marks.shift());
     marks.unshift(now);
   }
   mesh.visible=marks.length>2;if(!mesh.visible)return;
   for(let l=0;l<lanes;l++)for(let i=0;i<steps;i++){
     const m=marks[Math.min(i,marks.length-1)],a=marks[Math.max(0,Math.min(i,marks.length-1)-1)],b=marks[Math.min(i+1,marks.length-1)],key=l===0?'l':l===1?'r':'m';
     p.copy(m[key]);along.subVectors(a.m,b.m);if(along.lengthSq()<1e-6)along.set(0,0,1);
     if(l<2){toward.subVectors(camera.position,p);wideAxis.crossVectors(along,toward).normalize().multiplyScalar(.13+.075*m.power+.05*m.age);}
     else{n.set(0,1,0);wideAxis.crossVectors(along,n).normalize().multiplyScalar(1.7+.5*m.age);}
     const j=(l*steps+i)*2,age=i<marks.length?m.age:1;
     for(let s=0;s<2;s++){
       const e=s?1:-1;verts[(j+s)*3]=p.x+wideAxis.x*e;verts[(j+s)*3+1]=p.y+wideAxis.y*e;verts[(j+s)*3+2]=p.z+wideAxis.z*e;
       info[(j+s)*4]=e;info[(j+s)*4+1]=1-(1-age)*Math.min(1,m.level*1.25);info[(j+s)*4+2]=m.power;info[(j+s)*4+3]=l<2?0:1;
     }
   }
   pos.needsUpdate=life.needsUpdate=true;
 }};
}
// Soft shafts ahead of the driven car. The road shader adds the pool of light.
export function createHeadlights(scene){
 const power={value:0},g=new T.ConeGeometry(1.35,9.5,20,1,true).translate(0,-4.75,0).rotateX(Math.PI/2);
 const mat=new T.ShaderMaterial({...additive,side:T.DoubleSide,uniforms:{power},
   vertexShader:`varying float d;varying vec3 n,v;void main(){d=-position.z/9.5;vec4 mv=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=mv.xyz;gl_Position=projectionMatrix*mv;}`,
   fragmentShader:`uniform float power;varying float d;varying vec3 n,v;void main(){float rim=pow(abs(dot(normalize(n),normalize(v))),1.6);gl_FragColor=vec4(vec3(.34,.62,.86)*rim*pow(max(0.,1.-d),2.1)*.17*power,1.);}`});
 const pair=[-.72,.72].map(x=>{const m=new T.Mesh(g,mat);m.position.set(x,.6,-2.35);m.rotation.x=-.045;return m;}),rig=new T.Group();
 rig.add(...pair);rig.rotation.order='YXZ';rig.name='Headlights';scene.add(rig);
 return w=>{
   const c=w.driving;rig.visible=!!c&&w.seat>.2;if(!rig.visible)return;
   power.value=w.seat;rig.position.set(c.x,c.y,c.z);rig.rotation.set(Math.atan(c.slope),c.yaw,0);
 };
}
// Horizontal and vertical quads behind every automated car.
export function streaks(scene,count,name){
 const quad=new T.InstancedBufferGeometry(),position=[],uv=[],index=[];
 for(const flat of [0,1])for(const s of [-1,1]){
   const base=position.length/3;
   for(const [u,q] of [[-1,0],[1,0],[1,1],[-1,1]]){position.push(s*.62+(flat?u*.2:0),flat?0:u*.13,q);uv.push(u,q);}
   index.push(base,base+1,base+2,base,base+2,base+3);
 }
 quad.setAttribute('position',new T.Float32BufferAttribute(position,3));quad.setAttribute('uv',new T.Float32BufferAttribute(uv,2));quad.setIndex(index);
 const where=new T.InstancedBufferAttribute(new Float32Array(count*4),4).setUsage(T.DynamicDrawUsage),tone=new T.InstancedBufferAttribute(new Float32Array(count*4),4);
 quad.setAttribute('where',where);quad.setAttribute('tone',tone);quad.instanceCount=count;
 const mesh=new T.Mesh(quad,new T.ShaderMaterial({...additive,side:T.DoubleSide,
   vertexShader:`attribute vec4 where,tone;varying vec2 st;varying vec3 ink;varying float far;
   void main(){st=uv;ink=tone.rgb;vec3 p=vec3(position.x,position.y,2.1+position.z*tone.a);float s=sin(where.w),c=cos(where.w);
     vec4 mv=viewMatrix*vec4(c*p.x+s*p.z+where.x,p.y+where.y,c*p.z-s*p.x+where.z,1.);far=exp(mv.z*.0085);gl_Position=projectionMatrix*mv;}`,
   fragmentShader:`varying vec2 st;varying vec3 ink;varying float far;void main(){float a=pow(max(0.,1.-st.y),2.2)*exp(-st.x*st.x*4.6);gl_FragColor=vec4((ink*a+vec3(1.4,.02,.05)*a*a)*far*.62,1.);}`}));
 mesh.frustumCulled=false;mesh.name=name;mesh.renderOrder=5;scene.add(mesh);
 return {mesh,tone(i,c,length){tone.setXYZW(i,...c,length);tone.needsUpdate=true;},put(i,x,y,z,yaw){where.setXYZW(i,x,y,z,yaw);},done(){where.needsUpdate=true;}};
}
// Columns of light over landmarks, helipads and course starts. The one the
// guide points at is brighter.
export function createBeacons(scene,tick){
 const list=[...spots.map(s=>{const [x,y,z]=s.marker||s.look;return {id:s.id,x,y:s.id==='tower'?tower.deck+20:s.id==='tunnel'?33:y+4,z,r:1.1,h:150,ink:[.05,.95,1.5]};}),
   ...pads.map(p=>({id:'pad'+p.id,x:p.x,y:p.y,z:p.z,r:.5,h:70,ink:[1.5,.5,.07]})),
   ...courses.map(c=>({id:c.id,x:c.gates[0].x,y:c.gates[0].y+4,z:c.gates[0].z,r:.7,h:90,ink:c.kind==='drive'?[1.6,.1,.75]:[.35,1.5,.6]}))];
 const g=new T.InstancedBufferGeometry().copy(new T.CylinderGeometry(1,1,1,14,1,true).translate(0,.5,0));g.instanceCount=list.length;
 const spot=new T.InstancedBufferAttribute(new Float32Array(list.length*4),4),ink=new T.InstancedBufferAttribute(new Float32Array(list.length*4),4);
 list.forEach((o,i)=>{spot.setXYZW(i,o.x,o.y,o.z,o.r);ink.setXYZW(i,...o.ink,o.h);});
 const focus=new T.InstancedBufferAttribute(new Float32Array(list.length),1).setUsage(T.DynamicDrawUsage);
 g.setAttribute('spot',spot);g.setAttribute('ink',ink);g.setAttribute('focus',focus);
 const mesh=new T.Mesh(g,new T.ShaderMaterial({...additive,side:T.DoubleSide,uniforms:{tick},
   vertexShader:`attribute vec4 spot,ink;attribute float focus;varying vec3 col;varying float h,rim;varying float on;
   void main(){h=position.y;on=focus;col=ink.rgb;vec4 mv=viewMatrix*vec4(position.x*spot.w+spot.x,position.y*ink.w+spot.y,position.z*spot.w+spot.z,1.);
     vec3 n=normalize(mat3(viewMatrix)*vec3(position.x,0.,position.z));rim=abs(dot(n,normalize(mv.xyz)));col*=smoothstep(9.,34.,-mv.z);gl_Position=projectionMatrix*mv;}`,
   fragmentShader:`uniform float tick;varying vec3 col;varying float h,rim,on;void main(){
     float band=.72+.28*sin(h*70.-tick*3.4);gl_FragColor=vec4(col*rim*rim*pow(max(0.,1.-h),1.8)*band*(.07+.3*on),1.);}`}));
 mesh.frustumCulled=false;mesh.name='District beacons';mesh.renderOrder=4;scene.add(mesh);
 return w=>{
   const aim=w.tour?.aim?.id,run=!!w.tour?.run;let change=false;
   list.forEach((o,i)=>{const v=run?0:o.id===aim?1:.12;if(focus.array[i]!==v){focus.array[i]=v;change=true;}});
   if(change)focus.needsUpdate=true;mesh.visible=!!w.tour;
 };
}
// City limits. A lattice lights up where the pilot is about to meet them, at
// any height, so the edge of the map is never an invisible wall.
export function createBorder(scene,tick){
 const near={value:0},mesh=new T.Mesh(new T.PlaneGeometry(40,24),new T.ShaderMaterial({...additive,side:T.DoubleSide,uniforms:{tick,near},
   vertexShader:`varying vec2 q;varying vec3 P;void main(){q=position.xy;vec4 w=modelMatrix*vec4(position,1.);P=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
   fragmentShader:`uniform float tick,near;varying vec2 q;varying vec3 P;
   void main(){
     vec2 r=vec2(1.,1.7320508),u=vec2(P.x+P.z,P.y)*.58,a=mod(u,r)-r*.5,b=mod(u-r*.5,r)-r*.5,c=abs(dot(a,a)<dot(b,b)?a:b);
     float d=length(q*vec2(.05,.0834)),line=smoothstep(.41,.5,max(dot(c,vec2(.5,.8660254)),c.x)),fade=max(0.,1.-d);
     float wave=.5+.5*sin(d*17.-tick*5.);
     gl_FragColor=vec4((vec3(.05,.95,1.55)*line*(.35+.65*wave)+vec3(.012,.06,.12))*fade*fade*near,1.);
   }`}));
 mesh.name='City limits';mesh.renderOrder=8;mesh.visible=false;scene.add(mesh);
 return w=>{
   const south=w.x>quay.west-2&&w.x<quay.east+2?quay.z:reach,gaps=[reach-w.x,reach+w.x,south-w.z,reach+w.z];
   let k=0;for(let i=1;i<4;i++)if(gaps[i]<gaps[k])k=i;
   near.value=w.stage==='street'?T.MathUtils.smoothstep(20-gaps[k],0,15):0;mesh.visible=near.value>.002;if(!mesh.visible)return;
   const y=Math.max(9,w.h+1.5),off=2.2;
   if(k<2){mesh.position.set(k?-reach-off:reach+off,y,w.z);mesh.rotation.y=Math.PI/2;}
   else{mesh.position.set(w.x,y,k===2?south+(south<reach?.25:off):-reach-off);mesh.rotation.y=0;}
 };
}
// Neon rings. Idle courses show only their labelled start gate.
export function createRings(scene,tick){
 const max=courses.reduce((n,c)=>n+c.gates.length,0),tube=new T.TorusGeometry(1,.024,8,56),halo=new T.TorusGeometry(1,.1,6,56),g=new T.InstancedBufferGeometry();
 const position=[...tube.attributes.position.array,...halo.attributes.position.array],soft=[...new Array(tube.attributes.position.count).fill(0),...new Array(halo.attributes.position.count).fill(1)],shift=tube.attributes.position.count;
 const normal=[...tube.attributes.normal.array,...halo.attributes.normal.array];
 g.setAttribute('position',new T.Float32BufferAttribute(position,3));g.setAttribute('normal',new T.Float32BufferAttribute(normal,3));g.setAttribute('soft',new T.Float32BufferAttribute(soft,1));
 g.setIndex([...tube.index.array,...Array.from(halo.index.array,i=>i+shift)]);
 const make=n=>new T.InstancedBufferAttribute(new Float32Array(max*n),n).setUsage(T.DynamicDrawUsage),at=make(4),facing=make(3),ink=make(4);
 g.setAttribute('at',at);g.setAttribute('facing',facing);g.setAttribute('ink',ink);g.instanceCount=0;
 const mesh=new T.Mesh(g,new T.ShaderMaterial({...additive,side:T.DoubleSide,uniforms:{tick},
   vertexShader:`attribute vec4 at,ink;attribute vec3 facing;attribute float soft;varying vec4 col;varying float s,a,rim,near;
   void main(){
     vec3 f=normalize(facing),r=normalize(cross(vec3(0.,1.,0.),f)),u=cross(f,r);mat3 m=mat3(r,u,f);
     float swell=1.+.05*soft*ink.a;
     vec3 p=m*(position*at.w*swell)+at.xyz;vec4 mv=viewMatrix*vec4(p,1.);
     s=soft;a=atan(position.y,position.x);col=ink;rim=abs(dot(normalize(mat3(viewMatrix)*(m*normal)),normalize(mv.xyz)));near=smoothstep(1.,5.,-mv.z);gl_Position=projectionMatrix*mv;}`,
   fragmentShader:`uniform float tick;varying vec4 col;varying float s,a,rim,near;void main(){
     float run=pow(max(0.,.5+.5*cos(a*3.-tick*5.)),6.);
     vec3 c=s<.5?col.rgb*(.75+1.1*run*col.a)+vec3(.35)*col.a:col.rgb*rim*rim*(.08+.12*col.a);
     gl_FragColor=vec4(c*near,1.);}`}));
 mesh.frustumCulled=false;mesh.name='Course rings';mesh.renderOrder=7;scene.add(mesh);
 const signs=courses.map(c=>{
   const paper=document.createElement('canvas');paper.width=640;paper.height=192;const k=paper.getContext('2d'),tone=c.kind==='drive'?'#ff5fa8':'#7dffb0';
   k.fillStyle='rgba(3,9,22,.72)';k.beginPath();k.roundRect(6,6,628,180,30);k.fill();k.strokeStyle=tone;k.lineWidth=5;k.stroke();
   k.textAlign='center';k.fillStyle='#f4faff';k.font='800 62px "Pretendard","Malgun Gothic",Arial,sans-serif';k.fillText(c.name,320,86,590);
   k.fillStyle=tone;k.font='700 38px "Pretendard","Malgun Gothic",Arial,sans-serif';k.fillText(c.kind==='drive'?'호버카로 통과하면 출발':'비행슈트로 통과하면 출발',320,148,590);
   const tex=new T.CanvasTexture(paper);tex.colorSpace=T.SRGBColorSpace;
   const m=new T.Mesh(new T.PlaneGeometry(6.4,1.92),new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{art:{value:tex}},
     vertexShader:'varying vec2 st;varying float d;void main(){st=uv;vec4 mv=modelViewMatrix*vec4(position,1.);d=-mv.z;gl_Position=projectionMatrix*mv;}',
     fragmentShader:'uniform sampler2D art;varying vec2 st;varying float d;void main(){vec4 c=texture2D(art,st);gl_FragColor=vec4(c.rgb*1.25,c.a*(1.-smoothstep(70.,120.,d))*smoothstep(1.5,4.,d));}'}));
   const s=c.gates[0];m.position.set(s.x,s.y+s.r+1.75,s.z);m.name='Course sign';m.renderOrder=9;scene.add(m);return m;
 });
 return (w,camera)=>{
   const tour=w.tour;mesh.visible=!!tour;for(const m of signs)m.visible=!!tour&&!tour.run;
   if(!tour)return;
   let i=0;const run=tour.run,t=tick.value;
   const put=(o,c,lit)=>{at.setXYZW(i,o.x,o.y,o.z,o.r);facing.setXYZ(i,o.dx,o.dy,o.dz);ink.setXYZW(i,...c,lit);i++;};
   for(const c of courses){
     const tone=c.kind==='drive'?[2.3,.16,.95]:[.3,2.1,.85];
     if(!run)put(c.gates[0],tone.map(x=>x*.42),.3+.3*Math.sin(t*3.2));
     else if(run.course===c)c.gates.forEach((o,k)=>{
       if(k<run.next-1)return;
       if(k===run.next-1){if(run.flash>0)put({...o,r:o.r*(1+.5*(1-run.flash))},[.6*run.flash,2.2*run.flash,2.6*run.flash],run.flash);return;}
       const d=k-run.next;put(o,d===0?[2.6,1.25,.12]:tone.map(x=>x*Math.max(.1,.5-.12*d)),d===0?1:0);
     });
   }
   g.instanceCount=i;at.needsUpdate=facing.needsUpdate=ink.needsUpdate=true;
   for(const m of signs)if(m.visible)m.rotation.y=Math.atan2(camera.position.x-m.position.x,camera.position.z-m.position.z);
 };
}
// Scrolling text ribbons share one long strip per message.
export function tickerTexture(){
 const paper=document.createElement('canvas');paper.width=2048;paper.height=512;const c=paper.getContext('2d');
 const rows=[['미르 타워 전망대  ◆  MIR TOWER OBSERVATORY  ◆  고도 134 m  ◆  승강기는 남쪽 보도에서  ◆  ','#7df3ff'],
  ['미르 우주항  ▶  화성 08:20 탑승 중  ▶  유로파 09:05 정시  ▶  타이탄 10:40 지연  ▶  달 셔틀 5분 간격  ▶  ','#ffc27a'],
  ['MIR CITY LIVE  ///  오늘 밤 비, 새벽까지  ///  스카이루프 외곽 차선 원활  ///  야시장 02시까지  ///  ','#ff6fb1'],
  ['네온 항만 24시간 하역 중  ●  유리 정원 야간 개장  ●  WELCOME VOYAGER  ●  ','#9dffc4']];
 rows.forEach(([text,ink],i)=>{
   c.save();c.beginPath();c.rect(0,i*128,2048,128);c.clip();c.fillStyle='#02060f';c.fillRect(0,i*128,2048,128);
   c.font='800 74px "Pretendard","Malgun Gothic",Arial,sans-serif';c.textBaseline='middle';c.fillStyle=ink;
   const w=c.measureText(text).width,k=2048/w;c.setTransform(k,0,0,1,0,0);c.fillText(text,0,i*128+68);c.restore();
 });
 const tex=new T.CanvasTexture(paper);tex.colorSpace=T.SRGBColorSpace;tex.wrapS=T.RepeatWrapping;tex.anisotropy=4;return tex;
}
export function tickerMaterial(tick,texture){
 return new T.ShaderMaterial({side:T.DoubleSide,uniforms:{tick,art:{value:texture}},
   vertexShader:`attribute vec3 tape;varying vec2 st;varying vec3 k,P;void main(){st=uv;k=tape;vec4 w=modelMatrix*vec4(position,1.);P=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
   fragmentShader:`uniform sampler2D art;uniform float tick;varying vec2 st;varying vec3 k,P;
   void main(){
     // tape: row, metres of band per texture repeat, scroll speed
     vec2 q=vec2(st.x/k.y+tick*k.z/k.y,(3.-k.x+st.y)*.25),cell=fract(vec2(st.x*9.,st.y*17.));
     vec3 c=texture2D(art,q).rgb;float led=smoothstep(.5,.28,length(cell-.5));
     float d=length(P-cameraPosition);led=mix(led,.55,smoothstep(8.,40.,d));
     c=c*c*2.6*led+vec3(.002,.006,.014);
     gl_FragColor=vec4(mix(vec3(.02,.045,.1),c,exp(-max(0.,d-20.)*.0052)),1.);
   }`});
}
