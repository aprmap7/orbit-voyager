import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/loaders/GLTFLoader.js';

// Skinned citizens. The GLB clips are played once through AnimationMixer while
// loading and every joint matrix is stored in a float texture. Afterwards one
// instanced draw per outfit and distance band animates the whole crowd on the
// GPU, each person at an independent clip, phase, speed, size and colour.
const rate=30,lanes=3;
async function open(id,file){
 const loader=new GLTFLoader(),data=document.getElementById(id);
 if(!data)return loader.loadAsync(file);
 const binary=atob(data.textContent.trim()),buf=new Uint8Array(binary.length);
 for(let j=0;j<buf.length;j++)buf[j]=binary.charCodeAt(j);
 return loader.parseAsync(buf.buffer,'');
}
function bake(gltf){
 const root=gltf.scene,mixer=new T.AnimationMixer(root),rigs=new Map(),clips={},mat=new T.Matrix4(),foot=new T.Vector3();
 root.updateMatrixWorld(true);
 root.traverse(o=>{if(o.isSkinnedMesh&&!rigs.has(o.skeleton))rigs.set(o.skeleton,{bones:o.skeleton.bones,inverse:o.skeleton.boneInverses,bind:o.bindMatrix.clone()});});
 let rows=0;
 for(const a of gltf.animations){
   const frames=Math.max(1,Math.round(a.duration*rate));
   clips[a.name.toLowerCase()]={clip:a,start:rows,frames,duration:a.duration,stride:1};rows+=frames+1;
 }
 // Soldier.glb keeps its visor on a second skeleton without hands or feet.
 const body=[...rigs.values()].find(r=>r.bones.some(b=>/LeftToeBase$/.test(b.name)));
 for(const r of rigs.values()){
   r.width=r.bones.length*3;r.data=new Float32Array(r.width*rows*4);
   r.hand=r.bones.findIndex(b=>/RightHand$/.test(b.name));r.toe=r.bones.find(b=>/LeftToeBase$/.test(b.name));
 }
 for(const [name,c] of Object.entries(clips)){
   const action=mixer.clipAction(c.clip);action.play();let near=Infinity,far=-Infinity;
   for(let f=0;f<=c.frames;f++){
     mixer.setTime(f%c.frames/c.frames*c.duration);root.updateMatrixWorld(true);
     for(const r of rigs.values()){
       r.bones.forEach((bone,j)=>{
         const e=mat.multiplyMatrices(bone.matrixWorld,r.inverse[j]).multiply(r.bind).elements,at=((c.start+f)*r.width+j*3)*4;
         for(let k=0;k<3;k++)for(let m=0;m<4;m++)r.data[at+k*4+m]=e[k+m*4];
       });
     }
     const z=foot.setFromMatrixPosition(body.toe.matrixWorld).z;near=Math.min(near,z);far=Math.max(far,z);
   }
   // Two steps per cycle: ground covered equals twice the foot's travel.
   c.stride=Math.max(.4,2*(far-near)*(name.startsWith('run')?1.32:1));
   action.stop();mixer.uncacheClip(c.clip);
 }
 for(const r of rigs.values()){
   const tex=r.texture=new T.DataTexture(r.data,r.width,rows,T.RGBAFormat,T.FloatType);
   tex.minFilter=tex.magFilter=T.NearestFilter;tex.needsUpdate=true;
   r.grip=new T.Vector3();if(r.hand>=0)r.grip.setFromMatrixPosition(mat.copy(r.inverse[r.hand]).multiply(r.bind).invert());
 }
 return {rigs,clips};
}
const vertexShader=`
 precision highp sampler2D;
 attribute vec4 place,pose,extra;
 #ifndef PARASOL
 attribute vec4 skinIndex,skinWeight;
 #ifdef TAGGED
 attribute float _tag;
 #endif
 #endif
 uniform sampler2D joints,looks;
 uniform vec4 grip;
 varying vec3 P,N,rest,pigment,trim;
 varying vec2 st;
 varying float kind,seed,fade;
 void blend(int j,float w,float row,inout vec4 a,inout vec4 b,inout vec4 c){
   int x=j*3,y=int(row);
   #ifdef SMOOTH
   float f=fract(row);
   a+=w*mix(texelFetch(joints,ivec2(x,y),0),texelFetch(joints,ivec2(x,y+1),0),f);
   b+=w*mix(texelFetch(joints,ivec2(x+1,y),0),texelFetch(joints,ivec2(x+1,y+1),0),f);
   c+=w*mix(texelFetch(joints,ivec2(x+2,y),0),texelFetch(joints,ivec2(x+2,y+1),0),f);
   #else
   a+=w*texelFetch(joints,ivec2(x,y),0);b+=w*texelFetch(joints,ivec2(x+1,y),0);c+=w*texelFetch(joints,ivec2(x+2,y),0);
   #endif
 }
 void main(){
   int id=int(extra.z+.5);
   vec4 coat=texelFetch(looks,ivec2(0,id),0),legs=texelFetch(looks,ivec2(1,id),0),accent=texelFetch(looks,ivec2(2,id),0);
   vec4 a=vec4(0.),b=vec4(0.),c=vec4(0.);
   vec3 p=position,n=normal;
   seed=legs.a;fade=extra.w;trim=accent.rgb;st=uv;rest=position;
   #ifdef PARASOL
   blend(int(grip.w),1.-pose.z,pose.x,a,b,c);
   if(pose.z>.001)blend(int(grip.w),pose.z,pose.y,a,b,c);
   vec4 h=vec4(grip.xyz,1.);
   vec3 hand=vec3(dot(a,h),dot(b,h),dot(c,h));
   float t=.075+.03*sin(pose.x*.21+seed*9.);
   p=vec3(p.x+p.y*(-.052),p.y,p.z-p.y*t)+hand+vec3(-.012,-.09,-.012);
   kind=position.y>.62?13.:9.;pigment=accent.rgb*(.17+.11*seed);
   #else
   #ifdef TAGGED
   float option=floor(_tag/16.);kind=_tag-option*16.;
   #else
   float option=0.;kind=6.;
   #endif
   vec4 tone=texelFetch(looks,ivec2(3,id),0),hair=texelFetch(looks,ivec2(4,id),0);
   pigment=kind<.5?tone.rgb:kind<1.5?hair.rgb:(kind<2.5||kind>10.5&&kind<11.5||kind>7.5&&kind<8.5)?coat.rgb:kind<3.5?legs.rgb:kind<4.5?vec3(.012,.014,.03):kind<5.5?accent.rgb:kind<6.5?mix(vec3(.34,.39,.46),coat.rgb,.42):kind<7.5?vec3(.02,.028,.05):kind<9.5?vec3(.022,.03,.056):accent.rgb;
   // Shoulder and hip breadth vary before skinning, so joints stay aligned.
   float body=smoothstep(.3,.95,p.y)*(1.-smoothstep(1.4,1.52,p.y))*(1.-smoothstep(.2,.32,abs(p.x)));
   p.xz*=1.+(tone.a-1.)*body;
   float w=0.;
   for(int i=0;i<BONES;i++){
     float k=skinWeight[i];if(k<.004)continue;
     int j=int(skinIndex[i]+.5);w+=k;
     if(pose.z<.999)blend(j,k*(1.-pose.z),pose.x,a,b,c);
     if(pose.z>.001)blend(j,k*pose.z,pose.y,a,b,c);
   }
   vec4 q=vec4(p,1.);
   p=vec3(dot(a,q),dot(b,q),dot(c,q))/w;
   n=vec3(dot(a.xyz,n),dot(b.xyz,n),dot(c.xyz,n));
   // The head turns toward whatever has the person's attention.
   float head=smoothstep(1.44,1.6,rest.y)*step(abs(rest.x),.3);
   float g=extra.x*head,sg=sin(g),cg=cos(g);
   vec2 pivot=vec2(0.,-.02);
   p.xz-=pivot;p.xz=vec2(cg*p.x+sg*p.z,cg*p.z-sg*p.x)+pivot;n.xz=vec2(cg*n.x+sg*n.z,cg*n.z-sg*n.x);
   if(option>.5&&mod(floor(coat.a/exp2(option)),2.)<.5)p=vec3(0.,-3.,0.);
   #endif
   // Recoil from a passing car.
   float sl=sin(extra.y),cl=cos(extra.y);
   p.yz=vec2(cl*p.y-sl*p.z,sl*p.y+cl*p.z);n.yz=vec2(cl*n.y-sl*n.z,sl*n.y+cl*n.z);
   float sy=sin(place.w),cy=cos(place.w);
   p*=pose.w;
   P=vec3(cy*p.x+sy*p.z,p.y,cy*p.z-sy*p.x)+place.xyz;
   N=vec3(cy*n.x+sy*n.z,n.y,cy*n.z-sy*n.x);
   gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
 }`;
