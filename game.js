import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { M, rand, pick } from './core.js';
import { human, pose, idle, makeCar, makeVan, bake, loft, animal, flatten, HEROES, PATROLS } from './models.js';
import { LOCATIONS, buildLocation, benchWithBabky, paints, SL, LANE } from './world.js';

const $ = id => document.getElementById(id);
const V3 = THREE.Vector3;
const { clamp, lerp } = THREE.MathUtils;

/* ================= збереження ================= */
const DEF={coins:0,best:0,hero:'student',patrol:'pixel',loc:'yards',owned:['student','pixel','yards'],
  gfx:'auto',fps:120,sound:true,vib:true,showFps:false,fx:{fog:true,bloom:true,particles:true,blur:true,grade:true},missions:{run:0,coins:0,jump:0,tier:0},up:{doc:0,magnet:0,turbo:0,shoes:0,x2:0}};
let S=structuredClone(DEF);
try{ const d=JSON.parse(localStorage.getItem('povistka-v2')||'null'); if(d) S={...S,...d,fx:{...S.fx,...d.fx},missions:{...S.missions,...d.missions},up:{...S.up,...d.up}};
  else S.best=+localStorage.getItem('povistka-best')||0; }catch(e){}
const save=()=>{ try{ localStorage.setItem('povistka-v2',JSON.stringify(S)); }catch(e){} };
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

/* ================= транспорт і перешкоди ================= */
const hero={h:null}, cops=[];
function setSkins(){
  if(hero.h) scene.remove(hero.h.root); cops.splice(0).forEach(c=>scene.remove(c.root));
  hero.h=human(byId(HEROES,S.hero)); scene.add(hero.h.root);
  for(let i=0;i<2;i++){ const c=human(byId(PATROLS,S.patrol)); scene.add(c.root); cops.push(c); }
}
const chaseVan=makeVan(); scene.add(chaseVan);
const blob=(()=>{ const c=document.createElement('canvas'); c.width=c.height=64; const g=c.getContext('2d'), gr=g.createRadialGradient(32,32,4,32,32,32); gr.addColorStop(0,'rgba(0,0,0,.65)'); gr.addColorStop(1,'rgba(0,0,0,0)'); g.fillStyle=gr; g.fillRect(0,0,64,64);
  const m=new THREE.Mesh(new THREE.PlaneGeometry(1.2,1.2).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false})); scene.add(m); return m; })();

function part(g,geo,mat,x=0,y=0,z=0){ const m=new THREE.Mesh(geo,mat); m.position.set(x,y,z); g.add(m); return m; }
function makeBin(){ const g=new THREE.Group(); part(g,new RoundedBoxGeometry(1.3,.85,.85,3,.08),M.metal,0,.58,0); part(g,new RoundedBoxGeometry(1.4,.14,.95,2,.05),M.black,0,1.05,0);
  for(const x of [-.5,.5]) for(const z of [-.3,.3]) part(g,new THREE.SphereGeometry(.09,8,6),M.black,x,.09,z); for(let i=0;i<4;i++) part(g,new THREE.IcosahedronGeometry(rand(.14,.24),1),i%2?M.black:M.white,rand(-.7,.7),.15,rand(.45,.8)); return bake(g); }
function makeBench(){ const g=new THREE.Group(); for(const z of [-.14,.06,.26]) part(g,new THREE.BoxGeometry(1.8,.07,.16),M.wood,0,.55,z); for(const y of [.78,.98]) part(g,new THREE.BoxGeometry(1.8,.14,.06),M.wood,0,y,-.26);
  for(const x of [-.75,.75]){ part(g,new THREE.BoxGeometry(.12,.55,.55),M.concrete,x,.28,0); part(g,new THREE.BoxGeometry(.08,.6,.08),M.black,x,.75,-.26); } return bake(g); }
function makeCrate(){ const g=new THREE.Group(); for(const [x,y] of [[-.45,.3],[.45,.3],[0,.82]]){ part(g,new THREE.BoxGeometry(.85,.55,.7),M.wood,x,y,0); for(const dy of [-.2,.2]) part(g,new THREE.BoxGeometry(.88,.07,.73),M.black,x,y+dy,0); } return bake(g); }
function makeHay(){ const g=new THREE.Group(); const c=part(g,new THREE.CylinderGeometry(.52,.52,1.7,20),M.hay,0,.52,0); c.rotation.z=Math.PI/2; for(const x of [-.45,.45]){ const t=part(g,new THREE.TorusGeometry(.525,.018,6,24),M.black,x,.52,0); t.rotation.y=Math.PI/2; } return bake(g); }
function makePipe(){ const g=new THREE.Group();
  const rod=(m,r,y,z)=>{ const c=part(g,new THREE.CylinderGeometry(r,r,2.3,16),m,0,y,z); c.rotation.z=Math.PI/2; };
  rod(M.chrome,.24,1.45,0); rod(M.metal,.14,1.95,.05);
  for(const x of [-1.1,1.1]) part(g,new THREE.BoxGeometry(.16,2.1,.3),M.concrete,x,1.05,0);
  for(const x of [-.5,.55]) part(g,new THREE.BoxGeometry(.14,.54,.54),M.metal,x,1.45,0); return bake(g); }
