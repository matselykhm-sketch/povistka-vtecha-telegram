// Локації: небо, світло, погода та процедурні секції вулиці
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { M, pbr, fbm, hash, rand, pick } from './core.js';
import { makeCar, sitting, human, idle, animal, BABKY } from './models.js';

const V3=THREE.Vector3, C=(r,g,b)=>new V3(r,g,b);
export const SL=36, LANE=2.3;
const std=(color,o={})=>new THREE.MeshStandardMaterial({color,roughness:.7,...o});

M.line=std(0x9a9a92,{roughness:.6});
M.glass=std(0x0b1220,{metalness:1,roughness:.04,envMapIntensity:2});
M.chrome=std(0xaab4c2,{metalness:1,roughness:.22});
M.black=std(0x08090b,{roughness:.7});
M.white=std(0xd9d9d4,{roughness:.45});
M.trunk=std(0x2b211a,{roughness:1,normalMap:M.mud.normalMap});
M.head=std(0x000000,{emissive:0xfff0d0,emissiveIntensity:5});
M.tail=std(0x000000,{emissive:0xff1420,emissiveIntensity:4});
M.lamp=std(0x000000,{emissive:0xffa648,emissiveIntensity:7});
M.van=std(0xc4c7c0,{metalness:.45,roughness:.28,envMapIntensity:1.3});
export const paints=[0x6b1d22,0x1d3a5c,0xb8b4a8,0x2e4a38,0x17181c].map(c=>std(c,{metalness:.7,roughness:.2,envMapIntensity:1.6}));
M.snow=pbr(256,3,(u,v,x,y)=>{ const n=fbm(u,v,8,5), g=hash(x,y); return {c:[196+n*46+g*12,204+n*42+g*12,222+n*30],h:n*3+g*.3,r:.55+g*.3}; });
M.slush=pbr(512,3,(u,v,x,y)=>{ const n=fbm(u,v,48,3), s=Math.max(0,Math.min(1,(fbm(u,v,5,5)-.5)*6)), g=hash(x,y); const d=34+n*26+g*14; return {c:[d+s*(170-d),d+s*(178-d),d+6+s*(196-d)],h:n+s*1.5,r:s>.5?.7:.18,m:s>.5?0:.4}; });
M.cobble=pbr(512,4,(u,v,x,y)=>{ const row=y>>5, sx=x+(row%2)*24, gap=y%32<3||sx%48<3, t=hash(sx/48|0,row), n=fbm(u,v,24,3); return gap?{c:[34,30,26],h:0,r:.95}:{c:[92+t*46+n*30,84+t*40+n*28,76+t*30+n*26],h:2+n+Math.sin((y%32)/32*3.14),r:.55+n*.3}; });
M.dirt=pbr(512,3,(u,v,x,y)=>{ const n=fbm(u,v,24,5), g=hash(x,y), rut=fbm(u,v,4,4); return {c:[104+n*50+g*22-rut*30,82+n*40+g*18-rut*24,56+n*28+g*12-rut*16],h:n*2+g*.5,r:.92}; });
M.grass=pbr(256,4,(u,v,x,y)=>{ const n=fbm(u,v,16,5), g=hash(x,y); return {c:[48+n*50+g*20,86+n*66+g*34,30+n*22],h:n+g,r:.92}; });
M.wood=pbr(256,4,(u,v,x,y)=>{ const b=x>>5, n=fbm(u*1,v*.15,32,3), gap=x%32<2; return gap?{c:[30,20,12],h:0,r:.9}:{c:[126+n*60+hash(b,1)*30,88+n*44+hash(b,1)*22,52+n*24],h:1+n,r:.78}; });
M.hay=pbr(256,5,(u,v,x,y)=>{ const n=fbm(u*3,v*.3,24,3), g=hash(x,y>>2); return {c:[176+n*50+g*30,140+n*44+g*22,60+n*24],h:n*2+g,r:.95}; });

