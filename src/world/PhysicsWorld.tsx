import { createRef, memo, useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { BallCollider, CapsuleCollider, CuboidCollider, CylinderCollider, Physics, RigidBody, useRopeJoint, type RapierRigidBody } from '@react-three/rapier';
import type { Socket } from 'socket.io-client';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ROLES, type PropPose, type Role } from '../../shared/types';
import { BIRTHDAY_STOPS } from './BirthdayDecor';
import { TREE_POSITIONS, seeded } from './SceneObjects';

const icing='#fff0d5',gold='#f9be69',blush='#fba1ac',lilac='#d4a3bf',blushDeep='#c04a65',violet='#8854b5';
const partyPalette=[icing,blush,lilac,gold,blushDeep,violet];

// The paved circle around the table sits slightly above the meadow.
const groundAt=(x:number,z:number)=>Math.hypot(x,z)>4.65?-.026:.012;

type Gift={x:number;z:number;s:number;color:string;ribbon:string};
const GIFTS:Gift[]=[
  {x:5.42,z:4.97,s:.55,color:blush,ribbon:icing},{x:6.08,z:4.9,s:.76,color:violet,ribbon:gold},
  {x:6.83,z:5.1,s:.54,color:lilac,ribbon:icing},{x:6.10,z:5.56,s:.38,color:blushDeep,ribbon:icing},
  {x:6.49,z:5.65,s:.32,color:gold,ribbon:blushDeep},
  ...[-1,1].flatMap(s=>[
    {x:s*3.65,z:-.5,s:.58,color:lilac,ribbon:gold},
    {x:s*3.2,z:-.14,s:.35,color:blushDeep,ribbon:icing},
    {x:s*4,z:6.2,s:.46,color:blush,ribbon:icing},
  ]),
];
// Balloon bunches are tied to a gift (index) or staked into the lawn.
const BUNCHES:{x:number;z:number;gift?:number}[]=[
  {x:-3.6,z:-.5,gift:5},{x:3.6,z:-.5,gift:8},{x:-4,z:6.2,gift:7},{x:4,z:6.2,gift:10},{x:6.45,z:4.3},{x:6.2,z:-5.7},
];

type Part={p:THREE.Vector3;s:THREE.Vector3;r:THREE.Quaternion;color:string};
function giftParts({s,color,ribbon}:Gift){
  const box:Part[]=[],bows:Part[]=[];
  const part=(list:Part[],p:number[],sc:number[],color:string,r=[0,0,0])=>list.push({p:new THREE.Vector3(...p),s:new THREE.Vector3(...sc),r:new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)),color});
  part(box,[0,0,0],[s,s,s],color);
  part(box,[0,s*.43,0],[s*1.06,s*.18,s*1.06],color);
  part(box,[0,0,0],[.14*s,1.055*s,1.063*s],ribbon);
  part(box,[0,0,0],[1.063*s,1.055*s,.14*s],ribbon);
  for(const side of [-1,1]){
    for(const angle of [0,1.57])part(bows,[side*.136*s*Math.cos(angle),.618*s,side*.136*s*Math.sin(angle)],[1.65*s,.73*s,1.67*s],ribbon,[0,-angle,.47*side]);
    part(box,[side*.19*s,.546*s,.19*s],[.11*s,.018*s,.54*s],ribbon,[0,side*.79,0]);
  }
  return {box,bows};
}

const patchEuler=new THREE.Euler(0,0,0,'YXZ'),scale=new THREE.Vector3(),m4=new THREE.Matrix4(),local=new THREE.Matrix4(),q=new THREE.Quaternion(),v=new THREE.Vector3(),w=new THREE.Vector3(),one=new THREE.Vector3(1,1,1),up=new THREE.Vector3(0,1,0);

// Shadows under props that move: a soft dark patch that follows each body.
const patchShader={
  vertexShader:`varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec2 v;void main(){gl_FragColor=vec4(.028,.016,.047,.67*(1.-smoothstep(.36,1.,dot(v,v))));}`,
};

interface Sync { role:Role|null; owner:(Role|null)[]; touched:number[]; remote:Map<number,{p:THREE.Vector3;q:THREE.Quaternion;at:number}>; }

