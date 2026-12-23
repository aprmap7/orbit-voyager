import * as THREE from './vendor/three.module.min.js';

// Surface and atmosphere shaders adapted from the original sector renderer.
// Positions are translated to the observer's local frame in JS, retaining
// double precision until the last model/view transform. Units are kilometres.
const frame = /* glsl */ `
  varying vec3 vLocal;
  varying vec3 vEye;
  uniform vec3 east, north, across;
`;
const vertex = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  ${frame}
  uniform int kind;
  void main(){
    vec3 center = modelViewMatrix[3].xyz;
    float scale = length(modelViewMatrix[0].xyz);
    vEye = -transpose(mat3(modelViewMatrix)) * center / (scale * scale);
    #ifdef DISC
      vLocal = position.x * east + position.y * across;
    #else
      vLocal = position;
      if(kind==16||kind==17){
        vec3 p=kind==16?position:position.zxy;
        float relief=.046*sin(5.*p.y+3.*p.x)*cos(6.*p.z)+.021*cos(11.*p.x+9.*p.z);
        vec3 basin=normalize(vec3(.14,.61,.79));
        float d=distance(p,basin);
        relief-=.13*exp(-23.*d*d);
        relief+=.039*exp(-380.*(d-.29)*(d-.29));
        vLocal*=(kind==16?vec3(1.165,.854,1.0):vec3(.96,.83,1.21))*(1.+relief);
      }
    #endif
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vLocal, 1.);
    #include <logdepthbuf_vertex>
  }
`;

function generator(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function lookup(data, width, height, format = THREE.RGBAFormat) {
  const tex = new THREE.DataTexture(data, width, height, format);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

// Two channels of one periodic noise tile hold consecutive slices of a 3D
// lattice. One filtered fetch provides all eight neighboring samples.
function noiseTile() {
  const rng = generator(32851);
  const values = new Uint8Array(256 * 256 * 2);
  for (let i = 0; i < values.length; i += 2) values[i] = rng() * 256;
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    values[(y * 256 + x) * 2 + 1] = values[(((y + 17) & 255) * 256 + ((x + 37) & 255)) * 2];
  }
  const tile = lookup(values, 256, 256, THREE.RGFormat);
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  return tile;
}

const saturate = x => Math.min(1, Math.max(0, x));
const smooth = (lo, hi, x) => {
  const f = saturate((x - lo) / (hi - lo));
  return f * f * (3 - 2 * f);
};

function gradient(seed) {
  const rng = generator(seed);
  const values = Float32Array.from({ length: 8192 }, () => rng() - .5);
  return x => {
    const i = Math.floor(x), f = smooth(0, 1, x - i);
    return values[i & 8191] * (1 - f) + values[(i + 1) & 8191] * f;
  };
}

function radialAtlas(isRings) {
  const size = 4096;
  const data = new Uint8Array(size * 4);
  const noise = gradient(isRings ? 13731 : 93188);
  const put = (i, r, g, b, a) => {
    data[i * 4] = Math.round(255 * saturate(r));
    data[i * 4 + 1] = Math.round(255 * saturate(g));
    data[i * 4 + 2] = Math.round(255 * saturate(b));
    data[i * 4 + 3] = Math.round(255 * saturate(a));
  };
  for (let i = 0; i < size; i++) {
    const u = (i + .5) / size;
    if (isRings) {
      const r = 1.2 + 1.14 * u;
      const band = (a, b, blur) => smooth(a, a + blur, r) * (1 - smooth(b - blur, b, r));
      const dust = band(1.22, 1.516, .044);
      const core = band(1.517, 1.956, .006);
      const outer = band(2.001, 2.268, .005);
      const fine = band(2.296, 2.301, .001) + band(2.318, 2.32, .0006);
      const strips = .36 * noise(u * 29) + .28 * noise(u * 94 + 129) + .31 * noise(u * 212)
        + .23 * noise(u * 376 + 351) + .28 * noise(u * 800) + .25 * noise(u * 2519);
      const gaps = .6 * band(1.408, 1.427, .003) + .63 * band(1.582, 1.594, .001)
        + .36 * band(1.685, 1.698, .002) + .96 * band(2.173, 2.185, .001)
        + .82 * band(2.232, 2.236, .001) + .8 * band(1.78, 1.784, .001);
      const bright = band(1.9, 1.959, .008) + .9 * band(1.528, 1.54, .002)
        + .72 * band(2.003, 2.024, .003) + .85 * band(2.26, 2.268, .001);
      const optical = (.31 * dust + .86 * core + .07 * band(1.94, 2.01, .012) + .71 * outer + .82 * fine);
      const opacity = optical * (1 + strips * 1.52) * (1 - gaps);
      const value = .49 + .13 * core - .18 * dust + strips * .98 + .26 * bright + .35 * fine;
      const ochre = .07 + .09 * noise(u * 30) + .075 * core;
      put(i, value + ochre, value * .96, value * .89 - ochre * .48, opacity);
    } else {
      // Fine turbulence is advected on the sphere, leaving the broad belts intact.
      const broad = .58 + .47 * noise(12 * u + 11) + .26 * noise(25 * u + 8.1)
        + .35 * noise(47 * u + 6) + .25 * noise(84 * u);
      const strand = noise(184 * u) * .17 + noise(395 * u) * .14
        + noise(932 * u) * .104 + noise(2450 * u + 31) * .062;
      const color = saturate(broad + strand);
      const amber = smooth(.32, .69, color);
      const upper = smooth(.66, .98, color);
      put(i, .07 + .22 * color + .38 * amber + .27 * upper,
        .14 + .31 * color + .17 * amber + .28 * upper,
        .20 + .37 * color - .022 * amber + .24 * upper, color);
    }
  }
  return lookup(data, size, 1);
}

// A deterministic relief atlas is shared by the rocky worlds and moons.
// Slopes are stored with the height to avoid repeated fragment derivatives.
function lunarRelief() {
  const w = 1024, h = 512;
  const rng = generator(4126789);
  const height = new Float32Array(w * h);
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < 2400; i++) {
    const cx = rng() * w, cy = rng() * h;
    const radius = 1.4 + 55 * Math.pow(rng(), 5) / (1 + i * .012);
    const width = radius / Math.max(.25, Math.sin(cy / h * Math.PI));
    const loY = Math.max(0, Math.floor(cy - radius * 1.48));
    const hiY = Math.min(h, Math.ceil(cy + radius * 1.48));
    for (let y = loY; y < hiY; y++) {
      for (let x = Math.floor(cx - width * 1.48); x < cx + width * 1.48; x++) {
        const d = Math.hypot((x - cx) / width, (y - cy) / radius);
        if (d > 1.48) continue;
        const hollow = -.52 * (1 - smooth(.39, .99, d));
        const peak = Math.max(0, 1 - d * 4) * .19;
        const lip = .29 * Math.exp(-48 * (1 - d) ** 2);
        height[y * w + (x & 1023)] += (hollow + peak + lip) * Math.pow(radius, .85);
      }
    }
  }
  for (let i = 0; i < w * h; i++) {
    const deltaX = height[(i + 1) & 524287] - height[(i - 1) & 524287];
    const deltaY = height[(i + w) & 524287] - height[(i - w) & 524287];
    data[4 * i] = 255 * saturate(.5 - deltaX * .275);
    data[4 * i + 1] = 255 * saturate(.5 - deltaY * .275);
    data[4 * i + 2] = 255 * saturate(.5 + height[i] * .044);
    data[4 * i + 3] = 255;
  }
  const map = lookup(data, w, h);
  map.wrapS = THREE.RepeatWrapping;
  return map;
}

const surfaceCommon = /* glsl */ `
  #include <logdepthbuf_pars_fragment>
  const float PI = 3.14159265359;
  uniform float spin;
  uniform sampler2D albedoMap;
  uniform bool textured;
  // Derivatives of longitude are periodic, even on the antimeridian.
  vec4 sphereMap(sampler2D map,vec3 p){
    vec2 st=vec2(.5+atan(p.x,p.z)/(2.*PI),.5+asin(clamp(p.y,-1.,1.))/PI);
    vec2 x=dFdx(st),y=dFdy(st);
    x.x-=floor(x.x+.5); y.x-=floor(y.x+.5);
    return textureGrad(map,st,x,y);
  }
  ${frame}
  uniform sampler2D noiseMap;
  uniform float clock;
  uniform vec3 sun;
  uniform vec3 air;
  uniform float irradiance;
  uniform vec4 caster;
  uniform float solarAngle;
  // Inverse-square irradiance, with partial camera exposure compensation
  // so the ice giants are visible without artificially lighting night terrain.
  float exposure(){return pow(max(.000001,irradiance),.195);}
  float occultation(vec3 p){
    if(caster.w<=0.)return 1.;
    vec3 rel=caster.xyz-p;
    float ahead=dot(rel,sun);
    if(ahead<0.)return 1.;
    float d=length(rel-ahead*sun), blur=max(.0001,solarAngle*ahead);
    return mix(.003,1.,smoothstep(caster.w-blur,caster.w+blur,d));
  }
  uniform int kind;
  float noise3(vec3 p){
    vec3 cell = floor(p);
    vec3 f = fract(p);
    f = f*f*(3.-2.*f);
    vec2 coord = cell.xy + cell.z * vec2(37.,17.) + f.xy;
    vec2 n = textureLod(noiseMap,(coord + .5)/256.,0.).rg;
    return mix(n.r,n.g,f.z) - .5;
  }
  float turbulence(vec3 p){
    return noise3(p)*.55 + noise3(p*2.06+7.1)*.265 +
      noise3(p*4.19+3.5)*.129 + noise3(p*8.38)*.056;
  }
  mat2 rotateBy(float a) {
    return mat2(cos(a), sin(a), -sin(a), cos(a));
  }
  vec3 viewer(){ return normalize(vEye-vLocal); }
