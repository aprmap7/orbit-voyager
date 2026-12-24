// Package the same production modules, fonts and textures for direct file:// use.
// No package manager, build tools or network services are needed.
const fs=require('node:fs'),path=require('node:path');
const dir=path.join(__dirname,'dist');
const read=name=>fs.readFileSync(path.join(dir,name),'utf8');
const asset=(name,type)=>'data:'+type+';base64,'+fs.readFileSync(path.join(dir,'assets',name)).toString('base64');
const moduleId=name=>'voyager/'+name;
const imports={};
function pack(name) {
  const id=moduleId(name);
  if(Object.hasOwn(imports,id))return id;
  imports[id]='';
  let source=read(name);
  // Data URL modules have no parent URL for relative ES module specifiers.
  source=source.replace(/(\bfrom\s*)(["'])(\.{1,2}\/[^"']+|three(?:\/addons\/[^"']+)?)\2/g,(_,prefix,quote,request)=>{
    const ref=request==='three'?'vendor/three.module.min.js':
      request.startsWith('three/addons/')?request.replace('three/addons/','vendor/'):
      path.posix.join(path.posix.dirname(name),request);
    return prefix+quote+pack(ref)+quote;
  });
  imports[id]='data:text/javascript;base64,'+Buffer.from(source).toString('base64');
  return id;
}
const entry=pack('main.js');
const licenses=['vendor/THREE-LICENSE.txt','assets/Pretendard-OFL.txt','assets/Orbitron-OFL.txt'].map(read).join('\n');
let css=read('game.css').replace(/url\(assets\/([^)]+\.woff2)\)/g,(_,file)=>'url("'+asset(file,'font/woff2')+'")');
const maps={};
for(const file of fs.readdirSync(path.join(dir,'assets/maps'))){
  if(/\.(?:jpg|png|webp)$/i.test(file))maps[file]=asset('maps/'+file,'image/'+(file.endsWith('.jpg')?'jpeg':file.split('.').pop()));
}
const suit=fs.readFileSync(path.join(dir,'assets/Soldier.glb')).toString('base64');
const folk=fs.readFileSync(path.join(dir,'assets/Citizens.glb')).toString('base64');
const html=read('index.html')
  .replace(/<link rel="preload"[^>]+>/,'')
  .replace('./assets/mark.svg',asset('mark.svg','image/svg+xml'))
  .replace('./assets/voyager.svg',asset('voyager.svg','image/svg+xml'))
  .replace('<link rel="stylesheet" href="./game.css">','<style>'+css+'</style>')
  .replace('<link rel="stylesheet" href="./touch.css">','<style>'+read('touch.css')+'</style>')
  .replace('<link rel="stylesheet" href="./solar.css">','<style>'+read('solar.css')+'</style>')
  .replace('<link rel="stylesheet" href="./sim.css">','<style>'+read('sim.css')+'</style>')
  .replace('<link rel="stylesheet" href="./journal.css">','<style>'+read('journal.css')+'</style>')
  .replace('</head>',()=>'<script type="application/octet-stream" id="flightSuit">'+suit+'</script></head>')
  .replace('</head>',()=>'<script type="application/octet-stream" id="cityFolk">'+folk+'</script></head>')
  .replace('</head>',()=>'<script id="maps" type="application/json">'+JSON.stringify(maps)+'</script></head>')
  .replace('</head>',()=>'<script type="importmap">'+JSON.stringify({imports})+'</script></head>')
  .replace('<script type="module" src="./main.js"></script>',()=>'<script type="module">import "'+entry+'";</script>\n<script type="text/plain" id="third-party-licenses">'+licenses+'</script>');
const out=path.join(__dirname,'ORBIT VOYAGER.html');
fs.writeFileSync(out,html);
// Keep existing local bookmarks and journal storage usable after the title change.
fs.copyFileSync(out,path.join(__dirname,'STARDRIFT.html'));
console.log(out,Math.round(fs.statSync(out).size/1024)+' KiB',Object.keys(imports).length+' embedded modules');
