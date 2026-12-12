import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
export const state={rx:.12,ry:.5,x:.0,s:1,spin:0,intro:0};
let R,S,C,root,cv,drag=0,vy=0,last=0,auto=true;
export function hasGL(){try{const c=document.createElement('canvas');return !!(c.getContext('webgl2')||c.getContext('webgl'))}catch(e){return false}}
export function init(canvas){
 cv=canvas;R=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true});R.setPixelRatio(Math.min(devicePixelRatio,2));
 R.toneMapping=THREE.ACESFilmicToneMapping;R.toneMappingExposure=1.05;
 S=new THREE.Scene();const pm=new THREE.PMREMGenerator(R);S.environment=pm.fromScene(new RoomEnvironment(),.04).texture;
 C=new THREE.PerspectiveCamera(32,1,.1,100);C.position.set(0,.4,13);
 root=new THREE.Group();S.add(root);
 const gold=new THREE.MeshPhysicalMaterial({color:0xd8b25f,metalness:1,roughness:.26,clearcoat:.3,envMapIntensity:1.25});
 const dark=new THREE.MeshPhysicalMaterial({color:0x1c1a3a,metalness:.7,roughness:.4,envMapIntensity:.9});
 // classical colonnade: base, 5 fluted columns, entablature, pediment
 const w=5.2;
 const base=(y,h,ww,m)=>{const b=new THREE.Mesh(new THREE.BoxGeometry(ww,h,2.2),m);b.position.y=y;root.add(b);return b};
 base(-2.1,.28,w+.9,gold);base(-1.82,.28,w+.5,dark);
 const cg=new THREE.CylinderGeometry(.34,.4,3.1,24,1);
 // flutes via ridges
 for(let i=0;i<5;i++){
  const x=-w/2+.4+i*(w-.8)/4;
  const c=new THREE.Mesh(cg,gold);c.position.set(x,-.25,0);root.add(c);
  for(let k=0;k<14;k++){const a=k/14*Math.PI*2;const f=new THREE.Mesh(new THREE.CylinderGeometry(.03,.034,3.1,6),dark);f.position.set(x+Math.cos(a)*.375,-.25,Math.sin(a)*.375);root.add(f)}
  const cap=new THREE.Mesh(new THREE.BoxGeometry(.95,.16,.95),gold);cap.position.set(x,1.38,0);root.add(cap);
  const bs=new THREE.Mesh(new THREE.BoxGeometry(.95,.16,.95),gold);bs.position.set(x,-1.72,0);root.add(bs);
 }
 base(1.58,.3,w+.5,dark);base(1.88,.3,w+.2,gold);
 const tri=new THREE.Shape();tri.moveTo(-w/2-.1,0);tri.lineTo(w/2+.1,0);tri.lineTo(0,1.15);tri.closePath();
 const pg=new THREE.ExtrudeGeometry(tri,{depth:1.7,bevelEnabled:true,bevelSize:.04,bevelThickness:.04,bevelSegments:2});
 const ped=new THREE.Mesh(pg,gold);ped.position.set(0,2.03,-.85);root.add(ped);
 // inner pediment panel
 const t2=new THREE.Shape();t2.moveTo(-w/2+.5,0);t2.lineTo(w/2-.5,0);t2.lineTo(0,.7);t2.closePath();
 const p2=new THREE.Mesh(new THREE.ExtrudeGeometry(t2,{depth:.05,bevelEnabled:false}),dark);p2.position.set(0,2.08,.86);root.add(p2);
 root.position.y=-.1;
 // glow plane
 const g=document.createElement('canvas');g.width=g.height=256;const x=g.getContext('2d');const gr=x.createRadialGradient(128,128,0,128,128,128);gr.addColorStop(0,'rgba(216,178,95,.3)');gr.addColorStop(1,'rgba(216,178,95,0)');x.fillStyle=gr;x.fillRect(0,0,256,256);
 const glow=new THREE.Mesh(new THREE.PlaneGeometry(14,14),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(g),transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));glow.position.z=-3;S.add(glow);
 // dust
 const n=260,pos=new Float32Array(n*3);for(let i=0;i<n;i++){pos[i*3]=(Math.random()-.5)*16;pos[i*3+1]=(Math.random()-.5)*10;pos[i*3+2]=(Math.random()-.5)*8-1}
 const dg=new THREE.BufferGeometry();dg.setAttribute('position',new THREE.BufferAttribute(pos,3));
 const dust=new THREE.Points(dg,new THREE.PointsMaterial({color:0xe6c77d,size:.035,transparent:true,opacity:.7,depthWrite:false}));S.add(dust);
 const key=new THREE.DirectionalLight(0xfff0d0,2.2);key.position.set(4,6,6);S.add(key);
 S.add(new THREE.AmbientLight(0x6a6aa0,.5));
 function rs(){const w=cv.clientWidth,h=cv.clientHeight;R.setSize(w,h,false);C.aspect=w/h;C.updateProjectionMatrix()}
 addEventListener('resize',rs);rs();
 const clk=new THREE.Clock();let ay=0;
 R.setAnimationLoop(()=>{
  const t=clk.getElapsedTime();
  if(drag){}else{vy*=.94;ay+=vy;if(auto)ay+=.0012}
  const m=C.aspect<.8;
  root.rotation.set(state.rx+Math.sin(t*.6)*.015,state.ry+ay+state.spin,0);
  root.scale.setScalar(state.s*(m?.55:.78)*(.6+.4*state.intro));
  root.position.x=m?0:state.x;root.position.y=(m?1.7:-.1)+Math.sin(t*.8)*.06+(1-state.intro)*-1;
  dust.rotation.y=t*.02;dust.position.y=Math.sin(t*.3)*.1;
  glow.position.x=root.position.x;glow.material.opacity=state.intro;
  R.render(S,C);
 });
}
export function bindDrag(el){
 let down=false,px=0;
 el.addEventListener('pointerdown',e=>{down=true;drag=1;px=e.clientX;el.setPointerCapture(e.pointerId)});
 el.addEventListener('pointermove',e=>{if(!down)return;const d=(e.clientX-px)*.008;px=e.clientX;vy=d;state.spin+=0;rotAdd(d)});
 const up=()=>{down=false;drag=0};el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);
}
function rotAdd(d){state.ry+=d}
export function setAuto(v){auto=v}
