// No image files. The texture contains four tileable fields of interstellar
// turbulence, shared by all eleven views and by the packed dust lanes.
import * as T from './vendor/three.module.min.js';
import {rng} from './random.js';

function galacticNoise() {
  const width=512, n=width*width, rand=rng(0x71591e);
  const channels=new Float32Array(n*4);
  const lut=new Float32Array(width), cells=new Uint16Array(width);
  const data=new Uint8Array(n*4);
  for(let octave=0;octave<8;octave++){
    const count=4<<octave, mask=count-1;
    const grid=new Float32Array(count*count*2);
    for(let i=0;i<grid.length;i++)grid[i]=2*rand()-1;
    for(let i=0;i<width;i++){
      const u=i*count/width, f=u-Math.floor(u);
      cells[i]=Math.floor(u);
      lut[i]=f*f*(3-2*f);
    }
    const base=.91*Math.pow(.61,octave);
    const veins=.64*Math.pow(.76,octave);
    const fine=octave<3?0:.89*Math.pow(.77,octave-3);
    let j=0;
    for(let y=0;y<width;y++){
      const row=cells[y]*count, next=((cells[y]+1)&mask)*count, v=lut[y];
      for(let x=0;x<width;x++,j+=4){
        const col=cells[x], right=(col+1)&mask, u=lut[x];
        const a=(row+col)*2,b=(row+right)*2,c=(next+col)*2,d=(next+right)*2;
        const p=grid[a]+(grid[b]-grid[a])*u, q=grid[c]+(grid[d]-grid[c])*u;
        const r=grid[a+1]+(grid[b+1]-grid[a+1])*u, s=grid[c+1]+(grid[d+1]-grid[c+1])*u;
        const f=p+(q-p)*v, g=r+(s-r)*v;
        channels[j]+=base*f;
        channels[j+1]+=base*g;
        channels[j+2]+=veins*(.354-Math.abs(f));
        channels[j+3]+=fine*g;
      }
    }
  }
  for(let i=0;i<channels.length;i++){
    const contrast=(i&3)===2?150:(i&3)===3?68:82;
    data[i]=Math.min(255,Math.max(0,128+contrast*channels[i]));
  }
  const map=new T.DataTexture(data,width,width,T.RGBAFormat,T.UnsignedByteType);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

// Neutral in the inner system, cool through the gas giants and violet at the
// heliopause. Each location interpolates towards the next over the whole leg.
const palette=[
  [1.02,.92,1.04],[1.06,.97,1.07],[1.17,.99,.98],[.81,1.06,1.19],
  [1.11,.90,1.02],[.94,.98,1.13],[1.15,1.02,.96],[1.02,.98,1.08],
  [.79,1.15,1.23],[.78,1.03,1.37],[1.13,.92,1.30]
].map(c=>new T.Vector3(...c));

export async function createSky(scene,home) {
  const toLocal=new T.Matrix3().setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(home)).transpose();
  const u={
    mapSky:{value:false},homeBasis:{value:toLocal},slope:{value:1},
    curls:{value:galacticNoise()},t:{value:0},warp:{value:0},
    drift:{value:new T.Vector2()},aspect:{value:1},tint:{value:new T.Vector3(1,1,1)},
    h:{value:900},travel:{value:0},offset:{value:new T.Vector2()},
  };
  const background=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:u,depthWrite:false,depthTest:false,
    vertexShader:`varying vec2 vUv;
      void main(){vUv=uv;gl_Position=vec4(position.xy,1.,1.);}`,
    fragmentShader:`
      uniform sampler2D curls;
      uniform float t,aspect,warp;
      uniform vec2 drift;
      uniform vec3 tint;
      uniform bool mapSky;
      uniform mat3 homeBasis;
      uniform float slope;
      varying vec2 vUv;
      float bell(float v) { return exp(-v*v); }
      void main(){
        vec2 st=(vUv-.5)*vec2(aspect,1.);
        vec2 p=st*min(1.,2.35/aspect)*(.975+.135*warp)-drift*.013;
        vec2 q=mat2(.946,-.324,.324,.946)*p;
        if(mapSky){
          vec3 ray=homeBasis*(normalize(vec3(st*slope,-1.))*mat3(viewMatrix));
          q=mat2(.946,-.324,.324,.946)*(ray.xy+.16*vec2(1.+ray.z,0.));
        }
        vec2 phase=vec2(sin(t*.021),cos(t*.017))*.004;
        vec4 a=texture2D(curls,q*vec2(.39,.67)+vec2(.276,.891)+phase);
        vec2 eddy=a.rg-.5;
        vec2 sheet=q+eddy*vec2(.071,.046)-drift*.007;
        vec4 b=texture2D(curls,sheet*vec2(.72,1.67)+vec2(.41,.74)-phase*1.6);
        vec2 bend=sheet+(b.gr-.5)*vec2(.019,.031);
        vec4 c=texture2D(curls,bend*vec2(1.44,3.72)+vec2(.89,.12)+phase*2.1);
        vec4 d=texture2D(curls,(bend+(c.rg-.5)*.008)*vec2(3.54,6.8)-phase*2.7);
        // The obscuring dust in front of the luminous disc meanders at several scales.
        float y=q.y-.039+eddy.y*.135+(b.r-.5)*.051+(c.g-.5)*.026+(d.r-.5)*.008;
        float lane=y-.012+(.5-b.g)*.082+(.5-c.r)*.048+(.5-d.g)*.015;
        float attenuation=1.-.86*bell(lane*31.)*(.38+.86*c.b);
        float cloud=smoothstep(.16,.89,a.r*.42+b.g*.33+c.b*.25);
        float filaments=smoothstep(.24,.85,b.b*.47+c.b*.37+d.b*.16);
        float wisps=.32+.64*cloud+.64*filaments;
        float speckle=.56+.54*c.a+.36*d.a;
        float arms=bell(y*5.7)*(.24+.76*b.r)+.21*bell((y+.14)*3.4);
        float strip=bell((y+.012)*13.5)*(.24+.59*cloud+.4*d.a);
        float thread=bell((lane+.055)*29.)*(.16+.9*filaments);
        vec3 blue=mix(vec3(.008,.022,.059),vec3(.009,.046,.069),a.b);
        vec3 purple=vec3(.036,.012,.053);
        vec3 dust=vec3(.065,.039,.027);
        vec3 gas=mix(blue,purple,smoothstep(.35,.78,a.g*.57+b.r*.43));
        vec3 haze=gas*arms*wisps*.61;
        haze+=mix(vec3(.026,.034,.061),dust,smoothstep(.305,.68,a.r))*strip*wisps*.83;
        haze+=vec3(.043,.029,.024)*thread*cloud;
        haze+=vec3(.008,.017,.028)*filaments*bell((y-.052)*9.)*(.32+d.a);
        vec3 deep=vec3(.0016,.0025,.0067)+vec3(.0015,.0022,.0054)*a.r;
        vec3 base=deep*.006+tint*haze*speckle*max(.12,attenuation)*.027;
        base*=1.-.31*smoothstep(.39,1.38,length(st));
        base+=vec3(.006,.023,.061)*min(1.,dot(st,st))*warp*warp;
        gl_FragColor=vec4(base,1.);
      }`
  }));
  background.frustumCulled=false;
  background.renderOrder=-1000;
  scene.add(background);

  // A uniformly distributed stellar population plus a denser population along
  // the galactic plane. Position, spectral colour and luminosity are independent.
  const random=rng(15477), fieldCount=4600, bandCount=6300;
  const population=54000;
  const positions=new Float32Array(population*3);
  const spectra=new Float32Array(population*2),directions=new Float32Array(population*3);
  for(let i=0;i<population;i++){
    const inBand=i>=fieldCount&&i<fieldCount+bandCount;
    let x=random()-.5, y=random()-.5;
    if(inBand){
      x*=2.62;
      const sigma=Math.sqrt(-2*Math.log(Math.max(1e-5,random())))*Math.cos(6.2831853*random());
      y=x*.342+.041+sigma*(.04+.123*random());
    }
    positions.set([x,y,Math.pow(random(),inBand?13:8)*(inBand?.30:1)],i*3);
    spectra.set([random(),inBand?1:0],i*2);
    const lon=x*6.2831853,lat=inBand?Math.max(-1,Math.min(1,y-x*.342+.32*Math.sin(lon))):y*2;
    const r=Math.sqrt(Math.max(0,1-lat*lat));
    directions.set([Math.sin(lon)*r,lat,-Math.cos(lon)*r],i*3);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(positions,3));
  geo.setAttribute('spec',new T.BufferAttribute(spectra,2));
  geo.setAttribute('bearing',new T.BufferAttribute(directions,3));
  const stars=new T.Points(geo,new T.ShaderMaterial({
    uniforms:u,transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    vertexShader:`
      uniform float t,h,aspect,warp;
      uniform vec2 drift;
      attribute vec2 spec;
      attribute vec3 bearing;
      uniform bool mapSky;
      uniform mat3 homeBasis;
      varying vec3 glow;
      varying float spike;
      void main(){
        float k=position.z;
        vec2 screen=vec2(aspect,1.)*min(1.,2.35/aspect);
        vec2 f=spec.y>.5?position.xy/screen:position.xy*1.16;
        f+=drift*(.011+.004*k)/screen;
        f+=vec2(.000043,.000012)*t;
        gl_Position=vec4(f*2./(.975+.135*warp),.99999,1.);
        if(mapSky){
          vec3 ray=mat3(viewMatrix)*(bearing*homeBasis);
          gl_Position=projectionMatrix*vec4(ray,1.);
          gl_Position.z=.999999*gl_Position.w;
        }
        float twinkle=.85+.15*sin(t*(.26+k*.98)+spec.x*412.);
        spike=smoothstep(.946,1.,k);
        float scale=clamp(h/960.,.79,1.75);
        gl_PointSize=max(1.,(1.20+2.55*k+spike*10.)*scale);
        vec3 star=mix(vec3(.45,.70,1.),vec3(.97,.985,1.),smoothstep(.13,.64,spec.x));
        star=mix(star,vec3(1.,.65,.39),smoothstep(.74,1.,spec.x));
        glow=star*(.022+.85*k*k)*twinkle*mix(1.,.19,spec.y);
      }`,
    fragmentShader:`
      varying vec3 glow;
      varying float spike;
      void main(){
        vec2 p=abs(gl_PointCoord-.5)*2.;
        float r=dot(p,p);
        float f=exp(-r*(2.75+spike*42.));
        f+=spike*(.135*exp(-r*4.)+.42*exp(-min(p.x,p.y)*36.-(p.x+p.y)*2.8));
        gl_FragColor=vec4(glow*f,1.);
      }`
  }));
  stars.frustumCulled=false;
  stars.renderOrder=-20;
  scene.add(stars);

  // Camera-relative parallax dust. Stars and the faint dust fade independently
  // with distance, so neither pops as its depth wraps back to the far plane.
  const dustCount=860, cloud=new Float32Array(dustCount*3);
  for(let i=0;i<dustCount;i++){
    const a=random()*Math.PI*2, radius=2.9+Math.sqrt(random())*54;
    cloud.set([Math.cos(a)*radius,Math.sin(a)*radius,random()*119],i*3);
  }
  const particles=new T.BufferGeometry();
  particles.setAttribute('position',new T.BufferAttribute(cloud,3));
  const dust=new T.Points(particles,new T.ShaderMaterial({
    uniforms:u,transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    vertexShader:`
      uniform float travel,t,h,warp;
      uniform vec2 offset;
      varying float light;
      void main(){
        float z=mod(position.z-travel*.54,119.)+2.;
        float k=fract(position.z*.741);
        vec2 sway=vec2(sin(t*.07+position.x),cos(t*.047+position.y))*.55;
        vec2 xy=position.xy+sway-offset*.58;
        gl_Position=projectionMatrix*vec4(xy,-z,1.);
        gl_PointSize=clamp((.92+42./z)*(h/930.),1.,3.5);
        light=(.023+.105*k)*smoothstep(3.,21.,z)*(1.-smoothstep(74.,120.,z))*(1.-.7*warp);
      }`,
    fragmentShader:`
      varying float light;
      void main(){
        vec2 p=(gl_PointCoord-.5)*2.;
        gl_FragColor=vec4(vec3(.58,.84,1.)*exp(-2.6*dot(p,p))*light,1.);
      }`
  }));
  dust.frustumCulled=false; dust.renderOrder=-1; scene.add(dust);
  const n=6400, endpoints=new Float32Array(n*6), sides=new Float32Array(n*2);
  for(let i=0;i<n;i++){
    const a=random()*Math.PI*2,r=1.62+Math.sqrt(random())*83,z=random()*152;
    for(let j=0;j<2;j++){
      const k=i*2+j;
      endpoints.set([r*Math.cos(a),r*Math.sin(a),z],k*3);
      sides[k]=j;
    }
  }
  const raysGeo=new T.BufferGeometry();
  raysGeo.setAttribute('position',new T.BufferAttribute(endpoints,3));
  raysGeo.setAttribute('end',new T.BufferAttribute(sides,1));
  const rays=new T.LineSegments(raysGeo,new T.ShaderMaterial({
    uniforms:u,transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    vertexShader:`
      uniform float warp,travel;
      uniform vec2 offset;
      attribute float end;
      varying vec3 ray;
      void main(){
        float z=mod(position.z-travel,152.)+1.;
        float k=fract(position.z*.95);
        float tail=.26+warp*warp*(6.+19.*k);
        vec2 pos=position.xy-offset;
        float alpha=warp*(.11+k*.64)*(1.-smoothstep(107.,152.,z))*smoothstep(0.,12.,z);
        ray=mix(vec3(.47,.79,1.36),vec3(.52,.35,1.12),k*k)*alpha*mix(1.,.016,end);
        gl_Position=projectionMatrix*vec4(pos,-z-end*tail,1.);
      }`,
    fragmentShader:`varying vec3 ray;void main(){gl_FragColor=vec4(ray,1.);}`
  }));
  rays.frustumCulled=false; rays.renderOrder=1; scene.add(rays);
  return function sky(time,s,view,boost,travel,panX,panY,aspect,height,p=0,fov=0) {
    u.mapSky.value=!!fov;u.slope.value=2*Math.tan(fov*Math.PI/360);
    geo.setDrawRange(0,fov?population:fieldCount+bandCount);
    const section=T.MathUtils.clamp(Math.floor(s),0,palette.length-1);
    const next=Math.min(palette.length-1,section+1);
    u.tint.value.lerpVectors(palette[section],palette[next],T.MathUtils.smoothstep(p,0,1));
    u.t.value=time; u.aspect.value=aspect; u.h.value=height;
    u.warp.value=boost; u.travel.value=travel;
    u.drift.value.set(panX,panY);
    u.offset.value.set(panX*6.5,panY*6.5);
    rays.visible=!view&&boost>.008;
    dust.visible=!view;
  };
}
