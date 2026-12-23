// node qa/mobile.cjs [port or URL] [--extended]
// Mobile Chrome emulation exercises layout and real multi-touch, not Safari GPU performance.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium, devices } = require(require.resolve('playwright',
  { paths: [__dirname, path.resolve(process.execPath, '../..')] }));
const args = process.argv.slice(2);
const target = args.find(a => !a.startsWith('--')) || process.env.BASE_URL || process.env.PORT || '4317';
const url = /^\d+$/.test(target) ? 'http://127.0.0.1:' + target + '/' : target;
const out = path.join(__dirname, 'mobile');
const runs = [
  ['iPhone 13', [[390,844,'free'], [844,390,'arcade']]],
  ['iPhone SE', [[375,667,'arcade'], [667,375,'free']]]
];
if (args.includes('--extended')) runs.push(['iPhone 14 Pro Max', [[430,932,'arcade'], [667,320,'free']]]);
const report = { url, method: 'Chromium mobile emulation + CDP multi-touch', cases: [], errors: [], warnings: [] };
const started = Date.now();
fs.mkdirSync(out, {recursive:true});
function save() {
  report.seconds = (Date.now() - started) / 1000;
  report.passed = !report.errors.length && report.cases.length === runs.length * 2 && report.cases.every(c=>c.passed) && !!report.rotation?.passed;
  fs.writeFileSync(path.join(out,'report.json'), JSON.stringify(report,null,2));
}

async function inspect(page, required, optional = []) {
  return page.evaluate(({required, optional}) => {
    const boxes = {}, issues = [], w = innerWidth, h = innerHeight;
    const scrollWidth = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
    if (scrollWidth > w + 1) issues.push('horizontal overflow ' + (scrollWidth-w) + 'px');
    for (const id of [...required, ...optional]) {
      const el = document.getElementById(id), r = el?.getBoundingClientRect();
      if (!r?.width || !r.height || getComputedStyle(el).visibility === 'hidden') {
        if (required.includes(id)) issues.push('#' + id + ' missing or hidden');
        continue;
      }
      const { left:x, top:y, width, height } = r;
      const cx = x + width/2, cy = y + height/2;
      if (x < -1 || y < -1 || r.right > w+1 || r.bottom > h+1) issues.push('#' + id + ' clipped');
      if (!el.contains(document.elementFromPoint(cx,cy))) issues.push('#' + id + ' center blocked');
      for (const [other,b] of Object.entries(boxes)) {
        const l = Math.max(x,b.x), t = Math.max(y,b.y);
        const right = Math.min(r.right,b.x+b.width), bottom = Math.min(r.bottom,b.y+b.height);
        if (right-l <= 1 || bottom-t <= 1) continue;
        // Rounded touch zones can have intersecting bounding boxes but no shared hit area.
        const hits = document.elementsFromPoint((l+right)/2,(t+bottom)/2);
        if (hits.includes(el) && hits.includes(document.getElementById(other))) issues.push(id+' overlaps '+other);
      }
      boxes[id] = {x,y,width,height,cx,cy};
    }
    return { w,h,scrollWidth,boxes,issues };
  }, {required, optional});
}

