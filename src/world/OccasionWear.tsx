import { memo, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { shirtSleeve, tileWidth, waistHeight } from './PhotoOutfit';

type DressRig=Record<'upper'|'lLeg'|'rLeg'|'lShin'|'rShin',React.RefObject<THREE.Group|null>>;
const segments=100, rows=22;
const dressLength=waistHeight-.426;

// Keep the pleats while easing the cloth over each leg. A parabola tangent
// to the leg cross section gives a soft, conservative clearance envelope.
function drape(mesh:THREE.BufferGeometry,rest:Float32Array,rig:DressRig,blend=0){
  const lean=rig.upper.current!.rotation.x;
  const hipY=.91-.04*Math.cos(lean),hipZ=.04*Math.sin(lean);
  const p=mesh.attributes.position;
  const left=rig.lLeg.current!.rotation.x-lean,right=rig.rLeg.current!.rotation.x-lean;
  const leftCalf=left+rig.lShin.current!.rotation.x,rightCalf=right+rig.rShin.current!.rotation.x;
  const kneeL=.405*Math.cos(left),kneeR=.405*Math.cos(right);
  const slopeL=Math.tan(left),slopeR=Math.tan(right);
  const bendL=Math.tan(leftCalf)-slopeL,bendR=Math.tan(rightCalf)-slopeR;
  const release=1-THREE.MathUtils.smoothstep(blend,.58,.82);
  for(let i=0;i<p.count;i++){
    const base=rest[i*3+2],sign=Math.sign(base);
    const x=p.getX(i),z=blend?p.getZ(i):base;
    const drop=hipY-p.getY(i);
    if(drop<-.03)continue;
    const zL=hipZ-drop*slopeL-Math.max(0,drop-kneeL)*bendL;
    const zR=hipZ-drop*slopeR-Math.max(0,drop-kneeR)*bendR;
    const radius=.096-.024*THREE.MathUtils.smoothstep(drop,.13,.40);
    const loose=THREE.MathUtils.smoothstep(drop,-.03,.105);
    const surface=Math.max(sign*zL-(x+.096)**2/(2*radius),sign*zR-(x-.096)**2/(2*radius));
    const need=surface+radius+.039*blend-sign*z;
    const lift=.5*(need+Math.sqrt(need*need+.0016));
    p.setZ(i,z+sign*lift*loose*release*THREE.MathUtils.smoothstep(Math.abs(base),0,.095));
  }
  p.needsUpdate=true;
  mesh.computeVertexNormals();
}

// Each ring describes the front and back edges of a cross section over the
// lap. Keep the back hem behind the bent knees as the front curves over them.
function dressPanels(){
  const mesh=new THREE.CylinderGeometry(1,1,1,segments,rows,true);
  const {position:p,uv}=mesh.attributes;
  const colors=new THREE.Float32BufferAttribute(new Float32Array(p.count*3),3);
  const lap=new Float32Array(p.count*3);
  const profile=[
    // front Y, front Z, back Y, back Z
    [waistHeight,.119,waistHeight,-.119],
    [.989,.147,.959,-.156],[.968,.179,.816,-.163],
    [.95,.213,.706,-.06],[.933,.256,.669,.048],
    [.906,.328,.648,.134],[.881,.401,.626,.201],
    [.826,.487,.621,.25],[.674,.509,.607,.283]
  ];
  for(let row=0;row<=rows;row++){
    const t=row/rows,y=waistHeight-dressLength*t;
    const k=t*(profile.length-1),index=Math.min(profile.length-2,Math.floor(k));
    const [fy,fz,by,bz]=profile[index].map((v,n)=>THREE.MathUtils.lerp(v,profile[index+1][n],k-index));
    const fullness=THREE.MathUtils.smoothstep(t,0,.26);
    const radius=.162+.069*t+.043*t*t+.018*fullness;
    const depth=radius*(.731+.13*t);
    for(let j=0;j<=segments;j++){
      const i=row*(segments+1)+j, a=j/segments*2*Math.PI;
      const phase=16*a+.47*t+.43*Math.sin(5*a+t*1.7);
      const fold=Math.cos(phase)+.28*Math.sin(2*phase-.5);
      const ripple=(.002+.011*t+.004*fullness)*fold;
      const front=Math.cos(a),x=(radius+ripple)*Math.sin(a);
      const scallop=(.006*fold+.004*Math.cos(7*a))*t*t;
      p.setXYZ(i,x,y+scallop,(depth+ripple)*front);
      const f=.5+.5*front*(1+ripple/.155);
      lap[i*3]=x*(1+.06*fullness);
      lap[i*3+1]=THREE.MathUtils.lerp(by,fy,f)+scallop;
      lap[i*3+2]=THREE.MathUtils.lerp(bz,fz,f);
      uv.setXY(i,j/segments*5,-dressLength*t/tileWidth);
      const tone=(1+.113*fold)*(row===0?.79:row===rows-1?.92:row===rows?1.08:1);
      colors.setXYZ(i,tone,tone,tone);
    }
  }
  mesh.setAttribute('color',colors);
  mesh.computeVertexNormals();
  for(const attribute of [p,mesh.attributes.normal]){
    if(attribute instanceof THREE.BufferAttribute)attribute.setUsage(THREE.DynamicDrawUsage);
  }
  return {mesh,lap,standing:Float32Array.from(p.array),lastBend:0};
}

// Opposite steps cancel in the mean hip angle. When both thighs lift, blend
// around the hip pivot so the hem travels in an arc with the knees.
function fitDress(cloth:ReturnType<typeof dressPanels>,rig:DressRig){
  const {mesh,lap,standing}=cloth, p=mesh.attributes.position;
  const seatedAngle=1.23;
  const bend=THREE.MathUtils.clamp(-.5*(rig.lLeg.current!.rotation.x+rig.rLeg.current!.rotation.x),0,seatedAngle);
  if(bend<.001){
    if(cloth.lastBend)p.array.set(standing);
    cloth.lastBend=0;
    drape(mesh,standing,rig);
    return;
  }
  if(Math.abs(cloth.lastBend-bend)<.0001)return;
  cloth.lastBend=bend;
  const mix=bend/seatedAngle;
  const arcY=THREE.MathUtils.lerp(1,Math.cos(seatedAngle),mix)-Math.cos(bend);
  const arcZ=Math.sin(bend)-mix*Math.sin(seatedAngle);
  for(let i=0;i<p.count;i++){
    const k=3*i,arm=THREE.MathUtils.clamp(.87-standing[k+1],0,.405);
    p.setXYZ(i,THREE.MathUtils.lerp(standing[k],lap[k],mix),
      THREE.MathUtils.lerp(standing[k+1],lap[k+1],mix)+arm*arcY,
      THREE.MathUtils.lerp(standing[k+2],lap[k+2],mix)+arm*arcZ);
  }
  if(mix<.82)drape(mesh,standing,rig,mix);
  else{
    p.needsUpdate=true;
    mesh.computeVertexNormals();
  }
}

export const DressPanels=memo(function DressPanels({map,rig}:{map:THREE.Texture;rig:DressRig}){
  const cloth=useMemo(dressPanels,[]);
  useFrame(()=>fitDress(cloth,rig));
  return <mesh geometry={cloth.mesh} castShadow>
    <meshStandardMaterial vertexColors map={map} roughness={.86} side={THREE.DoubleSide}/>
  </mesh>;
});

type Segment='sleeve'|'shortSleeve'|'forearm'|'thigh'|'calf';
const cuts:Record<Segment,number[][]>={
  sleeve:[[.019,.007],[.011,.037],[-.006,.058],[-.044,.072],[-.18,.062],[-.267,.053],[-.283,.059],[-.315,.057],[-.331,.033],[-.335,.001]],
  // Same shoulder cap as the full sleeve, ending in a softly flared hem above the elbow.
  shortSleeve:[[.019,.007],[.011,.037],[-.006,.058],[-.044,.072],[-.105,.068],[-.142,.07],[-.151,.064],[-.153,.053]],
  forearm:[[.03,.018],[.012,.047],[-.063,.055],[-.12,.053],[-.22,.042],[-.266,.038],[-.296,.034],[-.316,.008]],
  thigh:[[.066,.01],[.028,.066],[-.076,.092],[-.193,.087],[-.315,.074],[-.389,.065],[-.43,.052],[-.458,.009]],
  calf:[[.046,.017],[.017,.059],[-.049,.061],[-.129,.066],[-.208,.062],[-.323,.051],[-.38,.057],[-.414,.029],[-.423,.001]]
};
// Bare arms, listed from the top down in each segment's own frame. Both meet the
// elbow pivot in a cap of (almost) the same radius centred on the pivot, so the
// joint stays closed at any bend; the wrist runs on into the palm.
const elbow=.041, upperLength=.307;
function cap(centerY:number,radius:number,down:boolean,steps=6){
  return Array.from({length:steps},(_,i)=>{
    const a=(i+1)/steps*Math.PI/2;
    return [centerY+(down?-1:1)*radius*Math.sin(a),radius*Math.cos(a)];
  });
}
const bareCuts={
  // The top stays inside the sleeve cap, below its shoulder seam.
  upper:[[.006,0],[.003,.022],[-.006,.04],[-.03,.05],[-.09,.052],[-.16,.049],[-.23,.045],[-.28,.042],[-upperLength,elbow],
    ...cap(-upperLength,elbow,true)],
  forearm:[...cap(0,elbow-.0006,false).reverse(),[0,elbow-.0006],[-.05,.041],[-.12,.038],[-.2,.033],[-.26,.029],[-.3,.026],[-.322,.023],[-.338,.014],[-.344,0]]
};
export const BareArm=memo(function BareArm({part,skin}:{part:keyof typeof bareCuts;skin:string}){
  const geometry=useMemo(()=>new THREE.LatheGeometry(bareCuts[part].map(([y,r])=>new THREE.Vector2(r,y)).reverse(),24),[part]);
  return <mesh geometry={geometry} castShadow><meshStandardMaterial color={skin} roughness={.64}/></mesh>;
});

export const TailoredLimb=memo(function TailoredLimb({part,woman,color,map}:{part:Segment;woman:boolean;color:string;map?:THREE.Texture}){
  const profile=useMemo(()=>cuts[part].map(([y,r])=>{
    if(part==='sleeve'||part==='shortSleeve'||part==='forearm'){
      const puff=woman ? (part==='forearm'?1.085+.105*Math.sin(-y*10):1.075) : 1.04;
      return new THREE.Vector2(r*puff,y);
    }
    const taper=woman&&part==='calf'?1-.36*Math.max(0,-y*3):1;
    return new THREE.Vector2(r*taper*(woman?.89:1),y);
  }).reverse(),[part,woman]);
  const sleeve=useMemo(()=>map?shirtSleeve(profile,part==='forearm'):null,[map,profile,part]);
  if(sleeve)return <mesh geometry={sleeve} castShadow><meshStandardMaterial map={map} roughness={.86} side={part==='shortSleeve'?THREE.DoubleSide:THREE.FrontSide}/></mesh>;
  return <mesh castShadow><latheGeometry args={[profile,14]}/><meshStandardMaterial color={color} roughness={.67}/></mesh>;
});

// A relaxed human hand: a slim palm, four jointed fingers that taper and curl
// a little more toward the little finger, a two-joint thumb and nails. The
// fingers point down -Y from the wrist; the palm faces -X before mirroring.
type Chain={base:[number,number,number];spread:number;bend:number;lengths:number[];radius:[number,number];curl:number[]};
const digits:Chain[]=[
  // index, middle, ring, little
  {base:[-.002,-.04,.02],spread:.07,bend:.12,lengths:[.026,.016,.014],radius:[.0079,.0063],curl:[.22,.3,.2]},
  {base:[-.002,-.043,.0068],spread:.02,bend:.14,lengths:[.029,.018,.015],radius:[.0082,.0064],curl:[.26,.34,.22]},
  {base:[-.002,-.041,-.0068],spread:-.03,bend:.17,lengths:[.027,.017,.014],radius:[.0077,.0061],curl:[.3,.38,.24]},
  {base:[-.001,-.036,-.0195],spread:-.09,bend:.21,lengths:[.021,.013,.012],radius:[.0068,.0054],curl:[.36,.42,.26]},
  // thumb, from the heel of the palm, across toward the fingers
  {base:[-.011,.004,.022],spread:.62,bend:.5,lengths:[.024,.02],radius:[.0094,.0076],curl:[.24,.3]}
];
// The same hand closed around a knife handle about 2.3 cm across: the
// fingers wrap past halfway and the thumb folds over the index finger.
const gripped:Pick<Chain,'bend'|'curl'|'spread'>[]=[
  {spread:.05,bend:.72,curl:[.78,.8,.2]},
  {spread:.01,bend:.7,curl:[.8,.8,.2]},
  {spread:-.03,bend:.7,curl:[.82,.8,.2]},
  {spread:-.07,bend:.68,curl:[.85,.8,.2]},
  {spread:.9,bend:.95,curl:[.5,.3]},
];
function handGeometry(grip=false){
  const skin:THREE.BufferGeometry[]=[],nails:THREE.BufferGeometry[]=[];
  // Palm: flatter than it is wide, with a soft heel at the wrist.
  skin.push(new THREE.SphereGeometry(1,16,12).scale(.0185,.041,.0335).translate(0,-.006,0));
  skin.push(new THREE.SphereGeometry(1,14,10).scale(.0185,.022,.026).translate(-.002,.02,.001));
  const m=new THREE.Matrix4(),joint=new THREE.Matrix4(),turn=new THREE.Matrix4();
  digits.forEach((chain,n)=>{
    const {base,lengths,radius}=chain,{spread,bend,curl}=grip?gripped[n]:chain;
    m.makeTranslation(...base).multiply(turn.makeRotationX(spread)).multiply(joint.makeRotationZ(-bend));
    lengths.forEach((l,i)=>{
      const r=THREE.MathUtils.lerp(radius[0],radius[1],i/(lengths.length-1));
      skin.push(new THREE.CapsuleGeometry(r,l,3,10).translate(0,-l/2,0).applyMatrix4(m));
      if(i===lengths.length-1)nails.push(new THREE.SphereGeometry(1,10,6).scale(.0016,r*1.05,r*.82).translate(r*.86,-l*.62,0).applyMatrix4(m));
      m.multiply(joint.makeTranslation(0,-l,0)).multiply(turn.makeRotationZ(-curl[i]));
    });
  });
  return {skin:mergeGeometries(skin),nails:mergeGeometries(nails)};
}
// grip (0 relaxed, 1 closed) blends the two shapes as a morph target.
export const Hand=memo(function Hand({side,skin,grip}:{side:number;skin:string;grip?:React.MutableRefObject<number>}){
  const shape=useMemo(()=>{
    const open=handGeometry(),closed=handGeometry(true);
    for(const key of ['skin','nails'] as const){
      open[key].morphAttributes.position=[closed[key].attributes.position];
      open[key].morphAttributes.normal=[closed[key].attributes.normal];
    }
    return open;
  },[]);
  const skinMesh=useRef<THREE.Mesh>(null),nailMesh=useRef<THREE.Mesh>(null);
  useFrame(()=>{
    const w=grip?.current??0;
    for(const m of [skinMesh.current,nailMesh.current])if(m?.morphTargetInfluences)m.morphTargetInfluences[0]=w;
  });
  const nail=useMemo(()=>new THREE.Color(skin).lerp(new THREE.Color('#e9b4a6'),.4),[skin]);
  return <group scale={[side,1,1]}>
    <mesh ref={skinMesh} geometry={shape.skin} morphTargetInfluences={[0]} castShadow><meshStandardMaterial color={skin} roughness={.6}/></mesh>
    <mesh ref={nailMesh} geometry={shape.nails} morphTargetInfluences={[0]}><meshStandardMaterial color={nail} roughness={.32}/></mesh>
  </group>;
});

