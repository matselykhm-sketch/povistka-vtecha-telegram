import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { M, rand, pick } from './core.js';
import { human, pose, idle, makeCar, makeVan, flatten, sitting, HEROES, PATROLS } from './models.js';
import { LOCATIONS, buildLocation, paints, SL, LANE } from './world.js';

const $ = id => document.getElementById(id);
const V3 = THREE.Vector3;
const { clamp, lerp } = THREE.MathUtils;

const DEF={loc:'night',skin:0,best:0,sound:true,vib:true,gfx:'auto',fps:60,showFps:false,coins:0,stage:1,unlocked:1,owned:[0],up:{engine:0,aim:0,ammo:0,armor:0,watch:0},fx:{fog:true,bloom:true,particles:true,blur:true,grade:true}};
let S=structuredClone(DEF);
try{ const d=JSON.parse(localStorage.getItem('blokpost-v3')||'null'); if(d) S={...S,...d,up:{...S.up,...d.up},fx:{...S.fx,...d.fx}}; }catch(e){}
const save=()=>{ try{ localStorage.setItem('blokpost-v3',JSON.stringify(S)); }catch(e){} };
const byId=(list,id)=>list.find(q=>q.id===id)||list[0];

/* ================= renderer ================= */
let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias:false, powerPreference:'high-performance' }); }
catch(e){ $('load').textContent='Цей телефон або браузер не підтримує WebGL2.'; throw e; }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, 1, .3, 600);
const SUN = new V3(-.35,.22,-1).normalize();
const time={value:0};

/* ================= небо, світло, локації ================= */
const skyU={uTime:time,uSun:{value:SUN},uHor:{value:new V3()},uZen:{value:new V3()},uCloud:{value:new V3()},uSunC:{value:new V3()},uCover:{value:1}};
const skyMat=new THREE.ShaderMaterial({ side:THREE.BackSide, depthWrite:false, uniforms:skyU,
  vertexShader:`varying vec3 vD; void main(){ vD=position; gl_Position=(projectionMatrix*modelViewMatrix*vec4(position,1.)).xyww; }`,
  fragmentShader:`uniform float uTime,uCover; uniform vec3 uSun,uHor,uZen,uCloud,uSunC; varying vec3 vD;
  float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
  float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
  void main(){ vec3 d=normalize(vD); float y=max(d.y,0.); vec3 c=mix(uHor,uZen,pow(y,.38));
    vec2 q=d.xz/(y+.12)*1.6+uTime*.012; float cl=n(q)*.5+n(q*2.7)*.3+n(q*7.)*.2;
    c=mix(c,mix(uCloud,uZen*1.4,smoothstep(0.,.6,y)*.6),smoothstep(.45,.78,cl)*uCover);
    float s=max(dot(d,uSun),0.); c+=uSunC*(2.2*pow(s,700.)+.55*pow(s,9.)); gl_FragColor=vec4(c,1.); }` });
const sky=new THREE.Mesh(new THREE.SphereGeometry(400,24,12),skyMat); sky.frustumCulled=false; scene.add(sky);
const hemi=new THREE.HemisphereLight(); scene.add(hemi);
const sun=new THREE.DirectionalLight(); sun.shadow.mapSize.set(1024,1024);
Object.assign(sun.shadow.camera,{left:-12,right:12,top:20,bottom:-12,near:1,far:80}); sun.shadow.bias=-.0006; sun.shadow.normalBias=.04; scene.add(sun,sun.target);
const rim=new THREE.DirectionalLight(0x8fb4ff,.9); rim.position.set(.6,.5,1); scene.add(rim);
const pm=new THREE.PMREMGenerator(renderer);
let envRT=null, world=null, loc=null;
const poolMat=(()=>{ const c=document.createElement('canvas'); c.width=c.height=64; const g=c.getContext('2d'), gr=g.createRadialGradient(32,32,0,32,32,32); gr.addColorStop(0,'#fff'); gr.addColorStop(1,'#000'); g.fillStyle=gr; g.fillRect(0,0,64,64);
  return new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),color:0x6a3a10,blending:THREE.AdditiveBlending,transparent:true,depthWrite:false}); })();
const poolGeo=new THREE.PlaneGeometry(9,9).rotateX(-Math.PI/2);

/* ================= GPU-частинки (вершинний шейдер) ================= */
const PN=24000, NB=8;
const pU={ uTime:time, uCam:{value:new V3()}, uDepth:{value:null}, uRes:{value:new THREE.Vector2()}, uScale:{value:1}, uWeather:{value:0},
  uB:{value:Array.from({length:NB},()=>new THREE.Vector4(0,0,0,-99))}, uBC:{value:Array.from({length:NB},()=>new V3())} };
const pGeo=new THREE.BufferGeometry();
{ const s=new Float32Array(PN*4); for(let i=0;i<PN;i++) s.set([Math.random(),Math.random(),Math.random(),Math.random()],i*4); pGeo.setAttribute('seed',new THREE.BufferAttribute(s,4)); pGeo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(PN*3),3)); }
const pMat=new THREE.ShaderMaterial({ uniforms:pU, transparent:true, depthWrite:false, depthTest:false, blending:THREE.AdditiveBlending,
  vertexShader:`attribute vec4 seed; uniform float uTime,uScale; uniform int uWeather; uniform vec3 uCam,uBC[${NB}]; uniform vec4 uB[${NB}]; varying vec3 vC; varying float vZ,vT;
  void main(){ vec3 p=vec3(0.); float size=0.; vC=vec3(0.); vT=0.;
    if(seed.w<.65){ if(uWeather<3){
      p.x=seed.x*30.-15.; p.z=uCam.z-mod(uCam.z-seed.z*40.,40.)+3.;
      if(uWeather==0){ if(seed.w<.35){ p.y=mod(seed.y*16.-uTime*(13.+seed.z*5.),16.); p.x+=p.y*.08; vT=1.; size=.3; vC=vec3(.065,.08,.12); } }
      else if(uWeather==1){ p.y=mod(seed.y*12.-uTime*(1.+seed.z),12.); p.x+=sin(uTime*1.3+seed.z*30.)*.7; size=.045+seed.w*.05; vC=vec3(.45,.5,.62); }
      else if(seed.w<.12){ p.y=mod(seed.y*7.-uTime*.12,7.); p.x+=sin(uTime*.6+seed.z*30.)*1.2; size=.03; vC=vec3(.5,.4,.2); } } }
    else if(seed.w<.68){ if(uWeather==0||uWeather==2){ float t=uTime*(.4+seed.y*.5); p=vec3(seed.x*24.-12.+sin(t*2.+seed.z*20.)*1.4, mod(seed.y*9.-t*1.6,9.), 0.); p.z=uCam.z-mod(uCam.z-seed.z*60.,60.)+4.; vT=2.; size=.085; vC=vec3(.2,.07,.015)*(.4+seed.x); } }
    else { int i=int(mod(floor(fract(seed.w*97.)*${NB}.),${NB}.)); vec4 b=uB[i]; float age=uTime-b.w, life=.25+seed.y*.6;
      float a=seed.x*6.2832, up=seed.z*2.-1.; vec3 dir=vec3(cos(a)*sqrt(1.-up*up),abs(up),sin(a)*sqrt(1.-up*up));
      p=b.xyz+dir*(1.-exp(-age*3.))*(.3+seed.y*1.6); p.y=max(.03,p.y-age*age*2.5); if(age<life&&seed.y<.6){ vC=uBC[i]*(1.-age/life)*.6; size=.04; } }
    vec4 mv=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; vZ=-mv.z; gl_PointSize=(size>0.&&vZ>1.5)?clamp(size*uScale/vZ,1.,40.):0.; }`,
  fragmentShader:`uniform sampler2D uDepth; uniform vec2 uRes; varying vec3 vC; varying float vZ,vT;
  void main(){ float d=texture2D(uDepth,gl_FragCoord.xy/uRes).x; float z=(.3*600.)/(600.-d*(600.-.3)); if(vZ>z) discard; vec2 q=gl_PointCoord-.5; float a;
    if(vT>1.5) a=step(length(q*vec2(1.,1.8)),.42); else if(vT>.5) a=(1.-smoothstep(.02,.09,abs(q.x+q.y*.08)))*(1.-abs(q.y)*2.); else a=max(0.,1.-length(q)*2.)*1.6;
    if(a<=0.) discard; gl_FragColor=vec4(vC*a,1.); }` });
const pScene=new THREE.Scene(); { const p=new THREE.Points(pGeo,pMat); p.frustumCulled=false; pScene.add(p); }
let bi=0;
function burst(x,y,z,r,g,b){ pU.uB.value[bi].set(x,y,z,time.value); pU.uBC.value[bi].set(r,g,b); bi=(bi+1)%NB; }

/* ================= постобробка ================= */
const opt={type:THREE.HalfFloatType,depthBuffer:false};
let sceneRT=null;
const fogRT=new THREE.WebGLRenderTarget(2,2,opt), compRT=new THREE.WebGLRenderTarget(2,2,opt), blurRT=new THREE.WebGLRenderTarget(2,2,opt);
const bloom=new UnrealBloomPass(new THREE.Vector2(256,256),.5,.5,1.05);
const pass=(uniforms,fragmentShader)=>new THREE.ShaderMaterial({uniforms,fragmentShader,depthTest:false,depthWrite:false,vertexShader:`varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`});
const noise3D=(()=>{ const N=32,d=new Uint8Array(N*N*N); for(let i=0;i<d.length;i++) d[i]=Math.random()*255; const t=new THREE.Data3DTexture(d,N,N,N); t.format=THREE.RedFormat; t.minFilter=t.magFilter=THREE.LinearFilter; t.wrapS=t.wrapT=t.wrapR=THREE.RepeatWrapping; t.unpackAlignment=1; t.needsUpdate=true; return t; })();
const NL=8;
const fogU={tDepth:{value:null},tNoise:{value:noise3D},uInv:{value:new THREE.Matrix4()},uCam:{value:new V3()},uSun:{value:SUN},uTime:time,uSteps:{value:16},
  uAmb:{value:new V3()},uGlow:{value:new V3()},uLow:{value:.03},uBase:{value:.004},uLP:{value:Array.from({length:NL},()=>new V3())},uLC:{value:Array.from({length:NL},()=>new V3())}};