`;
const ringsCommon = /* glsl */ `
  uniform sampler2D striation,ringMap;
  uniform bool mappedRings;
  uniform vec2 limits;
  vec4 ice(float radius){
    float u=(radius-limits.x)/max(.001,limits.y-limits.x);
    if(u<0.||u>1.)return vec4(0.);
    vec4 atlas=texture2D(striation,vec2(u,.5));
    if(kind==7&&mappedRings){
      vec4 photo=texture2D(ringMap,vec2(u,.5));
      vec3 tint=mix(atlas.rgb,photo.rgb*1.53,.77);
      atlas=vec4(tint,mix(atlas.a,photo.a,.85));
    }
    if(kind==8){
      float bands=.32*exp(-abs(radius-1.48)*130.)+.46*exp(-abs(radius-1.58)*230.)
        +.22*exp(-abs(radius-1.67)*150.)+.81*exp(-abs(radius-1.88)*143.)
        +.48*exp(-abs(radius-1.94)*245.)+.67*exp(-abs(radius-2.017)*163.);
      bands+=.11*atlas.a*smoothstep(1.46,1.56,radius)*(1.-smoothstep(1.91,2.04,radius));
      atlas=vec4(vec3(.59,.89,1.1)*(.83+.28*atlas.r),bands);
    }
    return atlas;
  }
