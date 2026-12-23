const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const load=n=>JSON.parse(fs.readFileSync(path.join(__dirname,n+'.json'),'utf8').replace(/^\uFEFF/,''));
const game=path.join(__dirname,'../STARDRIFT.html'),html=fs.readFileSync(game);
const source=path.join(__dirname,'../dist');
const checksum=crypto.createHash('sha256').update(html).digest('hex');
const runs=['fullhd','phone','wide','offline'].map(n=>load('explorer/'+n));
const [desktop,phone,wide,offline]=runs,timing=load('explorer/timing');
const nav=load('explorer/navigation'),air=load('air/navigation'),physics=load('sim/physics'),surface=load('city/surface'),camera=load('explorer/camera');
for(const r of [...runs,timing,nav,air,physics,surface,camera])assert(r.passed,'Failed check '+r.mode);
for(const r of [...runs,timing]){
  assert(r.errors.length+r.failed.length+r.http.length===0);
  assert(r.shots.every(s=>s.gl===0));
}
for(const r of runs){
  assert(r.pedestrians.visible>8&&r.pedestrians.canopies>1);
  assert(r.shots.find(s=>s.name==='high').people.player);
  assert(r.restore.some(s=>s.city&&!s.fp));
  assert(r.path.landing.dual>5&&r.path.takeoff.board>3);
}
assert.equal(timing.gl,0);
if(offline.sha256)assert.equal(offline.sha256,checksum);
for(const file of ['main.js','renderer.js','people.js','metropolis.js','surface.js','city-camera.js']){
  const map=JSON.parse(html.toString().match(/<script type="importmap">(.*?)<\/script>/s)[1]);
  const code=Buffer.from(map.imports['stardrift/'+file].split(',')[1],'base64').toString();
  const sourceCode=fs.readFileSync(path.join(source,file),'utf8').replaceAll("from './","from 'stardrift/");
  assert.equal(code===sourceCode,true,file+' offline copy mismatch');
}
const frame=(x)=>Number(x).toFixed(1);
const marks={landing:'착륙',view:'V 전환과 정지',walk:'걷기',hover:'호버',takeoff:'이륙'};
const labels=['PC 3인칭 비행','터치 세로','터치 가로','오프라인 조종석'];
const total=runs.reduce((s,r)=>s+r.shots.length,0);
const lines=[
 '# STARDRIFT · 미르시티 탐사원과 보행자 검증',
 '',
 '2026년 12월 20일 · [Sites에서 열기](https://stardrift-voyage-8c41.aprmap.chatgpt.site) · [오프라인 실행](../STARDRIFT.html) · [수정 전 7판 ZIP](../backups/STARDRIFT-before-explorer-v7-20261220-130509.zip)',
 '',
 '![미르시티 3인칭 장면](explorer/fullhd-explorer.png)',
 '',
 '## Playwright 전체 여정',
 '',
 '지구에서 E로 대기권에 들어가 1.65 km에서 L로 착륙했습니다. 1인칭에서 3인칭으로 전환하고 다시 1인칭을 거쳐 3인칭으로 돌아왔습니다. 이동·점프·호버와 하강, K 촬영, J 사진 열람, 이륙 후 대기권 복귀, E로 우주 복귀, 24개 목적지 목록에서 화성 워프, 새로고침 후 우주·대기·도시 사진 복원을 검사했습니다.',
 '',
 '| 테스트 기록 | 화면 | 렌더링 검사 | 콘솔·페이지 오류 | HTTP 오류 | 요청 실패 | WebGL 오류 |',
 '| --- | --- | ---: | ---: | ---: | ---: | ---: |',
 ...runs.map((r,i)=>'| ['+labels[i]+'](explorer/'+r.mode+'.json) | '+r.viewport.width+' × '+r.viewport.height+' | '+r.shots.length+' | '+r.errors.length+' | '+r.http.length+' | '+r.failed.length+' | '+r.shots.filter(s=>s.gl!==0).length+' |'),
 '',
 '화면 '+total+'장을 캡처해 WebGL 상태와 밝기 분포를 검사했습니다. PC에서는 실제 시간으로 진행했고 터치·오프라인 반복 검사는 E를 누른 뒤 대기 하강 일부를 동일한 물리 루프로 빠르게 진행했습니다. 터치는 Chrome의 iPhone 13 에뮬레이션에서 이동·카메라 회전·호버를 동시에 입력했습니다. 실제 iPhone Safari의 성능은 측정하지 않았습니다.',
 '',
 '## GTX 1060 성능',
 '',
 timing.renderer+' 환경에서 1920 × 1080으로 측정했습니다. [별도 성능 측정](explorer/timing.json)은 스크린샷 저장과 일지 열람을 제외하고 requestAnimationFrame 간격을 기록합니다. 아래 결과는 구간별 평균이며 매 프레임 60fps를 보장하는 수치는 아닙니다.',
 '',
 '| 구간 | 프레임 수 | 평균 fps | 95백분위 ms | 최대 ms | 33.4 ms 초과 |',
 '| --- | ---: | ---: | ---: | ---: | ---: |',
 ...Object.entries(timing.segments).map(([k,x])=>'| '+marks[k]+' | '+x.samples+' | '+frame(x.fps)+' | '+frame(x.p95)+' | '+frame(x.max)+' | '+x.over33+' |'),
 '',
 '초기 점검에서는 첫 착륙에 227 ms가 걸린 프레임이 있었습니다. 시작 화면을 띄우기 전에 재질, 간판, 인물, 구름 합성 셰이더로 작은 장면을 미리 그리도록 변경했습니다. 모바일에서 벽을 따라 상승할 때 생기던 가림도 보정했습니다.',
 '',
 '## 카메라와 보행자',
 '',
 '* [카메라 경로](explorer/camera.json)를 30·60·120 Hz, 가로·세로 화면, 조종석·기체 추적 시점에서 검사했습니다. '+camera.flights+'개 조합에서 총 '+camera.frames.toLocaleString('en-US')+'프레임을 확인했습니다. 측정한 최대 화각 변화는 한 프레임에 '+camera.maxFov.toFixed(3)+'도입니다.',
 '* 173명이 블록과 광장을 순환합니다. 실제 표시할 인물만 골라 공용 지오메트리에 묶습니다. Full HD 시작 지점에서 인스턴스 목록에 보행자 '+desktop.pedestrians.visible+'명과 우산 '+desktop.pedestrians.canopies+'개가 있었고 이동 전후 행렬 변화를 확인했습니다.',
 '* [항법](explorer/navigation.json)에서 목적지 조합 '+nav.pairs+'건과 고리 통과 '+nav.rings+'건, [대기](air/navigation.json)에서 왕복 '+air.trips+'회와 워프 예약 '+air.queued+'회를 통과했습니다. [물리](sim/physics.json)와 [반복 이착륙·충돌](city/surface.json) 검사도 통과했습니다.',
 '',
 '## 실제 화면',
 '',
 '[착륙](explorer/fullhd-landing.png) · [하선](explorer/fullhd-transfer.png) · [거리 1인칭](explorer/fullhd-street.png) · [달리기](explorer/fullhd-run.png) · [모바일 호버](explorer/phone-high.png) · [탑승](explorer/fullhd-board.png) · [상승](explorer/fullhd-takeoff.png) · [구름층](explorer/fullhd-clouds.png) · [조종석 복귀](explorer/offline-returned.png) · [화성](explorer/fullhd-mars.png) · [사진 복원](explorer/fullhd-restored.png)',
 '',
 '오프라인 HTML의 SHA-256은 `'+checksum+'`입니다.'
];
fs.writeFileSync(path.join(__dirname,'EXPLORER.md'),lines.join('\n')+'\n');
console.log('Tests passed',total,checksum);
