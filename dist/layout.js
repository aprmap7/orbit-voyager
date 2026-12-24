import {rng} from './random.js';

// Mir City in metres: +X east, +Y up, -Z north. Physics, the crowd and the
// renderer all read this one plan, so a wall is always where it is drawn.
// The last avenue, 280 m out, is a boulevard with buildings on both sides. The
// city ends at its far kerb.
export const block=56, reach=290.5, platform=18.5;
export const roads=[-280,-224,-168,-112,-56,0,56,112,168,224,280];
export const railLines=[-56,56], railHalf=336;
export const railPiers=[-290,-234,-178,-122,-66,-10,10,66,122,178,234,290];

// Open ground in the outer districts. Block centres listed here stay unbuilt.
export const port={x:0,z:-256,west:-102,east:102,north:-277.3,south:-235};
export const garden={x:252,z:-84,r:17,door:2.7,lintel:4.5};
export const harbor={x:56,z:256,west:14,east:98,north:236,south:275};
export const quay={west:-12,east:122.4,z:281.2};
export const market={x:-252,z:84};
export const tower={x:0,z:-112,deck:134,r:19.3,core:6.7,shaft:62};
export const lift={x:7.6,z:-92.6,r:1.6,top:tower.deck,name:'전망대 승강기'};
const lots=new Set();
for(const x of [-84,-28,28,84])for(const z of [-252,-308])lots.add(x+','+z);
for(const x of [28,84])for(const z of [252,308])lots.add(x+','+z);
lots.add(garden.x+','+garden.z).add(market.x+','+market.z);
export const isLot=(x,z)=>lots.has((Math.floor(x/block)+.5)*block+','+(Math.floor(z/block)+.5)*block);

export const blocks=[];
const roll=rng(513810);
for(let x=-4;x<4;x++)for(let z=-4;z<4;z++){
 const cx=(x+.5)*block,cz=(z+.5)*block;
 const height=42+Math.floor(roll()*28)*3;
 blocks.push({x:cx,z:cz,h:height,style:Math.floor(roll()*5),split:roll(),r:roll()});
}
// The original 64 blocks keep their seed. Two more rings close the horizon.
const outer=rng(90817);
for(let x=-6;x<6;x++)for(let z=-6;z<6;z++){
 if(x>=-4&&x<4&&z>=-4&&z<4)continue;
 const cx=(x+.5)*block,cz=(z+.5)*block,edge=Math.max(Math.abs(cx),Math.abs(cz))>280;
 const o={x:cx,z:cz,h:(edge?81:39)+Math.floor(outer()*(edge?27:22))*3,style:Math.floor(outer()*5),split:outer(),r:outer(),outer:true,edge};
 if(!lots.has(cx+','+cz))blocks.push(o);
}
export const roofOf=b=>b.h+5+b.split*12;

// Rooftop helipads replace the plant rooms on eight towers.
export const pads=[[-28,-28],[84,-84],[-84,84],[28,140],[-140,-28],[140,28],[-140,-252],[140,252]].map(([x,z],i)=>{
 const b=blocks.find(o=>o.x===x&&o.z===z),pad={id:i+1,x,z,y:b.h+5.6,r:11,name:'헬리패드 '+String(i+1).padStart(2,'0')};
 b.pad=pad;return pad;
});

const pile=rng(3377);
export const containers=[];
for(const [z,rows] of [[241.6,2],[268.4,2]])for(let r=0;r<rows;r++)for(const x of [21.4,34.8,79,92.2]){
 const stack=1+Math.floor(pile()*3.4);
 for(let k=0;k<stack;k++)containers.push({x:x+(pile()-.5)*.7,y:k*2.62,z:z+r*2.62,ink:Math.floor(pile()*6),lit:pile()});
}
export const crane={x:56,z:255.5,span:33,top:31,legs:[[25,247],[25,264],[87,247],[87,264]]};
export const stalls=[];
for(let i=0;i<4;i++)for(let j=0;j<3;j++)stalls.push({x:market.x-14.4+i*9.6,z:market.z-11.5+j*11.5,ink:(i+j*3)%5,turn:j%2?Math.PI:0});
export const liner={x:-82,z:-255,half:15.5};
export const rocket={x:82,z:-257,r:3.3,top:52};

