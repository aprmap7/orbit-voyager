// Exercise the game in an embedded frame. Focus moves to the surrounding page
// without hiding the game, like a browser sidebar or an in-app viewer.
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,path.resolve(process.execPath,'../..')]}));
const baseline=process.argv.includes('--baseline');
const origin='http://127.0.0.1:4317';
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
  try{
    const context=await browser.newContext({viewport:{width:1170,height:700}});
    const page=await context.newPage();
    page.setDefaultTimeout(10000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    await page.route(origin+'/frame-test',route=>route.fulfill({contentType:'text/html',body:
      '<link rel="icon" href="data:,"><style>body{margin:0}iframe{border:0;width:1080px;height:680px;vertical-align:top}</style><iframe name="game" src="/"></iframe><button id="outside">Outside</button>'}));
    await page.goto(origin+'/frame-test');
    const f=page.frame({name:'game'}),kb=page.keyboard;
    await f.waitForFunction(()=>!document.getElementById('start').disabled);
    await f.evaluate(async()=>{
      window.app=await import('./main.js');
      window.historyTest={blur:0,pauses:0,visibility:[],lost:0,restored:0};
      window.addEventListener('blur',()=>historyTest.blur++);
      document.addEventListener('visibilitychange',()=>historyTest.visibility.push([document.visibilityState,app.game.time]));
      const canvas=document.querySelector('canvas');
      canvas.addEventListener('webglcontextlost',()=>historyTest.lost++);
      canvas.addEventListener('webglcontextrestored',()=>historyTest.restored++);
      new MutationObserver(()=>{if(document.body.dataset.screen==='paused')historyTest.pauses++;})
        .observe(document.body,{attributes:true,attributeFilter:['data-screen']});
    });
    const state=()=>f.evaluate(()=>({screen:document.body.dataset.screen,dialog:!document.querySelector('#scrim').hidden,
      t:app.game.time,dist:app.game.dist,boost:app.game.boost,audio:app.sound.ctx.state,...historyTest}));
    const outside=()=>page.locator('#outside').click();
    const inside=()=>f.locator('canvas').focus();
    await f.locator('#start').click();
    await kb.down('ArrowUp');await kb.down('Space');
    await f.waitForFunction(()=>app.game.boost>.5&&app.game.vy>1);
    await outside();
    await kb.up('ArrowUp');await kb.up('Space');
    const first=await state();
    console.log('Change of focus during flight',first);
    assert(first.blur>0);
    if(baseline){assert.equal(first.screen,'paused');return;}
    assert.equal(first.screen,'play');assert.equal(first.dialog,false);
    for(let i=0;i<8;i++){await inside();await kb.press('ArrowRight');await outside();}
    await inside();
    await f.waitForFunction(()=>app.game.boost<.1&&Math.abs(app.game.vy)<.3);
    const next=await state();
    assert(next.blur>=9&&next.t>first.t&&next.pauses===0);
    console.log('PASS',next.blur,'focus changes, no pause, controls released');
    const cdp=await page.context().newCDPSession(page);
    // Playwright normally keeps every page focused, including background tabs.
    await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:false});
    const switchAway=async()=>{
      const count=(await state()).visibility.length;
      const other=await page.context().newPage();
      await other.bringToFront();
      await page.waitForTimeout(150);
      const hiddenState=await state();
      if(!hiddenState.visibility.length || hiddenState.visibility.at(-1)[0]!=='hidden'){
        await cdp.send('Page.setWebLifecycleState',{state:'frozen'});
        await page.waitForTimeout(450);
        await cdp.send('Page.setWebLifecycleState',{state:'active'});
      }else{
        assert.equal(hiddenState.audio,'suspended');
      }
      await page.waitForTimeout(450);
      await other.close();
      await page.bringToFront();
      if((await state()).visibility.length===count){
        // Some headless builds pin visibility to visible regardless of tab focus.
        // Test the Page Visibility API callback separately in that case.
        console.log('Headless tab pinned to visible. Simulating visibilitychange.');
        await f.evaluate(()=>{
          Object.defineProperty(document,'hidden',{configurable:true,value:true});
          Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});
          document.dispatchEvent(new Event('visibilitychange'));
        });
        await f.waitForFunction(()=>app.sound.ctx.state==='suspended');
        const frozen=await state();
        await page.waitForTimeout(350);
        assert.equal((await state()).t,frozen.t);
        await f.evaluate(()=>{
          delete document.hidden;delete document.visibilityState;
          document.dispatchEvent(new Event('visibilitychange'));
        });
      }
      await f.waitForFunction(()=>!document.hidden&&app.sound.ctx.state==='running');
    };
    await switchAway();
    const back=await state();
    console.log('Lifecycle',back.visibility,'audio',back.audio,'screen',back.screen);
    assert.equal(back.screen,'play');assert.equal(back.pauses,0);
    const [hidden,visible]=back.visibility.slice(-2);
    assert(hidden&&visible&&hidden[0]==='hidden'&&visible[0]==='visible');
    assert.equal(hidden[1],visible[1]);
    await f.waitForFunction(t=>app.game.time>t+.15,back.t);
    await inside();await kb.press('Escape');
    const manual=await state();
    assert.equal(manual.screen,'paused');
    await outside();await switchAway();
    const still=await state();
    assert.equal(still.screen,'paused');assert.equal(still.t,manual.t);
    await f.getByRole('button',{name:'비행 계속'}).click();
    await kb.press('p');assert.equal((await state()).screen,'paused');
    await kb.press('p');assert.equal((await state()).screen,'play');
    await f.locator('#pauseBtn').click();assert.equal((await state()).screen,'paused');
    await f.getByRole('button',{name:'비행 계속'}).click();
    console.log('PASS manual pause survives backgrounding. Esc, P, and pause button work.');
    const supported=await f.evaluate(()=>{
      const ext=app.display.renderer.getContext().getExtension('WEBGL_lose_context');
      if(!ext)return false;
      window.testContext=ext;ext.loseContext();return true;
    });
    if(supported){
      await f.waitForFunction(()=>historyTest.lost>0);
      const lost=await state();
      await page.waitForTimeout(300);
      assert.equal((await state()).t,lost.t);
      await f.evaluate(()=>testContext.restoreContext());
      await f.waitForFunction(t=>historyTest.restored>0&&app.game.time>t+.1,lost.t);
      const restored=await state();
      assert.equal(restored.screen,'play');assert.equal(restored.pauses,still.pauses+2);
      console.log('PASS WebGL context loss and recovery without pause menu');
    }
    assert.deepEqual(errors,[]);console.log('PASS no console errors');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
