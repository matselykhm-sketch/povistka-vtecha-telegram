// Процедурні моделі: люди зі скінами та транспорт. Усе з коду, без файлів.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { M, rand } from './core.js';

const V3 = THREE.Vector3;
const std = (color, o={}) => new THREE.MeshStandardMaterial({ color, roughness:.7, ...o });

/* Лофт: гладка оболонка з еліптичних (або "квадратних", pow>2) перерізів уздовж Y */
export function loft(rings, seg=20, tile=.6){
  const pos=[], uv=[], idx=[];
  for(const r of rings){
    const n=r.p||2, circ=Math.PI*(r.rx+r.rz);
    for(let i=0;i<=seg;i++){
      const a=i/seg*Math.PI*2, c=Math.cos(a), s=Math.sin(a);
      pos.push((r.cx||0)+Math.sign(c)*Math.pow(Math.abs(c),2/n)*r.rx, r.y, (r.cz||0)+Math.sign(s)*Math.pow(Math.abs(s),2/n)*r.rz);
      uv.push(i/seg*circ/tile, r.y/tile);
    }
  }
  const up = rings[rings.length-1].y > rings[0].y, W=seg+1;
  for(let j=0;j<rings.length-1;j++) for(let i=0;i<seg;i++){
    const a=j*W+i, b=a+1, c=a+W, d=c+1;
    up ? idx.push(a,c,b, b,c,d) : idx.push(a,b,c, b,d,c);
  }
  for(const [j,top] of [[0,false],[rings.length-1,true]]){
    const r=rings[j], k=pos.length/3; pos.push(r.cx||0, r.y, r.cz||0); uv.push(0, r.y/tile);
    for(let i=0;i<seg;i++){ const a=j*W+i; (top===up) ? idx.push(k,a+1,a) : idx.push(k,a,a+1); }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
const R = (y,rx,rz,cz=0,p=2,cx=0) => ({y,rx,rz,cz,p,cx});

export function add(parent, geo, mat, x=0,y=0,z=0, rx=0,ry=0,rz=0){
  const m=new THREE.Mesh(geo,mat); m.position.set(x,y,z); m.rotation.set(rx,ry,rz); parent.add(m); return m;
}
const ball=(r,w=14,h=10)=>new THREE.SphereGeometry(r,w,h);
const cube=(x,y,z)=>new THREE.BoxGeometry(x,y,z);

/* Зливає всі нерухомі меші однієї кістки за матеріалом: набагато менше draw calls */
export function bake(group, shadow=true){
  const bins=new Map();
  for(const ch of [...group.children]){
    if(ch.isMesh){
      ch.updateMatrix();
      let g=ch.geometry.index?ch.geometry.toNonIndexed():ch.geometry.clone(); g.applyMatrix4(ch.matrix);
      if(ch.matrix.determinant()<0){ for(const a of Object.values(g.attributes)) for(let i=0;i<a.count;i+=3) for(let k=0;k<a.itemSize;k++){ const t=a.array[(i+1)*a.itemSize+k]; a.array[(i+1)*a.itemSize+k]=a.array[(i+2)*a.itemSize+k]; a.array[(i+2)*a.itemSize+k]=t; } }
      if(!bins.has(ch.material)) bins.set(ch.material,[]);
      bins.get(ch.material).push(g); group.remove(ch);
    } else bake(ch, shadow);
  }
  for(const [mat,list] of bins){ const m=new THREE.Mesh(mergeGeometries(list),mat); m.castShadow=shadow; m.receiveShadow=true; group.add(m); }
  return group;
}

/* ===== тканини й шкіра ===== */
const fabric = (color, o={}) => std(color, { normalMap:M.hoodie.normalMap, normalScale:new THREE.Vector2(.6,.6), roughness:.85, ...o });
const skinM=std(0xc8916f,{roughness:.52}), skinOld=std(0xbf8a70,{roughness:.62}), lip=std(0x9a5a52,{roughness:.45});
const eyeW=std(0xe8e4de,{roughness:.2}), iris=std(0x2b241e,{roughness:.1,metalness:.3});
const hairB=std(0x2a190e,{roughness:.75}), hairD=std(0x14100e,{roughness:.7}), hairG=std(0xb9b6b0,{roughness:.8}), hairL=std(0x8a6232,{roughness:.7});
const black=std(0x0b0c0e,{roughness:.6}), white=std(0xd8d8d2,{roughness:.45}), leather=std(0x2a1c14,{roughness:.45}), metal=std(0xaab4c2,{metalness:1,roughness:.25});

export const HEROES=[
  {id:'student', name:'Студент',   price:0,   top:fabric(0xa22f26), legs:M.jeans, shoe:white, hair:hairB, acc:['hood','backpack']},
  {id:'it',      name:'Айтішник',  price:150, top:fabric(0x23252b), legs:M.jeans, shoe:white, hair:hairD, acc:['hood','glasses','phones','beard','backpack']},
  {id:'courier', name:'Кур’єр',    price:250, top:fabric(0xe0a114), legs:M.dark,  shoe:black, hair:hairL, acc:['cap','box']},
  {id:'sport',   name:'Спортик',   price:350, top:fabric(0x1c4fa8), legs:fabric(0x14161c), shoe:white, hair:hairD, acc:['stripes','headband']},
  {id:'grandpa', name:'Дід',       price:500, top:fabric(0x6a5638), legs:fabric(0x3a3632), shoe:leather, hair:hairG, skin:skinOld, acc:['flat','mustache','glasses','bag']},
];
export const PATROLS=[
  {id:'pixel', name:'Піксель',     price:0,   top:M.camo, legs:M.camo, shoe:leather, hair:hairB, acc:['cap','vest','belt','paper']},
  {id:'olive', name:'Олива',       price:120, top:fabric(0x4c5136), legs:fabric(0x444a32), shoe:leather, hair:hairD, acc:['cap','vest','belt','paper','mustache']},
  {id:'winter',name:'Зимовий',     price:220, top:fabric(0x6d7268), legs:M.camo, shoe:black, hair:hairB, acc:['beanie','vest','belt','paper']},
  {id:'office',name:'Канцелярія',  price:300, top:fabric(0x55603c), legs:fabric(0x3c432c), shoe:black, hair:hairG, acc:['flatcamo','glasses','belt','folder','belly']},
];

export function human(look){
  const sk=look.skin||skinM, has=a=>look.acc.includes(a), {top,legs,shoe}=look;
  const root=new THREE.Group(), hips=new THREE.Group(), torso=new THREE.Group(); root.add(hips); hips.position.y=.95; hips.add(torso);
  // таз і пояс
  add(hips, loft([R(-.13,.11,.085),R(-.06,.165,.112),R(.03,.163,.112),R(.1,.152,.104)]), legs);
  // тулуб
  const belly=has('belly')?.035:0;
  add(torso, loft([R(.0,.165,.115),R(.07,.158,.11+belly,-belly),R(.18,.157,.11+belly,-belly),R(.32,.182,.128,-.008),R(.44,.21,.13,-.008),R(.53,.232,.11),R(.59,.19,.095),R(.63,.1,.075),R(.66,.06,.06)],28), top);
  add(torso, loft([R(.6,.06,.062),R(.68,.055,.058),R(.76,.062,.064)],16), sk);
  // голова
  const head=new THREE.Group(); head.position.y=.86; torso.add(head);
  const skull=new THREE.SphereGeometry(.125,32,24), p=skull.attributes.position;
  for(let i=0;i<p.count;i++){ let x=p.getX(i), y=p.getY(i)*1.18, z=p.getZ(i)*1.04;
    if(y<0){ const k=Math.min(1,-y/.145); x*=1-.34*k*k; z*=z<0?1-.06*k:1-.3*k; }
    if(z<-.09&&y<.02&&y>-.03) z+=.004; p.setXYZ(i,x,y,z); }
  skull.computeVertexNormals(); add(head, skull, sk);
  add(head, loft([R(-.035,.022,.022,-.128),R(-.012,.017,.019,-.128),R(.035,.009,.009,-.116)],10), sk);
  for(const x of [-1,1]){
    add(head, ball(.017,10,8), eyeW, x*.043,.022,-.108).scale.set(1.25,.75,.6);
    add(head, ball(.0085,8,6), iris, x*.043,.022,-.12);
    add(head, cube(.05,.01,.014), look.hair, x*.045,.05,-.118, 0,0,x*-.1);
    add(head, ball(.028,10,8), sk, x*.122,.0,.01).scale.set(.45,1.1,.8);
  }
  add(head, cube(.048,.011,.012), lip, 0,-.063,-.116);
  // волосся
  const hair=new THREE.SphereGeometry(.132,28,16,0,Math.PI*2,0,1.62);
  add(head, hair, look.hair, 0,.022,.008, .38,0,0).scale.set(1.01,1.17,1.07);
  if(has('scarf')){ const sc=fabric(look.scarf||0x9a2a3a); add(head, new THREE.SphereGeometry(.166,24,18,0,Math.PI*2,0,2.2), sc, 0,.012,.03, .8,0,0).scale.set(1.06,1.14,1.12);
    for(const x of [-1,1]) add(head, loft([R(-.2,.018,.012),R(-.13,.035,.022)],8), sc, x*.028,0,-.1, 0,0,x*.35);
    add(head, ball(.032,10,8), sc, 0,-.125,-.095); add(torso, loft([R(.36,.02,.015,.15),R(.55,.17,.05,.12),R(.62,.16,.085,.07)],14), sc); }
  if(has('skirt')){ add(hips, loft([R(.06,.17,.125),R(-.1,.22,.18),R(-.2,.235,.2)],24), top); }
  if(has('beard')) add(head, loft([R(-.135,.03,.022,-.07),R(-.11,.062,.042,-.066),R(-.075,.08,.048,-.052)],14), look.hair);
  if(has('mustache')) for(const x of [-1,1]) add(head, cube(.05,.018,.02), look.hair, x*.026,-.047,-.12, 0,0,x*-.25);
  if(has('glasses')){ for(const x of [-1,1]) add(head, new THREE.TorusGeometry(.029,.0045,6,20), black, x*.044,.022,-.128);
    add(head, cube(.03,.005,.005), black, 0,.03,-.13); for(const x of [-1,1]) add(head, cube(.005,.005,.13), black, x*.084,.03,-.065); }
  if(has('phones')){ add(head, new THREE.TorusGeometry(.142,.012,8,24,Math.PI), black, 0,.015,.0); for(const x of [-1,1]) add(head, new THREE.CylinderGeometry(.045,.045,.04,14), metal, x*.14,.005,0, 0,0,Math.PI/2); }
  const dome=(mat,h=.075,r=.14)=>add(head, loft([R(.062,r,r*1.04),R(.1,r*.96,r),R(.062+h+.04,r*.62,r*.66),R(.062+h+.065,.02,.02)],20), mat);
  if(has('cap')){ dome(top===M.camo?M.camo:top,.05); add(head, loft([R(.062,.085,.07,-.16),R(.074,.085,.07,-.16)],16), top===M.camo?M.camo:black); }
  if(has('flat')||has('flatcamo')){ const c=has('flat')?fabric(0x3c3a36):M.camo; add(head, loft([R(.07,.14,.148),R(.11,.148,.165,-.015),R(.15,.11,.12,-.02),R(.162,.02,.02,-.02)],20), c); add(head, cube(.13,.014,.06), c, 0,.08,-.16, -.1,0,0); }
  if(has('beanie')){ dome(fabric(0x2a2e24),.09); add(head, new THREE.TorusGeometry(.132,.017,8,28), fabric(0x22261e), 0,.075,.005, Math.PI/2,0,0); }
  if(has('headband')) add(head, new THREE.TorusGeometry(.129,.013,8,28), white, 0,.077,.0, Math.PI/2,0,0);
  // деталі одягу
  add(torso, new THREE.TorusGeometry(.068,.016,8,24), top, 0,.64,0, Math.PI/2,0,0);
  if(has('hood')){ add(torso, loft([R(.42,.07,.02,.14),R(.53,.135,.065,.13),R(.63,.12,.072,.1),R(.67,.06,.04,.08)],18), top);
    for(const x of [-1,1]) add(torso, new THREE.CylinderGeometry(.004,.004,.17,5), white, x*.04,.52,-.128);
    add(torso, cube(.2,.012,.02), black, 0,.22,-.114); }
  if(!has('vest')&&!has('hood')&&!has('skirt')){ add(torso, cube(.012,.5,.008), metal, 0,.32,-.128); }
  if(has('backpack')){ add(torso, loft([R(.1,.12,.06,.19,4),R(.16,.15,.085,.19,4),R(.45,.14,.085,.19,4),R(.53,.09,.05,.17,3)],20), M.dark);
    add(torso, loft([R(.15,.1,.02,.28,4),R(.28,.1,.025,.28,4),R(.33,.07,.015,.27,3)],16), black);
    for(const x of [-.13,.13]) add(torso, cube(.042,.42,.02), black, x,.37,-.125, .06,0,0); }
  if(has('box')){ add(torso, loft([R(.04,.22,.13,.27,8),R(.56,.22,.13,.27,8)],28), std(0x0f8a4c,{roughness:.55}));
    add(torso, cube(.3,.07,.005), white, 0,.38,.403); add(torso, cube(.45,.02,.27), black, 0,.565,.27);
    for(const x of [-.14,.14]) add(torso, cube(.045,.44,.02), black, x,.36,-.128, .05,0,0); }
  if(has('vest')){ const v=fabric(look.id==='winter'?0x2c3028:0x363a26);
    add(torso, loft([R(.16,.17,.127),R(.34,.19,.146,-.008),R(.46,.196,.143,-.008),R(.5,.17,.12)],28), v);
    for(const x of [-.105,0,.105]) add(torso, loft([R(.19,.042,.022,-.152,5),R(.31,.042,.022,-.155,5)],12), v);
    for(const x of [-.12,.12]) add(torso, cube(.06,.16,.2), v, x,.55,0);
    add(torso, cube(.07,.11,.045), black, .13,.42,-.152); add(torso, new THREE.CylinderGeometry(.006,.006,.12,6), black, .15,.52,-.15); }
  if(has('belt')){ add(hips, loft([R(.05,.168,.118),R(.11,.165,.116)],28), black); add(hips, cube(.055,.045,.012), metal, 0,.08,-.12); add(hips, cube(.09,.13,.06), black, .17,.0,.0); }
  if(has('stripes')) for(const x of [-1,1]) add(torso, cube(.014,.4,.02), white, x*.188,.3,-.03);
  // ноги
  const L=[],A=[];
  for(const s of [-1,1]){
    const th=new THREE.Group(); th.position.set(s*.092,-.04,0); hips.add(th);
    add(th, loft([R(.05,.078,.085),R(-.08,.087,.092),R(-.27,.072,.076),R(-.4,.058,.064),R(-.46,.05,.056)],18), legs);
    const kn=new THREE.Group(); kn.position.y=-.43; th.add(kn);
    add(kn, ball(.058), legs, 0,0,-.004);
    add(kn, loft([R(.02,.058,.063),R(-.12,.064,.072,.01),R(-.28,.047,.052,.004),R(-.39,.043,.046),R(-.41,.047,.05)],18), legs);
    const boot=has('belt');
    add(kn, loft([R(-.5,.068,.14,-.04,3),R(-.475,.07,.14,-.04,3),R(-.44,.062,.12,-.028,2.6),R(-.405,.052,.068,.004),R(boot?-.3:-.385,boot?.055:.045,boot?.06:.05)],20), shoe);
    add(kn, loft([R(-.522,.071,.145,-.04,3),R(-.495,.072,.147,-.04,3)],20), boot?black:white);
    for(let i=0;i<3;i++) add(kn, cube(.055,.007,.01), boot?black:white, 0,-.437+i*.014,-.13+i*.03);
    if(has('stripes')){ add(th, cube(.012,.42,.02), white, s*.078,-.2,0); add(kn, cube(.012,.36,.02), white, s*.058,-.19,0); }
    L.push({th,kn});
    const sh=new THREE.Group(); sh.position.set(s*.228,.52,0); torso.add(sh); sh.rotation.z=s*.09;
    add(sh, ball(.072), top, 0,-.01,0);
    add(sh, loft([R(.03,.082,.086),R(-.12,.072,.075),R(-.28,.054,.057),R(-.31,.053,.056)],16), top);
    const el=new THREE.Group(); el.position.y=-.29; sh.add(el);
    add(el, ball(.055), top);
    add(el, loft([R(0,.055,.058),R(-.07,.059,.06),R(-.215,.039,.041),R(-.235,.043,.045)],16), top);
    add(el, loft([R(-.23,.028,.02),R(-.27,.042,.022),R(-.31,.036,.018),R(-.345,.014,.009)],12), sk);
    add(el, loft([R(-.25,.012,.012,-.022),R(-.305,.008,.008,-.034)],8), sk);
    if(has('stripes')) add(sh, cube(.012,.27,.016), white, s*.064,-.14,0);
    A.push({sh,el});
  }
  if(has('paper')) add(A[1].el, cube(.19,.27,.008), white, 0,-.38,-.05, 1.2,0,0);
  if(has('folder')){ add(A[0].el, cube(.05,.3,.23), std(0x8a2a1c,{roughness:.5}), -.04,-.3,-.04); add(A[0].el, cube(.035,.28,.21), white, -.03,-.29,-.035); }
  if(has('bag')){ add(A[0].el, new THREE.TorusGeometry(.04,.008,6,16), black, 0,-.37,0); add(A[0].el, loft([R(-.62,.09,.05,0,3),R(-.42,.075,.04,0,3)],14), std(0x7a8a3a,{roughness:.6})); }
  bake(root);
  return {root,hips,torso,head,L,A,phase:rand(6)};
}

// обличчя в -z; додатний поворот по x виносить кінцівку вперед
export function pose(h,dt,speed,air,slide){
  h.phase+=dt*(4.5+speed*.5); const p=h.phase, k=1-Math.exp(-dt*20), lerp=THREE.MathUtils.lerp;
  h.L.forEach((l,i)=>{ const q=p+i*Math.PI; let th=Math.sin(q)*.95+.12, kn=-(.2+Math.max(0,Math.cos(q))*1.5);
    if(air){ th=i?1.2:.35; kn=i?-1.6:-1.0; } if(slide){ th=i?1.5:1.15; kn=i?-.2:-1.3; }
    l.th.rotation.x=lerp(l.th.rotation.x,th,k); l.kn.rotation.x=lerp(l.kn.rotation.x,kn,k); });
  h.A.forEach((a,i)=>{ const q=p+(1-i)*Math.PI; let sh=Math.sin(q)*.95, el=1.35+Math.sin(q)*.25; if(air){ sh=1.6; el=.6; } if(slide){ sh=-.8; el=.3; }
    a.sh.rotation.x=lerp(a.sh.rotation.x,sh,k); a.el.rotation.x=lerp(a.el.rotation.x,el,k); });
  h.torso.rotation.x=lerp(h.torso.rotation.x,slide?1.25:-.2,k);
  h.hips.position.y=lerp(h.hips.position.y,slide?.36:.95+(air?0:Math.abs(Math.cos(p))*.08-.04),k);
  h.torso.rotation.y=air||slide?0:Math.sin(p)*.14; h.head.rotation.y=-h.torso.rotation.y*.7; h.head.rotation.x=slide?-.9:.08;
}
export function idle(h,t){
  h.hips.position.y=.95+Math.sin(t*2)*.008; h.torso.rotation.set(Math.sin(t*2)*.012,Math.sin(t*.7)*.08,0); h.head.rotation.set(0,Math.sin(t*.9)*.35,0);
  h.L.forEach((l,i)=>{ l.th.rotation.set(.0,0,(i?1:-1)*.02); l.kn.rotation.x=-.03; });
  h.A.forEach((a,i)=>{ a.sh.rotation.x=Math.sin(t*2+i)*.03; a.el.rotation.x=.18; });
}

/* ===== транспорт ===== */
// переріз уздовж осі авто: z (вперед +), півширина, низ, верх
const hull=(rows,seg=36,p=4)=>{ const g=loft(rows.map(([z,w,y0,y1,pw])=>({y:z,rx:w,rz:(y1-y0)/2,cz:-(y0+y1)/2,p:pw||p})),seg,1.2); g.rotateX(Math.PI/2); return g; };
const tire=std(0x0c0c0e,{roughness:.88}), rim=std(0xb6bec9,{metalness:1,roughness:.22}), dark=std(0x14161a,{roughness:.5,metalness:.4});
const tireG=new THREE.LatheGeometry([[.21,-.13],[.3,-.135],[.385,-.115],[.41,-.06],[.41,.06],[.385,.115],[.3,.135],[.21,.13]].map(a=>new THREE.Vector2(...a)),28).rotateZ(Math.PI/2);
function wheel(g,x,y,z){
  add(g,tireG,tire,x,y,z); const s=Math.sign(x);
  add(g,new THREE.CylinderGeometry(.235,.235,.2,24),dark,x,y,z, 0,0,Math.PI/2);
  add(g,new THREE.TorusGeometry(.232,.022,8,28),rim,x+s*.115,y,z, 0,Math.PI/2,0);
  for(let i=0;i<5;i++) add(g,cube(.035,.45,.055),rim,x+s*.105,y,z, i*Math.PI/5,0,0);
  add(g,new THREE.CylinderGeometry(.065,.065,.05,12),rim,x+s*.13,y,z, 0,0,Math.PI/2);
  add(g,new THREE.TorusGeometry(.47,.05,8,24,Math.PI),dark,x-s*.02,y,z, 0,Math.PI/2,0);
}
const plate=(()=>{ const c=document.createElement('canvas'); c.width=256; c.height=56; const g=c.getContext('2d'); g.fillStyle='#eee'; g.fillRect(0,0,256,56); g.fillStyle='#0a56b8'; g.fillRect(0,0,30,56); g.fillStyle='#111'; g.font='800 40px system-ui'; g.textAlign='center'; g.fillText('XX 0000 XX',142,42);
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; return std(0xffffff,{map:t,roughness:.4}); })();
function fittings(g,zf,zr,hy,ty,w){
  for(const s of [-1,1]){
    add(g,cube(.36,.13,.06),M.head,s*w*.66,hy,zf); add(g,new THREE.TorusGeometry(.085,.012,6,16),rim,s*w*.66,hy,zf+.03).scale.set(2.2,.9,1);
    add(g,cube(.16,.26,.06),M.tail,s*w*.76,ty,zr);
  }
  add(g,cube(w*.8,.19,.04),dark,0,hy-.02,zf); for(let i=0;i<3;i++) add(g,cube(w*.76,.016,.02),rim,0,hy-.07+i*.055,zf+.03);
  add(g,new THREE.PlaneGeometry(.52,.115),plate,0,hy-.27,zf+.09);
  add(g,new THREE.PlaneGeometry(.52,.115),plate,0,ty-.18,zr-.05, 0,Math.PI,0);
}
export function makeCar(paint){
  const g=new THREE.Group();
  add(g,hull([[-2.12,.55,.55,.82],[-2.02,.8,.42,.98],[-1.6,.87,.38,1.02],[-1.0,.88,.36,.99],[.2,.89,.36,.96],[1.1,.88,.36,.93],[1.7,.86,.38,.86],[2.04,.78,.42,.77],[2.14,.55,.5,.7]]),paint);
  add(g,hull([[-1.38,.7,.93,1.0],[-.86,.7,.93,1.47],[-.3,.71,.93,1.53],[.36,.7,.92,1.46],[1.06,.73,.9,.97]],36,3.2),M.glass);
  add(g,hull([[-.9,.62,1.43,1.52],[-.3,.66,1.49,1.59],[.38,.62,1.42,1.51]]),paint);
  for(const s of [-1,1]){
    add(g,cube(.04,.5,.07),paint,s*.705,1.2,-.22); add(g,cube(.015,.5,.012),dark,s*.895,.66,-.15); add(g,cube(.015,.5,.012),dark,s*.885,.66,.95);
    add(g,cube(.03,.035,.15),rim,s*.9,.82,.05); add(g,cube(.03,.035,.15),rim,s*.9,.82,-.9);
    add(g,hull([[1.0,.04,1.0,1.08],[1.08,.1,.97,1.12],[1.16,.08,.98,1.1]],14),paint,s*.92,0,0);
    wheel(g,s*.8,.41,1.34); wheel(g,s*.8,.41,-1.3);
  }
  add(g,hull([[2.04,.8,.36,.52],[2.18,.72,.37,.5]]),dark); add(g,hull([[-2.17,.74,.38,.54],[-2.02,.82,.36,.54]]),dark);
  fittings(g,2.135,-2.12,.69,.8,.85);
  return bake(g);
}
export function makeVan(){ // «бусик»
  const g=new THREE.Group(), body=M.van;
  add(g,hull([[-2.4,.86,.55,2.14,6],[-2.3,.96,.45,2.3,7],[.7,.97,.45,2.34,7],[1.15,.96,.45,2.24,6],[1.5,.95,.45,1.6],[1.66,.94,.45,1.42],[2.2,.9,.46,1.22],[2.42,.8,.52,1.05],[2.46,.6,.6,.95]],44),body);
  add(g,hull([[.95,.9,1.45,2.2],[1.17,.9,1.45,2.21],[1.56,.88,1.45,1.6],[1.7,.86,1.4,1.45]],36,6),M.glass,0,.015,.02);
  for(const s of [-1,1]){
    add(g,cube(.03,.56,.72),M.glass,s*.968,1.72,.55); add(g,cube(.04,.6,.05),dark,s*.975,1.72,.17);
    add(g,cube(.02,1.75,.014),dark,s*.975,1.35,-.05); add(g,cube(.02,1.75,.014),dark,s*.975,1.35,-1.35); add(g,cube(.03,.04,2.2),dark,s*.975,1.22,-1.35);
    add(g,cube(.04,.11,3.9),dark,s*.97,.78,-.1); add(g,cube(.035,.04,.17),dark,s*.985,1.22,.05);
    add(g,cube(.2,.34,.12),dark,s*1.13,1.56,1.42); add(g,cube(.2,.04,.04),dark,s*1.02,1.45,1.44);
    add(g,cube(.7,.66,.03),M.glass,s*.4,1.76,-2.42);
    wheel(g,s*.87,.41,1.55); wheel(g,s*.87,.41,-1.5);
  }
  add(g,hull([[2.36,.93,.4,.66],[2.55,.82,.42,.62]]),dark); add(g,hull([[-2.52,.86,.42,.64],[-2.34,.95,.4,.64]]),dark);
  add(g,cube(.012,1.6,.02),dark,0,1.3,-2.42);
  fittings(g,2.46,-2.41,.9,1.1,.9);
  return bake(g);
}

/* ===== бабки та тварини ===== */
export const BABKY=[[0x6a2f4a,0x9a2a3a],[0x2f4a6a,0xd8c070],[0x4a5a32,0x3a5a9a]].map(([c,sc])=>({id:'babka',top:fabric(c),legs:fabric(0x33302c),shoe:leather,hair:hairG,skin:skinOld,scarf:sc,acc:sc===0xd8c070?['scarf','skirt','belly','glasses']:['scarf','skirt','belly']}));
export function sitting(look){
  const h=human({...look,hair:look.scarf!==undefined?fabric(look.scarf):look.hair}); h.hips.position.y=.64;
  if(look.id==='babka'){ const skirt=fabric({0x9a2a3a:0x3b332c,0xd8c070:0x4a2c34,0x3a5a9a:0x45454a}[look.scarf]), bag=std(0x7a3a20,{roughness:.6});
    const lap=loft([R(-.04,.2,.13,0,3),R(.25,.235,.13,0,3),R(.49,.23,.11,0,3)],24); lap.rotateX(-Math.PI/2); add(h.hips,lap,skirt,0,.01,0);
    add(h.hips, loft([R(-.44,.21,.095,0,3),R(-.2,.23,.105,0,3),R(.1,.23,.1,0,3)],24), skirt, 0,0,-.43);
    add(h.hips, loft([R(.14,.09,.06,0,3),R(.3,.07,.045,0,3)],14), bag, .03,0,-.17);
    add(h.hips, new THREE.TorusGeometry(.05,.008,6,16,Math.PI), black, .03,.3,-.17); }

  h.L.forEach((l,i)=>{ l.th.rotation.set(1.5,0,(i?1:-1)*.06); l.kn.rotation.x=-1.45; });
  h.A.forEach((a,i)=>{ a.sh.rotation.x=.45; a.el.rotation.x=.95+(i?.3:0); });
  h.head.rotation.y=rand(-.5,.5); return h;
}
export function animal(kind){ // пес або гуска
  const g=new THREE.Group(), goose=kind==='goose', fur=std(goose?0xe9e6dc:0x8a5a2a,{roughness:.85}), beak=std(goose?0xf08a1c:0x14100e,{roughness:.5});
  const body=loft([R(-.42,.05,.05),R(-.28,.19,.19),R(.05,.21,.22),R(.34,.15,.17),R(.45,.04,.04)],18); body.rotateX(Math.PI/2); add(g,body,fur,0,.48,0);
  if(goose){ add(g,new THREE.CylinderGeometry(.05,.075,.42,10),fur,0,.76,-.34, -.35,0,0); add(g,ball(.085),fur,0,.98,-.43); add(g,new THREE.ConeGeometry(.045,.16,8),beak,0,.96,-.55, -Math.PI/2,0,0); }
  else { add(g,ball(.15),fur,0,.74,-.42); add(g,cube(.12,.09,.17),fur,0,.7,-.58); add(g,ball(.035,8,6),beak,0,.72,-.67);
    for(const x of [-1,1]) add(g,new THREE.ConeGeometry(.055,.15,6),fur,x*.09,.9,-.4, 0,0,x*-.3);
    add(g,new THREE.CylinderGeometry(.025,.045,.32,8),fur,0,.68,.5, .7,0,0); }
  for(const x of [-.12,.12]){ add(g,ball(.02,6,5),black,x*(goose?.5:.55),goose?1.0:.78,goose?-.49:-.55);
    for(const z of (goose?[.02]:[-.24,.24])) add(g,new THREE.CylinderGeometry(.035,.028,.36,8),goose?beak:fur,x,.18,z); }
  return bake(g);
}

/* увесь нерухомий об'єкт → по одному мешу на матеріал */
export function flatten(obj){
  obj.updateMatrixWorld(true); const bins=new Map();
  obj.traverse(o=>{ if(!o.isMesh) return; let g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
    for(const k of Object.keys(g.attributes)) if(k!=='position'&&k!=='normal'&&k!=='uv') g.deleteAttribute(k);
    if(!g.attributes.uv) g.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*2),2));
    if(!bins.has(o.material)) bins.set(o.material,[]); bins.get(o.material).push(g); });
  const out=new THREE.Group(); for(const [m,list] of bins){ const q=new THREE.Mesh(mergeGeometries(list),m); q.castShadow=true; q.receiveShadow=true; out.add(q); } return out;
}