function signMat(text,bg,fg){
  const c=document.createElement('canvas'); c.width=512; c.height=128; const g=c.getContext('2d'); g.fillStyle=bg; g.fillRect(0,0,512,128); g.fillStyle=fg; g.font='900 76px system-ui,sans-serif'; g.textAlign='center'; g.textBaseline='middle'; g.fillText(text,256,68,480);
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; return std(0xffffff,{map:t,emissive:0xffffff,emissiveMap:t,emissiveIntensity:.9,roughness:.4});
}
const signs=[signMat('ШАУРМА','#8a1410','#ffe9a0'),signMat('ПРОДУКТИ 24','#0d4a34','#eafff2'),signMat('АПТЕКА','#eef2ee','#0a8a4a'),signMat('КАВА З СОБОЮ','#3a2210','#ffd9a0'),signMat('РЕМОНТ ВЗУТТЯ','#12307a','#fff'),signMat('САЛО · МЕД','#f2d25a','#4a2a08'),signMat('СЕКОНД ХЕНД','#5a1a6a','#fff')];
const awn=[0xb3261e,0x1d6a9a,0x2f7a3a,0xd28a12].map(c=>std(c,{roughness:.8,side:THREE.DoubleSide,normalMap:M.hoodie.normalMap}));
const fruit=[0xd63a1e,0xf29a12,0x79b51c,0xc9a227].map(c=>std(c,{roughness:.4}));
const walls=[0xe8e0cc,0xbfd2e4,0xe6c58a].map(c=>std(c,{roughness:.9,normalMap:M.concrete.normalMap}));
const roofs=[0x8a2f22,0x3b5a4a,0x5a4034].map(c=>std(c,{roughness:.6,metalness:.3,normalMap:M.metal.normalMap}));
const leafM=std(0x3f6a26,{roughness:.85,flatShading:true});

function mesher(){
  const bins=new Map();
  const add=(mat,g)=>{ if(g.index) g=g.toNonIndexed(); if(!bins.has(mat)) bins.set(mat,[]); bins.get(mat).push(g); };
  const api={ add,
    box(mat,x,y,z,sx,sy,sz,tile=3){ const g=new THREE.BoxGeometry(sx,sy,sz), uv=g.attributes.uv, d=[[sz,sy],[sz,sy],[sx,sz],[sx,sz],[sx,sy],[sx,sy]];
      for(let f=0;f<6;f++) for(let v=0;v<4;v++){ const i=f*4+v; uv.setXY(i,uv.getX(i)*d[f][0]/tile,uv.getY(i)*d[f][1]/tile); } g.translate(x,y,z); add(mat,g); },
    rod(mat,a,b,r0,r1=r0,seg=6){ const d=b.clone().sub(a), g=new THREE.CylinderGeometry(r1,r0,d.length(),seg,1,true);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0,1,0),d.normalize())); g.translate((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2); add(mat,g); },
    blob(mat,x,y,z,r,sy=1){ const g=new THREE.IcosahedronGeometry(r,1); g.scale(1,sy,1); g.translate(x,y,z); add(mat,g); },
    build(){ const grp=new THREE.Group(); for(const [mat,list] of bins){ const m=new THREE.Mesh(mergeGeometries(list),mat); m.receiveShadow=true; m.castShadow=mat!==M.side&&mat!==M.asphalt; grp.add(m); } return grp; } };
  return api;
}
function tree(b,a,dir,len,r,depth,leaves,snow){
  const end=a.clone().addScaledVector(dir,len); b.rod(M.trunk,a,end,r,r*.65,5);
  if(depth<=0){ if(leaves) b.blob(leafM,end.x,end.y,end.z,rand(.35,.65),.8); if(snow) b.blob(M.snow,end.x,end.y,end.z,.09,.5); return; }
  for(let i=0;i<3;i++){ const d=dir.clone().add(new V3(rand(-.9,.9),rand(-.2,.8),rand(-.9,.9))).normalize(); tree(b,i?a.clone().lerp(end,rand(.6,1)):end,d,len*rand(.6,.8),r*.6,depth-1,leaves,snow); }
}
const up=()=>new V3(rand(-.1,.1),1,rand(-.1,.1)).normalize();

