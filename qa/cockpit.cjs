const fs=require('node:fs'),path=require('node:path');
const lib=m=>require(require.resolve(m,{paths:[__dirname,path.resolve(process.execPath,'../..')]}));
const {chromium,devices}=lib('playwright'),sharp=lib('sharp');
(async()=>{
const b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const vp={width:667,height:320};
const p=await b.newPage({...devices['iPhone 13'],viewport:vp,screen:vp,hasTouch:true,isMobile:true,locale:'ko-KR'});
const results=[];
try{
 await p.route('**/renderer.js',async route=>route.fulfill({contentType:'application/javascript',body:fs.readFileSync('dist/renderer.js','utf8').replace('return {render,setQuality','return {cockpit,camera,primary,composer,bloom,fxaa,foreground,vessel,render,setQuality')}));
 p.on('pageerror',console.log);p.on('console',m=>{if(m.type()==='error')console.log(m.text())});
 await p.goto('http://127.0.0.1:4317/');await p.waitForFunction(()=>!document.querySelector('#start').disabled);
 await p.evaluate(async()=>{window.a=await import('./main.js');window.d=a.display;await d.space.ready;});
 await p.tap('#start');
 async function shot(name){
   await p.waitForTimeout(340);
   const data=await p.screenshot({scale:'css'}),stats=await sharp(await sharp(data).extract({left:228,top:130,width:197,height:100}).png().toBuffer()).stats();
   const state=await p.evaluate(()=>[d.view.width,d.view.height,d.renderer.getContext().getError(),d.cockpit.visible,d.bloom.enabled,d.fxaa.enabled]);
   const record=[name,Math.round(stats.channels[0].mean),...state];
   results.push(record);console.log(record.join(' '));fs.writeFileSync('qa/air/cockpit-debug.json',JSON.stringify(results));
 }
 await shot('start');await p.tap('#cameraBtn');await shot('inSpace');
 await p.tap('#airBtn');
 await p.evaluate(()=>{for(let j=0;j<1800;j++)a.nav.update(1/120,{x:0,y:0,boost:false,brake:false})});
 await shot('inAir');
 await p.evaluate(()=>d.bloom.enabled=false);await shot('noBloom');
 await p.evaluate(()=>d.fxaa.enabled=false);await shot('noFXAA');
 await p.evaluate(()=>d.cockpit.children[0].visible=false);await shot('noFrame');
 await p.evaluate(()=>{d.cockpit.children[0].visible=d.bloom.enabled=d.fxaa.enabled=true;});await shot('all');
 for(const w of [668,665,666,667,670,690]){await p.setViewportSize({width:w,height:320});await shot('w'+w)}
}finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