const fogMat=pass(fogU,`precision highp sampler3D; uniform sampler2D tDepth; uniform sampler3D tNoise; uniform mat4 uInv; uniform vec3 uCam,uSun,uAmb,uGlow,uLP[${NL}],uLC[${NL}]; uniform float uTime,uLow,uBase; uniform int uSteps; varying vec2 vUv;
void main(){ float d=texture(tDepth,vUv).x; vec4 w=uInv*vec4(vUv*2.-1.,d*2.-1.,1.); vec3 rd=w.xyz/w.w-uCam; float len=length(rd); rd/=len; if(d>=.99999) len=130.; len=min(len,130.);
  float jit=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); float N=float(uSteps); float T=1.; vec3 S=vec3(0.); vec3 glow=uGlow*pow(max(dot(rd,uSun),0.),6.)*.6;
  for(int i=0;i<24;i++){ if(i>=uSteps) break; float f=(float(i)+jit)/N; float t=f*f*len; float ds=(2.*float(i)+1.)/(N*N)*len; vec3 p=uCam+rd*t;
    vec3 q=p*.025+vec3(uTime*.015,0.,uTime*.01); float n=texture(tNoise,q).r*.65+texture(tNoise,q*2.7).r*.35;
    float dens=exp(-max(p.y,0.)*.16)*(uBase+uLow*smoothstep(.42,.75,n))*smoothstep(2.,14.,t);
    vec3 L=uAmb+glow; for(int k=0;k<${NL};k++){ vec3 lv=uLP[k]-p; L+=uLC[k]/(1.+dot(lv,lv)*.2); }
    float a=1.-exp(-dens*ds); S+=T*a*L; T*=1.-a; }
  gl_FragColor=vec4(S,T); }`);
const compU={tScene:{value:null},tFog:{value:fogRT.texture},uOn:{value:1},uTexel:{value:new THREE.Vector2()}};
const compMat=pass(compU,`uniform sampler2D tScene,tFog; uniform float uOn; uniform vec2 uTexel; varying vec2 vUv;
void main(){ vec3 c=texture2D(tScene,vUv).rgb; vec4 f=(texture2D(tFog,vUv+uTexel)+texture2D(tFog,vUv+uTexel*vec2(-1,1))+texture2D(tFog,vUv+uTexel*vec2(1,-1))+texture2D(tFog,vUv-uTexel))*.25; gl_FragColor=vec4(mix(c,c*f.a+f.rgb,uOn),1.); }`);
const mbU={tColor:{value:compRT.texture},tDepth:{value:null},uInv:fogU.uInv,uPrev:{value:new THREE.Matrix4()},uFocus:{value:new V3()},uAmt:{value:.5},uN:{value:6}};
const mbMat=pass(mbU,`uniform sampler2D tColor,tDepth; uniform mat4 uInv,uPrev; uniform vec3 uFocus; uniform float uAmt; uniform int uN; varying vec2 vUv;
void main(){ float d=texture2D(tDepth,vUv).x; vec4 w=uInv*vec4(vUv*2.-1.,d*2.-1.,1.); w/=w.w; vec4 p=uPrev*w; vec2 vel=(vUv-(p.xy/p.w*.5+.5))*uAmt;
  if(distance(w.xyz,uFocus)<1.5||p.w<=0.) vel=vec2(0.); float l=length(vel); if(l>.03) vel*=.03/l;
  vec3 c=vec3(0.); float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5; float n=float(uN);
  for(int i=0;i<10;i++){ if(i>=uN) break; c+=texture2D(tColor,vUv-vel*((float(i)+j)/(n-1.)-.5)).rgb; } gl_FragColor=vec4(c/n,1.); }`);
const gradeU={tColor:{value:compRT.texture},uTime:time,uHit:{value:0},uSafe:{value:0},uGrade:{value:1}};
const gradeMat=pass(gradeU,`uniform sampler2D tColor; uniform float uTime,uHit,uSafe,uGrade; varying vec2 vUv;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){ vec2 q=vUv-.5; float r2=dot(q,q); vec2 ca=q*r2*(.004+uHit*.03)*uGrade; vec3 c=vec3(texture2D(tColor,vUv-ca).r,texture2D(tColor,vUv).g,texture2D(tColor,vUv+ca).b);
  c=pow(aces(c*1.05),vec3(1./2.2)); float lum=dot(c,vec3(.2126,.7152,.0722)); vec3 g=c+mix(vec3(-.02,.008,.035),vec3(.045,.012,-.035),smoothstep(.15,.75,lum)); g=mix(vec3(lum),g,1.08); g=mix(g,g*g*(3.-2.*g),.25);
  g*=1.-r2*.55; g+=(fract(sin(dot(vUv*1000.+fract(uTime),vec2(12.9898,78.233)))*43758.5453)-.5)*.025; c=mix(c,g,uGrade);
  c=mix(c,vec3(.8,.05,.05),uHit*(r2*1.8+.05)); c=mix(c,vec3(.2,1.,.55),uSafe*r2*.6); gl_FragColor=vec4(c,1.); }`);
const quad=new FullScreenQuad(); const run=(m,t)=>{ quad.material=m; renderer.setRenderTarget(t); quad.render(renderer); };

/* ================= якість ================= */
// scale: частка роздільності; 120 FPS можливі лише на 120-Гц екрані
const PRESETS={
  low: {dpr:1.5, msaa:0, shadows:false, fog:6, steps:10, bloom:4, blur:5, parts:9000},
  mid: {dpr:2.0, msaa:0, shadows:true,  fog:4, steps:16, bloom:3, blur:6, parts:16000},
  high:{dpr:2.6, msaa:4, shadows:true,  fog:3, steps:24, bloom:2, blur:10,parts:24000},
};
let Q=PRESETS.mid, dynScale=1;
function applyQuality(){
  const weak=(navigator.deviceMemory||8)<=4||(navigator.hardwareConcurrency||8)<=4;
  Q=PRESETS[S.gfx]||(weak?PRESETS.low:PRESETS.mid); dynScale=1;
  if(sceneRT){ sceneRT.depthTexture.dispose(); sceneRT.dispose(); }
  sceneRT=new THREE.WebGLRenderTarget(2,2,{type:THREE.HalfFloatType,samples:Q.msaa,depthTexture:new THREE.DepthTexture(2,2,THREE.UnsignedIntType)});
  fogU.tDepth.value=mbU.tDepth.value=pU.uDepth.value=sceneRT.depthTexture; compU.tScene.value=sceneRT.texture;
  sun.castShadow=Q.shadows; world?.shadows(S.gfx==='high'); fogU.uSteps.value=Q.steps; mbU.uN.value=Q.blur; pGeo.setDrawRange(0,Q.parts);
  resize();
}
function resize(){
  const ratio=Math.max(.6,Math.min(devicePixelRatio,Q.dpr)*dynScale);
  renderer.setPixelRatio(ratio); renderer.setSize(innerWidth,innerHeight); camera.aspect=innerWidth/innerHeight; camera.fov=camera.aspect<1?74:58; camera.updateProjectionMatrix();
  const w=Math.floor(innerWidth*ratio), h=Math.floor(innerHeight*ratio);
  sceneRT.setSize(w,h); compRT.setSize(w,h); blurRT.setSize(w,h); fogRT.setSize(w/Q.fog|0,h/Q.fog|0); bloom.setSize(w*2/Q.bloom|0,h*2/Q.bloom|0); pU.uRes.value.set(w,h); compU.uTexel.value.set(.7/(w/Q.fog),.7/(h/Q.fog));
}
addEventListener('resize',()=>resize());

function setLocation(id){
  loc=byId(LOCATIONS,id);
  if(world){ world.segs.forEach(s=>scene.remove(s)); world.dispose(); }
  world=buildLocation(loc); world.shadows(S.gfx==='high');
  world.segs.forEach((s,i)=>{ scene.add(s); s.position.z=SL-i*SL; for(const l of s.userData.lamps){ const p=new THREE.Mesh(poolGeo,poolMat); p.position.set(l.x*.7,.02,l.z); s.add(p); } });
  const k=loc.sky; skyU.uHor.value.copy(k.hor); skyU.uZen.value.copy(k.zen); skyU.uCloud.value.copy(k.cloud); skyU.uSunC.value.copy(k.sunC); skyU.uCover.value=k.cover;
  SUN.set(...loc.sun[2]).normalize(); sun.color.set(loc.sun[0]); sun.intensity=loc.sun[1];
  hemi.color.set(loc.hemi[0]); hemi.groundColor.set(loc.hemi[1]); hemi.intensity=loc.hemi[2];
  fogU.uAmb.value.copy(loc.fog.amb); fogU.uGlow.value.copy(loc.fog.glow); fogU.uLow.value=loc.fog.low; fogU.uBase.value=loc.fog.base;
  pU.uWeather.value=loc.weather;
  const es=new THREE.Scene(); es.add(new THREE.Mesh(sky.geometry,skyMat));
  for(const [c,x,y,z,s] of [[[6,3,1],-60,15,-100,18],[[1,1.6,3],90,50,30,28],[[1.5,1.6,2],0,100,0,40]]){ const m=new THREE.Mesh(new THREE.SphereGeometry(s,10,6),new THREE.MeshBasicMaterial({color:new THREE.Color(...c)})); m.position.set(x,y,z); es.add(m); }
  envRT?.dispose(); envRT=pm.fromScene(es,0,1,600); scene.environment=envRT.texture; scene.environmentIntensity=loc.env;
}

/* ================= звук ================= */
let ac;
function initAudio(){ try{ ac=ac||new AudioContext(); ac.resume(); }catch(e){} }
function beep(f,dur,type='sine',vol=.12,slide=1){ if(!ac||!S.sound) return; const o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime; o.type=type; o.frequency.setValueAtTime(f,t); o.frequency.exponentialRampToValueAtTime(f*slide,t+dur); g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(.001,t+dur); o.connect(g).connect(ac.destination); o.start(); o.stop(t+dur); }
const buzz=ms=>{ if(!S.vib) return; try{ navigator.vibrate?.(ms); }catch(e){} };

/* ================= моделі блокпоста ================= */
const std=(color,o={})=>new THREE.MeshStandardMaterial({color,roughness:.75,...o});
const red=std(0xc8241c,{roughness:.4}), white=std(0xe8e8e0), sand=std(0x8a7a54,{roughness:1}), navy=std(0x16213f), hivis=std(0xd8f020,{emissive:0x506000}),
  lightR=std(0x200000,{emissive:0xff1020,emissiveIntensity:4}), lightB=std(0x000020,{emissive:0x1040ff,emissiveIntensity:4});