function ground(b,road,side,soil){
  b.box(road,0,-.25,-SL/2,8.4,.5,SL,6);
  for(const s of [-1,1]){ b.box(M.concrete,s*4.35,.07,-SL/2,.3,.16,SL,2); b.box(side,s*5.6,0,-SL/2,2.2,.14,SL,2.4); b.box(soil,s*13,-.04,-SL/2,12.6,.12,SL,4); }
}
function lamp(b,lamps,v,snow){
  const s=v%2?1:-1; b.rod(M.chrome,new V3(s*4.8,0,-18),new V3(s*4.8,6,-18),.11,.08,8); b.rod(M.chrome,new V3(s*4.8,6,-18),new V3(s*3.6,6.3,-18),.07);
  b.box(M.black,s*3.5,6.35,-18,.75,.22,.4); b.box(M.lamp,s*3.5,6.2,-18,.55,.1,.3); if(snow) b.box(M.snow,s*3.5,6.52,-18,.8,.12,.45); lamps.push(new V3(s*3.5,5.9,-18));
  for(const y of [7.2,7.7]) b.rod(M.black,new V3(-13,y,-30),new V3(13,y-.5,-31),.015);
}
function panelHouse(b,v,s,snow){
  const w=['w0','w1','w2'][(v+(s>0?1:0))%3], h=v%2?27:15, x=s*16, len=SL-3;
  b.box(M[w],x,h/2,-SL/2,6,h,len,12); b.box(snow?M.snow:M.concrete,x,h+.25,-SL/2,6.4,.5,len+.4);
  const fx=x-s*3.05;
  for(let f=1;f<h/3;f++) for(let c=0;c<4;c++){ if(Math.random()<.4) continue; const z=-4-c*8.5, y=f*3+.55;
    b.box(M.concrete,fx-s*.45,y,z,.9,.12,2.4); b.box(Math.random()<.5?M.metal:M[w],fx-s*.9,y+.55,z,.08,1,2.4,12); b.box(M.white,fx-s*.93,y+1.08,z,.1,.06,2.46);
    if(Math.random()<.5){ b.box(M.glass,fx-s*.82,y+1.75,z,.05,1.35,2.3); for(const q of [-.6,0,.6]) b.box(M.white,fx-s*.86,y+1.75,z+q,.04,1.4,.05); }
    if(snow) b.box(M.snow,fx-s*.45,y+.1,z,.9,.08,2.4);
    if(Math.random()<.3){ b.box(M.white,fx-s*.15,y+1.7,z+2,.3,.55,.8); b.box(M.black,fx-s*.31,y+1.7,z+2,.02,.4,.55); } }
  for(const z of [-9,-26]){ b.box(M.metal,fx-s*.06,1.15,z,.14,2.3,1.5,2); b.box(M.concrete,fx-s*.7,2.55,z,1.5,.18,2.4); b.box(M.lamp,fx-s*.2,2.38,z,.14,.1,.3); }
  b.rod(M.chrome,new V3(fx-s*.12,0,-17),new V3(fx-s*.12,h,-17),.07);
}
function garages(b,s,snow){
  for(let z=-2.5;z>-SL+2;z-=4){ b.box(M.brick,s*13.5,1.45,z,3.6,2.9,3.9,2); b.box(M.metal,s*11.66,1.25,z,.1,2.5,3.1,2.2); b.box(snow?M.snow:M.concrete,s*13.4,2.98,z,4,.18,4.02); b.box(M.black,s*11.57,1.2,z+.3,.05,.22,.06); }
  b.box(M.w2,s*24,9,-SL/2,6,18,SL-6,12);
}
function kiosks(b,v,s,snow){
  for(const [z,n] of [[-8,v],[-24,v+2]]){ const x=s*10.2;
    b.box(M.metal,x,1.3,z,3,2.6,5,2.4); b.box(snow?M.snow:M.concrete,x-s*.3,2.72,z,3.8,.22,5.4);
    b.box(M.glass,x-s*1.52,1.45,z,.06,1.3,3.8); b.box(M.lamp,x-s*1.56,2.2,z,.05,.08,3.8); for(const q of [-1.3,0,1.3]) b.box(M.white,x-s*1.57,1.45,z+q,.04,1.35,.06);
    const sg=new THREE.PlaneGeometry(4.2,.9); sg.rotateY(-s*Math.PI/2); sg.translate(x-s*2.22,3.05,z); b.add(signs[n%5],sg); }
  b.box(M.w1,s*22,7.5,-SL/2,6,15,SL-5,12);
}
function fence(b,s,mat,h=.6){ for(let z=0;z>-SL;z-=1.5) b.box(M.black,s*6.85,h/2,z,.07,h,.07); b.box(mat,s*6.85,h-.02,-SL/2,.09,.08,SL); }

