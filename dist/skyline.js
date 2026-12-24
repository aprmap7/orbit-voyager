import * as T from './vendor/three.module.min.js';
import {rng} from './random.js';
import {tower,lift,legAt,pads,port,garden,market,containers,crane,stalls,liner,rocket} from './layout.js';
import {tracks,loop,arcades,pylons,pointAt,roadsNear,inTunnel,slab,tube} from './skyway.js';
import {tickerTexture,tickerMaterial} from './neon.js';
import {aqua,rose,gold,purple,red,mint,pale,metal,iron,rim,colors,windows,dim,rect,batch,merge,turned} from './kit.js';

// Everything the upgrade adds to the skyline. Shapes follow layout.js and
// skyway.js, so what you see is what the physics collides with.
const additive={transparent:true,blending:T.AdditiveBlending,depthWrite:false};
function strut(list,a,b,w,ink,kind=0,h=w){
 const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],l=Math.hypot(dx,dy,dz);
 rect(list,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,w,h,l,ink,kind,Math.atan2(dx,dz),0,Math.asin(-dy/l));
}
const near=[];
// Another road's interior at this height: rails, kerbs and paint stop there.
function shared(track,x,z,y,margin=.3){
 return roadsNear(x,z,near).some(o=>o.t!==track&&!o.t.ground&&Math.abs(o.lat)<o.t.half-margin&&Math.abs(o.y-y)<1.3);
}
function skyway(scene,solid,deckMaterial){
 const under=mesh(),over=mesh(),top={position:[],uv:[],plan:[],index:[]},bits=[];
 function mesh(){return {position:[],normal:[],uv:[],data:[],index:[]};}
 // Extrude a flat strip between two profile points along part of a road.
 function strip(out,t,a,b,ink,kind,keep=()=>true){
   const p=new T.Vector3(),q=new T.Vector3(),n=new T.Vector3(),along=new T.Vector3();let last=-1;
   const end=t.closed?t.nodes.length:t.nodes.length-1;
   for(let i=0;i<=end;i++){
     const o=t.nodes[i%t.nodes.length];
     if(!keep(o,i)){last=-1;continue;}
     const [ua,va]=typeof a==='function'?a(o):a,[ub,vb]=typeof b==='function'?b(o):b,k=out.position.length/3;
     p.set(o.x-o.tz*ua,o.y+va,o.z+o.tx*ua);q.set(o.x-o.tz*ub,o.y+vb,o.z+o.tx*ub);
     n.crossVectors(along.set(o.tx,0,o.tz),q.clone().sub(p)).normalize();
     out.position.push(p.x,p.y,p.z,q.x,q.y,q.z);out.normal.push(n.x,n.y,n.z,n.x,n.y,n.z);out.uv.push(0,0,1,0);out.data.push(...ink,kind,...ink,kind);
     if(last>=0)out.index.push(last,last+1,k,k,last+1,k+1);last=k;
   }
 }
 for(const t of tracks){
   const h=t.half,tubeAt=s=>inTunnel(t,s,.01);
   if(!t.ground){
     const cols=8,rows=[],w=h-.28;
     const count=t.closed?t.nodes.length:t.nodes.length-1;
     for(let i=0;i<=count;i++){
       const o=t.nodes[i%t.nodes.length],s=i===t.nodes.length?t.length:o.s,row=[];
       for(let c=0;c<=cols;c++){
         const u=-w+2*w*c/cols,x=o.x-o.tz*u,z=o.z+o.tx*u,hide=t!==loop&&shared(t,x,z,o.y,.12);
         row.push({k:top.position.length/3,hide});
         top.position.push(x,Math.max(.012,o.y)-(hide||t!==loop&&shared(t,x,z,o.y,-1.6)?.035:0),z);top.uv.push(u,s);top.plan.push(h,tubeAt(s)?1:0,t===loop?0:t.half<4?1:0);
       }
       rows.push(row);
       if(i)for(let c=1;c<=cols;c++){const a=rows[i-1][c-1],b=rows[i-1][c],d=rows[i][c-1],e=rows[i][c];if(a.hide&&b.hide&&d.hide&&e.hide)continue;top.index.push(a.k,b.k,d.k,d.k,b.k,e.k);}
     }
     for(const s of [-1,1]){
       const free=(u,margin)=>o=>!shared(t,o.x-o.tz*u*s,o.z+o.tx*u*s,o.y,margin);
       const edge=free(h,.3),side=s>0?aqua:rose,raised=o=>o.y>.55&&edge(o);
       strip(under,t,[s*(h+.12),.16],[s*(h+.12),-slab*.6],metal,0,edge);
       strip(under,t,[s*(h+.12),-slab*.6],[s*(h-1.7),-slab],iron,0,edge);
       strip(under,t,[s*(h+.15),-.1],[s*(h+.15),-.24],side,2,raised);
       strip(under,t,[s*(h*.5-.11),-slab-.03],[s*(h*.5+.11),-slab-.03],dim(pale,.62),2,o=>o.y>5);
       strip(over,t,[s*(h-.28),0],[s*(h-.28),.17],rim,0,edge);
       strip(over,t,[s*(h-.28),.17],[s*(h+.12),.17],metal,0,edge);
       const open=o=>raised(o)&&!tubeAt(o.s);
       strip(over,t,[s*(h-.08),.92],[s*(h-.08),1.04],dim(side,.82),5,open);
       strip(over,t,[s*(h-.16),1.045],[s*(h),1.045],dim(side,.6),2,open);
       strip(over,t,[s*(h-.08),.5],[s*(h-.08),.57],rim,0,open);
       // Closed skirt where nobody can walk underneath.
       strip(under,t,[s*(h+.04),-slab*.5],o=>[s*(h+.04),-o.y-.02],iron,0,o=>o.y<slab+2.05&&o.y>.05&&edge(o));
       strip(under,t,o=>[s*(h+.07),-o.y+.06],o=>[s*(h+.07),-o.y+.16],dim(side,.7),2,o=>o.y<slab+2.05&&o.y>.3&&edge(o));
     }
     strip(under,t,[-(h-1.7),-slab],[h-1.7,-slab],iron,0,o=>o.y>slab+.2);
     // Far enough in that a car stops against the slab before its nose arrives.
     const gap=t.nodes.find((o,i)=>{const q=t.nodes[Math.max(0,i-1)];return (o.y-slab-.8)*(q.y-slab-.8)<0;});
     if(gap)rect(bits,gap.x,(gap.y-slab*.5)/2,gap.z,2*h,gap.y-slab*.5,.3,iron,0,Math.atan2(-gap.tx,-gap.tz));
     for(let s=2;s<t.length-1;s+=4){
       const o=pointAt(t,s);if(o.y<.75||tubeAt(s))continue;
       for(const e of [-1,1]){const u=e*(h-.08),x=o.x-o.tz*u,z=o.z+o.tx*u;if(!shared(t,x,z,o.y))rect(bits,x,o.y+.55,z,.09,.95,.12,rim,0,o.yaw);}
     }
     // Ribs under the slab read as structure from the street below.
     for(let s=4;s<t.length;s+=8){const o=pointAt(t,s);if(o.y>6)rect(bits,o.x,o.y-slab-.14,o.z,2*h-3.2,.3,.5,metal,0,o.yaw);}
     // Light hoops over the ramps to the outer districts.
     if(t.half===4.6)for(let s=36,k=0;s<152;s+=14,k++){
       const o=pointAt(t,s),ink=[aqua,rose,purple][k%3];
       for(const e of [-1,1]){const u=e*(h+.34);rect(bits,o.x-o.tz*u,o.y+2.55,o.z+o.tx*u,.15,5.7,.32,ink,5,o.yaw);}
       rect(bits,o.x,o.y+5.45,o.z,2*h+.84,.15,.32,ink,5,o.yaw);
       rect(bits,o.x,o.y+5.62,o.z,2*h+1,.2,.5,iron,0,o.yaw);
     }
   }
   for(const [a,b] of t.tunnels){
     const n=Math.round((b-a)/5.2);
     for(let i=0;i<=n;i++){
       const o=pointAt(t,a+(b-a)*i/n),ink=i===0||i===n?gold:i%2?aqua:rose,main=i===0||i===n;
       hoop(bits,o,h+.38,main?.5:.2,main?.62:.34,ink,5);hoop(bits,o,h+.66,.24,main?1.1:.62,iron,0,.3);
     }
     for(const s of [-1,1])for(const [v,ink] of [[1.25,aqua],[2.35,purple]])strip(over,t,[s*(h+.3),v],[s*(h+.3),v+.09],ink,5,o=>o.s>=a-.1&&o.s<=b+.1);
     for(const s of [-1,1])strip(over,t,[s*(h+.34),0],[s*(h+.34),t.ground?1.1:.92],iron,0,o=>o.s>=a-.1&&o.s<=b+.1);
   }
 }
 for(const [x,z,y] of pylons){
   const o=roadsNear(x,z,near).filter(q=>!q.t.ground).sort((a,b)=>Math.abs(a.lat)-Math.abs(b.lat))[0],yaw=Math.atan2(-o.tx,-o.tz),h=o.t.half;
   rect(bits,x,y/2,z,1.36,y,1.5,metal);
   for(const s of [-1,1]){rect(bits,x+s*.7*Math.cos(yaw),y*.5,z-s*.7*Math.sin(yaw),.07,y*.86,.2,s>0?aqua:rose,5);}
   rect(bits,x,y+.18,z,2*h-2.6,.7,1.3,metal,0,yaw);
   for(const s of [-1,1]){const u=s*(h*.48);rect(bits,x+Math.cos(yaw)*u*.62,y-.72,z-Math.sin(yaw)*u*.62,h*.62,.4,.9,rim,0,yaw,s*.42);}
   rect(bits,x,.35,z,2.0,.7,2.1,iron);rect(bits,x,.74,z,2.02,.07,2.12,gold,2);
 }
 const build=o=>{const g=new T.BufferGeometry();for(const [k,n] of [['position',3],['normal',3],['uv',2],['data',4],['plan',3]])if(o[k])g.setAttribute(k,new T.Float32BufferAttribute(o[k],n));g.setIndex(o.index);g.computeBoundingSphere();return g;};
 const deck=new T.Mesh(build(top),deckMaterial),low=new T.Mesh(build(under),solid),high=new T.Mesh(build(over),solid);
 deck.name='Skyway · wet deck';low.name='Skyway · slab';high.name='Skyway · rails';scene.add(deck,low,high);
 return {deck,low,high,bits,glass:glazing(scene)};
}
// Tunnel frame: two posts and an elliptical arch, made of short boxes.
function hoop(list,o,half,w,d,ink,kind,crown=0){
 const at=(u,v)=>[o.x-o.tz*u,o.y+v,o.z+o.tx*u],yaw=o.yaw,base=2.3,rise=tube+.3+crown-base,n=12;
 for(const s of [-1,1])rect(list,...at(s*half,base/2),w,base,d,ink,kind,yaw);
 for(let i=0;i<n;i++){
   const a=Math.PI*i/n,b=Math.PI*(i+1)/n,u0=half*Math.cos(a),v0=base+rise*Math.sin(a),u1=half*Math.cos(b),v1=base+rise*Math.sin(b),l=Math.hypot(u1-u0,v1-v0);
   rect(list,...at((u0+u1)/2,(v0+v1)/2),l+.06,w,d,ink,kind,yaw,Math.atan2(v0-v1,u0-u1));
 }
}
function glazing(scene){
 const position=[],uv=[],index=[];
 for(const t of tracks)for(const [a,b] of t.tunnels){
   const n=Math.round((b-a)/2.6),cols=14,half=t.half+.5,base=2.3,rise=tube+.42-base,start=position.length/3;
   for(let i=0;i<=n;i++){
     const s=a+(b-a)*i/n,o=pointAt(t,s);
     for(let c=0;c<=cols;c++){
       const k=c/cols,th=Math.PI*Math.min(1,Math.max(0,(k-.12)/.76)),u=half*Math.cos(th),v=k<.12?base*k/.12:k>.88?base*(1-k)/.12:base+rise*Math.sin(th);
       position.push(o.x-o.tz*u,o.y+v,o.z+o.tx*u);uv.push(k*17,s);
       if(i&&c){const e=start+i*(cols+1)+c,f=e-cols-1;index.push(f-1,f,e,f-1,e,e-1);}
     }
   }
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(position,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(index);g.computeVertexNormals();
 return m=>{const o=new T.Mesh(g,m);o.name='Tunnel glass';o.renderOrder=3;scene.add(o);return o;};
}
function glassMaterial(tick){
 return new T.ShaderMaterial({...additive,side:T.DoubleSide,uniforms:{tick},
   vertexShader:`varying vec2 st;varying vec3 n,v;void main(){st=uv;vec4 mv=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=mv.xyz;gl_Position=projectionMatrix*mv;}`,
   fragmentShader:`uniform float tick;varying vec2 st;varying vec3 n,v;
   void main(){
     float d=length(v),rim=pow(max(0.,1.-abs(dot(normalize(n),v/d))),2.4);
     vec2 q=abs(fract(st*vec2(.42,.385))-.5),w=fwidth(st*vec2(.42,.385));
     float frame=max(smoothstep(.485-w.x,.5,q.x),smoothstep(.485-w.y,.5,q.y));
     float trickle=pow(max(0.,sin(st.x*31.+sin(st.y*3.1)*2.+tick*.4)),24.)*step(.4,fract(st.y*.7+tick*.21+floor(st.x*3.)*.37));
     vec3 c=vec3(.03,.2,.33)*rim*.62+vec3(.06,.5,.72)*frame*.2+vec3(.1,.3,.42)*trickle*.08+vec3(.004,.012,.022);
     gl_FragColor=vec4(c*exp(-max(0.,d-10.)*.0085),1.);
   }`});
}
function towerParts(bits,extra,boards){
 const {x,z,deck,r,shaft}=tower,at=(sx,sz,y)=>[x+sx*legAt(y),y,z+sz*legAt(y)];
 for(const sx of [-1,1])for(const sz of [-1,1]){
   for(let y=0;y<shaft;y+=8){
     const a=at(sx,sz,y),b=at(sx,sz,Math.min(shaft,y+8)+.3),w=1.85-.25*y/shaft;
     strut(bits,a,b,w,metal);
     const k=w*.52;strut(bits,[a[0]+sx*k,a[1],a[2]+sz*k],[b[0]+sx*k,b[1],b[2]+sz*k],.13,sx*sz>0?aqua:rose,5);
   }
   rect(bits,x+sx*11,.55,z+sz*11,2.5,1.1,2.5,iron);rect(bits,x+sx*11,1.14,z+sz*11,2.54,.09,2.54,gold,2);
 }
 for(const y of [17.4,33.6,49.5,60.5])for(const s of [-1,1]){
   const h=legAt(y);
   rect(bits,x,y,z+s*h,2*h,.95,1.05,metal);rect(bits,x+s*h,y,z,1.05,.95,2*h,metal);
   rect(bits,x,y-.52,z+s*h,2*h-2,.1,.5,y<30?gold:aqua,5);rect(bits,x+s*h,y-.52,z,.5,.1,2*h-2,y<30?gold:aqua,5);
 }
 for(const yaw of [0,Math.PI/4]){
   rect(bits,x,(shaft+deck-6)/2-1,z,11.3,deck-6-shaft+2,11.3,windows[yaw?1:0],1,yaw);
   rect(bits,x,141.5,z,8.2,15,8.2,windows[yaw?2:4],1,yaw);
 }
 for(let k=0;k<8;k++){const a=(k+.5)*Math.PI/4;rect(bits,x+Math.sin(a)*6.35,(shaft+124)/2,z+Math.cos(a)*6.35,.16,124-shaft,.22,k%2?rose:aqua,5,a);}
 for(let y=70;y<122;y+=13)extra.push(turned([[6.5,y],[7.1,y+.1,metal],[7.1,y+.5,k(y),5],[6.5,y+.6,metal]],28,[x,0,z]));
 function k(y){return y%2?aqua:purple;}
 // The dish opens from the shaft and ends in a lit rim.
 extra.push(turned([[6.2,119.5],[7.4,122.5,metal],[11.5,127.2,iron],[17.4,130.9,metal],[17.5,131.1,gold,5],[r,132.1,iron],[r,132.35,aqua,2],[r+.02,133.72,iron],[r,deck,rim],[r-.32,deck+.02,metal]],56,[x,0,z]));
 for(let j=0;j<24;j++){const a=j/24*Math.PI*2;strut(bits,[x+Math.sin(a)*7,122.4,z+Math.cos(a)*7],[x+Math.sin(a)*17.2,130.7,z+Math.cos(a)*17.2],.2,j%3?rim:dim(aqua,.6),j%3?0:2);}
 extra.push(turned([[r-.1,deck+1.04],[r-.1,deck+1.1,aqua,5],[r-.18,deck+1.1,aqua,5]],64,[x,0,z]));
 for(let j=0;j<32;j++){const a=(j+.5)/32*Math.PI*2;rect(bits,x+Math.sin(a)*(r-.16),deck+.52,z+Math.cos(a)*(r-.16),.07,1.04,.07,rim,0,a);}
 for(let j=0;j<8;j++){ // viewfinders
   const a=(j+.5)*Math.PI/4,q=r-1.05;rect(bits,x+Math.sin(a)*q,deck+.62,z+Math.cos(a)*q,.13,1.24,.13,rim,0,a);
   rect(bits,x+Math.sin(a)*q,deck+1.36,z+Math.cos(a)*q,.28,.24,.5,metal,0,a,0,-.16);rect(bits,x+Math.sin(a)*(q-.27),deck+1.35,z+Math.cos(a)*(q-.27),.18,.12,.04,mint,2,a);
 }
 extra.push(turned([[4.9,138.8],[9.6,139.6,metal],[9.8,139.85,rose,5],[9.6,140.1,iron],[4.9,140.4,iron]],40,[x,0,z]));
 for(let j=0;j<12;j++){const a=j/12*Math.PI*2;rect(bits,x+Math.sin(a)*7.6,139.15,z+Math.cos(a)*7.6,.34,.06,1.5,dim(pale,.42),2,a);}
 rect(bits,x,150,z,6.4,1.4,6.4,iron);rect(bits,x,158,z,3.5,16,3.5,metal);rect(bits,x,178,z,2.1,26,2.1,metal);rect(bits,x,210,z,.9,40,.9,rim);
 for(const s of [-1,1]){rect(bits,x+s*1.8,166,z,.1,31,.16,aqua,5);rect(bits,x,166,z+s*1.8,.16,31,.1,rose,5);}
 for(const [y,q] of [[156,8.6],[168,7],[180,5.4],[190,3.8]]){extra.push(turned([[q,y],[q+.55,y+.12,metal],[q+.55,y+.34,y%24?aqua:rose,5],[q,y+.46,metal]],40,[x,0,z]));for(let j=0;j<4;j++){const a=j*Math.PI/2+.4;strut(bits,[x,y+.2,z],[x+Math.sin(a)*q,y+.2,z+Math.cos(a)*q],.16,rim);}}
 for(const y of [231,200,152])rect(bits,x,y,z,1.3,1.1,1.3,red,6);
 for(let j=0;j<4;j++){
   const a=j*Math.PI/2,sn=Math.sin(a),cs=Math.cos(a);
   rect(boards,x+sn*6.22,136.15,z+cs*6.22,3.4,3.4,1,[1.2,1.2,1.2],64+[1,15,0,11][j],a);rect(bits,x+sn*6.04,136,z+cs*6.04,3.8,4,.3,iron,0,a);
   rect(bits,x+sn*6.24,134.3,z+cs*6.24,3.6,.09,.12,j%2?rose:aqua,5,a);
 }
 // Lift stations: a ground ring and a landing beside the deck.
 for(const y of [0,deck])extra.push(turned([[lift.r+.02,y],[lift.r+.02,y+.09,dim(mint,.6),5],[lift.r+.13,y+.09,dim(mint,.6),5],[lift.r+.3,y-.02,iron]],36,[lift.x,0,lift.z]));
 extra.push(turned([[.3,deck-.5],[lift.r+.3,deck-.4,metal],[lift.r+.3,deck,rim],[0,deck+.004,metal]],30,[lift.x,0,lift.z]));
 const dx=lift.x-x,dz=lift.z-z,l=Math.hypot(dx,dz);rect(bits,x+dx/l*19.4,deck-.12,z+dz/l*19.4,2.2,.24,1.5,metal,0,Math.atan2(dx,dz));
 for(const s of [-1,1]){rect(bits,lift.x+s*1.95,1.5,lift.z+.6,.1,3,.14,dim(mint,.55),2);}
 rect(bits,lift.x,3.05,lift.z+.6,4,.12,.16,dim(mint,.55),2);
}
function spaceport(bits,boards,extra,signs){
 const north=port.north,box=(...a)=>rect(bits,...a);
 // Long canopy over the concourse, carried by the columns you can walk between.
 box(0,14.5,-272.4,151.4,1.7,14.2,metal);box(0,15.5,-271.6,152.4,.3,15.6,iron);
 box(0,14.2,-265.05,151.6,.34,.12,aqua,5);box(0,13.55,-265.2,151.6,.1,.3,pale,2);
 for(let x=-72;x<=72;x+=6)box(x,13.55,-271.4,.28,.08,10.8,dim(pale,.8),2);
 for(let x=-64;x<=64;x+=16){box(x,6.7,-267,.72,13.4,.72,rim);box(x,6.7,-266.6,.12,12.6,.09,x%32?aqua:rose,5);for(const s of [-1,1])strut(bits,[x,9.4,-267],[x+s*4.4,13.5,-267],.34,metal);box(x,.3,-267,1.1,.6,1.1,iron);}
 for(let k=0;k<19;k++){const x=(k-9)*8.35;box(x,6.6,north-.35,7.95,13.1,.3,[[.2,.36,.44],[.42,.3,.16]][k%2],4);box(x+4.17,6.7,north-.1,.22,13.4,.4,iron);}
 box(0,.35,north+.02,152,.7,.5,iron);box(0,9.7,north+.03,152,.34,.4,metal);
 // Hall: a stepped shell behind the glass, tallest over the central gate.
 for(let k=0;k<9;k++){
   const z=-281-k*5.4,h=17+13*Math.sin((k+1)/10*Math.PI);
   box(0,h/2,z,164-6*Math.abs(k-4),h,5.2,windows[k%2?0:2],1);box(0,h+.2,z,165-6*Math.abs(k-4),.4,5.5,iron);box(0,h+.45,z+2.6,160-6*Math.abs(k-4),.14,.16,k%2?rose:aqua,5);
 }
 for(const s of [-1,1]){
   box(s*88,8,-291,24,16,24,windows[1],1);box(s*88,16.3,-291,24.6,.6,24.6,iron);box(s*88,15.6,-278.8,23.6,.16,.2,gold,2);
   strut(bits,[s*76,13,-279],[s*48,40,-300],.9,metal);strut(bits,[s*76,13.6,-278.9],[s*48,40.6,-299.9],.16,s>0?rose:aqua,5);
 }
 strut(bits,[-48,40,-300],[48,40,-300],1.1,metal);strut(bits,[-48,40.8,-299.7],[48,40.8,-299.7],.2,aqua,5);
 // Control tower.
 box(58,27,-298,5.6,54,5.6,windows[3],1);for(const s of [-1,1])box(58+s*2.95,27,-295.1,.16,52,.2,aqua,5);
 extra.push(turned([[3,53],[7.6,56.2,metal],[8,56.4,rose,5],[7.8,60.4,[.2,.5,.62],3],[8.3,60.8,iron],[2,62.4,metal]],24,[58,0,-298]));box(58,66,-298,.3,8,.3,rim);box(58,70.2,-298,.7,.7,.7,red,6);
 rect(boards,0,25.5,-277.9,25,12.5,1,[1.9,1.9,1.9],16+15);rect(bits,0,25.5,-278.3,25.8,13.3,.5,iron);box(0,32.4,-277.8,25.4,.16,.2,gold,5);
 for(const s of [-1,1]){rect(boards,s*25,23.8,-277.9,14.4,9.6,1,[1.7,1.7,1.7],64+(s>0?1:14));rect(bits,s*25,23.8,-278.3,15,10.2,.5,iron);for(const u of [-1,1])box(s*25+u*6,17.2,-278.4,.4,4,.4,metal);}
 for(const s of [-1,1])box(s*9.6,17,-278.4,.5,4,.5,metal);
 signs.push({row:1,at:[-60,11.35,north+.42],to:[60,11.35,north+.42],h:1.7});
 for(const [x,id] of [[-44,8],[-20,9],[20,12],[44,15]]){rect(boards,x,6.1,-270.5,4.6,2.3,1,[1.8,1.8,1.8],16+id);rect(bits,x,6.1,-270.75,5,2.7,.3,iron);box(x,9.9,-270.75,.14,5.4,.14,rim);}
 for(let k=0;k<8;k++){const x=-49+k*14;box(x,.42,-262.6,4.2,.12,.8,rim);box(x,.2,-262.6,3.6,.4,.5,iron);box(x,.36,-262.18,4,.06,.05,k%2?aqua:rose,2);}
 // Apron lights.
 for(let k=0;k<14;k++)for(const s of [-1,1]){box(s*(37+k*4.9),.12,-236.5,.24,.24,.24,k%2?mint:gold,6);}
 rocketParts(bits,extra);linerParts(bits,extra);
}
function rocketParts(bits,extra){
 const {x,z}=rocket,c=[x,0,z],shell=[.42,.49,.55];
 extra.push(turned([[1.6,1.3],[2.5,2.2,iron],[3.15,4.2,metal],[3.3,4.6,gold,5],[3.3,8,shell],[3.3,18,shell],[3.32,18.6,rose,2],[3.3,19,iron],[3.3,31,shell],[3.32,31.5,aqua,2],[3.1,34,metal],[2.7,40,shell],[1.8,45.6,shell],[.8,49.4,metal],[.05,51.6,aqua,2]],32,c));
 for(let k=0;k<3;k++){const a=k*Math.PI*2/3;extra.push(turned([[.5,.5],[.98,1.1,iron],[.72,2.4,metal],[.4,2.6,gold,2]],14,[x+Math.sin(a)*1.5,0,z+Math.cos(a)*1.5]));}
 for(let k=0;k<4;k++){const a=k*Math.PI/2+.4;rect(bits,x+Math.sin(a)*4.2,6.4,z+Math.cos(a)*4.2,.26,7.4,2.6,metal,0,a);rect(bits,x+Math.sin(a)*5.45,5.7,z+Math.cos(a)*5.45,.3,8.6,.18,rose,5,a);strut(bits,[x+Math.sin(a)*3.1,4.4,z+Math.cos(a)*3.1],[x+Math.sin(a)*5.4,.2,z+Math.cos(a)*5.4],.3,rim);}
 for(let y=11;y<30;y+=6.4)for(let k=0;k<4;k++){const a=k*Math.PI/2+.1;rect(bits,x+Math.sin(a)*3.28,y,z+Math.cos(a)*3.28,.8,1.15,.12,dim(pale,.9),2,a);}
 const gx=x+8.4;for(const s of [-1,1])for(const t of [-1,1])rect(bits,gx+s*1.9,23,z+t*1.9,.34,46,.34,rim);
 for(let y=4,k=0;y<46;y+=6,k++){for(const s of [-1,1]){strut(bits,[gx-1.9,y,z+s*1.9],[gx+1.9,y+6>46?46:y+6,z+s*1.9],.14,metal);rect(bits,gx,y,z+s*1.9,3.8,.18,.18,rim);rect(bits,gx+s*1.9,y,z,.18,.18,3.8,rim);}rect(bits,gx-1.96,y+.2,z,.08,.1,3.6,k%2?gold:aqua,5);}
 for(const y of [16.4,28.2,38.6]){rect(bits,x+5,y,z,4,.5,1.3,metal);rect(bits,x+5,y-.3,z,3.8,.08,.3,gold,2);}
 rect(bits,gx,46.8,z,4.6,1.1,4.6,iron);rect(bits,gx,49.4,z,.2,4.4,.2,rim);rect(bits,gx,51.8,z,.6,.6,.6,red,6);
}
function linerParts(bits,extra){
 const {x,z}=liner,shell=[.36,.42,.5],y=4.3,c=[x,y,z];
 extra.push(turned([[.05,-16],[1.1,-14.8,shell],[2.2,-12,shell],[3,-7.6,shell],[3.25,-1,shell],[3.2,6,shell],[2.7,11.4,shell],[1.9,14.6,metal],[1.7,15.5,iron],[.2,15.55,iron]],28,c,{axis:'x'}));
 for(const s of [-1,1]){
   for(let k=0;k<13;k++)rect(bits,x-9+k*1.36,y+.75,z+s*3.13,.74,.5,.24,dim(pale,.95),2);
   rect(bits,x-1,y-.5,z+s*3.24,19,.12,.1,s>0?aqua:rose,5);
   strut(bits,[x-2.4,y-1.6,z+s*2.4],[x+6.8,y-1.5,z+s*11],2.6,shell,0,.3);strut(bits,[x+1.4,y-1.6,z+s*2.4],[x+8.2,y-1.5,z+s*11],1.9,metal,0,.26);
   rect(bits,x+7.6,y-1.1,z+s*11.05,4.6,1.5,.22,metal);rect(bits,x+7.6,y-.3,z+s*11.1,4.4,.1,.26,s>0?aqua:rose,5);
   extra.push(turned([[.72,-3],[1.1,-2.4,metal],[1.15,1.8,shell],[.86,3,iron],[.7,3.02,[.1,1.4,3.2],2],[.05,2.9,[.1,1.4,3.2],2]],18,[x+7,y-1.7,z+s*5.6],{axis:'x'}));
   strut(bits,[x+10.6,y+2,z+s*.9],[x+15.4,y+6.4,z+s*3.4],2.1,metal,0,.24);
   for(const u of [-8,5]){strut(bits,[x+u,y-2.4,z+s*1.3],[x+u,.2,z+s*2.1],.3,rim);rect(bits,x+u,.22,z+s*2.1,1.1,.44,.5,iron);}
 }
 rect(bits,x-13.1,y+1.35,z,2,.55,1.9,[.02,.2,.3],3);
 for(let k=0;k<5;k++){rect(bits,x-3.2,.3+k*.42,z+5.6-k*.52,1.7,.12,.6,rim);}rect(bits,x-3.2,1.5,z+4.4,1.9,.08,3.2,aqua,2,0,0,.68);
}
function gardenParts(scene,bits,extra,tick){
 const {x,z,r,door,lintel}=garden,p=(a,b)=>[x+r*Math.cos(b)*Math.sin(a),r*Math.sin(b),z+r*Math.cos(b)*Math.cos(a)];
 const N=20,L=[.0,.3,.62,.95,1.27];
 for(let i=0;i<N;i++){
   const a=(i+.5)/N*Math.PI*2,b=(i+1.5)/N*Math.PI*2;
   for(let k=1;k<L.length;k++){strut(bits,p(a,L[k-1]),p(a,L[k]),.13,rim);if(k<4||i%2)strut(bits,p(a,L[k]),p(b,L[k]),.1,k%2?dim(mint,.42):rim,k%2?2:0);if(k<4)strut(bits,p(a,L[k-1]),p(b,L[k]),.07,metal);}
 }
 for(let k=0;k<4;k++){
   const a=k*Math.PI/2,sn=Math.sin(a),cs=Math.cos(a),put=(u,y,v,w,h,d,ink,kind)=>rect(bits,x+cs*u+sn*v,y,z-sn*u+cs*v,w,h,d,ink,kind,a);
   for(const s of [-1,1]){put(s*(door+.2),lintel/2,r-.6,.34,lintel,1.6,metal,0);put(s*door,lintel/2,r+.22,.08,lintel,.1,mint,5);}
   put(0,lintel+.16,r-.8,door*2+.7,.36,2.2,metal,0);put(0,lintel-.06,r+.3,door*2,.08,.1,mint,5);
   for(const s of [-1,1])for(const v of [6.2,12.4]){put(s*4.6,.34,v,2.6,.68,1.1,iron,0);put(s*4.6,.7,v,2.4,.08,.9,dim(mint,.5),2);for(let j=0;j<5;j++)put(s*4.6+(j-2)*.48,.98+.18*(j%2),v,.09,.7+.3*(j%3),.34,dim([mint,aqua,purple][(j+k)%3],.42),2);}
 }
 extra.push(turned([[3.2,0],[3.2,1.12,iron],[3.24,1.25,mint,5],[2.9,1.25,metal],[2.7,1.0,[.01,.04,.03]],[0,1.02,[.01,.04,.03]]],36,[x,0,z]));
 // A holographic camellia grows in the middle. Leaves drift upward.
 const roll=rng(4471),line=[],leaf=[];
 (function grow(a,dir,length,depth){
   const b=a.map((v,i)=>v+dir[i]*length);line.push(...a,...b);
   if(depth>=5){for(let k=0;k<17;k++)leaf.push(b[0]+(roll()-.5)*2.5,b[1]+(roll()-.45)*1.9,b[2]+(roll()-.5)*2.5);return;}
   const n=depth?2:4;
   for(let k=0;k<n;k++){const t=roll()*6.28,s=.42+.42*roll(),d=[dir[0]+Math.cos(t)*s,dir[1]+.16*roll()-(depth>2?.1:0),dir[2]+Math.sin(t)*s],l=Math.hypot(...d);grow(b,d.map(v=>v/l),length*(.72+.12*roll()),depth+1);}
 })([0,1.1,0],[.04,1,.02],3.1,0);
 const wood=new T.BufferGeometry();wood.setAttribute('position',new T.Float32BufferAttribute(line,3));
 const tree=new T.LineSegments(wood,new T.ShaderMaterial({...additive,uniforms:{tick},vertexShader:'uniform float tick;varying float h;void main(){vec3 p=position;h=p.y;p.x+=sin(tick*.7+p.y*.3)*.012*p.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}',fragmentShader:'uniform float tick;varying float h;void main(){gl_FragColor=vec4(vec3(.05,.9,.62)*(.5+.5*exp(-abs(fract(h*.11-tick*.21)-.5)*9.)),1.);}'}));
 const petals=new T.BufferGeometry();petals.setAttribute('position',new T.Float32BufferAttribute(leaf,3));
 const crown=new T.Points(petals,new T.ShaderMaterial({...additive,uniforms:{tick},
   vertexShader:`uniform float tick;varying vec3 c;void main(){vec3 p=position;float s=fract(sin(dot(position.xz,vec2(12.9,78.2)))*43758.5);p.y+=.25*sin(tick*.8+s*40.);p.x+=.16*sin(tick*.5+s*70.);p.z+=.16*cos(tick*.6+s*50.);
    vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp((46.+60.*s)/max(1.,-mv.z),1.5,11.);c=mix(vec3(.05,1.1,.72),vec3(1.5,.16,.72),smoothstep(.35,.9,s))*(.42+.4*sin(tick*1.7+s*60.))*exp(mv.z*.007);}`,
   fragmentShader:'varying vec3 c;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(c*exp(-d*d*14.),1.);}'}));
 const g=new T.Group();g.add(tree,crown);g.position.set(x,0,z);g.name='Glass garden';scene.add(g);
 const dome=new T.Mesh(new T.SphereGeometry(r,48,18,0,Math.PI*2,0,Math.PI/2),glassMaterial(tick));dome.position.set(x,0,z);dome.name='Dome glass';dome.renderOrder=3;
 const uv=dome.geometry.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*48,uv.getY(i)*24);scene.add(dome);
 return g;
}
const hoist=[.62,.31,.04];
function harborParts(bits,boards,extra){
 const inks=[[.62,.08,.13],[.07,.36,.56],[.8,.36,.05],[.3,.36,.42],[.1,.44,.27],[.38,.1,.56]];
 for(const c of containers){
   const y=c.y+1.3,ink=inks[c.ink];
   rect(bits,c.x,y,c.z,12.16,2.56,2.5,ink);
   for(let k=-5;k<=5;k++)for(const s of [-1,1])rect(bits,c.x+k*1.1,y,c.z+s*1.27,.36,2.3,.07,dim(ink,.62));
   for(const s of [-1,1])rect(bits,c.x+s*6.1,y,c.z,.12,2.62,2.58,rim);
   if(c.lit>.2)for(const s of [-1,1])rect(bits,c.x,c.y+2.55,c.z+s*1.3,11.8,.08,.07,colors[c.ink%4],c.lit>.6?5:2);
   if(c.lit>.8)for(const s of [-1,1])rect(boards,c.x+2.6,y+.1,c.z+s*1.33,3.2,1.6,1,[1.3,1.3,1.3],16+8+c.ink,s>0?0:Math.PI);
 }
 const {x,top,span}=crane;
 for(const [u,v] of crane.legs){rect(bits,u,top/2,v,1.4,top,1.4,hoist);rect(bits,u,top/2,v+Math.sign(v-256)*.74,.14,top*.92,.08,gold,5);rect(bits,u,.6,v,2,1.2,2,iron);}
 for(const u of [25,87]){strut(bits,[u,2,247],[u,top-2,264],.4,metal);strut(bits,[u,2,264],[u,top-2,247],.4,metal);rect(bits,u,top+1.2,255.5,1.6,2.4,19,hoist);}
 for(const v of [247,264]){rect(bits,x,top+1.3,v,span*2+4,2.5,1.5,hoist);for(const s of [-1,1])rect(bits,x,top+1.3+s*1.2,v+Math.sign(v-256)*.8,span*2+3,.12,.08,s>0?gold:aqua,5);for(let k=-8;k<8;k++)strut(bits,[x+k*4,top+2.5,v],[x+k*4+4,top+4.7,v],.16,rim);rect(bits,x,top+4.75,v,span*2+4,.2,.2,rim);}
 rect(bits,x+span+2,top+7,255.5,.5,9,.5,rim);rect(bits,x+span+2,top+11.6,255.5,.8,.8,.8,red,6);
 for(const [u,v] of [[20,255.5],[92,255.5],[38,274],[74,274]]){rect(bits,u,5.2,v,.26,10.4,.26,rim);for(const s of [-1,1])rect(bits,u+s*.9,10.3,v,1.5,.16,.7,dim(gold,1.1),2,0,s*.3);rect(bits,u,.5,v,.8,1,.8,gold,5);}
 // Freighter moored beyond the quay.
 rect(bits,56,7,306,128,14,21,[.03,.036,.05]);rect(bits,56,2.2,295.4,126,.4,.2,rose,2);rect(bits,56,13.6,295.4,127,.2,.2,aqua,5);
 rect(bits,104,22,306,17,17,17,windows[4],1);rect(bits,104,31,306,18,1,18,iron);rect(bits,104,36,306,.6,10,.6,rim);rect(bits,104,41.5,306,.9,.9,.9,red,6);
 const roll=rng(912);for(let i=0;i<7;i++)for(let j=0;j<1+Math.floor(roll()*3.6);j++){const u=2+i*13.2;rect(bits,u,15.4+j*2.7,303,12.2,2.6,9,inks[Math.floor(roll()*6)]);if(roll()>.4)rect(bits,u,16.6+j*2.7,298.4,11.6,.1,.08,colors[i%4],2);}
 rect(bits,56,.35,282.5,132,.7,2,iron);rect(bits,56,.74,281.6,130,.08,.1,gold,2);
 for(let k=0;k<9;k++){const u=0+k*14;rect(bits,u,.8,281.6,.5,1.3,.5,rim);}
}
function marketParts(bits,boards){
 const inks=[[1.9,.5,.06],[2.2,.08,.36],[.05,1.05,1.5],[1.6,.85,.12],[.8,.16,1.9]];
 for(const s of stalls){
   const f=Math.cos(s.turn),ink=inks[s.ink],box=(u,y,v,w,h,d,c,k=0,p=0)=>rect(bits,s.x+u*f,y,s.z+v*f,w,h,d,c,k,s.turn,0,p);
   box(0,.5,.4,3.9,1,1.1,metal);box(0,1.04,.42,4,.08,1.24,rim);box(0,.52,.98,3.7,.62,.06,dim(ink,.34),4);
   for(const u of [-1.95,1.95]){box(u,1.55,-1,.12,3.1,.12,rim);box(u,1.4,1,.1,2.8,.1,rim);}
   box(0,3,.0,4.5,.12,3,dim(ink,.16),0,.17);box(0,2.78,1.52,4.5,.22,.06,ink,2);
   for(let k=0;k<5;k++)box(-1.6+k*.8,2.42,1.3,.34,.42,.34,k%2?ink:gold,2);
   for(let k=0;k<6;k++)box(-1.5+k*.6,1.22,.3+.16*(k%2),.36,.26,.36,dim(colors[(k+s.ink)%4],.3),2);
   box(0,1.5,-1.1,3.8,2.6,.12,iron);rect(boards,s.x,2.05,s.z-1.0*f,2.6,1.3,1,[1.25,1.25,1.25],16+8+[2,3,0,2,3][s.ink],s.turn);rect(boards,s.x,1.7,s.z-1.2*f,3.3,1.65,1,[1.5,1.5,1.5],16+8+[2,0,3,6,1][s.ink],s.turn+Math.PI);
 }
 // Strings of paper lanterns across the lanes.
 for(let j=0;j<4;j++){
   const z=market.z-17.2+j*11.5;
   for(const s of [-1,1]){rect(bits,market.x+s*19.6,3,z,.18,6,.18,rim);}
   for(let k=0;k<17;k++){const u=k/16,y=5.7-1.5*4*u*(1-u)*.6;rect(bits,market.x-19.6+39.2*u,y,z,.5,.58,.5,dim(k%3===0?rose:k%3===1?gold:[2.4,.3,.05],.8),2);rect(bits,market.x-19.6+39.2*u,y+.36,z,.3,.1,.3,iron);}
 }
 rect(boards,market.x,7.6,market.z+19.7,9.6,4.8,1,[1.6,1.6,1.6],16+10);rect(bits,market.x,7.6,market.z+19.4,10.2,5.4,.4,iron);
 for(const s of [-1,1]){rect(bits,market.x+s*4.9,3.9,market.z+19.4,.5,7.8,.5,metal);rect(bits,market.x+s*4.9,3.9,market.z+19.7,.12,7.6,.1,rose,5);}
}
function helipads(scene,solid,padMaterial){
 const list=[],top={position:[],uv:[],plan:[],index:[]};
 for(const p of pads){
   const {x,z,y,id}=p,base=y-4.9,h=10.56,box=(...a)=>rect(list,...a),ink=colors[id%4];
   box(x,y-.24,z,2*h,.44,2*h,metal);box(x,y-.62,z,2*h-2.4,.36,2*h-2.4,iron);
   for(const a of [-1,1])for(const b of [-1,1]){
     box(x+a*7.6,(base+y)/2-.4,z+b*7.6,.72,y-base,.72,rim);strut(list,[x+a*7.6,base+.4,z+b*7.6],[x+a*1.2,y-.8,z+b*7.6],.3,metal);strut(list,[x+a*7.6,base+.4,z+b*7.6],[x+a*7.6,y-.8,z+b*1.2],.3,metal);
     box(x+a*(h-.2),y+.16,z+b*(h-.2),.34,.32,.34,a*b>0?red:mint,6);
   }
   for(const s of [-1,1]){box(x+s*(h+.02),y-.25,z,.07,.16,2*h,ink,5);box(x,y-.25,z+s*(h+.02),2*h,.16,.07,ink,5);box(x+s*4.4,y-1.1,z,.16,.12,17,dim(pale,.8),2);}
   // Service hut and steps on the roof level.
   box(x-13.2,base+1.3,z-13,3.4,2.6,3.6,metal);box(x-11.45,base+1.1,z-13,.08,1.9,1.1,gold,2);
   box(x+12.9,base+2.7,z+12.9,.22,5.4,.22,rim);box(x+12.9,base+5.6,z+12.9,.4,.4,.4,red,6);
   const k=top.position.length/3;for(const [a,b] of [[-1,1],[1,1],[1,-1],[-1,-1]]){top.position.push(x+a*h,y,z+b*h);top.uv.push(a*h,-b*h);top.plan.push(id,0,0);}
   top.index.push(k,k+1,k+2,k,k+2,k+3);
 }
 { // Observatory floor in the same material.
   const {x,z,deck,r}=tower,n=56,k=top.position.length/3;
   for(let i=0;i<=n;i++){const a=i/n*Math.PI*2;for(const q of [4,r-.3]){top.position.push(x+Math.sin(a)*q,deck,z+Math.cos(a)*q);top.uv.push(Math.sin(a)*q,-Math.cos(a)*q);top.plan.push(9,1,0);}if(i){const e=k+i*2;top.index.push(e-2,e-1,e,e,e-1,e+1);}}
 }
 const g=new T.BufferGeometry();for(const [key,n] of [['position',3],['uv',2],['plan',3]])g.setAttribute(key,new T.Float32BufferAttribute(top[key],n));g.setIndex(top.index);g.computeBoundingSphere();
 const floor=new T.Mesh(g,padMaterial);floor.name='Helipads · wet';scene.add(floor);
 const frames=batch(scene,list,solid);frames.name='Helipads · frames';
 return {floor,frames};
}
function tickers(scene,tick,signs){
 const position=[],uv=[],tape=[],index=[];
 const quad=(a,b,h,s0,s1,row,span,speed)=>{const k=position.length/3;position.push(...a,...b,b[0],b[1]+h,b[2],a[0],a[1]+h,a[2]);uv.push(s0,0,s1,0,s1,1,s0,1);for(let i=0;i<4;i++)tape.push(row,span,speed);index.push(k,k+1,k+2,k,k+2,k+3);};
 for(const s of signs){const l=Math.hypot(s.to[0]-s.at[0],s.to[2]-s.at[2]);quad(s.at,s.to,s.h,0,l,s.row,s.h*16,1.9);}
 const {x,z,deck,r}=tower,n=64,q=r+.1;
 for(let i=0;i<n;i++){const a=-i/n*Math.PI*2,b=-(i+1)/n*Math.PI*2,p=t=>[x+Math.sin(t)*q*-1,deck-1.52,z+Math.cos(t)*q];const u=v=>v/n*Math.PI*2*q;quad(p(a),p(b),1.24,-u(i),-u(i+1),0,u(n)/6,-1.6);}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(position,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('tape',new T.Float32BufferAttribute(tape,3));g.setIndex(index);g.computeBoundingSphere();
 const m=new T.Mesh(g,tickerMaterial(tick,tickerTexture()));m.name='LED tickers';scene.add(m);return m;
}
export function createSkyline(scene,{material,solid,poster,ground,tick,signs}){
 const road=skyway(scene,solid,ground.deck),groups=[],boards=[];
 const group=(name,fill,reach=330)=>{
   const bits=[],extra=[];fill(bits,extra);
   if(bits.length){const m=batch(scene,bits,material);m.name=name;groups.push({m,reach});}
   if(extra.length){const m=new T.Mesh(merge([],extra),solid);m.name=name+' · turned';m.geometry.computeBoundingSphere();scene.add(m);groups.push({m,reach});}
 };
 // Split the long road furniture by quarter so the frustum can drop it.
 for(const sx of [-1,1])for(const sz of [-1,1])group('Skyway · furniture',bits=>{for(const b of road.bits)if((b[0]>=0?1:-1)===sx&&(b[2]>=0?1:-1)===sz)bits.push(b);},400);
 group('Mir Tower',(b,e)=>towerParts(b,e,boards),900);
 group('Spaceport',(b,e)=>spaceport(b,boards,e,signs),360);
 let tree;group('Glass garden',(b,e)=>{tree=gardenParts(scene,b,e,tick);},240);
 group('Harbour',(b,e)=>harborParts(b,boards,e),260);
 group('Night market',b=>marketParts(b,boards),240);
 for(const [i,t] of arcades.entries())for(let k=0;k<5;k++)for(const s of [-1,1]){
   const o=pointAt(t,3.3+k*6.35,s*(t.half+.18));rect(boards,o.x,2.72,o.z,5.4,2.7,1,[1.55,1.55,1.55],64+(k*3+i*5+(s>0?2:9))%16,s*Math.PI/2);
 }
 road.glass(glassMaterial(tick));tickers(scene,tick,signs);const pad=helipads(scene,solid,ground.pad);
 const screens=batch(scene,boards,poster,true);screens.name='District screens';
 // Moving parts: the lift platform and the harbour trolley.
 const plate=new T.Mesh(merge([],[turned([[0,-.24],[1.2,-.22,iron],[lift.r-.06,-.1,metal],[lift.r-.04,.01,dim(mint,.3),2],[lift.r-.12,.03,rim],[0,.03,metal]],30)]),solid);plate.position.set(lift.x,.01,lift.z);plate.name='Tower lift';scene.add(plate);
 const shaft=new T.Mesh(new T.CylinderGeometry(lift.r,lift.r,tower.deck,24,1,true).translate(0,tower.deck/2,0),new T.ShaderMaterial({...additive,side:T.DoubleSide,uniforms:{tick,on:{value:0}},
   vertexShader:'varying vec3 n,v,p;void main(){p=position;vec4 mv=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=mv.xyz;gl_Position=projectionMatrix*mv;}',
   fragmentShader:'uniform float tick,on;varying vec3 n,v,p;void main(){float rim=pow(max(0.,1.-abs(dot(normalize(n),normalize(v)))),2.);float run=exp(-fract(p.y*.06-tick*.7)*6.);gl_FragColor=vec4(vec3(.02,.9,.55)*(rim*(.05+.1*on)+run*rim*(.09+.22*on))*exp(-length(v)*.004),1.);}'}));
 shaft.position.set(lift.x,0,lift.z);shaft.name='Lift shaft';shaft.renderOrder=4;scene.add(shaft);
 const load=[],cable=[];
 rect(load,0,1.1,0,4.4,1.5,18.2,metal);rect(load,0,.2,0,4,.12,2.4,aqua,5);rect(load,1.6,-.6,3.4,1.6,2.1,1.9,[.2,.5,.62],3);
 for(const s of [-1,1])for(const t of [-1,1])rect(cable,s*3,-.5,t*.9,.07,1,.07,rim);
 const box=[];rect(box,0,-1.5,0,12.2,2.6,2.5,[.3,.15,.02]);rect(box,0,-.12,0,12.4,.24,2.7,gold,2);for(let k=-5;k<=5;k++)for(const s of [-1,1])rect(box,k*1.1,-1.5,s*1.27,.36,2.3,.07,[.19,.09,.01]);
 const rig=new T.Group(),trolley=new T.Mesh(merge(load),solid),lines=new T.Mesh(merge(cable),solid),cargo=new T.Mesh(merge(box),solid);rig.add(trolley,lines,cargo);rig.position.set(crane.x,crane.top+1.6,crane.z);rig.name='Harbour trolley';scene.add(rig);
 const wet=[road.deck,pad.floor],raised=[road.low,pad.frames],dish=scene.getObjectByName('Mir Tower · turned');
 return {group:groups,screens,update(w,camera,t){
   const c=camera.position;
   for(const o of groups){const s=o.m.boundingSphere||o.m.geometry.boundingSphere;o.range=Math.hypot(s.center.x-c.x,s.center.z-c.z)-s.radius;o.m.visible=o.range<o.reach;}
   tree.visible=Math.hypot(garden.x-c.x,garden.z-c.z)<230;
   const ride=w.ride;plate.position.y=ride?w.h+.01:c.y>60&&Math.hypot(c.x-lift.x,c.z-lift.z)<60?tower.deck+.01:.015;
   shaft.material.uniforms.on.value=ride?1:0;shaft.visible=Math.hypot(c.x-lift.x,c.z-lift.z)<260;
   const cycle=t*.05,u=Math.sin(cycle*2)*.5+.5,down=Math.pow(Math.max(0,Math.cos(cycle*4)),6),drop=5+15.5*down;
   rig.position.x=crane.x-22+44*u*u*(3-2*u);lines.scale.y=drop;cargo.position.y=-drop;
 },
 // Wet surfaces sample the mirror, so they never render into it. Seen from
 // below, the slab would also hide its own reflection.
 mirror(on,level){for(const o of groups)o.m.visible=o.range<(on&&o.reach<900?Math.min(130,o.reach):o.reach);for(const m of wet)m.visible=!on;for(const m of raised)m.visible=!on||level<.05;if(on&&level>100)dish.visible=false;}};
}