const add=(g,geo,m,x=0,y=0,z=0,ry=0)=>{ const q=new THREE.Mesh(geo,m); q.position.set(x,y,z); q.rotation.y=ry; q.castShadow=q.receiveShadow=true; g.add(q); return q; };
const box=(w,h,d)=>new THREE.BoxGeometry(w,h,d);
function signMesh(text,w,h,bg,fg){ const c=document.createElement('canvas'); c.width=512; c.height=Math.round(512*h/w); const g=c.getContext('2d');
  g.fillStyle=bg; g.fillRect(0,0,c.width,c.height); g.strokeStyle=fg; g.lineWidth=12; g.strokeRect(12,12,c.width-24,c.height-24); g.fillStyle=fg; g.textAlign='center'; g.textBaseline='middle'; g.font=`900 ${c.height*.5}px system-ui`; g.fillText(text,c.width/2,c.height/2,c.width-60);
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; return new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshStandardMaterial({map:t,emissive:0xffffff,emissiveMap:t,emissiveIntensity:.35})); }
const post=new THREE.Group(), arm=new THREE.Group(); scene.add(post);
(function buildPost(){
  const st=new THREE.Group();
  const bag=new RoundedBoxGeometry(.72,.26,.42,3,.12);
  const wall=(x,z,n,rows,ry)=>{ for(let r=0;r<rows;r++) for(let i=0;i<n-(r%2);i++){ const o=(i-(n-1)/2)*.7+(r%2)*.35; add(st,bag,sand,x+Math.cos(ry)*o,.13+r*.24,z-Math.sin(ry)*o,ry+rand(-.07,.07)); } };
  wall(3.9,-2.2,5,5,Math.PI/2); wall(-4,-3,6,4,Math.PI/2); wall(6,-12.5,4,3,0); wall(-4.2,-11,4,3,0);
  for(const [x,z] of [[3.3,-12],[-3.3,-14],[3.4,-17],[-3.4,-8.5]]){ add(st,new RoundedBoxGeometry(1.5,.8,.6,2,.08),M.concrete,x,.4,z,rand(-.15,.15)); add(st,box(1.52,.14,.62),red,x,.55,z); }
  // будка
  add(st,box(2,2.3,2.2),M.metal,5.6,1.15,-5.4); add(st,box(2.3,.18,2.5),M.concrete,5.6,2.4,-5.4); add(st,box(.05,.9,1.4),M.glass,4.58,1.45,-5.4); add(st,box(.06,.08,1.4),M.lamp,4.56,2.05,-5.4);
  for(const x of [-4.6,4.6]) add(st,new THREE.CylinderGeometry(.09,.11,4.4,10),M.chrome,x,2.2,-7.5);
  add(st,new THREE.CylinderGeometry(.06,.06,2,8),M.chrome,-3.6,1,-5);
  for(let i=0;i<14;i++) add(st,new THREE.ConeGeometry(.06,.14,6),M.chrome,-2.6+i*.3,.07,-12.5);
  for(const x of [-2.9,2.9]) for(const z of [0,-7]){ add(st,new THREE.ConeGeometry(.17,.6,14),red,x,.3,z); add(st,new THREE.CylinderGeometry(.09,.11,.1,14),white,x,.34,z); }
  add(st,new THREE.CylinderGeometry(.14,.18,1.1,12),M.concrete,-3.4,.55,-2.4);
  for(const x of [-4.6,4.6]){ add(st,box(.55,.34,.3),M.black,x,4.5,-7.4); add(st,box(.45,.25,.04),M.lamp,x,4.5,-7.23); }
  post.add(flatten(st));
  const s1=signMesh('БЛОКПОСТ',6,.9,'#10325c','#ffffff'); s1.position.set(0,4.35,-7.5); post.add(s1);
  const s2=signMesh('СТОП',1.1,.7,'#b01c14','#ffffff'); s2.position.set(-3.6,2.2,-4.95); post.add(s2);
  for(let i=0;i<10;i++) add(arm,box(.45,.11,.11),i%2?white:red,.25+i*.45,0,0);
  add(arm,box(.6,.35,.3),M.black,-.35,0,0); arm.position.set(-3.4,1.1,-2.4); post.add(arm);
})();
const officerLook={...PATROLS[3],top:navy,legs:navy,acc:['cap','vest']};
const cop=human(officerLook); add(cop.torso,box(.45,.05,.31),hivis,0,.27,0); scene.add(cop.root);
let me=null;
function setMe(){ if(me) scene.remove(me.root); me=human(PATROLS[S.skin%PATROLS.length]); scene.add(me.root); }
const drivers=HEROES.map(look=>{ const h=human(look); h.root.visible=false; scene.add(h.root); return h; });
const cars=paints.map(p=>{ const c=flatten(makeCar(p)); c.visible=false; scene.add(c); return c; });
function lightbar(g,y,z){ add(g,box(1.1,.1,.3),M.black,0,y,z); add(g,box(.42,.16,.24),lightR,-.3,y+.1,z); add(g,box(.42,.16,.24),lightB,.3,y+.1,z); }
const myVan=(()=>{ const g=new THREE.Group(); g.add(flatten(makeVan())); lightbar(g,2.36,.4); scene.add(g); return g; })();
const police=(()=>{ const g=new THREE.Group(); g.add(flatten(makeCar(std(0x1a2c66,{metalness:.5,roughness:.3})))); lightbar(g,1.56,-.2); scene.add(g); return g; })();
const hazards=[];
for(let i=0;i<9;i++){ let o; if(i<5) o=flatten(makeCar(paints[(i+2)%paints.length])); else { const g=new THREE.Group(); add(g,new RoundedBoxGeometry(1.7,.85,.6,2,.08),M.concrete,0,.43,0); add(g,box(1.72,.16,.62),red,0,.6,0); o=flatten(g); }
  o.visible=false; scene.add(o); hazards.push({o,car:i<5,on:false}); }

const door=new THREE.Group(); { add(door,box(.02,1.5,1.25),std(0x050505),.99,1.25,-.68); add(door,box(.02,.06,.9),M.lamp,1.0,1.93,-.68); add(door,box(.05,1.55,1.2),M.van,1.03,1.25,-2.0); door.visible=false; myVan.add(door); }

/* ---- кабінет комісії ---- */
const room=new THREE.Group(); room.visible=false; scene.add(room);
const sitters=[];
(function buildRoom(){
  const b=new THREE.Group(), plaster=std(0xb9c4ae,{roughness:.95,bumpMap:M.concrete.map,bumpScale:.6}), paperM=std(0xf2efe2,{roughness:.9});
  add(b,box(10,.2,16),M.granite,0,-.1,-2);
  add(b,box(10,3.4,.2),plaster,0,1.7,-8); for(const x of [-4.2,4.2]){ add(b,box(.2,3.4,16),plaster,x,1.7,-2); add(b,box(.06,1.1,16),M.tiles,x-Math.sign(x)*.12,.55,-2); }
  add(b,box(8.4,1.1,.06),M.tiles,0,.55,-7.86);
  // стіл комісії
  add(b,box(3,.08,.95),M.wood,0,.8,-.9); for(const x of [-1.4,1.4]) add(b,box(.1,.8,.85),M.wood,x,.4,-.9); add(b,box(2.8,.55,.05),M.wood,0,.5,-1.32);
  for(const [x,z,r] of [[-.5,-.8,.2],[-.45,-.82,-.1],[.55,-.9,-.3]]) add(b,box(.32,.012,.42),paperM,x,.85,z,r);
  add(b,new THREE.CylinderGeometry(.05,.07,.13,12),red,.2,.91,-.75); add(b,box(.3,.04,.2),M.black,-1.05,.86,-.85);
  add(b,new THREE.CylinderGeometry(.015,.015,.45,8),M.chrome,1.15,1.06,-.95); add(b,new THREE.ConeGeometry(.16,.16,16,1,true),navy,1.15,1.32,-.95); add(b,new THREE.SphereGeometry(.05,10,8),M.lamp,1.15,1.27,-.95);
  // шафи, вікно, двері, стільці
  for(let i=0;i<3;i++){ add(b,new RoundedBoxGeometry(.6,1.9,.75,2,.03),M.metal,-3.75,.95,-6.6+i*.82); for(const y of [.5,1,1.5]) add(b,box(.02,.04,.3),M.chrome,-3.43,y,-6.6+i*.82); }
  add(b,box(1.5,1.3,.08),M.black,-2,1.95,-7.88); add(b,box(1.36,1.16,.04),std(0x0a1530,{emissive:0x0c1c40}),-2,1.95,-7.83); add(b,box(.05,1.2,.03),M.white,-2,1.95,-7.8); add(b,box(1.4,.05,.03),M.white,-2,1.95,-7.8);
  add(b,box(1.2,2.3,.1),M.wood,2.7,1.15,-7.86); add(b,box(.06,.16,.08),M.chrome,2.25,1.1,-7.76);
  for(const x of [-1.5,-.7,.1]){ add(b,box(.55,.07,.5),M.wood,x,.5,-7.3); add(b,box(.55,.5,.06),M.wood,x,.9,-7.55); for(const q of [-.22,.22]) add(b,box(.05,.5,.45),M.chrome,x+q,.25,-7.3); }
  room.add(flatten(b));
  for(const z of [-1.5,-5]){ add(room,box(1.6,.06,.35),std(0xffffff,{emissive:0xfff0d0,emissiveIntensity:1.1}),0,3.3,z); }
  const s1=signMesh('КОМІСІЯ · ТЦК',2.6,.45,'#10325c','#ffffff'); s1.position.set(.5,2.75,-7.82); room.add(s1);
  const s2=signMesh('КАБІНЕТ 7',.9,.28,'#e8e4d4','#222222'); s2.position.set(2.7,2.55,-7.82); room.add(s2);
  for(const [x,i] of [[-1.5,0],[.1,2]]){ const h=sitting(HEROES[i]); h.root.position.set(x,0,-7.27); h.root.rotation.y=Math.PI; room.add(h.root); }
})();
const doctor=human({...HEROES[4],top:std(0xe9eef0),legs:navy,acc:['glasses']}); doctor.root.position.set(-1.05,0,-2.0); doctor.root.rotation.y=Math.PI+.5; room.add(doctor.root);

/* ================= гра ================= */
let st='menu', t=0, z=0, speed=0, shake=0, hit=0, cur=null, n=0, rating=100, cash=0, good=0, night=1, indoor=false, queue=[], boarded=0, cam2=new V3(), cut=true, smokeT=0, armUp=0, chase=null, shot=null, sceneCalls=0, first=true, sirenT=0;
const TOTAL=8;
const NAMES=['Андрій','Василь','Богдан','Тарас','Микола','Юрко','Ігор','Степан','Роман','Олег','Петро','Назар'];
const SUR=['Коваль','Бондар','Мельник','Шевчук','Гайовий','Сорока','Кравець','Лозинський','Дячук','Паламар'];
const DOCS={ok:'Дані оновлені, чинна відстрочка',fine:'Військовий квиток, непридатний',old:'Відстрочка ПРОСТРОЧЕНА',none:'Дані НЕ ОНОВЛЕНІ'};
const fmt=a=>a[Math.floor(Math.random()*a.length)];
const need=d=>d.age>=25&&d.age<60&&(d.doc==='old'||d.doc==='none');
function newDriver(){ return { name:`${fmt(NAMES)} ${fmt(SUR)}`, age:Math.floor(rand(19,66)), doc:fmt(['ok','fine','old','none','old','none']),
  runner:n===2||(n>2&&Math.random()<.18+night*.05), swears:Math.random()<.25, flees:Math.random()<.3, car:Math.floor(rand(cars.length)), look:Math.floor(rand(drivers.length)) }; }

function ui(html='',btns=[]){ $('card').innerHTML=html; $('card').classList.toggle('hide',!html); const b=$('btns'); b.textContent='';
  for(const [label,fn,cls] of btns){ const e=document.createElement('button'); e.textContent=label; e.className=cls||''; e.onclick=()=>{ initAudio(); fn(); }; b.append(e); } }