/* усе статичне вливається в меші секції: нуль додаткових draw calls */
function mergeInto(b,obj){ obj.updateMatrixWorld(true); obj.traverse(o=>{ if(o.isMesh){ const g=o.geometry.clone(); g.applyMatrix4(o.matrixWorld); b.add(o.material,g); } }); }
let grannies=null;
export function benchWithBabky(n=3){
  grannies=grannies||BABKY.map(l=>sitting(l));
  const g=new THREE.Group(), box=(m,sx,sy,sz,x,y,z)=>{ const q=new THREE.Mesh(new THREE.BoxGeometry(sx,sy,sz),m); q.position.set(x,y,z); g.add(q); };
  for(const z of [-.12,.08,.26]) box(M.wood,2.1,.07,.17,0,.52,z); for(const y of [.82,1.04]) box(M.wood,2.1,.14,.06,0,y,.36);
  for(const x of [-.9,.9]){ box(M.concrete,.12,.52,.55,x,.26,.07); box(M.black,.08,.65,.08,x,.8,.36); }
  for(let i=0;i<n;i++){ const c=grannies[(i+n)%3].root.clone(); c.position.set((i-(n-1)/2)*.66,0,.06); c.rotation.set(0,(i-1)*.14,0); g.add(c); }
  return g;
}
function roadBench(b,s,z,x=5.7){ const g=benchWithBabky(); g.position.set(s*x,.07,z); g.rotation.y=s*Math.PI/2; mergeInto(b,g); }
let folk=null;
function seller(b,x,z,ry){ folk=folk||BABKY.map(l=>{ const h=human(l); idle(h,1); return h; }); const c=pick(folk).root.clone(); c.position.set(x,0,z); c.rotation.y=ry; mergeInto(b,c); }

