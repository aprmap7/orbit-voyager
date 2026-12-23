import * as T from './vendor/three.module.min.js';
const {clamp}=T.MathUtils, V=T.Vector3;
const additive={transparent:true,blending:T.AdditiveBlending,depthWrite:false};
export function makePlumes(scene,ports){
 const lanes=ports.length,steps=19;
 const verts=new Float32Array(steps*lanes*6),uv=new Float32Array(steps*lanes*4),indices=[];
 for(let i=0;i<lanes;i++)for(let j=0;j<steps;j++){
   const n=(i*steps+j)*2;uv.set([0,j/(steps-1),1,j/(steps-1)],n*2);
   if(j)indices.push(n-2,n-1,n,n,n-1,n+1);
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(verts,3).setUsage(T.DynamicDrawUsage));g.setAttribute('uv',new T.BufferAttribute(uv,2));g.setIndex(indices);
 const power={value:0},clock={value:0},speed={value:0};
 const ribbons=new T.Mesh(g,new T.ShaderMaterial({...additive,side:T.DoubleSide,forceSinglePass:true,uniforms:{power,clock,speed},
 vertexShader:`varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
 fragmentShader:`uniform float clock,power,speed;varying vec2 st;
   void main(){float d=abs(st.x-.5)*2.;float y=st.y;
     float flare=(.92+.08*cos(clock*54.-y*12.))*exp(-d*d*4.3);
     vec3 col=mix(vec3(.019,.73,2.6),vec3(.27,.16,2.3),speed*y)+vec3(1.3,3.3,3.1)*exp(-d*d*32.-y*4.);
     gl_FragColor=vec4(col,power*flare*pow(1.-y,1.53));}`}));
 ribbons.frustumCulled=false;ribbons.name='Suit · ion ribbons';scene.add(ribbons);
 const cloud=new T.BufferGeometry(),points=new Float32Array(4*56*3),age=new Float32Array(4*56);
 cloud.setAttribute('position',new T.BufferAttribute(points,3));cloud.setAttribute('age',new T.BufferAttribute(age,1));
 const sparks=new T.Points(cloud,new T.ShaderMaterial({...additive,uniforms:{power},
   vertexShader:`attribute float age;varying float life;void main(){life=age;vec4 p=viewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(14.*life/max(.2,-p.z),1.,8.);}`,
   fragmentShader:`uniform float power;varying float life;void main(){float k=1.-smoothstep(.05,.5,length(gl_PointCoord-.5));gl_FragColor=vec4(.24,1.45,2.75,life*k*power);}`}));
 sparks.frustumCulled=false;sparks.name='Suit · spray';scene.add(sparks);
 const beds=ports.map(()=>Array.from({length:steps},()=>new V()));
 const dir=new V(),side=new V(),toward=new V(),origin=new V(),sample=new V();
 let active=false;
 function update(w,camera,dt,visibility){
   power.value=(w.flightBlend||0)*visibility*(1-.33*(w.surge||0));
   speed.value=w.surge||0;clock.value=w.clock;
   ribbons.visible=sparks.visible=power.value>.015;
   if(!ribbons.visible){active=false;return;}
   ports.forEach((port,i)=>{
     port.getWorldPosition(origin);
     const list=beds[i],nozzle=i%2===0,decay=1-Math.exp(-dt*83);
     if(!active)for(const pos of list)pos.copy(origin);
     for(let j=steps-1;j>0;j--)list[j].lerp(list[j-1],decay);
     list[0].copy(origin);
     dir.set(-w.vx*.045,-1.06-w.vy*.022,-w.vz*.045).normalize();
     side.crossVectors(dir,toward.subVectors(camera.position,origin)).normalize();
     const length=(nozzle?.83:.64)+.43*w.surge;
     for(let j=0;j<steps;j++){
       const t=j/(steps-1),r=(nozzle?.087:.064)*(1-.73*t)+.013*Math.sin(t*17+w.clock*23);
       sample.copy(list[j]).addScaledVector(dir,t*length);
       const p=(i*steps+j)*6;
       for(let k=0;k<2;k++)toward.copy(sample).addScaledVector(side,k?r:-r).toArray(verts,p+k*3);
     }
     for(let j=0;j<56;j++){
       const n=i*56+j,t=(w.clock*2.94+j*.618)%1;
       const a=j*77.74+.67*i,r=t*(.078+.011*(j%13));
       sample.copy(list[Math.floor(t*(steps-1))]).addScaledVector(dir,t*(length+.36));
       sample.x+=Math.cos(a)*r;sample.z+=Math.sin(a)*r;sample.y+=Math.sin(a*.43)*r;
       sample.toArray(points,3*n);age[n]=(1-t)*(.37+.13*(j%5));
     }
   });
   active=true;g.attributes.position.needsUpdate=cloud.attributes.position.needsUpdate=cloud.attributes.age.needsUpdate=true;
 }
 return {update,reset(){active=false;},ribbons,sparks};
}
export function makeWake(scene){
 const pulse={value:0},force={value:0},rush={value:0},clock={value:0};
 const wave=new T.Mesh(new T.PlaneGeometry(10,10),new T.ShaderMaterial({...additive,uniforms:{pulse,force},
   vertexShader:`varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:`varying vec2 st;uniform float pulse,force;void main(){
     float r=length(st-.5)*2.;float d=r-(1.-pow(1.-pulse,2.))*(.41+.54*force);
     float rim=exp(-abs(d)*88.)*1.65+exp(-abs(d)*22.)*.48;
     float rings=pow(.5+.5*cos(121.*d),7.)*step(d,0.)*exp(-abs(d)*5.5);
     gl_FragColor=vec4(.22,.84,1.43,(rim+rings+.91*exp(-r*4.-pulse*8.))*(1.-pulse)*(1.-pulse)*force);}`}));
 wave.rotation.x=-Math.PI*.5;wave.name='Rain · impact wave';scene.add(wave);
 const lines=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({...additive,depthTest:false,uniforms:{rush,clock},
   vertexShader:`varying vec2 st;void main(){st=position.xy;gl_Position=vec4(st,.999,1.);}`,
   fragmentShader:`varying vec2 st;uniform float rush,clock;
   void main(){
     float r=length(st);float angle=atan(st.y,st.x)*47.;
     float seed=fract(sin(floor(angle)*127.2)*351.367);
     float filament=pow(max(0.,1.-2.*abs(fract(angle)-.5)),14.);
     float dash=pow(fract(r*.97-seed-clock*(1.37+seed)),5.);
     gl_FragColor=vec4(.31,.69,1.39,rush*filament*dash*smoothstep(.43,1.1,r)*.64);
   }`}));
 lines.frustumCulled=false;lines.renderOrder=15;lines.name='Velocity · peripheral streaks';scene.add(lines);
 return (w,camera)=>{
   clock.value=w.clock;
   const a=w.impact;
   wave.visible=!!a&&w.clock-a.time<.91;
   if(wave.visible){wave.position.set(a.x,a.y+.033,a.z);force.value=a.force;pulse.value=clamp((w.clock-a.time)/.91,0,1);}
   rush.value=(w.surge||0)*clamp((w.speed-8)/21,0,1);
   lines.visible=rush.value>.014;
 };
}
