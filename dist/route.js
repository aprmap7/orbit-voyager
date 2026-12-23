// Nominal heliocentric distances in AU. Flight time and object sizes are
// compressed independently so every encounter gets a playable flyby.
export const route=[
  ['태양','SOLAR CORONA','태양 코로나 출발',.006,'#ff9446',24],
  ['수성','MERCURY','수성 근접 비행',.39,'#c7b3a5',9],
  ['금성','VENUS','금성 구름층 상공',.72,'#f6c168',15],
  ['지구와 달','EARTH & MOON','지구와 달 사이',1,'#55bfff',16],
  ['화성','MARS','화성 궤도 진입',1.52,'#f37954',12],
  ['소행성대','ASTEROID BELT','소행성대 횡단',2.7,'#ffa16b',17],
  ['목성','JUPITER','목성과 갈릴레이 위성',5.2,'#f1c293',26],
  ['토성','SATURN ORBIT','토성 고리 통과 중',9.58,'#ffe0a1',21],
  ['천왕성','URANUS','천왕성 극궤도',19.2,'#7aeadd',16],
  ['해왕성','NEPTUNE','해왕성 근접 비행',30.05,'#719dff',16],
  ['카이퍼 벨트','KUIPER BELT','카이퍼 벨트 횡단',42,'#98e2ff',18]
].map(([name,tag,status,au,color,size])=>({name,tag,status,au,color,size}));
export const LAST=route.length-1;
export const EDGE={name:'태양권 계면',tag:'HELIOPAUSE',status:'성간 워프 게이트',color:'#a9dfff'};
export const isEdge=(sector,p)=>sector===LAST&&p>=.62;
export function solarDistance(i,p){
  const a=route[i].au;
  const left=i?(a+route[i-1].au)*.5:a;
  const right=i===LAST?120:(a+route[i+1].au)*.5;
  const lerp=(lo,hi,u)=>lo+(hi-lo)*u*u*(3-2*u);
  if(i===LAST){
    if(p<.34)return lerp(left,a,p/.34);
    if(p<.62)return lerp(a,50,(p-.34)/.28);
    return lerp(50,120,(p-.62)/.38);
  }
  if(p<.40)return lerp(left,a,p/.40);
  if(p<.60)return a;
  return lerp(a,right,(p-.60)/.40);
}