/* ===== секції локацій ===== */
function yards(b,v,snow){
  ground(b,snow?M.slush:M.asphalt,snow?M.snow:M.side,snow?M.snow:M.mud);
  if(!snow) for(let z=-2;z>-SL;z-=6) for(const x of [-LANE/2,LANE/2]) b.box(M.line,x,.006,z,.09,.008,2.2);
  for(const s of [-1,1]){
    const kind=(v+(s>0?2:0))%4;
    if(kind<2) panelHouse(b,v,s,snow); else if(kind===2) garages(b,s,snow); else kiosks(b,v,s,snow);
    for(const z of [-3,-19]) if(Math.random()<.85) tree(b,new V3(s*rand(7,8.3),0,z-rand(5)),up(),rand(2,2.7),.2,snow?3:4,false,snow);
    fence(b,s,paints[s>0?3:1]);
    if((v+(s>0?1:0))%2===0) roadBench(b,s,-13);
    if(snow) for(let z=-1;z>-SL;z-=rand(2,4)) b.blob(M.snow,s*rand(4.7,5.2),.02,z,rand(.3,.7),.5);
  }
}
function market(b,v){
  ground(b,M.cobble,M.cobble,M.concrete);
  for(const s of [-1,1]){
    for(let z=-3,i=v;z>-SL+2;z-=6,i++){
      const x=s*7.4, a=awn[(i+(s>0?2:0))%4];
      for(const dx of [-1.3,1.3]) for(const dz of [-2.3,2.3]) b.rod(M.chrome,new V3(x+dx,0,z+dz),new V3(x+dx,2.7,z+dz),.045);
      const roof=new THREE.BoxGeometry(3.3,.08,5.3); roof.rotateZ(s*.18); roof.translate(x-s*.2,2.75,z); b.add(a,roof);
      for(let q=-2.4;q<2.5;q+=.6){ const t=new THREE.ConeGeometry(.3,.35,3); t.rotateX(Math.PI); t.rotateY(Math.PI/2); t.translate(x-s*1.85,2.28,z+q); b.add(a,t); }
      b.box(M.wood,x,.45,z,2,.9,4.6,2);
      if(i%2===0) seller(b,x+s*1.3,z+rand(-1,1),s*Math.PI/2);
      if(i%3===2){ for(let q=-1.8;q<2;q+=.45){ const h=rand(.8,1.3); b.box(awn[(Math.random()*4)|0],x+s*.4,2.3-h/2,z+q,.06,h,.38); } }
      else for(let q=-2;q<=2;q+=.8){ const f=fruit[(Math.random()*4)|0]; b.box(M.wood,x-s*.7,.98,z+q,.62,.18,.7); for(let k=0;k<7;k++) b.blob(f,x-s*.7+rand(-.22,.22),1.1+rand(.08),z+q+rand(-.25,.25),.11); }
    }
    const x=s*12.5; b.box(M.metal,x,1.6,-SL/2,4,3.2,SL-2,2.6); b.box(M.concrete,x-s*.4,3.3,-SL/2,5,.2,SL-1.6);
    for(const [z,n] of [[-7,v+5],[-19,v+1],[-30,v+6]]){ const sg=new THREE.PlaneGeometry(5,1.2); sg.rotateY(-s*Math.PI/2); sg.translate(x-s*2.95,3.9,z); b.add(signs[n%signs.length],sg); }
    b.box(M[s>0?'w0':'w2'],s*24,9,-SL/2,6,18,SL-4,12);
  }
  for(let z=-9;z>-SL;z-=18){ b.rod(M.black,new V3(-9,5,z),new V3(9,5,z),.015); for(let x=-8;x<=8;x+=1){ const t=new THREE.ConeGeometry(.22,.45,3); t.rotateX(Math.PI); t.translate(x,4.75,z); b.add(awn[(x+8)%4],t); } }
}
function village(b,v){
  ground(b,M.dirt,M.grass,M.grass);
  for(const s of [-1,1]){
    for(let z=-.2;z>-SL;z-=.34) b.box(M.wood,s*6.9,.62+((z*7|0)%2)*.03,z,.06,1.24,.2,1.2);
    for(const y of [.35,.95]) b.box(M.wood,s*6.98,y,-SL/2,.07,.1,SL);
    for(const [z,i] of [[-9,v],[-27,v+1]]){
      if((i+(s>0?1:0))%3===2){ for(let k=0;k<3;k++){ const x=s*rand(10,13), zz=z+rand(-4,4); const g=new THREE.ConeGeometry(1.6,2.6,14); g.translate(x,1.3,zz); b.add(M.hay,g); b.rod(M.trunk,new V3(x,2.4,zz),new V3(x,3.3,zz),.05); }
        tree(b,new V3(s*9,0,z+6),up(),2.2,.24,3,true); continue; }
      const x=s*12.5, w=walls[i%3], r=roofs[(i+(s>0?1:0))%3];
      b.box(w,x,1.5,z,5,3,7,3); b.box(M.brick,x,.2,z,5.1,.4,7.1,2);
      const g=new THREE.CylinderGeometry(2.5,2.5,7.6,3,1); g.rotateX(-Math.PI/2); g.scale(1.33,.62,1); g.translate(x,3.77,z); b.add(r,g);
      b.box(M.brick,x+s*.8,5,z+1.5,.5,1.2,.5,1);
      for(const q of [-2,0,2]){ const fx=x-s*2.52; if(q===0){ b.box(M.wood,fx,1.1,z,.08,2.2,1.1); continue; } b.box(M.white,fx,1.7,z+q,.08,1.25,1.15); b.box(M.glass,fx-s*.04,1.7,z+q,.04,1.05,.95); b.box(M.white,fx-s*.07,1.7,z+q,.02,1.05,.06);
        for(const dz of [-.78,.78]) b.box(walls[1],fx-s*.03,1.7,z+q+dz,.06,1.2,.36); }
      for(let k=0;k<5;k++){ const zz=z+rand(-3.5,3.5), xx=s*rand(7.4,9); b.rod(M.trunk,new V3(xx,0,zz),new V3(xx,1.3,zz),.02); b.blob(fruit[1],xx,1.38,zz,.17,.4); b.blob(M.black,xx,1.42,zz,.07,.4); }
    }
    for(const z of [-1,-18]) tree(b,new V3(s*rand(8,9),0,z-rand(3)),up(),rand(1.8,2.4),.22,3,true);
    for(let z=-2;z>-SL;z-=rand(1.5,3)) b.blob(leafM,s*rand(17,22),rand(.5,1.5),z,rand(1.2,2.4));
    b.rod(M.trunk,new V3(s*6.4,0,-30),new V3(s*6.4,6,-30),.13,.09);
    if((v+(s>0?1:0))%2===0){ roadBench(b,s,-17,6); const a=animal('goose'); a.position.set(s*5.4,.05,-22); a.rotation.y=rand(6); mergeInto(b,a); }
  }
  for(const x of [-6.4,6.4]) b.rod(M.black,new V3(x,5.8,0),new V3(x,5.8,-SL),.012);
}

