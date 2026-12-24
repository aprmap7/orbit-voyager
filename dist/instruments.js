import {AU,C} from './ephemeris.js';
import {zoneOf} from './navigation.js';
import {route} from './route.js';
import {canEnter,hasAir,pressureAt,pressureText} from './atmosphere.js';
import {district,canLand} from './surface.js';
import {roadName} from './skyway.js';
import {spots,penalty} from './tour.js';
const $=id=>document.getElementById(id);
const set=(id,s)=>{const e=$(id);if(e.textContent!==s)e.textContent=s;};
const fmt=new Intl.NumberFormat('en-US',{maximumFractionDigits:0});
const km=x=>fmt.format(x)+' km';
const au=x=>(x/AU).toFixed(x<.001*AU?7:x<AU*.1?5:4)+' AU';
const clock=x=>x>=730?(x/365.25).toFixed(2)+'년':x.toFixed(x<10?3:2)+'일';
const factor=x=>x===0?'0 c':x<.000001?'<0.000001 c':(x>=1000?fmt.format(x):x.toFixed(x<.001?6:x<1?4:2))+' c';
const flags={manual:'수동 비행',coast:'관성 비행',orbit:'공전',safe:'근접 감속',hold:'상대 위치 유지',align:'방향 정렬',warp:'자동 워프',approach:'접근 · 감속',cross:'고리 통과 중',brake:'감속'};
function features(b){
  return b.radius?'지름 '+km(b.radius*2)+(b.period?'　공전 '+clock(b.period):'　태양계 중심'):'탐사 지점　'+(b.a/AU).toFixed(1)+' AU';
}
const seconds=x=>x.toFixed(1)+'초';
// Guide arrow, course timer and photo frame. All state comes from the tour.
function drawTour(w,walk,car){
  const t=w.tour,run=t.run,aim=walk?t.aim:null,done=t.last&&w.clock-t.last.at<6?t.last:null;
  $('guide').hidden=!aim||!!run;
  if(aim&&!run){
    const dx=aim.x-w.x,dz=aim.z-w.z,dy=aim.y-w.h-1.7,flat=Math.hypot(dx,dz);
    set('guideName',aim.name);set('guideFar',Math.round(Math.hypot(flat,dy))+' m'+(dy>14&&flat<220?' ↑':dy<-14&&flat<220?' ↓':''));
    $('guideArrow').style.transform='rotate('+(-Math.atan2(Math.sin(Math.atan2(-dx,-dz)-w.yaw),Math.cos(Math.atan2(-dx,-dz)-w.yaw))).toFixed(3)+'rad)';
  }
  $('courseHud').hidden=!walk||!run&&!done;document.body.classList.toggle('race',walk&&!!(run||done));
  if(run){
    const best=t.records[run.course.id];
    set('courseName',run.course.name);set('courseTime',(run.time+run.missed*penalty).toFixed(1));
    set('courseRing',run.next+' / '+run.course.gates.length);
    set('courseBest',run.missed?'놓친 링 '+run.missed+'개 · +'+run.missed*penalty+'초':best?'최고 '+seconds(best):'골드 '+seconds(run.course.par[0]));
  }else if(done){
    set('courseName',done.course.name);set('courseTime',done.time.toFixed(2));set('courseRing',done.medal);
    set('courseBest',done.record?'신기록':'최고 '+seconds(done.best));
  }
  $('courseHud').classList.toggle('fly',(run||done)?.course.kind==='fly');$('courseHud').classList.toggle('done',!run&&!!done);
  const s=t.spot&&!t.seen.has(t.spot.id)&&!run?t.spot:null;
  $('spotFrame').hidden=!walk||!s||!s.look&&!s.view||!!car&&w.speed>14||!!w.ride;
  if(s)set('spotName',s.hint||'포토 스팟 · '+s.name);
}
export function drawInstruments(n){
  const w=n.city,walk=w?.stage==='street',car=w?.driving,touch=document.documentElement.classList.contains('touch');
  document.body.classList.toggle('driving',!!car);
  $('driveHud').hidden=!car;
  const beside=walk&&!car&&w.nearCar&&Math.abs(w.h-w.nearCar.y)<1.2,lift=walk&&!car&&w.nearLift()&&!(beside&&w.distance<=4.12);
  $('seatBtn').hidden=!walk||!!w.transfer||!!w.ride||(!car&&!lift&&!(beside&&w.distance<=4.12));
  set('seatText',car?'하차':lift?'승강기':'탑승');
  document.body.classList.toggle('city',!!w);
  document.body.classList.toggle('walking',walk);if(!w)document.body.classList.remove('race');
  $('streetHud').hidden=!w;
  $('landBtn').hidden=w?!walk||!!car||!!w.ride:!canLand(n);
  set('landText',w?'이륙':'착륙');
  set('boostLabel',car?'가속':w?.hover?'상승':w?'점프':'부스터');set('brakeLabel',car?'제동':w?'하강':'감속');
  $('boostBtn').ariaLabel=car?'가속':w?'점프 또는 길게 눌러 호버':'부스터 워프';
  $('brakeBtn').ariaLabel=car?'제동':w?'하강':'감속 브레이크';
  $('streetPhoto').hidden=!walk;
  if(w){
    $('arrivalCity').hidden=walk;drawTour(w,walk,car);
    if(walk){
      $('cameraBtn').ariaLabel=w.third?'도시 1인칭으로 전환':'도시 3인칭으로 전환';
      $('cameraBtn').title=$('cameraBtn').ariaLabel+' (V)';
      $('cameraBtn').setAttribute('aria-pressed',String(w.third));
      set('streetView',car?'운전':w.third?'3인칭':'1인칭');
      const angle=(Math.round(-w.yaw*180/Math.PI)%360+360)%360;
      set('heading',['N','NE','E','SE','S','SW','W','NW'][Math.round(angle/45)%8]+'  '+String(angle).padStart(3,'0')+'°');
      const place=roadName(w.x,w.z,w.h),pad=w.onPad();
      set('district',place||district(w.x,w.z,w.h));
      set('walkState',w.ride?'승강기':w.grounded?w.run>.52?'달리기':'도보':w.hover?w.surge>.25?'부스트':'비행':w.vy<0?'하강':'점프');
      set('walkValues',w.h.toFixed(1)+' m　'+w.speed.toFixed(1)+' m/s');
      const near=beside&&w.distance<15;
      $('walkHint').hidden=!!car||!!w.ride||!!w.tour.run||w.time>11&&!near&&!lift&&!pad;
      let hint=touch?'스틱 이동　·　점프 두 번으로 비행　·　터보':'WASD 이동　·　V 시점　·　Space 두 번으로 비행　·　Shift 부스트';
      if(lift)hint=(touch?'승강기 버튼':'F 승강기')+'　·　'+(w.h<1?'전망대까지 134 m':'지상으로');
      else if(pad&&!w.hover)hint='헬리패드 '+String(pad).padStart(2,'0')+'　·　'+(touch?'이륙 버튼으로 기체 호출':'L 기체 호출');
      else if(w.hover)hint=touch?'상승 / 하강　·　터보로 고속 비행':'Space 상승　·　C / Ctrl 하강　·　Shift 부스트';
      else if(near)hint=w.nearCar.name+'　·　'+w.distance.toFixed(1)+' m　'+(w.distance<=4.12?(touch?'탑승 버튼':'F 탑승'):(touch?'차 옆에서 탑승':'4 m 이내에서 F 탑승　·　V 시점'));
      set('walkHint',hint);
      if(car){
        set('carName',car.name);
        set('gear',car.vx*Math.sin(car.yaw)+car.vz*Math.cos(car.yaw)>.4?'R':car.speed<.35?'P':'D');
        set('carSpeed',String(Math.round(car.speed*3.6)).padStart(3,'0'));
        set('turboState',car.stop>.54?'BRAKE':Math.abs(car.slip)>.18?'DRIFT':car.power>.28?'TURBO':'CRUISE');
        $('driveHud').classList.toggle('fast',car.power>.28);
        $('rpm').style.transform='scaleX('+Math.min(1,car.speed/55)+')';
      }
    }else{
      const takeoff=w.stage==='takeoff';
      const label=w.q<1.32?(takeoff?'기체 호출 중':'미르시티 도착'):w.q<2.82?(takeoff?'탐사원 탑승 중':'탐사원 하선 중'):w.q<5.65?(takeoff?'도시 상공으로 상승':'미르시티로 하강'):(takeoff?'구름층으로 상승':'구름층 통과 중');
      set('liftState',label+'　'+fmt.format(w.height)+' m');
      $('liftBar').style.transform='scaleX('+w.phase+')';
    }
    return;
  }
  const b=n.near,t=n.target;
  const a=n.air,low=!n.plan&&n.local&&hasAir(b)&&n.clearance<b.radius*.15;
  set('goalName',a?b.name:t.name);set('phase',a?a.label:flags[n.phase]+(n.dynamics.orbit?' ×'+n.dynamics.rate:''));
  const height=a?a.h:n.clearance;
  set('goalAU',a||low?'고도 '+(Math.abs(height)<1000?height.toFixed(1):fmt.format(height))+' km':au(n.range));
  set('goalKm',a?a.density+' · '+pressureText(a.pressure):low?'기압 '+pressureText(pressureAt(b,n.clearance)):km(n.range));
  $('warningAir').hidden=!a?.warning;
  $('airBtn').hidden=!a&&!canEnter(n);
  $('airBtn').disabled=!!a?.exiting;
  set('airText',a?a.exiting?'상승 중':'우주 복귀':'대기 진입');
  $('instruments').classList.toggle('inAir',!!a);
  set('kmSpeed',n.speed<10?n.speed.toFixed(1):fmt.format(n.speed));
  set('multiple',factor(n.speed/C));set('sunAU',au(n.solar));set('sunKm',km(n.solar));
  $('powerStrip').style.setProperty('--speed',Math.min(100,Math.log10(n.speed+1)*10.7)+'%');
  $('leg').style.transform='scaleX('+(a?Math.max(.02,Math.min(1,(a.top-a.h)/(a.top-a.floor))):n.plan?n.progress:n.local&&n.target===n.near?1:0)+')';
  $('instruments').style.setProperty('--zone',route[zoneOf(t)].color);
  set('bodyName',b.name);set('bodyEnglish',n.local?b.en.toUpperCase():'최근접 천체');
  set('bodyFacts',features(b));set('bodyNote',b.summary);
  // A narrow display needs more space to frame the rings. Use the arrival
  // state as well as distance so every viewing station offers the crossing.
  $('ringBtn').hidden=!!a||!!n.plan||!n.local||!['saturn','uranus'].includes(b.id)||(n.anchor!==b&&n.clearance>b.radius*24);
  set('goText',n.plan||a?.returnTo?'워프 중단':'목표 선택');
  $('goBtn').classList.toggle('cancel',!!n.plan||!!a?.returnTo);
  $('orbitBtn').setAttribute('aria-pressed',String(n.orbits));
}
export function drawBeacon(n,point){
  const pin=$('beacon');
  pin.hidden=!!n.city||!point.visible||n.phase==='hold'||n.range<Math.max(n.target.radius*24,900);
  if(!pin.hidden){
    pin.style.left=point.x+'px';pin.style.top=point.y+'px';
    pin.lastElementChild.textContent=n.target.name;
  }
}
export function fillNavigation(n,go,journal){
  const list=$('destList');list.replaceChildren();
  for(const b of n.bodies){
    const btn=document.createElement('button'),r=route[zoneOf(b)],moon=b.parent&&b.parent!=='sun';
    btn.type='button';btn.dataset.id=b.id;btn.className=moon?'moon':'';
    btn.style.setProperty('--body',moon?'#cfced0':r.color);
    const d=b.position.distanceTo(n.position);
    btn.innerHTML='<i></i><span><b>'+b.name+'</b><small>'+(d<.05*AU?km(d):au(d))+'</small></span>';
    btn.title=b.en+' · '+b.summary;
    if(journal?.photos(b).length)btn.classList.add('stamped');
    btn.setAttribute('aria-current',String(n.near===b&&n.local));
    btn.onclick=()=>go(b);
    list.append(btn);
  }
}
export function fillInfo(n){
  const b=n.near;
  const stats=[['중심까지 거리',km(n.position.distanceTo(b.position))],['태양까지 거리',au(b.position.length())]];
  if(b.radius>0)stats.push(['평균 지름',km(b.radius*2)],[n.air?.giant?'고도 · 1 bar 기준':'표면 고도',km(n.clearance)]);
  if(n.air)stats.push(['대기 상태',n.air.label],['추정 기압',pressureText(n.air.pressure)]);
  if(b.period&&b.radius)stats.push([n.byId[b.parent].name+' 공전주기',clock(b.period)]);
  if(b.rotationDays)stats.push(['자전주기',clock(Math.abs(b.rotationDays))]);
  if(b.gm&&b.parent==='sun')stats.push(['자전축 기울기',b.tilt+'°']);
  if(b.gm&&b.parent&&b.parent!=='sun')stats.push(['모행성',n.byId[b.parent].name]);
  if(b.gm&&n.local)stats.push(['현재 중력 가속도',(b.gm/(n.clearance+b.radius)**2*1000).toPrecision(3)+' m/s²']);
  $('bodyInfo').innerHTML='<p class="notes">'+b.summary+'</p>'+stats.map(([label,value])=>'<div class="row"><span>'+label+'</span><b>'+value+'</b></div>').join('');
}

// Marker over the guided place or the next ring, projected by the renderer.
export function drawWaypoint(n,point){
  const pin=$('waypoint'),aim=n.city?.stage==='street'?n.city.tour.aim:null;
  pin.hidden=!aim||!point?.visible||!point.aim;
  if(pin.hidden)return;
  pin.classList.toggle('gate',aim.kind==='gate');
  pin.style.left=point.x+'px';pin.style.top=point.y+'px';
  const text=aim.kind==='gate'?Math.round(point.far)+' m':aim.name;
  if(pin.lastElementChild.textContent!==text)pin.lastElementChild.textContent=text;
}
export const spotTotal=spots.length;
