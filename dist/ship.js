import * as THREE from './vendor/three.module.min.js';

// A single batch of painted metal, glass, ceramic armour and luminous inlays.
// The analytic reflection rig keeps specular highlights even in deep space.
const ICE = ['#d6f5ff', .24, 2.9], SKY = ['#52caff', .35, 2.5];
const WING = ['#c7d0db', .45], IVORY = ['#edf1f2', .38], SILVER = ['#97a9bd', .62];
const TUNGSTEN = ['#56667e', .85], IRON = ['#34445c', .79], CARBON = ['#171e2b', .46];
const BLACK = ['#080e18', .18], EMBER = ['#ff5617', .29], COPPER = ['#e2400d', .35];
const GOLD = ['#ff9737', .51], GLASS = ['#092a45', 1.5];
const DARK_GLASS = ['#081723', 1.24], WHITE = ['#ffffff', .18];
const TWO_PI = Math.PI * 2;

function hullBatch(cockpit = false) {
  const pos = [], norm = [], col = [], finish = [], colors = new Map();
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  const point = p => cockpit ? [-p[2] * p[0], -p[2] * p[1], p[2]] : p;
  function triangle(A, B, C, paint) {
    const v = point(A), w = point(B), u = point(C);
    a.set(w[0]-v[0], w[1]-v[1], w[2]-v[2]);
    b.set(u[0]-v[0], u[1]-v[1], u[2]-v[2]);
    a.cross(b).normalize();
    if (a.lengthSq() < .5) return;
    if (!colors.has(paint)) colors.set(paint, new THREE.Color(paint[0]));
    const c = colors.get(paint);
    pos.push(...v, ...w, ...u);
    for (let k = 0; k < 3; ++k) {
      norm.push(a.x, a.y, a.z);
      col.push(c.r, c.g, c.b);
      finish.push(paint[1], paint[2] || 0);
    }
  }
  function poly(points, paint) {
    for (let k=1; k<points.length-1; ++k) triangle(points[0], points[k], points[k+1], paint);
  }
  function bridge(a, b, mat, closed = true) {
    for (let i=0; i<a.length-(closed ? 0 : 1); i++) {
      const j=(i+1)%a.length;
      poly([a[i],a[j],b[j],b[i]], typeof mat === 'function' ? mat(i) : mat);
    }
  }
  // Cross section format: centre x, centre y, z, half width, half depth.
  function loft(sections, mat, section) {
    const outline = section || [[-.62,1],[.62,1],[1,.45],[1,-.38],[.64,-1],[-.64,-1],[-1,-.38],[-1,.45]];
    let prev;
    sections.forEach(([x,y,z,w,h], k) => {
      const next=outline.map(([u,v])=>[x+u*w,y+v*h,z]);
      if (prev) bridge(prev,next, i => typeof mat === 'function' ? mat(i,k-1) : mat);
      else poly(next, typeof mat === 'function' ? mat(0,0) : mat);
      prev=next;
    });
    poly(prev, typeof mat === 'function' ? mat(0,sections.length-1) : mat);
  }
  function build(name) {
    // Share normals across the curved glass, keeping every armour bevel crisp.
    const panes=new Map();
    for(let i=0;i<pos.length;i+=3){
      if(finish[i/3*2]<=1)continue;
      const key=pos.slice(i,i+3).map(x=>Math.round(x*5000)).join('/');
      if(!panes.has(key))panes.set(key,{indices:[],n:new THREE.Vector3()});
      const pane=panes.get(key);pane.indices.push(i);
      pane.n.add(a.fromArray(norm,i));
    }
    for(const pane of panes.values()){
      pane.n.normalize();
      for(const k of pane.indices)pane.n.toArray(norm,k);
    }
    const geo=new THREE.BufferGeometry();
    for (const [key, values, count] of [['position',pos,3],['normal',norm,3],['color',col,3],['surface',finish,2]]) {
      geo.setAttribute(key, new THREE.Float32BufferAttribute(values, count));
    }
    geo.computeBoundingSphere();
    const material=new THREE.ShaderMaterial({
      side:THREE.DoubleSide,
      vertexColors:true,
      uniforms:{reveal:{value:1}},
      vertexShader:`
        attribute vec2 surface;
        varying vec2 vFinish;
        varying vec3 vPaint, vNormal, vView, vLocal;
        void main() {
          vec4 p=modelViewMatrix*vec4(position,1.);
          ${cockpit ? 'p.xy /= vec2(projectionMatrix[0][0],projectionMatrix[1][1]);' : ''}
          vView=-p.xyz;vLocal=position;
          vNormal=normalMatrix*normal;
          vPaint=color;
          vFinish=surface;
          gl_Position=projectionMatrix*p;
        }`,
      fragmentShader:`
        uniform float reveal;
        varying vec2 vFinish;
        varying vec3 vPaint, vNormal, vView, vLocal;
        void main() {
          if(reveal<1.&&fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005838))))>reveal)discard;
          vec3 N=normalize(vNormal)*(gl_FrontFacing ? 1. : -1.);
          vec3 V=normalize(vView);
          vec3 R=reflect(-V,N);
          vec3 L=normalize(vec3(.76,1.,-.46));
          vec3 B=normalize(vec3(-.62,.48,.77));
          float edge=pow(1.-clamp(dot(N,V),0.,1.),3.);
          float m=vFinish.x;
          float a=smoothstep(-.52,.92,N.y);
          vec3 ambient=mix(vec3(.070,.081,.127),vec3(.27,.395,.59),a);
          vec3 key=vec3(.924,.785,.60)*max(0.,dot(N,L));
          vec3 fill=vec3(.17,.27,.39)*max(0.,dot(N,B));
          vec3 sky=mix(vec3(.016,.032,.061),vec3(.18,.33,.55),smoothstep(-.12,.26,R.y));
          float line=exp(-38.*abs(R.y+R.x*.29-.035));
          vec3 env=sky+vec3(.93,.58,.36)*line;
          float lobe=max(0.,dot(R,L));
          float lobe2=max(0.,dot(R,B));
          vec3 sun=vec3(1.,.79,.51)*(pow(lobe,22.)*.6+pow(lobe,120.)*3.1);
          sun+=vec3(.36,.73,1.)*pow(lobe2,53.)*.87;
          vec3 base=vPaint*(ambient+key+fill);
          vec3 rgb=base*.715+(env*(.09+.61*edge)+sun*.36)*m;
          vec2 uv=vec2(abs(vLocal.x),vLocal.z);
          float soot=1.-.42*exp(-abs(uv.x-1.)*3.5)*smoothstep(.35,1.83,uv.y);
          float grit=fract(sin(dot(floor(uv*156.),vec2(78.233,29.32)))*8623.542);
          float seam=abs(fract(uv.y*2.6-uv.x*.91)-.5);
          float micro=1.-smoothstep(.001,.017+fwidth(seam),seam);
          rgb*=soot*(.979+.047*grit)*(1.-.175*micro);
          if(vPaint.r>vPaint.g*2.&&vPaint.r>.25)rgb=vec3(rgb.r*1.32,rgb.g*.64,rgb.b*.48);
          if(m>1.) {
            vec3 coat=vec3(.003,.015,.03)+vec3(.007,.063,.118)*smoothstep(-.35,.4,R.y);
            vec3 cloud=vec3(.38,.65,.96)*pow(max(0.,dot(R,normalize(vec3(-.5,.48,-.65)))),9.);
            rgb=vPaint*.3+coat*(m-1.)+(.073+.62*edge)*(env+cloud)+sun*.41+vec3(.035,.19,.37)*edge;
            float highlight=exp(-abs(R.y-.21+.36*R.x)*51.);
            rgb+=vec3(.14,.47,.71)*highlight*(.5+edge);
          }
          rgb+=vPaint*vFinish.y;
          // A non-finite highlight must never propagate into the bloom mips.
          if(any(isnan(rgb))||any(isinf(rgb)))rgb=vPaint*.3;
          gl_FragColor=vec4(clamp(rgb,0.,32.),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const mesh = new THREE.Mesh(geo,material);
    mesh.name = name;
    mesh.frustumCulled=!cockpit;
    return mesh;
  }
  return {poly,bridge,loft,build};
}

export function createShip() {
  const group = new THREE.Group();
  group.name='Kestrel • twin ion interceptor';
  const {poly,bridge,loft,build}=hullBatch();

  // Tapered pressure hull. The lower keel is left exposed below the white shells.
  const hull = [
    [0,-.085,-3.18,.056,.042],[0,-.058,-2.63,.219,.133],
    [0,-.023,-2.02,.325,.21],[0,.011,-1.25,.481,.315],
    [0,.05,-.17,.657,.365],[0,.055,.66,.655,.352],
    [0,.005,1.42,.464,.26],[0,-.04,2.14,.242,.155]
  ];
  loft(hull, (i,k)=>k===0 ? TUNGSTEN : i===0 ? (k>4 ? IRON : IVORY) : (i===1||i===7) ? WING : i===4 ? BLACK : CARBON);
  loft([[0,-.195,-2.13,.06,.055],[0,-.237,-.91,.28,.128],[0,-.27,.42,.39,.168],[0,-.237,1.51,.25,.11],[0,-.176,1.95,.11,.048]],IRON);
  loft([[0,-.036,-3.12,.019,.014],[0,.09,-2.6,.065,.012],[0,.203,-2,.081,.015]],EMBER);
  loft([[0,.176,-2.15,.117,.055],[0,.325,-1.55,.343,.13],[0,.422,-.53,.43,.17],[0,.38,.14,.412,.146],[0,.34,.79,.291,.101]], CARBON);

  // Compound canopy, with curved smoke-blue panes separated by titanium hoops.
  const canopy = [
    [-2.07,.195,.118,.056],[-1.82,.262,.25,.164],[-1.30,.349,.333,.279],
    [-.68,.417,.395,.352],[-.26,.431,.392,.341],[.07,.415,.348,.26],[.38,.394,.30,.151]
  ];
  function pane([z,y,w,h],s=1,dz=0) {
    return Array.from({length:33},(_,i)=>{
      const angle=(i/32)*Math.PI;
      return [Math.cos(angle)*w*s,y+Math.sin(angle)*h*s,z+dz];
    });
  }
  for (let i=1;i<canopy.length;i++) {
    const a=pane(canopy[i-1]),b=pane(canopy[i]);
    bridge(a,b,i>4 ? DARK_GLASS : GLASS,false);
    for(const j of [0,32]) {
      const c=a[j],d=b[j];
      poly([c,d,[d[0],d[1]-.075,d[2]],[c[0],c[1]-.075,c[2]]],TUNGSTEN);
    }
  }
  for(const i of [1,4,5]) {
    bridge(pane(canopy[i],1.024,-.018),pane(canopy[i],1.024,.018),i===4 ? IRON : TUNGSTEN,false);
  }
  loft([[0,.421,.09,.345,.246],[0,.42,.39,.35,.193],[0,.348,.96,.307,.145],[0,.253,1.38,.216,.108],[0,.176,1.73,.142,.044]],(i,k)=>i===0 ? IVORY : k<2 ? WING : SILVER);
  for(let j=0;j<7;j++) {
    const z=.51+j*.103, y=.616-(z-.39)*.215;
    loft([[0,y,z,.202-j*.01,.023],[0,y-.01,z+.049,.201-j*.01,.017]],j===0 ? EMBER : IRON);
  }
  // A heat exchanger set into the rear of the keel.
  loft([[0,-.012,1.77,.325,.179],[0,-.026,2.19,.244,.149]],CARBON);
  for(let j=-3;j<=3;j++) {
    loft([[j*.056,-.025,2.185,.012,.093],[j*.056,-.025,2.21,.012,.092]],j%3===0 ? SKY : TUNGSTEN);
  }

  for(const s of [-1,1]) {
    const xyz=(x,y,z)=>[s*x,y,z];
    const wingY=(x,z)=>.101-.097*(x-.5)-.008*z;
    // Bevelled skins, inset from the graphite torsion box.
    function plate(points, height, thickness, mat, edge = SILVER, bevel=.036, getY=wingY) {
      const n=points.length;
      const cx=points.reduce((sum,p)=>sum+p[0],0)/n;
      const cz=points.reduce((sum,p)=>sum+p[1],0)/n;
      const top=points.map(([x,z])=>xyz(x+(cx-x)*bevel,getY(x,z)+height,z+(cz-z)*bevel));
      const mid=points.map(([x,z])=>xyz(x,getY(x,z)+height-thickness*.34,z));
      const bot=points.map(([x,z])=>xyz(x,getY(x,z)+height-thickness,z));
      poly(top,mat); bridge(top,mid,edge); bridge(mid,bot,mat===BLACK ? BLACK : IRON); poly(bot,CARBON);
    }
    function decal(points, height, mat, getY=wingY) {
      poly(points.map(([x,z])=>xyz(x,getY(x,z)+height,z)),mat);
    }
    plate([[.31,-1.86],[2.97,1.03],[3.03,1.80],[2.86,1.93],[1.77,1.53],[.33,1.33]],0,.18,IRON,TUNGSTEN);
    plate([[.38,-1.82],[1.57,-.51],[1.56,1.46],[.91,1.8],[.43,1.18]],.09,.147,WING,IVORY);
    plate([[1.08,-1.035],[2.98,1.038],[2.92,1.28],[1.48,.17]],.063,.107,WING,IVORY);
    plate([[1.44,.132],[2.909,1.32],[2.90,1.79],[2.67,1.802],[1.45,1.142]],.039,.088,IVORY,WING);
    plate([[1.43,1.18],[2.56,1.773],[1.91,1.572],[1.45,1.46]],.026,.081,SILVER,TUNGSTEN);
    // Offset high-visibility bands across each swept outer plane.
    decal([[1.52,-.476],[2.785,.909],[2.551,.777],[1.52,-.288]],.076,EMBER);
    decal([[1.546,-.245],[2.485,.755],[2.323,.647],[1.545,-.168]],.079,COPPER);
    decal([[2.47,1.003],[2.678,1.173],[2.673,1.766],[2.451,1.65]],.051,EMBER);
    decal([[2.396,.945],[2.429,.969],[2.418,1.633],[2.385,1.61]],.051,IRON);
    decal([[1.53,.557],[2.335,1.52],[2.176,1.436],[1.533,.763]],.052,WING);
    decal([[1.51,.407],[1.561,.45],[1.95,1.323],[1.895,1.293]],.054,SILVER);
    for(let i=0;i<5;i++) {
      const x=1.577+i*.079,z=1.256+i*.042;
      decal([[x,z],[x+.05,z+.025],[x+.035,z+.136],[x-.016,z+.111]],.037,CARBON);
    }
    // Recessed access panels, inspection markings and titanium fasteners.
    decal([[1.805,.702],[2.185,1.007],[2.185,1.044],[1.805,.739]],.053,IRON);
    for(let k=0;k<4;k++){
      let x=1.893+k*.075,z=.854+k*.06;
      decal([[x,z],[x+.041,z+.034],[x+.04,z+.137],[x,z+.106]],.056,k===0?EMBER:TUNGSTEN);
    }
    decal([[2.711,1.284],[2.829,1.379],[2.824,1.686],[2.715,1.639]],.049,IRON);
    decal([[2.744,1.339],[2.793,1.38],[2.788,1.63],[2.747,1.608]],.053,SKY);
    for(let k=0;k<6;k++){
      const x=1.72+k*.182,z=.43+k*.147;
      decal([[x,z],[x+.016,z+.013],[x+.016,z+.031],[x,z+.018]],.058,TUNGSTEN);
    }
    // Tip rails, independent cooling slots and gun muzzles.
    const sideLoft=(sections,m)=>loft(sections.map(([x,y,z,w,h])=>[x*s,y,z,w,h]),m);
    sideLoft([[2.849,-.163,.197,.044,.045],[2.874,-.138,.79,.075,.067],[2.933,-.093,1.27,.111,.125],[2.961,-.07,1.92,.093,.113],[2.963,-.055,2.059,.05,.074]],(i,k)=>k===0 ? CARBON : i===0 ? IVORY : (i===1||i===7) ? EMBER : TUNGSTEN);
    sideLoft([[2.847,-.164,.119,.029,.031],[2.849,-.163,.215,.043,.046]],TUNGSTEN);
    sideLoft([[2.957,-.046,2.05,.049,.042],[2.96,-.045,2.069,.044,.039]],s===-1 ? ['#ff532a',.21,4] : ICE);
    // Long shoulder armour and forward chine.
    sideLoft([[.205,-.057,-2.57,.019,.049],[.345,.024,-1.92,.116,.109],[.527,.085,-1.134,.193,.16],[.586,.175,-.42,.19,.193],[.59,.207,.54,.176,.169],[.445,.136,1.47,.155,.103],[.318,.018,1.97,.078,.054]], (i,k)=>i===0 ? (k===1||k===2 ? EMBER : IVORY) : (i===1||i===7) ? WING : IRON);
    sideLoft([[.267,.1,-2.13,.019,.012],[.401,.23,-1.459,.027,.01],[.58,.332,-.654,.041,.014],[.588,.397,.258,.043,.015],[.516,.338,.87,.034,.013]],EMBER);
    sideLoft([[.504,.243,.85,.09,.051],[.37,.18,1.48,.079,.06],[.238,.074,2.02,.049,.033]],TUNGSTEN);
    // Scramjet intake & gas-generator casing.
    sideLoft([[.83,.005,-1.326,.121,.098],[.94,-.011,-.972,.29,.259],[1.044,-.018,-.16,.434,.352],[1.064,-.025,.85,.439,.382],[1.064,-.017,1.568,.394,.387]],(i,k)=>k===0 ? CARBON : (i===0||i===1||i===7 ? IRON : CARBON));
    sideLoft([[.846,.112,-1.284,.122,.041],[.955,.203,-.873,.271,.087],[1.036,.231,-.16,.389,.144],[1.064,.255,.477,.4,.172]],(i,k)=>i===0 ? (k===0 ? EMBER : IVORY) : (i===1||i===7) ? WING : TUNGSTEN);
    sideLoft([[1.061,.266,.502,.396,.155],[1.06,.237,1.011,.425,.178],[1.06,.173,1.46,.401,.204],[1.06,.143,1.607,.352,.188]],(i,k)=>k===2 ? IRON : i===0 ? WING : i===1||i===7 ? IVORY : SILVER);
    sideLoft([[1.36,.011,-.258,.045,.12],[1.459,.018,.172,.093,.149],[1.497,.005,.944,.065,.144],[1.455,-.024,1.475,.039,.099]],(i,k)=>k===1 ? COPPER : IRON);
    for (let j=0; j<6; ++j) {
      const z=-.709+j*.102,y=.308+j*.012;
      sideLoft([[1.011,y,z,.119,.009],[1.023,y+.006,z+.05,.118,.015]],j===0 ? SKY : CARBON);
    }
    // Canted stabilisers, built as boxed airfoils from local (height,z) stations.
    function fin(points,thick,mat,edge,off=0,lower=false) {
      const p=(h,z,d)=>xyz(1.051+h*(lower ? .48 : .54)+d,lower ? -.198-h : .259+h,z);
      const a=points.map(([h,z])=>p(h,z,off+thick));
      const b=points.map(([h,z])=>p(h,z,off-thick));
      poly(a,mat); poly(b,mat); bridge(a,b,edge);
    }
    fin([[-.025,.067],[.177,.174],[.897,1.509],[.874,1.931],[.698,1.887],[.01,1.403]],.066,CARBON,TUNGSTEN);
    fin([[.111,.296],[.847,1.54],[.836,1.855],[.698,1.816],[.115,1.313]],.069,IVORY,WING);
    fin([[.126,1.02],[.711,1.655],[.827,1.687],[.828,1.835],[.705,1.79],[.126,1.284]],.073,EMBER,COPPER);
    fin([[.737,1.354],[.851,1.541],[.836,1.849],[.733,1.812]],.075,EMBER,GOLD);
    fin([[.15,.478],[.367,.867],[.242,1.063],[.15,.973]],.074,TUNGSTEN,SILVER);
    fin([[.532,1.178],[.578,1.254],[.565,1.389],[.52,1.317]],.076,IRON,IRON);
    fin([[.603,1.29],[.646,1.366],[.633,1.499],[.591,1.432]],.076,IRON,IRON);
    fin([[0,.621],[.366,1.624],[.348,1.939],[.004,1.445]],.046,IRON,WING,0,true);
    fin([[.246,1.369],[.349,1.641],[.34,1.856],[.269,1.742]],.048,COPPER,EMBER,0,true);
    // Concentric nozzle shrouds, turbine vanes and segmented tail petals.
    const ring=(r,z,n=48,start=0,arc=TWO_PI)=>Array.from({length:n},(_,i)=>{
      const theta=start+i*arc/n;
      return xyz(1.059+Math.cos(theta)*r,-.02+Math.sin(theta)*r,z);
    });
    const rings=[
      [1.389,.381,IRON],[1.502,.429,TUNGSTEN],[1.585,.435,SILVER],
      [1.609,.418,BLACK],[1.686,.408,IRON],[1.711,.425,TUNGSTEN],
      [1.803,.415,CARBON],[1.838,.397,BLACK],[1.928,.39,IRON],
      [1.983,.401,SILVER],[2.105,.391,TUNGSTEN],[2.194,.362,IRON],
      [2.207,.332,BLACK],[2.204,.303,SKY],[2.166,.286,IRON],
      [2.14,.277,TUNGSTEN],[2.128,.251,ICE],[2.10,.23,SKY],
      [2.088,.175,['#1474e1',.13,1.8]],[2.084,.109,ICE]
    ];
    let previous;
    for (const [z,r,m] of rings) {
      const next=ring(r,z);
      if(previous) bridge(previous,next,(i)=>z>1.8&&z<2.19&&r>.35&&i%4===0 ? CARBON : m);
      previous=next;
    }
    poly(previous,ICE);
    for (let n=0;n<16;n++) {
      const angle=n*TWO_PI/16;
      const rim=(r,z,a)=>xyz(1.059+Math.cos(a)*r,-.02+Math.sin(a)*r,z);
      const d=.164;
      poly([rim(.435,1.717,angle-d),rim(.435,1.717,angle+d),rim(.41,1.948,angle+d*.81),rim(.41,1.948,angle-d*.81)],n%4===0 ? SILVER : TUNGSTEN);
      poly([rim(.411,1.95,angle-d*.65),rim(.411,1.95,angle+d*.65),rim(.369,2.181,angle+d*.72),rim(.369,2.181,angle-d*.72)],n%2===0 ? IRON : TUNGSTEN);
      if(n%2===0) {
        poly([rim(.433,1.781,angle-.045),rim(.433,1.781,angle+.045),rim(.42,1.894,angle+.045),rim(.42,1.894,angle-.045)],SKY);
      }
    }
  }
  group.add(build('Kestrel • composite airframe'));
  const jets = makeJets();
  group.add(...jets.meshes);
  return {group,update:jets.update,reveal(amount){
    group.children[0].material.uniforms.reveal.value=amount;
    jets.meshes[0].material.uniforms.uReveal.value=amount;
  }};
}

function makeJets() {
  const uniforms={ uReveal:{value:1},uTime:{value:0},uBoost:{value:0},uPower:{value:1} };
  const common={
    uniforms, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    side:THREE.DoubleSide, forceSinglePass:true
  };
  // A camera-facing plane spans the actual projected exhaust axis, so that
  // rolling the craft also rotates the luminous afterburner trails.
  const flame = new THREE.ShaderMaterial({
    ...common,
    vertexShader:`
      uniform float uBoost,uPower,uTime;
      varying vec2 vUv;
      varying float side;
      void main(){
        vUv=uv;
        vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);
        vec3 axis=normalize(mat3(modelViewMatrix)*vec3(0.,0.,1.));
        float len=length(axis.xy);
        vec2 normal=len>.001 ? vec2(-axis.y,axis.x)/len : vec2(1.,0.);
        float stretch=1.31+uPower*1.49+uBoost*3.6+.068*sin(44.*uTime);
        p.xyz+=axis*(uv.y*stretch);
        p.xy+=normal*(uv.x-.5)*.98;
        side=smoothstep(.01,.28,len+length(normalize(p.xyz).xy)*.94);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 vUv;
      varying float side;
      uniform float uTime,uPower,uBoost,uReveal;
      void main() {
        float y=vUv.y;
        float x=abs(vUv.x-.5)*2.;
        float throb=sin(30.*y-12.*uTime)*.025+sin(71.*y-29.*uTime)*.017;
        float r=x/(.56+.13*uBoost+throb-.42*y);
        float fade=pow(1.-y,1.7);
        float outer=exp(-1.65*r*r);
        float core=exp(-6.*r*r);
        float shocks=pow(max(0.,sin(27.*y-.3)),4.);
        vec3 rgb=vec3(.004,.19,1.53)*outer+vec3(.115,.95,2.61)*core*(1.+shocks*.96);
        gl_FragColor=vec4(rgb*(1.1+uPower*.5+uBoost),fade*side*uReveal);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const halo = new THREE.ShaderMaterial({
    ...common,
    vertexShader:`
      uniform float uBoost;
      varying vec2 vUv;
      void main(){
        vUv=uv;
        vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);
        p.xy+=(uv-.5)*vec2(2.86,1.75)*(1.+.33*uBoost);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 vUv;
      uniform float uTime,uPower,uBoost,uReveal;
      void main(){
        vec2 p=(vUv-.5)*2.;
        float r=length(p*vec2(1.63,1.));
        float bloom=exp(-4.8*r*r);
        float hot=exp(-21.*r*r);
        float spike=exp(-abs(p.y)*90.-abs(p.x)*4.5);
        float pulse=.94+.046*sin(uTime*28.)+.025*sin(uTime*63.);
        vec3 rgb=vec3(.004,.26,1.)*bloom*.49+vec3(.27,.76,1.84)*hot+vec3(.084,.56,1.12)*spike;
        gl_FragColor=vec4(rgb*pulse*(.78+.31*uPower+.75*uBoost),uReveal);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const plane=new THREE.PlaneGeometry(1,1);
  const meshes=[];
  for (const s of [-1,1]) {
    for (const material of [flame,halo]) {
      const m=new THREE.Mesh(plane,material);
      m.position.set(s*1.059,-.02,material===halo ? 2.245 : 2.19);
      m.name=material===halo ? 'Ion halo' : 'Afterburner';
      m.frustumCulled=false;
      m.renderOrder=3;
      meshes.push(m);
    }
  }
  return {meshes,update(time,boost=0,throttle=1){
    uniforms.uTime.value=time;
    uniforms.uBoost.value=boost;
    uniforms.uPower.value=throttle;
  }};
}

export function createCockpit() {
  const group=new THREE.Group();
  group.name='Kestrel • flight deck';
  const {poly,build}=hullBatch(true);
  for (const s of [-1,1]) {
    const face=(points,mat,depth=1.4)=>poly(points.map(([x,y,d])=>[s*x,y,-(d || depth)]),mat);
    // Recessed window posts, edge lighting and a layered instrument coaming.
    face([[.72,-1.06],[1.05,-.22],[1.06,-1.06]],BLACK,1.68);
    face([[.64,-1.08],[.84,-.728],[1.03,-.09],[1.05,-.45],[.875,-.88],[.79,-1.08]],IRON,1.63);
    face([[.65,-1.03],[.825,-.704],[1.06,.13],[1.052,-.121],[.85,-.739],[.69,-1.047]],TUNGSTEN,1.6);
    face([[.79,-.819],[.821,-.753],[.969,-.223],[.945,-.262]],CARBON,1.54);
    face([[.777,-.82],[.808,-.762],[.928,-.34],[.909,-.388]],SILVER,1.52);
    face([[.828,-.701],[.836,-.679],[.888,-.48],[.878,-.504]],SKY,1.46);
    face([[.97,.98],[1.04,.59],[1.04,1.04],[.695,1.04]],IRON,1.56);
    face([[.813,1.04],[.982,.85],[1.05,.49],[1.07,1.05]],BLACK,1.53);
    face([[0,-.892],[.245,-.877],[.412,-.962],[.726,-.979],[.82,-1.12],[0,-1.13]],BLACK,1.38);
    face([[0,-.886],[.247,-.869],[.402,-.953],[.74,-.971],[.742,-.997],[.384,-.996],[.236,-.903],[0,-.925]],TUNGSTEN,1.35);
    face([[.005,-.907],[.218,-.888],[.239,-.906],[.005,-.93]],IRON,1.31);
    face([[.208,-.913],[.237,-.917],[.324,-.988],[.304,-.987]],SKY,1.24);
    face([[.351,-.984],[.362,-.984],[.289,-.924],[.273,-.923]],EMBER,1.23);
    face([[0,-.946],[.15,-.929],[.185,-.985],[0,-.997]],DARK_GLASS,1.29);
    for(let i=0;i<9;i++){
      const x=.015+i*.014;
      face([[x,-.957],[x+.008,-.956],[x+.01,-.971],[x+.002,-.972]],i<6 ? SKY : IRON,1.2);
    }
  }
  group.add(build('Flight deck • canopy frame'));
  return group;
}
