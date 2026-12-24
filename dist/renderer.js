import * as T from './vendor/three.module.min.js';
import {EffectComposer} from './vendor/postprocessing/EffectComposer.js';
import {RenderPass} from './vendor/postprocessing/RenderPass.js';
import {UnrealBloomPass} from './vendor/postprocessing/UnrealBloomPass.js';
import {ShaderPass} from './vendor/postprocessing/ShaderPass.js';
import {FXAAShader} from './vendor/shaders/FXAAShader.js';
import {OutputPass} from './vendor/postprocessing/OutputPass.js';
import {createSky} from './sky.js';
import {createShip,createCockpit} from './ship.js';
import {createSpace} from './space.js';
import {createClouds} from './clouds.js';
import {follow} from './city-camera.js';
import {createMetropolis} from './metropolis.js';

export async function createRenderer(canvas,quality,nav) {
  const renderer=new T.WebGLRenderer({canvas,powerPreference:'high-performance',alpha:false,antialias:false,stencil:false,logarithmicDepthBuffer:true});
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.04;
  const camera=new T.PerspectiveCamera(46,innerWidth/innerHeight,.12,5200);
  // Some older WebKit devices expose WebGL 2 but only byte color targets.
  // The scene, bloom chain and warm-up draw must all use a renderable format.
  const hdr=renderer.extensions.has('EXT_color_buffer_float')||
            renderer.extensions.has('EXT_color_buffer_half_float');
  const targetType=hdr?T.HalfFloatType:T.UnsignedByteType;
  const composer=new EffectComposer(renderer,new T.WebGLRenderTarget(64,64,{type:targetType}));
  const foreground=new T.Scene(),primary=new RenderPass(new T.Scene(),camera);
  const vessel=new RenderPass(foreground,camera);
  vessel.clear=false;vessel.clearDepth=true;vessel.enabled=true;
  composer.addPass(primary);
  // Blend the two live HDR worlds underneath the same ship, before bloom.
  const weather=new ShaderPass({
    uniforms:{tDiffuse:{value:null},clouds:{value:null},amount:{value:0},tick:{value:0},aspect:{value:1}},
    vertexShader:`varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 st;uniform sampler2D tDiffuse,clouds;uniform float amount,tick,aspect;
      void main(){
        float wave=4.*amount*(1.-amount);
        float band=smoothstep(0.,1.,amount+.17*wave*(st.y-.5));
        vec3 air=texture2D(clouds,st).rgb;
        vec3 city=texture2D(tDiffuse,st).rgb;
        vec3 vapour=vec3(.055,.104,.211)*pow(1.-abs(st.y-.57),3.)*wave;
        gl_FragColor=vec4(mix(city,air,band)+vapour*.19,1.);
      }`
  });
  weather.enabled=false;composer.addPass(weather);composer.addPass(vessel);
  const bloom=new UnrealBloomPass(new T.Vector2(640,360),.34,.22,hdr?1.18:.81);
  for(const target of [bloom.renderTargetBright,...bloom.renderTargetsHorizontal,...bloom.renderTargetsVertical]){
    target.texture.type=targetType;
    target.depthBuffer=false;
  }
  // The blur chain would spread a single undefined texel over the whole frame.
  const bright=bloom.materialHighPassFilter;
  bright.fragmentShader=bright.fragmentShader.replace('float v = luminance','if(any(isnan(texel))||any(isinf(texel)))texel=vec4(0.);float v = luminance');
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const fxaa=new ShaderPass(FXAAShader);
  composer.addPass(fxaa);
  const skyGroup=new T.Group();
  const sky=await createSky(skyGroup,nav.orientation);
  const space=createSpace(nav,skyGroup,navigator.maxTouchPoints>0,renderer);
  const clouds=createClouds(renderer,foreground,space,nav,targetType,navigator.maxTouchPoints>0);
  const metro=await createMetropolis(renderer,targetType,navigator.maxTouchPoints>0);
  weather.uniforms.clouds.value=clouds.layer.texture;
  const ship=createShip(),cockpit=createCockpit();foreground.add(camera,ship.group);
  camera.add(cockpit);
  const view={quality,scale:1,ratio:1,width:0,height:0,aspect:0,cssWidth:0,cssHeight:0};
  let needsResize=false,appliedQuality='';
  function resize(){
    const w=canvas.clientWidth||innerWidth,h=canvas.clientHeight||innerHeight;
    if(!w||!h)return;
    needsResize=false;
    view.cssWidth=w;view.cssHeight=h;
    const pixelCap=({low:780000,mid:1500000,high:3900000,auto:2150000})[view.quality];
    const scale=view.quality==='auto'?view.scale:({low:.72,mid:1,high:1.35})[view.quality];
    view.ratio=Math.min(devicePixelRatio,Math.sqrt(pixelCap/w/h),1.5)*scale;
    if(view.quality==='high')view.ratio=Math.min(view.ratio,Math.sqrt(pixelCap/w/h),1.65);
    const width=Math.max(64,Math.round(w*view.ratio)),height=Math.max(64,Math.round(h*view.ratio));
    view.aspect=camera.aspect=w/h;
    camera.updateProjectionMatrix();
    if(width===view.width&&height===view.height&&view.quality===appliedQuality)return;
    appliedQuality=view.quality;view.width=width;view.height=height;
    if(canvas.width!==width||canvas.height!==height)renderer.setSize(width,height,false);
    fxaa.uniforms.resolution.value.set(1/view.width,1/view.height);
    fxaa.enabled=view.quality!=='low';
    composer.setSize(view.width,view.height);
    const sample=view.quality==='high'?.88:view.quality==='low'?.38:.56;
    bloom.setSize(Math.max(64,Math.round(view.width*sample)),Math.max(64,Math.round(view.height*sample)));
  }
  const primer=new T.WebGLRenderTarget(32,24,{type:targetType});
  ship.group.position.z=-12;
  // Scenes are only ever drawn offscreen. Compiling with that target set avoids
  // a second, unused set of programs in the canvas colour space.
  renderer.setRenderTarget(primer);
  await Promise.all([renderer.compileAsync(foreground,camera),renderer.compileAsync(metro.scene,metro.camera)]);
  renderer.setRenderTarget(primer);renderer.render(foreground,camera);
  space.prime();
  clouds.prime();
  // A link-only compile does not upload the sign atlas or exercise the first
  // instanced skin draw on ANGLE. Prime the entire transfer while loading.
  metro.prime(primer);
  weather.render(renderer,primer,clouds.layer);
  renderer.setRenderTarget(null);primer.dispose();
  // Rotation and Safari toolbar changes can emit several resize notifications
  // before layout settles. Reallocate only once, immediately before drawing.
  resize();
  const requestResize=()=>{needsResize=true;};
  window.addEventListener('resize',requestResize);
  window.visualViewport?.addEventListener('resize',requestResize);
  function render(f,t,menu,sector,fpsView,reduced,pan) {
    if(needsResize)resize();
    const walk=menu?null:nav.city;
    weather.enabled=false;
    ship.reveal(1);cockpit.scale.setScalar(1);
    const aspect=view.aspect, portrait=aspect<=1;
    const boost=menu?0:f.boost;
    const cockpitMode=fpsView&&!menu;
    const earth=!menu&&nav.air?.kind===0;
    const heat=menu?0:nav.air?.heat??nav.contactHeat;
    const jitter=reduced?0:boost*.012+heat*(earth?.075:.047);
    // Fit the six-unit wingspan at its rear tips (z≈2) to 59% of a phone's
    // Keep the same wing framing throughout the descent.
    // Keep the full FOV kick under boost, with less lag at the screen edges.
    const narrow=T.MathUtils.smoothstep(1-aspect,0,.31);
    const x=0;
    const y=0;
    const z=menu?0:cockpitMode?-.8:Math.max(11.8,1.98+9.35/aspect);
    const rise=narrow?z*T.MathUtils.lerp(3.34/11.8,.219,narrow):3.34;
    const fov=menu?46:(cockpitMode?68:57)+boost*16-f.brake*3+(earth&&!walk?heat*5.35:0);
    const tan=Math.tan(fov*Math.PI/360);
    camera.fov=fov;
    camera.position.set(x,y+(menu||cockpitMode?0:rise),z);
    camera.rotation.set(0,0,0,'YXZ');
    if(!menu){
      camera.position.x+=Math.sin(t*57)*jitter;
      camera.position.y+=Math.sin(t*87)*jitter;
      camera.rotation.x=(cockpitMode?0:-.044-narrow*.035)+f.pitch*.021;
      camera.rotation.y=f.yaw*-.032;
      camera.rotation.z=f.roll*(cockpitMode?.21:.055);
    }
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    ship.group.visible=!cockpitMode;cockpit.visible=cockpitMode;
    if(menu){
      const depth=10.5, height=tan*2*depth;
      const cx=portrait?.584:.691;
      const cy=portrait?.309:T.MathUtils.clamp(.647-(aspect-1.6)*.105,.59,.647);
      const size=Math.min(aspect*.386,portrait?.39:.65)*height/6;
      ship.group.scale.setScalar(size);
      ship.group.position.set((cx-.5)*height*aspect+pan.x*.08,(.5-cy)*height+Math.sin(t*.48)*.066+pan.y*.057,-depth);
      ship.group.rotation.set( .235+Math.sin(t*.32)*.022,-1.235+Math.sin(t*.18)*.04+pan.x*.031,-.29+Math.sin(t*.39)*.033,'YXZ');
    }else{
      ship.group.scale.setScalar(1);
      ship.group.position.set(0,Math.sin(2.3*t)*.032,0);
      ship.group.rotation.set(f.pitch*.19,f.yaw*-.22,f.roll,'YXZ');
    }
    ship.update(t,boost,menu?.67:.83+boost*.17-f.brake*.43);
    {
      if(walk){
        const eye=metro.camera;
        follow(walk,view,eye,t,reduced,cockpitMode,{fov,z,rise,narrow});
        primary.scene=metro.scene;primary.camera=eye;
        camera.position.copy(eye.position);camera.quaternion.copy(eye.quaternion);camera.fov=eye.fov;
        camera.updateProjectionMatrix();camera.updateMatrixWorld();
        ship.group.visible=walk.shipAlpha>.0001;cockpit.visible=walk.cabin>.001;
        if(ship.group.visible){
          ship.reveal(walk.shipAlpha);
          ship.group.position.set(walk.x,walk.shipY+walk.shipBob,walk.z);
          ship.group.rotation.set(walk.shipPitch,walk.shipYaw,walk.shipRoll,'YXZ');
          const climb=T.MathUtils.smoothstep(walk.q,2.39,3.62)*(1-T.MathUtils.smoothstep(walk.q,5.51,7.51));
          ship.update(t,climb*.4,.82+.28*climb);
        }
        if(cockpit.visible)cockpit.scale.set(1+.99*(1-walk.cabin),1+.99*(1-walk.cabin),1);
        if(walk.airMix>0){
          space.render(view,t,menu,sector,pan,eye.fov,cockpitMode);
          const airScene=clouds.render(view,camera,t,cockpitMode,menu,reduced);
          if(walk.airMix>=1){primary.scene=airScene;primary.camera=space.camera;}
          else{
            weather.enabled=true;weather.uniforms.amount.value=walk.airMix;
            weather.uniforms.tick.value=walk.clock;weather.uniforms.aspect.value=view.aspect;
          }
        }
        if(walk.airMix<1)metro.render(walk,view,reduced);
        bloom.strength=.52-.22*walk.airMix;bloom.radius=.31-.09*walk.airMix;
        composer.render();
        return walk.stage==='street'?metro.pointer(walk,view):{visible:false};
      }
      primary.camera=space.camera;bloom.radius=.22;
      const marker=space.render(view,t,menu,sector,pan,fov,cockpitMode);
      primary.scene=clouds.render(view,camera,t,cockpitMode,menu,reduced);
      sky(t,sector,menu,boost,nav.travel,menu?pan.x*.3:nav.yaw*.5,menu?pan.y*.3:nav.pitch*.5,aspect,view.height,0,menu?0:fov);
      bloom.strength=(sector===0?.38:earth?.43:.30)+boost*.13;
      composer.render();
      return marker;
    }
  }
  function setQuality(q) {view.quality=q;view.scale=1;resize();}
  function adapt(ms){
    if(view.quality!=='auto')return;
    let scale=view.scale;
    if(ms>21)scale=Math.max(.56,scale*(ms>33?.82:.93));
    if(ms<17.7&&scale<1)scale=Math.min(1,scale+.045);
    if(scale!==view.scale){view.scale=scale;resize();}
  }
  return {render,setQuality,adapt,view,renderer,space,clouds,get metro(){return metro;}};
}

