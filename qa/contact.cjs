const fs=require('node:fs'),path=require('node:path');
const sharp=require(require.resolve('sharp',{paths:[__dirname,path.resolve(process.execPath,'../..')]}));
(async()=>{
  const list=process.argv.slice(2);
  if(!list.length)list.push('03-flight',...fs.readdirSync(__dirname).filter(n=>/^11-\d/.test(n)).map(n=>n.slice(0,-4)),'12-heliopause');
  const w=500,h=313,cols=3,rows=Math.ceil(list.length/cols);
  const cells=await Promise.all(list.map(async(file,i)=>({input:await sharp(path.join(__dirname,file+'.png')).resize(w,h,{fit:'contain'}).png().toBuffer(),top:h*Math.floor(i/cols),left:i%cols*w})));
  await sharp({create:{width:w*cols,height:h*rows,channels:3,background:'#01030a'}}).composite(cells).png().toFile(path.join(__dirname,'solar-review.png'));
})();