function say(who,text){ $('msg').innerHTML=text?`<b>${who}</b>${text}`:''; $('msg').classList.toggle('hide',!text); }
function hud(){ $('cnt').style.visibility=(night-1)%5<2?'':'hidden'; $('cnt').textContent=`🚗 ${Math.min(n,TOTAL)}/${TOTAL}`; $('rate').textContent=`⭐ ${Math.max(0,rating)}% · 🚐 ${boarded}`; $('cash').textContent=`₴ ${cash}`; }
function setSt(s){ st=s; t=0; }

function resetRoad(){ z=0; world.segs.forEach((s,i)=>s.position.z=SL-i*SL); first=true; }
function hideAll(){ cars.forEach(c=>c.visible=false); drivers.forEach(d=>d.root.visible=false); hazards.forEach(h=>{ h.on=false; h.o.visible=false; }); }
function toPost(){ if(loc.id!==S.loc) setLocation(S.loc); setRoom(false); indoor=false; bar.visible=range.visible=war.visible=gun.visible=tracer.visible=false; cut=true; door.visible=false; resetRoad(); hideAll(); post.visible=true; myVan.visible=true; myVan.position.set(3.35,0,-9); myVan.rotation.y=Math.PI; police.visible=true; police.position.set(-5.8,0,-7); police.rotation.y=0;
  cop.root.visible=me.root.visible=true; cop.root.position.set(2.1,0,-4.6); cop.root.rotation.y=.9; me.root.position.set(2.5,0,-1.6); me.root.rotation.y=.35; }
function menu(){ toPost(); setSt('menu'); say(); $('menu').classList.remove('hide'); $('hud').classList.add('hide'); ui(); $('loc').textContent=byId(LOCATIONS,S.loc).icon+' '+byId(LOCATIONS,S.loc).name; $('best').textContent=`🏆 Рекорд: ₴ ${S.best} · 👛 ₴ ${S.coins}`; $('play').textContent=S.stage>1?`НІЧ ${S.stage}`:'НА ЗМІНУ'; $('quit').classList.add('hide'); }
function title(big,small,then){ const my=token; setSt('title'); ui(); say(); $('title').innerHTML=`<h2>${big}</h2><p>${small}</p>`; $('title').classList.remove('hide'); setTimeout(()=>{ if(my!==token) return; $('title').classList.add('hide'); then(); },2200); }
function setRoom(on){
  room.visible=on; if(on){ post.visible=false; myVan.visible=police.visible=false; hideAll(); world.segs.forEach(s=>s.visible=false); }
  sky.visible=!on;
  if(on){ SUN.set(.25,1,.55).normalize(); sun.color.set(0xfff2dc); sun.intensity=1.1; hemi.color.set(0xfff4e0); hemi.groundColor.set(0x505860); hemi.intensity=1.25; scene.environmentIntensity=.3;
    fogU.uAmb.value.set(.09,.08,.07); fogU.uGlow.value.set(0,0,0); fogU.uLow.value=.012; fogU.uBase.value=.004; pU.uWeather.value=3; }
  else { SUN.set(...loc.sun[2]).normalize(); sun.color.set(loc.sun[0]); sun.intensity=loc.sun[1]; hemi.color.set(loc.hemi[0]); hemi.groundColor.set(loc.hemi[1]); hemi.intensity=loc.hemi[2]; scene.environmentIntensity=loc.env;
    fogU.uAmb.value.copy(loc.fog.amb); fogU.uGlow.value.copy(loc.fog.glow); fogU.uLow.value=loc.fog.low*.55; fogU.uBase.value=loc.fog.base*.6; pU.uWeather.value=loc.weather; }
}
function start(){ newGame(S.stage); }
function startPost(){ n=0; good=0; queue=[]; boarded=0; toPost(); hud(); title(`НІЧ ${night}`,'Блокпост. Зупиняйте машини.',nextCar); }
function summary(head,text,next,fn){ setSt('over'); ui(`<h2>${head}</h2>${text}`,[[next,fn,'gold big'],['Меню',menu]]); }
/* ---- ніч комісії ---- */
const HEALTH=[['Скарг немає',0],['Легка плоскостопість',0],['Нежить',0],['Здоровий, як бик',0],['Тяжка астма (є виписка)',1],['Зір −9 (є довідка)',1],['Нога в гіпсі (знімок)',1],['Порок серця (виписка)',1]];
const PAPERS=['немає','немає','немає','Троє неповнолітніх дітей','Студент денної форми','Догляд за батьком з інвалідністю'];
let pi=0;
function startRoom(){
  while(queue.length<5) queue.push(newDriver()); n=0; pi=0; hud();
  setRoom(true); cut=true; me.root.visible=true; me.root.position.set(1.3,0,-3.7); me.root.rotation.y=.5; cop.root.visible=false;
  title(`НІЧ ${night}`,`Комісія в ТЦК. У черзі: ${queue.length}`,nextPatient);
}
function nextPatient(){
  if(pi>=queue.length||rating<=0) return endRoom();
  cur=queue[pi++]; cur.health=fmt(HEALTH); cur.paper=fmt(PAPERS); n=pi; hud(); setSt('enter'); say();
  drivers.forEach(d=>d.root.visible=false); const d=drivers[cur.look]; room.add(d.root); d.root.visible=true; d.root.position.set(2.7,0,-7.2); ui();
}
function medcard(){
  setSt('exam'); say('Лікар',fmt(['Проходьте. Показуйте документи.','Так, на що скаржимось?','Наступний. Сідати не треба.']));
  ui(`<h3>${cur.name}, ${cur.age}</h3><p>Здоров’я: <b>${cur.health[0]}</b></p><p>Право на відстрочку: <b>${cur.paper}</b></p><small>Є право на відстрочку → «Відстрочка». Інакше тяжка хвороба → «Непридатний», решта → «Придатний».</small>`,
    [['Придатний',()=>verdict('fit'),'gold'],['Непридатний',()=>verdict('unfit')],['Відстрочка',()=>verdict('defer'),'green']]);
}
function verdict(v){
  const want=cur.paper!=='немає'?'defer':cur.health[1]?'unfit':'fit', ok=v===want;
  if(ok){ good++; cash+=120; beep(700,.25,'triangle',.16,1.8); } else { rating-=15; beep(140,.35,'square',.15,.6); hit=.7; buzz(100); }
  burst(.2,1.05,-.75,1.4,.3,.2); beep(90,.12,'square',.2,.5); hud();
  say(ok?'✔ Правильно':'✘ Помилка',ok?'Печатку поставлено.':`Треба було: «${{fit:'Придатний',unfit:'Непридатний',defer:'Відстрочка'}[want]}». Скарга!`);
  ui(); setSt('exit');
}
function endRoom(){
  say(); if(rating<=0) return finish();
  endStage(true,'КОМІСІЮ ЗАКІНЧЕНО',`<p>Правильних рішень: <b>${good}</b></p>`);
}
function nextCar(){
  if(rating<=0) return finish();
  if(n>=TOTAL){ toPost(); say(); return endStage(true,`НІЧ ${night} МИНУЛА`,`<p>Правильних рішень: <b>${good}</b> з ${n}</p><p>У бусику: <b>${boarded}</b></p>`); }
  cur=newDriver(); n++; toPost(); hud(); setSt('arrive'); armUp=0; say();
  const c=cars[cur.car]; c.visible=true; c.position.set(-.7,0,-60); c.rotation.set(0,0,0);
  ui('',[['✋ СТОП',stop,'red big']]);
}
function stop(){ if(st!=='arrive'||cur.stopped) return; const c=cars[cur.car];
  cur.stopped=true; beep(1900,.35,'square',.1,.9); ui(); say('Ви',cur.runner?'СТІЙТЕ!':'Зупиніться праворуч!'); me.A[1].sh.rotation.x=2.8; }
function police1(){ setSt('police'); say('Поліцейський','Доброго дня. Ваші документи, будь ласка.'); const d=drivers[cur.look]; d.root.visible=true; d.root.position.set(.75,0,-5); d.root.rotation.y=Math.PI-.35; idle(d,0); }
function card(){
  setSt('check');
  if(cur.swears&&!cur.calmed){ say('Водій','Та ви @#$%! Знову ви?!'); return ui('',[['📝 Протокол',()=>{ cash+=30; cur.calmed=true; hud(); say('Поліцейський','Складаю протокол за лайку. Тепер документи.'); ui('',[['Далі',card,'gold']]); },'gold'],
    ['🤝 Спокійно',()=>{ rating=Math.min(100,rating+5); cur.calmed=true; hud(); say('Ви','Без нервів. Перевіримо й поїдете далі.'); ui('',[['Далі',card,'gold']]); }]]); }
  say(cur.calmed?'Водій':'Водій',fmt(['Ось, дивіться.','Я на роботу спізнююсь…','А що такого?','Тільки швидше, будь ласка.']));
  ui(`<h3>${cur.name}</h3><p>Вік: <b>${cur.age}</b></p><p>${DOCS[cur.doc]}</p><small>Повістка: лише 25–59 років і документи не в порядку</small>`,[['✅ Пропустити',()=>decide(false),'green'],['📄 Повістка',()=>decide(true),'gold']]);
}
function decide(give){
  const right=need(cur)===give; if(right){ good++; cash+=give?150:80; beep(700,.25,'triangle',.16,1.8); } else { rating-=20; beep(140,.35,'square',.15,.6); buzz(100); hit=.7; }
  hud();
  if(give&&cur.flees&&!cur.ran){ cur.ran=true; say('Водій','Ні-ні, я поїхав!'); ui(); setSt('flee'); drivers[cur.look].root.visible=false; return; }
  say(right?'✔ Правильно':'✘ Помилка',right?(give?'Повістку вручено.':'Щасливої дороги!'):(need(cur)?'Треба було вручити повістку.':'Документи були в порядку. Скарга!'));
  ui(); if(give) return board(); setSt('leave'); drivers[cur.look].root.visible=false;
}
function board(){ setSt('board'); door.visible=true; cur.in=false; const d=drivers[cur.look]; if(!d.root.visible){ d.root.visible=true; d.root.position.set(.75,0,-5); } }
function finish(){ toPost(); endStage(false,'ВАС ЗНЯЛИ ЗІ ЗМІНИ',`<p>Рейтинг упав до нуля.</p>`); rating=60; }