function Gifts({bodies,objects,sync}:{bodies:RefObject<RapierRigidBody|null>[];objects:MutableRefObject<(THREE.Object3D|null)[]>;sync:MutableRefObject<Sync>}){
  const geo=useMemo(()=>({box:new RoundedBoxGeometry(1,1,1,1,.026),bow:new THREE.TorusGeometry(.1,.023,6,16),patch:new THREE.PlaneGeometry()}),[]);
  useEffect(()=>()=>{geo.box.dispose();geo.bow.dispose();geo.patch.dispose();},[geo]);
  const parts=useMemo(()=>GIFTS.map(giftParts),[]);
  const boxMesh=useRef<THREE.InstancedMesh>(null),bowMesh=useRef<THREE.InstancedMesh>(null),patches=useRef<THREE.InstancedMesh>(null);
  const counts=useMemo(()=>({box:parts.reduce((n,p)=>n+p.box.length,0),bows:parts.reduce((n,p)=>n+p.bows.length,0)}),[parts]);
  useLayoutEffect(()=>{
    const c=new THREE.Color();let a=0,b=0;
    for(const p of parts){for(const x of p.box)boxMesh.current!.setColorAt(a++,c.set(x.color));for(const x of p.bows)bowMesh.current!.setColorAt(b++,c.set(x.color));}
    boxMesh.current!.instanceColor!.needsUpdate=true;bowMesh.current!.instanceColor!.needsUpdate=true;
  },[parts]);
  useFrame(()=>{
    const bm=boxMesh.current,wm=bowMesh.current,pm=patches.current;if(!bm||!wm||!pm)return;
    let a=0,b=0;
    GIFTS.forEach((gift,i)=>{
      const o=objects.current[i];
      if(o){v.copy(o.position);q.copy(o.quaternion);}else{v.set(gift.x,groundAt(gift.x,gift.z)+gift.s/2,gift.z);q.identity();}
      m4.compose(v,q,one);
      for(const x of parts[i].box)bm.setMatrixAt(a++,local.compose(x.p,x.r,x.s).premultiply(m4));
      for(const x of parts[i].bows)wm.setMatrixAt(b++,local.compose(x.p,x.r,x.s).premultiply(m4));
      // The patch shrinks and fades as a box tips or leaves the ground.
      const lift=Math.max(0,v.y-gift.s/2-groundAt(v.x,v.z));
      const size=gift.s*.74*2.75*Math.max(.2,1-lift*2.5);
      w.set(0,0,1).applyQuaternion(q);
      patchEuler.set(-Math.PI/2,Math.atan2(w.x,w.z),0);
      pm.setMatrixAt(i,local.compose(v.set(v.x,groundAt(v.x,v.z)+.003,v.z),q.setFromEuler(patchEuler),scale.set(size,size,1)));
    });
    bm.instanceMatrix.needsUpdate=true;wm.instanceMatrix.needsUpdate=true;pm.instanceMatrix.needsUpdate=true;
    bm.computeBoundingSphere();wm.computeBoundingSphere();pm.computeBoundingSphere();
  },-.7);
  return <>
    {GIFTS.map((gift,i)=><RigidBody key={i} ref={bodies[i]} colliders={false} position={[gift.x,groundAt(gift.x,gift.z)+gift.s/2,gift.z]}
      linearDamping={.9} angularDamping={1.4} canSleep userData={{gift:i}}
      onCollisionEnter={({other})=>{const r=(other.rigidBodyObject?.userData as {role?:Role}|undefined)?.role;if(r){sync.current.owner[i]=r;sync.current.touched[i]=performance.now();}}}>
      <CuboidCollider args={[gift.s/2,gift.s/2,gift.s/2]} density={110} friction={.55} restitution={.08}/>
      <group ref={g=>{objects.current[i]=g?.parent??null;}}/>
    </RigidBody>)}
    <instancedMesh ref={boxMesh} args={[geo.box,undefined,counts.box]} castShadow receiveShadow frustumCulled={false}><meshStandardMaterial color="white" roughness={.6}/></instancedMesh>
    <instancedMesh ref={bowMesh} args={[geo.bow,undefined,counts.bows]} castShadow frustumCulled={false}><meshStandardMaterial color="white" metalness={.29} roughness={.34}/></instancedMesh>
    <instancedMesh ref={patches} args={[geo.patch,undefined,GIFTS.length]} renderOrder={-2} frustumCulled={false}><shaderMaterial transparent depthWrite={false} {...patchShader}/></instancedMesh>
  </>;
}

