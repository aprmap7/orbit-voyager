import * as T from './vendor/three.module.min.js';
import {rng} from './random.js';

// Print original district posters into a single texture. All lettering and artwork
// stay local, including in the self-contained offline build.
export function posters(){
 const paper=document.createElement('canvas');paper.width=2048;paper.height=2560;
 const c=paper.getContext('2d'),rand=rng(731);
 const pink='#ff337b',ice='#52f9ff',amber='#ffb746',snow='#f4faff',violet='#bca6ff';
 const labels=[
 ['미라','MIRA   //   SOUND',pink],['궤도','ORBIT   09',ice],['심야','NIGHT   LINE',amber],['파동','WAVE   FM',violet],
 ['은하상회','GALAXY MART',ice],['달빛호텔','LUNA HOTEL',pink],['심야식당','NIGHT DINER',amber],['미르역','MIR STATION',ice],
 ['NEON','SIGNAL   //   2089',pink],['MIR','METRO   EXPRESS',ice],['우동','NOODLE BAR',amber],['구름','CLOUD   CLUB',violet],
 ['NOVA','NOVA   INDUSTRIES',ice],['서울','SEOUL   2197',pink],['빛','OPTICS',amber],['ORBIT','SPACE   PORT',ice]
 ];
 function line(p,col,w=4){c.strokeStyle=col;c.lineWidth=w;c.stroke(new Path2D(p));}
 function path(p,col){c.fillStyle=col;c.fill(new Path2D(p));}
 function label(t,x,y,size,col,max=456,weight=900){
   c.textAlign='center';c.textBaseline='middle';c.fillStyle=col;
   c.font=weight+' '+size+'px "Pretendard","Malgun Gothic",Arial,sans-serif';c.fillText(t,x,y,max);
 }
 function ring(x,y,r,color,w){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.lineWidth=w;c.strokeStyle=color;c.stroke();}
 function disc(x,y,r,color){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();}
 for(let i=0;i<16;i++){
   c.save();c.translate((i%4)*512,(i>>2)*512);c.beginPath();c.rect(0,0,512,512);c.clip();
   const [name,en,ink]=labels[i],bg=c.createLinearGradient(30,0,442,512);
   bg.addColorStop(0,'#030918');bg.addColorStop(.67,['#370926','#062637','#311408','#201144'][i%4]);bg.addColorStop(1,'#040717');
   c.fillStyle=bg;c.fillRect(0,0,512,512);
   for(let j=0;j<340;j++)disc(rand()*512,rand()*512,rand()*1.7,ink+'80');
   c.strokeStyle=ink;c.lineWidth=3;c.strokeRect(14,14,484,484);
   c.fillStyle=ink;c.fillRect(22,25,75,6);c.fillRect(415,482,75,6);
   if(i===0){
     const g=c.createLinearGradient(220,60,365,430);
     g.addColorStop(0,'#ee2166');g.addColorStop(.5,'#9b2156');g.addColorStop(1,'#220e31');
     disc(263,208,169,pink);ring(263,208,182,ice,3);
     for(let j=0;j<14;j++)c.clearRect(79,224+j*12,365,j*.44+1);
     path('M40 469Q128 402 215 387L223 312Q143 288 136 190Q144 68 263 65Q367 58 381 178L335 390L470 492Z','#0d102b');
     path('M304 106 Q372 117 364 170L359 191L390 234L368 240L363 252L372 259L358 267L354 286Q351 305 302 300L294 360L365 418L182 425L222 333L219 249Z','#8defff');
     path('M294 197L317 250L334 283L350 289L301 289L258 349L215 343Z','#4c62a7');
     path('M321 196L369 184L348 205L329 203Z','#11132c');line('M344 202L354 194',pink,7);
     line('M350 258L370 258',pink,6);
     path('M39 411Q116 324 123 173Q126 36 269 44Q353 46 382 149Q318 152 290 121L308 179L267 150Q225 277 174 309L178 281Q124 380 39 411Z',g);
     for(let j=0;j<12;j++)line('M'+(32+j*7)+' 386 Q'+(128+j*14)+' 266 '+(118+j*8)+' 171 Q165 32 285 51',j%3?pink:'#ff8de2',2);
     disc(217,221,62,'#100c29');ring(217,221,56,ice,8);ring(217,221,39,pink,5);disc(217,221,18,snow);
     line('M182 273Q218 386 67 474',ice,6);
     path('M65 474 L137 373L262 304L325 366L281 393L432 478Z','#100d29');
     line('M71 470L143 394L258 324L337 391L279 429',pink,8);
     label('M I R A',257,414,64,snow);
   }else if(i===1||i===15){
     c.save();c.translate(256,228);c.rotate(-.34);
     for(let j=0;j<3;j++){c.beginPath();c.ellipse(0,0,215-j*9,51+j*11,0,0,Math.PI*2);c.strokeStyle=j===1?pink:ice;c.lineWidth=4;c.stroke();}
     const planet=c.createLinearGradient(0,-122,0,122);planet.addColorStop(0,ice);planet.addColorStop(.55,'#536ae0');planet.addColorStop(1,'#ff2680');
     disc(0,0,123,planet);
     for(let y=5;y<123;y+=13){c.fillStyle='#101333';const x=Math.sqrt(123*123-y*y);c.fillRect(-x,y,x*2,y*.07);}
     c.beginPath();c.ellipse(0,0,214,50,0,0,Math.PI);c.strokeStyle=snow;c.lineWidth=9;c.stroke();c.restore();
     label('ORBIT',256,408,64,snow);
   }else if(i===2||i===10){
     disc(256,222,158,'#fa5818');ring(256,222,171,amber,6);
     path('M96 235L416 235 Q387 362 256 362Q124 362 96 235Z','#1b091c');
     line('M103 247L407 247M212 363H300',snow,12);
     for(let j=0;j<3;j++)line('M'+(200+j*48)+' 209q-45 -32 0 -64t0 -60',snow,11);
     line('M328 211L433 59M343 224L474 84',amber,9);
     label(name,256,421,64,snow);
   }else if(i===3){
     for(let j=0;j<28;j++){
       const offset=j*8;
       line('M-8 '+(142+offset)+' C124 '+(390+offset)+' 200 '+(-115+offset)+' 339 '+(180+offset)+' Q434 '+(311+offset)+' 555 '+(77+offset),j<14?ice:pink,4);
     }
     label('W A V E',256,90,48,snow);
   }else if(i<8){
     for(let j=0;j<name.length;j++)label(name[j],256,60+(j+.5)*365/name.length,360/name.length,ink,340);
     c.fillStyle=ink;c.fillRect(43,42,7,404);c.fillRect(462,42,7,404);
   }else{
     c.save();c.translate(256,189);c.rotate(.785);
     for(let k=0;k<4;k++){const r=92-18*k;c.strokeStyle=k%2?ink:snow;c.lineWidth=10;c.strokeRect(-r,-r,r*2,r*2);}
     c.restore();
     label(name,256,388,name.length<3?101:78,ink);
   }
   label(en,256,462,21,snow,403,700);
   c.restore();
 }
 // The fifth row contains eight independent panoramic lightboxes.
 for(let j=0;j<8;j++){
   const [name,en,ink]=labels[j+8];
   c.save();c.translate((j%4)*512,2048+(j>>2)*256);
   c.fillStyle='#050b19';c.fillRect(0,0,512,256);
   c.strokeStyle=ink;c.lineWidth=3;c.strokeRect(12,12,488,232);
   c.fillStyle=ink;c.fillRect(20,20,36,8);c.fillRect(456,228,36,8);
   label(name,256,110,name.length<4?118:103,ink,434);
   label(en,256,202,24,snow,433,700);c.restore();
 }
 const tex=new T.CanvasTexture(paper);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;return tex;
}