/* ---- погоня ---- */
function startChase(){
  setSt('chase'); cut=true; door.visible=false; post.visible=false; cop.root.visible=me.root.visible=false; police.visible=true; hideAll(); resetRoad(); speed=14; say('Рація','Не зупинився! Наздогнати!');
  chase={lane:0,x:0,tz:-32,tlane:0,tx:0,time:28,turn:2,next:-55,nitro:1,boost:0,slow:0};
  const c=cars[cur.car]; c.visible=true; c.rotation.set(0,Math.PI,0);
  ui('',[['◀',()=>steer(-1),'pad'],['🔥 Нітро',()=>{ if(chase.nitro>0){ chase.nitro--; chase.boost=2.5; beep(120,.8,'sawtooth',.15,3); } },'red'],['▶',()=>steer(1),'pad']]);
}
function steer(d){ if(st!=='chase') return; chase.lane=clamp(chase.lane+d,-1,1); beep(300,.07,'sine',.05,1.4); }
function chaseUpdate(dt){
  const k=chase; k.time-=dt; k.boost-=dt; k.slow-=dt;
  speed=lerp(speed,(k.slow>0?10:k.boost>0?36:25)+S.up.engine*1.5,1-Math.exp(-dt*2)); z-=speed*dt; k.tz-=20*dt;
  k.turn-=dt; if(k.turn<=0){ k.turn=rand(1.4,3); k.tlane=clamp(k.tlane+fmt([-1,1]),-1,1); }
  while(k.next>z-110){ const h=hazards.find(h=>!h.on); if(!h) break; h.on=true; h.lane=Math.floor(rand(3))-1; h.z=k.next; h.o.visible=true; h.o.position.set(h.lane*LANE,0,h.z); h.o.rotation.y=h.car?Math.PI:0; k.next-=rand(20,32); }
  for(const h of hazards){ if(!h.on) continue; if(h.car){ h.z-=7*dt; h.o.position.z=h.z; } if(h.z>z+14){ h.on=false; h.o.visible=false; continue; }
    if(!h.hit&&Math.abs(h.z-z)<3&&Math.abs(h.lane*LANE-k.x)<1.5){ k.slow=1.1; hit=1; shake=1; buzz(120); beep(80,.4,'square',.2,.5); burst(k.x,1,z-2,1.5,.8,.3); burst(k.x,1.6,z-2,1.4,1.1,.4); h.on=false; h.o.visible=false; } }
  k.x=lerp(k.x,k.lane*LANE,1-Math.exp(-dt*9)); k.tx=lerp(k.tx,k.tlane*LANE,1-Math.exp(-dt*3));
  myVan.position.set(k.x,0,z); myVan.rotation.set(0,Math.PI+(k.lane*LANE-k.x)*-.08,0);
  police.position.set(k.x>0?k.x-LANE:k.x+LANE,0,z+1); police.rotation.y=Math.PI;
  const c=cars[cur.car]; c.position.set(k.tx,0,k.tz); c.rotation.y=Math.PI+(k.tlane*LANE-k.tx)*-.08;
  if(Math.random()<dt*25) burst(k.tx+rand(-.5,.5),.15,k.tz+2.2,.12,.12,.14);
  sirenT-=dt; if(sirenT<=0){ sirenT=.45; beep(Math.floor(time.value/.45)%2?660:880,.4,'sine',.07); }
  const gap=z-k.tz; $('dist').textContent=`🚓 ${Math.max(0,Math.round(gap-5))} м · ⏱ ${Math.max(0,Math.ceil(k.time))}`;
  if(gap<6){ cash+=100; hud(); beep(520,.6,'triangle',.18,2); $('dist').textContent=''; cur.caught=true; hideAll();
    say('Поліцейський','Спіймали! Везіть на пост.'); setSt('caught'); c.visible=true; police.visible=false; ui(); }
  else if(k.time<=0||gap>75){ rating-=15; hud(); $('dist').textContent=''; say('Рація','Втік…'); setSt('leave'); c.visible=false; ui(); }
}


/* ================= етапи 3–5 ================= */
const bar=new THREE.Group(), range=new THREE.Group(), war=new THREE.Group(); for(const g of [bar,range,war]){ g.visible=false; scene.add(g); }
const gun=new THREE.Group(); gun.visible=false; camera.add(gun); scene.add(camera);
const flash=add(gun,new THREE.SphereGeometry(.05,8,6),std(0x000000,{emissive:0xffb040,emissiveIntensity:8}),0,.012,-.83);
{ const metal=std(0x23262a,{metalness:.8,roughness:.35}), olive=std(0x4a5232,{roughness:.8});
  add(gun,new RoundedBoxGeometry(.09,.11,.42,2,.02),metal,0,0,-.2); add(gun,new THREE.CylinderGeometry(.018,.018,.38,10).rotateX(Math.PI/2),metal,0,.012,-.6);
  add(gun,box(.075,.08,.24),olive,0,-.005,-.46); add(gun,box(.06,.2,.09),metal,0,-.14,-.2).rotation.x=.25; add(gun,new RoundedBoxGeometry(.08,.11,.22,2,.03),olive,0,-.025,.1);
  add(gun,box(.02,.05,.02),metal,0,.08,-.36); add(gun,box(.05,.035,.03),metal,0,.075,-.08); gun.position.set(.2,-.3,-.35); gun.rotation.y=.07; flash.visible=false; }
const tracer=new THREE.Mesh(new THREE.CylinderGeometry(.008,.008,1,5).rotateX(Math.PI/2),std(0x000000,{emissive:0xffd070,emissiveIntensity:6})); tracer.visible=false; scene.add(tracer);

/* ---- казарма ---- */
const items=[];
(function buildBarracks(){
  const b=new THREE.Group(), olive=std(0x4a5a30,{roughness:.95}), sheet=std(0xd8d4c4,{roughness:.95}), wall=std(0x9aa090,{roughness:.95,bumpMap:M.concrete.map,bumpScale:.6});
  add(b,box(10,.2,16),M.wood,0,-.1,-2); add(b,box(10,3.4,.2),wall,0,1.7,-8); for(const x of [-4,4]) add(b,box(.2,3.4,16),wall,x,1.7,-2);
  for(const s of [-1,1]) for(let z=-6.4;z<0;z+=2.7){ for(const y of [.45,1.55]){ add(b,box(1,.09,2.1),M.chrome,s*3.3,y,z); add(b,new RoundedBoxGeometry(.94,.16,2,2,.06),olive,s*3.3,y+.12,z); add(b,new RoundedBoxGeometry(.7,.13,.42,2,.06),sheet,s*3.3,y+.25,z-.72); }
    for(const x of [s*2.82,s*3.78]) for(const q of [-1,1]) add(b,box(.06,2,.06),M.chrome,x,1,z+q); }
  for(let i=0;i<6;i++){ add(b,new RoundedBoxGeometry(.62,1.9,.45,2,.03),M.metal,-1.9+i*.66,.95,-7.7); add(b,box(.03,.18,.02),M.chrome,-1.7+i*.66,1.1,-7.46); }
  bar.add(flatten(b));
  const s=signMesh('КАЗАРМА № 3',2.6,.45,'#2f3b1f','#ffe9a0'); s.position.set(0,2.6,-7.85); bar.add(s);
  for(const z of [-1,-5]) add(bar,box(1.5,.06,.3),std(0xffffff,{emissive:0xfff0d0,emissiveIntensity:1}),0,3.3,z);
  const leather=std(0x1c1610,{roughness:.6}), mk=(name,fn)=>{ const g=new THREE.Group(); fn(g); add(g,new THREE.TorusGeometry(.3,.012,6,28).rotateX(Math.PI/2),std(0x000000,{emissive:0xffd060,emissiveIntensity:2}),0,.015,0); bar.add(g); items.push({name,g}); };
  mk('Берці',g=>{ for(const x of [-.11,.11]){ add(g,new RoundedBoxGeometry(.17,.13,.36,2,.05),leather,x,.08,0); add(g,new THREE.CylinderGeometry(.085,.09,.28,12),leather,x,.26,.08); } });
  mk('Каска',g=>{ add(g,new THREE.SphereGeometry(.23,20,12,0,Math.PI*2,0,1.7),olive,0,.08,0); add(g,new THREE.TorusGeometry(.228,.018,6,24).rotateX(Math.PI/2),olive,0,.09,0); });
  mk('Броня',g=>{ add(g,new RoundedBoxGeometry(.46,.56,.18,3,.07),olive,0,.3,0); for(const x of [-.14,0,.14]) add(g,box(.1,.16,.06),M.camo,x,.2,.12); });
  mk('Форма',g=>{ for(let i=0;i<3;i++) add(g,new RoundedBoxGeometry(.5-i*.03,.09,.4,2,.03),M.camo,0,.06+i*.095,0); });
  mk('Фляга',g=>{ add(g,new THREE.CylinderGeometry(.11,.12,.34,16),std(0x5a6a3a,{metalness:.5,roughness:.4}),0,.18,0); add(g,new THREE.CylinderGeometry(.04,.04,.07,10),M.black,0,.39,0); });
  mk('Рюкзак',g=>{ add(g,new RoundedBoxGeometry(.42,.55,.28,3,.1),M.camo,0,.29,0); add(g,new RoundedBoxGeometry(.3,.2,.1,2,.04),olive,0,.18,.18); });
  mk('Аптечка',g=>{ add(g,new RoundedBoxGeometry(.38,.28,.18,2,.05),std(0xb01c14),0,.15,0); add(g,box(.16,.045,.02),M.white,0,.16,.1); add(g,box(.045,.16,.02),M.white,0,.16,.1); });
  mk('Ліхтарик',g=>{ add(g,new THREE.CylinderGeometry(.06,.06,.32,12).rotateZ(Math.PI/2),M.black,0,.08,0); add(g,new THREE.CylinderGeometry(.09,.06,.09,12).rotateZ(Math.PI/2),M.chrome,.19,.08,0); });
})();
const sarge=human({...PATROLS[1],acc:['cap','vest','mustache']}); sarge.root.position.set(-1.1,0,-5.6); sarge.root.rotation.y=Math.PI-.25; bar.add(sarge.root);
let drill=null;
function startBarracks(){
  toPost(); setRoom(true); room.visible=false; indoor=true; bar.visible=true; cop.root.visible=false;
  me.root.visible=true; me.root.position.set(1.15,0,-5.4); me.root.rotation.y=Math.PI+.25; drill={left:24,time:45+S.up.watch*5,want:null,done:0,round:0}; hud();
  title(`НІЧ ${night}`,'Казарма. Підйом! Тисніть на річ, яку називає сержант.',()=>{ setSt('drill'); deal(); });
}
function deal(){
  const spots=[]; for(const z of [-1.5,-2.7,-3.9]) for(const x of [-1.05,0,1.05]) spots.push([x,z]); spots.sort(()=>Math.random()-.5);
  items.forEach((it,i)=>{ it.g.visible=true; it.g.position.set(spots[i][0]+rand(-.1,.1),0,spots[i][1]); it.g.rotation.y=rand(-.5,.5); it.g.scale.setScalar(1.15); });
  drill.queue=[...items].sort(()=>Math.random()-.5); nextItem();
}
function nextItem(){ drill.want=drill.queue.pop(); if(!drill.want){ if(++drill.round>=3) return endStage(true,'ПІДЙОМ ЗДАНО',`<p>Зібрано речей: <b>${drill.done}</b></p>`); return deal(); } say('Сержант',`${drill.want.name}! Бігом!`); }
function pickItem(px,py){
  let best=null, bd=75; for(const it of items){ if(!it.g.visible) continue; const d=screenDist(V3tmp.copy(it.g.position).setY(.22),px,py); if(d<bd){ bd=d; best=it; } }
  if(!best) return;
  if(best===drill.want){ const q=best.g.position; burst(q.x,.5,q.z,.6,1.4,.5); beep(600+drill.done*12,.15,'triangle',.15,1.7); best.g.visible=false; drill.done++; cash+=15; hud(); nextItem(); }
  else { drill.time-=3; hit=.6; shake=.6; beep(140,.3,'square',.15,.6); buzz(80); say('Сержант',`Це не те! Треба: ${drill.want.name}`); }
}

