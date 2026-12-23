import {strict as assert} from 'node:assert';
import {Flight,LENGTH,CRUISE,MAX_SPEED} from '../dist/flight.js';
import {route,LAST,solarDistance} from '../dist/route.js';

const events=[];
const record=(event,value)=>events.push([event,value]);
const neutral={x:0,y:0,boost:false,fire:false};
const game=new Flight(record);
const step=(dt,controls=neutral)=>{
  const n=Math.ceil(dt*120);
  for(let i=0;i<n&&!game.done;i++)game.update(dt/n,controls);
};
game.reset('arcade',0);
const first=JSON.stringify(game.targets);
game.reset('arcade',0);
assert.equal(JSON.stringify(game.targets),first);
step((game.markers[1].d+1)/CRUISE);
assert.equal(game.collected,2);
assert.equal(game.score,300);
assert.equal(game.combo,2);
step(2);
assert.equal(game.shield,75);
assert.equal(game.combo,0);
step(165);
assert.equal(game.done,true);
assert.deepEqual(events.at(-1),['end',false]);
console.log('PASS  scoring, combo reset, collision damage, shield depletion');

game.reset('free',0);
events.length=0;
step(280);
assert.equal(game.sector,LAST);
assert.equal(game.shield,100);
assert.equal(game.score,0);
assert(game.dist>=LENGTH);
assert.deepEqual(events.filter(e=>e[0]==='sector').map(e=>e[1]),route.slice(1).map((_,i)=>i+1));
assert.equal(events.filter(e=>e[0]==='edge').length,1);
let au=0;
for(let i=0;i<route.length;i++)for(let s=0;s<=100;s++){
  const d=solarDistance(i,s/100);assert(d+1e-7>=au);au=d;
}
assert.equal(au,120);
assert.deepEqual(events.at(-1),['end',true]);
console.log('PASS  free flight, 11 encounters, monotonic solar distances, damage immunity, final warp');

game.reset('arcade',0);
const controls={...neutral,fire:true};
step(7.1,controls);
assert.equal(game.shield,100);
assert(game.eliminated>0);
assert(game.score>=375);
step(1,{...neutral,x:1,y:-1,boost:true});
assert(game.x>0&&game.y<0&&game.roll<0&&game.pitch<0);
assert(game.fuel<100&&game.speed>CRUISE&&game.speed<=MAX_SPEED);
const residual=game.x;
step(.07);
assert(game.x>residual);
step(3);
assert(game.fuel===100&&Math.abs(game.roll)<.001);
console.log('PASS  laser hits, banking, steering inertia, boost recovery');

for(const fps of [30,60,120,144]){
  events.length=0;
  game.reset('arcade',0);
  const controls={...neutral,boost:true,fire:true};
  for(let f=0;f<fps*140&&!game.done;f++)step(1/fps,controls);
  assert.deepEqual(events.at(-1),['end',true]);
  assert(game.eliminated>=20&&game.collected>=10);
  assert(game.time>=120&&game.time<140);
  console.log('PASS  full arcade run at '+fps+' Hz, '+game.time.toFixed(2)+' s, '+game.score+' points');
}