M.granite=pbr(512,1.5,(u,v,x,y)=>{ const seam=x%128<2||y%128<2, n=fbm(u,v,64,3), g=hash(x,y), c=((x>>7)+(y>>7))%2?58:96; const q=seam?30:c+n*34+g*26; return {c:[q,q-4,q-8],h:seam?0:1,r:seam?.8:.12+g*.1,m:seam?0:.35}; });
M.tiles=pbr(256,3,(u,v,x,y)=>{ const seam=x%32<2||y%32<2, t=hash(x>>5,y>>5), n=fbm(u,v,8,3); return seam?{c:[90,86,78],h:0,r:.9}:{c:[206+t*26+n*16,196+t*24+n*16,168+t*22+n*14],h:1,r:.16}; });
const neon=[0xff2f9e,0x23d9ff,0xffb020,0x7dff5a].map(c=>std(0x000000,{emissive:c,emissiveIntensity:2.6}));
const metroBlue=std(0x1c4f9a,{metalness:.55,roughness:.3}), metroY=std(0xe0b020,{metalness:.4,roughness:.35}), metroRed=std(0x8a2a22,{roughness:.4});
const metroSign=signMat('СТАНЦІЯ «ДВОРОВА»','#0d2f6e','#ffffff');
const pine=std(0x1c4a30,{roughness:.9,flatShading:true}), rock=std(0x4c5a6a,{roughness:1,flatShading:true});
function metro(b,v,lamps){
  b.box(M.granite,0,-.25,-SL/2,8.4,.5,SL,4);
  for(const s of [-1,1]){
    b.box(M.line,s*4.3,.012,-SL/2,.28,.01,SL); b.box(M.granite,s*6,0,-SL/2,3.6,.1,SL,4);
    for(let z=-3;z>-SL;z-=9){ b.box(M.tiles,s*5,3,z,.8,6,.8,1.6); b.box(metroRed,s*5,.3,z,.9,.6,.9); b.box(M.chrome,s*5,5.7,z,1,.3,1); }
    if((v+(s>0?1:0))%2){ // потяг
      b.box(M.granite,s*9,-.6,-SL/2,3,.2,SL,4);
      for(const z of [-9,-27]){ b.box(metroBlue,s*9,1.75,z,2.6,2.9,16.6); b.box(metroY,s*7.68,.85,z,.05,.35,16.6);
        for(let q=-6.5;q<7;q+=2.6){ b.box(M.glass,s*7.67,2.2,z+q,.05,1.1,1.5); b.box(M.lamp,s*7.64,2.68,z+q,.03,.07,1.3); } }
      b.box(M.tiles,s*11,3,-SL/2,.4,7,SL,1.6);
    } else {
      b.box(M.tiles,s*8,3,-SL/2,.4,6.4,SL,1.6); b.box(metroRed,s*7.76,.45,-SL/2,.08,.9,SL);
      const sg=new THREE.PlaneGeometry(9,1.4); sg.rotateY(-s*Math.PI/2); sg.translate(s*7.7,3.6,-18); b.add(metroSign,sg);
      roadBench(b,s,-9,6.8); roadBench(b,s,-26,6.8);
    }
    b.box(M.white,s*2.6,5.86,-SL/2,.7,.08,SL); for(let z=-4;z>-SL;z-=6) b.box(M.lamp,s*2.6,5.8,z,.5,.05,2.6);
  }
  b.box(M.concrete,0,6.2,-SL/2,22,.6,SL,4); for(let z=-6;z>-SL;z-=12) b.box(M.tiles,0,5.75,z,10,.35,.6,1.6);
  lamps.push(new V3(-2.6,5.4,-10),new V3(2.6,5.4,-28));
}
function mountains(b,v){
  ground(b,M.dirt,M.grass,M.grass);
  for(const s of [-1,1]){
    for(let z=-.5;z>-SL;z-=2.4){ b.box(M.wood,s*6.9,.5,z,.14,1,.14,1); }
    for(const y of [.45,.85]) b.box(M.wood,s*6.9,y,-SL/2,.08,.12,SL,2);
    for(let i=0;i<13;i++){ const x=s*rand(8,24), z=-rand(SL), h=rand(4,9); b.rod(M.trunk,new V3(x,0,z),new V3(x,h*.4,z),.2,.14);
      for(let k=0;k<4;k++){ const g=new THREE.ConeGeometry(h*(.27-k*.047),h*.34,9); g.translate(x,h*(.34+k*.19),z); b.add(pine,g); } }
    if((v+(s>0?1:0))%3===0){ const x=s*11, z=-17; b.box(M.wood,x,1.5,z,4.4,3,6,1.6); const r=new THREE.CylinderGeometry(2.6,2.6,7,3,1); r.rotateX(-Math.PI/2); r.scale(1.15,1,1); r.translate(x,4.25,z); b.add(roofs[v%3],r);
      for(const q of [-1.6,1.6]){ b.box(M.white,x-s*2.22,1.7,z+q,.08,1.1,1); b.box(M.lamp,x-s*2.27,1.7,z+q,.03,.8,.7); } roadBench(b,s,-9,6); }
    for(const z of [-6,-24]){ const h=rand(16,30), x=s*rand(34,50); const m=new THREE.ConeGeometry(h*.9,h,7); m.translate(x,h/2-1,z); b.add(rock,m); const c=new THREE.ConeGeometry(h*.27,h*.3,7); c.translate(x,h*.85-.9,z); b.add(M.snow,c); }
    for(let z=-1;z>-SL;z-=rand(2,4)) b.blob(rock,s*rand(4.9,6.4),.1,z,rand(.15,.45),.6);
  }
}
function neonCity(b,v){
  ground(b,M.asphalt,M.side,M.concrete);
  for(let z=-2;z>-SL;z-=6) for(const x of [-LANE/2,LANE/2]) b.box(neon[1],x,.008,z,.06,.006,1.8);
  for(const s of [-1,1]){
    for(const [z,i] of [[-8,v],[-27,v+1]]){ const h=12+((i*7+(s>0?5:0))%4)*6, x=s*13;
      b.box(M[i%2?'w1':'w0'],x,h/2,z,6,h,16,12); b.box(neon[(i+(s>0?1:0))%4],x-s*3.05,h-.4,z,.1,.22,16); b.box(neon[(i+2)%4],x-s*3.05,3.3,z,.1,.14,16);
      b.box(M.glass,x-s*3.04,1.55,z,.06,2.6,12); for(let q=-6;q<=6;q+=3) b.box(M.black,x-s*3.08,1.55,z+q,.06,2.7,.1);
      const sg=new THREE.PlaneGeometry(6,1.5); sg.rotateY(-s*Math.PI/2); sg.translate(x-s*3.2,4.6,z); b.add(signs[(i*3+(s>0?1:0))%signs.length],sg);
      b.box(neon[(i+3)%4],x-s*3.2,8,z+6,.12,5,.4); }
    b.box(M.w2,s*27,18,-SL/2,6,36,SL-3,12); fence(b,s,neon[s>0?0:1]);
  }
}