/* ---- полігон і фронт ---- */
const V3tmp=new V3();
function screenDist(v,px,py){ V3tmp.copy(v).project(camera); if(V3tmp.z>1) return 1e9; return Math.hypot((V3tmp.x+1)/2*innerWidth-px,(1-V3tmp.y)/2*innerHeight-py); }
const targets=[], drones=[];
(function(){
  const face=(c1,c2)=>{ const c=document.createElement('canvas'); c.width=c.height=128; const g=c.getContext('2d'); [c1,c2,c1,c2,c1].forEach((col,i)=>{ g.fillStyle=col; g.beginPath(); g.arc(64,64,62-i*12,0,7); g.fill(); }); const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; return std(0xffffff,{map:t,emissive:0xffffff,emissiveMap:t,emissiveIntensity:.04}); };
  const red_=face('#d32f2f','#ffffff'), blue=face('#1766d6','#bfe0ff');
  for(let i=0;i<7;i++){ const g=new THREE.Group(), piv=new THREE.Group(); g.add(piv); add(piv,box(.08,1.3,.08),M.wood,0,.65,0); const disc=add(piv,new THREE.CircleGeometry(.55,28),red_,0,1.6,.05); add(g,box(.6,.14,.4),M.concrete,0,.07,0); range.add(g); targets.push({g,piv,disc,mats:[red_,blue],up:false,t:0}); }
  const f=new THREE.Group(), olive=std(0x3c4228,{roughness:.9}), bag=new RoundedBoxGeometry(.72,.26,.42,3,.12);
  for(let r=0;r<3;r++) for(let i=-5;i<=5;i++) add(f,bag,sand,i*.7+(r%2)*.35,.13+r*.24,-1.7,rand(-.08,.08));
  for(const s of [-1,1]){ add(f,box(.14,1.3,.14),M.wood,s*3.6,.65,-1.7); add(f,box(1.1,.4,.6),olive,s*2.6,.2,-.4); }
  range.add(flatten(f)); war.add(flatten(f));
  const wr=new THREE.Group(); for(let i=0;i<14;i++){ const x=(i%2?1:-1)*rand(3,9), z=-rand(6,50); add(wr,new RoundedBoxGeometry(rand(.6,2),rand(.3,1),rand(.6,1.6),2,.1),i%3?M.concrete:M.metal,x,.3,z,rand(3)); }
  for(let i=0;i<10;i++){ const x=(i%2?1:-1)*rand(2,7), z=-rand(5,35); add(wr,new THREE.CylinderGeometry(.06,.1,rand(1.5,3.5),7),M.trunk,x,1,z).rotation.z=rand(-.5,.5); } war.add(flatten(wr));
  for(let i=0;i<8;i++){ const g=new THREE.Group(), dark=std(0x1b1d20,{metalness:.6,roughness:.4}); add(g,new RoundedBoxGeometry(.5,.18,.5,2,.06),dark); add(g,new THREE.SphereGeometry(.07,10,8),std(0x200000,{emissive:0xff2020,emissiveIntensity:6}),0,-.04,.27);
    const props=[]; for(const [x,z] of [[-1,-1],[1,-1],[-1,1],[1,1]]){ add(g,box(.62,.04,.05),dark,x*.3,0,z*.3).rotation.y=x*z>0?-Math.PI/4:Math.PI/4; props.push(add(g,box(.46,.012,.045),M.chrome,x*.52,.09,z*.52)); }
    props.forEach(q=>g.remove(q)); const h=flatten(g); props.forEach(q=>h.add(q)); h.scale.setScalar(1.35); h.visible=false; war.add(h); drones.push({g:h,props,on:false}); }
})();
let sh=null;
function startShooting(kind){
  toPost(); setLocation(kind==='war'?'winter':'karpaty'); resetRoad(); post.visible=myVan.visible=police.visible=false; cop.root.visible=me.root.visible=false; hideAll(); (kind==='war'?war:range).visible=true; gun.visible=true;
  sh={kind,ammo:(kind==='war'?70:45)+S.up.ammo*8,time:kind==='war'?40:50,hits:0,hp:5+S.up.armor,spawn:0,reload:0,flash:0,boom:0};
  targets.forEach(a=>{ a.up=false; a.g.visible=false; }); drones.forEach(d=>{ d.on=false; d.g.visible=false; }); hud();
  title(`НІЧ ${night}`,kind==='war'?'Фронт. Збивайте дрони, поки не долетіли.':'Полігон. Бийте червоні мішені, сині не чіпайте. Треба 10 влучань.',()=>{ setSt(kind); say(kind==='war'?'Командир':'Інструктор',kind==='war'?'Дрони! Тримати позицію!':'Вогонь по готовності!'); ui(); });
}
function shoot(px,py){
  if(sh.reload>0||sh.mag<=0) return;
  if(sh.ammo<=0){ beep(900,.05,'square',.08); return; }
  sh.ammo--; sh.flash=.06; sh.kick=1; beep(130,.12,'sawtooth',.22,.35); buzz(15);
  const rad=80+S.up.aim*16; let best=null, bd=rad;
  const list=sh.kind==='war'?drones.filter(d=>d.on):targets.filter(a=>a.up);
  for(const a of list){ const p=sh.kind==='war'?a.g.position:V3tmp.copy(a.g.position).setY(1.6).clone(); const d=screenDist(p.clone(),px,py); if(d<bd){ bd=d; best=a; } }
  const aim=new V3((px/innerWidth)*2-1,1-(py/innerHeight)*2,.5).unproject(camera).sub(camera.position).normalize();
  const to=best?(sh.kind==='war'?best.g.position.clone():best.g.position.clone().setY(1.6)):camera.position.clone().addScaledVector(aim,30);
  const from=new V3(.2,-.28,-1.1).applyMatrix4(camera.matrixWorld); tracer.position.copy(from).lerp(to,.5); tracer.lookAt(to); tracer.scale.z=from.distanceTo(to); tracer.visible=true;
  if(!best){ if(aim.y<-.02){ const k=-camera.position.y/aim.y; burst(camera.position.x+aim.x*k,.1,camera.position.z+aim.z*k,.35,.28,.2); } }
  else if(sh.kind==='war'){ best.on=false; best.g.visible=false; sh.hits++; cash+=40; const q=best.g.position; burst(q.x,q.y,q.z,2,1.1,.3); burst(q.x,q.y+.2,q.z,2,.5,.1); burst(q.x,q.y,q.z,.3,.3,.3); sh.boom=.3; beep(70,.5,'square',.25,.4); }
  else { best.up=false; const q=best.g.position; if(best.friend){ rating-=10; hit=.7; say('Інструктор','Синю не чіпати!'); beep(160,.3,'square',.15,.6); } else { sh.hits++; cash+=25; burst(q.x,1.6,q.z,1.6,1.2,.3); beep(1400,.09,'sine',.12,1.4); } }
  hud();
}
function shootUpdate(dt){
  sh.time-=dt; sh.spawn-=dt; sh.reload-=dt; sh.flash-=dt; sh.boom-=dt; sh.kick=Math.max(0,(sh.kick||0)-dt*7);
  flash.visible=sh.flash>0; if(sh.flash<=0) tracer.visible=false;
  gun.position.set(.2,-.3-(sh.reload>0?.2:0),-.35+sh.kick*.07); gun.rotation.x=sh.kick*.07-(sh.reload>0?.6:0);
  if(sh.kind==='range'){
    if(sh.spawn<=0){ sh.spawn=.65; const free=targets.filter(a=>!a.up&&a.piv.rotation.x<-1.2||!a.g.visible); if(free.length&&targets.filter(q=>q.up).length<3){ const a=fmt(free); a.friend=Math.random()<.1; a.disc.material=a.mats[a.friend?1:0]; a.g.visible=true; a.up=true; a.t=rand(3.2,4.8); const busy=targets.filter(q=>q.up&&q!==a).map(q=>q.g.position.x), lanes=[-2.1,0,2.1].filter(x=>busy.every(b=>Math.abs(b-x)>1.3)); a.g.position.set(lanes.length?fmt(lanes):0,0,-rand(7,11)); a.piv.rotation.x=-1.5; a.vx=0; } }
    for(const a of targets){ if(!a.g.visible) continue; a.t-=dt; if(a.t<=0) a.up=false; a.piv.rotation.x=lerp(a.piv.rotation.x,a.up?0:-1.55,1-Math.exp(-dt*10)); if(a.up) a.g.position.x=clamp(a.g.position.x+a.vx*dt,-3,3); }
    if(sh.time<=0||sh.ammo<=0){ const ok=sh.hits>=10; return endStage(ok,ok?'ПОЛІГОН ЗДАНО':'НЕ ЗДАНО',`<p>Влучань: <b>${sh.hits}</b> (треба 10)</p>`); }
  } else {
    if(sh.spawn<=0){ sh.spawn=Math.max(1.5,2.8-(40-sh.time)*.035); const d=drones.find(d=>!d.on); if(d){ d.on=true; d.g.visible=true; d.a=rand(7); d.sp=rand(2.4,3.6)+Math.min(night,15)*.05; d.g.position.set(rand(-10,10),rand(3,9),-rand(30,44)); d.tx=rand(-1.2,1.2); } }
    for(const d of drones){ if(!d.on) continue; const p=d.g.position, to=V3tmp.set(d.tx,1.7,0).sub(p), len=to.length(); p.addScaledVector(to.normalize(),Math.min(len,d.sp*dt)); d.a+=dt*3; p.x+=Math.sin(d.a)*dt*1.6; p.y+=Math.cos(d.a*1.3)*dt*.8;
      d.props.forEach(q=>q.rotation.y+=dt*40);
      if(len<2.2){ d.on=false; d.g.visible=false; sh.hp--; hit=1; shake=1.3; sh.boom=.4; burst(p.x*.5,1,p.z-1.5,2,.9,.2); burst(p.x*.5,1.6,p.z-2,2,1.3,.4); beep(55,.9,'sawtooth',.35,.4); buzz([150,60,200]); hud(); } }
    if(Math.random()<dt*14) burst(Math.sin(Math.floor(time.value/3))*5,rand(.3,1.4),-14-Math.floor(time.value/4)%3*6,1.3,.45,.08);
    if(sh.hp<=0) return endStage(false,'ПОЗИЦІЮ НЕ ВТРИМАНО',`<p>Збито дронів: <b>${sh.hits}</b></p>`);
    if(sh.time<=0) return endStage(true,'ПОЗИЦІЮ ВТРИМАНО',`<p>Збито дронів: <b>${sh.hits}</b></p>`);
    if(sh.ammo<=0&&sh.time>2) sh.time=2;
  }
  $('dist').textContent=`🔫 ${sh.ammo} · ⏱ ${Math.max(0,Math.ceil(sh.time))} · ${sh.kind==='war'?'❤️ '+sh.hp:'🎯 '+sh.hits+'/10'}`;
}