type BalloonSpec={x:number;y:number;z:number;s:number;color:string;bunch:number;length:number;anchor:THREE.Vector3};
function balloonSpecs(){
  const list:BalloonSpec[]=[];
  BUNCHES.forEach(({x,z,gift},bunch)=>{
    const g=gift===undefined?null:GIFTS[gift];
    // Strings tie to the top of the gift's bow, or to a small stake in the lawn.
    const anchor=g?new THREE.Vector3(g.x,groundAt(g.x,g.z)+g.s*.7,g.z):new THREE.Vector3(x,groundAt(x,z)+.05,z);
    for(let j=0;j<4;j++){
      const s=.26+seeded(j*15)*.05;
      const y=1.98+j*.38+seeded(z+j)*.3;
      const dx=j===3?0:j===2?.05:j===1?-.42:.37;
      const dz=j===2?-.38:j===3?.1:.18;
      const tie=new THREE.Vector3(x+dx,y-s*1.22,z+dz);
      list.push({x:x+dx,y,z:z+dz,s,color:partyPalette[(j+Math.round(Math.abs(x)))%5],bunch,length:tie.distanceTo(anchor),anchor});
    }
  });
  return list;
}
const BALLOONS=balloonSpecs();

function Tether({anchor,balloon,spec,gift}:{anchor:RefObject<RapierRigidBody|null>;balloon:RefObject<RapierRigidBody|null>;spec:BalloonSpec;gift?:Gift}){
  useRopeJoint(anchor as RefObject<RapierRigidBody>,balloon as RefObject<RapierRigidBody>,[[0,gift?gift.s*.7-gift.s/2:0,0],[0,-spec.s*1.22,0],spec.length]);
  return null;
}

function Balloons({gifts,giftObjects,reducedMotion}:{gifts:RefObject<RapierRigidBody|null>[];giftObjects:MutableRefObject<(THREE.Object3D|null)[]>;reducedMotion:boolean}){
  const stakes=useMemo(()=>BUNCHES.map(()=>createRef<RapierRigidBody>()),[]);
  const bodies=useMemo(()=>BALLOONS.map(()=>createRef<RapierRigidBody>()),[]);
  const objects=useRef<(THREE.Object3D|null)[]>([]);
  const geo=useMemo(()=>{
    const profile:THREE.Vector2[]=[];
    for(let j=0;j<=18;j++){const angle=(j/18-.5)*Math.PI,y=Math.sin(angle);profile.push(new THREE.Vector2(Math.cos(angle)*(1+y*.14),y*1.22));}
    return {balloon:new THREE.LatheGeometry(profile,18),thread:new THREE.CylinderGeometry(.005,.005,1,4).translate(0,.5,0),cord:new THREE.ConeGeometry(.034,.065,6)};
  },[]);
  useEffect(()=>()=>{geo.balloon.dispose();geo.thread.dispose();geo.cord.dispose();},[geo]);
  const balloonMesh=useRef<THREE.InstancedMesh>(null),threadMesh=useRef<THREE.InstancedMesh>(null),cordMesh=useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(()=>{
    const c=new THREE.Color();
    BALLOONS.forEach((b,i)=>{balloonMesh.current!.setColorAt(i,c.set(b.color));cordMesh.current!.setColorAt(i,c);});
    balloonMesh.current!.instanceColor!.needsUpdate=true;cordMesh.current!.instanceColor!.needsUpdate=true;
  },[]);
  const anchorPoint=(spec:BalloonSpec,out:THREE.Vector3)=>{
    const g=BUNCHES[spec.bunch].gift;const o=g===undefined?null:giftObjects.current[g];
    if(!o||g===undefined)return out.copy(spec.anchor);
    return out.set(0,GIFTS[g].s*.2,0).applyQuaternion(o.quaternion).add(o.position);
  };
  const dir=new THREE.Vector3(),base=new THREE.Vector3(),tip=new THREE.Vector3(),rot=new THREE.Quaternion(),size=new THREE.Vector3();
  useFrame(({clock},delta)=>{
    const bm=balloonMesh.current,tm=threadMesh.current,cm=cordMesh.current;if(!bm||!tm||!cm)return;
    const t=clock.elapsedTime;
    BALLOONS.forEach((spec,i)=>{
      const body=bodies[i].current,o=objects.current[i];
      // A light, shifting breeze; buoyancy keeps each string taut.
      if(body&&!reducedMotion){const mass=body.mass(),k=mass*Math.min(delta,.05);
        body.applyImpulse({x:k*.55*Math.sin(t*.53+spec.bunch*1.7+i*.31),y:0,z:k*.4*Math.cos(t*.41+spec.bunch*.9+i*.57)},true);}
      tip.set(spec.x,spec.y,spec.z);if(o)tip.copy(o.position);
      anchorPoint(spec,base);
      dir.copy(tip).sub(base);const len=dir.length();dir.divideScalar(len||1);
      rot.setFromUnitVectors(up,dir);
      bm.setMatrixAt(i,m4.compose(tip,rot,size.set(spec.s,spec.s,spec.s)));
      const knot=w.copy(tip).addScaledVector(dir,-spec.s*1.22);
      cm.setMatrixAt(i,m4.compose(v.copy(knot).addScaledVector(dir,-.016),rot,one));
      tm.setMatrixAt(i,m4.compose(base,rot,size.set(1,Math.max(.01,knot.distanceTo(base)),1)));
    });
    for(const mesh of [bm,tm,cm]){mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();}
  },-.7);
  return <>
    {BUNCHES.map((b,i)=>b.gift===undefined&&<RigidBody key={i} ref={stakes[i]} type="fixed" colliders={false} position={[b.x,groundAt(b.x,b.z)+.05,b.z]}/>)}
    {BALLOONS.map((spec,i)=><RigidBody key={i} ref={bodies[i]} colliders={false} position={[spec.x,spec.y,spec.z]} gravityScale={-.14} linearDamping={1.4} lockRotations canSleep={false}>
      <BallCollider args={[spec.s*1.02]} density={.6} restitution={.45} friction={.2}/>
      <group ref={g=>{objects.current[i]=g?.parent??null;}}/>
    </RigidBody>)}
    {BALLOONS.map((spec,i)=>{const g=BUNCHES[spec.bunch].gift;return <Tether key={i} anchor={g===undefined?stakes[spec.bunch]:gifts[g]} balloon={bodies[i]} spec={spec} gift={g===undefined?undefined:GIFTS[g]}/>;})}
    <instancedMesh ref={balloonMesh} args={[geo.balloon,undefined,BALLOONS.length]} castShadow frustumCulled={false}><meshStandardMaterial color="#fff" metalness={.22} roughness={.26}/></instancedMesh>
    <instancedMesh ref={threadMesh} args={[geo.thread,undefined,BALLOONS.length]} frustumCulled={false}><meshStandardMaterial color={gold}/></instancedMesh>
    <instancedMesh ref={cordMesh} args={[geo.cord,undefined,BALLOONS.length]} frustumCulled={false}><meshStandardMaterial color="#fff"/></instancedMesh>
  </>;
}

