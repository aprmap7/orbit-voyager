import * as T from './vendor/three.module.min.js';
import {AU} from './ephemeris.js';
import {createBodies,ringBasis,ringRange} from './bodies.js';
import {createRocks} from './belt.js';
import {station,stops} from './navigation.js';
import {rng} from './random.js';

const V=T.Vector3;
const files=['earth.jpg','clouds.jpg','night.jpg','moon.jpg','sun.jpg','saturn.jpg','rings.png','mars.jpg','mercury.jpg','venus.jpg','jupiter.jpg','uranus.jpg','neptune.jpg'];
function requestMaps(bank,mobile,renderer){
  // All materials start with a procedural surface. Individual images can fail
  // independently, without delaying navigation or blanking a whole planet.
  const packed=document.getElementById('maps');
  const data=packed?JSON.parse(packed.textContent):null;
  async function load(name){
    const id=name.split('.')[0],img=new Image();
    img.decoding='async';
    try{
      const url=data?data[name]:'./assets/maps/'+name;
      if(!url)return;
      img.src=url;
      await img.decode();
      let source=img;
      if(mobile&&img.naturalWidth>2048){
        const c=document.createElement('canvas');c.width=2048;c.height=Math.round(img.height*2048/img.width);
        c.getContext('2d').drawImage(img,0,0,c.width,c.height);source=c;
      }
      const map=new T.Texture(source);
      map.wrapS=id==='rings'?T.ClampToEdgeWrapping:T.RepeatWrapping;
      map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;map.needsUpdate=true;map.name=id;
      bank[id]=map;
      // Make uploads independent of the first encounter with the planet.
      renderer.initTexture(map);
    }catch{/* A missing or undecodable image keeps its built-in shader. */}
  }
  return Promise.all([0,1,2].map(async offset=>{
    for(let j=offset;j<files.length;j+=3)await load(files[j]);
  }));
}
function createTrajectories(scene,system){
  const group=new T.Group(), lines=[],sample=new V(), parent=new V();
  for(const b of system.bodies){
    if(!b.parent||!b.radius)continue;
    const moon=b.parent!=='sun',n=moon?384:1536;
    const points=new Float64Array(n*3);
    parent.copy(system.byId[b.parent].position);
    const refresh=()=>{
      parent.copy(system.byId[b.parent].position);
      for(let i=0;i<n;i++){
        const phase=2*i/n-1;
        // Denser samples near the current longitude keep a close flyby
        // from showing the sagitta error of a many-AU straight chord.
        const angle=b.angle+Math.PI*(.015*phase+.985*phase**3);
        system.orbitPoint(b,angle,sample).sub(parent).toArray(points,i*3);
      }
    };
    refresh();
    const attr=new T.BufferAttribute(new Float32Array(points.length),3).setUsage(T.DynamicDrawUsage);
    const geo=new T.BufferGeometry();geo.setAttribute('position',attr);
    const m=new T.LineBasicMaterial({color:moon?0xffd485:0x8fcaff,transparent:true,opacity:.32,depthWrite:false});
    const line=new T.LineLoop(geo,m);line.frustumCulled=false;line.renderOrder=3;
    group.add(line);lines.push({line,moon,b,points,attr,refresh});
  }
  scene.add(group);
  let lastRefresh=0;
  return (origin,enabled,target,now)=>{
    group.visible=enabled;if(!enabled)return;
    if(now-lastRefresh>30){for(const item of lines)item.refresh();lastRefresh=now;}
    for(const {line,b,points,attr,moon} of lines){
      parent.copy(system.byId[b.parent].position).sub(origin);
      line.visible=!moon||parent.length()<b.a*250;
      if(!line.visible)continue;
      line.material.opacity=b===target?.68:moon?.39:.22;
      line.material.color.setHex(b===target?0xffab5d:moon?0xffdc9b:0x84caff);
      const a=attr.array;
      // Subtract in double precision before uploading floats. Even the
      // satellite orbits stay stable billions of km from the Sun.
      for(let j=0;j<a.length;j+=3){a[j]=points[j]+parent.x;a[j+1]=points[j+1]+parent.y;a[j+2]=points[j+2]+parent.z;}
      attr.needsUpdate=true;
    }
  };
}
function createClusters(scene){
  const rock=createRocks(185),random=rng(423),data=[],offset=new V();
  for(let i=0;i<174;i++){
    const a=random()*2*Math.PI, r=(.12+.88*random())*640;
    data.push([Math.cos(a)*r,(random()-.5)*241,Math.sin(a)*r,(.28+Math.pow(random(),3)*22),i]);
  }
  // Match the asteroid belt to the logarithmic depth of planetary space.
  const mat=rock.group.children[0].material;
  mat.vertexShader='#include <common>\n#include <logdepthbuf_pars_vertex>\n'+mat.vertexShader.replace('gl_Position=projectionMatrix*p;','gl_Position=projectionMatrix*p;\n#include <logdepthbuf_vertex>\n');
  mat.fragmentShader='#include <logdepthbuf_pars_fragment>\n'+mat.fragmentShader.replace('void main(){','void main(){\n#include <logdepthbuf_fragment>\n');
  scene.add(rock.group);
  return (origin,system,t)=>{
    const belt=system.byId.belt,kuiper=system.byId.kuiper;
    const b=origin.distanceToSquared(belt.position)<origin.distanceToSquared(kuiper.position)?belt:kuiper;
    offset.subVectors(b.position,origin);rock.group.visible=offset.lengthSq()<5e9;
    if(!rock.group.visible)return;
    rock.begin();rock.setIce(b===kuiper);
    for(const [x,y,z,r,s] of data)rock.place(offset.x+x,offset.y+y,offset.z+z,r,s,t*.15);
    rock.finish();
  };
}
function iceGlints(scene,nav,mobile){
  const count=mobile?3600:9600,field=new Float32Array(count*3),random=rng(8733);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(field,3));
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{glow:{value:0},t:{value:0}},
    vertexShader:`
      #include <common>
      #include <logdepthbuf_pars_vertex>
      uniform float t,glow;
      varying float light;
      void main(){
        vec4 eye=modelViewMatrix*vec4(position,1.);
        float k=fract(dot(position,vec3(.923,2.56,.439)));
        light=glow*(.36+.64*k)*(.8+.2*sin(t*2.+k*500.))*smoothstep(.01,.19,-eye.z);
        gl_Position=projectionMatrix*eye;
        gl_PointSize=clamp((.65+1.8*k)*9./max(.015,-eye.z),1.,5.);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader:`
      #include <logdepthbuf_pars_fragment>
      varying float light;
      void main(){
        vec2 d=gl_PointCoord-.5;
        #include <logdepthbuf_fragment>
        gl_FragColor=vec4(vec3(.62,.81,1.2)*light*exp(-12.*dot(d,d)),1.);
      }`
  });
  const group=new T.Points(geo,mat);group.frustumCulled=false;group.renderOrder=4;
  scene.add(group);
  const offset=new V(),seed=new V(),p=new V(),grain=new V();
  let current=null;
  const belts=['saturn','uranus'].map(id=>{const b=nav.byId[id];return {b,...ringBasis(b),...ringRange(b)};});
  return (origin,time)=>{
    group.visible=false;
    for(const {b,inner,outer,north,east,across} of belts){
      offset.subVectors(origin,b.position);
      const h=offset.dot(north),r=offset.length();
      if(Math.abs(h)>220||r<inner||r>outer)continue;
      p.copy(offset).addScaledVector(north,-h);
      if(current!==b||p.distanceTo(seed)>55){
        seed.copy(p);current=b;
        for(let j=0;j<count;j++){
          const a=random()*6.283185307,d=127*Math.sqrt(random());
          grain.copy(east).multiplyScalar(Math.cos(a)*d).addScaledVector(across,Math.sin(a)*d)
            .addScaledVector(north,(random()-.5)*.045).toArray(field,3*j);
        }
        geo.attributes.position.needsUpdate=true;
      }
      group.position.copy(seed).sub(offset);group.visible=true;
      mat.uniforms.glow.value=.77*(1-T.MathUtils.smoothstep(Math.abs(h),8,220));
      mat.uniforms.t.value=time;
      break;
    }
  };
}
export function createSpace(nav,skyGroup,mobile,renderer){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(55,1,.001,200*AU),maps={};
  const ready=requestMaps(maps,mobile,renderer);
  const bodies=createBodies(scene,nav.solid,maps,mobile);
  const paths=createTrajectories(scene,nav.system),clusters=createClusters(scene);
  const sparkle=iceGlints(scene,nav,mobile);
  const origin=new V(),forward=new V(),screen=new V(),ndc=new V(),Y=new V(0,1,0);
  const projected={x:0,y:0,z:0,visible:false};
  function render(view,t,menu,sector,pan,fov,firstPerson){
    const ar=view.aspect,portrait=ar<=1;
    if(skyGroup.parent!==scene)scene.add(skyGroup);
    camera.aspect=ar;camera.fov=fov;
    if(menu){
      const body=nav.byId[stops[sector]],tan=Math.tan(fov*Math.PI/360);
      station(body,origin,ar,true);
      forward.copy(origin).negate().normalize();
      origin.add(body.position);
      const x=portrait?.586:.738, y=portrait?.21:.349;
      screen.set((x-.5)*2*tan*ar-pan.x*.008,(.5-y)*2*tan-pan.y*.008,-1).normalize();
      camera.up.copy(Y);camera.lookAt(forward);
      camera.quaternion.multiply(new T.Quaternion().setFromUnitVectors(screen,new V(0,0,-1)));
    }else{
      origin.copy(nav.position);camera.quaternion.copy(nav.orientation);
      if(!firstPerson)camera.rotateX(-.08);
      camera.rotateZ(nav.roll*(firstPerson?.21:.064));
    }
    camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
    bodies.update(origin,nav.time,camera,t);
    paths(origin,!menu&&nav.orbits,nav.target,nav.time);
    clusters(origin,nav.system,t);
    sparkle(origin,t);
    ndc.copy(nav.target.position).sub(origin);
    projected.visible=ndc.dot(camera.getWorldDirection(forward))>0;
    ndc.project(camera);
    projected.x=(ndc.x*.5+.5)*view.cssWidth;projected.y=(.5-ndc.y*.5)*view.cssHeight;
    projected.visible=projected.visible&&Math.abs(ndc.x)<.93&&Math.abs(ndc.y)<.88;
    return projected;
  }
  function prime(){
    // Each distinct shader is exercised on a tiny target before first flight.
    for(const id of ['sun','earth','saturn','belt']){
      const b=nav.byId[id];
      origin.copy(b.position).add(station(b,forward));
      camera.lookAt(forward.negate());camera.updateMatrixWorld(true);
      bodies.update(origin,0,camera);clusters(origin,nav.system,0);
      paths(origin,true,b,0);renderer.render(scene,camera);
    }
  }
  return {scene,camera,render,maps,ready,origin,prime,groups:bodies.groups};
}

