// Compile the locally cached JPL Horizons ELEMENTS responses into an offline table.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'../backups/realism-reference');
const names={10:'sun',199:'mercury',299:'venus',399:'earth',301:'moon',499:'mars',401:'phobos',402:'deimos',
  599:'jupiter',501:'io',502:'europa',503:'ganymede',504:'callisto',699:'saturn',601:'mimas',602:'enceladus',606:'titan',
  799:'uranus',703:'titania',704:'oberon',899:'neptune',801:'triton'};
const gm=fs.readFileSync(path.join(root,'gm.txt'),'utf8');
const lines=['// JPL Horizons · 2026-12-20 00:00:00 TDB · geometric J2000 ecliptic.',
  '// [parent, GM (km³/s²), a (km), e, inclination, ascending node, argument of periapsis, M, mean motion (deg/s)]',
  'export const epoch={'];
for(const [id,name] of Object.entries(names)){
 const value=Number(gm.match(new RegExp('BODY'+id+'_GM\\s*=\\s*\\(\\s*([^\\s]+)'))[1].replace('D','E'));
 assert(value>0);
 let row=[null,value,0,0,0,0,0,0,0];
 if(name!=='sun'){
   const {result}=JSON.parse(fs.readFileSync(path.join(root,id+'.json')));
   const parent=id%100===99?10:Math.floor(id/100)*100+99;
   assert(result.includes('('+parent+')')&&result.includes('Ecliptic of J2000.0'));
   const a=result.split('$$SOE')[1].split('$$EOE')[0].trim().split(',').map(Number);
   assert.equal(a[0],2461394.5);row=[names[parent],value,a[11],a[2],a[4],a[5],a[6],a[9],a[8]];
   assert(row.slice(1).every(Number.isFinite)&&a[11]>0&&a[8]>0);
 }
 lines.push('  '+name+':'+JSON.stringify(row)+',');
}
lines.push('};','');
fs.writeFileSync(path.join(__dirname,'../dist/epoch.js'),lines.join('\n'));
