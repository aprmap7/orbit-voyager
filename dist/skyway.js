import {tower,garden,platform,railLines,quay} from './layout.js';

// Elevated roads, ramps and light tunnels. Each road is a sampled centreline in
// metres. Cars, walkers and flyers query the same samples the renderer extrudes.
export const slab=1.15, tube=6.6, shell=.7;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const bump=u=>{const k=1-u*u;return k>0?k*k:0;};
// Distance eased at both ends, constant grade between.
export function grade(s,length,soft){
 const v=1/(length-soft);
 if(s<=0)return 0;if(s>=length)return 1;
 if(s<soft)return v*s*s/(2*soft);
 if(s>length-soft)return 1-v*(length-s)**2/(2*soft);
 return v*(s-soft/2);
}
// Heading 0 faces north and grows clockwise. Parts are [metres, turn radians].
function trace(x,z,heading,parts,closed){
 const list=[];
 for(const [length,turn=0] of parts){
   const n=Math.max(1,Math.ceil(length/2)),d=length/n,w=turn/n;
   for(let i=0;i<n;i++){
     list.push([x,z]);
     const chord=w?2*Math.sin(w/2)*length/turn:d,a=heading+w/2;
     x+=chord*Math.sin(a);z-=chord*Math.cos(a);heading+=w;
   }
 }
 if(!closed)list.push([x,z]);
 return list;
}
export const tracks=[];
function road(id,name,half,points,height,{closed=false,ground=false,tunnels=[]}={}){
 const n=points.length,s=[0];
 for(let i=1;i<=n;i++){const a=points[i-1],b=points[i%n];s[i]=s[i-1]+Math.hypot(b[0]-a[0],b[1]-a[1]);}
 const length=closed?s[n]:s[n-1];
 const nodes=points.map(([x,z],i)=>{
   const a=points[closed?(i+n-1)%n:Math.max(0,i-1)],b=points[closed?(i+1)%n:Math.min(n-1,i+1)];
   const d=Math.hypot(b[0]-a[0],b[1]-a[1]);
   return {x,z,y:height(x,z,s[i],length),s:s[i],tx:(b[0]-a[0])/d,tz:(b[1]-a[1])/d};
 });
 const t={id,name,half,closed,ground,nodes,length,tunnels,count:closed?n:n-1};
 tracks.push(t);return t;
}
export const ring=112, bend=24, crest=25;
// The loop dips over the central street, clears the monorail and lifts in the south.
const loopHeight=(x,z)=>crest-(Math.abs(x)>ring-8?6*bump(z/50):0)+(z>ring-8?5*bump(x/84):0);
const quarter=Math.PI/2,straight=2*(ring-bend);
export const loop=road('loop','스카이루프',5.5,trace(-ring,ring-bend,0,[[straight],[bend*quarter,quarter],[straight],[bend*quarter,quarter],[straight],[bend*quarter,quarter],[straight],[bend*quarter,quarter]],true),
 loopHeight,{closed:true});
{ // The glazed section starts after the tower arch and ends before the corner.
 const from=loop.nodes.find(p=>p.z<-ring+1&&p.x>20).s,to=loop.nodes.find(p=>p.z<-ring+1&&p.x>82).s;
 loop.tunnels.push([from,to]);
}
// Two inner ramps meet the central crossroads, west up and east down.
for(const side of [-1,1]){
 const span=2*Math.PI*30/4;
 road(side<0?'west':'east',side<0?'서쪽 램프':'동쪽 램프',3.6,trace(side*18,3.7,side*quarter,[[64],[span,-side*quarter]],false),(x,z,s,length)=>{
   const merge=length-22;
   return s>merge?loopHeight(side*ring,z):loopHeight(side*ring,-5)*grade(s,merge,12);
 });
}
// Pinwheel ramps continue the four straights down to the outer districts.
for(const [id,name,x,z,heading] of [['north','우주항 램프',-ring,-ring+bend,0],['gardens','유리 정원 램프',ring-bend,-ring,quarter],['south','항만 램프',ring,ring-bend,2*quarter],['night','야시장 램프',-ring+bend,ring,3*quarter]])
 road(id,name,4.6,trace(x,z,heading,[[170]],false),(a,b,s)=>crest*(1-grade(s-20,150,14)));
// Street-level light arcades on the southern avenue.
export const arcades=[[124,156],[180,212]].map(([a,b],i)=>road('arcade'+i,'네온 아케이드',6.8,trace(0,a,2*quarter,[[b-a]],false),()=>0,{ground:true,tunnels:[[0,b-a]]}));

