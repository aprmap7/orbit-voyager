import {Vector3} from './vendor/three.module.min.js';
import {epoch} from './epoch.js';
export const AU=149597870.7,C=299792.458;
const DEG=Math.PI/180,TAU=Math.PI*2,DAY=86400;
// For display use mean sidereal periods, independently of the instantaneous
// Keplerian mean motion at the reference epoch.
const periods={moon:27.32166,phobos:.3187,deimos:1.2625,io:1.769137786,europa:3.551181041,
 ganymede:7.15455296,callisto:16.6890184,titan:15.945448,enceladus:1.370218,mimas:.942422,
 titania:8.705869,oberon:13.463237,triton:5.8792};
const landmarks={belt:[2.7,12],kuiper:[43,307]};
const catalog = [
  ['sun','태양','Sun',695700,7.25,0,25.38,'핵융합으로 빛과 열을 내는 태양계의 중심별입니다.'],
  ['mercury','수성','Mercury',2439.4,.034,.2408467,58.6462,'태양에 가장 가까워 88일 만에 한 바퀴 돕니다.'],
  ['venus','금성','Venus',6051.8,177.36,.61519726,-243.018,'두꺼운 대기가 열을 가둬 표면이 수성보다 뜨겁습니다.'],
  ['earth','지구','Earth',6371.0084,23.44,1.0000174,.99726968,'표면의 약 71%를 바다가 덮고 있습니다.'],
  ['moon','달','Moon',1737.4,6.68,0,0,'자전과 공전 주기가 같아 지구에 늘 같은 면을 보입니다.'],
  ['mars','화성','Mars',3389.5,25.19,1.8808476,1.02595676,'흙에 섞인 산화철 때문에 붉게 보입니다.'],
  ['phobos','포보스','Phobos',11.08,0,0,0,'화성의 자전보다 빠르게 돌며 표면에 큰 충돌구가 있습니다.'],
  ['deimos','데이모스','Deimos',6.2,0,0,0,'미세한 먼지로 덮인 화성의 바깥쪽 위성입니다.'],
  ['belt','소행성대','Asteroid Belt',0,0,0,0,'화성과 목성 사이에 소행성이 모여 있는 띠입니다.'],
  ['jupiter','목성','Jupiter',69911,3.13,11.862615,.41354,'태양계에서 가장 큰 행성으로 거대한 폭풍이 돕니다.'],
  ['io','이오','Io',1821.49,0,0,0,'목성의 조석력이 내부를 가열해 화산이 활발합니다.'],
  ['europa','유로파','Europa',1560.8,0,0,0,'얼음 지각 아래에 소금물 바다가 있는 것으로 보입니다.'],
  ['ganymede','가니메데','Ganymede',2631.2,0,0,0,'수성보다 큰 태양계 최대의 위성입니다.'],
  ['callisto','칼리스토','Callisto',2410.3,0,0,0,'오래된 얼음 표면에 충돌구가 빽빽합니다.'],
  ['saturn','토성','Saturn',58232,26.73,29.447498,.44401,'크고 작은 얼음 조각들이 밝은 고리를 이룹니다.'],
  ['titan','타이탄','Titan',2574.76,0,0,0,'두꺼운 질소 대기 아래 액체 메탄과 에테인의 호수가 있습니다.'],
  ['enceladus','엔셀라두스','Enceladus',252.1,0,0,0,'남극 얼음 틈에서 수증기와 얼음 입자를 분출합니다.'],
  ['mimas','미마스','Mimas',198.2,0,0,0,'거대한 허셜 충돌구가 있는 토성의 얼음 위성입니다.'],
  ['uranus','천왕성','Uranus',25362,97.77,84.016846,-.71833,'자전축이 약 98도 기울어 옆으로 누워 돕니다.'],
  ['titania','티타니아','Titania',788.9,0,0,0,'천왕성의 가장 큰 위성으로 깊은 협곡이 이어집니다.'],
  ['oberon','오베론','Oberon',761.4,0,0,0,'오래된 얼음 지각 곳곳에 어두운 충돌구가 남아 있습니다.'],
  ['neptune','해왕성','Neptune',24622,28.32,164.79132,.67125,'태양계 행성 중 가장 빠른 바람이 붑니다.'],
  ['triton','트리톤','Triton',1352.6,0,0,0,'해왕성의 자전과 반대 방향으로 공전하는 얼음 위성입니다.'],
  ['kuiper','카이퍼 벨트','Kuiper Belt',0,0,0,0,'해왕성 너머에 얼음 천체들이 넓게 퍼져 있습니다.']
];