export const LOCATIONS=[
  { id:'yards', obs:['bin','bin','babky','dog','bench','pipe','pipe','car','van','scooter'], name:'Дощові двори', price:0, icon:'🌧️', weather:0, lamps:1, build:(b,v)=>yards(b,v,false),
    sky:{hor:C(.55,.24,.13),zen:C(.025,.05,.11),cloud:C(.38,.16,.12),cover:1,sunC:C(1,.4,.16)}, sun:[0xffb070,2.4,[-.35,.22,-1]], hemi:[0x8ea6d8,0x3a2a1c,1.1], env:.8,
    fog:{amb:C(.07,.075,.12),glow:C(.75,.3,.08),low:.03,base:.004} },
  { id:'winter', obs:['bin','babky','dog','bench','pipe','pipe','car','van'], name:'Зимовий масив', price:200, icon:'❄️', weather:1, lamps:1, build:(b,v)=>yards(b,v,true),
    sky:{hor:C(.20,.25,.42),zen:C(.008,.015,.05),cloud:C(.12,.14,.24),cover:.8,sunC:C(.4,.5,.9)}, sun:[0xa8bcff,1.7,[.3,.4,-1]], hemi:[0x9ab4ff,0x30384c,1.2], env:.7,
    fog:{amb:C(.075,.1,.19),glow:C(.12,.16,.4),low:.026,base:.004} },
  { id:'market', obs:['crate','crate','babky','dog','bench','barrier','barrier','van','scooter'], name:'Базар', price:400, icon:'🧺', weather:2, lamps:0, build:market,
    sky:{hor:C(.72,.78,.9),zen:C(.12,.3,.75),cloud:C(1.0,1.0,1.02),cover:.75,sunC:C(1,.85,.6)}, sun:[0xfff0d8,2.9,[-.5,.75,-.6]], hemi:[0xbfd6ff,0x66503a,1.0], env:.7,
    fog:{amb:C(.3,.36,.46),glow:C(.5,.38,.2),low:.006,base:.0016} },
  { id:'village', obs:['hay','hay','babky','goose','goose','dog','pipe','car','van'], name:'Село', price:600, icon:'🌻', weather:2, lamps:0, build:village,
    sky:{hor:C(1.0,.62,.36),zen:C(.14,.3,.66),cloud:C(1.1,.75,.55),cover:.85,sunC:C(1,.6,.25)}, sun:[0xffc884,3.0,[.45,.3,-1]], hemi:[0xaec8ff,0x5a4a22,1.0], env:.75,
    fog:{amb:C(.34,.3,.3),glow:C(1,.55,.18),low:.012,base:.0018} },
  { id:'metro', obs:['suitcase','turnstile','turnstile','babky','barrier','barrier','kiosk','kiosk','scooter'], name:'Метро', price:800, icon:'🚇', weather:3, lamps:'own', build:metro,
    sky:{hor:C(.02,.02,.03),zen:C(.01,.01,.02),cloud:C(.02,.02,.03),cover:0,sunC:C(0,0,0)}, sun:[0xfff2dc,1.3,[-.2,.9,.3]], hemi:[0xfff0d8,0x6a5a48,1.5], env:.75,
    fog:{amb:C(.12,.1,.08),glow:C(0,0,0),low:.008,base:.002} },
  { id:'karpaty', obs:['log','log','goose','dog','babky','branch','branch','van','car'], name:'Карпати', price:1000, icon:'⛰️', weather:2, lamps:0, build:mountains,
    sky:{hor:C(.75,.82,.88),zen:C(.13,.32,.62),cloud:C(1,1,1.02),cover:.9,sunC:C(1,.8,.5)}, sun:[0xffe2bc,2.7,[.5,.45,-1]], hemi:[0xbcd8ff,0x34482a,1.1], env:.7,
    fog:{amb:C(.34,.42,.5),glow:C(.8,.6,.35),low:.022,base:.003} },
  { id:'night', obs:['bin','dog','babky','barrier','barrier','car','car','van','scooter','scooter'], name:'Нічний центр', price:1300, icon:'🌃', weather:0, lamps:1, build:neonCity,
    sky:{hor:C(.2,.05,.24),zen:C(.006,.008,.03),cloud:C(.14,.04,.18),cover:1,sunC:C(.3,.3,.7)}, sun:[0x9aa8ff,1.3,[.3,.5,-1]], hemi:[0x8a7cff,0x301828,1.1], env:.95,
    fog:{amb:C(.08,.035,.11),glow:C(.3,.1,.4),low:.026,base:.004} },
];

