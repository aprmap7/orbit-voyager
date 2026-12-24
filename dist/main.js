import {interact} from './garage.js';
import {createRenderer} from './renderer.js';
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
import {Soundscape} from './audio.js';
import {route} from './route.js';
import {Navigator,stops} from './navigation.js';
import {Journal} from './journal.js';
import {drawInstruments,drawBeacon,drawWaypoint,fillNavigation,fillInfo} from './instruments.js';
import {spots} from './tour.js';

const $=id=>document.getElementById(id);
const text=(id,value)=>{const el=$(id);if(el.textContent!==value)el.textContent=value;};
const read=(key,def)=>{try{return JSON.parse(localStorage.getItem('stardrift.'+key))??def;}catch{return def;}};
const write=(key,val)=>{try{localStorage.setItem('stardrift.'+key,JSON.stringify(val));}catch{}};
const sound=new Soundscape();
const keys=new Set();
const directions=new Set(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyW','KeyA','KeyS','KeyD']);
const arrowKeys=new Set(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown']);
const pan={x:0,y:0},aim={x:0,y:0};
const prefs={quality:'auto',sensitivity:10,touchSensitivity:10,useMouse:true,vibration:true,counter:false,muted:false,...read('options',{})};
let screen='menu',sector=3,preview=3,fp=false,mouse=false,wasBoost=false,hideHud=false;
let drag=null;
let message=0,elapsed=0,previous=0,lastHUD=0;
let dialog='',lastFocus=null,display,ready=false,dirty=true;
let contextLost=false,suspended=document.hidden;
const nav=new Navigator((type,b)=>{
  if(type==='land'||type==='depart'){message=0;sound.reentry(type==='depart');}
  if(type==='landed'||type==='liftoff'){clearInputs();sound.ui();if(type==='liftoff')setView(fp);}
  if(type==='landed')for(const s of spots)if(journal.hasSpot(s.id))nav.city.tour.seen.add(s.id);
  if(type==='blocked')note('머리 위가 트인 곳에서 이륙하세요.');
  if(type==='spot'&&!journal.hasSpot(b.id)){sound.ui();note('포토 스팟 · '+b.name);}
  if(type==='course')courseEvent(b);
  if(type==='warp')sound.warp(false);
  if(type==='arrive'||type==='crossed'){sound.arrival();note(b.name+(type==='crossed'?' 고리 통과':' 도착'));}
  if(type==='cancel')note('수동 비행');
  if(type==='entry'||type==='skim'){
    sound.reentry();
    note(type==='entry'?b.name+' 대기권 진입':'대기권 경계 · 대기 진입 가능','#ffc384');
  }
  if(type==='lift'){note('우주로 상승 중');sound.reentry(true);}
  if(type==='pressure')sound.pressureAlert();
  if(type==='clear')note('안전 고도 복귀');
  if(type==='space')note(b.name+' 대기권 이탈');
});
nav.orbits=read('orbits',false);nav.records=read('course',{});
export {sound,display,nav};
const canvas=$('space');
export const journal=new Journal(nav,canvas);
let surfacesReady=false,reopenPhoto=false;
const probe=nav.position.clone();
const hud=$('hud');
const steer={x:0,y:0,boost:false,brake:false};
const touch={x:0,y:0,stick:null,boostBtn:null,brakeBtn:null,turboBtn:null};
// A very short press can begin and end between animation frames.
const pulse={brakeBtn:false,boostBtn:false};
const touchIds=['stick','boostBtn','brakeBtn','turboBtn'];
const stickOrigin={x:0,y:0,reach:0,radius:0};
const touchDevice=navigator.maxTouchPoints>0||matchMedia('(any-pointer:coarse)').matches;
document.documentElement.classList.toggle('touch',touchDevice);

function setView(firstPerson){
  fp=firstPerson;
  $('cameraBtn').ariaLabel='시점 전환';$('cameraBtn').title='비행 시점 전환 (C)';
  $('cameraBtn').setAttribute('aria-pressed',String(fp));
}
function cameraView(){
  if(screen!=='play')return;
  if(nav.city){
    if(!nav.city.toggleView())return;
    drawInstruments(nav);note(nav.city.third?'탐사원 · 3인칭':'탐사원 · 1인칭');
  }else setView(!fp);
  sound.ui();
}
function resetTouch(id){
  const el=$(id),pointer=touch[id];
  touch[id]=null;
  el.classList.remove('held');
  if(pointer!==null&&el.hasPointerCapture(pointer))el.releasePointerCapture(pointer);
  if(id==='stick'){
    touch.x=touch.y=0;
    $('knob').style.transform='';
    el.style.removeProperty('left');el.style.removeProperty('top');el.style.removeProperty('bottom');
  }
}
function moveStick(e){
  if(e.pointerId!==touch.stick)return;
  const {reach,radius}=stickOrigin;
  const x=e.clientX-stickOrigin.x,y=e.clientY-stickOrigin.y;
  const d=Math.hypot(x,y),nx=x/(d||1),ny=y/(d||1);
  // Move the neutral point behind long swipes so reversing never requires
  // dragging all the way back to the original contact.
  if(d>reach){stickOrigin.x=e.clientX-nx*reach;stickOrigin.y=e.clientY-ny*reach;}
  const dead=Math.max(3,reach*.085);
  const magnitude=clamp((d-dead)/(reach-dead),0,1);
  const strength=magnitude*(.72+.28*magnitude);
  touch.x=nx*strength;touch.y=-ny*strength;
  const stick=$('stick'),offset=Math.min(d/reach,1)*radius*.63;
  stick.style.left=(clamp(stickOrigin.x,radius+2,innerWidth-radius-2)-radius)+'px';
  stick.style.top=(clamp(stickOrigin.y,radius+2,innerHeight-radius-2)-radius)+'px';
  $('knob').style.transform='translate3d('+nx*offset+'px,'+ny*offset+'px,0)';
}
function beginControl(id,e){
  if(screen!=='play'||suspended||e.button!==0||touch[id]!==null)return;
  e.preventDefault();
  const el=$(id);
  touch[id]=e.pointerId;
  if(id in pulse)pulse[id]=true;
  if(id==='boostBtn')nav.city?.pressLift();
  el.setPointerCapture(e.pointerId);el.classList.add('held');
  if(id==='stick'){
    mouse=false;
    stickOrigin.x=e.clientX;stickOrigin.y=e.clientY;
    stickOrigin.radius=el.offsetWidth/2;
    stickOrigin.reach=clamp(stickOrigin.radius*.73*(10/Number(prefs.touchSensitivity)),30,82);
    el.style.bottom='auto';
    moveStick(e);
  }
}
function bindTouch(){
  canvas.addEventListener('pointerdown',e=>{
    if(nav.city&&nav.city.stage!=='street')return;
    if(e.pointerType==='touch'&&e.clientX<=innerWidth*.5)beginControl('stick',e);
  });
  for(const id of touchIds){
    const el=$(id);
    el.addEventListener('pointerdown',e=>beginControl(id,e));
    for(const event of ['pointerup','pointercancel','lostpointercapture']){
      el.addEventListener(event,e=>{
        if(touch[id]===e.pointerId){
          if(event!=='pointerup'&&id in pulse)pulse[id]=false;
          resetTouch(id);
        }
      });
    }
    el.addEventListener('contextmenu',e=>e.preventDefault());
  }
  $('stick').addEventListener('pointermove',moveStick);
  // iOS Safari also produces native pinch gestures alongside pointer events.
  for(const type of ['gesturestart','gesturechange','gestureend','touchmove']){
    document.addEventListener(type,e=>{if(screen==='play'&&e.cancelable)e.preventDefault();},{passive:false});
  }
  $('cameraBtn').onclick=cameraView;
  window.addEventListener('orientationchange',clearInputs);
}

function showScreen(name){
  screen=name;document.body.dataset.screen=name;
  $('menu').hidden=name!=='menu';hud.hidden=name==='menu'||(hideHud&&name==='play');
  $('tools').hidden=(hideHud&&name==='play');
  clearInputs();dirty=true;
  if(name==='play')canvas.focus({preventScroll:true});
}
function clearInputs(){
  if(drag&&canvas.hasPointerCapture(drag.id))canvas.releasePointerCapture(drag.id);
  drag=null;
  keys.clear();mouse=false;wasBoost=false;aim.x=aim.y=0;
  pulse.brakeBtn=pulse.boostBtn=false;
  for(const id of touchIds)resetTouch(id);
  $('pilot').hidden=true;
}
// A viewer can move focus outside the game without hiding it. Only stop the
// simulation when it cannot be seen or rendered. Preserve any manual dialog.
function syncActivity(){
  const inactive=document.hidden||contextLost;
  if(inactive===suspended)return;
  suspended=inactive;
  clearInputs();
  previous=performance.now();sampleStart=0;frames=0;dirty=true;
  const ctx=sound.ctx;
  if(ctx&&ctx.state!=='closed'){
    (inactive?ctx.suspend():ctx.resume()).catch(()=>{});
  }
}
function recoverAudio(){
  // iOS sometimes requires a new gesture after an OS audio interruption.
  if(!suspended&&sound.ctx&&sound.ctx.state!=='running')sound.start();
}
function buildAtlas(){
  route.forEach((entry,i)=>{
    const button=document.createElement('button');
    button.title=entry.name+' · '+entry.au+' AU';
    button.setAttribute('aria-label',entry.name+'에서 출발');
    button.style.setProperty('--planet',entry.color);
    button.style.setProperty('--diameter',entry.size+'px');
    button.appendChild(document.createElement('i'));
    button.onclick=()=>changeSector(i-sector);
    $('atlas').appendChild(button);
  });
}
function refreshPreview(){
  text('sector-id',route[sector].tag);
  text('sector-name',route[sector].name);
  [...$('atlas').children].forEach((button,i)=>{
    button.setAttribute('aria-pressed',String(i===sector));
  });
  dirty=true;
}
function showDestination(){
  sector=preview;
  refreshPreview();
}
function changeSector(by){
  if(screen!=='menu'||!ready)return;
  preview=sector=(sector+by+route.length)%route.length;refreshPreview();
}
function courseEvent(e){
  const name=e.course.name;
  if(e.state==='start'){sound.warp(false);note(name+' 출발','#ffc6e4');}
  if(e.state==='gate')sound.ring(e.index,e.total);
  if(e.state==='fail')note(name+' 종료 · 시작 링에서 다시 도전하세요.','#ffd0a6');
  if(e.state==='finish'){
    sound.finish(e.record);write('course',nav.records);nav.city?.tour.seen.add(e.course.id);
    note(e.medal+' '+e.time.toFixed(2)+'초'+(e.record?' · 신기록':''),'#ffe0a0');message=3.4;
  }
}
// One press per target: the nearest unseen place, each place in turn, then off.
function guide(){
  const w=nav.city;if(screen!=='play'||w?.stage!=='street')return;
  const name=w.tour.next();sound.ui();note(name?'길안내 · '+name:'길안내 끄기');w.tour.step(w,w.x,w.h,w.z,0,()=>{});drawInstruments(nav);
}
function landmarkPhoto(spot,quiet){
  const w=nav.city,result=journal.shootSpot(spot,!w.third);
  if(result.error)return;
  w.tour.seen.add(spot.id);$('journalBtn').classList.add('newEntry');
  if(quiet)return;
  sound.shutter();const el=$('flash');el.classList.remove('on');void el.offsetWidth;el.classList.add('on');
  note((result.persisted?'명소 기록 ':'이 탭에만 보관 ')+journal.spotCount+' / '+spots.length+' · '+spot.name);message=2.4;drawInstruments(nav);
}
function note(msg,color='#a2f4ff'){
  message=1.23;text('event',msg);$('event').style.color=color;
}
function start(){
  if(screen!=='menu'||dialog)return;
  launch();
}
function restart(){
  if(screen==='paused'&&dialog==='pause')launch();
}
function launch(){
  if(!ready||screen==='play')return;
  sound.start();closeDialog();
  const selected=preview;
  setView(false);hideHud=false;
  nav.reset(stops[selected],display.view.aspect);
  journal.last=null;journal.pending=false;reopenPhoto=false;
  showScreen('play');
  sampleStart=0;frames=0;warmup=1;
  message=0;lastHUD=-1;
  drawInstruments(nav);
  previous=performance.now();
}
function home(){
  document.body.classList.remove('city','walking','driving','race');
  text('boostLabel','부스터');text('brakeLabel','감속');
  $('boostBtn').ariaLabel='부스터 워프';$('brakeBtn').ariaLabel='감속 브레이크';
  closeDialog();showScreen('menu');fp=false;message=0;
  showDestination();document.activeElement?.blur();
}
function closeDialog(){
  if(!dialog)return;
  dialog='';$('scrim').hidden=true;
  if(lastFocus?.isConnected)lastFocus.focus({preventScroll:true});
  lastFocus=null;dirty=true;
}
function openDialog(kind,subtitle,title,actions=[],summary=''){
  if(!dialog)lastFocus=document.activeElement;
  dialog=kind;$('scrim').hidden=false;
  $('helpBody').hidden=kind!=='help';$('options').hidden=kind!=='settings';
  $('destinations').hidden=kind!=='destinations';$('bodyInfo').hidden=kind!=='body';
  $('journal').hidden=kind!=='journal';
  text('sub',subtitle);text('dialogTitle',title);
  $('summary').innerHTML=summary;
  const group=$('actions');group.replaceChildren();
  for(const [label,callback] of actions){
    const btn=document.createElement('button');
    btn.className=group.children.length?'secondary':'primary';
    btn.textContent=label;
    btn.onclick=()=>{if(dialog===kind&&btn.parentNode===group)callback();};
    group.append(btn);
  }
  const focus=kind==='journal'?$('dialogTitle'):(group.firstElementChild||$('close'));
  focus.focus({preventScroll:true});
}
function resume(){
  closeDialog();showScreen('play');
  sound.start();previous=performance.now();
}
function pause(){
  if(screen==='play')showScreen('paused');
  if(screen!=='paused')return;
  openDialog('pause','FLIGHT PAUSED','일시정지',[
    [nav.city?'탐험 계속':'비행 계속',resume],['다시 시작',restart],['조작법',help],['설정',options],['메인 메뉴',home]
  ]);
}
function help(){openDialog('help','CONTROLS','조작법',[['확인',back]]);}
function options(){openDialog('settings','PREFERENCES','설정',[['완료',back]]);}
function navigate(){
  if(screen!=='play'||nav.city)return;
  showScreen('paused');
  fillNavigation(nav,b=>{resume();nav.warp(b.id);drawInstruments(nav);},journal);
  openDialog('destinations','AUTOMATIC WARP','목표 선택');
}
function go(){
  if(nav.air?.returnTo){nav.air.returnTo=null;drawInstruments(nav);note('워프 예약 취소');}
  else if(nav.plan){nav.stop();drawInstruments(nav);}
  else navigate();
}
function info(){
  if(screen!=='play')return;
  showScreen('paused');fillInfo(nav);
  const actions=[['비행 계속',resume]];
  if(nav.dynamics.orbit)actions.push(['시간 배율 변경 · 현재 ×'+nav.dynamics.rate,()=>{resume();rate();}]);
  else if(!nav.air&&nav.dynamics.canOrbit())actions.push(['공전 진입',()=>{resume();insertOrbit();}]);
  openDialog('body',nav.near.en.toUpperCase(),nav.near.name,actions);
}
function insertOrbit(){
  if(nav.orbit()){drawInstruments(nav);note(nav.near.name+' 공전 진입');}
  else note('이 위치에서는 안정적인 공전이 어렵습니다.');
}
function atmosphere(){
  if(screen!=='play')return;
  if(!nav.toggleAir())note('대기가 있는 행성에 접근하세요.');
  else {sound.ui();drawInstruments(nav);}
}
function carAction(){
  const w=nav.city;
  if(screen!=='play'||w?.stage!=='street'||w.transfer||w.ride)return;
  if(!interact(w)){
    note(!w.grounded?'지면에 내려서 탑승하세요.':'가까운 차량까지 '+Math.ceil(w.distance)+' m　·　4 m 안에서 탑승');
    return;
  }
  clearInputs();sound.ui();drawInstruments(nav);canvas.focus({preventScroll:true});
}
function landing(){
  if(screen!=='play')return;
  if(nav.city?.driving){note('차량에서 내린 뒤 이륙하세요.');return;}
  if(!nav.land()){
    if(!nav.city)note('지구 고도 2 km 이하에서 착륙할 수 있습니다.');
    else if(nav.city.ride)note('승강기가 멈춘 뒤 이륙하세요.');
    return;
  }
  clearInputs();canvas.focus({preventScroll:true});drawInstruments(nav);
}
function rate(){
  if(!nav.dynamics.orbit){note('공전 진입 후 배율을 바꿀 수 있습니다.');return;}
  nav.timeRate();drawInstruments(nav);note('공전 시간 ×'+nav.dynamics.rate);
}
function openJournal(result){
  const flying=screen==='play';
  if(!flying&&screen!=='menu')return;
  if(flying)showScreen('paused');
  openDialog('journal','EXPLORATION LOG','탐사 일지');
  $('journalBtn').classList.remove('newEntry');
  journal.open(flying&&!!journal.location(),flying&&!nav.city?b=>{
    resume();nav.warp(b.id);drawInstruments(nav);
  }:null);
  if(result?.photo)journal.detail(result.b,result.photo);
}
function capture(fromJournal=false){
  if(!journal.location()){note('천체에 근접한 뒤 촬영할 수 있습니다.');return;}
  if(fromJournal)resume();
  reopenPhoto=fromJournal;journal.pending=true;
}
function orbit(){
  nav.orbits=!nav.orbits;write('orbits',nav.orbits);drawInstruments(nav);
}
function back(){
  if(dialog==='journal'){if(screen==='paused')resume();else closeDialog();return;}
  if(['pause','destinations','body'].includes(dialog))resume();
  else if(screen==='paused')pause();
  else closeDialog();
}
function toggleMute(){
  prefs.muted=!prefs.muted;syncAudio();write('options',prefs);
  if(!prefs.muted)sound.start();
}
function syncAudio(){
  sound.setMuted(prefs.muted);
  $('soundBtn').querySelector('use').setAttribute('href',prefs.muted?'#mute':'#sound');
  const label=prefs.muted?'소리 켜기':'음소거';
  $('soundBtn').ariaLabel=label;$('soundBtn').title=label+' (M)';
}
function routeFlightKey(e){
  const code=arrowKeys.has(e.key)?e.key:e.key===' '?'Space':e.code;
  const pressed=e.type==='keydown';
  if(!pressed)keys.delete(code);
  if(screen==='play'&&nav.city?.stage==='street'&&!dialog&&!e.metaKey&&!e.altKey){
    if(code==='ControlLeft'||code==='ControlRight'||code==='KeyC'||(e.ctrlKey&&directions.has(code))){
      if(pressed)keys.add(code);
      e.preventDefault();e.stopImmediatePropagation();return;
    }
  }
  if(e.altKey||e.ctrlKey||e.metaKey)return;
  const direction=directions.has(code);
  const boost=code==='Space';
  // Ignore key repeat from the previous screen, but allow a fresh press on
  // a deliberately focused menu button. Settings retain native arrow keys.
  if(dialog&&e.repeat&&(boost||e.key==='Enter')){
    e.preventDefault();e.stopImmediatePropagation();return;
  }
  if(screen!=='play'||dialog||(!direction&&!boost))return;
  e.preventDefault();e.stopImmediatePropagation();
  if(pressed){
    if(direction)mouse=false;
    if(boost&&nav.city&&!e.repeat){pulse.boostBtn=true;nav.city.pressLift();}
    keys.add(code);
  }
}
function bind(){
  syncAudio();
  bindTouch();
  buildAtlas();showDestination();
  $('fullBtn').hidden=!document.fullscreenEnabled||!document.documentElement.requestFullscreen;
  $('prev').onclick=()=>changeSector(-1);$('next').onclick=()=>changeSector(1);
  $('soundBtn').onclick=toggleMute;
  $('journalBtn').onclick=()=>openJournal();
  $('takePhoto').onclick=()=>capture(true);
  $('settingsBtn').onclick=options;$('how').onclick=help;$('start').onclick=start;
  $('pauseBtn').onclick=pause;$('close').onclick=back;
  $('navBtn').onclick=navigate;$('goBtn').onclick=go;$('infoBtn').onclick=info;
  $('orbitBtn').onclick=orbit;
  $('ringBtn').onclick=()=>{nav.warp(nav.near.id,true);drawInstruments(nav);};
  $('airBtn').onclick=atmosphere;
  $('landBtn').onclick=landing;$('seatBtn').onclick=carAction;$('guide').onclick=guide;
  $('flightActions').insertBefore($('streetPhoto'),$('landBtn'));
  $('streetPhoto').onclick=()=>capture();
  $('scrim').onclick=e=>{if(e.target===$('scrim'))back();};
  $('fullBtn').onclick=async()=>{
    try{
      if(document.fullscreenElement)await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    }catch{ $('fullBtn').title='브라우저 전체 화면 키 F11을 사용하세요.'; }
  };
  document.addEventListener('fullscreenchange',()=>{
    const active=!!document.fullscreenElement, label=active?'전체 화면 종료':'전체 화면';
    $('fullBtn').ariaLabel=label;$('fullBtn').title=label;
    $('fullBtn').querySelector('use').setAttribute('href',active?'#contract':'#expand');
  });
  document.addEventListener('click',e=>{
    if(!e.target.closest('button')||e.target.closest('#touchControls'))return;
    sound.start();sound.ui();
    if(!dialog)e.target.closest('button').blur();
  },true);
  for(const id of ['quality','sensitivity','touchSensitivity','useMouse','vibration','counter']){
    const el=$(id),key=el.type==='checkbox'?'checked':'value';
    el[key]=prefs[id];
    el.oninput=()=>{
      prefs[id]=el[key];write('options',prefs);
      if(id==='quality')display?.setQuality(prefs.quality);
      $('fps').hidden=!prefs.counter;dirty=true;
    };
  }
  $('fps').hidden=!prefs.counter;
  // Claim both edges of a flight key before page-level shortcut handlers.
  window.addEventListener('pointerdown',recoverAudio,true);
  window.addEventListener('keydown',recoverAudio,true);
  window.addEventListener('keydown',routeFlightKey,true);
  window.addEventListener('keyup',routeFlightKey,true);
  window.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey)return;
    const code=e.code;
    if(code==='Tab'&&dialog){
      const all=[...$('scrim').querySelectorAll('button,input,select')].filter(el=>el.offsetWidth);
      const first=all[0],last=all.at(-1);
      if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
    }
    if(code==='KeyM'&&!e.repeat){toggleMute();return;}
    if(code==='KeyJ'&&!e.repeat){
      if(dialog==='journal')back();else if(!dialog)openJournal();return;
    }
    if(code==='KeyG'&&dialog==='destinations'&&!e.repeat){resume();return;}
    if(code==='Escape'||code==='KeyP'){
      e.preventDefault();if(e.repeat)return;
      if(dialog)back();else if(screen==='play')pause();return;
    }
    if(dialog)return;
    if(screen==='menu'){
      if(e.repeat)return;
      if(code==='Enter'&&document.activeElement?.tagName!=='BUTTON'){e.preventDefault();start();}
      if(code==='ArrowLeft'||code==='ArrowRight')changeSector(code==='ArrowRight'?1:-1);
      if(code==='KeyH')help();
      return;
    }
    if(screen!=='play')return;
    if(e.repeat)return;
    if(code==='KeyL'){e.preventDefault();landing();return;}
    if(nav.city){
      if(nav.city.stage!=='street')return;
      if(code==='KeyF'){e.preventDefault();carAction();return;}
      if(code==='KeyV'){e.preventDefault();cameraView();return;}
      if(code==='KeyG'){e.preventDefault();guide();return;}
      if(!['KeyK','KeyH','KeyB','ShiftLeft','ShiftRight'].includes(code))return;
    }
    if(code==='KeyG'){go();return;}
    if(code==='KeyO'){orbit();return;}
    if(code==='KeyR'){insertOrbit();return;}
    if(code==='KeyE'){e.preventDefault();atmosphere();return;}
    if(code==='KeyT'){rate();return;}
    if(code==='KeyK'){capture();return;}
    if(code==='KeyH'){
      hideHud=!hideHud;
      hud.hidden=$('tools').hidden=hideHud;
      return;
    }
    if(code==='KeyC')cameraView();
    keys.add(code);
  });
  window.addEventListener('pointermove',e=>{
    if(screen==='play'&&nav.city){
      if(drag?.id===e.pointerId){
        const scale=e.pointerType==='touch'?prefs.touchSensitivity*.00063:prefs.sensitivity*.00032;
        nav.city.turn((e.clientX-drag.x)*scale,(e.clientY-drag.y)*scale);
        drag.x=e.clientX;drag.y=e.clientY;
      }
      return;
    }
    if(e.pointerType==='touch')return;
    const dx=2*e.clientX/innerWidth-1,dy=1-2*e.clientY/innerHeight;
    if(screen==='menu'){aim.x=dx;aim.y=dy;return;}
    if(screen==='play'){
      if(!drag||drag.id!==e.pointerId||!prefs.useMouse)return;
      const scale=prefs.sensitivity/1050;
      const sx=(e.clientX-drag.x)*scale,sy=(drag.y-e.clientY)*scale;
      const d=Math.hypot(sx,sy)||1;
      aim.x=sx/Math.max(1,d);aim.y=sy/Math.max(1,d);
      mouse=true;$('pilot').style.left=e.clientX+'px';$('pilot').style.top=e.clientY+'px';
      return;
    }
  });
  canvas.addEventListener('pointerdown',e=>{
    if(screen!=='play'||e.button!==0)return;
    if(nav.city){
      if(nav.city.stage==='street'&&!drag&&(e.pointerType==='touch'?e.clientX>innerWidth*.5:prefs.useMouse)){
        drag={x:e.clientX,y:e.clientY,id:e.pointerId};canvas.setPointerCapture(e.pointerId);
      }
      return;
    }
    if(e.pointerType==='touch')return;
    if(prefs.useMouse){
      drag={x:e.clientX,y:e.clientY,id:e.pointerId};canvas.setPointerCapture(e.pointerId);
    }
    sound.start();
  });
  for(const key of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(key,e=>{
    if(drag?.id===e.pointerId){drag=null;mouse=false;aim.x=aim.y=0;}
  });
  canvas.addEventListener('pointerleave',e=>{if(e.pointerType!=='touch')mouse=false;});
  window.addEventListener('blur',clearInputs);
  document.addEventListener('visibilitychange',syncActivity);
  window.addEventListener('resize',()=>dirty=true);
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();contextLost=true;syncActivity();});
  canvas.addEventListener('webglcontextrestored',()=>{contextLost=false;syncActivity();});
}
function controls(){
  const down=(...codes)=>codes.some(k=>keys.has(k));
  const x=+down('KeyD','ArrowRight')-down('KeyA','ArrowLeft');
  const y=+down('KeyW','ArrowUp')-down('KeyS','ArrowDown');
  const length=Math.hypot(x,y);
  steer.x=length?x/length:mouse?aim.x:0;steer.y=length?y/length:mouse?aim.y:0;
  if(touch.stick!==null){steer.x=touch.x;steer.y=touch.y;}
  const walking=!!nav.city;
  steer.brake=pulse.brakeBtn||touch.brakeBtn!==null||down('KeyB')||(walking&&down('KeyC','ControlLeft','ControlRight'));
  steer.run=walking&&(touch.turboBtn!==null||down('ShiftLeft','ShiftRight'));
  steer.boost=!steer.brake&&(pulse.boostBtn||touch.boostBtn!==null||down('Space')||(!walking&&down('ShiftLeft','ShiftRight')));
  $('pilot').hidden=!mouse||!!length;
  if(!walking&&steer.boost&&!wasBoost)sound.warp();
  wasBoost=steer.boost;
}
let sampleStart=0,frames=0,warmup=1;
function frame(now){
  // A late browser callback must not skip a large part of an exponential
  // approach. Keep manual flight and walking on their usual physics clock.
  const automated=nav.city?nav.city.stage!=='street':nav.air&&nav.air.stage!=='fly';
  const dt=Math.min(automated?1/30:.1,Math.max(0,(now-previous)*.001));previous=now;
  const paused=screen==='paused';
  const menu=screen==='menu';
  if(suspended||paused&&!dirty){
    if(!suspended)sound.update(dt,{speed:0,boost:0,sector,paused:true,menu:false});
    sampleStart=0;frames=0;requestAnimationFrame(frame);return;
  }
  elapsed+=dt;
  if(!sampleStart)sampleStart=now;
  frames++;
  if(now-sampleStart>1150){
    const ms=(now-sampleStart)/Math.max(1,frames-1);text('fps',Math.round(1000/ms)+' FPS');
    if(warmup<=0&&!menu)display.adapt(ms);
    warmup--;sampleStart=now;frames=1;
  }
  if(menu){
    const alpha=1-Math.exp(-dt*2.3);pan.x+=(aim.x-pan.x)*alpha;pan.y+=(aim.y-pan.y)*alpha;
  }else if(screen==='play'){
    controls();
    // Substeps cap integration error and prevent tunnelling on a slow display.
    const steps=Math.max(1,Math.ceil(dt*120));
    nav.aspect=display.view.aspect;
    for(let i=0;i<steps&&screen==='play';i++)nav.update(dt/steps,steer);
    if(dt>0)pulse.brakeBtn=pulse.boostBtn=false;
    sector=nav.sector;
    if(now-lastHUD>45){drawInstruments(nav);lastHUD=now;}
    message-=dt;
    $('event').style.opacity=String(clamp(message*2.8,0,1));
  }
  const pilot=nav;
  sound.update(dt,{speed:menu?0:Math.min(1,Math.log10(nav.speed+1)/7),boost:menu?0:nav.boost,
    brake:menu?0:nav.brake,progress:menu?0:nav.progress,sector,paused,menu,air:!menu&&(!nav.city||nav.city.airMix>0)?nav.air:null,city:menu?null:nav.city});
  const aimPoint=display.render(pilot,elapsed,menu,sector,fp,!prefs.vibration,pan);
  if(screen==='play'){
    const w=nav.city,manual=journal.pending,framed=w?.stage==='street'&&surfacesReady&&!w.tour.run&&!w.transfer?w.tour.framed(display.metro.camera,probe):null;
    const result=journal.frame(fp,surfacesReady);
    if(framed&&(manual||!journal.hasSpot(framed.id)))landmarkPhoto(framed,manual);
    if(result){
      if(result.fresh)$('journalBtn').classList.add('newEntry');
      if(result.error)note('사진을 저장하지 못했습니다.');
      else if(reopenPhoto)openJournal(result);
      else if(result.manual||!result.persisted)note(result.persisted?'탐사 사진 저장':'이 탭에만 사진 보관');
      reopenPhoto=false;
    }
  }
  if(!menu){drawBeacon(nav,aimPoint);drawWaypoint(nav,aimPoint);}
  if(!ready){ready=true;text('startLabel','비행 시작');$('start').disabled=false;}
  dirty=false;
  requestAnimationFrame(frame);
}
bind();
try{
  display=await createRenderer(canvas,prefs.quality,nav);
  display.space.ready.then(()=>{surfacesReady=true;});
  setTimeout(()=>{surfacesReady=true;},2500);
  previous=performance.now();requestAnimationFrame(frame);
}catch(err){
  console.error(err);
  text('detail','WebGL 2를 사용할 수 없습니다. 브라우저의 하드웨어 가속을 확인하세요.');
  text('startLabel','다시 시도');$('start').disabled=false;$('start').onclick=()=>location.reload();
}