/* ---- кампанія ---- */
const STAGES=[['Блокпост','🚧',()=>startPost()],['Комісія','🩺',()=>startRoom()],['Казарма','🛏️',()=>startBarracks()],['Полігон','🎯',()=>startShooting('range')],['Фронт','🛸',()=>startShooting('war')]];
let token=0, paid=0;
function bank(){ S.coins+=cash-paid; paid=cash; if(cash>S.best) S.best=cash; save(); }
function goStage(k){ token++; night=k; $('menu').classList.add('hide'); $('sheet').classList.add('hide'); $('hud').classList.remove('hide'); $('quit').classList.remove('hide'); $('dist').textContent=''; say(); ui(); STAGES[(k-1)%5][2](); }
function newGame(k){ initAudio(); rating=100; cash=0; paid=0; queue=[]; boarded=0; drill=sh=null; goStage(k); }
function endStage(ok,head,text){
  setSt('over'); gun.visible=false; tracer.visible=false; say(); $('dist').textContent='';
  if(ok){ cash+=200; S.stage=night+1; S.unlocked=Math.max(S.unlocked,Math.min(5,(night%5)+1),night>=5?5:1); } bank();
  const next=ok?night+1:night, st_=STAGES[(next-1)%5];
  summary(head,`${text}<p>Зароблено: <b>₴ ${cash}</b> · У гаманці: <b>₴ ${S.coins}</b></p>`,ok?`Ніч ${next}: ${st_[0].toLowerCase()}`:'Ще раз',()=>{ if(!ok) rating=Math.max(rating,60); goStage(next); });
}
function leave(){ token++; bank(); $('quit').classList.add('hide'); $('title').classList.add('hide'); $('dist').textContent=''; drill=sh=null; menu(); }
function tap(e){ if(st==='drill') pickItem(e.clientX,e.clientY); else if(st==='range'||st==='war') shoot(e.clientX,e.clientY); }
function stagesUpdate(dt){
  if(bar.visible){ idle(sarge,time.value); idle(me,time.value+1); sarge.A[1].sh.rotation.x=st==='drill'?1.6:0;
    if(st==='drill'){ drill.time-=dt; $('dist').textContent=`⏱ ${Math.max(0,Math.ceil(drill.time))} · коло ${drill.round+1}/3`; for(const it of items) if(it===drill.want) it.g.position.y=0;
      if(drill.time<=0) endStage(false,'ПІДЙОМ ПРОВАЛЕНО',`<p>Зібрано речей: <b>${drill.done}</b> з 24</p>`); } }
  if(st==='range'||st==='war') shootUpdate(dt);
}

/* ---- магазин, карти, налаштування ---- */
const UPG=[['engine','🚐','Двигун бусика','швидше в погоні'],['aim','🎯','Приціл','легше влучати'],['ammo','🔫','Набої','+8 набоїв'],['armor','🛡️','Бронежилет','+1 життя на фронті'],['watch','⏱️','Годинник','+5 с на підйомі']];
const SKINP=[0,400,900,1500];
const el=(tag,text,cls)=>{ const e=document.createElement(tag); if(text!==undefined) e.textContent=text; if(cls) e.className=cls; return e; };
function row(label,sub,btn,fn,cls){ const r=el('div',undefined,'row'), a=el('div'); a.append(el('b',label),el('small',sub)); const b=el('button',btn,cls); b.onclick=()=>{ initAudio(); fn(); }; r.append(a,b); $('sbody').append(r); return b; }
function sheet(name){
  $('sheet').classList.remove('hide'); const body=$('sbody'); body.textContent=''; $('stitle').textContent={shop:`Магазин · ₴ ${S.coins}`,maps:'Карти',set:'Налаштування',stages:'Ночі'}[name];
  const buy=(cost,done)=>{ if(S.coins<cost){ beep(160,.2,'square',.1); $('stitle').textContent=`Бракує ₴ ${cost-S.coins}`; return; } S.coins-=cost; done(); save(); beep(660,.35,'triangle',.18,2); sheet('shop'); };
  if(name==='shop'){
    for(const [k,ic,n,about] of UPG){ const lv=S.up[k], cost=200*(lv+1); row(`${ic} ${n}`,`${about} · рівень ${lv}/3`,lv>=3?'МАКС':`₴ ${cost}`,()=>{ if(lv<3) buy(cost,()=>S.up[k]++); },lv>=3?'':'gold'); }
    PATROLS.forEach((look,i)=>{ const own=S.owned.includes(i), on=S.skin===i; row(`🪖 ${look.name}`,'форма',on?'✓ обрано':own?'Одягнути':`₴ ${SKINP[i]}`,()=>{ if(own){ S.skin=i; save(); setMe(); toPost(); sheet('shop'); } else buy(SKINP[i],()=>{ S.owned.push(i); S.skin=i; setMe(); toPost(); }); },on?'green':own?'':'gold'); });
  }
  if(name==='maps') for(const l of LOCATIONS) row(`${l.icon} ${l.name}`,'карта блокпоста',S.loc===l.id?'✓ обрано':'Обрати',()=>{ S.loc=l.id; save(); setLocation(l.id); menu(); sheet('maps'); },S.loc===l.id?'green':'');
  if(name==='stages') STAGES.forEach(([n,ic],i)=>{ const open=i<S.unlocked; row(`${ic} Ніч ${i+1}: ${n}`,open?'відкрито':'пройдіть попередню',open?'Грати':'🔒',()=>{ if(open) newGame(i+1); },open?'gold':''); });
  if(name==='set'){
    const opt_=(label,list,cur_,set)=>{ const r=el('div',undefined,'row'), g=el('div',undefined,'seg'); for(const [v,t_] of list){ const b=el('button',t_,v===cur_?'on':''); b.onclick=()=>{ set(v); save(); sheet('set'); }; g.append(b); } r.append(el('b',label),g); body.append(r); };
    opt_('Графіка',[['auto','Авто'],['low','Швидка'],['mid','Середня'],['high','Макс']],S.gfx,v=>{ S.gfx=v; applyQuality(); });
    opt_('Кадрів/с',[[30,'30'],[60,'60'],[0,'∞']],S.fps,v=>S.fps=v);
    for(const [k,n] of [['fog','Туман'],['bloom','Сяйво'],['particles','Частинки'],['blur','Motion blur'],['grade','Корекція кольору']]) opt_(n,[[true,'Увімк'],[false,'Вимк']],S.fx[k],v=>S.fx[k]=v);
    for(const [k,n] of [['sound','Звук'],['vib','Вібрація'],['showFps','Показувати FPS']]) opt_(n,[[true,'Так'],[false,'Ні']],S[k],v=>S[k]=v);
  }
}

/* ---- цикл сцени ---- */
function walk(h,tx,tz,dt,sp=2.2){ const p=h.root.position, dx=tx-p.x, dz=tz-p.z, d=Math.hypot(dx,dz); if(d<.08){ idle(h,time.value); return true; }
  const s=Math.min(d,sp*dt); p.x+=dx/d*s; p.z+=dz/d*s; h.root.rotation.y=Math.atan2(-dx,-dz); pose(h,dt,sp*2.2,false,false); return false; }