// Both players are solid, moving capsules: they push loose props aside.
function Bodies({groups}:{groups:MutableRefObject<Partial<Record<Role,THREE.Group>>>}){
  const refs=useMemo(()=>({Sanath:createRef<RapierRigidBody>(),Shutrappan:createRef<RapierRigidBody>()}) as Record<Role,RefObject<RapierRigidBody|null>>,[]);
  useFrame(()=>{
    for(const r of ROLES){const body=refs[r].current,g=groups.current[r];if(!body)continue;
      const next=g?{x:g.position.x,y:g.position.y,z:g.position.z}:{x:0,y:-40,z:0},now=body.translation();
      // A network resync or seat change jumps the body: move it without
      // sweeping through (and launching) whatever lies between.
      if(Math.hypot(next.x-now.x,next.y-now.y,next.z-now.z)>.5)body.setTranslation(next,true);
      else body.setNextKinematicTranslation(next);}
  },-.9);
  return <>{ROLES.map(r=><RigidBody key={r} ref={refs[r]} type="kinematicPosition" colliders={false} position={[0,-40,0]} userData={{role:r}}>
    <CapsuleCollider args={[.42,.25]} position={[0,.72,0]} friction={0}/>
  </RigidBody>)}</>;
}

const Fixed=memo(function Fixed(){
  return <RigidBody type="fixed" colliders={false}>
    <CuboidCollider args={[60,.1,60]} position={[0,-.126,0]} friction={.9}/>
    <CylinderCollider args={[.019,4.65]} position={[0,-.007,0]} friction={.9}/>
    {/* The draped table, chairs, letter table, bench and the signs. */}
    <CylinderCollider args={[.5,1.42]} position={[0,.5,0]}/>
    {[-1,1].map(s=><CuboidCollider key={s} args={[.3,.5,.3]} position={[s*2.35,.5,-.5]} rotation={[0,s*.8,0]}/>)}
    <CylinderCollider args={[.46,.62]} position={[6,.46,0]}/>
    <CuboidCollider args={[1.35,.5,.42]} position={[0,.5,-12]}/>
    {BIRTHDAY_STOPS.filter(s=>s.zone!=='gifts').map(({zone,at:[x,,z]})=><CylinderCollider key={zone} args={[1,.5]} position={[x,1,z]}/>)}
    {TREE_POSITIONS.map(([x,,z],i)=><CylinderCollider key={i} args={[1.5,.3]} position={[x,1.5,z]}/>)}
    {/* Garden edges keep anything kicked from leaving the lawn. */}
    <CuboidCollider args={[.2,1,15]} position={[-16.2,1,0]}/><CuboidCollider args={[.2,1,15]} position={[16.2,1,0]}/>
    <CuboidCollider args={[17,1,.2]} position={[0,1,-13.8]}/><CuboidCollider args={[17,1,.2]} position={[0,1,13.8]}/>
  </RigidBody>;
});

