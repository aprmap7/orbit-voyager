const path=require('node:path'), fs=require('node:fs');
const {chromium,devices}=require(require.resolve('playwright',{paths:[__dirname,path.resolve(process.execPath,'../..')]}));
const assert=require('node:assert/strict');
const sharp=require(require.resolve('sharp',{paths:[__dirname,path.resolve(process.execPath,'../..')]}));
const errors=[];
const out=__dirname;
const log=(...args)=>console.log(...args);
const mode=process.argv[2]||'all';
const mobile=mode==='journey'&&process.argv.includes('--mobile');
const journeyFile=path.join(out,mobile?'journey-mobile.json':'journey.json');
const viewport=mobile?{width:844,height:390}:mode==='journey'?{width:1920,height:1080}:{width:1440,height:900};
let journeyRecord={viewport:[viewport.width,viewport.height],passed:false,errors};
const writeJourney=()=>fs.writeFileSync(journeyFile,JSON.stringify(journeyRecord,null,2));
(async()=>{
  const {route,LAST,EDGE}=await import('../dist/route.js');
  const {LENGTH}=await import('../dist/flight.js');
  assert.equal(route.length,11);assert.equal(LENGTH,1000);
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
  try{
    const page=await browser.newPage(mobile?
      {...devices['iPhone 13'],viewport,screen:viewport,isMobile:true,hasTouch:true,locale:'ko-KR'}:
      {viewport,deviceScaleFactor:1});
    const cdp=mobile?await page.context().newCDPSession(page):null;
    if(mobile)await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
    page.setDefaultTimeout(30000);
    page.on('pageerror',e=>{errors.push(e.message);log('ERROR',e.stack);});
    page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());log('ERROR',m.text());} else if(m.type()==='warning')log('WARN',m.text().slice(0,550));});
    page.on('response',r=>{if(r.status()>=400){log('HTTP',r.status(),r.url());errors.push(r.url());}});
    const offline=mode==='offline';
    if(offline)await page.context().setOffline(true);
    await page.goto(offline?require('node:url').pathToFileURL(path.join(out,'../STARDRIFT.html')).href:'http://127.0.0.1:4317/',{waitUntil:'load'});
    const after=async(n=2)=>page.evaluate(async n=>{for(let j=0;j<n;j++)await new Promise(r=>requestAnimationFrame(r));},n);
    const shot=async name=>{
      await after(2);
      await page.screenshot({path:path.join(out,name+'.png'),scale:'css',timeout:25000});
      log('SHOT',name);
    };
    await page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{timeout:30000});
    log('ready',await page.locator('#startLabel').textContent());
    assert.equal(await page.locator('#startLabel').textContent(),'비행 시작');
    await page.evaluate(async()=>{window.app=await import(location.protocol==='file:'?'stardrift/main.js':'./main.js');await document.fonts.ready;});
    const snapshot=()=>page.evaluate(()=>{
      const {game:g,display:d,sound:s}=app;
      const gl=d.renderer.getContext();
      return {screen:document.body.dataset.screen,mode:g.mode,sector:g.sector,dist:Math.round(g.dist),x:g.x,y:g.y,roll:g.roll,speed:g.speed,boost:g.boost,shield:g.shield,combo:g.combo,score:g.score,fuel:g.fuel,shots:g.shots.length,audio:s.ctx?.state,muted:s.muted,quality:d.view.quality,res:[d.view.width,d.view.height],fps:document.querySelector('#fps').textContent,renderer:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),gl:gl.getError()};
    });
    const click=async id=>{const control=page.locator('#'+id);if(mobile)await control.tap();else await control.click();await after(1);};
    const press=async v=>{await page.keyboard.press(v);await after(1);};
    const action=async s=>{await page.locator('#actions button',{hasText:s}).first().click();await after(1);};
    const advance=async secs=>page.evaluate(t=>{
      const g=app.game; for(let i=0;i<t*120&&!g.done;i++)g.update(1/120,{x:0,y:0,fire:false,boost:false});
    },secs);
    const titleShot=offline?'21-offline':mobile?'journey-mobile-title':mode==='journey'?'journey-title':'01-title';
    await shot(titleShot);log(await snapshot());
    assert.equal(await page.locator('#sector-name').textContent(),route[0].name);
    assert.equal(await page.locator('#atlas button').count(),route.length);
    const right=await sharp(path.join(out,titleShot+'.png')).extract({left:Math.round(viewport.width*.52),top:Math.round(viewport.height*.09),width:Math.round(viewport.width*.45),height:Math.round(viewport.height*.77)}).png().toBuffer();
    const stats=await sharp(right).stats();
    // The solar corona can be predominantly amber. Look for detail and light
    // in RGB without assuming the opening planet is blue.
    assert(stats.channels.slice(0,3).some(c=>c.mean>30&&c.stdev>22),'Expected a visible WebGL scene');
    if(mode==='title')return;
    if(offline){
      for(const [i,stop] of route.entries()){
        await page.locator('#atlas button').nth(i).click();await after(2);
        assert.equal(await page.locator('#sector-name').textContent(),stop.name);
        assert.equal((await snapshot()).gl,0);
      }
      await page.locator('#atlas button').first().click();
      await click('next');await click('start');await page.keyboard.down('Shift');await page.keyboard.down('f');
      await page.waitForFunction(()=>app.game.boost>.8&&app.game.shots.length);
      const data=await snapshot();log('STANDALONE',data);assert.equal(data.sector,1);
      assert.equal(data.audio,'running');await shot('22-offline-flight');
      await page.keyboard.up('Shift');await page.keyboard.up('f');
      await page.keyboard.down('b');await page.waitForFunction(()=>app.game.speed<24);
      await page.keyboard.up('b');await page.waitForFunction(()=>app.game.speed>39);
      await advance(265);await after();
      assert.equal((await snapshot()).screen,'end');
      assert.equal(await page.locator('#dialogTitle').textContent(),'성간 워프 완료');
      assert.deepEqual(await page.evaluate(()=>performance.getEntriesByType('resource').filter(e=>/^https?:/.test(e.name)).map(e=>e.name)),[]);
      console.log('PASS standalone all 11 stops, keyboard brake, warp completion, no remote requests');
      assert(!errors.length);return;
    }
    if(mode==='journey'){
      await click('arcade');await click('start');
      const initial=await snapshot();
      assert.equal(initial.mode,'arcade');assert.equal(initial.sector,0);
      assert.equal(initial.audio,'running');
      let rms,silence;
      const send=(type,touchPoints=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
      if(mobile){
        const points=await page.evaluate(()=>['boostBtn','fireBtn'].map((id,i)=>{
          const button=document.getElementById(id);
          const b=button.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2;
          if(!b.width||!b.height||!button.contains(document.elementFromPoint(x,y)))throw Error(id+' unavailable');
          return {id:i+1,x,y,radiusX:3,radiusY:3,force:.72};
        }));
        await send('touchStart',[points[0]]);
        await send('touchStart',points);
      }else{
        await page.keyboard.press('f');await after(2);
        assert((await snapshot()).shots>0,'Single tap should fire');
        await page.mouse.click(960,540);await after(3);
        await press('h');assert(await page.locator('#hud').isHidden());await press('h');
        await page.evaluate(()=>{
          const s=app.sound,c=s.ctx;
          window.meter=c.createAnalyser();meter.fftSize=2048;s.master.connect(meter);
          window.level=()=>{const data=new Float32Array(meter.fftSize);meter.getFloatTimeDomainData(data);return Math.sqrt(data.reduce((a,x)=>a+x*x,0)/data.length);};
        });
        await page.waitForTimeout(350);
        rms=await page.evaluate(()=>level());
        await press('m');await page.waitForTimeout(350);silence=await page.evaluate(()=>level());
        await press('m');log('AUDIO RMS',{rms,silence});
        assert(rms>.00001&&silence<.000001);
        await page.keyboard.down('Shift');await page.keyboard.down('f');
      }
      let metrics;
      try{
        metrics=await page.evaluate(async({names,mobile})=>{
          const g=app.game;
          const data=names.map(()=>[]),changes=[];
          let last=await new Promise(r=>requestAnimationFrame(r));
          const t0=last;
          let sector=g.sector,minWidth=app.display.view.width,minHeight=app.display.view.height;
          let boosted=false,fired=false,held=true,edgeSeen=false;
          const stats=times=>{
            const sorted=times.slice().sort((a,b)=>a-b);
            const pct=n=>+(sorted[Math.ceil(n*sorted.length)-1]||0).toFixed(2);
            const duration=times.reduce((a,x)=>a+x,0);
            return {frames:times.length,avgFPS:duration?+(times.length*1000/duration).toFixed(2):0,
              p50ms:pct(.5),p95ms:pct(.95),p99ms:pct(.99),maxMs:pct(1),over33ms:times.filter(n=>n>33.4).length};
          };
          const boostControl=document.getElementById('boostBtn'),fireControl=document.getElementById('fireBtn');
          while(!g.done&&last-t0<260000){
            const now=await new Promise(r=>requestAnimationFrame(r));
            data[sector].push(now-last);
            boosted||=g.boost>.6;fired||=g.shots.length>0;edgeSeen||=g.edge;
            if(mobile&&!g.done)held&&=boostControl.classList.contains('held')&&fireControl.classList.contains('held');
            if(sector!==g.sector){
              changes.push({into:g.sector+1,name:names[g.sector],afterSec:+((now-t0)/1000).toFixed(2),intervalMs:+(now-last).toFixed(2)});
              sector=g.sector;
            }
            last=now;minWidth=Math.min(minWidth,app.display.view.width);minHeight=Math.min(minHeight,app.display.view.height);
          }
          return {seconds:+((last-t0)/1000).toFixed(3),completed:g.done&&g.shield>0,timedOut:!g.done,
            minWidth,minHeight,boosted,fired,held,edgeSeen,score:g.score,collected:g.collected,
            eliminated:g.eliminated,combo:g.bestCombo,shield:g.shield,changes,...stats(data.flat()),
            bySector:data.map((times,i)=>({sector:i+1,name:names[i],...stats(times)}))};
        },{names:route.map(v=>v.name),mobile});
      }finally{
        if(mobile)await send('touchEnd');
        else{await page.keyboard.up('f');await page.keyboard.up('Shift');}
      }
      const end=await snapshot();log('FULL RUN',JSON.stringify(metrics,null,2));log('END',end);
      journeyRecord={...journeyRecord,browser:browser.version(),renderer:end.renderer,quality:end.quality,
        method:'Real requestAnimationFrame intervals, arcade, '+(mobile?'iPhone 13 landscape Chromium emulation, two CDP contacts holding boost and fire':'desktop Chromium, Shift and F held'),
        deviceScaleFactor:await page.evaluate(()=>devicePixelRatio),thresholdMs:33.4,rms,silence,...metrics,end};
      writeJourney();
      await page.waitForTimeout(310);await shot(mobile?'20-arcade-finish-mobile':'20-arcade-finish');
      assert.equal(end.screen,'end');assert.equal(end.sector,LAST);assert(end.shield>0);
      assert.equal(end.gl,0);assert(metrics.completed&&metrics.edgeSeen);
      assert(metrics.boosted&&metrics.fired&&metrics.held);
      assert(metrics.eliminated>0&&metrics.combo>1&&metrics.changes.length===LAST);
      assert(metrics.bySector.every(s=>s.frames>0));
      assert.equal(await page.locator('#dialogTitle').textContent(),'성간 워프 완료');
      assert(!errors.length);journeyRecord.passed=true;writeJourney();return;
    }
    if(mode==='bench'){
      await page.setViewportSize({width:1920,height:1080});
      await click('start');
      const results=[];
      for(let i=0;i<route.length;i++){
        if(i>0){
          await page.evaluate(()=>{
            const g=app.game,at=g.sector;
            while(!g.done&&g.sector===at)g.update(1/120,{x:0,y:0,fire:false,boost:false});
          });
        }
        await page.waitForTimeout(1550);
        await page.keyboard.down('Shift');await page.keyboard.down('f');
        const metric=await page.evaluate(async()=>{
          const frames=[];let start=performance.now(),last=0;
          while(performance.now()-start<4200){
            const now=await new Promise(r=>requestAnimationFrame(r));
            if(last)frames.push(now-last);
            last=now;
          }
          const period=frames.reduce((s,v)=>s+v,0)/frames.length;
          frames.sort((a,b)=>a-b);
          const p=n=>Math.round(frames[Math.floor(n*frames.length)]*10)/10;
          return {fpsAvg:+(1000/period).toFixed(1),frames:frames.length,medianMs:p(.5),p95Ms:p(.95),p99Ms:p(.99),over33ms:frames.filter(x=>x>33.4).length};
        });
        await page.keyboard.up('Shift');await page.keyboard.up('f');
        const {res,renderer,sector,gl,quality}=await snapshot();
        assert.equal(gl,0);assert.equal(sector,i);
        log('MEASUREMENT',sector,metric,res);
        results.push({sector:i+1,renderer,res,quality,...metric});
        await shot('bench-'+(i+1));
      }
      fs.writeFileSync(path.join(out,'performance.json'),JSON.stringify({viewport:[1920,1080],run:'4.2 seconds per sector, boost and lasers held, headless Chrome',results,errors},null,2));
      assert(!errors.length);return;
    }
    await click('how');await shot('02-controls');await press('Escape');
    await click('settingsBtn');await page.locator('#counter').check();
    for(const level of ['low','mid','high','auto']){
      await page.locator('#quality').selectOption(level);await after(2);
      assert.equal((await snapshot()).quality,level);
    }
    await action('완료');
    await click('fullBtn');
    await page.waitForFunction(()=>!!document.fullscreenElement);
    await click('fullBtn');await page.waitForFunction(()=>!document.fullscreenElement);
    await click('soundBtn');assert((await snapshot()).muted);await press('m');assert(!(await snapshot()).muted);
    await click('start');
    assert.equal((await snapshot()).mode,'free');
    await after(5);
    await shot('03-flight');log('START',await snapshot());
    await page.keyboard.down('d');await page.keyboard.down('w');await page.keyboard.down('Space');
    await page.keyboard.down('f');await page.waitForFunction(()=>app.game.boost>.68&&app.game.x>2);
    const boost=await snapshot();log('BOOST',boost);assert(boost.speed>85&&boost.roll<0&&boost.y>0&&boost.shots>0);
    await shot('04-boost');
    for(const k of ['d','w','Space','f'])await page.keyboard.up(k);
    await press('c');assert.equal(await page.locator('#viewLabel').textContent(),'1인칭');await shot('05-cockpit');
    await press('Escape');const pause=await snapshot();await page.waitForTimeout(300);assert.equal((await snapshot()).dist,pause.dist);
    await shot('06-paused');await action('다시 시작');assert((await snapshot()).dist<40);
    await page.mouse.move(304,580);await page.mouse.down();await after(5);let mouse=await snapshot();log('MOUSE',mouse);
    assert(mouse.x<0&&mouse.y<0&&mouse.shots>0);await page.mouse.up();
    await press('Escape');await action('메인 메뉴');
    await click('arcade');await shot('07-arcade');await click('start');
    assert.equal((await snapshot()).mode,'arcade');
    await page.waitForFunction(()=>app.game.collected>=1,null,{timeout:35000});log('COLLECT',await snapshot());await shot('08-ring');
    assert((await snapshot()).score>=100);
    await page.keyboard.down('ArrowRight');await after(3);assert((await snapshot()).x>0);await page.keyboard.up('ArrowRight');
    await press('Escape');await action('다시 시작');
    await page.evaluate(()=>{
      const g=app.game;
      while(g.shield===100&&!g.done&&g.time<40)g.update(1/120,{x:0,y:0,fire:false,boost:false});
    });
    log('HIT',await snapshot());assert((await snapshot()).shield<100);
    await advance(300);assert.equal((await snapshot()).screen,'end');
    assert.equal(await page.locator('#dialogTitle').textContent(),'실드 소진');
    await page.waitForTimeout(320);await shot('09-gameover');await action('메인 메뉴');
    await click('free');await click('next');
    assert.equal(await page.locator('#sector-name').textContent(),route[1].name);
    await shot('10-mercury-menu');await click('start');
    const flyTo=async(index,distance=0)=>{
      await page.evaluate(({index,distance})=>{
        const g=app.game;
        while(!g.done&&(g.sector<index||(g.sector===index&&g.dist<distance))){
          g.update(1/120,{x:0,y:0,fire:false,boost:false});
        }
      },{index,distance});
      await after(2);
      const state=await snapshot();
      assert.equal(state.sector,index);assert.equal(state.shield,100);assert.equal(state.gl,0);
    };
    for(let i=1;i<route.length;i++){
      await flyTo(i,LENGTH*.24);
      await page.waitForFunction(()=>Number(document.querySelector('#flash').style.opacity)<.01);
      assert.equal(await page.locator('#system').textContent(),route[i].status);
      assert((await page.locator('#sectorHud').textContent()).includes(route[i].tag));
      assert.match(await page.locator('#distance').textContent(),/^[0-9.]+ AU$/);
      await shot('11-'+String(i+1).padStart(2,'0')+'-'+route[i].tag.toLowerCase().replaceAll(/[^a-z]+/g,'-'));
      if(i===7){
        for(const distance of [530,700,765,810]){await flyTo(i,distance);await shot('saturn-'+distance);}
      }
    }
    await flyTo(LAST,LENGTH*.71);
    assert.equal(await page.locator('#system').textContent(),EDGE.status);
    await shot('12-heliopause');
    await flyTo(LAST,LENGTH-65);await shot('14-gate');await advance(4);await page.waitForTimeout(300);
    assert.equal((await snapshot()).screen,'end');
    assert.equal(await page.locator('#dialogTitle').textContent(),'성간 워프 완료');
    assert.match(await page.locator('#summary').textContent(),/120 AU/);
    await shot('15-victory');await action('메인 메뉴');
    for(const [index,name] of [[3,'16-earth-menu'],[7,'17-saturn-menu']]){
      await page.locator('#atlas button').nth(index).click();
      assert.equal(await page.locator('#sector-name').textContent(),route[index].name);
      await shot(name);
    }
    await page.locator('#atlas button').first().click();
    await page.setViewportSize({width:1280,height:720});await shot('18-compact');
    await page.setViewportSize({width:1920,height:1080});await shot('19-wide');
    log('COMPLETE',await snapshot());
    fs.writeFileSync(path.join(out,'checks.json'),JSON.stringify({browser:browser.version(),screenshots:fs.readdirSync(out).filter(file=>/^\d\d-.*\.png$/.test(file)),passed:['WebGL scene brightness','controls dialog','graphics presets','fullscreen','mute and unmute','free mode','WASD and arrow movement','boost, bank and fire','first person','pause and restart','mouse steering and left click','arcade','ring scoring','shield damage','game over','free sector selection','warp','completion','1280x720 and 1920x1080 layouts'],errors},null,2));
    assert.equal(errors.length,0);
  }finally{log('Console / HTTP error count',errors.length);await browser.close();}
})().catch(e=>{
  if(mode==='journey'){errors.push(e.stack||e.message);journeyRecord.passed=false;writeJourney();}
  console.error(e);process.exitCode=1;
});
