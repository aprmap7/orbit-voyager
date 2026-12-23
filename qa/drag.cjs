// node qa/drag.cjs [port or URL]
// Uses browser input events exclusively. Read-only game snapshots verify the flight response.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {chromium,devices} = require(require.resolve('playwright',{
  paths:[__dirname,path.resolve(process.execPath,'../..')]
}));
const target = process.argv[2] || process.env.BASE_URL || process.env.PORT || '4317';
const url = /^\d+$/.test(target) ? 'http://127.0.0.1:'+target+'/' : target;
const cases = [[390,844,'free'],[844,390,'arcade'],[667,320,'free']];
const out = path.join(__dirname,'drag');
const report = {url,method:'Chromium mobile emulation, trusted CDP touch input',cases:[],errors:[]};
const started = Date.now();
fs.mkdirSync(out,{recursive:true});
function save() {
  report.seconds = (Date.now()-started)/1000;
  report.passed = report.cases.length===cases.length && report.cases.every(r=>r.passed) && !report.errors.length;
  fs.writeFileSync(path.join(out,'report.json'), JSON.stringify(report,null,2));
}

async function exercise(page,cdp,run) {
  const {width:w,height:h,mode} = run;
  const shot = async tag => {
    const name = w+'x'+h+'-'+tag+'.png';
    await page.screenshot({path:path.join(out,name),scale:'css',timeout:6500});
    run.screenshots.push(name);
  };
  await page.goto(url,{waitUntil:'load',timeout:18000});
  await page.waitForFunction(()=>document.getElementById('start')?.disabled===false,null,{timeout:16000});
  await page.evaluate(async()=>{
    window.app = await import(location.protocol==='file:'?'stardrift/main.js':'./main.js');
    await document.fonts.ready;
  });
  await page.locator('#'+mode).tap();
  await page.locator('#start').tap();
  await page.waitForFunction(()=>document.body.dataset.screen==='play' && app.game.time>0);
  run.layout = await page.evaluate(()=>{
    const boxes={}, issues=[];
    const ids=['stick','boostBtn','brakeBtn','fireBtn','pauseBtn','cameraBtn','soundBtn'];
    for (const id of ids) {
      const el=document.getElementById(id), r=el?.getBoundingClientRect();
      if(!r?.width || !r.height) { issues.push(id+' missing or hidden'); continue; }
      const x=r.left+r.width/2,y=r.top+r.height/2;
      if(Math.min(r.width,r.height)<43.9) issues.push(id+' is smaller than 44 CSS px');
      if(r.left<-.5 || r.top<-.5 || r.right>innerWidth+.5 || r.bottom>innerHeight+.5) issues.push(id+' clips');
      if(!el.contains(document.elementFromPoint(x,y))) issues.push(id+' center covered');
      for(const [name,b] of Object.entries(boxes)) {
        const left=Math.max(r.left,b.left),right=Math.min(r.right,b.right);
        const top=Math.max(r.top,b.top),bottom=Math.min(r.bottom,b.bottom);
        if(right-left<.5 || bottom-top<.5) continue;
        // Rounded controls may share box corners while their actual hit zones remain separate.
        const hits=document.elementsFromPoint((left+right)/2,(top+bottom)/2);
        if(hits.includes(el) && hits.includes(document.getElementById(name))) issues.push(name+' overlaps '+id);
      }
      boxes[id]={x,y,width:r.width,height:r.height,left:r.left,right:r.right,top:r.top,bottom:r.bottom};
    }
    if(Math.max(document.body.scrollWidth,document.documentElement.scrollWidth)>innerWidth+1) issues.push('horizontal overflow');
    const empty=[];
    for(const [fx,fy] of [[.28,.47],[.39,.59],[.19,.4],[.33,.34]]) {
      const x=Math.round(innerWidth*fx), y=Math.round(innerHeight*fy);
      const hit=document.elementFromPoint(x,y);
      if(hit && !hit.closest('button,#stick,input,select,#tools,#scrim')) empty.push({x,y,hit:hit.id || hit.tagName});
    }
    window.touchTrace=[];
    for(const type of ['pointerdown','pointerup','pointercancel']) {
      window.addEventListener(type,e=>touchTrace.push({type,id:e.pointerId,target:e.target.id,trusted:e.isTrusted}),true);
    }
    return {boxes,issues,empty,width:innerWidth,height:innerHeight};
  });
  assert.deepEqual([run.layout.width,run.layout.height],[w,h]);
  const {stick,boostBtn,brakeBtn,fireBtn} = run.layout.boxes;
  assert(stick && boostBtn && brakeBtn && fireBtn,run.layout.issues.join(', '));
  assert(run.layout.empty.length,'No empty left-hand hit area');
  const send = (type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  const point = (p,id=1,dx=0,dy=0)=>({id,x:p.x+dx,y:p.y+dy,radiusX:3,radiusY:3,force:.7});
  const diff = (a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const wait = async seconds => {
    const goal=await page.evaluate(t=>app.game.time+t,seconds);
    await page.waitForFunction(t=>app.game.time>=t,goal,{timeout:3500});
  };
  const sample = async tag => {
    const s=await page.evaluate(()=>{
      const {game:g,display:d}=app;
      const center=id=>{
        const r=document.getElementById(id).getBoundingClientRect();
        return {x:r.left+r.width/2,y:r.top+r.height/2};
      };
      return {screen:document.body.dataset.screen,mode:g.mode,t:g.time,dist:g.dist,x:g.x,y:g.y,
        vx:g.vx,vy:g.vy,roll:g.roll,pitch:g.pitch,yaw:g.yaw,speed:g.speed,boost:g.boost,brake:g.brake,
        fuel:g.fuel,shots:g.shots.length,cool:g.cool,stick:center('stick'),knob:center('knob'),
        scrollX,scrollY,scale:visualViewport?.scale??1,gl:d.renderer.getContext().getError()};
    });
    run.samples[tag]=s;
    assert.equal(s.screen,'play',tag+' interrupted flight');
    assert.equal(s.mode,mode);
    assert.equal(s.gl,0);
    assert(!s.scrollX && !s.scrollY && Math.abs(s.scale-1)<.015,tag+' scrolled or zoomed');
    return s;
  };
  const settled = async tag => {
    await page.waitForFunction(()=>{
      const g=app.game;
      return Math.hypot(g.vx,g.vy)<.65 && g.boost<.09 && g.brake<.09 && g.cool<-.15;
    },null,{timeout:4000});
    const s=await sample(tag);
    assert(diff(s.stick,stick)<3 && diff(s.knob,s.stick)<3,tag+' stick did not return home');
    return s;
  };
  const radius=Math.min(stick.width,stick.height)*.4;
  const origin=run.layout.empty[0];
  await sample('initial');
  await shot('ready');
  await send('touchStart',point(origin));
  await wait(.055);
  const floating=await sample('floating');
  assert(diff(floating.stick,origin)<5 && diff(floating.stick,stick)>15,'Floating origin did not follow touch');
  await send('touchMove',point(origin,1,1,-1));
  await wait(.14);
  const dead=await sample('deadZone');
  assert(Math.hypot(dead.vx,dead.vy)<.18,'Tiny displacement moved ship');
  await send('touchMove',point(origin,1,radius*.39,0));
  await wait(.19);
  const partial=await sample('partial');
  assert(partial.vx>.1 && partial.knob.x>partial.stick.x+1,'Small deflection did not steer');
  let prev=[radius*.39,0];
  for(const [tag,dx,dy] of [['right',1,0],['up',0,-1],['left',-1,0],['down',0,1]]) {
    for(let j=1;j<=3;j++) {
      const x=prev[0]+(dx*radius-prev[0])*j/3,y=prev[1]+(dy*radius-prev[1])*j/3;
      await send('touchMove',point(origin,1,x,y));
    }
    prev=[dx*radius,dy*radius];
    await wait(.26);
    const s=await sample(tag);
    assert(dx ? dx*s.vx>1 && -dx*s.roll>.008 && -dx*s.yaw>.004 : -dy*s.vy>1 && -dy*s.pitch>.004, tag+' velocity or yaw/bank/pitch wrong');
    assert((s.knob.x-s.stick.x)*dx+(s.knob.y-s.stick.y)*dy>4,tag+' knob does not follow finger');
    if(tag==='right') assert(s.vx>partial.vx*1.14,'Partial and full deflection had the same response');
  }
  run.continuous=await page.evaluate(()=>touchTrace.slice());
  assert(run.continuous.length===1 && run.continuous[0].trusted && run.continuous[0].type==='pointerdown',
    'Direction changes must use one uninterrupted trusted touch');
  await send('touchEnd');
  const release=await sample('release');
  assert(release.vy<-.05,'Release snapped velocity to zero');
  const rest=await settled('rest');
  assert(Math.abs(rest.vy)<Math.abs(release.vy) && Math.abs(rest.pitch)<Math.abs(release.pitch),'Release did not ease out');
  assert(Math.abs(rest.yaw)<.025&&Math.abs(rest.roll)<.04&&Math.abs(rest.pitch)<.055,'Ship did not level after release');

  // A fixed-pad start, second finger on boost, then a third finger fires.
  const drag=point(stick,1,radius*.71,-radius*.71), boost=point(boostBtn,2);
  await send('touchStart',point(stick));
  await send('touchMove',drag);
  await send('touchStart',drag,boost);
  await send('touchStart',drag,boost,point(fireBtn,3));
  await wait(.32);
  const fast=await sample('boostFire');
  assert(fast.vx>1 && fast.vy>1 && fast.boost>.25 && fast.speed>42 && fast.fuel<rest.fuel && fast.shots>0,
    'Stick + boost + fire failed');
  await shot('boost-fire');
  await send('touchEnd');
  await settled('boostReleased');

  // A second free anchor and a different direction exercise cancellation of both fingers.
  const anchor=run.layout.empty[1] || origin;
  const turn=point(anchor,1,-radius*.78,radius*.63);
  await send('touchStart',point(anchor));
  await send('touchMove',turn);
  await send('touchStart',turn,point(brakeBtn,2));
  await wait(.35);
  const slow=await sample('braking');
  assert(slow.vx< -1 && slow.vy< -1 && slow.brake>.22 && slow.speed<42,'Steering + braking failed');
  await shot('braking');
  await send('touchCancel');
  const recovered=await settled('cancelled');
  assert(recovered.speed>slow.speed,'Braking remained active after cancellation');
  run.trace=await page.evaluate(()=>touchTrace);
  assert(run.trace.filter(e=>e.type==='pointercancel').length>=2,'Both fingers must receive pointercancel');
  assert(recovered.t>fast.t && recovered.dist>fast.dist,'Progress reset during drag');
  assert.deepEqual(run.layout.issues,[]);
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true,
    args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
  report.browser=browser.version();
  try {
    for(const [width,height,mode] of cases) {
      const run={width,height,mode,passed:false,samples:{},screenshots:[]};
      report.cases.push(run);
      const profile=devices[width===667?'iPhone SE':'iPhone 13'] || devices['iPhone 13'];
      const context=await browser.newContext({...profile,viewport:{width,height},screen:{width,height},
        isMobile:true,hasTouch:true,locale:'ko-KR'});
      const page=await context.newPage(), cdp=await context.newCDPSession(page);
      page.setDefaultTimeout(5000);
      await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
      const fail=s=>{report.errors.push(width+'x'+height+' '+s);console.error(width,height,s);};
      page.on('pageerror',e=>fail(e.message));
      page.on('console',m=>{if(m.type()==='error')fail(m.text());});
      page.on('response',r=>{if(r.status()>=400)fail(r.status()+' '+r.url());});
      try {
        await exercise(page,cdp,run);
        run.passed=true;
        console.log('PASS',width,height,mode);
      } catch(e) {
        run.error=e.stack;
        fail(e.message);
        run.trace=await page.evaluate(()=>window.touchTrace).catch(()=>null);
        await page.screenshot({path:path.join(out,width+'x'+height+'-failure.png'),scale:'css',timeout:3000}).catch(()=>{});
      } finally { save(); await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(e=>{report.errors.push(e.stack);console.error(e);}).finally(()=>{
  save();
  console.log('Drag QA',report.passed?'PASS':'FAIL', report.seconds+'s',path.join(out,'report.json'));
  if(!report.passed)process.exitCode=1;
});