let parked=null;
export function buildLocation(loc){
  parked=parked||paints.map(p=>makeCar(p));
  const variants=[0,1,2,3].map(v=>{ const b=mesher(), lamps=[]; loc.build(b,v,lamps); if(loc.lamps===1) lamp(b,lamps,v,loc.id==='winter');
    if(loc.id==='yards'||loc.id==='winter'||loc.id==='night'){ const c=parked[v%5].clone(); c.position.set((v%2?-1:1)*9,0,-31); c.rotation.y=Math.PI/2+rand(-.15,.15); mergeInto(b,c); }
    const g=b.build(); g.userData.lamps=lamps; g.traverse(o=>{ if(o.isMesh){ o.updateMatrix(); o.matrixAutoUpdate=false; } }); return g; });
  const segs=[];
  for(let i=0;i<8;i++){ const g=variants[i%4].clone(); g.userData.lamps=variants[i%4].userData.lamps; segs.push(g); }
  return { segs, variants, shadows(on){ for(const g of segs) g.traverse(o=>{ if(o.isMesh) o.castShadow=on&&o.material!==M.side&&o.material!==M.asphalt&&o.material!==M.concrete&&o.material!==M.granite; }); },
    dispose(){ const seen=new Set(); for(const g of [...variants,...segs]) g.traverse(o=>{ if(o.isMesh&&!seen.has(o.geometry)){ seen.add(o.geometry); o.geometry.dispose(); } }); } };
}
