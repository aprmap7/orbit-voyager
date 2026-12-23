const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const read=n=>JSON.parse(fs.readFileSync(path.join(__dirname,'sim',n+'.json'),'utf8'));
const modes=['desktop','phone','wide','small','offline','fallback','gallery','tour'];
const labels=['PC 조작 · 토성 · 달 · 아케이드','아이폰 세로 · 천왕성','아이폰 가로 · 천왕성','소형 가로 · 천왕성','네트워크 차단 · HTML · 토성','13개 이미지 디코딩 실패 강제','천체와 벨트 24곳 렌더링','태양에서 카이퍼 벨트까지'];
const numeric=read('numeric'),tour=read('tour');
assert(numeric.passed);
const d=modes.map(read);
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname,'..',f))).digest('hex');
for(const r of d){
 assert(r.passed&&r.meta.logDepth);assert.equal(r.errors.length+r.http.length+r.badRequests.length,0);
 assert.equal(Object.keys(r.meta.maps).length,r.mode==='fallback'?0:13);
}
const sum=k=>tour.legs.reduce((s,l)=>s+l[k],0);
const gravity=read('physics'),logs=['desktop','phone','offline'].map(m=>read('log-'+m));
assert(gravity.passed&&logs.every(l=>l.passed&&l.restored)&&tour.visited===24);
const night=read('night'),brake=d[1].brake;
assert(night.passed&&night.gl===0&&night.fromJournal==='triton'&&logs[1].shortBrake&&logs[1].shortBoost);
assert(logs.every(l=>l.errors.length+l.http.length+l.failed.length===0));
assert(brake&&brake.finalKmS<1);
const out=[
 '# STARDRIFT 실제 우주 리얼리즘 1차 검증 결과',
 '',
 '2026년 12월 20일 · Windows · Playwright 헤드리스 Chrome · '+tour.meta.renderer,
 '',
 '## 실시간 비행',
 '',
 '1920×1080에서 태양부터 카이퍼 벨트까지 자동 워프 23회를 연속 실행했습니다. 모든 목적지에서 목표 근처로 접근한 뒤 상대 속도가 0 km/s로 내려갔습니다.',
 '',
 '- 워프 중 총 '+sum('frames').toLocaleString('en-US')+' 프레임, 측정 시간 '+(sum('ms')/1000).toFixed(2)+'초, 평균 '+tour.avgFPS.toFixed(2)+'fps',
 '- 전체 구간 최장 프레임 간격 '+Math.max(...tour.legs.map(l=>l.max)).toFixed(1)+'ms, 33.34ms 초과 '+sum('over33')+'회',
 '- 타이밍은 워프 중 requestAnimationFrame 간격을 사용합니다. 메뉴 전환, 첫 로딩, 정지 화면은 제외했습니다. 모니터의 실제 표시 프레임이나 기기별 최저 성능을 보장하는 수치는 아닙니다.',
 '',
 '| 도착지 | 프레임 | 평균 fps | 95백분위 간격 | 최장 간격 | 도착 속도 |',
 '| --- | ---: | ---: | ---: | ---: | ---: |',
 ...tour.legs.map((v,i)=>'| '+['수성','금성','지구','달','화성','포보스','데이모스','소행성대','목성','이오','유로파','가니메데','칼리스토','토성','타이탄','엔셀라두스','미마스','천왕성','티타니아','오베론','해왕성','트리톤','카이퍼 벨트'][i]+' | '+v.frames+' | '+(1000*v.frames/v.ms).toFixed(2)+' | '+v.p95.toFixed(1)+'ms | '+v.max.toFixed(1)+'ms | '+v.finish+' km/s |'),
 '',
 '## 입력과 렌더링',
 '',
 '| 상세 기록 | CSS 화면 | 지도 수 | 콘솔·예외 | HTTP 오류 | 요청 실패 | 결과 |',
 '| --- | --- | ---: | ---: | ---: | ---: | --- |',
 ...d.map((r,i)=>'| ['+labels[i]+'](sim/'+r.mode+'.json) | '+r.viewport.width+'×'+r.viewport.height+' | '+Object.keys(r.meta.maps).length+' | '+r.errors.length+' | '+r.http.length+' | '+r.badRequests.length+' | 통과 |'),
 '',
 'PC에서 방향키와 마우스 드래그, 수동 워프, 제동, 시점 전환, 일시정지·재개, 궤도선, 천체 정보, 워프 중단, 고리 통과와 아케이드 전환을 검사했습니다.',
 '',
 '모바일 검사는 데스크톱 GPU에서 iPhone 13 브라우저 설정과 Chrome 터치 이벤트를 사용했습니다. 실제 iPhone과 iOS Safari의 성능은 측정하지 않았습니다. 손가락 하나를 떼지 않은 채 오른쪽, 위, 왼쪽, 아래로 움직인 다음 두 번째 손가락으로 부스터를 눌렀습니다. 데드존, 이동량별 반응, 기체 방향 변화, 손을 뗀 후 기울기 복귀, 감속, 스크롤·줌 방지와 화면 회전을 검사했습니다.',
 '',
 '| 화면 | 오른쪽 요 | 위 피치 | 왼쪽 요 | 아래 피치 | 워프 평균 | 최장 간격 |',
 '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
 ...d.slice(1,4).map(r=>'| '+r.viewport.width+'×'+r.viewport.height+' | '+[r.measures[2].yaw,r.measures[3].pitch,r.measures[4].yaw,r.measures[5].pitch].map(x=>x.toFixed(3)).join(' | ')+' | '+r.warp.avgFPS.toFixed(2)+'fps | '+r.warp.max.toFixed(1)+'ms |'),
 '',
 '요와 피치는 조향 입력이 반영된 정규화 값입니다. 각 입력에서 실제 방향 쿼터니언도 기록했습니다. 오프라인 검사는 네트워크를 차단한 채 file URL로 HTML을 열었습니다. 폴백 검사는 이미지 13개를 모두 해독할 수 없는 데이터로 바꿔 셰이더만 사용하는 상태로 실행했습니다.',
 '',
 '세로 화면에서 감속 버튼을 약 '+(brake.ms/1000).toFixed(2)+'초 누르자 '+brake.initialKmS.toFixed(2)+' km/s에서 '+brake.finalKmS.toFixed(2)+' km/s로 감속했습니다. 짧은 탭으로 공전 시간 배율을 600배에서 1배로 되돌리고 다시 가속하는 것도 확인했습니다. 1배와 600배에서 같은 조향 입력을 넣었을 때 회전각은 각각 '+gravity.steering.map(a=>(a*180/Math.PI).toFixed(2)+'°').join(', ')+'였습니다.',
 '',
 '## 지구 밤면과 사진 내보내기',
 '',
 '[지구의 밤면](sim/earth-night.png)을 1인칭으로 렌더링했습니다. 화면 중앙 반경 190픽셀 안에서 RGB의 합이 55 미만인 어두운 픽셀이 '+(night.night.dark*100).toFixed(1)+'%였고 밝은 주황색 계열 픽셀은 '+night.night.warmLightPixels.toLocaleString('en-US')+'개였습니다. 일지에서 사진을 내려받아 JPEG로 해독한 뒤 미방문 항목에서 트리톤까지 직접 워프했습니다. [상세 기록](sim/night.json)',
 '',
 '## 탐사 일지',
 '',
 '연속 비행으로 24곳을 모두 방문한 뒤 페이지를 다시 열어 24개 도장을 확인했습니다. 별도의 양쪽 시점 저장 검사에서 48개 사진의 저장 공간 사용량은 '+logs[0].storage.chars.toLocaleString('en-US')+'자였습니다. 촬영·다시 열기·공전 진입·시간 배율 전환을 PC와 터치 화면에서 점검했습니다.',
 '',
 ...logs.map(l=>'[일지 기록 '+l.mode+'](sim/log-'+l.mode+'.json) · 사진 '+l.photoStats.map(p=>p.width+'×'+p.height).join(', ')+' · 복원 성공 · 콘솔 및 HTTP 오류 '+(l.errors.length+l.http.length)+'건  '),
 '',
 '[방문 도감](sim/log-desktop-all.png) · [1인칭 사진](sim/log-phone-cockpit.png) · [3인칭 사진](sim/log-desktop-photo.png)',
 '',
 '## 수치 검사',
 '',
 '기준 시각의 JPL 상태벡터 6건과 비교했습니다. 추진력 없이 기수만 회전하자 기수 각도는 '+(gravity.inertia.noseAngle*180/Math.PI).toFixed(1)+'도 변했고 속도 방향의 변화는 0.001도 미만이었습니다. 지구 한 바퀴를 돌 때 지구 중심까지의 거리는 '+gravity.orbit.min.toFixed(2)+'~'+gravity.orbit.max.toFixed(2)+' km였습니다. 자유 비행 스윙바이는 고도 '+Math.round(gravity.flyby.minAltitudeKm).toLocaleString()+' km에서 가장 가까웠고, 진입·이탈 방향 차이는 '+gravity.flyby.turnDegrees.toFixed(2)+'도였습니다. [물리량과 비교 기록](sim/physics.json)',
 '',
 '30Hz와 60Hz에서 총 '+numeric.pairs+'개 출발·도착 조합, 순차 이동 '+numeric.sequential+'회, 토성·천왕성 고리 통과 '+numeric.rings+'회를 검사했습니다. 수동 가속으로 천체에 접근할 때 가장 작은 안전 고도는 '+numeric.minClearanceKm.manual.toFixed(2)+'km였습니다. [수치 기록](sim/numeric.json)',
 '',
 '[천체별 화면](sim/realism.png) · [세로 터치](sim/phone-drag.png) · [가로 터치](sim/wide-drag.png) · [토성 고리](sim/desktop-ring.png) · [오프라인](sim/offline-play.png) · [대체 셰이더](sim/fallback-play.png)',
 '',
 '검사한 STARDRIFT.html의 SHA-256은 `'+hash('STARDRIFT.html')+'`입니다.',
 ''];
fs.writeFileSync(path.join(__dirname,'RESULTS.md'),out.join('\n'));
console.log(out.slice(0,11).join('\n'));

