// Rebuild the Korean test report from measured Playwright data.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=name=>JSON.parse(fs.readFileSync(path.join(__dirname,name+'.json'),'utf8'));
const pc=read('journey'),phone=read('journey-mobile'),drag=read('drag/report'),layout=read('mobile/report');
const checks=read('checks');
for(const sample of [pc,phone,drag,layout,checks]){
  assert(sample.passed&&sample.errors.length===0);
}
for(const sample of [pc,phone]){
  assert.equal(sample.bySector.length,11);
  assert.equal(sample.completed,true);
  assert(sample.edgeSeen&&sample.boosted&&sample.fired&&sample.held);
}
const fmt=(n,d=2)=>n.toFixed(d);
const table=(labels,rows)=>['| '+labels.join(' | ')+' |','|'+labels.map(()=> '---').join('|')+'|',...rows.map(row=>'| '+row.join(' | ')+' |')].join('\n');
const dims=s=>s.viewport.join(' × ');
const lines=[
  '# STARDRIFT 태양계 버전 검증 결과',
  '## 전체 항로 실시간 완주',
  '헤드리스 Chrome '+pc.browser+'에서 두 테스트를 차례로 실행했습니다. PC는 Shift와 F를 누른 채, 모바일은 화면의 부스터와 발사 버튼을 두 손가락으로 누른 채 아케이드 모드로 비행했습니다. 태양부터 마지막 워프까지 게임 시간을 건너뛰지 않았습니다.',
  table(['환경','시간(초)','프레임 수','평균 FPS','95백분위(ms)','최대(ms)','33.4ms 초과','오류'],[pc,phone].map((s,i)=>[
    (i?'아이폰 13 에뮬레이션 ':'PC ')+dims(s),fmt(s.seconds),s.frames,fmt(s.avgFPS),fmt(s.p95ms,1),fmt(s.maxMs,1),s.over33ms,s.errors.length])),
  '프레임 간격은 브라우저의 requestAnimationFrame 콜백으로 측정했습니다. 모바일은 PC의 GPU를 사용한 화면 및 터치 에뮬레이션입니다. 실제 아이폰의 Safari 성능이나 기기 발열을 측정한 결과로 해석할 수 없습니다.',
  '사용한 렌더러는 '+pc.renderer+'입니다.',
  '## 구간별 기록',
  table(['구간','PC 평균 FPS','PC 최대 간격(ms)','모바일 평균 FPS','모바일 최대 간격(ms)'],pc.bySector.map((s,i)=>{
    const m=phone.bySector[i];assert.equal(s.name,m.name);
    return [s.name,fmt(s.avgFPS),fmt(s.maxMs,1),fmt(m.avgFPS),fmt(m.maxMs,1)];
  })),
  '## 터치 조향',
  '화면 왼쪽의 빈 곳에 손가락을 한 번 댄 뒤, 손을 떼지 않고 오른쪽 → 위 → 왼쪽 → 아래로 조작했습니다. 아래 표는 방향별 기체의 가로 및 세로 속도와 손을 뗀 뒤의 자세를 나타냅니다.',
  table(['화면','오른쪽 vx','위 vy','왼쪽 vx','아래 vy','복귀 후 피치(rad)','브레이크 속도(km/s)'],drag.cases.map(c=>{
    const s=c.samples;
    assert(c.passed&&c.continuous.length===1&&c.continuous[0].trusted);
    return [c.width+' × '+c.height,fmt(s.right.vx),fmt(s.up.vy),fmt(s.left.vx),fmt(s.down.vy),fmt(s.rest.pitch,3),fmt(s.braking.speed,1)];
  })),
  '데드존, 이동량별 반응, 회전 방향, 관성 복귀, 조향 중 가속 및 발사, 브레이크, 터치 취소를 확인했습니다. 스크롤 위치와 확대 배율이 바뀌지 않았습니다.',
  '화면 배치와 조작을 확인한 크기는 '+layout.cases.map(c=>c.width+'×'+c.height).join(', ')+'입니다. 비행 중 화면 회전과 노치 및 홈 표시줄을 고려한 여백도 확인했습니다.',
  '## 화면 기록',
  '![태양에서 태양권 계면까지](solar-review.png)',
  '![조종과 부스터, 레이저 동시 사용](drag/844x390-boost-fire.png)',
  '원본 기록은 [PC](journey.json), [모바일](journey-mobile.json), [드래그](drag/report.json), [화면 배치](mobile/report.json)에서 볼 수 있습니다.'
];
fs.writeFileSync(path.join(__dirname,'RESULTS.md'),lines.join('\n\n')+'\n');
console.log('Verified reports and wrote qa/RESULTS.md');