`;

// Coarse hand-plotted longitude/latitude outlines. Shader turbulence cuts
// small bays, coastal shelves and mountain foothills into the coastlines.
function continentMap() {
  const c=document.createElement('canvas');
  c.width=2048;c.height=1024;
  const ctx=c.getContext('2d',{alpha:false});
  ctx.fillStyle='#000';ctx.fillRect(0,0,c.width,c.height);
  ctx.setTransform(c.width/360,0,0,-c.height/180,c.width/2,c.height/2);
  function land(points,white=true){
    ctx.fillStyle=white?'#fff':'#000';
    ctx.beginPath();
    for(let i=0;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1]);
    ctx.closePath();ctx.fill();
  }
  // Africa, Madagascar, Europe and Eurasia
  land([-17,15,-15,22,-9,28,-6,35,1,36,10,37,12,33,20,30,23,32,32,31,34,26,38,21,43,12,51,12,48,5,42,-1,39,-6,40,-14,34,-19,36,-26,28,-34,19,-35,12,-20,13,-11,8,0,9,5,-1,5,-7,4,-15,10]);
  land([44,-16,50,-12,49,-20,45,-26,43,-22]);
  land([-9,36,-10,43,-2,44,-5,48,1,49,8,54,8,58,12,58,14,54,23,55,30,60,25,61,22,65,25,67,21,66,17,61,13,56,6,58,5,62,15,68,25,71,32,70,39,68,42,66,46,68,47,65,55,68,65,69,68,72,77,73,81,70,91,76,106,77,110,73,124,73,135,71,141,73,160,70,172,70,180,68,180,64,172,64,178,61,166,60,161,55,157,51,155,55,160,61,145,59,136,55,140,48,134,43,129,42,129,36,126,34,124,39,121,40,119,38,123,37,120,32,122,29,118,24,109,21,106,21,109,13,106,9,100,14,101,6,104,1,99,4,98,11,92,21,88,22,81,16,80,9,77,7,72,17,68,23,60,25,57,27,53,26,49,30,48,25,54,24,57,26,60,23,56,17,48,14,43,13,39,21,34,28,35,33,36,36,29,36,26,39,28,42,22,40,24,36,21,37,19,42,13,46,13,43,18,40,16,38,13,40,9,44,7,44,4,43,0,41,-2,37]);
  land([28,42,33,46,36,45,40,43,39,41,35,42,30,41],false);
  land([47,46,51,47,54,42,53,37,49,38,50,42],false);
  land([-6,50,1,51,2,53,-3,56,-2,58,-6,59,-6,56,-3,54]);
  land([-10,52,-9,55,-6,55,-6,52]);land([-23,63,-24,66,-16,67,-13,64]);
  // North and South America
  land([-168,66,-158,71,-142,70,-133,69,-125,71,-114,69,-107,72,-95,72,-86,68,-90,63,-96,61,-94,55,-83,51,-78,54,-78,62,-69,59,-59,53,-61,49,-67,47,-60,45,-71,42,-74,40,-76,35,-80,32,-80,25,-82,25,-84,30,-94,29,-97,26,-96,19,-91,18,-89,22,-86,21,-88,16,-83,15,-83,10,-77,8,-79,7,-84,9,-90,14,-101,17,-105,21,-108,24,-114,31,-110,23,-115,28,-119,34,-124,39,-125,49,-131,54,-135,59,-146,60,-151,59,-158,56,-166,54,-161,59,-165,63]);
  land([-73,60,-80,64,-83,70,-79,73,-70,70,-64,66,-67,62]);
  land([-74,78,-67,82,-38,84,-20,81,-17,76,-23,70,-36,66,-43,60,-50,61,-53,67,-58,76]);
  land([-80,9,-74,12,-68,11,-63,10,-54,5,-50,1,-48,-1,-43,-2,-35,-6,-37,-12,-40,-17,-41,-22,-48,-26,-52,-32,-58,-35,-62,-39,-66,-45,-68,-50,-65,-55,-74,-53,-76,-43,-73,-33,-71,-20,-77,-12,-81,-5]);
  land([-84,22,-79,23,-74,20,-77,20]);land([-74,20,-68,19,-70,18,-74,18]);
  // Oceania, Japan, Indonesia, polar cap
  land([113,-22,119,-18,128,-15,131,-12,137,-13,138,-17,142,-11,145,-16,153,-26,152,-33,147,-38,140,-38,136,-34,131,-31,123,-34,116,-35,113,-28]);
  land([145,-40,149,-41,147,-44,145,-43]);land([164,-46,172,-40,175,-41,169,-46]);land([174,-41,173,-35,178,-38]);
  land([130,32,135,35,140,40,140,35,135,33]);land([139,42,143,45,145,43,142,41]);
  land([95,6,104,1,106,-6,101,-4]);land([106,-6,114,-7,115,-9,106,-8]);
  land([108,1,116,7,119,4,116,-4,111,-3]);land([119,1,124,2,122,-4,120,-5]);
  land([130,-1,137,-2,141,-2,151,-7,148,-10,141,-7,134,-5]);
  land([120,18,123,18,125,10,124,6,121,11]);land([80,9,82,8,81,6,80,6]);
  land([-180,-72,-152,-76,-139,-73,-96,-74,-72,-72,-63,-63,-57,-64,-64,-72,-38,-79,0,-70,32,-69,62,-67,87,-67,132,-66,153,-68,166,-76,180,-72,180,-90,-180,-90]);
  const tex=new THREE.CanvasTexture(c);
  tex.wrapS=THREE.RepeatWrapping;
  return tex;
}

const solarSurface = /* glsl */ `
  ${surfaceCommon}
  void main(){
    vec3 N=normalize(vLocal),V=viewer();
    float facing=clamp(dot(N,V),0.,1.);
    vec3 p=vec3(dot(N,east),dot(N,north),-dot(N,across));
    p.xz=rotateBy(spin)*p.xz;
    float t=clock*.038;
    float cell=turbulence(p*5.7+t);
    float drift=turbulence(p*10.4-vec3(t,.5*t,t));
    vec3 current=p+vec3(cell,drift,cell-drift)*.099;
    float flux=turbulence(current*23.+vec3(t,-t,-t)*.76);
    vec3 fold=current+vec3(flux*.036,.021*drift,flux*.014);
    float filament=turbulence(fold*64.+t);
    float grain=noise3(fold*368.-t*.92);
    float mottling=abs(filament*1.1+grain*.38);
    float lane=exp(-abs(flux+.092*filament)*32.);
    float spot=smoothstep(.22,.34,cell+.22*drift-.11*filament);
    float heat=clamp(.42+.92*cell-.44*flux+filament*.78+.44*mottling,0.,1.);
    vec3 albedo=mix(vec3(.81,.037,.001),vec3(2.71,.65,.032),heat);
    albedo+=vec3(1.04,.33,.044)*(lane*.77+mottling*.71+grain*.19);
    albedo*=mix(.62,1.,facing)*(1.-.84*spot);
    if(textured){
      vec3 image=sphereMap(albedoMap,p).rgb;
      albedo*=mix(vec3(1.),vec3(.65+.61*image.r,.68+.79*image.g,.87+.5*image.b),.7);
    }
    float limb=pow(1.-facing,3.45);
    albedo+=vec3(3.42,1.21,.22)*limb*(1.+filament*1.5);
    #include <logdepthbuf_fragment>
    gl_FragColor =vec4(albedo,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const coronaFragment = /* glsl */ `
  ${surfaceCommon}
  // A loop's endpoints are fixed on the photosphere. Angular distance to a
  // magnetic footpoint pair gives a gently moving arc over the solar limb.
  float loopArc(float a,float elev,float center,float span,float height,float perturb){
    float x=sin((a-center)*.5)*2./span;
    float d=length(vec2(x,elev/height)) - 1. + perturb*.051;
    return exp(-abs(d)*16.)*.64 + exp(-abs(d)*49.)*.72;
  }
  void main(){
    vec3 V=viewer();
    vec3 close=vLocal-V*dot(vLocal,V);
    // Local geometry is a unit sphere. Convert its ray impact parameter
    // back to solar radii so the corona starts at the photosphere.
    float alt=length(close)*1.79-1.;
    if(alt<-.003||alt>.79||dot(vEye,V)<0.)discard;
    alt=max(.0,alt);
    vec3 dir=normalize(close);
    vec3 viewAxis=normalize(vEye);
    vec3 right=normalize(cross(abs(viewAxis.y)>.985?vec3(0.,0.,1.):vec3(0.,1.,0.),viewAxis));
    float a=atan(dot(dir,cross(viewAxis,right)),dot(dir,right)), t=clock*.028;
    float f=turbulence(dir*11.+vec3(alt*3.,t,-t));
    float g=turbulence(dir*48.+f*2.+alt*3.-t*1.5);
    float ray=noise3(dir*163.+g*2.9+alt*7.+t*5.);
    float strands=max(.05,1.+f*1.3+g*1.89+.78*ray);
    float prominence=loopArc(a,alt,.74+t*.19,.128,.129,f+g)
      +loopArc(a,alt,2.53-.19*t,.19,.143,g+f)
      +loopArc(a,alt,-.39+.14*t,.092,.172+.021*sin(t*8.),g+f)
      +loopArc(a,alt,-2.18-.17*t,.16,.114,f+g);
    float falloff=1.-smoothstep(.39,.77,alt);
    float stream=exp(-alt*12.2)*strands*strands;
    vec3 fire=vec3(.91,.164,.008)*(stream*.65+prominence*strands*1.95);
    fire+=vec3(3.37,1.17,.18)*exp(-alt*59.)*strands;
    fire+=vec3(.62,.096,.011)*exp(-alt*5.)*(1.+f*1.5);
    #include <logdepthbuf_fragment>
    gl_FragColor =vec4(fire*falloff,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const globeFragment = /* glsl */ `
  ${surfaceCommon}
  ${ringsCommon}
  uniform sampler2D geology,relief,continents,nightMap;
  uniform bool mappedNight;
  vec2 longitudeLatitude(vec3 p){
    return vec2(.5 + atan(p.x,p.z)/(2.*PI), .5 + asin(clamp(p.y,-1.,1.))/PI);
  }
  vec4 rockySurface(vec3 p,vec3 N) {
    // Longitude/latitude on a unit sphere keeps the terminator continuous
    // as a close flyby changes from a full disc to a grazing view.
    p.xz=rotateBy(float(kind)*1.4783)*p.xz;
    p.yz=rotateBy(.28*sin(3.77*float(kind)))*p.yz;
    vec4 d=texture2D(relief,longitudeLatitude(p));
    if(kind==19||kind==23)d=mix(vec4(.5),d,kind==19?.11:.38);
    vec3 tangent=normalize(cross(north,N)+vec3(.00001,0.,0.));
    vec3 bitangent=cross(N,tangent);
    float basin=turbulence(p*3.41);
    float ridge=turbulence(p*24.+basin*6.);
    float grit=turbulence(p*193.+ridge*1.93);
    float rugged=kind==4?.66:1.82;
    vec3 bump=normalize(N+tangent*((d.x-.5)*rugged+grit*.26)+bitangent*((d.y-.5)*rugged+ridge*.29));
    float lambert=max(0.,dot(bump,sun))*smoothstep(-.095,.11,dot(N,sun));
    float value=clamp(.38+basin*1.22+ridge*.67+grit*.49+(d.b-.43)*.67,0.,1.);
    vec3 mineral=mix(vec3(.088,.092,.108),vec3(.75,.746,.726),value);
    if(kind==4){
      vec3 ochre=mix(vec3(.102,.024,.018), vec3(.92,.274,.083),value);
      float rust=smoothstep(-.12,.26,turbulence(p*7.36+ridge*.6));
      ochre=mix(ochre,vec3(.72,.31,.136),rust*.49);
      float ice=smoothstep(.932,.967,abs(p.y)+ridge*.083+grit*.069);
      // A broken rift, shaded in the lee of its raised southern wall.
      float line=p.y+.176+p.x*.11+.071*ridge+.024*grit+.046*sin(p.x*4.);
      float region=(1.-smoothstep(.37,.59,abs(p.x+.16)))*smoothstep(.24,.45,p.z);
      ochre*=1.-.69*region*exp(-abs(line)*76.);
      ochre+=vec3(.17,.058,.02)*region*exp(-abs(line+.027)*123.);
      mineral=mix(ochre,vec3(.88,.83,.77),ice);
    }
    if(kind==12)mineral=mix(vec3(.21,.078,.025),vec3(.92,.71,.194),value); // Io
    if(kind==13)mineral=mix(vec3(.41,.21,.105),vec3(.91,.891,.82),value);  // Europa
    if(kind==15)mineral=mix(vec3(.036,.024,.02),vec3(.38,.295,.241),value);
    if(kind==1)mineral=mix(vec3(.107,.098,.092),vec3(.72,.65,.574),value);
    if(kind==16||kind==17){
      mineral*=kind==16?vec3(.54,.405,.32):vec3(.67,.53,.45);
      lambert=max(0.,dot(normalize(cross(dFdx(vLocal),dFdy(vLocal))),sun))*(.93+grit*.18);
    }
    if(kind==18){
      float haze=turbulence(p*vec3(4.,19.,4.));
      mineral=mix(vec3(.41,.151,.012),vec3(.96,.62,.165),clamp(.61+.3*p.y+haze*.84,0.,1.));
      lambert=max(dot(N,sun),0.);
    }
    if(kind==19){
      float ridges=abs(sin(27.*p.x+11.*p.z+basin*2.7+ridge*1.44));
      float seam=(1.-smoothstep(.02,.14,ridges))*smoothstep(.35,.84,-p.y);
      mineral=mix(vec3(.45,.64,.78),vec3(.97,1.,1.),.43+.55*value)-vec3(.48,.34,.25)*seam;
    }
    if(kind==20){
      float crater=length(N-normalize(vec3(1.,.24,.16)));
      mineral*=vec3(.97,1.01,1.08)*(.96-.38*exp(-16.*crater*crater)+.54*exp(-640.*(crater-.32)*(crater-.32)));
    }
    if(kind==21||kind==22){
      float fault=abs(sin(15.*p.x-7.*p.y+1.7*basin+.43*ridge));
      mineral*=kind==21?vec3(.88,.74,.68):vec3(.64,.515,.495);
      mineral*=.77+.23*smoothstep(.018,.084,fault);
    }
    if(kind==23){
      float ice=smoothstep(-.27,.43,-p.y+basin*1.7+ridge*.36);
      mineral=mix(mineral*vec3(.64,.84,.92),vec3(.93,.67,.58)*(.72+.58*value),ice);
    }
    return vec4(mineral,lambert);
  }
  vec3 venus(vec3 p) {
    vec3 q=p*vec3(3.8,6.,3.8);
    float streak=turbulence(q+.034*clock);
    q.xz=rotateBy(.57*streak + p.y*1.32 + sin(p.y*4.)) * q.xz;
    q.y+=streak*.51;
    float fold=turbulence(q*2.39-.019*clock);
    float haze=turbulence(q*6.34+5.*fold);
    float filament=turbulence(q*17.8+haze*3.67);
    float cloud=clamp(.54+fold*1.01+streak*.47+haze*.49+filament*.26,0.,1.);
    vec3 gold=mix(vec3(.31,.098,.028),vec3(.95,.562,.167),cloud);
    return mix(gold,vec3(1.,.847,.59),smoothstep(.62,1.,cloud));
  }
  vec3 earth(vec3 p,vec3 N,vec3 V,float mu,inout vec3 emission) {
    // The coast atlas is intentionally low-frequency. A 3D warp and
    // multiscale relief break the outlines into peninsulas and island chains.
    vec2 uv=longitudeLatitude(p);
    float broad=turbulence(p*5.67+5.);
    float terrain=turbulence(p*34.+broad*3.);
    float fine=turbulence(p*143.+terrain*2.8);
    vec2 distort=vec2(terrain+.38*fine,turbulence(p*39.+17.)+fine*.39);
    uv+=distort*vec2(.012,.022);
    float coast=texture2D(continents,uv).r;
    float shelf=textureLod(continents,uv,3.75).r;
    float land=smoothstep(.28,.74,coast);
    float lat=abs(p.y);
    float ice=smoothstep(.875,.98,lat+.084*terrain+.065*broad);
    float dry=(1.-smoothstep(.07,.272,abs(lat-.378)+terrain*.24))*.85;
    float forest=smoothstep(.15,.46,lat+.28*terrain);
    vec3 rockColor=mix(vec3(.018,.085,.021),vec3(.136,.217,.053),forest);
    vec3 desert=mix(vec3(.385,.207,.087),vec3(.894,.678,.364),.58+.9*broad+.54*fine);
    vec3 continent=mix(rockColor,desert,dry);
    float snowy=smoothstep(.274,.392,terrain+.39*fine+broad*.24);
    continent=mix(continent,vec3(.88,.89,.84),snowy*.81);
    continent*=max(.38,1.+terrain*.97+fine*.86);
    vec3 ocean=mix(vec3(.002,.022,.082),vec3(.006,.122,.386),clamp(.56+broad*1.17+terrain*.4,0.,1.));
    ocean+=vec3(.004,.33,.244)*smoothstep(.01,.61,shelf);
    float glint=pow(max(0.,dot(reflect(-sun,N),V)),78.);
    emission+=vec3(1.13,.91,.57)*glint*(1.-land)*smoothstep(.04,.37,mu);
    float towns=smoothstep(.15,.44,noise3(p*604.))*smoothstep(.094,.3,noise3(p*151.)*.59+terrain+.07);
    emission+=vec3(1.31,.58,.122)*towns*land*(1.-smoothstep(-.44,.03,mu))*(1.-ice)*(1.-dry*.78);
    return mix(mix(ocean,continent,land),vec3(.81,.911,.96),ice);
  }
  vec3 gasGiant(vec3 p) {
    // An elliptical vortex advects the belts around the Great Red Spot. A
    // second, smaller anticyclone disturbs Neptune's cobalt jet streams.
    float spot=10.;
    float eddy=0.;
    if(kind==6||kind==9){
      vec2 middle=kind==6?vec2(.291+.19*sin(clock*.035),-.351):vec2(-.16+.28*cos(clock*.033),-.27);
      vec2 axes=kind==6?vec2(.222,.111):vec2(.158,.084);
      vec2 delta=(p.xy-middle)/axes;
      spot=length(delta)+(1.-smoothstep(.1,.49,p.z))*8.;
      float rotation=2.06*exp(-spot*spot*.59);
      p.xy=middle+axes*(rotateBy(rotation)*delta);
      eddy=exp(-abs(spot-1.12)*7.);
    }
    float lat=p.y;
    vec3 q=p*vec3(3.5,17.,3.5);
    q.xz=rotateBy(clock*.011)*q.xz;
    float swirl=turbulence(q);
    q.xz=rotateBy(swirl*.4+sin(p.y*37.)*.056) * q.xz;
    float vapor=turbulence(q*3.67+4.*swirl);
    float fine=turbulence(q*12.7+7.*vapor);
    float warp=(.019*swirl+.012*vapor+.008*fine+.0011*noise3(p*531.))*(1.-lat*lat);
    float line=.5+.5*lat+warp;
    vec4 flow=texture2D(geology,vec2(line,.5));
    float val=clamp(flow.a+vapor*.21+fine*.11,0.,1.);
    if(kind==7){
      return mix(vec3(.24,.124,.054),vec3(1.,.863,.596),val)*(.95+.074*cos(lat*29.))
        +vec3(.047,.053,.064)*smoothstep(.33,.89,abs(lat));
    }
    if(kind==6){
      float belt=cos((lat+warp*2.)*23.84+.22);
      float dusty=clamp(val*.97+.23*belt+.082*sin(lat*50.),0.,1.);
      vec3 cloud=mix(vec3(.178,.046,.019),vec3(.91,.628,.365),smoothstep(.12,.7,dusty));
      cloud=mix(cloud,vec3(.997,.876,.706),smoothstep(.51,.91,dusty));
      float storm=smoothstep(.0,.99,spot)+vapor*.47+sin(spot*26.+swirl*4.)*.08;
      vec3 red=mix(vec3(.51,.067,.014),vec3(1.,.318,.116),storm);
      vec3 result=mix(cloud,red,1.-smoothstep(.84,1.04,spot+vapor*.24));
      result+=vec3(.38,.325,.26)*eddy;
      return result*(.93+fine*.22);
    }
    if(kind==8){
      float frost=smoothstep(.41,.98,abs(lat));
      return mix(vec3(.072,.539,.651),vec3(.499,.856,.886),.36*val+.56*frost);
    }
    vec3 blue=mix(vec3(.014,.036,.283),vec3(.101,.381,.946),val);
    blue=mix(blue,vec3(.018,.049,.173),1.-smoothstep(.55,1.23,spot+vapor*.27));
    float cirrus=smoothstep(.762,.951,val)*smoothstep(.07,.48,swirl+vapor);
    return blue+vec3(.59,.83,1.)*(cirrus+.28*eddy);
  }
  void main(){
    vec3 N=normalize(vLocal), V=viewer();
    float grazing=1.-clamp(dot(N,V),0.,1.);
    float mu=dot(N,sun);
    vec3 p=vec3(dot(N,east),dot(N,north),-dot(N,across));
    p.xz=rotateBy(spin)*p.xz;
    vec3 albedo=vec3(0.),emission=vec3(0.);
    float direct=max(0.,mu)*smoothstep(-.002,.008,mu);
    float shade=1.;
    if(textured) {
      vec3 base=sphereMap(albedoMap,p).rgb;
      if(kind==3) {
        float ocean=smoothstep(.005,.058,base.b-max(base.r,base.g*.92));
        float gloss=pow(max(0.,dot(reflect(-sun,N),V)),96.);
        vec3 water=base*vec3(.81,1.18,1.59)+vec3(.001,.012,.048);
        vec3 land=base*vec3(.62,.81,1.07);
        // The orbital atlas keeps the coastlines, with city-sized emission
        // corridors fading in on the terminator.
        float design=abs(sin(p.y*183.+p.x*96.+2.*sin(p.z*55.)));
        float link=abs(sin(p.x*168.+p.z*244.+sin(p.y*35.)));
        float network=1.-smoothstep(.012,.082,min(design,link));
        emission+=vec3(.011,.085,.207)*network*(1.-ocean)*(.46+.54*(1.-direct));
        albedo=mix(land,water,ocean);
        emission+=vec3(.91,.84,.69)*gloss*ocean*smoothstep(.02,.37,mu);
        float dark=1.-smoothstep(-.21,.054,mu);
        float city=0.;
        if(mappedNight) {
          vec3 lights=sphereMap(nightMap,p).rgb;
          float lamps=max(0.,lights.r-.001);
          emission+=mix(vec3(.05,.47,1.14),vec3(1.24,.42,.086),smoothstep(.051,.27,lamps))*pow(lamps,.64)*(3.5*dark+.65);
        } else {
          float towns=smoothstep(.17,.48,noise3(p*702.))*smoothstep(.128,.295,noise3(p*105.)*.54+turbulence(p*27.));
          city=towns*(1.-ocean)*(1.-smoothstep(.62,.84,abs(p.y)));
          emission+=vec3(1.26,.517,.147)*city*dark;
        }
      } else if(kind==1||kind==4||kind>=11) {
        // Preserve the relief in the source map and add small-scale regolith.
        float dust=turbulence(p*241.)+.48*noise3(p*912.);
        albedo=base*(1.24+dust*.163);
        direct=max(0.,mu+.061*dust)*smoothstep(-.05,.11,mu);
      } else {
        float wisps=turbulence(p*vec3(46.,235.,46.));
        albedo=base*(1.13+wisps*.17);
        if(kind==8)albedo*=vec3(.85,1.09,1.12);
        if(kind==9)albedo*=vec3(.73,.97,1.15);
      }
    } else if(kind==1||kind==4||kind>=11){
      vec4 rock=rockySurface(p,N);
      albedo=rock.rgb;
      direct=rock.a;
    }
    else if(kind==2)albedo=venus(p);
    else if(kind==3)albedo=earth(p,N,V,mu,emission);
    else albedo=gasGiant(p);
    if(kind==7||kind==8){
      float incidence=dot(sun,north);
      float travel=-dot(N,north)/(abs(incidence)>.0001?incidence:.0001);
      float radius=length(N+travel*sun);
      shade-=.99*ice(radius).a*smoothstep(.0,.035,travel);
    }
    float day=smoothstep(-.14,.45,mu);
    float fresnel=pow(grazing,3.4);
    float polar=smoothstep(-.013,.48,mu);
    vec3 ambient=albedo*vec3(.00014,.00017,.00022);
    vec3 lit=albedo*vec3(1.35,1.28,1.21)*pow(direct,.89)*shade;
    vec3 color=lit*smoothstep(-.007,.005,mu);
    color+=air*(fresnel*(.0001+.83*polar)+day*.029*(1.-direct));
    if(kind==3){
      float sunset=exp(-abs(mu)*16.)*smoothstep(.45,.96,grazing);
      color+=vec3(.46,.071,.004)*sunset;
      color+=vec3(.012,.081,.215)*grazing*grazing*smoothstep(-.27,.36,mu);
    }
    color+=(air*.66+vec3(.24,.225,.195))*pow(grazing,13.)*(.0001+1.48*polar);
    color=(color*occultation(N)+ambient)*exposure()+emission;
    #include <logdepthbuf_fragment>
    gl_FragColor =vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// A separate, faster-moving shell puts the cloud decks above the coast.
const cloudFragment = /* glsl */ `
  ${surfaceCommon}
  void main(){
    vec3 N=normalize(vLocal);
    float mu=dot(N,sun);
    vec3 p=vec3(dot(N,east),dot(N,north),-dot(N,across));
    p.xz=rotateBy(spin-clock*.00031)*p.xz;
    vec3 q=p*vec3(4.67,7.23,4.67);
    float flow=turbulence(q+.012*clock);
    q.xz=rotateBy(.12*sin(11.*p.y)+.27*flow)*q.xz;
    float middle=turbulence(q*2.72+flow*2.6);
    float high=turbulence(q*10.6+middle*5.);
    float cirrus=turbulence(q*26.6+high*3.12);
    float deck=.14*flow+.81*middle+.39*high+.22*cirrus;
    float cloud=smoothstep(.018,.221,deck);
    float vapor=.18*smoothstep(-.06,.21,deck);
    if(textured){
      float coverage=pow(max(.0,sphereMap(albedoMap,p).r),.47);
      cloud=clamp(coverage*(1.02+.21*high+.19*cirrus),.0,1.);
      vapor*=.49;
    }
    float edge=pow(1.-clamp(dot(N,viewer()),0.,1.),3.);
    vec3 light=vec3(.00004,.00008,.00019)+vec3(1.32,1.34,1.37)*pow(max(mu,0.),.68);
    light+=vec3(.43,.119,.035)*exp(-abs(mu)*17.);
    #include <logdepthbuf_fragment>
    gl_FragColor =vec4(light*exposure()*occultation(N)*(.86+.48*high),(.78*cloud+vapor)*(1.-edge*.7));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const atmosphereFragment = /* glsl */ `
  ${surfaceCommon}
  void main(){
    vec3 V = viewer();
    vec3 rayPoint = vLocal - V * dot(vLocal,V);
    float alt = length(rayPoint)*1.185 - 1.;
    if(alt<-.003||dot(vEye,V)<0.)discard;
    alt=max(0.,alt);
    float side = smoothstep(-.055,.32,dot(normalize(rayPoint),sun));
    float strength = (.0003 + 1.19*side)*exposure()*occultation(rayPoint);
    float density=kind==3?1.29:kind==4?1.75:kind==2?.93:1.55;
    float haze = exp(-alt*32.*density)*.165 + exp(-alt*104.*density)*.8 + exp(-alt*224.*density)*.68;
    haze *= 1.-smoothstep(.12,.18,alt);
    #include <logdepthbuf_fragment>
    gl_FragColor = vec4(air * strength * haze,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const ringsFragment = /* glsl */ `
  ${surfaceCommon}
  ${ringsCommon}
  void main(){
    float radius = length(vLocal);
    vec4 dust = ice(radius);
    if(dust.a<.006) discard;
    float sunward = dot(vLocal,sun);
    float offset = length(vLocal - sun*sunward);
    float lit = mix(smoothstep(.993,1.007,offset),1.,step(0.,sunward));
    vec3 particles = vLocal;
    particles.xz = rotateBy(clock*.003) * particles.xz;
    float grit = 1.+.19*noise3(particles*349.)+.08*noise3(particles*91.)+.18*noise3(particles*2877.);
    float glint = pow(max(0.,dot(normalize(vLocal),sun)),5.);
    vec3 reflected = dust.rgb * (kind==8?vec3(.89,1.04,1.26):vec3(1.22,1.08,.88)) * (.8+glint*.67);
    vec3 shadow = dust.rgb * vec3(.001,.0015,.0025);
    #include <logdepthbuf_fragment>
    gl_FragColor = vec4(mix(shadow,reflected,lit)*grit*exposure(), dust.a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// The positions at which thin ring sheets are drawn are also the positions
// used by navigation and ice-particle encounters. E and A span the tilted
// XZ plane and their cross product N is the planet's north pole.
export function ringBasis(body) {
  const north=body.pole.clone();
  const east=new THREE.Vector3(north.y,-north.x,0).normalize();
  const across=new THREE.Vector3().crossVectors(north,east).normalize();
  return {east,across,north};
}

export function ringRange(body) {
  const id=typeof body==='string'?body:body.id;
  if(id==='saturn')return {inner:74658,outer:140220};
  if(id==='uranus')return {inner:37850,outer:51500};
  return {inner:0,outer:0};
}

const KINDS={sun:0,mercury:1,venus:2,earth:3,mars:4,jupiter:6,saturn:7,uranus:8,neptune:9,
  moon:11,io:12,europa:13,ganymede:14,callisto:15,phobos:16,deimos:17,titan:18,enceladus:19,mimas:20,titania:21,oberon:22,triton:23};
const AIR={
  titan:[1.5,.55,.079],venus:[1.25,.648,.186],earth:[.097,.465,1.22],mars:[.611,.114,.056],
  jupiter:[.49,.311,.253],saturn:[.421,.442,.586],uranus:[.16,.828,1.12],neptune:[.098,.31,1.09]
};
// Rotation periods in terrestrial hours. Retrograde obliquities are encoded
// by the pole direction, so angular speed is positive about the local pole.
const HOURS={sun:609.12,mercury:1407.5,venus:5832.5,earth:23.93447,moon:655.72,mars:24.623,
  jupiter:9.925,saturn:10.656,uranus:17.24,neptune:16.11,io:42.46,europa:85.23,
  ganymede:171.71,callisto:400.54};

// Once the physical Sun is only a few screen pixels across, sensor glare
// remains visible around the bright disc. The mesh itself is never enlarged.
function solarGlare(){
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    uniforms:{extent:{value:new THREE.Vector2()},flux:{value:0}},
    vertexShader:`
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 q;
      uniform vec2 extent;
      void main(){
        q=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(0.,0.,0.,1.);
        gl_Position.xy+=q*extent*gl_Position.w;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader:`
      #include <logdepthbuf_pars_fragment>
      varying vec2 q;
      uniform float flux;
      void main(){
        float r=length(q);
        float core=exp(-r*64.)*5.6+exp(-r*20.)*.69;
        float bloom=exp(-r*5.6)*.207;
        float glint=exp(-abs(q.y)*266.-abs(q.x)*6.7)*.73;
        glint+=exp(-abs(q.x)*288.-abs(q.y)*12.)*.22;
        vec3 tint=vec3(1.,.836,.597)*(core+glint)+vec3(1.,.456,.141)*bloom;
        #include <logdepthbuf_fragment>
        gl_FragColor=vec4(tint*flux*(1.-smoothstep(.61,.99,r)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  mesh.name='Solar glare';
  mesh.frustumCulled=false;
  mesh.renderOrder=-4;
  return mesh;
}

export function createBodies(scene,bodies,maps={},mobile=false) {
  const root=new THREE.Group();
  root.name='Solar system · km';
  scene.add(root);
  const geometry=new Set(),materials=new Set();
  const resource=g=>{geometry.add(g);return g;};
  const sphere=(w,h)=>resource(new THREE.SphereGeometry(1,w,h));
  const detail=[
    sphere(20,14),sphere(48,32),sphere(96,64),
    mobile?sphere(144,96):sphere(208,144),
    mobile?sphere(224,144):sphere(320,208)
  ];
  const atlas={
    noise:noiseTile(),rings:radialAtlas(true),belts:radialAtlas(false),
    relief:lunarRelief(),land:continentMap()
  };
  const source=bodies.find(b=>b.id==='sun');
  const zero=new THREE.Vector3();
  const aim=new THREE.Vector3();
  const up=new THREE.Vector3(0,1,0);
  const clock={value:0};
  const glare=solarGlare();
  materials.add(glare.material);geometry.add(glare.geometry);
  const groups=new Map();
  const items=[];
  const mapsReady=new WeakSet();
  // Textures are owned by the caller. Prepare once after an asynchronous
  // image arrives, without cloning the texture or recompiling the program.
  function texture(id) {
    const tex=maps[id];
    if(!tex?.isTexture||!tex.image)return null;
    if(!mapsReady.has(tex)){
      if(id!=='rings'&&tex.wrapS!==THREE.RepeatWrapping){
        tex.wrapS=THREE.RepeatWrapping;
        tex.needsUpdate=true;
      }
      mapsReady.add(tex);
    }
    return tex;
  }
  for(const body of bodies){
    const id=body.id,kind=KINDS[id];
    if(kind===undefined||!(body.radius>0))continue;
    const group=new THREE.Group();
    group.name=id;
    group.userData.body=body;
    groups.set(id,group);root.add(group);
    // Rigid transforms are applied to every layer together. Rotating this
    // group is unnecessary: all layer shaders share the same polar frame.
    group.scale.setScalar(body.radius);
    const {east,north,across}=ringBasis(body);
    const ring=ringRange(body);
    const limits=new THREE.Vector2(ring.inner/body.radius,ring.outer/body.radius);
    const light=new THREE.Vector3().subVectors(source?.position||zero,body.position).normalize();
    let phase=0;
    if(id==='earth'){
      // Choose a starting longitude over Eurasia for the opening composition.
      const eye=light.clone().addScaledVector(new THREE.Vector3().crossVectors(up,light).normalize(),1.25)
        .addScaledVector(up,.18).normalize();
      phase=Math.atan2(eye.dot(east),-eye.dot(across))-THREE.MathUtils.degToRad(82);
    }
    const uniforms={
      east:{value:east},north:{value:north},across:{value:across},clock,
      irradiance:{value:1},caster:{value:new THREE.Vector4(0,0,0,0)},solarAngle:{value:0},
      sun:{value:light},kind:{value:kind},spin:{value:phase},
      air:{value:new THREE.Color().setRGB(...(AIR[id]||[.012,.016,.022]))},
      noiseMap:{value:atlas.noise},striation:{value:atlas.rings},geology:{value:atlas.belts},
      relief:{value:atlas.relief},continents:{value:atlas.land},
      albedoMap:{value:null},textured:{value:false},nightMap:{value:null},mappedNight:{value:false},
      ringMap:{value:null},mappedRings:{value:false},limits:{value:limits}
    };
    const spheres=[];
    function layer(name,fragmentShader,scale=1,options={},order=0,geo=null){
      const mat=new THREE.ShaderMaterial({vertexShader:vertex,fragmentShader,uniforms,...options});
      materials.add(mat);
      const part=new THREE.Mesh(geo||detail[1],mat);
      part.scale.setScalar(scale);
      part.name=id+' · '+name;
      part.renderOrder=order;
      group.add(part);
      if(!geo)spheres.push(part);
      return part;
    }
    const additive={transparent:true,depthWrite:false,side:THREE.BackSide,blending:THREE.AdditiveBlending};
    let clouds=null,shell=null,disc=null;
    if(id==='sun'){
      layer('photosphere',solarSurface);
      shell=layer('corona',coronaFragment,1.79,additive,-7);
      group.add(glare);
    }else{
      layer('surface',globeFragment);
      if(AIR[id])shell=layer('atmosphere',atmosphereFragment,1.185,additive,-7);
      if(id==='earth'){
        const cloudsUniforms={...uniforms,albedoMap:{value:null},textured:{value:false}};
        clouds=layer('cloud deck',cloudFragment,1+11/body.radius,{
          transparent:true,depthWrite:false,uniforms:cloudsUniforms
        },-8);
      }
      if(ring.outer>0){
        disc=layer('ring plane',ringsFragment,1,{
          defines:{DISC:1},transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true
        },-6,resource(new THREE.RingGeometry(limits.x,limits.y,mobile?320:640)));
      }
    }
    items.push({body,group,uniforms,spheres,shell,clouds,disc,phase,
      rate:Math.PI*2/(86400*Math.abs(body.rotationDays))});
  }

  const toCaster=new THREE.Vector3();
  function update(origin,time,camera,animationTime=time) {
    clock.value=animationTime;
    const fovScale=1/Math.tan(THREE.MathUtils.degToRad(camera.fov||57)/2);
    for(const entry of items){
      const {body,group,uniforms:u,spheres,shell,clouds,disc,phase,rate}=entry;
      const id=body.id;
      // Vector3 holds doubles; only the small difference reaches the GPU.
      group.position.subVectors(body.position,origin);
      aim.subVectors(group.position,camera.position);
      const distance=Math.max(.0001,aim.length());
      const size=body.radius/distance*fovScale;
      group.visible=id==='sun'||size>.00013;
      if(!group.visible)continue;
      const lod=size>.86?4:size>.21?3:size>.044?2:size>.009?1:0;
      for(const layer of spheres)layer.geometry=detail[lod];
      if(shell)shell.visible=size>.0027;
      if(disc)disc.visible=size>.0014;
      if(id!=='sun'){
        const sun=u.sun.value.subVectors(source.position,body.position);
        const solarKm=sun.length();sun.normalize();
        u.irradiance.value=(149597870.7/solarKm)**2;
        u.solarAngle.value=source.radius/solarKm;
        // Closest projected eclipse by a moon or its parent. Store local
        // planet radii to avoid catastrophic cancellation in the shader.
        let weight=0;u.caster.value.w=0;
        for(const other of bodies){
          if(other.id!==body.parent&&other.parent!==id||other.id==='sun')continue;
          toCaster.subVectors(other.position,body.position).divideScalar(body.radius);
          const r=other.radius/body.radius,sep=toCaster.dot(sun);
          if(sep<0)continue;
          const off=Math.sqrt(Math.max(0,toCaster.lengthSq()-sep*sep));
          if(off>1+r+sep*u.solarAngle.value||r/sep<weight)continue;
          weight=r/sep;u.caster.value.set(toCaster.x,toCaster.y,toCaster.z,r);
        }
      }
      u.spin.value=phase+(time*rate)%(Math.PI*2);
      group.userData.spin=u.spin.value;
      u.albedoMap.value=texture(id);
      u.textured.value=!!u.albedoMap.value;
      if(id==='earth'){
        const c=clouds.material.uniforms;
        c.albedoMap.value=texture('clouds');
        c.textured.value=!!c.albedoMap.value;
        clouds.visible=size>.0019;
        u.nightMap.value=texture('earthNight')||texture('night');
        u.mappedNight.value=!!u.nightMap.value;
      }
      if(id==='saturn'){
        u.ringMap.value=texture('rings');
        u.mappedRings.value=!!u.ringMap.value;
      }
      if(id==='sun'){
        glare.visible=size<.20;
        const halfExtent=Math.min(.84,.093+Math.sqrt(size)*1.63);
        const gu=glare.material.uniforms;
        gu.extent.value.set(halfExtent/camera.aspect,halfExtent);
        gu.flux.value=(1-smooth(.075,.20,size))*(.017+1.24*smooth(0,.009,size));
      }
    }
  }

  function dispose(){
    root.removeFromParent();
    for(const mat of materials)mat.dispose();
    for(const geo of geometry)geo.dispose();
    for(const tex of Object.values(atlas))tex.dispose();
  }
  return {root,groups,update,dispose};
}

