const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const pkg=name=>require(require.resolve(name,{paths:[__dirname,path.resolve(process.execPath,'../..')]}));
const {chromium}=pkg('playwright'),sharp=pkg('sharp');
const out=path.resolve(__dirname,'sim'),r={passed:false,errors:[],http:[],failed:[]};
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
 try{
  const p=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
  p.setDefaultTimeout(19000);
  p.on('pageerror',e=>r.errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')r.errors.push(m.text().slice(0,300));});
  p.on('requestfailed',q=>r.failed.push(q.url()));
  p.on('response',q=>{if(q.status()>=400)r.http.push(q.url());});
  await p.goto('http://127.0.0.1:4317/');
  await p.waitForFunction(()=>!document.querySelector('#start').disabled);
  await p.evaluate(async()=>{window.app=await import('./main.js');await app.display.space.ready;});
  await p.click('#start');await p.waitForFunction(()=>app.journal.count===1);
  await p.keyboard.press('c');await p.keyboard.press('h');
  // Put the observer between 9 and 12 thousand kilometres above the night hemisphere.
  await p.evaluate(async()=>{
    const {Vector3,Matrix4}=await import('./vendor/three.module.min.js');
    const n=app.nav,e=n.byId.earth;
    const away=e.position.clone().normalize(),along=new Vector3().crossVectors(e.pole,away).normalize();
    n.position.copy(e.position).addScaledVector(away,e.radius*2.03).addScaledVector(along,e.radius*1.49);
    n.orientation.setFromRotationMatrix(new Matrix4().lookAt(n.position,e.position,new Vector3(0,1,0)));
    n.measure();
  });
  await p.waitForTimeout(540);
  const file=path.join(out,'earth-night.png');
  await p.screenshot({path:file});
  const pixels=await sharp(file).removeAlpha().raw().toBuffer();
  let dark=0,bright=0,total=0;
  for(let y=260;y<640;y++)for(let x=530;x<910;x++){
    if(Math.hypot(y-450,x-720)>190)continue;
    const i=3*(y*1440+x),[red,green,blue]=pixels.subarray(i,i+3);
    dark+=red+green+blue<55;bright+=red>95&&red>1.35*blue&&green>30;total++;
  }
  r.night={dark:dark/total,warmLightPixels:bright,total};
  assert(dark>total*.5&&bright>45,'night side / illuminated cities');
  await p.keyboard.press('h');await p.keyboard.press('k');await p.waitForTimeout(350);
  await p.keyboard.press('j');await p.click('#album [data-id="earth"]');
  const download=p.waitForEvent('download');
  await p.click('#photoView a[download]');
  const item=await download;r.photo=item.suggestedFilename();
  assert.equal(r.photo,'STARDRIFT-earth-1P.jpg');
  assert.equal((await sharp(await item.path()).metadata()).format,'jpeg');
  await p.click('.photoTitle button:first-child');await p.click('#album [data-id="triton"]');
  await p.click('#photoView .caption button');
  await p.waitForFunction(()=>app.nav.phase==='hold'&&app.nav.near.id==='triton'&&app.journal.count===2,null,{timeout:30000});
  r.fromJournal=await p.evaluate(()=>app.nav.near.id);
  r.gl=await p.evaluate(()=>app.display.renderer.getContext().getError());
  assert.equal(r.gl,0);assert.equal(r.errors.length+r.http.length+r.failed.length,0);r.passed=true;
 }finally{fs.writeFileSync(path.join(out,'night.json'),JSON.stringify(r,null,2));console.log(r);await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