const canvasTex=(w,h,draw)=>{ const c=document.createElement('canvas'); c.width=w; c.height=h; draw(c.getContext('2d')); const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; return t; };
const docTex=canvasTex(128,176,g=>{ g.fillStyle='#eafff0'; g.fillRect(0,0,128,176); g.fillStyle='#0a7a3c'; g.font='900 17px system-ui'; g.textAlign='center'; g.fillText('ВІДСТРОЧКА',64,32,116); for(let y=54;y<130;y+=12) g.fillRect(16,y,rand(60,96),3); g.lineWidth=4; g.strokeStyle='#1b5fd0'; g.beginPath(); g.arc(86,142,20,0,7); g.stroke(); });
const docMat=new THREE.MeshStandardMaterial({map:docTex,emissive:0x66ffaa,emissiveMap:docTex,emissiveIntensity:1.4,side:THREE.DoubleSide});
const coinTex=canvasTex(128,128,g=>{ g.fillStyle='#e8ac2c'; g.fillRect(0,0,128,128); g.fillStyle='#fff0a8'; g.font='900 92px system-ui'; g.textAlign='center'; g.textBaseline='middle'; g.fillText('₴',64,70); });
const coinMat=new THREE.MeshStandardMaterial({map:coinTex,metalness:.8,roughness:.25,emissive:0x8a5a10,emissiveMap:coinTex,emissiveIntensity:1.2});
const coinG=new THREE.CylinderGeometry(.27,.27,.06,20).rotateX(Math.PI/2);
const woodRod=(g,r,y,len)=>{ const c=part(g,new THREE.CylinderGeometry(r,r*1.08,len,14),M.trunk,0,y,0); c.rotation.z=Math.PI/2; return c; };
function makeLog(){ const g=new THREE.Group(); woodRod(g,.34,.34,2); for(const x of [-1,1]){ const e=part(g,new THREE.CircleGeometry(.33,14),M.wood,x*1.005,.34,0); e.rotation.y=x*Math.PI/2; } woodRod(g,.08,.72,.7); return bake(g); }
function makeBranch(){ const g=new THREE.Group(); woodRod(g,.17,1.55,2.5); for(let i=0;i<14;i++) part(g,new THREE.IcosahedronGeometry(rand(.16,.3),0),M.trunk,rand(-1.1,1.1),rand(1.6,2.1),rand(-.2,.2));
  for(const x of [-1.15,1.15]) part(g,new THREE.CylinderGeometry(.1,.14,1.7,10),M.trunk,x,.85,0); return bake(g); }
const stripe=new THREE.MeshStandardMaterial({color:0xd82a20,roughness:.4,emissive:0x400804});
function makeBarrier(){ const g=new THREE.Group(); for(let i=0;i<8;i++) part(g,new THREE.BoxGeometry(.27,.34,.1),i%2?M.white:stripe,-.945+i*.27,1.5,0);
  for(const x of [-1.12,1.12]){ part(g,new THREE.BoxGeometry(.12,1.75,.16),M.chrome,x,.87,0); part(g,new THREE.BoxGeometry(.4,.08,.5),M.black,x,.04,0); part(g,new THREE.SphereGeometry(.09,10,8),M.tail,x,1.85,0); } return bake(g); }
function makeTurnstile(){ const g=new THREE.Group(); for(const x of [-.82,.82]){ part(g,new RoundedBoxGeometry(.34,.95,.8,3,.07),M.chrome,x,.48,0); part(g,new THREE.BoxGeometry(.18,.05,.16),M.lamp,x,.98,.2); }
  for(const y of [.55,.78]){ const c=part(g,new THREE.CylinderGeometry(.035,.035,1.4,10),M.chrome,0,y,0); c.rotation.z=Math.PI/2; } return bake(g); }
function makeSuitcases(){ const g=new THREE.Group(); [[-.5,.36,.62,.72,0x7a2a22],[.3,.42,.78,.84,0x1d3a5c],[.3,.99,.6,.26,0x3a5a32]].forEach(([x,y,w,h,c])=>{ const m=new THREE.MeshStandardMaterial({color:c,roughness:.45});
  part(g,new RoundedBoxGeometry(w,h,.42,3,.08),m,x,y,0); part(g,new THREE.TorusGeometry(.1,.022,6,14,Math.PI),M.black,x,y+h/2,0); }); return bake(g); }
function makeKiosk(){ const g=new THREE.Group(); part(g,new RoundedBoxGeometry(1.7,2.3,1.2,2,.06),M.metal,0,1.15,0); part(g,new THREE.BoxGeometry(1.9,.18,1.45),M.concrete,0,2.4,0); part(g,new THREE.BoxGeometry(1.4,.8,.05),M.glass,0,1.35,.62); part(g,new THREE.BoxGeometry(1.4,.07,.06),M.lamp,0,1.85,.62); return bake(g); }
function makeScooter(){ const g=new THREE.Group(); // хлопець на самокаті мчить назустріч
  part(g,new RoundedBoxGeometry(.2,.07,1.05,2,.03),M.black,0,.17,0); for(const z of [-.5,.5]){ const w=part(g,new THREE.TorusGeometry(.12,.05,10,18),M.black,0,.13,z); w.rotation.y=Math.PI/2; }
  part(g,new THREE.CylinderGeometry(.03,.03,1.05,8),M.chrome,0,.7,.46); part(g,new THREE.BoxGeometry(.5,.05,.05),M.black,0,1.22,.46); part(g,new THREE.SphereGeometry(.05,8,6),M.head,0,1.0,.52);
  bake(g); const h=human(HEROES[3]); h.root.position.set(0,.2,-.12); h.root.rotation.y=Math.PI; h.A.forEach(a=>{ a.sh.rotation.x=1.05; a.el.rotation.x=.45; }); h.L.forEach((l,i)=>{ l.th.rotation.x=i?.3:.05; l.kn.rotation.x=-.25; }); g.add(h.root); return g; }
