import * as THREE from 'three';
const { clamp, lerp } = THREE.MathUtils;
export const rand=(a=1,b)=>b===undefined?Math.random()*a:a+Math.random()*(b-a);
export const pick=a=>a[(Math.random()*a.length)|0];
export const M={};
/* ================= procedural PBR textures ================= */
export function hash(x,y){ let h=Math.imul(x|0,374761393)+Math.imul(y|0,668265263); h=Math.imul(h^(h>>>13),1274126177); return ((h^(h>>>16))>>>0)/4294967296; }
function vnoise(x,y,p){ const xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi,x0=xi%p,y0=yi%p,x1=(x0+1)%p,y1=(y0+1)%p,u=xf*xf*(3-2*xf),v=yf*yf*(3-2*yf);
  return lerp(lerp(hash(x0,y0),hash(x1,y0),u),lerp(hash(x0,y1),hash(x1,y1),u),v); }
export function fbm(u,v,p,o){ let s=0,a=.5; for(let i=0;i<o;i++){ s+=a*vnoise(u*p,v*p,p); p*=2; a*=.5; } return s/(1-Math.pow(.5,o)); }
function tex(data,S,srgb){ const t=new THREE.DataTexture(data,S,S,THREE.RGBAFormat); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.magFilter=THREE.LinearFilter; t.minFilter=THREE.LinearMipmapLinearFilter; t.generateMipmaps=true; t.anisotropy=8; if(srgb) t.colorSpace=THREE.SRGBColorSpace; t.needsUpdate=true; return t; }
export function pbr(S,strength,fn,extra={}){
  const alb=new Uint8Array(S*S*4), rm=new Uint8Array(S*S*4), em=new Uint8Array(S*S*4), nor=new Uint8Array(S*S*4), H=new Float32Array(S*S); let glows=false;
  for(let y=0;y<S;y++) for(let x=0;x<S;x++){ const i=y*S+x,k=i*4,o=fn(x/S,y/S,x,y); alb.set([o.c[0],o.c[1],o.c[2],255],k); rm.set([255,clamp(o.r,0,1)*255,clamp(o.m||0,0,1)*255,255],k); if(o.e) glows=true; em.set([...(o.e||[0,0,0]),255],k); H[i]=o.h; }
  const m=S-1;
  for(let y=0;y<S;y++) for(let x=0;x<S;x++){ const dx=(H[y*S+((x+1)&m)]-H[y*S+((x-1)&m)])*strength, dy=(H[((y+1)&m)*S+x]-H[((y-1)&m)*S+x])*strength, l=Math.hypot(dx,dy,1); nor.set([(-dx/l*.5+.5)*255,(-dy/l*.5+.5)*255,(1/l*.5+.5)*255,255],(y*S+x)*4); }
  const arm=tex(rm,S);
  const mat=new THREE.MeshStandardMaterial({ map:tex(alb,S,true), normalMap:tex(nor,S), roughnessMap:arm, metalnessMap:arm, roughness:1, metalness:1, ...extra });
  if(glows){ mat.emissive.set(0xffffff); mat.emissiveMap=tex(em,S,true); mat.emissiveIntensity=1.3; }
  return mat;
}
M.asphalt=pbr(512,2.6,(u,v,x,y)=>{ const n=fbm(u,v,64,3), pud=clamp((fbm(u,v,4,5)-.52)*8,0,1), g=hash(x,y), crack=Math.pow(1-Math.abs(fbm(u,v,6,5)*2-1),24);
  const c=36+n*30+g*20-pud*18-crack*22; return {c:[c,c,c+4],h:(n+g*.5-crack)*(1-pud),r:lerp(.7+g*.25,.03,pud),m:pud*.5}; },{envMapIntensity:1.5});