// Boxes are [x, z, half x, half z, top, base]. A base above zero can be passed
// underneath. Building volumes include the walker's 0.34 m shoulder radius.
export function makeBarriers(pylons=[]){
 const list=[],box=(...a)=>list.push(a);
 for(const b of blocks){
   box(b.x,b.z,18.34,18.34,b.h+.72,0);
   if(b.pad){box(b.x,b.z,10.9,10.9,b.pad.y,0);continue;}
   const roof=roofOf(b);
   box(b.x,b.z,11.03,10.53,roof+.38,0);
   box(b.x-4,b.z-3,3.88,3.38,roof+8,0);
 }
 for(const z of railLines){
   box(0,z,railHalf,2.35,platform+.3,platform-1.9);
   for(const x of railPiers)box(x,z,.81,.9,platform-1.7,0);
 }
 for(const [x,z,y] of pylons)box(x,z,1.05,1.05,y,0);
 for(const sx of [-1,1])for(const sz of [-1,1])for(const [y0,y1] of [[0,20],[20,42],[42,tower.shaft+3]]){
   const at=legAt((y0+y1)/2);box(tower.x+sx*at,tower.z+sz*at,1.45,1.45,y1,y0);
 }
 for(const c of containers)box(c.x,c.z,6.44,1.62,c.y+2.62,c.y);
 for(const [x,z] of crane.legs)box(x,z,1.05,1.05,crane.top,0);
 for(const z of [247,264])box(crane.x,z,crane.span+2,1.3,crane.top+2.6,crane.top);
 for(const s of stalls)box(s.x,s.z,2.15,1.35,1.12,0);
 box(liner.x,liner.z,liner.half+.4,3.7,7,0);
 box(liner.x+3,liner.z,5.4,11.2,3.4,2.05);
 box(rocket.x,rocket.z,rocket.r+.5,rocket.r+.5,rocket.top,0);
 box(rocket.x+8.4,rocket.z,2.3,2.3,46,0);
 for(let x=-64;x<=64;x+=16)box(x,-267,.72,.72,13.4,0);
 box(0,-272.4,76,7.4,15.6,13.4);
 // Terminal: glass front and wings, the stepped halls above, the big screens.
 box(0,-292,100.6,15.4,16.6,0);box(0,-278.2,33,.7,32.6,16);
 for(let k=0;k<3;k++)box(0,-281-k*5.4,82-3*Math.abs(k-4),2.9,17.6+13*Math.sin((k+1)/10*Math.PI),0);
 // The quay wall. Beyond it lies open water.
 box((quay.west+quay.east)/2,quay.z+15,(quay.east-quay.west)/2,15,200,0);
 return list;
}
// Solid drums: [x, z, radius, top, base].
export const drums=[
 [tower.x,tower.z,tower.r,tower.deck,tower.deck-2.6],
 [tower.x,tower.z,tower.core,150,tower.deck-2.6],
 [tower.x,tower.z,6.9,tower.deck-2.6,tower.shaft],
 [lift.x,lift.z,1.9,lift.top,lift.top-.35],
 [garden.x,garden.z,3.2,1.25,0]
];
// The tower's legs stand at the back of the pavement, clear of the avenue.
export function legAt(y){const t=Math.min(1,Math.max(0,y/tower.shaft));return 11-4.7*t*t*(1.4-.4*t);}

const names=['해오름 광장','은하 시장','미르 중앙역','단우 항구','파동 거리','유리 정원'];
export const districts=names;
export function district(x,z,h=0){
 if(h>tower.deck-2&&Math.hypot(x-tower.x,z-tower.z)<tower.r+3)return '미르 타워 전망대';
 if(h>8)for(const p of pads)if(Math.abs(x-p.x)<p.r&&Math.abs(z-p.z)<p.r&&Math.abs(h-p.y)<2.5)return p.name;
 if(z<port.south+2&&Math.abs(x)<106)return '미르 우주항';
 if(Math.hypot(x-garden.x,z-garden.z)<26)return '유리 정원 돔';
 if(z>harbor.north-4&&x>10&&x<104)return '네온 항만';
 if(Math.max(Math.abs(x-market.x),Math.abs(z-market.z))<24)return '달빛 야시장';
 return names[Math.abs(Math.floor((x+28)/56)*3+Math.floor((28-z)/56))%names.length];
}