const BOOST={ doc:{name:'ВІДСТРОЧКА',icon:'📄',time:7,color:0x35ff9a,about:'спокій від патруля'}, magnet:{name:'МАГНІТ',icon:'🧲',time:8,color:0xff4a5a,about:'монети летять до тебе'},
  turbo:{name:'ЕНЕРГЕТИК',icon:'⚡',time:5,color:0xffe23a,about:'турбо, зносиш перешкоди'}, shoes:{name:'КРОСИ',icon:'👟',time:9,color:0x3ac8ff,about:'стрибок через машини'}, x2:{name:'ГРОШІ ×2',icon:'💰',time:10,color:0xc77aff,about:'подвійні монети'} };
const duration=k=>BOOST[k].time+S.up[k]*1.5;
const boostProto={};
function makeBoost(k){ if(boostProto[k]) return boostProto[k].clone(); const B=BOOST[k], hex='#'+B.color.toString(16).padStart(6,'0');
  const t=canvasTex(256,256,c=>{ c.fillStyle='#10142a'; c.beginPath(); c.arc(128,128,124,0,7); c.fill(); c.strokeStyle=hex; c.lineWidth=12; c.stroke(); c.textAlign='center'; c.textBaseline='middle'; c.font='110px system-ui,sans-serif'; c.fillStyle='#fff'; c.fillText(B.icon,128,104); c.font='900 30px system-ui'; c.fillStyle=hex; c.fillText(B.name,128,196,200); });
  const g=new THREE.Group(); g.add(new THREE.Mesh(new THREE.CircleGeometry(.48,28),new THREE.MeshStandardMaterial({map:t,emissive:0xffffff,emissiveMap:t,emissiveIntensity:1,side:THREE.DoubleSide,transparent:true,alphaTest:.5})));
  g.add(new THREE.Mesh(new THREE.TorusGeometry(.56,.035,8,32),new THREE.MeshStandardMaterial({color:0,emissive:B.color,emissiveIntensity:3}))); boostProto[k]=g; return g.clone(); }
const TYPES={ bin:{make:makeBin,len:.5,h:1.0,kind:'jump'}, bench:{make:makeBench,len:.35,h:.8,kind:'jump'}, crate:{make:makeCrate,len:.4,h:1.0,kind:'jump'}, hay:{make:makeHay,len:.5,h:1.0,kind:'jump'},
  log:{make:makeLog,len:.4,h:.75,kind:'jump'}, suitcase:{make:makeSuitcases,len:.3,h:1.0,kind:'jump'}, turnstile:{make:makeTurnstile,len:.4,h:.9,kind:'jump'},
  dog:{make:()=>animal('dog'),len:.55,h:.85,kind:'jump',turn:Math.PI,side:true}, goose:{make:()=>animal('goose'),len:.5,h:.9,kind:'jump',turn:Math.PI,side:true},
  pipe:{make:makePipe,len:.3,kind:'slide'}, branch:{make:makeBranch,len:.3,kind:'slide'}, barrier:{make:makeBarrier,len:.2,kind:'slide'},
  car:{make:()=>makeCar(pick(paints)),len:2.0,kind:'block',turn:Math.PI}, van:{make:makeVan,len:2.4,kind:'block',turn:Math.PI}, kiosk:{make:makeKiosk,len:.7,kind:'block'},
  babky:{make:()=>benchWithBabky(3),len:.5,kind:'block',turn:Math.PI}, scooter:{make:makeScooter,len:.6,kind:'block',speed:5},
  coin:{make:()=>{ const g=new THREE.Group(); g.add(new THREE.Mesh(coinG,coinMat)); return g; },len:.3},
  doc:{make:()=>makeBoost('doc'),len:.4}, magnet:{make:()=>makeBoost('magnet'),len:.4}, turbo:{make:()=>makeBoost('turbo'),len:.4}, shoes:{make:()=>makeBoost('shoes'),len:.4}, x2:{make:()=>makeBoost('x2'),len:.4} };
