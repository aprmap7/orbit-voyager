import * as T from './vendor/three.module.min.js';
import {rng} from './random.js';

// A blue whale built from cross sections. Its tail strokes flex the posterior
// spine and both flukes. The hologram is animated in local three-dimensional space.
export function hologram(scene,tick){
 const rig=new T.Group();scene.add(rig);
 const xyz=[],ids=[],uv=[],rand=rng(391);
 function sheet(nx,ny,fn){
  const offset=xyz.length/3;
  for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
    const u=i/nx,v=j/ny;
    xyz.push(...fn(u,v));uv.push(u,v);
    const k=offset+j*(nx+1)+i;
    if(i&&j)ids.push(k-nx-2,k-1,k,k-nx-2,k,k-nx-1);
  }
 }
 const anatomy=[[-4.43,.26,.09,.09],[-3.98,.26,.15,.14],[-3.31,.18,.24,.21],[-2.46,.08,.45,.39],[-1.61,.09,.72,.59],[-1.28,.11,.76,.69],[-.43,.094,.94,.82],[.66,.04,1.02,.93],[1.81,.01,.971,1.01],[2.83,-.018,.857,.946],[3.6,-.102,.727,.86],[4.19,-.17,.54,.62],[4.51,-.15,.27,.392],[4.61,-.14,.05,.07]];
 const part=new T.CatmullRomCurve3(anatomy.map(a=>new T.Vector3(a[0],a[1],a[2])));
 const width=new T.CatmullRomCurve3(anatomy.map(a=>new T.Vector3(a[0],a[1],a[3])));
 sheet(77,42,(u,v)=>{
   const p=part.getPoint(u),a=v*2*Math.PI;
   return [p.x,p.y+Math.sin(a)*p.z,width.getPoint(u).z*Math.cos(a)];
 });
 for(const s of [-1,1]){
   sheet(16,18,(u,v)=>[-4.03-v*1.29+.21*Math.sin(v*3.14)-u*(.65+.36*Math.sin(v*3.14))*(1.-v*v),.25+.26*v*v+.13*Math.sin(u*3.14),s*v*1.48]);
   sheet(14,24,(u,v)=>[1.34-v*2.86-u*.88*(1-v*v),-.34-.94*v-.41*Math.sin(v*3.1416)+.16*Math.sin(u*3.1416),s*(.65+v*1.43)]);
 }
 sheet(8,9,(u,v)=>[-1.56-.69*v+.8*(1-v)*u,.79+.47*v,.09*Math.sin(u*6.28)*(1-v)]);
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 geo.setIndex(ids);geo.computeVertexNormals();
 const vert=`uniform float tick;varying vec3 norm,P,V;varying vec2 st;
 void main(){
   vec3 p=position;
   float tail=smoothstep(.0,5.,-p.x);
   p.y+=tail*(sin(tick*2.46+p.x*.55)*1.18+.35);
   p.z+=sin(tick*1.6+p.x*.46)*tail*.38;
   P=p;st=uv;
   vec4 mv=modelViewMatrix*vec4(p,1.);
   norm=normalMatrix*normal;V=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;
 }`;
 const mat=new T.ShaderMaterial({
  side:T.DoubleSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{tick},vertexShader:vert,
  fragmentShader:`uniform float tick;varying vec3 norm,P,V;varying vec2 st;
  void main(){
    float edge=pow(clamp(1.-abs(dot(normalize(norm),V)),0.,1.),2.4);
    float glints=pow(max(0.,cos(8.*P.x+sin(23.*P.y+P.x*4.)+sin(P.z*21.)-tick*2.)),9.);
    float pulse=pow(max(0.,sin(P.x*1.35-tick*1.8)),19.);
    float scan=.62+.38*cos(P.y*82.+tick*4.);
    float pleat=pow(max(0.,sin(P.y*64.+P.x*7.)),5.)*step(P.y,-.28)*smoothstep(.0,2.,P.x);
    float lip=1.-smoothstep(.009,.045,abs(P.y+.20-.054*(P.x-2.)*(P.x-2.)));
    vec3 col=mix(vec3(.002,.068,.18),vec3(.012,.137,.26),smoothstep(-.7,.8,P.y));
    col+=vec3(.046,.82,1.67)*(edge+.09*glints+.27*pulse+.23*pleat+.47*lip*step(2.,P.x));
    col+=vec3(.29,.029,.21)*pow(max(0.,1.-abs(P.y+.63)),3.);
    gl_FragColor=vec4(col*scan,1.);
  }`
 });
 const fish=new T.Mesh(geo,mat);rig.add(fish);
 const dots=new T.BufferGeometry();
 const p=[];
 for(let i=0;i<270;i++)p.push(rand()*11.4-5.84,rand()*4.3-2.3,rand()*3.34-1.67);
 dots.setAttribute('position',new T.Float32BufferAttribute(p,3));
 const specks=new T.Points(dots,new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{tick},
   vertexShader:`uniform float tick;varying float flux;void main(){vec3 p=position;
   p.y=mod(position.y+tick*.32,4.5)-2.25;
   flux=.08+.8*pow(max(0.,sin(position.z*15.+tick*1.8)),5.);
   vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp(50./max(1.,-mv.z),1.,4.);}`,
   fragmentShader:`varying float flux;void main(){gl_FragColor=vec4(vec3(.13,1.31,1.91)*flux,1.);}`
 }));
 rig.add(specks);
 const unit=new T.SphereGeometry(.06,10,8),bright=new T.MeshBasicMaterial({color:new T.Color(4.6,2.7,.58)});
 for(const s of [-1,1]){const eye=new T.Mesh(unit,bright);eye.position.set(2.91,-.07,s*.95);rig.add(eye);}
 rig.scale.setScalar(1.35);
 return t=>{
   rig.position.set(.52+Math.sin(t*.29)*1.62,13.04+Math.cos(t*.61)*.78,-9.8+Math.sin(t*.43)*2.26);
   rig.rotation.set(-.38,.32*Math.cos(t*.44)-.12,.06*Math.sin(t*.73)+.076);
 };
}
