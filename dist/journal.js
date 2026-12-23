import {zoneOf} from './navigation.js';
import {route} from './route.js';

const $=id=>document.getElementById(id);
const prefix='stardrift.log.1.';
const name=(id,fp,air=false,city=false)=>prefix+id+'.'+(city?'city':(air?'air.':'')+(fp?'cockpit':'chase'));
const date=new Intl.DateTimeFormat('ko-KR',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
const view=fp=>fp?'1인칭':'3인칭';
const unit=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:0});
function label(b){return b.parent&&b.parent!=='sun'?'위성':b.radius?b.id==='sun'?'항성':'행성':'탐사 지점';}
function encode(source,limit){
  const c=document.createElement('canvas'),ctx=c.getContext('2d',{alpha:false});
  const ratio=Math.min(1,limit/Math.max(source.width,source.height));
  c.width=Math.round(source.width*ratio);c.height=Math.round(source.height*ratio);
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  ctx.drawImage(source,0,0,c.width,c.height);
  // Limit storage for both viewpoints, including the separate atmospheric shots.
  for(const q of [.86,.73,.58,.44]){
    const url=c.toDataURL('image/jpeg',q);
    if(url.length<75500&&url.length>450)return url;
  }
  return limit>400?encode(source,Math.round(limit*.76)):c.toDataURL('image/jpeg',.36);
}
export class Journal{
  constructor(nav,canvas){
    this.nav=nav;this.canvas=canvas;this.album=new Map();
    this.pending=false;this.last=null;this.unsaved=new Set();
    for(const b of nav.bodies)for(const [fp,air,city] of [[false,false],[true,false],[false,true],[true,true],...(b.id==='earth'?[[true,false,true]]:[])]){
      const key=name(b.id,fp,air,city);
      try{
        const p=JSON.parse(localStorage.getItem(key));
        if(p&&p.id===b.id&&(city?typeof p.fp==='boolean'&&p.city:p.fp===fp)&&Number.isFinite(p.at)&&Number.isFinite(p.distance)&&
          /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.image))this.album.set(key,p);
      }catch{/* A blocked store or one damaged entry cannot block flight. */}
    }
  }
  photos(b){
    return [true,false].flatMap(fp=>[this.album.get(name(b.id,fp)),this.album.get(name(b.id,fp,true))]).concat(this.album.get(name(b.id,true,false,true))).filter(Boolean).sort((a,b)=>b.at-a.at);
  }
  get count(){return this.nav.bodies.filter(b=>this.photos(b).length).length;}
  location(){
    const n=this.nav,b=n.near;
    if(n.plan||!n.local||(n.city&&n.city.stage!=='street'))return null;
    const d=n.clearance+b.radius;
    if(n.air||n.anchor===b||d<(b.radius?b.radius*13:1200))return b;
    return null;
  }
  // Read WebGL directly after composition, before the drawing buffer is
  // discarded. No preserveDrawingBuffer and no CSS HUD in the photograph.
  frame(fp,ready){
    const b=this.location();
    if(!b){this.last=null;this.pending=false;return;}
    const a=this.nav.air;
    if(a&&!this.pending)return;
    const city=this.nav.city;
    if(city)fp=!city.third;
    const key=name(b.id,fp,!!a&&!city,!!city);
    if(!this.pending&&(!ready||this.last===key))return;
    const manual=this.pending;this.pending=false;
    const previous=this.last;this.last=key;
    if(!manual&&this.album.has(key)&&previous?.startsWith(prefix+b.id+'.'))return;
    const fresh=!this.photos(b).length;
    const photo={id:b.id,fp,at:Date.now(),time:this.nav.time,
      distance:this.nav.position.distanceTo(b.position)};
    if(city){photo.city=true;photo.height=city.h;photo.layer="미르시티";}
    else if(a){photo.air=true;photo.height=a.h;photo.layer=a.label;}
    try{
      for(const width of [1024,640,384]){
        photo.image=encode(this.canvas,width);
        try{localStorage.setItem(key,JSON.stringify(photo));this.unsaved.delete(key);break;}
        catch{this.unsaved.add(key);}
      }
      this.album.set(key,photo);
    }catch{this.unsaved.add(key);return {error:true};}
    return {b,photo,manual,fresh,persisted:!this.unsaved.has(key)};
  }
  open(canCapture,travel,show){
    this.travel=travel;this.show=show;
    const count=this.count,all=this.nav.bodies.length;
    $('stampCount').textContent='방문 '+count+' / '+all+'　·　사진 '+this.album.size+'장';
    $('stampBar').style.transform='scaleX('+count/all+')';
    $('takePhoto').hidden=!canCapture;
    $('logHint').textContent=this.unsaved.size?'저장 공간이 부족하거나 브라우저가 저장을 차단했습니다. 일부 사진은 이 탭에만 남습니다.':
      '도착 시 자동 촬영합니다. 우주와 대기는 시점별로 한 장씩, 미르시티는 별도로 한 장을 보관합니다.';
    this.grid();
  }
  grid(){
    const list=$('album');list.replaceChildren();list.hidden=false;$('photoView').hidden=true;
    for(const b of this.nav.bodies){
      const shots=this.photos(b),btn=document.createElement('button'),color=route[zoneOf(b)].color;
      btn.className='stamp'+(shots.length?' visited':'');
      btn.dataset.id=b.id;btn.style.setProperty('--orb',color);
      btn.setAttribute('aria-label',b.name+(shots.length?' 사진 보기':' 미방문'));
      if(shots.length){
        const img=new Image();img.src=shots[0].image;img.alt='';btn.append(img);
      }
      const tag=document.createElement('span');tag.innerHTML='<b>'+b.name+'</b><small>'+(shots.length?shots.length+'장':label(b))+'</small>';
      btn.append(tag);
      if(shots.length){
        const seal=document.createElement('i');seal.textContent='✓';btn.append(seal);
      }
      btn.onclick=()=>this.detail(b,shots[0]);list.append(btn);
    }
    $('scrim').querySelector('article').scrollTop=0;
  }
  detail(b,p){
    const panel=$('photoView'),shots=this.photos(b);$('album').hidden=true;panel.hidden=false;panel.replaceChildren();
    const top=document.createElement('div');top.className='photoTitle';
    const list=document.createElement('button');list.textContent='전체 일지';list.onclick=()=>this.grid();
    top.append(list);const heading=document.createElement('strong');heading.textContent=b.name;top.append(heading);
    for(const item of shots){
      const btn=document.createElement('button');btn.textContent=item.city?'도시':(item.air?'대기 ':'')+view(item.fp);btn.setAttribute('aria-pressed',String(item===p));
      btn.onclick=()=>this.detail(b,item);top.append(btn);
    }
    panel.append(top);const caption=document.createElement('div');caption.className='caption';
    if(p){
      const pic=new Image();pic.src=p.image;pic.alt=b.name+' '+(p.city?'미르시티':view(p.fp))+' 탐사 사진';panel.append(pic);
      const info=document.createElement('span');info.textContent=date.format(p.at)+' · '+(p.city?'미르시티 · '+view(p.fp)+' · '+Number(p.height).toFixed(1)+' m':(p.air?p.layer+' · 고도 '+Number(p.height).toFixed(1):unit.format(p.distance))+' km');
      const link=document.createElement('a');link.textContent='사진 저장';link.href=p.image;link.download='ORBIT-VOYAGER-'+b.id+'-'+(p.city?'city-':p.air?'air-':'')+(p.fp?'1P':'3P')+'.jpg';
      caption.append(info,link);
    }else{
      const note=document.createElement('p');note.textContent='아직 방문하지 않은 곳입니다. '+b.summary;panel.append(note);
    }
    if(this.travel){
      const btn=document.createElement('button');btn.textContent='워프';btn.onclick=()=>this.travel(b);caption.append(btn);
    }
    panel.append(caption);$('scrim').querySelector('article').scrollTop=0;
  }
}

