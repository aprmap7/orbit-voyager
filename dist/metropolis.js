import {createRoadsters} from './roadsters.js';
import {createPilot} from './suit.js';
import * as T from './vendor/three.module.min.js';
import {blocks,roads,railLines,platform} from './surface.js';
import {rng} from './random.js';
import {posters} from './signage.js';
import {makeMaterial,makeRoad,makeSky} from './city-materials.js';
import {createPeople} from './people.js';
import {hologram} from './whale.js';

const aqua=[.028,2.03,3.39],rose=[3.94,.034,.77],gold=[3.3,.86,.089],purple=[1.07,.24,3.89],red=[4.1,.032,.019];
const pale=[1.48,2.29,2.42],metal=[.042,.065,.103],iron=[.018,.027,.046],rim=[.094,.131,.148];
const colors=[aqua,rose,gold,purple,pale],windows=[[.13,.57,.78],[.37,.49,1.03],[.18,.69,.74],[.52,.39,.82],[.76,.46,.26]];
const v=new T.Vector3(),quat=new T.Quaternion(),scale=new T.Vector3(),euler=new T.Euler(),mat=new T.Matrix4();
function dim(c,f){return c.map(k=>k*f);}
function rect(list,x,y,z,w,h,d,c=iron,kind=0,yaw=0,bank=0,pitch=0){
 list.push([x,y,z,w,h,d,c,kind,yaw,bank,pitch]);
}
function put(mesh,i,a,dx=0,dy=0,dz=0){
 const [x,y,z,w,h,d,,,yaw,bank,pitch]=a;
 mat.compose(v.set(x+dx,y+dy,z+dz),quat.setFromEuler(euler.set(pitch,yaw,bank,'YXZ')),scale.set(w,h,d));
 mesh.setMatrixAt(i,mat);
}
function batch(parent,list,material,planes=false,dynamic=false){
 const geo=planes?new T.PlaneGeometry():new T.BoxGeometry();
 const buf=new Float32Array(list.length*4);
 const mesh=new T.InstancedMesh(geo,material,list.length);
 for(let i=0;i<list.length;i++){
   const a=list[i];buf.set(a[6],4*i);buf[i*4+3]=a[7];put(mesh,i,a);
 }
 geo.setAttribute('data',new T.InstancedBufferAttribute(buf,4));
 if(dynamic){mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);}
 else mesh.computeBoundingSphere();
 parent.add(mesh);return mesh;
}
function construct(parent,material,poster){
 const rand=rng(96411);
 const bits=[],boards=[],wire=[],lamps=[];
 const box=(...a)=>rect(bits,...a);
 const strip=(x,y,z,w,h,d,color,yaw=0)=>box(x,y,z,w,h,d,color,2,yaw);
 function billboard(x,y,z,w,h,id,angle=0,glow=1.87){
    const dx=Math.sin(angle),dz=Math.cos(angle);
    box(x-dx*.17,y,z-dz*.17,w+.32,h+.32,.27,iron,0,angle);
    rect(boards,x,y,z,w,h,1,[glow,glow,glow],id,angle);
    if(w>5)strip(x+dx*.03,y+h*.5+.2,z+dz*.03,w*.92,.078,.084,colors[id%4],angle);
 }
 function light(x,y,z,color,size=1){
    lamps.push([x,y,z,...color,size]);
 }
 function cable(a,b,dip){
   let prev=a;
   for(let i=1;i<=15;i++){
     const t=i/15,p=a.map((v,k)=>v+(b[k]-v)*t);
     p[1]-=dip*t*(1-t)*4;wire.push(...prev,...p);prev=p;
   }
 }
 for(const o of blocks){
   const {x,z,h}=o, k=o.style,c=colors[k],glass=windows[k];
   const near=Math.max(Math.abs(x),Math.abs(z))<145;
   // The pillars step back in three stages to break up the silhouettes.
   box(x,5.5,z,32,11,32,metal);
   box(x,(h+10)*.5,z,31.8,h-10,31.8,glass,1);
   box(x,h+.35,z,32.1,.7,32.1,iron);
   const roof=5+o.split*12;
   box(x,h+roof*.5,z,21,roof,20,dim(glass,.61),1);
   box(x,h+roof+.18,z,21.5,.38,20.5,iron);
   for(const s of [-1,1]){
     strip(x+s*10.72,h+roof+.16,z,.09,.21,20.6,c);
     strip(x,h+roof+.16,z+s*10.24,21.4,.21,.08,c);
   }
   for(let i=0;i<3;i++){
     box(x+4.5,h+roof+1.26,z-6+i*4.12,6.12,1.76,3.35,metal);
     for(let j=-2;j<=2;j++)box(x+4.5+j*.91,h+roof+2.16,z-6+i*4.12,.45,.07,2.7,iron);
   }
   box(x-4,h+roof+4,z-3,7,8,6,metal);
   box(x-4,h+roof+12,z-3,.19,14,.19,rim);
   strip(x-4,h+roof+19,z-3,.31,.48,.31,red);
   // The shop plinth and the vertical fins use the same atlas on every side.
   for(let j=0;j<4;j++){
     const yaw=j*Math.PI*.5,sn=Math.sin(yaw),cs=Math.cos(yaw);
     const build=(u,y,v,w,ht,d,col,kind=0)=>box(x+cs*u+sn*v,y,z-sn*u+cs*v,w,ht,d,col,kind,yaw);
     const sign=(u,y,v,w,ht,id,r=0,g=2.32)=>billboard(x+cs*u+sn*v,y,z-sn*u+cs*v,w,ht,id,yaw+r,g);
     const col=colors[(k+j)%4];
     build(0,10.3,16.25,32.65,.55,.54,iron);
     build(0,10.39,16.56,31.96,.122,.09,dim(col,.61),2);
     build(0,h-1.4,16.01,31,.38,.32,c,2);
     build(-14.7,h*.52,16.12,.97,h*.9,1.09,metal);
     build(-14.7,.60*h,16.72,.125,h*.76,.13,dim(c,.79),2);
     if(!near)continue;
     for(let l=-1;l<=1;l++){
       const u=l*10.34;
       const ca=colors[(j+l+k+7)%4],lit=dim(ca,.29);
       build(u,2.01,16.14,9.75,3.73,.25,lit,4);
       build(u,4.18,17.23,10.14,.42,2.83,iron);
       build(u,4.04,18.68,10.06,.095,.11,ca,2);
       build(u,4.48,16.25,9.6,.75,.34,metal);
       build(u,5.22,16.8,8.9,.06,1.31,dim(ca,.56),2);
       for(const off of [-4.76,-2.31,2.31,4.76])build(u+off,1.94,16.42,.14,3.86,.37,iron);
       build(u,.19,16.4,9.9,.32,.47,iron);
       if(l===0){
         // Match the square emblem to the shopfront without stretching it.
         const art=8+((k+j*2)%8);
         sign(-3.17,6.94,16.55,2.85,2.89,art);
         sign(1.42,6.94,16.55,5.96,2.89,16+art);
       }
       else{
         build(u,7.31,16.14,9.65,2.85,.28,dim(glass,.5),1);
         for(let f=0;f<4;f++)build(u,6.27+f*.53,16.44,9.7,.086,.235,iron);
       }
     }
     for(const u of [7.45,12.6]){
       build(u,h*.52,16.11,.33,h*.8,.62,rim);
       build(u+.08,h*.56,16.47,.082,h*.63,.09,dim(col,.62),2);
     }
     for(let level=0;level<4;level++){
       const y=13+level*7.4;
       build(-6,y,16.7,11,.32,1.61,metal);
       build(-6,y+.19,17.48,10.9,.068,.077,dim(c,.42),2);
     }
     sign(12,10+rand()*3,18.92,3.36,11.3,4+(j+k)%4,Math.PI*.5);
     sign(-10,15+rand()*5,17.31,3.14,14.6,4+(j+k+1)%4,0,1.78);
     if((j+k)%2===0)sign(.46,h*.39+6,16.99,12.55,19.4,(k+j*3)%4,0,1.92);
     else sign(-.12,20,17.47,11.2,8.21,(k+2*j+8)%16,0,1.66);
     for(let u=-12;u<16;u+=7){
       build(u,1.1,22,.21,2.2,.21,metal);
       build(u,1.96,22,.26,.17,.26,col,2);
     }
     // Curbs, vending machines, awnings, guard rails, and warm laneway lights.
     build(-6.9,1.16,17.67,1.42,2.32,1.04,rim);
     sign(-6.9,1.49,18.25,1.15,1.23,10,0,1.9);
     build(-6.93,.56,18.22,1.1,.19,.17,iron);
     build(4,1.01,19.61,6.2,.088,.1,metal);
     build(4,.59,19.61,6.2,.066,.1,rim);
     for(let i=0;i<=3;i++)build(1+i*2,.53,19.61,.09,1.06,.08,rim);
     for(let i=0;i<5;i++){
       build(6.64+i*1.45,3.24,18.37,.44,.75,.44,dim(gold,.81),2);
       build(6.64+i*1.45,3.7,18.37,.41,.32,.35,iron);
     }
   }
   if(bits.length>1120){batch(parent,bits,material);bits.length=0;}
 }
 // Additional skyline, observation decks and the central radio spire.
 for(let j=0;j<104;j++){
   const th=j*2.4,r=259+rand()*110,h=90+rand()*225;
   const x=Math.cos(th)*r,z=Math.sin(th)*r;
   box(x,h*.5,z,20+rand()*39,h,24,windows[j%5],1);
   strip(x,h,z+11.94,21,.44,.2,colors[j%4]);
 }
 for(let j=0;j<4;j++){
    const th=j*Math.PI*.5,x=234*Math.sin(th),z=-234*Math.cos(th);
    for(let k=0;k<5;k++){
       const w=37-k*6.8;
       box(x,18+k*37,z,w,36,w,windows[(j+1)%5],1);
       strip(x,36+k*37,z,w+.7,.71,w+.7,k%2?rose:aqua);
    }
    strip(x,196,z,.9,35,.9,rose);
    box(x,97,z,48,8,48,windows[0],3);
    strip(x,94,z,49,1.4,49,aqua);
 }
 for(const x of roads)for(const z of roads){
    for(const s of [-1,1]){
      const a=x+s*8.64,b=z+s*10.4,col=s>0?aqua:rose;
      box(a,3.32,b,.14,6.64,.14,rim);
      box(a,6.78,b,.18,.87,.18,rim,0,0,s*.47);
      box(a-s*1.03,7.18,b,2.25,.15,.28,iron);
      strip(a-s*1.22,7.08,b,1.86,.078,.24,pale);
      light(a-s*1.22,7.04,b,[.44,.78,1.0],3.05);
      box(a,4.8,b,1.49,.83,.33,metal);
      for(let j=0;j<3;j++)strip(a+(j-1)*.44,4.8,b+.18,.28,.28,.1,j===(s>0?0:2)?s>0?red:aqua:iron);
      if(Math.abs(x)<140&&Math.abs(z)<140){
         for(let k=0;k<2;k++)cable([a,10.4+k*.69,b],[a-s*18.1,9.95+k*.69,b-s*1.84],1.63+k*.1);
         for(let j=-2;j<3;j++){
           const q=z+s*(21+j*2.85);
           box(a,.42,q,.22,.84,.22,rim);
           strip(a,.71,q,.24,.133,.24,j%2===0?col:gold);
         }
      }
    }
 }
 for(const z of railLines){
    box(0,platform-1.03,z,446,1.47,3.62,metal);
    for(const s of [-1,1]){
      box(0,platform-.11,z+s*1.82,446,.44,.27,iron);
      strip(0,platform-.81,z+s*1.87,446,.12,.14,aqua);
      strip(0,platform-1.71,z+s*1.69,446,.078,.19,gold);
    }
    for(let x=-216;x<=216;x+=6)box(x,platform-1.79,z,.23,.47,3.89,iron);
    for(const x of [-178,-122,-66,-10,10,66,122,178]){
      box(x,(platform-1.66)/2,z,1.19,platform-1.66,1.63,metal);
      strip(x-.38,8.56,z+.83,.069,14.88,.13,gold);
      for(const s of [-1,1])box(x+s*1.19,platform-3.16,z,.72,4.28,1.48,rim,0,0,-s*.74);
      billboard(x,9.46,z+.86,1,3.5,7);
    }
 }
 // Street-facing originals for the landing corridor.
 billboard(-10.1,12.09,-10.69,8.72,13.71,0,.34,2.12);
 billboard(10.79,13.24,-10.85,6.32,12.02,1,-.36,2.42);
 billboard(-9,6.4,5.4,2.25,7.34,6,.27,2.3);
 billboard(9.13,7.84,3.6,2.54,9.35,5,-.34,2.04);
 for(const s of [-1,1]){
    box(s*9.66,4.21,4+s*.8,.16,8.48,.16,metal);
    light(s*9.12,6.3,4+s*.8,s>0?[.96,.04,.21]:[1,.38,.063],7);
 }
 if(bits.length)batch(parent,bits,material);
 batch(parent,boards,poster,true);
 const wires=new T.BufferGeometry();wires.setAttribute('position',new T.Float32BufferAttribute(wire,3));
 parent.add(new T.LineSegments(wires,new T.ShaderMaterial({
   vertexShader:'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:'void main(){gl_FragColor=vec4(.004,.007,.014,1.);}'
 })));
 return lamps;
}
function transit(scene,material){
 const fleet=[],entries=[],rand=rng(2216),trainParts=[],trains=[];
 for(const z of railLines){
   const offset=trainParts.length;
   for(let k=0;k<5;k++){
     const x=k*12.62-25.24;
     const body=(u,y,v,w,h,d,c,t=0,a=0)=>rect(trainParts,x+u,platform+y,v,w,h,d,c,t,0,a);
     body(0,1.34,0,12.32,2.52,2.93,[.24,.33,.42]);
     body(0,2.65,0,11.9,.24,2.69,rim);
     body(0,.3,0,12.45,.33,3.09,iron);
     body(0,1.8,0,11.98,1.04,3.02,iron);
     body(0,.92,0,12.34,.21,3.038,k%2?rose:aqua,2);
     for(let m=-4;m<=4;m++)body(m*1.29,1.82,0,1.03,.80,3.065,m===4?gold:dim(pale,.62),2);
     for(const s of [-1,1]){
       body(s*4.29,1.37,0,.019,2.28,3.11,iron);
       body(s*6.22,1.24,0,.14,.21,2.4,k===4?pale:red,2);
     }
   }
   trains.push({start:offset,z});
 }
 const train=batch(scene,trainParts,material,false,true);
 for(let k=0;k<126;k++){
   const start=fleet.length,perp=k%3===0,rev=k%2?1:-1;
   const yaw=(perp?Math.PI*.5:0)+(rev<0?Math.PI:0);
   const bed=[metal,rim,[.061,.018,.053],[.13,.139,.17]][k%4];
   const light=colors[k%4];
   const part=(x,y,z,w,h,d,c,mode=0,pitch=0)=>rect(fleet,x*Math.cos(yaw)+z*Math.sin(yaw),y,z*Math.cos(yaw)-x*Math.sin(yaw),w,h,d,c,mode,yaw,0,pitch);
   part(0,0,0,1.85,.47,4.05,bed);
   part(0,.4,.15,1.44,.42,2.11,[.012,.044,.085]);
   part(0,.64,.14,1.25,.095,1.65,bed);
   part(0,.37,1.31,1.42,.125,.67,metal,0,.57);
   part(0,-.133,-2.08,1.63,.116,.105,red,2);
   part(0,-.26,0,1.61,.07,3.42,dim(light,.54),2);
   for(const s of [-1,1]){
     part(s*.63,.02,2.05,.56,.13,.11,pale,2);
     part(s*.962,-.08,-.23,.089,.09,2.97,light,2);
     part(s*.97,0,-1.43,.38,.49,1.48,iron);
     part(s*.97,-.045,-2.21,.26,.23,.17,light,2);
   }
   const from=k<16?0:(Math.floor(rand()*7)-3)*56;
   entries.push({start,len:fleet.length-start,perp,rev,
     axis:from+rev*(2.2+rand()*2.6),y:(k%4===0?8:24)+(k%4===0?0:Math.floor(rand()*4)*7)+rand()*2,
     speed:11.9+rand()*8,phase:k<4?[-26,-76,-23,31][k]:rand()*402-201});
 }
 const traffic=batch(scene,fleet,material,false,true);
 const wrap=(a,w)=>a-w*Math.floor((a+w*.5)/w);
 return time=>{
   let idx=0;
   for(const entry of entries){
     const {start,len,axis,perp}=entry;
     const d=wrap(entry.phase+time*entry.speed*entry.rev,402);
     const h=entry.y+.23*Math.sin(time*1.47+start);
     for(let j=start;j<start+len;j++)put(traffic,idx++,fleet[j],perp?d:axis,h,perp?axis:d);
   }
   traffic.instanceMatrix.needsUpdate=true;
   for(const [i,t] of trains.entries()){
     const x=wrap((time*14.8-85)*(i?-1:1)+i*155,472);
     for(let j=t.start;j<t.start+trainParts.length/2;j++)put(train,j,trainParts[j],x,0,t.z);
   }
   train.instanceMatrix.needsUpdate=true;
 };
}
function streetHalos(scene,lights){
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(lights.flatMap(l=>l.slice(0,3)),3));
 geo.setAttribute('tint',new T.Float32BufferAttribute(lights.flatMap(l=>l.slice(3)),4));
 const points=new T.Points(geo,new T.ShaderMaterial({
   transparent:true,blending:T.AdditiveBlending,depthWrite:false,
   vertexShader:`attribute vec4 tint;varying vec3 col;
   void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;
   gl_PointSize=clamp(tint.w*760./max(1.,-mv.z),2.,400.);col=tint.rgb*exp(mv.z*.012);}`,
   fragmentShader:`varying vec3 col;
   void main(){float d=length(gl_PointCoord-.5);
   gl_FragColor=vec4(col*(.31*exp(-d*11.)+.047*exp(-d*4.))*(1.-smoothstep(.32,.5,d)),1.);}`
 }));
 scene.add(points);
}
function rain(scene,tick,mobile){
 const rand=rng(8875),count=mobile?2400:5200,field=new Float32Array(count*6);
 for(let j=0;j<count;j++){
    const seed=[rand(),rand(),rand()];
    field.set(seed,6*j);field.set(seed,6*j+3);
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.BufferAttribute(field,3));
 const drops=new T.LineSegments(g,new T.ShaderMaterial({
   uniforms:{tick},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
   vertexShader:`uniform float tick;varying vec3 color;
    void main(){
     float tip=float(gl_VertexID%2);
     vec3 cube=vec3(31.,18.,31.);
     vec3 wind=vec3(-3.41,-19.-position.z*9.,-.8);
     vec3 p=mod(position*cube+tick*wind-cameraPosition+cube*.5,cube)-cube*.5;
     p+=wind*tip*(.014+.009*position.x);
     float f=clamp(1.-length(p)/17.,0.,1.)*step(.07,p.y+cameraPosition.y);
     color=mix(vec3(.092,.28,.47),vec3(.39,.105,.31),.5+.5*sin(p.x*.39))*f*(.39+.65*tip);
     gl_Position=projectionMatrix*viewMatrix*vec4(p+cameraPosition,1.);
    }`,
   fragmentShader:`varying vec3 color;void main(){gl_FragColor=vec4(color,1.);}`
 }));
 drops.frustumCulled=false;drops.renderOrder=8;scene.add(drops);return drops;
}
export async function createMetropolis(renderer,type,mobile){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(69,1,.093,820),reflected=camera.clone();
 const target=new T.WebGLRenderTarget(480,270,{type,depthBuffer:true});
 const tick={value:0},material=makeMaterial(tick),poster=makeMaterial(tick,posters());
 const sky=makeSky(),road=makeRoad(target.texture,tick);scene.add(sky,road);
 const lamps=construct(scene,material,poster);streetHalos(scene,lamps);
 const updateTraffic=transit(scene,material),drops=rain(scene,tick,mobile);
 const advert=hologram(scene,tick),pilot=await createPilot(scene,renderer),people=createPeople(scene,pilot);
 const garage=createRoadsters(scene);
 let counter=0;
 function render(walk,view,reduced){
   const t=tick.value=walk.clock;
   garage.update(walk);people.update(walk,camera);
   updateTraffic(t);advert(t);sky.position.copy(camera.position);
   const size=Math.min(1,Math.sqrt((mobile?168000:340000)/(view.width*view.height)));
   const w=Math.round(view.width*size),h=Math.round(view.height*size);
   const resize=target.width!==w||target.height!==h;
   if(resize)target.setSize(w,h);
   const key=camera.position.x+camera.position.z+camera.position.y+camera.rotation.y+camera.rotation.x;
   if(resize||!mobile||counter++%2===0||Math.abs(key-(walk.lastMirror||0))>.05){
     walk.lastMirror=key;
     const back=renderer.getRenderTarget();
     reflected.fov=camera.fov;reflected.aspect=camera.aspect;
     reflected.position.copy(camera.position);reflected.position.y*=-1;
     reflected.rotation.set(-camera.rotation.x,camera.rotation.y,-camera.rotation.z,'YXZ');
     reflected.updateProjectionMatrix();
     road.visible=false;drops.visible=false;
     for(const c of garage.models)c.floor.visible=false;
     renderer.setRenderTarget(target);renderer.render(scene,reflected);renderer.setRenderTarget(back);
     road.visible=true;drops.visible=true;
     for(const c of garage.models)c.floor.visible=true;
   }
 }
 function prime(frame){
   const previous=renderer.getRenderTarget();
   camera.position.set(0,2.2,26.7);camera.updateMatrixWorld();
   people.update({x:0,z:23,h:0,clock:0,vx:0,vz:0,reveal:1,actorY:0,face:0,foot:0,speed:0,run:0,
     grounded:true,beam:1,shipY:3.82,takeHeight:0,q:1.53},camera);
   garage.update({clock:0});updateTraffic(0);advert(0);sky.position.copy(camera.position);
   renderer.setRenderTarget(frame);renderer.render(scene,camera);
   renderer.setRenderTarget(previous);
 }
 return {scene,camera,render,people,pilot,garage,prime};
}
