# ORBIT VOYAGER 이미지와 라이선스

## 태양계 탐사

태양, 여덟 행성, 달, 지구 구름·야간 지도와 토성 고리에 [Solar System Scope의 공개 지도](https://www.solarsystemscope.com/textures/)를 사용했습니다. 원제작자는 INOVE이며 [Creative Commons 저작자표시 4.0 국제 라이선스](https://creativecommons.org/licenses/by/4.0/)를 적용합니다. 제작자는 NASA의 영상 및 고도 자료를 바탕으로 색을 조절하고 관측되지 않은 일부 지역을 주변과 어울리도록 채웠습니다. 게임의 대기, 반사광, 구름 움직임, 플레어, 표면 요철과 야간 조명은 추가로 합성됩니다. 달을 제외한 위성 12개의 표면은 물질별 색, 얼음 균열, 충돌구와 대기 등을 절차적으로 표현합니다. 실제 지형 측량 지도와 차이가 있습니다.

게임의 **조작법**에서도 출처와 라이선스를 확인할 수 있습니다. 배포판은 `dist/assets/maps`의 파일을 같은 사이트에서 읽으며, 오프라인 HTML은 동일한 지도를 파일 안에 포함합니다. 실행 중 이미지 공급자에게 접속하지 않습니다.

| 게임 파일 | 원본 | 게임에서의 처리 |
| --- | --- | --- |
| sun.jpg | [태양](https://www.solarsystemscope.com/textures/download/2k_sun.jpg) | 광구 셰이더와 혼합 |
| mercury.jpg | [수성](https://www.solarsystemscope.com/textures/download/2k_mercury.jpg) | 광원과 충돌구 음영 적용 |
| venus.jpg | [금성 상층 대기](https://www.solarsystemscope.com/textures/download/2k_venus_atmosphere.jpg) | 구름 흐름과 합성 |
| earth.jpg | [지구 주간 지도](https://www.solarsystemscope.com/textures/download/8k_earth_daymap.jpg) | 원본을 4096×2048 JPEG로 축소 |
| night.jpg | [지구 야간 지도](https://www.solarsystemscope.com/textures/download/2k_earth_nightmap.jpg) | 밤면의 도시 조명에 적용 |
| clouds.jpg | [지구 구름](https://www.solarsystemscope.com/textures/download/2k_earth_clouds.jpg) | 밝기를 구름의 투명도로 변환 |
| moon.jpg | [달](https://www.solarsystemscope.com/textures/download/2k_moon.jpg) | 충돌구 음영 적용 |
| mars.jpg | [화성](https://www.solarsystemscope.com/textures/download/2k_mars.jpg) | 지형과 대기 합성 |
| jupiter.jpg | [목성](https://www.solarsystemscope.com/textures/download/2k_jupiter.jpg) | 구름층과 혼합 |
| saturn.jpg | [토성](https://www.solarsystemscope.com/textures/download/2k_saturn.jpg) | 고리 그림자 합성 |
| rings.png | [토성 고리](https://www.solarsystemscope.com/textures/download/8k_saturn_ring_alpha.png) | 알파 채널을 유지해 4096×10 방사형 띠로 축소 |
| uranus.jpg | [천왕성](https://www.solarsystemscope.com/textures/download/2k_uranus.jpg) | 기울어진 고리는 별도 생성 |
| neptune.jpg | [해왕성](https://www.solarsystemscope.com/textures/download/2k_neptune.jpg) | 폭풍과 대기 합성 |

모바일은 메모리 사용량을 줄이기 위해 폭 2048px을 넘는 지도만 디코딩 후 2048px로 축소합니다. 읽지 못하는 지도는 각 천체 자체 셰이더가 대신 그립니다.

태양광은 거리 제곱에 반비례해 감쇠하며, 외행성이 보이도록 카메라 노출을 일부 보정합니다. 행성의 그림자와 고리의 그늘은 광원 방향과 고리 면에서 계산합니다. 실제 사진의 절대 광도를 재현하는 모형은 아닙니다.

## 지구 진입 장면

- 궤도에서 보이는 실제 지구 지도에 야간 조명과 광역 도로를 더했습니다. 상공의 고리형 시설과 미래도시는 `dist/arcology.js`, 입체 구름층과 지표의 간선도로는 `dist/clouds.js`에서 생성합니다. 새 로고는 `dist/assets/voyager.svg`에 벡터 경로로 저장했습니다.

## 미르시티 탐사원

- [Three.js r180 공식 예제 Soldier.glb](https://github.com/mrdoob/three.js/blob/r180/examples/models/gltf/Soldier.glb)를 `dist/assets/Soldier.glb`에 원본 그대로 보관합니다. 크기는 2,160,468바이트이며 SHA-256은 `DFB230FC1F942F259DD00281A1186953AD602FC5D69067CE63E24B2AA439736B`입니다.
- Three.js r180의 GLTFLoader로 읽고 원본의 Idle, Walk, Run, TPose를 AnimationMixer로 혼합합니다. 비행 자세, 추진기, 발광 바이저와 바닥 그림자는 게임 실행 중 적용합니다. 도로의 호버카와 빗물 효과는 프로젝트에서 생성합니다.
- 오프라인 파일에는 같은 바이너리가 포함됩니다. 모델을 불러올 때 외부 서비스나 계정이 필요하지 않습니다.

## 미르시티 시민

- `dist/assets/Citizens.glb`는 [Three.js r180 공식 예제](https://github.com/mrdoob/three.js/tree/r180/examples/models/gltf)의 두 모델을 바탕으로 만들었습니다. 크기는 901,168바이트이며 SHA-256은 `788CC392225ADDE75295B78102EF4ACE7F3D56D20A08893897D9BEF52D590AA4`입니다.

| 원본 | 크기 | SHA-256 |
| --- | ---: | --- |
| [Xbot.glb](https://github.com/mrdoob/three.js/blob/r180/examples/models/gltf/Xbot.glb) | 2,930,032바이트 | `002F8D269DE68E5DCE3D25195CAF390D1AA359BBFAAE3FCF4C8DC78EC36C3BA5` |
| [Michelle.glb](https://github.com/mrdoob/three.js/blob/r180/examples/models/gltf/Michelle.glb) | 3,276,888바이트 | `7A87E15A99CCBC5E5877BE66E1E4ECAE0A581ADCAFA0CCE1A5569F49909E968E` |

- 뼈대를 22개 관절로 줄이고 옷차림 네 가지(코트, 패딩, 안드로이드, 미셸)를 각각 세 단계 정밀도로 만들었습니다. 삼각형 수는 가까운 거리 4,700~5,848개, 중간 거리 1,399~2,306개, 먼 거리 362~634개입니다. 코트와 패딩, 모자, 가방 같은 의상은 프로젝트에서 모델링했습니다. 대기, 걷기, 달리기, 끄덕임, 고개 젓기, 우산 들고 서기와 걷기, 휴대폰 보기의 여덟 동작이 들어 있습니다. 만드는 과정은 `tools/citizens.mjs`에 있으며 게임 실행에는 필요하지 않습니다.
- 두 원본의 관절 이름은 Adobe Mixamo 형식입니다. [Adobe 안내](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html)는 Mixamo 캐릭터와 애니메이션을 게임을 비롯한 개인·상업 프로젝트에 로열티 없이 쓸 수 있다고 설명합니다. 게임의 일부로 사용하고, 모델 파일만 따로 재배포하거나 판매하지 마세요.
- 시민 파일을 읽지 못하면 `Soldier.glb`가 시민 역할을 대신합니다. 오프라인 HTML에도 같은 파일이 포함됩니다.

## 모형과 효과

- [천문 자료 출처 및 모형의 한계](SOURCES.md)에 태양계 위치 계산법을 기록했습니다.
- 기체와 조종석은 `dist/ship.js`에서 모델링하며, 효과음과 음악은 `dist/audio.js`에서 Web Audio API로 합성합니다. 배경 은하수, 별빛과 부유 암석은 절차적으로 생성합니다.
- Three.js r180 및 예제 모듈은 MIT 라이선스이며 `dist/vendor/THREE-LICENSE.txt`에 전문이 있습니다. FXAA는 WebGL 2에서 밉 레벨을 명시하도록 수정했습니다.
- Pretendard Variable과 Orbitron은 SIL Open Font License 1.1을 따릅니다. 라이선스는 `dist/assets/Pretendard-OFL.txt` 및 `dist/assets/Orbitron-OFL.txt`에 있습니다.
- 오프라인 HTML에도 라이선스와 출처를 포함했습니다.