// A coarse grid keeps the 120 Hz queries independent of the road length.
const cell=8,grid=new Map(),key=(i,j)=>i*4096+j;
tracks.forEach(t=>{
 for(let i=0;i<t.count;i++){
   const a=t.nodes[i],b=t.nodes[(i+1)%t.nodes.length],m=t.half+3.2;
   for(let u=Math.floor((Math.min(a.x,b.x)-m)/cell);u<=Math.floor((Math.max(a.x,b.x)+m)/cell);u++)
     for(let v=Math.floor((Math.min(a.z,b.z)-m)/cell);v<=Math.floor((Math.max(a.z,b.z)+m)/cell);v++){
       const k=key(u,v);if(!grid.has(k))grid.set(k,[]);grid.get(k).push(t,i);
     }
 }
});
export function inTunnel(t,s,margin=0){return t.tunnels.some(([a,b])=>s>=a-margin&&s<=b+margin);}
const pool=Array.from({length:24},()=>({}));let used=0;
// Nearest point of every road around (x,z): signed offset, height and grade.
export function roadsNear(x,z,out=[]){
 out.length=0;
 const list=grid.get(key(Math.floor(x/cell),Math.floor(z/cell)));
 if(!list)return out;
 for(let j=0;j<list.length;j+=2){
   const t=list[j],i=list[j+1],a=t.nodes[i],b=t.nodes[(i+1)%t.nodes.length];
   const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz),k=((x-a.x)*dx+(z-a.z)*dz)/(len*len);
   if(k<-.3||k>1.3||(!t.closed&&(i===0&&k<0||i===t.count-1&&k>1)))continue;
   const u=clamp(k,0,1),rx=-dz/len,rz=dx/len,lat=(x-a.x)*rx+(z-a.z)*rz,gap=Math.abs(k-u)*len;
   let hit=null;for(const h of out)if(h.t===t)hit=h;
   if(hit&&hit.gap+Math.abs(hit.lat)*.001<=gap+Math.abs(lat)*.001)continue;
   if(!hit){hit=pool[used=(used+1)%pool.length];out.push(hit);}
   hit.t=t;hit.lat=lat;hit.gap=gap;hit.y=a.y+(b.y-a.y)*u;hit.s=a.s+len*u;hit.slope=(b.y-a.y)/len;
   hit.tx=dx/len;hit.tz=dz/len;hit.rx=rx;hit.rz=rz;hit.tube=inTunnel(t,hit.s);
 }
 return out;
}
const hits=[],result={x:0,z:0,floor:0,ceiling:Infinity,road:null,push:false,slope:0};
// Resolve one body against every road. `tall` is its height, `wide` its half
// width, `step` the ledge it can mount. `held` keeps it inside the guard rails.
export function settle(px,pz,x,z,h,{tall,wide,step,held}){
 const r=result;r.floor=0;r.ceiling=Infinity;r.road=null;r.push=false;r.slope=0;
 roadsNear(x,z,hits);
 let edge=null,room=Infinity;
 for(const o of hits){
   const {t,y}=o,a=Math.abs(o.lat),inside=a<=t.half;
   if(o.tube){
     const before=Math.abs((px-x)*o.rx+(pz-z)*o.rz+o.lat)<=t.half-wide*.5;
     if(h>=y+tube){if(a<=t.half+shell){r.floor=Math.max(r.floor,y+tube+shell);}continue;}
     if(h+tall>y-slab&&!before&&a<t.half+shell+wide){
       const d=(t.half+shell+wide-a)*Math.sign(o.lat||1);x+=o.rx*d;z+=o.rz*d;r.push=true;continue;
     }
     if(h>=y-step&&before){
       const limit=t.half-wide;
       if(a>limit){const d=(limit-a)*Math.sign(o.lat);x+=o.rx*d;z+=o.rz*d;r.push=true;}
       r.floor=Math.max(r.floor,y);r.ceiling=Math.min(r.ceiling,y+tube-.15);r.road=o;r.slope=o.slope;continue;
     }
   }
   if(t.ground)continue;
   if(h>=y-step){
     if(inside&&y>=r.floor){r.floor=y;r.road=o;r.slope=o.slope;}
     const over=a-(t.half-wide-.28);
     if(y>.7&&h-y<1.05){if(over<=0)room=0;else if(over<room&&over<2.4){room=over;edge=o;}}
     continue;
   }
   if(a>t.half+wide)continue;
   const clear=y-slab-h;
   if(clear>=tall){if(inside)r.ceiling=Math.min(r.ceiling,y-slab);continue;}
   // Slide out from under a ramp the short way: sideways, or back up its length.
   const side=t.half+wide-a,back=Math.abs(o.slope)>.03&&y>.05?(tall-clear)/Math.abs(o.slope):Infinity;
   if(back<side){const d=(back+.01)*Math.sign(o.slope);x+=o.tx*d;z+=o.tz*d;}
   else{const d=(side+.001)*Math.sign(o.lat||1);x+=o.rx*d;z+=o.rz*d;}
   r.push=true;
 }
 if(held&&room>0&&edge){
   const d=-room*Math.sign(edge.lat);x+=edge.rx*d;z+=edge.rz*d;r.push=true;
   if(edge.y>=r.floor){r.floor=edge.y;r.road=edge;r.slope=edge.slope;}
 }
 r.x=x;r.z=z;return r;
}
// Name of the road underfoot, for the HUD.
export function roadName(x,z,h){
 let best=null;
 for(const o of roadsNear(x,z,[]))if(Math.abs(o.lat)<=o.t.half&&h>=o.y-1&&h<o.y+(o.tube?tube:3)&&(!o.t.ground||o.tube)&&o.y>(o.t.ground?-1:.6)&&(!best||o.t===loop))best=o;
 return best?best.t.ground?best.t.name:best.tube?'네온 스카이터널':best.t.name:'';
}
// Would a camera at this point sit inside a slab or outside the tunnel glass?
const lens=[];
export function solidAt(x,y,z,boxed){
 for(const o of roadsNear(x,z,lens)){
   const a=Math.abs(o.lat);
   if(boxed&&o.tube&&y>o.y-1&&y<o.y+tube+1){if(a>o.t.half+.1||y>o.y+2.3+(tube-2.6)*Math.sqrt(Math.max(0,1-(a/(o.t.half+.3))**2)))return true;}
   if(!o.t.ground&&a<o.t.half+.25&&y>o.y-slab-.25&&y<o.y+.16)return true;
 }
 return false;
}
export function boxedAt(x,y,z){return roadsNear(x,z,lens).some(o=>o.tube&&Math.abs(o.lat)<o.t.half&&y>o.y-.5&&y<o.y+tube);}
// Where a point on a road sits in the world.
export function pointAt(t,s,lat=0){
 if(t.closed)s=((s%t.length)+t.length)%t.length;else s=clamp(s,0,t.length);
 let lo=0,hi=t.count-1;
 while(lo<hi){const m=(lo+hi+1)>>1;if(t.nodes[m].s<=s)lo=m;else hi=m-1;}
 const a=t.nodes[lo],b=t.nodes[(lo+1)%t.nodes.length],len=Math.hypot(b.x-a.x,b.z-a.z),u=clamp((s-a.s)/len,0,1);
 const tx=(b.x-a.x)/len,tz=(b.z-a.z)/len;
 return {x:a.x+(b.x-a.x)*u-tz*lat,z:a.z+(b.z-a.z)*u+tx*lat,y:a.y+(b.y-a.y)*u,tx,tz,slope:(b.y-a.y)/len,yaw:Math.atan2(-tx,-tz)};
}
// Single columns under the middle of each block, clear of every junction.
export const pylons=[];
for(const t of tracks)if(!t.ground)for(const p of t.nodes){
 const along=Math.abs(p.tx)>.99?p.x:Math.abs(p.tz)>.99?p.z:null;
 if(along===null||p.y<6.4)continue;
 const mid=(Math.floor(along/56)+.5)*56;
 if(Math.abs(along-mid)>1.01||pylons.some(([x,z])=>Math.hypot(x-p.x,z-p.z)<9))continue;
 pylons.push([p.x,p.z,p.y-slab-.55]);
}
// Is the sky blocked above this point? The shuttle needs a clear column.
const above=[];
export function covered(x,z,h,wing=3.3){
 for(const o of roadsNear(x,z,above))if((o.tube?o.y+tube:o.y)>h+1.2&&Math.abs(o.lat)<o.t.half+wing)return true;
 if(h<150&&Math.hypot(x-tower.x,z-tower.z)<(h<tower.deck-3?tower.r+wing:tower.core+wing))return true;
 if(h<garden.r&&Math.hypot(x-garden.x,z-garden.z)<garden.r+wing)return true;
 return h<15&&z<-265+wing&&Math.abs(x)<76+wing;
}
// Nearest open spot for a take-off, searched along the streets.
export function openSky(x,z,h){
 if(!covered(x,z,h))return {x,z};
 const level=h>3;
 for(let r=2;r<=34;r+=1.5)for(let k=0;k<24;k++){
   const a=k*Math.PI/12,u=x+Math.cos(a)*r,v=z+Math.sin(a)*r;
   if(Math.max(Math.abs(u),Math.abs(v))>286||v<-272&&Math.abs(u)<104||v>276&&u>quay.west-4&&u<quay.east+4||covered(u,v,h))continue;
   if(!level&&Math.min(Math.abs(u-Math.round(u/56)*56),Math.abs(v-Math.round(v/56)*56))>8.4)continue;
   if(railLines.some(q=>Math.abs(v-q)<5.6)&&h<platform)continue;
   return {x:u,z:v};
 }
 return null;
}