async function exercise(page, cdp, run) {
  const {width,height,mode} = run, prefix = width + 'x' + height;
  const frame = () => page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve())));
  const tap = id => page.locator('#'+id).tap();
  const action = label => page.locator('#actions button',{hasText:label}).first().tap();
  const shot = async tag => {
    const filename = prefix + '-' + tag + '.png';
    await page.screenshot({path:path.join(out,filename), scale:'css', timeout:7500});
    run.screenshots.push(filename);
  };
  const snapshot = () => page.evaluate(() => {
    const {game:g, display:d, sound:s} = window.app;
    return {screen:document.body.dataset.screen, mode:g.mode, time:g.time, dist:g.dist, x:g.x, y:g.y,
      vx:g.vx, vy:g.vy, speed:g.speed, boost:g.boost, fuel:g.fuel, shots:g.shots.length, cool:g.cool,
      camera:document.querySelector('#viewLabel').textContent, audio:s.ctx?.state,
      gl:d.renderer.getContext().getError()};
  });
  const send = (type,touchPoints=[]) => cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  const point = (box,id,dx=0,dy=0) => ({id,x:box.cx+dx,y:box.cy+dy,radiusX:3,radiusY:3,force:0.7});
  await page.setViewportSize({width,height});
  if (await page.evaluate(()=>document.body.dataset.screen !== 'menu')) {
    await page.goto(url,{waitUntil:'load'});
  }
  await page.waitForFunction(()=>!document.querySelector('#start')?.disabled,null,{timeout:15000});
  assert.equal(await page.locator('#startLabel').textContent(),'비행 시작');
  await page.evaluate(async()=>{
    window.app = await import(location.protocol==='file:'?'stardrift/main.js':'./main.js');
    await document.fonts.ready;
  });
  await frame();
  await tap(mode);
  assert.equal(await page.locator('#'+mode).getAttribute('aria-pressed'),'true');
  run.menu = await inspect(page,['free','arcade','start'],['how','prev','next','soundBtn','settingsBtn','fullBtn']);
  assert.deepEqual([run.menu.w,run.menu.h],[width,height], 'Unexpected mobile viewport');
  await shot('menu');
  await tap('start');
  await page.waitForFunction(()=>document.body.dataset.screen==='play');
  await frame();
  run.start = await snapshot();
  assert.equal(run.start.mode,mode);
  assert.equal(run.start.gl,0);
  assert.equal(run.start.audio,'running');
  assert.equal(run.start.camera,'3인칭');
  run.play = await inspect(page,['stick','boostBtn','brakeBtn','fireBtn','cameraBtn','pauseBtn'],['soundBtn','settingsBtn','fullBtn']);
  await shot('flight');
  const {stick,boostBtn,fireBtn} = run.play.boxes;
  assert(stick && boostBtn && fireBtn, run.play.issues.join(', '));
  const center = point(stick,1), boost = point(boostBtn,2), laser = point(fireBtn,3);
  const delta = Math.min(stick.width,stick.height) * 0.31;
  try {
    await send('touchStart',[center]);
    await send('touchStart',[center,boost]);
    await send('touchMove',[point(stick,1,delta,-delta),boost]);
    await send('touchStart',[point(stick,1,delta,-delta),boost,laser]);
    await page.waitForFunction(()=>{
      const g = app.game;
      return g.boost > 0.57 && g.x > 0.5 && g.y > 0.35 && g.shots.length > 0;
    },null,{timeout:3500});
    run.held = await snapshot();
    assert(run.held.speed>run.start.speed && run.held.fuel<run.start.fuel,'Boost should consume fuel and accelerate');
    assert(run.held.x>run.start.x && run.held.y>run.start.y && run.held.shots>0,'Steering and firing together');
    await shot('multitouch');
  } finally {
    if (!run.held) run.held = await snapshot();
    await send('touchEnd');
  }
  await page.waitForFunction(()=>{
    const g = app.game;
    return g.boost < 0.18 && Math.hypot(g.vx,g.vy) < 1.1 && g.cool < -0.14;
  },null,{timeout:3500});
  run.released = await snapshot();
  assert(run.released.speed < run.held.speed && run.released.boost < run.held.boost, 'Stuck boost');
  await tap('cameraBtn');
  await page.waitForFunction(()=>document.getElementById('viewLabel').textContent==='1인칭');
  await frame();
  run.cockpit = await snapshot();
  await shot('cockpit');
  await tap('pauseBtn');
  await page.waitForFunction(()=>document.body.dataset.screen==='paused');
  run.paused = await snapshot();
  await page.waitForTimeout(180);
  await shot('paused');
  assert.equal((await snapshot()).dist,run.paused.dist, 'Game advanced while paused');
  await action('다시 시작');
  await page.waitForFunction(()=>document.body.dataset.screen==='play');
  run.restarted = await snapshot();
  assert(run.restarted.dist < run.paused.dist && run.restarted.fuel===100 && run.restarted.mode===mode,'Restart did not reset flight');
  assert.equal(run.restarted.camera,'3인칭');
  assert.equal(run.restarted.gl,0);
  await tap('pauseBtn');
  await action('메인 메뉴');
  await page.waitForFunction(()=>document.body.dataset.screen==='menu');
  assert.deepEqual([...run.menu.issues,...run.play.issues],[], 'Check mobile layout');
}