const pool={}, live=[];
const protos={};
function proto(type){
  if(type==='coin'||BOOST[type]) return TYPES[type].make();
  if(type==='car'){ const i=Math.floor(Math.random()*paints.length); return (protos['car'+i]||(protos['car'+i]=flatten(makeCar(paints[i])))).clone(); }
  return (protos[type]||(protos[type]=flatten(TYPES[type].make()))).clone();
}
function take(type){ let o=(pool[type]||(pool[type]=[])).pop(); if(!o){ o=proto(type); scene.add(o); } return o; }
function spawn(type,lane,z,y=0){ const T=TYPES[type], o=take(type); o.visible=true; o.position.set(lane*LANE,y,z); o.rotation.set(0,T.turn&&!T.side?(Math.random()<.5?T.turn:0):T.side?(Math.random()<.5?1:-1)*Math.PI/2:0,0); if(type==='babky') o.rotation.y=Math.PI; live.push({type,o,lane,z,dead:false,said:false}); }
function release(i){ const it=live[i]; it.o.visible=false; pool[it.type].push(it.o); live.splice(i,1); }
// створюємо об'єкти й шейдери заздалегідь, щоб не було ривків у забігу
function prewarm(){
  const need={coin:36}; for(const k of loc.obs) need[k]=Math.min(need[k]?need[k]+1:2,3); for(const k in BOOST) need[k]=1;
  const got=[]; for(const [k,n] of Object.entries(need)) for(let i=0;i<n;i++){ const o=take(k); o.visible=true; o.position.set(0,0,-20); got.push([k,o]); }
  renderer.compile(scene,camera);
  for(const [k,o] of got){ o.visible=false; pool[k].push(o); }
}
let nextRow=0, rows=0;
function row(z){
  rows++;
  const lanes=[-1,0,1].sort(()=>Math.random()-.5), free=lanes[0], n=rows<3?1:Math.random()<.55?2:1;
  for(let i=1;i<=n;i++) spawn(pick(loc.obs),lanes[i],z);
  if(rows%5===3) spawn(pick(Object.keys(BOOST)),free,z,1.1);
  else for(let i=0;i<4;i++) spawn('coin',free,z+3-i*1.7,.9);
}
const T0={doc:0,magnet:0,turbo:0,shoes:0,x2:0}; let tm={...T0};
const BABKA=['Ой, дивіться, біжить!','А я його маму знаю!','Шапку вдягни, простудишся!','Наркоман, мабуть…','Зупинись, пиріжків візьми!','От молодь пішла!'];
function power(k){ const B=BOOST[k]; tm[k]=duration(k); if(k==='doc') danger=0; say(`${B.icon} ${B.name}!`,1.6); beep(520,.5,'triangle',.18,2.2); buzz(30); const c=new THREE.Color(B.color); burst(x,1.2,z-.5,c.r*1.5,c.g*1.5,c.b*1.5); burst(x,1.7,z-.5,c.r*1.5,c.g*1.5,c.b*1.5); }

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
  low: {dpr:1.0, msaa:0, shadows:false, fog:6, steps:10, bloom:4, blur:5, parts:9000},
  mid: {dpr:1.35,msaa:0, shadows:true,  fog:4, steps:16, bloom:3, blur:6, parts:16000},
  high:{dpr:2.0, msaa:4, shadows:true,  fog:3, steps:24, bloom:2, blur:10,parts:24000},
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
  while(live.length) release(0); prewarm();
}

/* ================= звук ================= */
let ac;
function initAudio(){ try{ ac=ac||new AudioContext(); ac.resume(); }catch(e){} }
function beep(f,dur,type='sine',vol=.12,slide=1){ if(!ac||!S.sound) return; const o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime; o.type=type; o.frequency.setValueAtTime(f,t); o.frequency.exponentialRampToValueAtTime(f*slide,t+dur); g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(.001,t+dur); o.connect(g).connect(ac.destination); o.start(); o.stop(t+dur); }
const buzz=ms=>{ if(!S.vib) return; try{ navigator.vibrate?.(ms); }catch(e){} };