const fragmentShader=`
 uniform sampler2D print;
 uniform float tick;
 varying vec3 P,N,rest,pigment,trim;
 varying vec2 st;
 varying float kind,seed,fade;
 float line(float d,float w){float a=fwidth(d);return 1.-smoothstep(w,w+a+.0006,abs(d));}
 void main(){
   if(fade<.999&&fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005838))))>fade)discard;
   vec3 v=normalize(cameraPosition-P),n=normalize(N);if(dot(v,n)<0.)n=-n;
   float d=length(P-cameraPosition),fine=1.-smoothstep(5.,17.,d);
   vec3 ink=pigment;float gloss=.16,lit=0.;
   vec3 glow=vec3(0.);
   bool front=rest.z<0.;
   if(kind<.5){ // skin, with brows, eyes and lips on the face plane
     vec2 f=vec2(abs(rest.x)-.034,rest.y-1.688);
     if(front&&rest.y>1.5){
       float eye=1.-smoothstep(.7,1.,length(f/vec2(.0155,.0068)));
       float iris=1.-smoothstep(.6,1.,length(f/vec2(.0066,.0072)));
       float brow=line(f.y-.0215+.16*f.x*f.x*90.,.0028)*step(abs(f.x),.0185);
       float lips=line(rest.y-1.6035,.0036)*step(abs(rest.x),.019);
       ink=mix(ink,vec3(.62,.66,.7),eye*fine);
       ink=mix(ink,vec3(.012,.014,.02),max(iris*eye,brow)*fine);
       ink=mix(ink,ink*vec3(1.05,.42,.42),lips*.7*fine);
     }
     gloss=.22;
   }else if(kind<1.5){ // hair
     ink*=.72+.5*pow(abs(sin(rest.x*210.+rest.z*160.+sin(rest.y*40.))),3.)*fine;gloss=.42;
   }else if(kind<2.5){ // coat: placket, pocket welts, luminous hem and cuff piping
     float limb=step(.235,abs(rest.x));
     float seam=line(rest.x,.0035)*step(rest.z,-.02)*(1.-limb);
     float pocket=line(rest.y-.93-abs(rest.x)*.24,.0045)*step(.07,abs(rest.x))*step(abs(rest.x),.155)*float(front)*(1.-limb);
     ink*=1.-.72*max(seam,pocket)*fine;
     float hem=line(rest.y-.572,.0075)*(1.-limb),cuff=line(abs(rest.x)-.676,.0065)*limb;
     float yoke=line(rest.y-1.392-.05*cos(rest.x*15.),.0055)*(1.-limb)*step(.3,seed);
     glow=trim*(hem+cuff+yoke)*1.05;gloss=.3;
   }else if(kind<3.5){ // trousers with a reflective side stripe
     float side=smoothstep(.062,.07,abs(rest.x)-.075+.05*smoothstep(.95,.2,rest.y))*line(rest.z-.004,.0075);
     glow=trim*side*.5*step(.45,seed);ink*=.86+.14*sin(rest.y*52.);
   }else if(kind<4.5){ // boots
     glow=trim*line(rest.y-.016,.0055)*.85*step(.55,fract(seed*7.3));gloss=.52;
   }else if(kind<5.5){lit=1.;}
   else if(kind<6.5){ // android shell
     float panel=max(line(rest.x,.0022)*step(1.,rest.y),line(rest.y-1.31+.3*abs(rest.x),.0025));
     ink*=1.-.6*panel*fine;gloss=.85;
     if(front&&rest.y>1.6){float slit=line(rest.y-1.688,.0062)*step(abs(rest.x),.062);glow=trim*slit*1.55;}
     glow+=trim*line(rest.y-.965,.005)*.55;
   }else if(kind<7.5){gloss=.5;glow=trim*.05*pow(max(0.,1.-abs(dot(n,v))),2.);}
   else if(kind<8.5){ // printed outfit: re-dye the flat colour regions
     vec3 t=texture2D(print,st).rgb;
     float yellow=smoothstep(.12,.34,min(t.r,t.g)-t.b),red=smoothstep(.2,.42,t.r-max(t.g,t.b)*1.4),cyan=smoothstep(.06,.2,min(t.g,t.b)-t.r);
     float shade=max(t.r,t.g);
     ink=mix(t,pigment*(.35+1.1*shade),yellow);
     glow=trim*(.42*red*shade+.36*cyan);ink=mix(ink,trim*.12,red*.6);
     gloss=.2+.35*yellow;
   }else if(kind<9.5){gloss=.36;}
   else if(kind<10.5){ // AR visor
     float sweep=pow(max(0.,cos(rest.x*24.-tick*2.4+seed*6.3)),14.);
     ink=vec3(.004,.012,.03);glow=trim*(.36+.95*sweep+.3*line(rest.y-1.697,.004));gloss=1.;
   }else if(kind<11.5){ // quilted jacket
     float limb=step(.235,abs(rest.x)),u=mix(rest.y*15.5,abs(rest.x)*15.5,limb),q=abs(fract(u)-.5);
     ink*=.58+.62*smoothstep(0.,.3,.5-q);
     n=normalize(n+vec3(0.,(fract(u)-.5)*.9*(1.-limb),0.));
     float zip=line(rest.x,.006)*step(rest.z,-.02)*(1.-limb)*step(rest.y,1.6);
     glow=trim*(zip*.55+line(rest.y-.985,.008)*(1.-limb)*.8);gloss=.46;
   }else if(kind<12.5){lit=1.;ink=vec3(.55,1.05,1.3)*(.8+.3*sin(rest.y*400.+tick*5.));}
   else{ // umbrella: ribs and a bright rim
     float seams=abs(fract(st.x*10.+.5)-.5);
     ink+=pigment*(.19+.11*sin(st.x*62.832))+.014;
     glow=pigment*(1.7*step(st.y,.043)+.53*(1.-smoothstep(.004,.026,seams)));gloss=.5;
   }
   vec3 r=reflect(-v,n);
   float rim=pow(max(0.,1.-max(0.,dot(n,v))),2.7);
   vec3 edge=vec3(.025,.81,1.94)*max(0.,n.x)+vec3(1.86,.035,.42)*max(0.,-n.x);
   vec3 color=ink*(.36+.31*n.y+.3*max(0.,dot(n,normalize(vec3(.56,.7,.43)))));
   color+=edge*(.04+.25*rim)*(.55+gloss)+vec3(.077,.106,.209)*max(0.,r.y)*(.1+rim)*(.4+gloss);
   // Shopfront strips and lamps slide over the wet fabric.
   float strip=pow(max(0.,1.-abs(.13-r.y+.14*r.x)*4.),4.);
   color+=(edge*.5+vec3(.1,.16,.2))*strip*gloss*gloss+vec3(.44,.15,.037)*pow(max(0.,dot(r,normalize(vec3(-.62,.53,.6)))),20.)*(.3+gloss);
   color=mix(color+glow,ink,lit);
   gl_FragColor=vec4(mix(vec3(.024,.062,.12),color,exp(-max(0.,d-6.)*.008)),1.);
 }`;