// ICRF pole direction near the epoch, converted to X, Z, -Y ecliptic world
// axes. Use the IAU pole azimuth with the body's tabulated obliquity.
const poles={sun:[286.13,63.87],mercury:[281.001,61.414],venus:[272.76,67.16],earth:[-.173,89.85],
 mars:[317.65,52.87],jupiter:[268.055,64.496],saturn:[40.579,83.536],uranus:[257.311,-15.175],neptune:[299.36,43.46]};
function spinAxis(b){
  if(!poles[b.id])return b.orbitNormal.clone();
  const [ra,dec]=poles[b.id].map(x=>x*DEG),ob=23.43928*DEG;
  const x=Math.cos(ra)*Math.cos(dec),y=Math.sin(ra)*Math.cos(dec),z=Math.sin(dec);
  const pole=new Vector3(x,z*Math.cos(ob)-y*Math.sin(ob),-y*Math.cos(ob)-z*Math.sin(ob));
  if(b.rotationDays<0)pole.negate();
  const n=b.orbitNormal;
  return pole.addScaledVector(n,-pole.dot(n)).normalize().multiplyScalar(Math.sin(b.tilt*DEG)).addScaledVector(n,Math.cos(b.tilt*DEG)).normalize();
}

function axis(out,x,y,z){out.set(x,z,-y);}
function orient(body, inclination, node, periapsis) {
  const c = Math.cos(node*DEG), s = Math.sin(node*DEG);
  const ci = Math.cos(inclination*DEG), si = Math.sin(inclination*DEG);
  const cp = Math.cos(periapsis*DEG), sp = Math.sin(periapsis*DEG);
  axis(body._p,c*cp-s*sp*ci, s*cp+c*sp*ci, sp*si);
  axis(body._q,-c*sp-s*cp*ci,-s*sp+c*cp*ci,cp*si);
  body.orbitNormal.crossVectors(body._p,body._q);
  body._b = body.a*Math.sqrt(1-body.e*body.e);
}

function eccentricAnomaly(mean, e) {
  const m = mean % TAU;
  let u = m + e*Math.sin(m);
  for (let j=0;j<6;j++) {
    const delta = (u-e*Math.sin(u)-m)/(1-e*Math.cos(u));
    u -= delta;
    if (Math.abs(delta)<1e-14) break;
  }
  return u<0 ? u+TAU : u;
}

function localPoint(body, angle, out) {
  return out.copy(body._p).multiplyScalar(body.a*(Math.cos(angle)-body.e))
    .addScaledVector(body._q,body._b*Math.sin(angle));
}


export function createSystem(){
  const bodies=catalog.map(([id,name,en,radius,tilt,years,spin,summary])=>{
    const marker=landmarks[id];
    const a0=marker&&marker[0]*AU;
    const [parent,gm,a,e,inc,om,w,M,n]=epoch[id]||['sun',0,a0,0,0,0,0,marker[1],Math.sqrt(epoch.sun[1]/a0**3)/DEG];
    const period=periods[id]||(marker?360/n/DAY:years*365.25);
    const b={id,name,en,radius,tilt,summary,parent,gm,a,e,inc,period,rotationDays:spin||period,position:new Vector3(),
      velocity:new Vector3(),orbitNormal:new Vector3(),_p:new Vector3(),_q:new Vector3(),angle:0,M:M*DEG,n:n*DEG};
    orient(b,inc,om,w);
    b.pole=spinAxis(b);return b;
  });
  const byId=Object.fromEntries(bodies.map(b=>[b.id,b]));
  function orbitPoint(b,angle,out=new Vector3()){
    if(!b.parent)return out.set(0,0,0);
    return localPoint(b,angle,out).add(byId[b.parent].position);
  }
  // All elements are geometric and relative to the actual parent center.
  // Parent-first evaluation also propagates parent velocity to the moons.
  function update(seconds=0){
    for(const b of bodies){
      if(!b.parent)continue;
      const E=b.angle=eccentricAnomaly(b.M+b.n*seconds,b.e);
      const edot=b.n/(1-b.e*Math.cos(E));
      orbitPoint(b,E,b.position);
      b.velocity.copy(b._p).multiplyScalar(-b.a*Math.sin(E)*edot)
        .addScaledVector(b._q,b._b*Math.cos(E)*edot).add(byId[b.parent].velocity);
    }
  }
  update();
  return {bodies,byId,update,orbitPoint};
}