/* ================= гра ================= */
let state='menu', z=0, x=0, y=0, vy=0, lane=0, slide=0, speed=11, dist=0, coins=0, gap=3.2, danger=0, hit=0, shake=0, msgT=0, stepT=0, overT=0, jumps=0, first=true, god=false;
function say(t,d=1.6){ $('msg').textContent=t; $('msg').style.opacity=1; msgT=d; }
function reset(){
  while(live.length) release(0);
  z=0; x=0; y=0; vy=0; lane=0; slide=0; speed=11; dist=0; coins=0; jumps=0; gap=3; danger=2.5; tm={...T0}; hit=0; rows=0; nextRow=-28;
  world.segs.forEach((s,i)=>s.position.z=SL-i*SL); first=true;
  const h=hero.h; h.root.rotation.set(0,0,0);
}
function screen(name){ for(const id of ['menu','pausebox','over']) $(id).classList.toggle('hide',id!==name); $('hud').classList.toggle('hide',name==='menu'); }
function start(){ initAudio(); closeSheet(); reset(); state='play'; screen(null); say(pick(['Молодий чоловіче, зачекайте!','Документики можна?','Гей, куди так швидко?']),2); }
function pause(){ if(state!=='play') return; state='pause'; $('pinfo').textContent=`${Math.floor(dist)} м · ₴ ${coins}`; screen('pausebox'); }
function resume(){ initAudio(); state='play'; screen(null); }
function toMenu(){ state='menu'; reset(); gap=3.4; screen('menu'); menuUI(); }
document.addEventListener('visibilitychange',()=>{ if(document.hidden) pause(); });
function move(dir){
  if(state!=='play') return;
  if(dir==='left'&&lane>-1){ lane--; beep(300,.08,'sine',.05,1.4); }
  if(dir==='right'&&lane<1){ lane++; beep(300,.08,'sine',.05,1.4); }
  if(dir==='up'&&y<=.001){ vy=tm.shoes>0?10.8:7.4; slide=0; jumps++; beep(340,.16,'triangle',.1,2); burst(x,.1,z,.25,.28,.35); }
  if(dir==='down'){ slide=.75; if(y>0) vy=-12; beep(200,.2,'sawtooth',.06,.5); }
}
let sx=0,sy=0,swiped=true;
const cv=renderer.domElement;
cv.addEventListener('pointerdown',e=>{ sx=e.clientX; sy=e.clientY; swiped=false; });
cv.addEventListener('pointermove',e=>{ if(swiped) return; const dx=e.clientX-sx, dy=e.clientY-sy; if(Math.max(Math.abs(dx),Math.abs(dy))<22) return; swiped=true; move(Math.abs(dx)>Math.abs(dy)?(dx>0?'right':'left'):(dy>0?'down':'up')); });
cv.addEventListener('pointerup',()=>swiped=true);
addEventListener('keydown',e=>{ const m={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',ArrowUp:'up',KeyW:'up',Space:'up',ArrowDown:'down',KeyS:'down'}[e.code]; if(m&&state==='play'){ e.preventDefault(); if(!e.repeat) move(m); } if(e.code==='KeyP') state==='pause'?resume():pause(); });

/* ---- завдання ---- */
const MISSIONS=[
  {id:'run',  text:n=>`Пробіжи ${n} м загалом`, goal:t=>600*(t+1), pay:t=>80+t*40},
  {id:'coins',text:n=>`Збери ${n} ₴ загалом`,   goal:t=>60*(t+1),  pay:t=>60+t*30},
  {id:'jump', text:n=>`Стрибни ${n} разів`,     goal:t=>20*(t+1),  pay:t=>50+t*30},
];
function progress(){
  const m=S.missions; m.run+=Math.floor(dist); m.coins+=coins; m.jump+=jumps;
}
function collect(it){ coins+=tm.x2>0?2:1; it.dead=true; it.o.visible=false; burst(x,y+.9,z-.2,1.3,.85,.2); beep(1100,.09,'sine',.08,1.5); }
function caught(){
  state='over'; overT=0; const d=Math.floor(dist), rec=d>S.best; if(rec) S.best=d; S.coins+=coins; progress(); save();
  beep(180,.7,'sawtooth',.2,.3); buzz([80,60,160]);
  setTimeout(()=>{ if(state!=='over') return; $('osub').textContent=`«Проїдемо уточнити дані»`; $('odist').textContent=d+' м'; $('ocoins').textContent='+₴ '+coins; $('orec').textContent=rec?'НОВИЙ РЕКОРД!':'Рекорд: '+S.best+' м'; screen('over'); },1300);
}
function stumble(){
  if(tm.doc>0||tm.turbo>0||god) return;
  hit=1; shake=1; buzz(70); beep(110,.3,'square',.18,.5); burst(x,y+.9,z-.3,1.2,.6,.25);
  if(danger>0){ caught(); return; }
  danger=7; speed*=.75; say('Наздоганяють! Ще одна помилка — і все',2);
}
function update(dt){
  const playing=state==='play', h=hero.h;
  if(playing){
    speed=lerp(speed,Math.min(11+dist*.012,23)*(tm.turbo>0?1.5:1),1-Math.exp(-dt*(tm.turbo>0?3:.8)));
    z-=speed*dt; dist+=speed*dt*.8;
    if(z-95<nextRow){ row(nextRow); nextRow-=clamp(Math.min(speed,23)*rand(1.05,1.5),14,30); }
    for(const k in tm) tm[k]=Math.max(0,tm[k]-dt);
  }
  if(state==='over'){ overT+=dt; speed=lerp(speed,0,1-Math.exp(-dt*9)); z-=speed*dt*.3; }
  x=lerp(x,lane*LANE,1-Math.exp(-dt*15));
  vy-=22*dt; y=Math.max(0,y+vy*dt); if(y===0) vy=0; slide-=dt; danger-=dt; hit=Math.max(0,hit-dt*1.6); shake=Math.max(0,shake-dt*2.5);
  for(const s of world.segs){ if(s.position.z-SL>z+12) s.position.z-=SL*world.segs.length; s.visible=z-s.position.z<(Q===PRESETS.low?110:200); }
  for(let i=live.length-1;i>=0;i--){
    const it=live[i], T=TYPES[it.type], boost=BOOST[it.type], coin=it.type==='coin';
    if(it.z>z+14){ release(i); continue; }
    if(coin) it.o.rotation.y+=dt*3.5; else if(boost) it.o.rotation.y=Math.sin(time.value*3)*.5;
    if(!playing||it.dead) continue;
    if(T.speed&&it.z>z-55){ it.z+=T.speed*dt; it.o.position.z=it.z; }
    if(coin&&tm.magnet>0&&it.z>z-14&&it.z<z+2){ const k=1-Math.exp(-dt*11), q=it.o.position; q.x=lerp(q.x,x,k); q.y=lerp(q.y,y+.9,k); it.z=lerp(it.z,z-.3,k); q.z=it.z;
      if(Math.hypot(q.x-x,it.z-z)<1.3){ collect(it); } continue; }
    if(it.type==='babky'&&!it.said&&it.z>z-13){ it.said=true; if(msgT<=0) say('👵 '+pick(BABKA),1.4); }
    if(Math.abs(it.z-z)>T.len+.3+speed*dt*.5||Math.abs(x-it.lane*LANE)>1.15) continue;
    if(coin){ if(Math.abs(y+.9-it.o.position.y)<1.2) collect(it); }
    else if(boost){ it.dead=true; it.o.visible=false; power(it.type); }
    else { const clear=(tm.shoes>0&&y>.75)||(T.kind==='jump'?y>T.h-.45:T.kind==='slide'?slide>0:false);
      if(clear) continue;
      it.dead=true;
      if(tm.turbo>0){ it.o.visible=false; shake=.6; burst(x,1,it.z,1.4,1.1,.4); burst(x,1.6,it.z,1.4,.7,.2); beep(90,.2,'square',.14,.5); continue; }
      if(T.kind==='block'){ lane=x>it.lane*LANE?Math.min(1,it.lane+1):Math.max(-1,it.lane-1); if(lane===it.lane) lane=it.lane?0:1; } stumble(); }
  }
  if(state==='menu'){
    h.root.position.set(0,0,z); h.root.rotation.y=Math.PI+Math.sin(time.value*.5)*.25; idle(h,time.value);
    cops.forEach((c,i)=>{ const s=i?1:-1; c.root.visible=true; c.root.position.set(s*1.25,0,z-4.5); c.root.rotation.y=Math.PI-s*.15; idle(c,time.value+i*2); });
    chaseVan.visible=true; chaseVan.position.set(-.4,0,z-9.5); chaseVan.rotation.y=.45;
  } else {
    h.root.position.set(x,y,z); h.root.rotation.y=(lane*LANE-x)*-.14;
    if(playing) pose(h,dt,speed,y>.05,slide>0&&y<.2);
    else { h.A.forEach(a=>{ a.sh.rotation.x=lerp(a.sh.rotation.x,2.7,dt*6); a.el.rotation.x=.2; }); h.L.forEach(l=>{ l.th.rotation.x*=.85; l.kn.rotation.x*=.85; }); h.torso.rotation.x*=.9; h.hips.position.y=lerp(h.hips.position.y,.95,.1); }
    stepT-=dt; if(playing&&y===0&&stepT<=0){ stepT=.22; burst(x,.05,z+.2,.04,.05,.08); }
    const want=state==='over'?1.2:tm.doc>0||tm.turbo>0?16:danger>0?2.9:dist<12?3.2:11;
    gap=lerp(gap,want,1-Math.exp(-dt*(state==='over'?5:1.6)));
    cops.forEach((c,i)=>{ const side=i?1:-1, cx=state==='over'?x+side*.8:clamp(x+side*.95,-3.6,3.6); c.root.position.x=lerp(c.root.position.x,cx,1-Math.exp(-dt*5)); c.root.position.y=0; c.root.position.z=z+gap+(state==='over'?-.7:i*.6); c.root.visible=gap<6; c.root.rotation.y=0;
      if(state==='over'&&overT>.6){ idle(c,time.value+i); } else pose(c,dt,speed,false,false); });
    chaseVan.position.set(state==='over'?lerp(5,x+2.4,clamp(overT*1.6,0,1)):-.3,0,state==='over'?z+1.2:z+gap+6); chaseVan.rotation.y=Math.PI; chaseVan.visible=state==='over'||gap>5;
  }
  blob.position.set(h.root.position.x,.015,z); blob.visible=!Q.shadows;
  if(msgT>0){ msgT-=dt; if(msgT<=0) $('msg').style.opacity=0; }
}
const vp=new THREE.Matrix4(), prevVP=new THREE.Matrix4(), lampList=[];
let shot=null, sceneCalls=0;
function view(){
  const t=time.value, portrait=camera.aspect<1;
  if(shot){ camera.position.set(shot[0],shot[1],z+shot[2]); camera.lookAt(shot[3],shot[4],z+shot[5]); }
  else if(state==='menu'){ const a=Math.sin(t*.2)*.22; camera.position.set(Math.sin(a)*4.2,1.75,z+Math.cos(a)*(portrait?4.3:4.0)); camera.lookAt(0,portrait?.92:1.05,z-1); }
  else { camera.position.set(x*.72+rand(-.12,.12)*shake,3.15+y*.35+rand(-.1,.1)*shake,z+(portrait?5.4:5.8)); camera.lookAt(x*.45,1.25+y*.2,z-6); }
  camera.updateMatrixWorld();
  sky.position.copy(camera.position);
  sun.position.set(x+SUN.x*25,SUN.y*25+4,z-6+Math.abs(SUN.z)*8); sun.target.position.set(x,0,z-7);
  pU.uCam.value.copy(camera.position);
  const L=fogU.uLP.value, C=fogU.uLC.value; C.forEach(c=>c.set(0,0,0));
  let n=0;
  if(loc.lamps) for(const s of world.segs) for(const l of s.userData.lamps){ const lz=l.z+s.position.z; if(lz<z+6&&lz>z-110&&n<6){ L[n].set(l.x,l.y,lz); C[n].set(1.3,.65,.2); n++; } }
  if(chaseVan.visible&&state!=='menu'){ L[6].copy(chaseVan.position); L[6].y+=1; L[6].z-=3; C[6].set(.8,.75,.6); }
  if(tm.doc>0){ L[7].set(x,1,z); C[7].set(.1,.8,.35); }
  mbU.uFocus.value.set(x,y+1,z);
}
function render(dt){
  renderer.setRenderTarget(sceneRT); renderer.render(scene,camera); sceneCalls=renderer.info.render.calls;
  vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse); fogU.uInv.value.copy(vp).invert(); fogU.uCam.value.copy(camera.position);
  if(first){ prevVP.copy(vp); first=false; }
  const on=S.fx;
  if(on.fog) run(fogMat,fogRT); compU.uOn.value=on.fog?1:0; run(compMat,compRT);
  if(on.particles){ pU.uScale.value=renderer.domElement.height*.75; renderer.setRenderTarget(compRT); renderer.autoClear=false; renderer.render(pScene,camera); renderer.autoClear=true; }
  let out=compRT;
  if(on.blur&&state==='play'){ mbU.uPrev.value.copy(prevVP); mbU.uAmt.value=clamp((1/60)/Math.max(dt,.001),.3,2)*.5; run(mbMat,blurRT); out=blurRT; }
  if(on.bloom) bloom.render(renderer,null,out,dt,false);
  gradeU.tColor.value=out.texture; gradeU.uHit.value=hit; gradeU.uSafe.value=tm.doc>0?.7+.3*Math.sin(time.value*8):0; gradeU.uGrade.value=on.grade?1:0; run(gradeMat,null);
  prevVP.copy(vp);
}

/* ================= меню ================= */
const FXN=[['fog','Об’ємний туман'],['bloom','Bloom (сяйво)'],['particles','GPU-частинки'],['blur','Motion blur'],['grade','Кольорокорекція']];
let tab=null;
function menuUI(){ $('mcoins').textContent='₴ '+S.coins; $('mbest').textContent='🏆 '+S.best+' м'; $('mloc').textContent=byId(LOCATIONS,S.loc).icon+' '+byId(LOCATIONS,S.loc).name;
  const m=S.missions; $('dot').classList.toggle('hide',!MISSIONS.some(q=>m[q.id]>=q.goal(m.tier))); }
function el(tag,cls,text){ const e=document.createElement(tag); if(cls) e.className=cls; if(text!==undefined) e.textContent=text; return e; }
function closeSheet(){ tab=null; $('sheet').classList.add('hide'); document.querySelectorAll('#nav button').forEach(b=>b.classList.remove('on')); }
function choose(kind,item){
  if(!S.owned.includes(item.id)){
    if(S.coins<item.price){ say(`Бракує ₴ ${item.price-S.coins}`,1.4); beep(160,.2,'square',.1); return; }
    S.coins-=item.price; S.owned.push(item.id); beep(660,.35,'triangle',.18,2);
  }
  S[kind]=item.id; save();
  if(kind==='loc'){ setLocation(item.id); toMenu(); openSheet('loc'); } else { setSkins(); menuUI(); openSheet(tab); }
}
function card(kind,item,img){
  const own=S.owned.includes(item.id), sel=S[kind]===item.id, b=el('button','card'+(sel?' sel':''));
  if(img){ const i=el('img'); i.src=img; i.alt=''; b.append(i); } else b.append(el('div','ico',item.icon));
  b.append(el('div','nm',item.name), el('div','pr',sel?'✓ обрано':own?'обрати':'₴ '+item.price)); b.onclick=()=>choose(kind,item); return b;
}
function seg(label,opts,cur,set){
  const r=el('div','row'); r.append(el('span',null,label)); const g=el('div','seg');
  for(const [v,t] of opts){ const b=el('button',v===cur?'on':'',t); b.onclick=()=>{ set(v); save(); openSheet('set'); }; g.append(b); }
  r.append(g); return r;
}
function openSheet(name){
  tab=name; const body=$('sbody'); body.textContent=''; $('sheet').classList.remove('hide');
  document.querySelectorAll('#nav button').forEach(b=>b.classList.toggle('on',b.dataset.tab===name));
  $('stitle').textContent={boost:'Бустери',hero:'Втікачі',patrol:'Скіни ТЦК',loc:'Локації',task:'Завдання',set:'Налаштування'}[name];
  if(name==='hero'||name==='patrol'){ const g=el('div','grid'); for(const it of name==='hero'?HEROES:PATROLS) g.append(card(name,it,thumbs[it.id])); body.append(g); }
  if(name==='loc'){ const g=el('div','grid'); for(const it of LOCATIONS) g.append(card('loc',it)); body.append(g); }
  if(name==='boost'){ for(const [k,B] of Object.entries(BOOST)){ const lv=S.up[k], cost=100*(lv+1), r=el('div','task'), t=el('div'); t.append(el('b',null,`${B.icon} ${B.name}`), el('div','note',`${B.about} · ${duration(k)} с · рівень ${lv}/4`));
      const btn=el('button','buy',lv>=4?'МАКС':'₴ '+cost); btn.disabled=lv>=4; btn.onclick=()=>{ if(S.coins<cost){ say(`Бракує ₴ ${cost-S.coins}`,1.4); return; } S.coins-=cost; S.up[k]++; save(); beep(660,.35,'triangle',.18,2); menuUI(); openSheet('boost'); }; r.append(t,btn); body.append(r); }
    body.append(el('p','note','Бустери трапляються на дорозі. Тут можна подовжити їхню дію.')); }
  if(name==='task'){ const m=S.missions;
    for(const q of MISSIONS){ const goal=q.goal(m.tier), done=m[q.id]>=goal, r=el('div','task'); r.append(el('span',null,q.text(goal)), el('b',null,done?'✓ готово':`${m[q.id]} / ${goal}`)); body.append(r); }
    const all=MISSIONS.every(q=>m[q.id]>=q.goal(m.tier)), pay=MISSIONS.reduce((a,q)=>a+q.pay(m.tier),0), b=el('button','big',all?`Забрати ₴ ${pay}`:`Нагорода за всі три: ₴ ${pay}`); b.disabled=!all;
    b.onclick=()=>{ S.coins+=pay; S.missions={run:0,coins:0,jump:0,tier:m.tier+1}; save(); beep(660,.5,'triangle',.18,2); menuUI(); openSheet('task'); }; body.append(b); }
  if(name==='set'){
    body.append(seg('Графіка',[['auto','Авто'],['low','Швидка'],['mid','Середня'],['high','Макс']],S.gfx,v=>{ S.gfx=v; applyQuality(); }));
    body.append(seg('Ліміт FPS',[[60,'60'],[120,'120'],[0,'∞']],S.fps,v=>S.fps=v));
    body.append(seg('Звук',[[true,'Так'],[false,'Ні']],S.sound,v=>S.sound=v));
    body.append(seg('Вібрація',[[true,'Так'],[false,'Ні']],S.vib,v=>S.vib=v));
    body.append(seg('Показувати FPS',[[true,'Так'],[false,'Ні']],S.showFps,v=>S.showFps=v));
    for(const [k,n] of FXN) body.append(seg(n,[[true,'Увімк'],[false,'Вимк']],S.fx[k],v=>S.fx[k]=v));
    body.append(el('p','note','120 FPS можливі тільки на екрані 120 Гц, і браузер може обмежувати частоту. Для плавності обери «Швидка».'));
  }
}
document.querySelectorAll('#nav button').forEach(b=>b.onclick=()=>{ initAudio(); tab===b.dataset.tab?closeSheet():openSheet(b.dataset.tab); });
$('sclose').onclick=closeSheet; $('mloc').onclick=()=>openSheet('loc');
$('play').onclick=start; $('pb').onclick=pause; $('resume').onclick=resume; $('again').onclick=start; $('home').onclick=toMenu; $('quit').onclick=()=>{ S.coins+=coins; progress(); save(); toMenu(); };

/* ---- мініатюри скінів: 3D-рендер кожної моделі ---- */
const thumbs={};
function makeThumbs(){
  const sc=new THREE.Scene(); sc.add(new THREE.HemisphereLight(0xdfe8ff,0x554433,2.2)); const d=new THREE.DirectionalLight(0xfff0e0,2.6); d.position.set(2,3,4); sc.add(d);
  const W=180,H=240, cam=new THREE.PerspectiveCamera(30,W/H,.1,20); cam.position.set(0,1.15,3.8); cam.lookAt(0,.98,0);
  const rt=new THREE.WebGLRenderTarget(W,H,{samples:4}), buf=new Uint8Array(W*H*4), c=document.createElement('canvas'); c.width=W; c.height=H; const g=c.getContext('2d');
  renderer.setClearColor(0x000000,0);
  for(const look of [...HEROES,...PATROLS]){
    const h=human(look); idle(h,1); h.root.rotation.y=Math.PI+.35; sc.add(h.root);
    renderer.setRenderTarget(rt); renderer.clear(); renderer.render(sc,cam); renderer.readRenderTargetPixels(rt,0,0,W,H,buf); sc.remove(h.root); h.root.traverse(o=>o.geometry?.dispose());
    const img=g.createImageData(W,H);
    for(let yy=0;yy<H;yy++) for(let xx=0;xx<W;xx++){ const s=((H-1-yy)*W+xx)*4, t=(yy*W+xx)*4; for(let k=0;k<3;k++) img.data[t+k]=Math.pow(buf[s+k]/255,1/2.2)*255; img.data[t+3]=buf[s+3]; }
    g.putImageData(img,0,0); thumbs[look.id]=c.toDataURL();
  }
  rt.dispose(); renderer.setClearColor(0x000000,1); renderer.setRenderTarget(null);
}

/* ================= цикл ================= */
let hudKey='';
function hudText(){
  const active=Object.keys(tm).filter(k=>tm[k]>0).map(k=>`${BOOST[k].icon} ${Math.ceil(tm[k])}`).join('  '), d=Math.floor(dist), key=d+'|'+coins+'|'+active;
  if(key===hudKey) return; hudKey=key; $('dist').textContent=d+' м'; $('coins').textContent='₴ '+coins; $('boosts').textContent=active;
}
let last=performance.now(), acc=0, frames=0, slow=0, fast=0, autoLevel=1;
function frame(now){
  requestAnimationFrame(frame);
  if(S.fps&&now-last<1000/S.fps-1.6) return;
  const raw=(now-last)/1000; last=now; const dt=Math.min(raw,1/20);
  if(state!=='pause'){ time.value+=dt; if(state!=='poster') update(dt); view(); }
  render(dt);
  if(state==='play') hudText();
  acc+=raw; frames++;
  if(acc>1){ const f=frames/acc; acc=0; frames=0; $('fps').textContent=S.showFps?Math.round(f)+' FPS':'';
    // авторежим: спершу знижуємо роздільність, потім ефекти
    if(S.gfx==='auto'&&!document.hidden){ const goal=S.fps===60?52:70;
      slow=f<goal?slow+1:0;
      if(slow>=2){ slow=0; if(dynScale>.75){ dynScale-=.12; resize(); } else if(Q!==PRESETS.low){ Q=PRESETS.low; fogU.uSteps.value=Q.steps; mbU.uN.value=Q.blur; pGeo.setDrawRange(0,Q.parts); sun.castShadow=false; resize(); } } } }
}

/* ================= старт ================= */
applyQuality(); setLocation(S.loc); setSkins(); makeThumbs(); reset(); gap=3.4; screen('menu'); menuUI();
window.__game={ start, move, toMenu, openSheet, closeSheet, god(){god=true}, S, live,
  setLoc(id){ setLocation(id); toMenu(); }, setLook(h,p){ S.hero=h; S.patrol=p; setSkins(); },
  step(n){ for(let i=0;i<n;i++){ time.value+=1/60; update(1/60); view(); } },
  pose(cam){ shot=cam; }, spawn, power, get tris(){ return renderer.info.render.triangles; }, draw(){ view(); render(1/60); },
  scenePoster(cam){ reset(); state='poster'; screen('menu'); $('menu').classList.add('hide'); $('msg').style.opacity=0;
    const run=(h,ph)=>{ h.phase=ph-3; pose(h,.3,11,false,false); };
    hero.h.root.position.set(0,0,0); hero.h.root.rotation.set(0,0,0); run(hero.h,1.25);
    cops.forEach((c,i)=>{ c.root.visible=true; c.root.position.set(i?1.25:-1.2,0,2.4+i*.6); c.root.rotation.set(0,0,0); run(c,i?4.3:1.5); });
    chaseVan.visible=true; chaseVan.position.set(.7,0,7.5); chaseVan.rotation.y=Math.PI-.2;
    world.segs.forEach((s,i)=>s.position.z=SL*4-i*SL); blob.visible=false; shot=cam; },
  info(){ return {state,dist:Math.round(dist),coins,bank:S.coins,lane,calls:sceneCalls}; } };
$('loading').classList.add('hide');
requestAnimationFrame(frame);