M.side=pbr(256,3,(u,v,x,y)=>{ const seam=x%32<1||y%32<1, n=fbm(u,v,32,3), t=hash(x>>5,y>>5), c=seam?45:88+n*40+t*22; return {c:[c,c-3,c-6],h:seam?0:1+n*.4,r:seam?.9:.45+n*.35}; });
M.mud=pbr(256,4,(u,v,x,y)=>{ const n=fbm(u,v,16,5), g=hash(x,y), leaf=fbm(u,v,48,2)>.66; return {c:leaf?[120+g*50,78+g*30,22]:[40+n*40,34+n*34,24+n*22],h:n+(leaf?.3:0),r:leaf?.6:lerp(.2,.95,n)}; });
M.concrete=pbr(256,3,(u,v,x,y)=>{ const n=fbm(u,v,8,6), c=70+n*70+hash(x,y)*14; return {c:[c,c-1,c-3],h:n,r:.82}; });
// 12x12 m tile = 4 bays x 4 floors
function panelWall(base){
  const cells=Array.from({length:16},()=>({lit:Math.random()<.28,c:pick([[255,190,104],[255,214,150],[190,220,255],[255,160,90]]),k:rand(.45,1),frame:Math.random()<.5?215:96}));
  return pbr(512,3,(u,v,x,y)=>{ const cx=x%128, cy=y%128, cell=cells[(x>>7)+(y>>7)*4], n=fbm(u,v,8,6), g=hash(x,y);
    if(cx>30&&cx<98&&cy>34&&cy<100){ const f=cx<34||cx>94||cy<38||cy>96||Math.abs(cx-58)<2||(cx>58&&Math.abs(cy-80)<2);
      if(f) return {c:[cell.frame,cell.frame,cell.frame-6],h:.8,r:.5};
      const curtain=(cx<46||cx>84)?.55:1; return {c:[18+n*20,24+n*24,34+n*30],h:.1,r:.07,m:.8,e:cell.lit?cell.c.map(q=>q*cell.k*curtain*(.65+.35*cy/100)):undefined}; }
    const seam=cx<3||cy<3, streak=fbm(u*1,v*.12,48,3), stain=clamp((streak-.5)*2.5,0,1)*(1-cy/160), tile=(x%8<1||y%8<1)?.9:1;
    let c=base.map(q=>(q*(.8+n*.4)+g*14)*(1-stain*.45)*tile); if(seam) c=[42,40,40];
    return {c,h:seam?0:1+g*.12,r:.88}; });
}
M.w0=panelWall([156,148,134]); M.w1=panelWall([124,134,140]); M.w2=panelWall([150,118,100]);
M.brick=pbr(256,4,(u,v,x,y)=>{ const row=y>>4, sx=x+(row%2)*16, mortar=y%16<2||sx%32<2, n=fbm(u,v,16,4), t=hash(sx>>5,row); return mortar?{c:[130,124,114],h:0,r:.95}:{c:[(108+t*50)*(.7+n*.6),(46+t*16)*(.7+n*.6),34*(.7+n*.6)],h:1+n*.4,r:.8}; });
M.metal=pbr(256,5,(u,v,x,y)=>{ const rib=Math.sin(x/256*Math.PI*32), rust=clamp((fbm(u,v,6,5)-.48)*5,0,1), n=hash(x,y)*16;
  return {c:[lerp(66,120,rust)+n,lerp(86,62,rust)+n,lerp(96,34,rust)+n],h:rib*.6,r:lerp(.38,.85,rust),m:lerp(.8,.2,rust)}; });
export const weave=(base,spread,camo)=>pbr(256,2,(u,v,x,y)=>{ let c=base; if(camo){ const a=fbm(u,v,5,4), b=fbm(u+.37,v+.61,7,4); c=a>.56?[52,58,36]:b>.55?[118,108,74]:a<.4?[34,34,26]:[82,88,54]; }
  const th=((x^y)&2)?1.08:.92, n=fbm(u,v,8,4); return {c:c.map(q=>q*th*(.85+n*.3)+hash(x,y)*spread),h:((x^y)&2)*.3+n*2,r:.92}; });
M.hoodie=weave([150,42,34],10); M.jeans=weave([38,58,94],16); M.camo=weave([80,86,54],10,true); M.dark=weave([26,28,32],6);
M.skin=new THREE.MeshStandardMaterial({color:0xc98f6c,roughness:.55});
M.hair=new THREE.MeshStandardMaterial({color:0x2a1a10,roughness:.8});
M.white=new THREE.MeshStandardMaterial({color:0xd9d9d4,roughness:.4});
M.black=new THREE.MeshStandardMaterial({color:0x08090b,roughness:.7});
M.glass=new THREE.MeshStandardMaterial({color:0x0b1220,metalness:1,roughness:.04,envMapIntensity:2});
M.chrome=new THREE.MeshStandardMaterial({color:0xaab4c2,metalness:1,roughness:.22});
M.trunk=new THREE.MeshStandardMaterial({color:0x2b211a,roughness:1,normalMap:M.mud.normalMap});
M.lamp=new THREE.MeshStandardMaterial({color:0,emissive:0xffa648,emissiveIntensity:7});
M.head=new THREE.MeshStandardMaterial({color:0,emissive:0xfff0d0,emissiveIntensity:5});
M.tail=new THREE.MeshStandardMaterial({color:0,emissive:0xff1420,emissiveIntensity:4});
