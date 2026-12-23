// Run on the local production files with node qa/directions.cjs [--baseline].
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,path.resolve(process.execPath,'../..')]}));
const baseline=process.argv.includes('--baseline');
const errors=[];
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:720},locale:'ko-KR'});
    let documents=0;
    page.on('framenavigated',frame=>{if(frame===page.mainFrame())documents++;});
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    page.setDefaultTimeout(12000);
    await page.goto('http://127.0.0.1:4317/');
    await page.waitForFunction(()=>!document.querySelector('#start').disabled);
    await page.evaluate(async()=>{
      const {game}=await import('./main.js');
      window.g=game;
      window.observed={resets:0,leaked:0,reversed:0};
      const reset=game.reset.bind(game);
      game.reset=(...args)=>{observed.resets++;reset(...args);};
      for(const type of ['keydown','keyup']){
        document.addEventListener(type,e=>{
          if(document.body.dataset.screen==='play'&&e.key.startsWith('Arrow'))observed.leaked++;
        });
      }
      let last=0,prevRun=0;
      const record=()=>{
        if(g.time<last&&prevRun===observed.resets)observed.reversed++;
        last=g.time;prevRun=observed.resets;requestAnimationFrame(record);
      };
      record();
    });
    const state=()=>page.evaluate(()=>({screen:document.body.dataset.screen,mode:g.mode,time:g.time,dist:g.dist,
      sector:g.sector,score:g.score,x:g.x,y:g.y,focus:document.activeElement.id||document.activeElement.tagName,...observed}));
    const act=name=>page.getByRole('button',{name,exact:true}).click();
    const k=page.keyboard;
    const steer=async(key,axis,sign)=>{
      const before=await state();
      await k.down(key);
      for(let i=0;i<4;i++)await k.down(key);
      await page.waitForFunction(({axis,sign,start})=>sign*(g[axis]-start)>.4,{axis,sign,start:before[axis]});
      await k.up(key);
      const after=await state();
      assert.equal(after.screen,'play');assert.equal(after.resets,before.resets);
      assert(after.time>before.time&&after.dist>before.dist&&after.score>=before.score&&after.sector===before.sector);
    };
    for(const mode of ['free','arcade']){
      await page.locator('#'+mode).click();
      if(mode==='free')await page.locator('#start').click();else await k.press('Enter');
      await page.waitForFunction(()=>g.time>.25&&document.body.dataset.screen==='play');
      for(const [key,axis,sign] of [['ArrowRight','x',1],['ArrowUp','y',1],['ArrowLeft','x',-1],['ArrowDown','y',-1]]){
        await steer(key,axis,sign);
      }
      const before=await state();
      await k.down('ArrowRight');await k.down('ArrowUp');await k.down('Space');
      await page.waitForFunction(()=>g.boost>.6&&g.vx>4&&g.vy>3);
      await k.up('ArrowUp');await k.up('ArrowRight');await k.up('Space');
      assert.equal((await state()).resets,before.resets);
      await k.press('Escape');await act('비행 계속');
      await steer('ArrowLeft','x',-1);
      const current=await state();
      console.log(mode,JSON.stringify(current));
      assert.equal(current.resets,before.resets);assert.equal(current.reversed,0);
      if(!baseline)assert.equal(current.leaked,0,'The game sent direction keys to document shortcuts');
      if(mode==='free'){
        await k.press('Escape');await act('다시 시작');
        assert.equal((await state()).resets,before.resets+1);
        await k.press('Escape');await act('메인 메뉴');
      }
    }
    // Hold boost and a direction while the last shield hit opens retry.
    await k.down('Space');await k.down('ArrowDown');
    await page.evaluate(()=>{
      g.shield=25;g.invulnerable=0;
      g.targets.unshift({x:g.x,y:g.y,d:g.dist+.1,r:3,dead:false});
    });
    await page.waitForFunction(()=>document.body.dataset.screen==='end');
    const end=await state();
    for(let i=0;i<3;i++){await k.down('ArrowDown');await k.down('Space');}
    await k.up('ArrowDown');await k.up('Space');await page.waitForTimeout(160);
    const released=await state();
    console.log('Death with direction + boost held:',end.screen,'=>',released.screen,'reset count',end.resets,'=>',released.resets);
    if(!baseline){
      assert.equal(released.screen,'end');assert.equal(released.resets,end.resets);
      await act('다시 도전');assert.equal((await state()).resets,end.resets+1);
      const active=await state();
      await page.evaluate(()=>{document.querySelector('#start').click();});
      assert.equal((await state()).resets,active.resets,'Inactive start action restarted flight');
    }
    assert.equal(documents,1);assert.deepEqual(errors,[]);
    console.log('Document loads',documents,'errors',errors.length);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
