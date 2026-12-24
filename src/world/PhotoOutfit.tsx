import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Vec3 } from '../../shared/types';

// The bodice and the moving sleeves share a tile at the same physical scale.
export const tileWidth=.248;
export const waistHeight=1.082;
const tau=2*Math.PI;
export const shirtColor='#41373a', dressColor='#c4808f';
export function useShirtFabric(birthday:boolean,woman:boolean){
  const fabric=useMemo(()=>{
    if(!birthday)return undefined;
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=256;
    const ctx=canvas.getContext('2d')!;
    ctx.fillStyle=woman?dressColor:shirtColor;
    ctx.fillRect(0,0,256,256);
    if(woman){
      // Tonal embroidered sprigs on the same cotton as the sleeves and hem.
      for(let row=0;row<8;row++)for(let col=0;col<8;col++){
        ctx.save();
        ctx.translate(8+col*32+row%2*16,16+row*32);
        ctx.rotate((row+col)%2?.28:-.28);
        ctx.fillStyle='rgba(112,40,62,.17)';
        ctx.beginPath();
        ctx.ellipse(-2,1,1.75,3.3,-.75,0,tau);
        ctx.ellipse(2,-1,1.75,3.3,.75,0,tau);
        ctx.fill();
        ctx.fillStyle='rgba(255,242,191,.25)';
        ctx.beginPath();ctx.arc(-.5,-4.5,1.6,0,tau);ctx.fill();
        ctx.restore();
      }
    }
    ctx.fillStyle='rgba(255,240,222,.034)';
    for(let i=0;i<256;i+=4){
      ctx.fillRect(i,0,1,256);
      ctx.fillRect(0,i+1,256,1);
    }
    const texture=new THREE.CanvasTexture(canvas);
    texture.colorSpace=THREE.SRGBColorSpace;
    texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
    texture.anisotropy=4;
    return texture;
  },[birthday,woman]);
  useEffect(()=>()=>fabric?.dispose(),[fabric]);
  return fabric;
}

// Profiles from the bottom seam to the neck. The open edges trace each neckline.
const shirt=[
  [.203,.771],[.203,.786],[.196,.88],[.189,.985],[.193,1.07],
  [.2,1.16],[.208,1.224],[.215,1.29],[.225,1.332],[.217,1.364],
  [.184,1.384],[.144,1.399],[.104,1.41],[.104,1.417],[.093,1.437],[.088,1.438],[.082,1.426]
];
const dressTop=[
  [.161,waistHeight-.009],[.165,waistHeight],[.164,1.094],[.169,1.108],
  [.178,1.154],[.191,1.221],[.191,1.262],[.19,1.302],[.191,1.337],
  [.178,1.365],[.147,1.389],[.105,1.409],[.095,1.417]
];

function bodice(woman:boolean){
  const profile=woman?dressTop:shirt;
  const segments=80;
  const mesh=new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),segments);
  const {position:p,uv}=mesh.attributes;
  const tint=new THREE.Float32BufferAttribute(new Float32Array(p.count*3),3);
  const edge:Vec3[]=[];
  for(let i=0;i<p.count;i++){
    const row=i%profile.length;
    const [r,y]=profile[row],u=Math.floor(i/profile.length)/segments;
    const open=woman ? Math.max(0,y-1.262)*.495
      : Math.max(0,y-1.174)*.347-.032*THREE.MathUtils.smoothstep(y,1.36,1.438);
    const gap=Math.asin(Math.min(.84,open/r));
    const a=gap+u*(tau-2*gap);
    const atNeck=THREE.MathUtils.smoothstep(y,1.19,1.4);
    const fold=woman ? (.0015+.0013*Math.cos(19*(y-1.106)))*Math.sin(16*a+.3*y)
      : .002*Math.sin(11*a+8*y);
    const x=(r+fold)*Math.sin(a);
    let depth=r*(woman?.715:.635)+fold;
    if(!woman)depth+=.025*atNeck*Math.cos(a)**4;
    const z=depth*Math.cos(a);
    const h=y-(!woman&&row<2?.035*Math.cos(a)**2:0);
    p.setXYZ(i,x,h,z);
    // Lock the repeat at the center seam and taper it toward the collar.
    uv.setXY(i,(u-.5)*(woman?4:5), (y-.98)/tileWidth);
    const light=woman ? (row===1?.85:1+.042*Math.sin(16*a+.3*y)) : (y>=1.399?.87:1);
    tint.setXYZ(i,light,light,light);
    if(i<profile.length)edge.push([x,h,z+.002]);
  }
  mesh.setAttribute('color',tint);
  mesh.computeVertexNormals();
  return {mesh,edge};
}

function cord(centers:Vec3[],radius:number){
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(centers.map(v=>new THREE.Vector3(...v))),32,radius,6,false);
}

// Join the chest directly to the neck. A gradual shadow under the jaw
// keeps the skin continuous when either character turns their head.
function necklineSkin(woman:boolean){
  const profile=woman?[
    [.146,1.245],[.171,1.299],[.168,1.351],[.134,1.385],[.092,1.41]
  ]:[
    [.154,1.13],[.185,1.229],[.194,1.318],[.163,1.37],[.092,1.407]
  ];
  profile.push([.07,1.428],[.061,1.449],[.061,1.477],[.064,1.51]);
  const neck=new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),36,Math.PI);
  const {position:p}=neck.attributes;
  const shade=new THREE.Float32BufferAttribute(new Float32Array(p.count*3),3);
  for(let i=0;i<p.count;i++){
    const h=p.getY(i);
    const shadow=1-.38*THREE.MathUtils.smoothstep(h,1.375,1.464)
      -(woman?0:.15*THREE.MathUtils.smoothstep(Math.abs(p.getX(i)),.02,.066));
    const depth=THREE.MathUtils.lerp(woman?.694:.624,.942,THREE.MathUtils.smoothstep(h,1.398,1.445));
    p.setZ(i,p.getZ(i)*depth);
    shade.setXYZ(i,shadow,shadow,shadow);
  }
  neck.setAttribute('color',shade);
  neck.computeVertexNormals();
  return neck;
}

