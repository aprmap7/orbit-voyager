import {createRoadsters} from './roadsters.js';
import {createPilot} from './suit.js';
import * as T from './vendor/three.module.min.js';
import {blocks,roads,railLines,railHalf,railPiers,platform,isLot,tower,garden} from './layout.js';
import {rng} from './random.js';
import {posters} from './signage.js';
import {makeMaterial,makeGround,makeSky,clarity} from './city-materials.js';
import {createPeople} from './people.js';
import {createSkyline} from './skyline.js';
import {createTrail,createHeadlights,createBeacons,createBorder,createRings,streaks} from './neon.js';
import {roadsNear} from './skyway.js';
import {hologram} from './whale.js';
import {aqua,rose,gold,pale,red,metal,iron,rim,colors,windows,dim,rect,batch,merge} from './kit.js';

// Tower shells are always drawn. Shopfronts, signs and railings are batched per
// block, so a street fades into ground fog and then costs nothing.
function construct(parent,material,poster,signs){
 const rand=rng(96411);
 const wire=[],lamps=[],detail=[],shells=[];
 let bits=[],small=[];
 const posters=new Map(),box=(...a)=>rect(bits,...a);
 function close(reach,name){
   // Louvres, mullions and railings are only worth drawing up close.
   for(const [list,far] of [[bits,reach],[small,96]])if(list.length){
     const m=batch(parent,list,material);m.name=name;if(reach)detail.push({m,reach:far});
   }
   bits=[];small=[];
 }
 // City-wide lists are cut into nine districts, so the frustum can skip most.
 function regions(list,name,reach){
   const map=new Map();
   for(const a of list){const k=Math.floor((a[0]+336)/224)*8+Math.floor((a[2]+336)/224);if(!map.has(k))map.set(k,[]);map.get(k).push(a);}
   for(const [k,part] of map){const m=batch(parent,part,material);m.name=name+' '+k;if(reach)detail.push({m,reach});}
 }
 const strip=(x,y,z,w,h,d,color,yaw=0)=>box(x,y,z,w,h,d,color,2,yaw);
 function billboard(x,y,z,w,h,id,angle=0,glow=1.87){
    const dx=Math.sin(angle),dz=Math.cos(angle);
    box(x-dx*.17,y,z-dz*.17,w+.32,h+.32,.27,iron,0,angle);
    const quarter=Math.floor((x+336)/112)+','+Math.floor((z+336)/112);if(!posters.has(quarter))posters.set(quarter,[]);
    rect(posters.get(quarter),x,y,z,w,h,1,[glow,glow,glow],id,angle);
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
   // The outermost ring only needs the side that faces the last avenue.
   const near=o.edge?null:[0,1,2,3],inward=o.edge?[[Math.abs(z)>280,z>0?2:0],[Math.abs(x)>280,x>0?3:1]].filter(a=>a[0]).map(a=>a[1]):near;
   const street=bits;bits=shells;
   // The pillars step back in three stages to break up the silhouettes.
   box(x,5.5,z,32,11,32,metal);
   box(x,(h+10)*.5,z,31.8,h-10,31.8,glass,1);
   box(x,h+.35,z,32.1,.7,32.1,iron);
   const roof=5+o.split*12;
   if(!o.pad){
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
   }
   bits=street;
   // The shop plinth and the vertical fins use the same atlas on every side.
   for(let j=0;j<4;j++){
     const yaw=j*Math.PI*.5,sn=Math.sin(yaw),cs=Math.cos(yaw);
     const build=(u,y,v,w,ht,d,col,kind=0)=>box(x+cs*u+sn*v,y,z-sn*u+cs*v,w,ht,d,col,kind,yaw);
     const tiny=(u,y,v,w,ht,d,col,kind=0)=>rect(small,x+cs*u+sn*v,y,z-sn*u+cs*v,w,ht,d,col,kind,yaw);
     const sign=(u,y,v,w,ht,id,r=0,g=2.32)=>billboard(x+cs*u+sn*v,y,z-sn*u+cs*v,w,ht,id,yaw+r,g);
     const col=colors[(k+j)%4];
     build(0,10.3,16.25,32.65,.55,.54,iron);
     build(0,10.39,16.56,31.96,.122,.09,dim(col,.61),2);
     build(0,h-1.4,16.01,31,.38,.32,c,2);
     build(-14.7,h*.52,16.12,.97,h*.9,1.09,metal);
     build(-14.7,.60*h,16.72,.125,h*.76,.13,dim(c,.79),2);
     if(!inward.includes(j))continue;
     for(let l=-1;l<=1;l++){
       const u=l*10.34;
       const ca=colors[(j+l+k+7)%4],lit=dim(ca,.29);
       build(u,2.01,16.14,9.75,3.73,.25,lit,4);
       build(u,4.18,17.23,10.14,.42,2.83,iron);
       build(u,4.04,18.68,10.06,.095,.11,ca,2);
       build(u,4.48,16.25,9.6,.75,.34,metal);
       build(u,5.22,16.8,8.9,.06,1.31,dim(ca,.56),2);
       for(const off of [-4.76,-2.31,2.31,4.76])tiny(u+off,1.94,16.42,.14,3.86,.37,iron);
       tiny(u,.19,16.4,9.9,.32,.47,iron);
       if(l===0){
         // Match the square emblem to the shopfront without stretching it.
         const art=8+((k+j*2)%8);
         sign(-3.17,6.94,16.55,2.85,2.89,art);
         sign(1.42,6.94,16.55,5.96,2.89,16+art);
       }
       else{
         build(u,7.31,16.14,9.65,2.85,.28,dim(glass,.5),1);
         for(let f=0;f<4;f++)tiny(u,6.27+f*.53,16.44,9.7,.086,.235,iron);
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
     if((j+k)%2===0)sign(.46,h*.39+6,16.99,12.55,19.4,64+(k+j*3)%4,0,1.92);
     else sign(-.12,20,17.47,11.2,8.21,64+(k+2*j+8)%16,0,1.66);
     for(let u=-12;u<16;u+=7){
       // No bollards on a ramp or inside an arcade.
       if(roadsNear(x+cs*u+sn*22,z-sn*u+cs*22,[]).some(r=>r.y<3.4&&Math.abs(r.lat)<r.t.half+.7))continue;
       tiny(u,1.1,22,.21,2.2,.21,metal);
       build(u,1.96,22,.26,.17,.26,col,2);
     }
     // Curbs, vending machines, awnings, guard rails, and warm laneway lights.
     tiny(-6.9,1.16,17.67,1.42,2.32,1.04,rim);
     sign(-6.9,1.49,18.25,1.15,1.23,10,0,1.9);
     tiny(-6.93,.56,18.22,1.1,.19,.17,iron);
     tiny(4,1.01,19.61,6.2,.088,.1,metal);
     tiny(4,.59,19.61,6.2,.066,.1,rim);
     for(let i=0;i<=3;i++)tiny(1+i*2,.53,19.61,.09,1.06,.08,rim);
     for(let i=0;i<5;i++){
       build(6.64+i*1.45,3.24,18.37,.44,.75,.44,dim(gold,.81),2);
       tiny(6.64+i*1.45,3.7,18.37,.41,.32,.35,iron);
     }
   }
   // Scrolling LED parapets on the towers that face the two central streets.
   if(Math.abs(x)<30&&Math.abs(z)<150||Math.abs(z)<30&&Math.abs(x)<90){
     const e=15.4,v=16.82,row=2+(k+j0(x,z))%2,put=(at,to)=>signs.push({row,at,to,h:1.12});
     if(Math.abs(x)<30)x>0?put([x-v,10.9,z-e],[x-v,10.9,z+e]):put([x+v,10.9,z+e],[x+v,10.9,z-e]);
     if(Math.abs(z)<30)z>0?put([x+e,10.9,z-v],[x-e,10.9,z-v]):put([x-e,10.9,z+v],[x+e,10.9,z+v]);
   }
   close(222,'Block '+x+','+z);
 }
 regions(shells,'Tower shells',0);
 // Additional skyline, observation decks and the central radio spire.
 for(let j=0;j<104;j++){
   const th=j*2.4,r=404+rand()*88,h=90+rand()*225;
   const x=Math.cos(th)*r,z=Math.sin(th)*r;
   box(x,h*.5,z,20+rand()*39,h,24,windows[j%5],1);
   strip(x,h,z+11.94,21,.44,.2,colors[j%4]);
 }
 for(let j=0;j<4;j++){
    // Three stepped arcologies close the long views. North belongs to the port.
    if(!j)continue;
    const th=j*Math.PI*.5,x=364*Math.sin(th),z=-364*Math.cos(th);
    for(let k=0;k<5;k++){
       const w=37-k*6.8;
       box(x,18+k*37,z,w,36,w,windows[(j+1)%5],1);
       strip(x,36+k*37,z,w+.7,.71,w+.7,k%2?rose:aqua);
    }
    strip(x,196,z,.9,35,.9,rose);
    box(x,97,z,48,8,48,windows[0],1);
    for(const s of [-1,1]){strip(x,92.9,z+s*24.2,48.6,.5,.4,aqua);strip(x+s*24.2,92.9,z,.4,.5,48.6,aqua);}
 }
 close(0,'Horizon');
 for(const x of roads)for(const z of roads){
    // The tower's feet and the open districts replace the usual crossing.
    if(x===tower.x&&z===tower.z)continue;
    for(const s of [-1,1]){
      const a=x+s*8.64,b=z+s*10.4,col=s>0?aqua:rose;
      if(isLot(a,b)||z===-280&&Math.abs(x)<100)continue;
      box(a,3.32,b,.14,6.64,.14,rim);
      box(a,6.78,b,.18,.87,.18,rim,0,0,s*.47);
      box(a-s*1.03,7.18,b,2.25,.15,.28,iron);
      strip(a-s*1.22,7.08,b,1.86,.078,.24,pale);
      light(a-s*1.22,7.04,b,[.44,.78,1.0],3.05);
      box(a,4.8,b,1.49,.83,.33,metal);
      for(let j=0;j<3;j++)strip(a+(j-1)*.44,4.8,b+.18,.28,.28,.1,j===(s>0?0:2)?s>0?red:aqua:iron);
      if(Math.abs(x)<230&&Math.abs(z)<230){
         if(Math.abs(x)<140&&Math.abs(z)<140)for(let k=0;k<2;k++)cable([a,10.4+k*.69,b],[a-s*18.1,9.95+k*.69,b-s*1.84],1.63+k*.1);
         for(let j=-2;j<3;j++){
           const q=z+s*(21+j*2.85);
           if(isLot(a,q))continue;
           box(a,.42,q,.22,.84,.22,rim);
           strip(a,.71,q,.24,.133,.24,j%2===0?col:gold);
         }
      }
    }
 }
 regions(bits,'Crossings',215);bits=[];
 for(const z of railLines){
    const span=railHalf*2;
    box(0,platform-1.03,z,span,1.47,3.62,metal);
    for(const s of [-1,1]){
      box(0,platform-.11,z+s*1.82,span,.44,.27,iron);
      strip(0,platform-.81,z+s*1.87,span,.12,.14,aqua);
      strip(0,platform-1.71,z+s*1.69,span,.078,.19,gold);
    }
    for(let x=6-railHalf;x<railHalf;x+=6)box(x,platform-1.79,z,.23,.47,3.89,iron);
    for(const x of railPiers){
      box(x,(platform-1.66)/2,z,1.19,platform-1.66,1.63,metal);
      strip(x-.38,8.56,z+.83,.069,14.88,.13,gold);
      for(const s of [-1,1])box(x+s*1.19,platform-3.16,z,.72,4.28,1.48,rim,0,0,-s*.74);
      billboard(x,9.46,z+.86,1,3.5,7);
    }
 }
 // Street-facing originals for the landing corridor.
 billboard(-10.1,12.09,-10.69,8.72,13.71,64,.34,2.12);
 billboard(10.79,13.24,-10.85,6.32,12.02,65,-.36,2.42);
 // These two hang at the corners, clear of the ramps and of the pavement.
 billboard(-10.9,6.6,11,2.25,7.34,6,.4,2.3);
 billboard(10.9,7.84,11,2.54,9.35,5,-.4,2.04);
 for(const s of [-1,1]){
    box(s*11.3,4.21,10.75,.16,8.48,.16,metal);
    light(s*10.6,6.3,11.6,s>0?[.96,.04,.21]:[1,.38,.063],7);
 }
 close(0,'Monorail and avenue');
 for(const [k,list] of posters){const m=batch(parent,list,poster,true);m.name='Signs '+k;detail.push({m,reach:236});}
 const wires=new T.BufferGeometry();wires.setAttribute('position',new T.Float32BufferAttribute(wire,3));
 parent.add(new T.LineSegments(wires,new T.ShaderMaterial({
   vertexShader:'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:'void main(){gl_FragColor=vec4(.004,.007,.014,1.);}'
 })));
 return {lamps,cull(c){
   for(const o of detail){const s=o.m.boundingSphere;o.range=Math.hypot(s.center.x-c.x,s.center.z-c.z)-s.radius;o.m.visible=o.range<o.reach;}
 },
 // Blurred reflections do not need shopfronts from two streets away.
 mirror(on){for(const o of detail)o.m.visible=o.range<(on?o.reach<100?46:Math.min(92,o.reach):o.reach);}};
}
const j0=(x,z)=>Math.abs(Math.round((x+z)/56));
// Each car and each train is one merged mesh, moved by a single matrix.
function vehicle(k){
 const list=[],bed=[metal,rim,[.061,.018,.053],[.13,.139,.17]][k%4],light=colors[k%4];
 const part=(x,y,z,w,h,d,c,mode=0,pitch=0)=>rect(list,x,y,z,w,h,d,c,mode,0,0,pitch);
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
 return merge(list);
}
function transit(scene,material,mobile){
 const entries=[],rand=rng(2216),trains=[],count=mobile?96:156,flowing=11;
 for(const [i,z] of railLines.entries()){
   const parts=[];
   for(let k=0;k<5;k++){
     const x=k*12.62-25.24;
     const body=(u,y,v,w,h,d,c,t=0,a=0)=>rect(parts,x+u,platform+y,v,w,h,d,c,t,0,a);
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
   const m=new T.Mesh(merge(parts),material);m.position.z=z;m.name='Monorail '+(i+1);m.geometry.computeBoundingSphere();scene.add(m);trains.push(m);
 }
 // Low lanes thread under the skyway, high lanes pass over it. Lanes that would
 // meet a ramp, the tower beams or the terminal are never generated.
 for(let k=0;k<count;k++){
   const perp=k%3===0,rev=k%2?1:-1,from=k<18?0:(Math.floor(rand()*11)-5)*56,near=Math.abs(from);
   const ramp=near===112||near===224||perp&&from===0,low=(k%3===1||k<4)&&!ramp;
   const arch=!perp&&from===0||perp&&from===tower.z,lift=Math.floor(rand()*3);
   const y=low?8.7+rand()*1.5:38+(arch?lift%2:lift)*5+rand()*1.6;
   const lo=!perp&&low&&near<90?-226:-334,hi=!perp&&low&&(from===56||from===0)?228:334;
   entries.push({kind:k%4,perp,yaw:(perp?Math.PI*.5:0)+(rev<0?Math.PI:0),rev,axis:from+rev*(2.2+rand()*2.6),y,lo,hi,
     speed:11.9+rand()*8,phase:k<4?[-26,-76,-23,31][k]:lo+rand()*(hi-lo)});
 }
 const fleets=[0,1,2,3].map(k=>{
   const m=new T.InstancedMesh(vehicle(k),material,count/4+flowing+1);m.frustumCulled=false;m.instanceMatrix.setUsage(T.DynamicDrawUsage);m.name='Hover traffic '+k;scene.add(m);return m;
 });
 const tails=streaks(scene,count+flowing,'Traffic light streaks');
 entries.forEach((e,i)=>tails.tone(i,dim(colors[e.kind],.5),5.5+e.speed*.32));
 for(let i=0;i<flowing;i++)tails.tone(count+i,dim(colors[i%4],.5),7);
 const mat=new T.Matrix4(),tilt=new T.Matrix4(),used=[0,0,0,0];
 const put=(k,i,x,y,z,yaw,pitch=0)=>{
   mat.makeRotationY(yaw);if(pitch)mat.multiply(tilt.makeRotationX(pitch));mat.setPosition(x,y,z);fleets[k].setMatrixAt(used[k]++,mat);
   tails.put(i,x,y,z,yaw+Math.PI);
 };
 return (time,w)=>{
   used.fill(0);
   entries.forEach((e,i)=>{
     const span=e.hi-e.lo,d=e.lo+((e.phase+time*e.speed*e.rev-e.lo)%span+span)%span,h=e.y+.23*Math.sin(time*1.47+i*19);
     put(e.kind,i,e.perp?d:e.axis,h,e.perp?e.axis:d,e.yaw);
   });
   // Skyway traffic is simulated with the physics, so it can brake for you.
   (w?.flow||[]).forEach((c,i)=>put(c.ink,count+i,c.x,c.y+.56+.03*Math.sin(time*2+i),c.z,c.yaw+Math.PI,-Math.atan(c.slope)));
   fleets.forEach((m,k)=>{m.count=used[k];m.instanceMatrix.needsUpdate=true;});tails.done();
   trains.forEach((m,i)=>{const span=railHalf*2+88,x=(time*14.8-85)*(i?-1:1)+i*155;m.position.x=x-span*Math.floor((x+span/2)/span);});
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
   uniforms:{tick,shelter:{value:0}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
   vertexShader:`uniform float tick,shelter;varying vec3 color;
    void main(){
     float tip=float(gl_VertexID%2);
     vec3 cube=vec3(31.,18.,31.);
     vec3 wind=vec3(-3.41,-19.-position.z*9.,-.8);
     vec3 p=mod(position*cube+tick*wind-cameraPosition+cube*.5,cube)-cube*.5;
     p+=wind*tip*(.014+.009*position.x);
     float f=clamp(1.-length(p)/17.,0.,1.)*step(.07,p.y+cameraPosition.y)*mix(1.,smoothstep(7.,13.,length(p.xz)),shelter);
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
 const tick={value:0},material=makeMaterial(tick),poster=makeMaterial(tick,posters()),solid=makeMaterial(tick);solid.side=T.DoubleSide;
 const sky=makeSky(),ground=makeGround(target.texture,tick,mobile),road=ground.surface,signs=[];scene.add(sky,road);
 const city=construct(scene,material,poster,signs);streetHalos(scene,city.lamps);
 const skyline=createSkyline(scene,{material,solid,poster,ground,tick,signs});
 const updateTraffic=transit(scene,material,mobile),drops=rain(scene,tick,mobile);
 const advert=hologram(scene,tick),pilot=await createPilot(scene,renderer),people=await createPeople(scene,pilot,tick,mobile);
 const garage=createRoadsters(scene),trail=createTrail(scene),beamers=createHeadlights(scene),beacons=createBeacons(scene,tick),border=createBorder(scene,tick),rings=createRings(scene,tick);
 const over=[];
 let counter=0,plane=0,shine=1,shelter=0,last=0;
 // The mirror follows the wet surface under the pilot: street, skyway or pad.
 // Between two surfaces the reflection dips for a moment instead of jumping.
 function level(walk,dt){
   const goal=walk.wet?walk.base||0:0;
   if(Math.abs(goal-plane)>1.2){shine=Math.max(0,shine-dt*8);if(shine===0)plane=goal;}
   else{plane=goal;shine=Math.min(1,shine+dt*4.5);}
   ground.uniforms.shine.value=shine;
   const x=walk.x,z=walk.z,h=walk.h||0,roofed=roadsNear(x,z,over).some(o=>o.tube&&Math.abs(h-o.y)<6)||h<garden.r&&Math.hypot(x-garden.x,z-garden.z)<garden.r||h<13&&z<-265&&Math.abs(x)<76||over.some(o=>!o.t.ground&&o.y-h>3&&Math.abs(o.lat)<o.t.half-1.5);
   shelter+=(roofed-shelter)*(1-Math.exp(-dt*6));drops.material.uniforms.shelter.value=shelter;
   const c=walk.driving;
   if(c){const s=Math.sin(c.yaw),k=Math.cos(c.yaw);ground.uniforms.beam.value.set(c.x,c.z,-s,-k);ground.uniforms.lamps.value.set(c.stop,c.power,c.y,walk.seat);}
   else ground.uniforms.lamps.value.w=0;
 }
 function render(walk,view,reduced){
   const t=tick.value=walk.clock,dt=Math.min(.1,Math.max(0,t-last));last=t;
   const high=walk.stage==='street'?T.MathUtils.smoothstep(camera.position.y,48,122):0;clarity.value+=(high-clarity.value)*(1-Math.exp(-dt*2.2));
   garage.update(walk);people.update(walk,camera,view);
   updateTraffic(t,walk);advert(t);sky.position.copy(camera.position);
   city.cull(camera.position);skyline.update(walk,camera,t);level(walk,dt);
   trail.update(walk,camera);beamers(walk);beacons(walk);border(walk);rings(walk,camera);
   const size=Math.min(1,Math.sqrt((mobile?168000:340000)/(view.width*view.height)));
   const w=Math.round(view.width*size),h=Math.round(view.height*size);
   const resize=target.width!==w||target.height!==h;
   if(resize)target.setSize(w,h);
   const key=camera.position.x+camera.position.z+camera.position.y+camera.rotation.y+camera.rotation.x;
   if(resize||!mobile||counter++%2===0||Math.abs(key-(walk.lastMirror||0))>.05){
     walk.lastMirror=key;
     const back=renderer.getRenderTarget();
     reflected.fov=camera.fov;reflected.aspect=camera.aspect;
     reflected.position.copy(camera.position);reflected.position.y=2*plane-camera.position.y;
     reflected.rotation.set(-camera.rotation.x,camera.rotation.y,-camera.rotation.z,'YXZ');
     reflected.updateProjectionMatrix();
     road.visible=false;drops.visible=false;
     for(const c of garage.models)c.floor.visible=false;
     people.mirror(true);city.mirror(true);skyline.mirror(true,plane);trail.mirror(true,walk.driving?.slope);
     renderer.setRenderTarget(target);renderer.render(scene,reflected);renderer.setRenderTarget(back);
     road.visible=true;drops.visible=true;
     for(const c of garage.models)c.floor.visible=true;
     people.mirror(false);city.mirror(false);skyline.mirror(false,plane);trail.mirror(false);
   }
 }
 // Draw every object once while loading. Nothing is then uploaded or linked
 // for the first time in the middle of a drive.
 function prime(frame){
   const previous=renderer.getRenderTarget(),hidden=[],culled=[];
   camera.position.set(0,2.2,26.7);camera.updateMatrixWorld();
   people.update({x:0,z:23,h:0,clock:0,vx:0,vz:0,reveal:1,actorY:0,face:0,foot:0,speed:0,run:0,
     grounded:true,beam:1,shipY:3.82,takeHeight:0,q:1.53},camera);
   garage.update({clock:0});updateTraffic(0);advert(0);sky.position.copy(camera.position);
   scene.traverse(o=>{if(!o.visible&&o!==scene){hidden.push(o);o.visible=true;}if(o.frustumCulled){culled.push(o);o.frustumCulled=false;}});
   renderer.setRenderTarget(frame);renderer.render(scene,camera);
   for(const o of hidden)o.visible=false;for(const o of culled)o.frustumCulled=true;
   renderer.setRenderTarget(previous);
 }
 // Screen position of the guided place, for the HUD marker.
 const mark=new T.Vector3(),toward=new T.Vector3(),pin={x:0,y:0,far:0,visible:false,aim:null};
 function pointer(walk,view){
   const aim=pin.aim=walk.tour.aim;pin.visible=false;if(!aim)return pin;
   mark.set(aim.x,aim.y,aim.z);toward.subVectors(mark,camera.position);pin.far=toward.length();
   const front=-(toward.x*camera.matrixWorld.elements[8]+toward.y*camera.matrixWorld.elements[9]+toward.z*camera.matrixWorld.elements[10]);
   mark.project(camera);pin.x=(mark.x*.5+.5)*view.cssWidth;pin.y=(.5-mark.y*.5)*view.cssHeight;
   pin.visible=front>.5&&Math.abs(mark.x)<.94&&Math.abs(mark.y)<.86&&(aim.kind==='gate'||pin.far>24);
   return pin;
 }
 return {scene,camera,render,pointer,people,pilot,garage,prime,skyline,trail,ground,get plane(){return plane;}};
}
