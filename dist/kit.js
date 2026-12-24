import * as T from './vendor/three.module.min.js';

// Shared palette and builders for everything that uses the city material.
// A part is [x,y,z, w,h,d, colour, kind, yaw, bank, pitch].
export const aqua=[.028,2.03,3.39],rose=[3.94,.034,.77],gold=[3.3,.86,.089],purple=[1.07,.24,3.89],red=[4.1,.032,.019],mint=[.1,2.7,1.35];
export const pale=[1.48,2.29,2.42],metal=[.042,.065,.103],iron=[.018,.027,.046],rim=[.094,.131,.148];
export const colors=[aqua,rose,gold,purple,pale],windows=[[.13,.57,.78],[.37,.49,1.03],[.18,.69,.74],[.52,.39,.82],[.76,.46,.26]];
// Material kinds: 0 metal, 1 windows, 2 light, 3 lit deck, 4 shopfront, 5 chaser, 6 beacon.
export const dim=(c,f)=>c.map(k=>k*f);
const v=new T.Vector3(),quat=new T.Quaternion(),scale=new T.Vector3(),euler=new T.Euler(),mat=new T.Matrix4();
export function rect(list,x,y,z,w,h,d,c=iron,kind=0,yaw=0,bank=0,pitch=0){
 list.push([x,y,z,w,h,d,c,kind,yaw,bank,pitch]);
}
export function pose(a,dx=0,dy=0,dz=0){
 const [x,y,z,w,h,d,,,yaw,bank,pitch]=a;
 return mat.compose(v.set(x+dx,y+dy,z+dz),quat.setFromEuler(euler.set(pitch,yaw,bank,'YXZ')),scale.set(w,h,d));
}
export function batch(parent,list,material,planes=false){
 const geo=planes?new T.PlaneGeometry():new T.BoxGeometry();
 const buf=new Float32Array(list.length*4);
 const mesh=new T.InstancedMesh(geo,material,list.length);
 for(let i=0;i<list.length;i++){
   const a=list[i];buf.set(a[6],4*i);buf[i*4+3]=a[7];mesh.setMatrixAt(i,pose(a));
 }
 geo.setAttribute('data',new T.InstancedBufferAttribute(buf,4));
 mesh.computeBoundingSphere();parent.add(mesh);return mesh;
}
// One solid mesh from many boxes. Moving objects then need a single matrix.
export function merge(list,extra=[]){
 const box=new T.BoxGeometry(),p=box.attributes.position,n=box.attributes.normal,t=box.attributes.uv,out={position:[],normal:[],uv:[],data:[]},index=[];
 const q=new T.Vector3(),m=new T.Matrix3();
 for(const a of list){
   const base=out.position.length/3,w=pose(a);m.getNormalMatrix(w);
   for(let i=0;i<p.count;i++){
     q.fromBufferAttribute(p,i).applyMatrix4(w);out.position.push(q.x,q.y,q.z);
     q.fromBufferAttribute(n,i).applyMatrix3(m).normalize();out.normal.push(q.x,q.y,q.z);
     out.uv.push(t.getX(i),t.getY(i));out.data.push(...a[6],a[7]);
   }
   for(let i=0;i<box.index.count;i++)index.push(base+box.index.getX(i));
 }
 for(const g of extra){
   const base=out.position.length/3;
   for(const k of ['position','normal','uv','data'])for(const x of g.attributes[k].array)out[k].push(x);
   for(let i=0;i<g.index.count;i++)index.push(base+g.index.getX(i));
 }
 const geo=new T.BufferGeometry();
 for(const [k,size] of [['position',3],['normal',3],['uv',2],['data',4]])geo.setAttribute(k,new T.Float32BufferAttribute(out[k],size));
 geo.setIndex(index);return geo;
}
// Turned solid: profile rows are [radius, height, colour, kind].
export function turned(profile,segments,[x,y,z]=[0,0,0],{axis='y',from=0,to=Math.PI*2}={}){
 const position=[],uv=[],data=[],index=[];
 for(let r=1;r<profile.length;r++){
   const base=position.length/3,[r0,y0]=profile[r-1],[r1,y1,ink,kind=0]=profile[r];
   for(let s=0;s<=segments;s++){
     const a=from+(to-from)*s/segments,c=Math.cos(a),n=Math.sin(a);
     for(const [q,h] of [[r0,y0],[r1,y1]]){
       if(axis==='x')position.push(x+h,y+q*n,z+q*c);else position.push(x+q*n,y+h,z+q*c);
       uv.push(s/segments,h===y0?0:1);data.push(...ink,kind);
     }
     if(s){const k=base+s*2;if(axis==='x')index.push(k-2,k-1,k,k,k-1,k+1);else index.push(k-2,k,k-1,k,k+1,k-1);}
   }
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(position,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setAttribute('data',new T.Float32BufferAttribute(data,4));
 geo.setIndex(index);geo.computeVertexNormals();
 // Tips collapse to a point. A zero normal would turn into NaN and flood the bloom.
 const n=geo.attributes.normal;
 for(let i=0;i<n.count;i++)if(!(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))>.5))n.setXYZ(i,axis==='x'?1:0,axis==='x'?0:1,0);
 return geo;
}
