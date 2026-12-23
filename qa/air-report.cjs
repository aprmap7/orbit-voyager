const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const input=(id,folder='air')=>JSON.parse(fs.readFileSync(path.join(__dirname,folder,id+'.json'),'utf8'));
const suite=['probe','views','pc','phone','wide','small','offline'].map(id=>input(id)),[probe,views]=suite;
const sim=input('tour','sim'),orb=input('physics','sim'),nav=input('numeric','sim'),air=input('navigation');
const ids='earth mars venus jupiter saturn uranus neptune'.split(' ');
for(const t of suite.concat(sim)){
  assert(t.passed,t.mode);
  assert.equal(t.errors.length+t.http.length+(t.failed||t.badRequests).length,0);
  if(t.shots)for(const img of t.shots){assert.equal(img.gl,0);assert(Math.max(...img.luminance)>1);}
}
for(const id of ids){
 assert(views.shots.some(s=>s.id===id&&s.stage==='fly'),'cruise '+id);
 if(ids.indexOf(id)>=3)assert(views.shots.some(s=>s.id===id&&s.stage==='recover'),'recovery '+id);
}
assert(nav.passed&&orb.passed&&air.passed&&sim.visited===24&&sim.legs.length===23);
assert(probe.manualAscent&&probe.lights>100);
assert(probe.shots.some(s=>s.name==='warp')&&probe.shots.some(s=>s.id==='jupiter'&&s.stage==='recover'));
const performance=probe.flight;
const hash=crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname,'..','STARDRIFT.html'))).digest('hex');
const round=n=>n.toFixed(1);
const labels=['저고도 성능과 대기 내 워프','행성 7곳의 진입과 복귀','PC 카메라, 촬영, 수동 상승','세로 터치','가로 터치','소형 가로 터치','네트워크 차단 후 HTML 단독 실행'];
const lines=[
 '# STARDRIFT · 대기권과 구름층 진입 검증',
 '',
 '2026년 12월 20일 · Windows · Playwright와 헤드리스 Chrome · '+sim.meta.renderer,
 '',
 '## 지구 비행 성능',
 '',
 '1440×900에서 E로 진입했습니다. 대기 화면으로 전환한 뒤 기체가 고도 1.65km에 도달해 순항하는 동안 화면 캡처를 중단하고 requestAnimationFrame 간격을 측정했습니다.',
 '',
 '| 구간 | 프레임 간격 표본 | 평균 fps | 95백분위 간격 | 최장 간격 |',
 '| --- | ---: | ---: | ---: | ---: |',
 ...[['진입과 저고도 순항 전체','all'],['구름층 주변 고도 3~26km','cloud'],['고도 1.65km 순항','sea']].map(([label,k])=>{const d=performance[k];return '| '+label+' | '+d.samples+' | '+round(d.fps)+' | '+round(d.p95)+'ms | '+round(d.max)+'ms |';}),
 '',
 '구간별 수치는 위 전체 표본의 일부입니다. 기기별 표시 성능은 달라질 수 있습니다. 실제 iPhone과 iOS Safari에서는 측정하지 않았습니다.',
 '',
 '## 대기 안에서 출발하는 워프',
 '',
 '지구 저고도 순항 중 목표 선택으로 목성을 지정했습니다. 상승 예약과 대기 이탈, 자동 워프, 목성 도착을 순서대로 확인했습니다. 목성에서 기압 한계 알림과 안전 고도 자동 복귀를 확인하고 우주로 복귀해 공전에 진입했습니다. 지구에서는 밤면으로 공전한 뒤 대기 비행과 K 촬영을 수행하고 위 방향키로 직접 이탈했습니다.',
 '',
 '[저고도 비행](air/probe-land.png) · [지구 밤면](air/probe-night.png) · [우주 복귀 후 워프](air/probe-warp.png) · [기압 경고](air/probe-pressure.png) · [안전 고도](air/probe-recovered.png)',
 '',
 '## 브라우저 검사',
 '',
 '| 검사 기록 | 화면 | 콘솔·페이지 오류 | HTTP 오류 | 요청 실패 | 결과 |',
 '| --- | --- | ---: | ---: | ---: | --- |',
 ...suite.map((t,i)=>'| ['+labels[i]+'](air/'+t.mode+'.json) | '+t.viewport.width+'×'+t.viewport.height+' | '+t.errors.length+' | '+t.http.length+' | '+t.failed.length+' | 통과 |'),
 '| [24곳 연속 항해](sim/tour.json) | 1920×1080 | '+sim.errors.length+' | '+sim.http.length+' | '+sim.badRequests.length+' | 통과 |',
 '',
 '터치 검사는 Chrome의 iPhone 13 에뮬레이션 설정과 별도 화면 크기를 사용했습니다. 지구 저고도에서 3인칭과 1인칭으로 각각 촬영한 뒤 재접속해 기존 우주 사진과 별도로 복원되는지 확인했습니다. 화면 중앙의 픽셀과 복원된 JPEG의 명암을 함께 검사했습니다. 천체별 화면 검사는 탐사 지점에서 시작해 같은 비행 계산을 여러 차례 호출해 장면 사이를 빠르게 진행했습니다. 저고도 성능 검사와 24곳 연속 워프 검사는 실제 경과 시간으로 진행했습니다.',
 '',
 '[7개 행성 비행 화면](air/atmospheres.png) · [소형 화면의 조종석](air/small-cockpit.png) · [모바일 탐사 일지](air/phone-journal.png) · [오프라인 저고도](air/offline-low.png)',
 '',
 '## 항법과 안전장치',
 '',
 '태양에서 카이퍼 벨트까지 23회 연속 워프하고 새로고침 후 방문 배지 24개를 확인했습니다. 30·60·120Hz, 두 화면 비율에서 7개 행성의 진입·복귀 '+air.trips+'회, 수동 상승 '+air.manual+'회, 대기 진입 중 취소 '+air.earlyExit+'회, 대기 내 목적지 예약 '+air.queued+'회, 가스 행성 기압 한계 자동 복귀 '+air.recoveries+'회를 수치로 검사했습니다.',
 '',
 '기존 워프 항법의 30·60Hz 출발과 도착 조합 '+nav.pairs+'건, 고리 통과 '+nav.rings+'건 및 무추력 관성·공전·스윙바이 검사를 통과했습니다.',
 '',
 '[대기 비행 수치](air/navigation.json) · [항법 수치](sim/numeric.json) · [중력과 궤도](sim/physics.json)',
 '',
 '## 모형과 저장 범위',
 '',
 '기압과 구름층 높이는 비행용 근사값입니다. 외행성에서 고도 0은 1bar 기준면이며 5bar는 게임 내 경고 한계입니다. 지형 세부와 구름, 섬광, 밤면의 세부 조명은 절차적으로 생성합니다. 사진은 해당 브라우저의 저장 공간을 사용합니다. Sites와 오프라인 기록은 서로 동기화되지 않습니다.',
 '',
 '검사한 STARDRIFT.html의 SHA-256은 `'+hash+'`입니다.',
 ''];
const report=lines.join('\n');
for(const m of report.matchAll(/\]\(([^)]+)\)/g))assert(fs.existsSync(path.resolve(__dirname,m[1])),m[1]);
fs.writeFileSync(path.join(__dirname,'ATMOSPHERE.md'),report);
console.log('PASS ·',suite.length+1,'browser suites,',suite.reduce((n,t)=>n+t.shots.length,0),'verified screenshots,',sim.visited,'visits');