function update(dt){
  t+=dt; hit=Math.max(0,hit-dt*1.6); shake=Math.max(0,shake-dt*2.5);
  for(const s of world.segs){ if(s.position.z-SL>z+14) s.position.z-=SL*world.segs.length; s.visible=!indoor&&z-s.position.z<(Q===PRESETS.low?120:200); }
  const c=cur&&cars[cur.car];
  stagesUpdate(dt);
  if((st==='menu'||st==='over')&&post.visible){ idle(me,time.value); idle(cop,time.value+2); }
  if(st==='arrive'){
    const runner=cur.runner, stops=cur.stopped&&!runner, target=-5.2;
    let v=14; if(stops) v=clamp((target-c.position.z)*1.4,0,14); else if(cur.stopped) v=19;
    c.position.z+=v*dt; idle(cop,time.value); if(!cur.stopped) idle(me,time.value); else { idle(me,time.value); me.A[1].sh.rotation.x=2.8; }
    if(stops&&target-c.position.z<.12) police1();
    if(runner&&c.position.z>-9){ armUp=1; c.position.x=lerp(c.position.x,-.3,dt*3); }
    if(c.position.z>7){ if(runner) startChase(); else if(!cur.stopped){ rating-=15; hud(); say('Старший','Чого машину пропустив без перевірки?!'); ui(); armUp=1; setSt('leave'); } }
  }
  if(st==='police'){ const there=walk(cop,1.9,-4.2,dt); if(there){ cop.root.rotation.y=1.25; } idle(me,time.value); idle(drivers[cur.look],time.value); if(t>2.6) card(); }
  if(st==='check'){ walk(me,1.9,-2.9,dt); idle(drivers[cur.look],time.value); idle(cop,time.value+1); }
  if(st==='flee'){ armUp=t>.5?1:0; if(t>.8) c.position.z+=(t-.8)*18*dt; if(t>2) startChase(); }
  if(st==='caught'&&t>1.6){ toPost(); c.visible=true; c.position.set(-.7,0,-5.2); c.rotation.y=0; if(cur.ran){ say('Ви','Побігали й досить. У бусик.'); board(); } else police1(); }
  if(st==='board'){ const d=drivers[cur.look];
    if(!cur.in){ if(t>.5&&walk(d,2.2,-8.35,dt,2.6)){ cur.in=true; t=0; d.root.visible=false; queue.push(cur); boarded++; hud(); beep(70,.3,'square',.25,.5); buzz(60); burst(2.3,1.2,-8.3,1.2,.9,.4); door.visible=false; say('🚐',`У бусику: ${boarded}`); }
      else if(t<=.5) idle(d,time.value); walk(me,1.5,-6.4,dt,1.7); walk(cop,2.0,-5.6,dt,1.5); }
    else { idle(me,time.value); idle(cop,time.value+1); if(t>1.3){ say(); nextCar(); } } }
  if(st==='enter'){ const d=drivers[cur.look]; if(walk(d,.1,-3,dt,2.6)){ d.root.rotation.y=Math.PI; medcard(); } }
  if(st==='exam'){ idle(drivers[cur.look],time.value); }
  if(st==='exit'){ const d=drivers[cur.look]; if(t>.7) walk(d,2.7,-7.3,dt,3); else idle(d,time.value); if(t>2.4){ d.root.visible=false; nextPatient(); } }
  if(room.visible){ idle(doctor,time.value+1); doctor.A[0].sh.rotation.x=.5; doctor.A[0].el.rotation.x=1; idle(me,time.value); }
  smokeT-=dt; if(smokeT<=0&&c&&c.visible&&(st==='arrive'||st==='leave'||st==='flee')){ smokeT=.07; burst(c.position.x+.5,.35,c.position.z-2.3*(c.rotation.y?-1:1),.09,.09,.11); }
  if(st==='leave'){ armUp=1; if(c&&c.visible){ c.position.z+=Math.min(16,t*9)*dt; } walk(me,2.5,-1.6,dt); walk(cop,2.5,-4.6,dt); if(t>2.4){ say(); nextCar(); } }
  if(st==='chase') chaseUpdate(dt);
  arm.rotation.z=lerp(arm.rotation.z,armUp?1.35:0,1-Math.exp(-dt*6));
  lightR.emissiveIntensity=st==='chase'&&Math.sin(time.value*14)<0?.3:4; lightB.emissiveIntensity=st==='chase'&&Math.sin(time.value*14)>=0?.3:4;
}
const vp=new THREE.Matrix4(), prevVP=new THREE.Matrix4(), look=new V3();
function view(){
  const go=(px,py,pz,tx,ty,tz)=>{ const k=cut?1:.07; camera.position.lerp(cam2.set(px,py,pz),k); look.lerp(cam2.set(tx,ty,tz),k); cut=false; camera.lookAt(look); };
  const sway=Math.sin(time.value*.9)*.05;
  if(bar.visible) go(sway*.5,3.3,1.7,0,.3,-3.4);
  else if(range.visible||war.visible){ camera.position.set(Math.sin(time.value*.7)*.04+rand(-.1,.1)*shake,1.85+rand(-.07,.07)*shake,.6); camera.lookAt(0,1.9,-12); cut=false; }
  else if(shot){ camera.position.set(shot[0],shot[1],z+shot[2]); camera.lookAt(shot[3],shot[4],z+shot[5]); }
  else if(st==='chase'){ camera.position.set(chase.x*.75+rand(-.15,.15)*shake,3.7+rand(-.1,.1)*shake,z+7.6); camera.lookAt(chase.x*.45,1.3,z-10); cut=true; }
  else if(st==='caught') go(chase.x*.6,3.3,z+5.4,chase.tx,.9,z-6);
  else if(room.visible) go(sway,1.95,1.9,0,1.0,-3);
  else if(st==='menu') go(Math.sin(time.value*.15)*1.5+1,2.6,5.5,.3,1.2,-6);
  else if(st==='board') go(-.9+sway,2.5,-1.2,1.9,.95,-8);
  else if(st==='police'||st==='check') go(.4+sway,2.2,1.5,.7,.7,-4.4);
  else go(1.5+sway,2.7,3.4,-.2,.8,-7);
  camera.updateMatrixWorld(); sky.position.copy(camera.position);
  sun.position.set(SUN.x*25,SUN.y*25+4,z-6+Math.abs(SUN.z)*8); sun.target.position.set(0,0,z-7);
  pU.uCam.value.copy(camera.position);
  const L=fogU.uLP.value, C=fogU.uLC.value; C.forEach(c=>c.set(0,0,0)); let i=0;
  if(indoor){ for(const [j,p] of [[0,[0,3,-1.5]],[1,[0,3,-5]],[2,[1.15,1.3,-.9]]]){ L[j].set(...p); C[j].set(.22,.2,.17); } return; }
  if(loc.lamps) for(const s of world.segs) for(const l of s.userData.lamps){ const lz=l.z+s.position.z; if(lz<z+6&&lz>z-110&&i<3){ L[i].set(l.x,l.y,lz); C[i].set(1.3,.65,.2); i++; } }
  if(range.visible){ L[3].set(-4,4,-8); C[3].set(1,1,1.1); L[4].set(4,4,-8); C[4].set(1,1,1.1); return; }
  if(war.visible){ const f=1+Math.sin(time.value*11)*.25; L[3].set(-6,1.5,-18); C[3].set(2.4*f,.8*f,.15); L[4].set(7,1.5,-30); C[4].set(2.2*f,.7*f,.1); if(sh&&(sh.boom>0||sh.flash>0)){ L[5].set(0,2,-2); C[5].set(3,2,.8); } return; }
  const flash=Math.sin(time.value*14)>0;
  if(st==='chase'||st==='caught'){ L[7].set(myVan.position.x,3,z); C[7].set(flash?2:.1,.1,flash?.2:2.4); }
  else { L[3].set(-4.3,4.3,-7); C[3].set(1.4,1.5,1.8); L[4].set(4.3,4.3,-7); C[4].set(1.4,1.5,1.8); L[6].set(4.4,2,-5.4); C[6].set(.9,.7,.4);
    L[7].set(myVan.position.x,2.9,myVan.position.z); C[7].set(flash?1.1:0,0,flash?0:1.4); }
  const c=cur&&cars[cur.car]; if(c&&c.visible){ const f=c.rotation.y?-1:1; L[5].set(c.position.x,.8,c.position.z+3.2*f); C[5].set(1.7,1.55,1.2); }
  mbU.uFocus.value.set(st==='chase'?chase.x:0,1,z);
}
const aaRT=new THREE.WebGLRenderTarget(2,2,{depthBuffer:false});
const aaMat=pass({tColor:{value:aaRT.texture},uPx:{value:new THREE.Vector2()}},`uniform sampler2D tColor; uniform vec2 uPx; varying vec2 vUv;
float lum(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
void main(){ vec3 m=texture2D(tColor,vUv).rgb; float a=lum(texture2D(tColor,vUv+uPx*vec2(-1,-1)).rgb), b=lum(texture2D(tColor,vUv+uPx*vec2(1,-1)).rgb), c=lum(texture2D(tColor,vUv+uPx*vec2(-1,1)).rgb), d=lum(texture2D(tColor,vUv+uPx).rgb), l=lum(m);
  float lo=min(l,min(min(a,b),min(c,d))), hi=max(l,max(max(a,b),max(c,d)));
  vec2 dir=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+max((a+b+c+d)*.03125,.0078)),-8.,8.)*uPx;
  vec3 x=.5*(texture2D(tColor,vUv-dir/6.).rgb+texture2D(tColor,vUv+dir/6.).rgb), y=x*.5+.25*(texture2D(tColor,vUv-dir*.5).rgb+texture2D(tColor,vUv+dir*.5).rgb);
  float ly=lum(y); gl_FragColor=vec4(ly<lo||ly>hi?x:y,1.); }`);
function render(dt){
  renderer.setRenderTarget(sceneRT); renderer.render(scene,camera); sceneCalls=renderer.info.render.calls;
  vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse); fogU.uInv.value.copy(vp).invert(); fogU.uCam.value.copy(camera.position);
  if(first){ prevVP.copy(vp); first=false; }
  if(S.fx.fog) run(fogMat,fogRT); compU.uOn.value=S.fx.fog?1:0; run(compMat,compRT);
  if(S.fx.particles){ pU.uScale.value=renderer.domElement.height*.75; renderer.setRenderTarget(compRT); renderer.autoClear=false; renderer.render(pScene,camera); renderer.autoClear=true; }
  let out=compRT;
  if(!cut&&S.fx.blur&&!gun.visible){ mbU.uPrev.value.copy(prevVP); mbU.uAmt.value=clamp((1/60)/Math.max(dt,.001),.3,2)*.55; run(mbMat,blurRT); out=blurRT; }
  if(S.fx.bloom) bloom.render(renderer,null,out,dt,false);
  gradeU.tColor.value=out.texture; gradeU.uHit.value=hit; gradeU.uGrade.value=S.fx.grade?1:0;
  const W=renderer.domElement.width, H=renderer.domElement.height; if(aaRT.width!==W||aaRT.height!==H){ aaRT.setSize(W,H); aaMat.uniforms.uPx.value.set(1/W,1/H); }
  run(gradeMat,aaRT); run(aaMat,null);
  prevVP.copy(vp);
}
addEventListener('keydown',e=>{ if(e.code==='ArrowLeft'||e.code==='KeyA') steer(-1); if(e.code==='ArrowRight'||e.code==='KeyD') steer(1); });
let sx=0; renderer.domElement.addEventListener('pointerdown',e=>sx=e.clientX); renderer.domElement.addEventListener('pointerup',e=>{ const d=e.clientX-sx; if(Math.abs(d)>30) steer(Math.sign(d)); });
renderer.domElement.addEventListener('pointerdown',tap);
$('play').onclick=start;
for(const [id,name] of [['loc','maps'],['shop','shop'],['setb','set'],['stagesb','stages']]) $(id).onclick=()=>{ initAudio(); sheet(name); };
$('sclose').onclick=()=>$('sheet').classList.add('hide'); $('quit').onclick=leave;
let last=performance.now(), acc=0, frames=0, slow=0;
function frame(now){
  requestAnimationFrame(frame);
  if(S.fps&&now-last<1000/S.fps-2) return;
  const raw=(now-last)/1000; last=now; const dt=Math.min(raw,1/20);
  time.value+=dt; update(dt); view(); render(dt);
  acc+=raw; frames++;
  if(acc>1){ const f=frames/acc; acc=0; frames=0; slow=S.gfx==='auto'&&f<(S.fps===30?24:45)&&!document.hidden?slow+1:0; if(slow>=2){ slow=0; if(Q!==PRESETS.low){ Q=PRESETS.low; fogU.uSteps.value=Q.steps; mbU.uN.value=Q.blur; pGeo.setDrawRange(0,Q.parts); sun.castShadow=false; resize(); } else if(dynScale>.86){ dynScale-=.07; resize(); } } $('fps').textContent=S.showFps?Math.round(f)+' FPS':''; }
}
applyQuality(); setLocation(S.loc); setMe(); menu();
window.__game={ newGame, sheet, leave, shoot, pickItem, stage(){ return {st,sh,drill:drill&&{t:drill.time,round:drill.round,want:drill.want?.name},items:items.map(i=>[i.name,i.g.visible,i.g.position.x,i.g.position.z]),targets:targets.filter(a=>a.up&&!a.friend).map(a=>a.g.position.toArray()),drones:drones.filter(d=>d.on).map(d=>d.g.position.toArray())}; }, project(v){ const q=new V3(...v).project(camera); return [(q.x+1)/2*innerWidth,(1-q.y)/2*innerHeight]; }, start, stop, steer, S, step(k){ for(let i=0;i<k;i++){ time.value+=1/60; update(1/60); view(); } }, info(){ return {st,n,rating,cash,good,cur,gap:chase?Math.round(z-chase.tz):null,lane:chase?.lane,tlane:chase?.tlane,calls:sceneCalls,haz:hazards.filter(h=>h.on).map(h=>[h.lane,Math.round(z-h.z)])}; }, force(o){ Object.assign(cur,o); }, draw(){ view(); render(1/60); }, endNight(){ n=TOTAL; nextCar(); } };
$('loading').classList.add('hide');
requestAnimationFrame(frame);