function DressDetails({edge}:{edge:Vec3[]}){
  const trim=useMemo(()=>{
    const opening=edge.slice(6);
    const binding:THREE.BufferGeometry[]=[
      cord(opening,.0048),cord(opening.map(([x,y,z])=>[-x,y,z]),.0048),
      cord(edge.slice(2,7),.0023)
    ];
    // Three small self-covered buttons beneath the V.
    for(const [y,z] of [[1.224,.139],[1.179,.134],[1.134,.128]]){
      binding.push(new THREE.SphereGeometry(.007,10,6).scale(1,1,.59).translate(0,y,z));
    }
    return mergeGeometries(binding);
  },[edge]);
  return <mesh geometry={trim}><meshStandardMaterial color="#d8a3ad" roughness={.71}/></mesh>;
}

// Flat, woven straps wrap over the shoulders and meet below the open collar.
function strap(side:number){
  const curve=new THREE.CatmullRomCurve3([
    [0,1.42,-.099],[.076,1.42,-.073],[.105,1.421,-.037],
    [.106,1.421,.009],[.103,1.42,.062],
    [.098,1.404,.11],[.094,1.385,.137],[.089,1.36,.155],
    [.085,1.329,.159],[.071,1.219,.147],[.052,1.103,.138],
    [.027,.972,.137],[.011,.891,.139]
  ].map(([x,y,z])=>new THREE.Vector3(side*x,y,z)));
  const mesh=new THREE.PlaneGeometry(1,1,4,36);
  const p=mesh.attributes.position;
  for(let i=0;i<p.count;i++){
    const t=Math.floor(i/5)/36,u=i%5/2-1;
    const at=curve.getPoint(t),over=THREE.MathUtils.smoothstep(t,.12,.32);
    const roll=side*(.28+1.1*Math.exp(-((t-.22)**2)/.015));
    p.setXYZ(i,at.x+.013*u*Math.cos(roll)*over,
      at.y-u*side*(.012-.01*over),at.z-.013*u*Math.sin(roll)*over-.001*u*u);
  }
  mesh.computeVertexNormals();return mesh;
}

function ShirtDetails({edge}:{edge:Vec3[]}){
  const data=useMemo(()=>{
    const seams=[cord(edge,.0036),cord(edge.slice(5).map(([x,y,z])=>[-x,y,z]),.0036)];
    const buttons=[.818,.924,1.03,1.136].map(y=>new THREE.SphereGeometry(.0077,10,6).scale(1,1,.48)
      .translate(.001,y,y>.89?.128:.134));
    const pocket=new THREE.PlaneGeometry(1,1,10,6);
    const p=pocket.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i)*.102-.111;
      const y=1.223+p.getY(i)*.099+(p.getY(i)<-.42?.31*Math.abs(x+.111):0);
      const r=.209+.12*(y-1.223);
      p.setXYZ(i,x,y,.637*Math.sqrt(r*r-x*x)+.006);
    }
    pocket.computeVertexNormals();
    return {seams:mergeGeometries(seams),buttons:mergeGeometries(buttons),pocket,
      ribbon:mergeGeometries([strap(-1),strap(1)])};
  },[edge]);
  return <>
    <mesh geometry={data.seams}><meshStandardMaterial color="#271e24" roughness={.84}/></mesh>
    <mesh geometry={data.pocket}><meshStandardMaterial color="#493f41" roughness={.95}/></mesh>
    <mesh geometry={data.buttons}><meshStandardMaterial color="#211d20" roughness={.35}/></mesh>
    <mesh geometry={data.ribbon}><meshStandardMaterial color="#f1debc" side={THREE.DoubleSide} roughness={.86}/></mesh>
    <mesh position={[0,.875,.14]}><boxGeometry args={[.042,.046,.013]}/><meshStandardMaterial color="#44363b" roughness={.55}/></mesh>
    <mesh position={[0,.838,.14]}><torusGeometry args={[.017,.0036,6,16]}/><meshStandardMaterial color="#c1b599" metalness={.52}/></mesh>
  </>;
}

export function PhotoOutfit({woman,map,skin}:{woman:boolean;map:THREE.Texture;skin:string}){
  const {mesh,edge}=useMemo(()=>bodice(woman),[woman]);
  const neck=useMemo(()=>necklineSkin(woman),[woman]);
  return <>
    <mesh geometry={neck}><meshStandardMaterial color={skin} vertexColors roughness={.76}/></mesh>
    <mesh geometry={mesh} castShadow>
      <meshStandardMaterial map={map} vertexColors roughness={.86} side={THREE.DoubleSide}/>
    </mesh>
    {woman?<DressDetails edge={edge}/>:<ShirtDetails edge={edge}/>}
  </>;
}

export function shirtSleeve(profile:THREE.Vector2[],forearm:boolean){
  const mesh=new THREE.LatheGeometry(profile,20);
  const {uv,position}=mesh.attributes;
  for(let i=0;i<uv.count;i++){
    uv.setXY(i,uv.getX(i)*(forearm?1.45:1.75),(.015-position.getY(i))/tileWidth);
  }
  return mesh;
}

