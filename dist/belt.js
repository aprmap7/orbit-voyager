import * as T from './vendor/three.module.min.js';
import {mergeVertices} from './vendor/utils/BufferGeometryUtils.js';
import {rng} from './random.js';

function roughRock(seed,detail) {
  const random=rng(450+seed);
  const base=new T.IcosahedronGeometry(1,detail);
  base.deleteAttribute('normal');base.deleteAttribute('uv');
  const geo=mergeVertices(base);base.dispose();
  const pits=Array.from({length:14},()=>[new T.Vector3(random()-.5,random()-.5,random()-.5).normalize(),.055+random()*.29]);
  const p=new T.Vector3();
  const position=geo.attributes.position, shade=[];
  for(let i=0;i<position.count;i++){
    p.fromBufferAttribute(position,i).normalize();
    const {x,y,z}=p;
    let r=1,h=0;
    for(let k=0;k<6;k++){
      const f=2.55*(1<<k);
      h+=Math.sin(x*f+seed+Math.sin(z*f+3))*Math.cos(y*f+Math.sin(x*f))*.21*Math.pow(.53,k);
      h+=Math.sin(z*f*1.4+Math.cos(y*f)+seed)*Math.cos(y*f)*.096*Math.pow(.53,k);
    }
    let ao=.95;
    for(const [c,s] of pits){
      const d=c.distanceTo(p)/s;
      if(d>1.28)continue;
      r+=s*(.12*Math.exp(-90*(d-.93)**2)-.42*Math.max(0,1-d*d));
      ao*=.68+.32*Math.min(d,1);
    }
    r+=h;
    position.setXYZ(i,x*r*(seed===1?.84:1.12),y*r*(seed===2?1.13:.88),z*r);
    const v=ao*(.3+h*.43+.09*random());
    shade.push(v,v*.9,v*.84);
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(shade,3));
  geo.computeVertexNormals();return geo;
}
export function createRocks(maxCount=260){
  const group=new T.Group(),dummy=new T.Object3D();
  const mat=new T.ShaderMaterial({
    uniforms:{ice:{value:0}},
    vertexColors:true,
    vertexShader:`
      varying vec3 local,n,eye,pigment;
      void main(){
        local=position;
        n=normalMatrix*mat3(instanceMatrix)*normal;
        vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
        eye=-p.xyz;pigment=color;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      uniform float ice;
      varying vec3 local,n,eye,pigment;
      float hash(vec3 p){
        p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
      }
      float grain(vec3 x){
        vec3 p=floor(x),f=fract(x);f=f*f*(3.-2.*f);
        vec3 v=vec3(1,0,0);
        return mix(mix(mix(hash(p),hash(p+v),f.x),mix(hash(p+v.yxz),hash(p+v+v.yxz),f.x),f.y),
          mix(mix(hash(p+v.yzx),hash(p+v+v.yzx),f.x),mix(hash(p+v.yxz+v.yzx),hash(p+1.),f.x),f.y),f.z);
      }
      void main(){
        vec3 N=normalize(n);
        vec3 L=normalize(vec3(.9,.72,-.52));
        float h=grain(local*9.)*.5+grain(local*22.)*.29+grain(local*59.)*.16+grain(local*149.)*.12;
        vec3 tang=cross(dFdy(eye),N),bitang=cross(N,dFdx(eye));
        float area=dot(tang,dFdx(eye));
        N=normalize(abs(area)*N+sign(area)*.055*(dFdx(h)*tang+dFdy(h)*bitang));
        float edge=pow(1.-max(dot(N,normalize(eye)),0.),3.);
        float key=max(dot(N,L),0.);
        vec3 light=vec3(.065,.088,.15)+vec3(1.,.69,.45)*key*2.15;
        light+=vec3(.16,.22,.32)*max(dot(N,normalize(vec3(-.48,.65,.26))),0.);
        light+=vec3(.36,.57,.92)*edge*(.36+key*.64);
        vec3 result=light*pigment*pow(max(.03,1.96*h),1.64);
        result=mix(result,result*vec3(1.04,1.61,2.24)+vec3(.04,.075,.119)*h,ice);
        gl_FragColor=vec4(mix(result,vec3(.011,.019,.041),smoothstep(48.,410.,eye.z)*.86),1.);
      }`
  });
  const sets=[];
  for(let i=0;i<6;i++){
    const mesh=new T.InstancedMesh(roughRock(i%3,i<3?17:5),mat,maxCount);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.frustumCulled=false;group.add(mesh);sets.push(mesh);
  }
  return {group,setIce(enabled){mat.uniforms.ice.value=enabled?1:0;},begin(){for(const m of sets)m.count=0;},
    place(x,y,z,r,seed,t){
      const m=sets[(seed%3)+(r/(Math.abs(z)+2)>.039?0:3)];
      dummy.position.set(x,y,z);dummy.scale.setScalar(r);
      dummy.rotation.set(seed*4.05+t*.116,seed+t*(.07+seed%7*.027),seed*8.43-t*.09);
      dummy.updateMatrix();m.setMatrixAt(m.count++,dummy.matrix);
    },finish(){for(const m of sets){m.visible=m.count>0;if(m.visible)m.instanceMatrix.needsUpdate=true;}}};
}