async function rotate(page,cdp){
  const tap=id=>page.locator('#'+id).tap();
  const rotateTo=async(width,height)=>{
    const portrait=height>width;
    await page.setViewportSize({width,height});
    await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:portrait?
      {top:59,bottom:34,left:0,right:0}:{top:0,bottom:21,left:59,right:59}});
    await page.waitForFunction(({width,height})=>{
      const c=document.getElementById('space');
      return innerWidth===width&&innerHeight===height&&Math.abs(c.width/c.height-width/height)<.01;
    },{width,height});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  };
  const saveShot=name=>page.screenshot({path:path.join(out,name+'.png'),scale:'css'});
  const check=async()=>{
    const layout=await inspect(page,['stick','boostBtn','brakeBtn','fireBtn','cameraBtn','pauseBtn','soundBtn']);
    assert.deepEqual(layout.issues,[]);
    const data=await page.evaluate(()=>{
      const box=id=>document.getElementById(id).getBoundingClientRect();
      const route=box('route'),dist=box('distance'),tools=box('tools'),s=box('stick'),b=box('boostBtn');
      const {game,display}=app;
      return {distanceInside:dist.right<=route.right,sector:game.sector,gl:display.renderer.getContext().getError(),
        gap:innerWidth>innerHeight?tools.left-route.right:route.top-tools.bottom,
        x:s.left,y:innerHeight-b.bottom,right:innerWidth-b.right,w:innerWidth,h:innerHeight};
    });
    report.rotation.views.push(data);
    assert(data.distanceInside&&data.gap>=0&&data.sector===10&&data.gl===0,JSON.stringify(data));
    assert(data.w>data.h ? data.x>=59&&data.right>=59&&data.y>=21 : data.y>=34);
    return layout.boxes;
  };
  report.rotation={passed:false,views:[]};
  await rotateTo(393,852);
  await tap('free');await tap('prev');await tap('how');
  assert(await page.locator('#touchHelp').isVisible());
  await tap('close');await tap('start');
  await page.waitForFunction(()=>app.game.sector===10&&app.game.dist>1);
  const buttons=await check();
  const send=(type,touchPoints=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  const fingers=[{id:1,x:buttons.stick.cx+30,y:buttons.stick.cy},{id:2,x:buttons.boostBtn.cx,y:buttons.boostBtn.cy}];
  await send('touchStart',fingers);
  await page.waitForFunction(()=>app.game.boost>.45&&app.game.vx>1);
  await send('touchCancel');
  await rotateTo(852,393);
  await page.waitForFunction(()=>app.game.boost<.1&&Math.abs(app.game.vx)<1);
  await check();await saveShot('rotation-landscape');
  await rotateTo(393,725);await check();await saveShot('rotation-portrait');
  await rotateTo(667,320);await check();await saveShot('rotation-compact');
  report.rotation.passed=true;
  console.log('PASS in-flight rotation, system touch cancellation, safe areas, mobile help, sector 11 (Kuiper belt)');
}

(async()=>{
  const browser = await chromium.launch({channel:'chrome',headless:true,
    args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
  report.browser = browser.version();
  try {
    for (const [model,sizes] of runs) {
      const profile = devices[model] || devices['iPhone 13'];
      const context = await browser.newContext({...profile,viewport:{width:sizes[0][0],height:sizes[0][1]},
        isMobile:true,hasTouch:true,locale:'ko-KR'});
      const page = await context.newPage(), cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
      page.setDefaultTimeout(4500);
      const error = message => { report.errors.push(model+' '+message); console.error(message); };
      page.on('pageerror',err=>error(err.message));
      page.on('console',m=>{
        if (m.type()==='error') error(m.text());
        if (m.type()==='warning') report.warnings.push(m.text().slice(0,300));
      });
      page.on('response',r=>{ if (r.status()>=400) error(r.status()+' '+r.url()); });
      await page.goto(url,{waitUntil:'load',timeout:15000});
      for (const [width,height,mode] of sizes) {
        const run = {model,width,height,mode,dpr:profile.deviceScaleFactor,screenshots:[],passed:false};
        report.cases.push(run);
        try {
          await exercise(page,cdp,run);
          run.passed = true;
          console.log('PASS',model,width,height,mode);
        } catch (e) {
          run.error = e.stack;
          error(width+'x'+height+' '+e.message);
          await page.screenshot({path:path.join(out,width+'x'+height+'-failure.png'),scale:'css',timeout:2500}).catch(()=>{});
        }
        save();
      }
      if(model==='iPhone 13') {
        try{await rotate(page,cdp);}
        catch(e){error('rotation '+e.stack);await page.screenshot({path:path.join(out,'rotation-failure.png'),scale:'css'});}
      }
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{report.errors.push(e.stack);console.error(e);}).finally(()=>{
  save();
  console.log('Mobile QA',report.passed?'PASS':'FAIL',report.seconds+'s',path.join(out,'report.json'));
  if (!report.passed) process.exitCode=1;
});
