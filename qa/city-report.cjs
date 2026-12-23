const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=file=>JSON.parse(fs.readFileSync(path.join(__dirname,file+'.json'),'utf8').replace(/^\uFEFF/,''));
const cases=['fullhd','phone','wide','small','offline'];
const titles=['PC · Full HD','터치 · 세로','터치 · 가로','터치 · 작은 가로 화면','오프라인 HTML'];
const runs=cases.map(v=>read('city/'+v));
const surface=read('city/surface'),nav=read('city/navigation'),air=read('air/navigation'),physics=read('sim/physics');
for(const t of [surface,nav,air,physics,...runs])assert(t.passed);
const fps=runs[0].perf;
const prefix='./city/';
const rows=runs.map((x,i)=>{
 assert(!x.errors.length&&!x.http.length&&!x.failed.length&&x.shots.every(s=>s.gl===0));
 assert(x.restore.some(s=>s.city)&&x.restore.some(s=>s.air)&&x.restore.some(s=>!s.city&&!s.air));
 return '| ['+titles[i]+']('+prefix+x.mode+'.json) | '+x.viewport.width+' × '+x.viewport.height+' | '+x.shots.length+' | '+x.errors.length+' | '+x.http.length+' | '+x.failed.length+' | '+x.warnings.length+' | 통과 |';
});
const lines=[
 '# STARDRIFT 3차 검증 기록',
 '',
 '2026년 12월 20일 · 지구 착륙과 미르시티 탐험',
 '',
 '[게임 열기](https://stardrift-voyage-8c41.aprmap.chatgpt.site) · [오프라인 게임](../STARDRIFT.html) · [작업 전 ZIP](../backups/STARDRIFT-before-city-v6-20261220-123351.zip)',
 '',
 '![지구 미르시티의 해오름 광장](./city/fullhd-street.png)',
 '',
 '## 전체 여정',
 '',
 '태양계 탐사에서 지구 출발 → E 진입 → 고도 1.65 km → L 착륙 → K 촬영과 J 일지 열람 → 도보 이동과 시점 회전 → 점프와 호버, 하강 → L 이륙 → E 우주 복귀 → 24개 목적지 목록에서 화성 워프 → 다시 열어 지구 사진 세 종류 복원까지 확인했습니다. 고도 조건을 만족하기 전에 L을 눌러도 착륙하지 않았습니다.',
 '',
 '| Playwright 환경 | 화면 크기 | 화면 검사 수 | 콘솔·페이지 오류 | HTTP 오류 | 요청 실패 | 경고 | 결과 |',
 '| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |',
 ...rows,
 '',
 'Playwright가 제어한 Chrome에서 각 화면의 명암 분포와 WebGL 오류 상태를 검사했습니다. Full HD 과정은 실제 시간으로 진행했습니다. 터치와 오프라인 반복 검사에서는 대기 진입 중간을 같은 시뮬레이션의 1/120초 단위로 진행했습니다. 모바일은 iPhone 13 프로필과 터치 이벤트를 사용해 왼쪽 이동, 오른쪽 시점, 점프를 동시에 입력했습니다. 실제 iOS 기기의 발열·배터리·Safari 성능은 측정하지 않았습니다. 오프라인은 네트워크를 차단한 브라우저에서 단일 HTML 파일을 열었습니다.',
 '',
 '## 도시 주행 성능',
 '',
 '* '+runs[0].renderer,
 '* '+fps.view.join(' × ')+' 해상도에서 걷기 시작 후 5초 동안 '+fps.count+'회 측정했습니다. 평균 '+fps.fps.toFixed(1)+' fps, 프레임 간격의 95백분위 '+fps.p95.toFixed(1)+' ms, 최대 '+fps.max.toFixed(1)+' ms였습니다.',
 '* 브라우저의 requestAnimationFrame 간격으로 계산했습니다. 사진 저장, 셰이더 준비, 게임 시작은 이 구간에 포함되지 않습니다. 실제 표시 속도는 모니터와 기기 상태에 따라 달라집니다.',
 '',
 '## 기존 기능과 경계 조건',
 '',
 '* [도시](./city/surface.json)에서는 30·60·120 Hz와 화면비 2종에서 반복 이착륙 '+surface.cycles+'회, 이륙 후 화성 도착 '+surface.journeys+'회, 도시에서 예약한 토성 이동 '+surface.queued+'회, 착륙 불가 조건 '+surface.blocked+'건을 확인했습니다. 건물 벽과 고가 선로, 152 m 상승 제한도 검사했습니다.',
 '* [항법](./city/navigation.json)에서는 24개 목적지 워프 '+nav.pairs+'개 조합과 고리 통과 '+nav.rings+'건, 순차 항해 '+nav.sequential+'건을 확인했습니다.',
 '* [대기권](./air/navigation.json)에서는 7개 행성의 진입과 이탈 '+air.trips+'회, 기압 제한 자동 복귀 '+air.recoveries+'회, 대기 중 워프 예약 '+air.queued+'회를 확인했습니다.',
 '* [궤도와 물리](./sim/physics.json)에서는 기준 위치와 속도, 관성, 지표 중력, 공전, 스윙바이를 확인했습니다.',
 '* 초기 점검에서 확인한 도로 셰이더 예약어 오류와 간판 그림이 서로 섞이던 문제를 수정했습니다. 표는 수정 후 재검사 결과입니다.',
 '',
 '## 화면 기록',
 '',
 '[착륙](./city/fullhd-landing.png) · [지상 이동](./city/fullhd-walk.png) · [호버](./city/fullhd-high.png) · [도시 사진](./city/fullhd-journal.png) · [이륙](./city/fullhd-takeoff.png) · [대기권 복귀](./city/fullhd-returned.png) · [우주 복귀](./city/fullhd-orbit.png) · [화성 도착](./city/fullhd-mars.png) · [모바일 세로](./city/phone-street.png) · [모바일 가로](./city/wide-street.png)',
 '',
 '이 도시는 지구 저고도 비행에서 들어갈 수 있는 가상 지구 구역입니다. 지구 일지에 마지막 도시 사진 한 장을 기존 우주·대기 사진과 별도로 보관합니다.'
];
fs.writeFileSync(path.join(__dirname,'CITY.md'),lines.join('\n')+'\n');
console.log('Passed',runs.length,'scenarios,',runs.reduce((s,r)=>s+r.shots.length,0),'screens');