function parasol(){
 const cap=new T.SphereGeometry(.756,40,6,0,Math.PI*2,0,Math.PI*.5),a=cap.attributes.position,uv=cap.attributes.uv;
 for(let i=0;i<a.count;i++){
   const t=uv.getX(i)*Math.PI*20;
   a.setY(i,.72+a.getY(i)*.32-.025*Math.cos(t)*(1-uv.getY(i)));
 }
 cap.computeVertexNormals();
 const rod=new T.CylinderGeometry(.011,.011,1.03,5,1).translate(0,.44,0),grip=new T.CylinderGeometry(.019,.017,.15,6,1).translate(0,.02,0);
 const list=[cap,rod,grip],pos=[],nor=[],st=[],idx=[];
 for(const g of list){
   const base=pos.length/3,h=g.attributes;
   for(let i=0;i<h.position.count;i++){pos.push(h.position.getX(i),h.position.getY(i),h.position.getZ(i));nor.push(h.normal.getX(i),h.normal.getY(i),h.normal.getZ(i));st.push(h.uv.getX(i),h.uv.getY(i));}
   for(let i=0;i<g.index.count;i++)idx.push(base+g.index.getX(i));
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));g.setAttribute('uv',new T.Float32BufferAttribute(st,2));g.setIndex(idx);
 return g;
}
export async function createCitizens(scene,tick,capacity){
 let gltf,source='Citizens.glb';
 try{gltf=await open('cityFolk','./assets/Citizens.glb');}
 catch(e){
   // The pilot's own model shares the skeleton and always ships with the game.
   console.warn('Citizens.glb unavailable, using Soldier.glb',e?.message||e);
   gltf=await open('flightSuit','./assets/Soldier.glb');source='Soldier.glb';
 }
 const {rigs,clips}=bake(gltf),outfits={},looks=new Float32Array(1024*5*4);
 const table=new T.DataTexture(looks,5,1024,T.RGBAFormat,T.FloatType);table.minFilter=table.magFilter=T.NearestFilter;
 const blank=new T.DataTexture(new Uint8Array([90,90,90,255]),1,1);blank.needsUpdate=true;
 gltf.scene.traverse(o=>{
   if(!o.isSkinnedMesh)return;
   const m=/^(.+)_(\d)$/.exec(o.name),name=m?m[1]:'soldier',level=m?+m[2]:0;
   if(!m&&outfits.soldier){outfits.soldier.extra.push(o);return;}
   const f=outfits[name]??={levels:[],extra:[],rig:rigs.get(o.skeleton),print:o.material.map||blank};f.levels[level]=o.geometry;
 });
 const uniforms=(rig,print)=>({joints:{value:rig.texture},looks:{value:table},print:{value:print},tick,grip:{value:new T.Vector4(...rig.grip.toArray(),rig.hand)}});
 const slots=()=>['place','pose','extra'].map(()=>new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage));
 const batches=[];
 function mesh(geo,attrs,defines,values,name,mirror,side=T.DoubleSide){
   const g=new T.InstancedBufferGeometry();g.index=geo.index;
   for(const k of ['position','normal','uv','skinIndex','skinWeight','_tag'])if(geo.attributes[k])g.setAttribute(k,geo.attributes[k]);
   if(!g.attributes.uv)g.setAttribute('uv',new T.BufferAttribute(new Uint8Array(geo.attributes.position.count*2),2));
   attrs.forEach((a,i)=>g.setAttribute(['place','pose','extra'][i],a));g.instanceCount=0;
   const m=new T.Mesh(g,new T.ShaderMaterial({vertexShader,fragmentShader,defines,uniforms:values,side}));
   m.frustumCulled=false;m.name=name;m.visible=false;m.userData.mirror=mirror;scene.add(m);return m;
 }
 for(const [name,f] of Object.entries(outfits)){
   const values=uniforms(f.rig,f.print);f.bands=[];
   for(let k=0;k<lanes;k++){
     // Reflections are blurred by the wet road, so they use the next level down.
     const attrs=slots(),level=i=>f.levels[Math.min(i,f.levels.length-1)];
     const defs=i=>({BONES:i?i>1?2:3:4,...(i<2?{SMOOTH:1}:{}),...(level(0).attributes._tag?{TAGGED:1}:{})});
     const main=mesh(level(k),attrs,defs(k),values,'Citizens · '+name+' '+k,false),twin=mesh(level(Math.min(2,k+1)),attrs,defs(Math.min(2,k+1)),values,'Citizens · '+name+' '+k+' reflection',true);
     const band={attrs,count:0,meshes:[main,twin]};f.bands.push(band);batches.push(band);
     for(const o of f.extra)for(const mirror of [false,true])band.meshes.push(mesh(o.geometry,attrs,defs(1),uniforms(rigs.get(o.skeleton),o.material.map||blank),'Citizens · '+o.name+' '+k,mirror));
   }
 }
 const shade=new Map(),dome=parasol();
 for(const rig of rigs.values()){
   if(rig.hand<0)continue;
   const attrs=slots(),values=uniforms(rig,blank),defs={PARASOL:1,SMOOTH:1};
   const band={attrs,count:0,meshes:[mesh(dome,attrs,defs,values,'Umbrellas',false),mesh(dome,attrs,defs,values,'Umbrellas · reflection',true)]};
   shade.set(rig,band);batches.push(band);
 }
 function write(band,a,row0,row1,mix,x,z){
   if(band.count>=capacity)return;
   const i=band.count++*4,[p,q,e]=band.attrs;
   p.array[i]=x;p.array[i+1]=a.y;p.array[i+2]=z;p.array[i+3]=a.yaw;
   q.array[i]=row0;q.array[i+1]=row1;q.array[i+2]=mix;q.array[i+3]=a.size;
   e.array[i]=a.gaze;e.array[i+1]=a.lean;e.array[i+2]=a.id;e.array[i+3]=a.fade;
 }
 let reflection=false;
 return {
   clips,source,outfits:Object.keys(outfits),
   clip:name=>clips[name]||clips[name.split('_')[0]]||clips.idle,
   // Colours and accessories are fixed per person and uploaded once.
   dress(list){
     for(const a of list){
       const at=a.id*20,put=(k,c,w)=>{looks.set(c,at+k*4);looks[at+k*4+3]=w;};
       put(0,a.coat,a.options);put(1,a.legs,a.seed);put(2,a.accent,1);put(3,a.skin,a.build);put(4,a.hair,1);
     }
     table.needsUpdate=true;
   },
   begin(){for(const b of batches)b.count=0;},
   add(a,level,x,z){
     const f=outfits[a.outfit]||Object.values(outfits)[0],row0=a.was.clip.start+a.was.phase*a.was.clip.frames,row1=a.now.clip.start+a.now.phase*a.now.clip.frames;
     write(f.bands[level],a,row0,row1,a.blend,x,z);
     if(a.umbrella)write(shade.get(f.rig),a,row0,row1,a.blend,x,z);
   },
   finish(){
     for(const b of batches){
       for(const m of b.meshes){m.geometry.instanceCount=b.count;m.visible=b.count>0&&m.userData.mirror===reflection;}
       if(b.count)for(const a of b.attrs){a.clearUpdateRanges();a.addUpdateRange(0,b.count*4);a.needsUpdate=true;}
     }
   },
   mirror(on){reflection=on;for(const b of batches)for(const m of b.meshes)m.visible=b.count>0&&m.userData.mirror===on;}
 };
}