// The last player whose body touched a prop shares its pose; the other
// browser eases its copy there, so both gardens show the same scene.
function PropSync({bodies,sync,socket}:{bodies:RefObject<RapierRigidBody|null>[];sync:MutableRefObject<Sync>;socket?:Socket|null}){
  const lastSend=useRef(0),wasAwake=useRef<boolean[]>([]);
  useEffect(()=>{
    if(!socket)return;
    const receive=(poses:PropPose[])=>{
      const now=performance.now();
      for(const {id,p,q:r} of poses){
        if(id>=GIFTS.length)continue;
        const s=sync.current;
        // A prop this player is still pushing keeps its local motion.
        if(s.owner[id]===s.role&&now-s.touched[id]<1500)continue;
        s.owner[id]=ROLES.find(x=>x!==s.role)??null;
        s.remote.set(id,{p:new THREE.Vector3(...p),q:new THREE.Quaternion(...r),at:now});
      }
    };
    socket.on('props',receive);
    return()=>{socket.off('props',receive);};
  },[socket,sync]);
  useFrame((_,delta)=>{
    const s=sync.current,now=performance.now();
    s.remote.forEach((target,id)=>{
      const body=bodies[id].current;if(!body)return;
      const p=body.translation(),r=body.rotation();
      v.set(p.x,p.y,p.z);q.set(r.x,r.y,r.z,r.w);
      const ease=v.distanceTo(target.p)>1.5?1:1-Math.exp(-delta*9);
      v.lerp(target.p,ease);q.slerp(target.q,ease);
      body.setTranslation(v,true);body.setRotation(q,true);
      body.setLinvel({x:0,y:0,z:0},true);body.setAngvel({x:0,y:0,z:0},true);
      if(now-target.at>900&&v.distanceTo(target.p)<.003){s.remote.delete(id);body.sleep();}
    });
    if(!socket?.connected||!s.role||now-lastSend.current<100)return;
    const out:PropPose[]=[];
    bodies.forEach((ref,id)=>{
      const body=ref.current;if(!body||s.owner[id]!==s.role)return;
      const awake=!body.isSleeping();
      // Send while it moves, plus one final resting pose.
      if(awake||wasAwake.current[id]){const p=body.translation(),r=body.rotation();
        out.push({id,p:[+p.x.toFixed(4),+p.y.toFixed(4),+p.z.toFixed(4)],q:[+r.x.toFixed(5),+r.y.toFixed(5),+r.z.toFixed(5),+r.w.toFixed(5)]});}
      wasAwake.current[id]=awake;
    });
    if(out.length){socket.emit('props',out);lastSend.current=now;}
  },-.75);
  return null;
}

export default function PhysicsWorld({groups,socket,role,reducedMotion}:{groups:MutableRefObject<Partial<Record<Role,THREE.Group>>>;socket?:Socket|null;role:Role|null;reducedMotion:boolean}){
  const gifts=useMemo(()=>GIFTS.map(()=>createRef<RapierRigidBody>()),[]);
  const giftObjects=useRef<(THREE.Object3D|null)[]>([]);
  const sync=useRef<Sync>({role,owner:GIFTS.map(()=>null),touched:GIFTS.map(()=>0),remote:new Map()});
  sync.current.role=role;
  return <Physics gravity={[0,-9.81,0]} timeStep={1/60} interpolate updatePriority={-.8}>
    <Fixed/>
    <Bodies groups={groups}/>
    <Gifts bodies={gifts} objects={giftObjects} sync={sync}/>
    <Balloons gifts={gifts} giftObjects={giftObjects} reducedMotion={reducedMotion}/>
    <PropSync bodies={gifts} sync={sync} socket={socket}/>
  </Physics>;
}
