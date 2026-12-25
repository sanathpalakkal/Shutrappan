import { Suspense, lazy, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { Border, Drapery, PathLight } from './GardenDetails';
import { BirthdayDecor, BIRTHDAY_STOPS } from './BirthdayDecor';
import { CENTER, step } from './CakeMotion';
import { BirthdayCake } from './BirthdayCake';
import { BirthdayFireworks, BirthdaySky } from './BirthdaySky';
import { GardenPhoto } from './GardenPhoto';
import { GardenReflections } from './Materials';
import { Furniture } from './Furniture';
import { LunchTable } from './Lunch';
import { Stargazing } from './Stargazing';
import { Orchard } from './Orchard';
import { Avatar } from './Avatar';
import { useSurfaceTexture } from './SceneFinish';
import { Bench, CakeTable, Inscription, Lantern, LetterTable, MemoryWalk, Paths, Planting, StringLights, Trees, TREE_POSITIONS, seeded } from './SceneObjects';
import type { NearProp } from './PhysicsWorld';
import type { Socket } from 'socket.io-client';
import { LUNCH } from '../../shared/lunch';
import { NIGHT, REST } from '../../shared/rest';
import { BENCH, CAKE, LETTER, MEMORY_POINTS, ROLES, distance, type Animation, type Player, type Quality, type Role, type Vec3, type WorldState } from '../../shared/types';

export interface GardenProps {
  world: WorldState | null; role: Role | null; entered: boolean; quality: Quality; reducedMotion: boolean;
  input: React.MutableRefObject<{x:number;y:number}>;
  controlsEnabled?: boolean;
  birthday?:boolean;
  onPhoto?:(dataUrl:string)=>void;
  onMove: (position:Vec3,rotation:number,animation:'walk'|'idle') => void;
  onInteract: () => void;
  onNear: (zone:'cake'|'bench'|'lunch'|'rest'|'letter'|'memory'|'gifts'|'gallery'|'reasons'|null,memoryIndex?:number) => void;
  onReady?: () => void;
  socket?: Socket | null;
  onPlay?: () => void;
  onNearProp?: (prop:NearProp|null) => void;
  onTapProp?: (prop:NearProp,close:boolean) => void;
}
const PhysicsWorld = lazy(() => import('./PhysicsWorld'));
const tmpVec = new THREE.Vector3(), cameraDestination = new THREE.Vector3(), targetDestination = new THREE.Vector3();
const point = new THREE.Vector3();
const nextPosition = new THREE.Vector3();
const duskFog = new THREE.Color('#9e8276'), nightFog = new THREE.Color('#263444');
const OBSTACLES: [number,number,number][] = [[0,0,1.48],[6,0,.69],...TREE_POSITIONS.map(p=>[p[0],p[2],.55] as [number,number,number]),[-2.35,-.5,.4],[2.35,-.5,.4]];
// The birthday tablecloth flares to about 1.40 m and hangs to hand height. With
// the walking margin of .2, bodies stay 1.82 m from its centre, so a hand held
// out at her side clears the drape.
const BIRTHDAY_OBSTACLES:[number,number,number][]=[[0,0,1.62],[LUNCH[0],LUNCH[2],.95],...OBSTACLES.slice(1),...BIRTHDAY_STOPS.map(({at:[x,,z]})=>[x,z,.86] as [number,number,number])];
// Loose gifts are physical bodies now (PhysicsWorld): walking into one nudges it.
const angularLerp = (a:number,b:number,t:number) => a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;

const Ground = memo(function Ground({birthday}:{birthday?:boolean}){
  const grass=useSurfaceTexture(birthday?'meadow':'grass');
  return <mesh rotation={[-Math.PI/2,0,0]} position={[0,-.035,birthday?14:0]} receiveShadow><planeGeometry args={[110,birthday?57:29]}/><meshStandardMaterial color={birthday?"#345443":"#626e4e"} map={grass} bumpMap={grass} bumpScale={birthday?.041:.024} roughness={1}/></mesh>;
});

function Twilight({ night, reducedMotion }: {night: React.MutableRefObject<number>;reducedMotion:boolean}) {
  const mat=useRef<THREE.ShaderMaterial>(null);
  const uniforms=useMemo(()=>({uNight:{value:0}}),[]);
  useFrame(()=>{if(mat.current)mat.current.uniforms.uNight.value=night.current;});
  const stars=useMemo(()=>{const p=[];for(let i=0;i<900;i++){const a=seeded(i*5)*Math.PI*2, y=.12+seeded(i*5+1)*.87,r=Math.sqrt(1-y*y);p.push(Math.cos(a)*r*95,y*95,Math.sin(a)*r*95);}return new Float32Array(p);},[]);
  const starMaterial=useRef<THREE.PointsMaterial>(null);
  useFrame(({clock})=>{if(starMaterial.current)starMaterial.current.opacity=.1+night.current*.78+(reducedMotion?0:Math.sin(clock.elapsedTime*.35)*.025);});
  return <><mesh><sphereGeometry args={[140,32,20]}/><shaderMaterial ref={mat} uniforms={uniforms} side={THREE.BackSide} depthWrite={false} vertexShader={`varying vec3 vPosition; void main(){vPosition=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`} fragmentShader={`varying vec3 vPosition; uniform float uNight; void main(){vec3 p=normalize(vPosition); float h=clamp(p.y,0.,1.); vec3 dusk=mix(vec3(.57,.39,.34),vec3(.17,.21,.28),smoothstep(0.,.55,h)); vec3 night=mix(vec3(.20,.22,.31),vec3(.035,.065,.13),smoothstep(0.,.65,h)); vec3 col=mix(dusk,night,uNight); float sun=pow(max(0.,dot(p,normalize(vec3(-.8,.12,-1.)))),110.); col+=vec3(.46,.23,.105)*sun*(1.-uNight); gl_FragColor=vec4(col,1.);}`}/></mesh><points><bufferGeometry><bufferAttribute attach="attributes-position" args={[stars,3]}/></bufferGeometry><pointsMaterial ref={starMaterial} color="#ffeaca" size={.10} sizeAttenuation transparent opacity={.25} depthWrite={false}/></points><mesh position={[-53,9,-70]}><sphereGeometry args={[3.1,32,24]}/><meshBasicMaterial color="#edc291" transparent opacity={.8}/></mesh><mesh position={[43,48,-70]}><sphereGeometry args={[1.65,24,24]}/><meshBasicMaterial color="#e6e0c8"/></mesh></>;
}

const Lake = memo(function Lake({ reducedMotion }: { reducedMotion:boolean }) {
  const material=useRef<THREE.ShaderMaterial>(null);
  const uniforms=useMemo(()=>({uTime:{value:0}}),[]);
  useFrame(({clock})=>{if(material.current&&!reducedMotion)material.current.uniforms.uTime.value=clock.elapsedTime;});
  return <group><mesh position={[0,-.075,-34]} rotation={[-Math.PI/2,0,0]}><planeGeometry args={[110,39.5,1,1]}/><shaderMaterial ref={material} uniforms={uniforms} vertexShader={`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`} fragmentShader={`varying vec2 vUv;uniform float uTime;void main(){float wave=sin(vUv.y*130.+sin(vUv.x*27.+uTime*.12)*1.4+uTime*.25)*.5+.5;float small=sin(vUv.y*213.+vUv.x*16.+uTime*.3)*.5+.5;float ray=exp(-pow((vUv.x-.28)*9.,2.))*pow(wave,14.)*(.35+.65*small);vec3 col=mix(vec3(.16,.23,.25),vec3(.27,.29,.31),vUv.y);col+=vec3(.075,.047,.018)*ray;col+=vec3(.006,.008,.009)*wave;gl_FragColor=vec4(col,1.);}`}/></mesh>{Array.from({length:17},(_,i)=><mesh key={i} position={[-55+i*7,-1,-55-seeded(i)*8]} scale={[8+seeded(i+3)*8,4+seeded(i)*5,6]}><sphereGeometry args={[1,16,10]}/><meshStandardMaterial color={i%2?'#333f42':'#3e4848'} roughness={1}/></mesh>)}</group>;
});

function Atmosphere({ quality, reducedMotion, world, serverTime, birthday }: {birthday?:boolean;quality:Quality;reducedMotion:boolean;world:WorldState|null;serverTime:React.MutableRefObject<number>}) {
  const count=quality==='low'?30:90;
  const ref=useRef<THREE.Points>(null), petals=useRef<THREE.InstancedMesh>(null), fireworks=useRef<THREE.Points>(null);
  const fireGeometry=useMemo(()=>new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(new Float32Array(3*150),3)),[]);
  const positions=useMemo(()=>new Float32Array(Array.from({length:count*3},(_,i)=>i%3===1?.6+seeded(i)*3:(seeded(i)-.5)*25)),[count]);
  const petalGeometry=useMemo(()=>birthday?new THREE.BoxGeometry(2,1,2):new THREE.SphereGeometry(1,5,3),[birthday]);
  useEffect(()=>{if(birthday&&petals.current)for(let i=0;i<160;i++)petals.current.setColorAt(i,new THREE.Color(['#ff73bc','#fff199','#af93ff','#ffe6ca'][i%4]));},[birthday]);
  useEffect(()=>()=>{fireGeometry.dispose();petalGeometry.dispose();},[fireGeometry,petalGeometry]);
  const o=useMemo(()=>new THREE.Object3D(),[]);
  useFrame(({clock})=>{
    const t=reducedMotion?0:clock.elapsedTime;
    if(ref.current) ref.current.rotation.y=Math.sin(t*.045)*.1;
    const age=world?.ceremony.startAt?(serverTime.current-world.ceremony.startAt)/1000-(birthday?8.85:4.5):-100;
    if(petals.current){petals.current.visible=age>0&&age<14&&!reducedMotion; if(petals.current.visible)for(let i=0;i<160;i++){const speed=.28+seeded(i)*.23, x=(seeded(i*4)-.5)*9+Math.sin(age*.4+i)*.5, y=6-(age*speed+seeded(i*4+1)*5)%6,z=(seeded(i*4+2)-.5)*8;o.position.set(x,y,z);o.rotation.set(age+i,age*.6+i,i);if(birthday)o.scale.set(.015,.002,.032);else o.scale.set(.04,.008,.075);o.updateMatrix();petals.current.setMatrixAt(i,o.matrix);} petals.current.instanceMatrix.needsUpdate=true;}
    if(fireworks.current&&!birthday){const surpriseAge=world?.surpriseAt?(serverTime.current-world.surpriseAt)/1000:-100;const eventAge=surpriseAge>=0?surpriseAge:age;fireworks.current.visible=eventAge>=0&&eventAge<20&&!reducedMotion;if(fireworks.current.visible){const attr=fireGeometry.attributes.position;for(let i=0;i<150;i++){const cluster=Math.floor(i/50),age=(eventAge+cluster*1.7)%6,a=seeded(i*3)*Math.PI*2,b=seeded(i*3+1)*Math.PI,r=Math.min(age*2.2,7),x=Math.sin(b)*Math.cos(a)*r,y=Math.cos(b)*r-age*age*.15;attr.setXYZ(i,(cluster-1)*15+x,11+y,-35+Math.sin(b)*Math.sin(a)*r);}attr.needsUpdate=true;}}
  });
  return <><points ref={ref}><bufferGeometry><bufferAttribute attach="attributes-position" args={[positions,3]}/></bufferGeometry><pointsMaterial color="#e6c98e" size={.035} transparent opacity={.58} depthWrite={false}/></points><instancedMesh ref={petals} args={[petalGeometry,undefined,160]} frustumCulled={false} visible={false}>{birthday?<meshBasicMaterial color="#fff" toneMapped={false} side={THREE.DoubleSide}/>:<meshStandardMaterial color="#e2b1aa" side={THREE.DoubleSide} roughness={.8}/>}</instancedMesh><points ref={fireworks} geometry={fireGeometry} visible={false} frustumCulled={false}><pointsMaterial color="#f3d3a2" size={.085} transparent opacity={.74} depthWrite={false}/></points></>;
}

const Arch = memo(function Arch() {
  return <group position={[0,0,-3.25]}><mesh position={[0,2.15,0]} rotation={[0,0,0]} castShadow><torusGeometry args={[2.6,.035,7,80,Math.PI]}/><meshStandardMaterial color="#b29c76" metalness={.7} roughness={.35}/></mesh>{[-2.6,2.6].map(x=><mesh key={x} position={[x,1.075,0]} castShadow><cylinderGeometry args={[.035,.04,2.15,8]}/><meshStandardMaterial color="#b29c76" metalness={.7}/></mesh>)}<Inscription text="Sanath & Shutrappan" position={[0,3.35,.02]} width={3.3} size={86}/><Inscription text="a little closer, always" position={[0,2.98,.02]} width={2.0} size={72}/>{Array.from({length:21},(_,i)=><mesh key={i} position={[Math.cos(i*.08+1.3)*2.6,2.15+Math.sin(i*.08+1.3)*2.6,.02]} scale={[.16,.12,.13]}><icosahedronGeometry args={[1,1]}/><meshStandardMaterial color={i%3?'#657057':'#d5bbab'} roughness={.9}/></mesh>)}</group>;
});

function byCandles(world:WorldState|null) {
  return !!world && (world.ceremony.phase==='lit'||world.ceremony.phase==='blown') &&
    !world.interaction && ROLES.every(r=>{
      const p=world.players[r];
      return p.online&&p.animation==='idle'&&distance(p.position,CAKE)<3.5;
    });
}

// Two bodies never overlap while walking: about a shoulder's width apart.
const PERSONAL_SPACE=.52;
// Paired moments (sharing cake, hugging, dancing) move away from the table
// so arms, plates and twirls keep clear of the cloth.
function pairCenter(world:WorldState,birthday:boolean,clearance:number){
  const a=world.players.Sanath.position,b=world.players.Shutrappan.position;
  let x=(a[0]+b[0])/2,z=(a[2]+b[2])/2;
  const d=Math.hypot(x,z);
  if(birthday&&d<clearance){
    if(d<.001){x=0;z=clearance;}else{x*=clearance/d;z*=clearance/d;}
  }
  return {x,z};
}
const PAIR_CLEARANCE={hug:1.95,dance:2.15} as const;
// Sharing cake happens at the front edge of the table, by the slice they cut:
// the feeder (left, facing right) can reach the stand, both bodies clear the drape.
const FEED_Z=1.66,FEED_GAP=.36;

function WalkAndCamera(props: GardenProps & { serverTime:React.MutableRefObject<number>; time:React.MutableRefObject<number>; groups:React.MutableRefObject<Partial<Record<Role,THREE.Group>>>; onWalking:(role:Role,moving:boolean)=>void }) {
  const { camera, gl } = useThree();
  const latest=useRef(props);latest.current=props;
  const keys=useRef(new Set<string>()), orbit=useRef({yaw:props.birthday?0:.37,pitch:props.birthday?.19:.43,distance:6.5,dragging:false,x:0,y:0});
  const velocity=useRef(new THREE.Vector3()),localPosition=useRef(new THREE.Vector3()), lastRole=useRef<Role|null>(null), previousLocked=useRef(false);
  const target=useRef(new THREE.Vector3(0,1,-2));
  const lastPublish=useRef(0),lastNear=useRef(0),lastMoving=useRef(false),initialized=useRef(false);
  const walkingByRole=useRef<Record<Role,boolean>>({Sanath:false,Shutrappan:false});
  const walkingUntil=useRef<Record<Role,number>>({Sanath:0,Shutrappan:0});
  const wasEntered=useRef(false);
  const wasEating=useRef(false),risingUntil=useRef(0);
  // Settling into the grass and getting up are slower than a step.
  const settling=useRef<Record<Role,number>>({Sanath:0,Shutrappan:0});
  const onMoveRef=useRef(props.onMove);onMoveRef.current=props.onMove;
  const onInteractRef=useRef(props.onInteract);onInteractRef.current=props.onInteract;
  useEffect(()=>{
    const activeInput=()=>{const el=document.activeElement;return el instanceof HTMLInputElement||el instanceof HTMLTextAreaElement||el?.getAttribute('contenteditable')==='true';};
    const keydown=(e:KeyboardEvent)=>{if(activeInput()||!latest.current.entered||latest.current.controlsEnabled===false)return;if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','KeyE',...(latest.current.birthday?['KeyF']:[])].includes(e.code)){if(e.code==='KeyE'){if(!e.repeat)onInteractRef.current();}else if(e.code==='KeyF'){if(!e.repeat)latest.current.onPlay?.();}else keys.current.add(e.code);e.preventDefault();}};
    const keyup=(e:KeyboardEvent)=>keys.current.delete(e.code);const blur=()=>{keys.current.clear();orbit.current.dragging=false;};
    const down=(e:PointerEvent)=>{if(latest.current.controlsEnabled===false)return;orbit.current.dragging=true;orbit.current.x=e.clientX;orbit.current.y=e.clientY;gl.domElement.setPointerCapture(e.pointerId);};
    const move=(e:PointerEvent)=>{if(!orbit.current.dragging||!latest.current.entered)return;orbit.current.yaw-=(e.clientX-orbit.current.x)*.005;orbit.current.pitch=THREE.MathUtils.clamp(orbit.current.pitch+(e.clientY-orbit.current.y)*.004,.17,.98);orbit.current.x=e.clientX;orbit.current.y=e.clientY;};
    const up=()=>{orbit.current.dragging=false;};const wheel=(e:WheelEvent)=>{if(!latest.current.entered||latest.current.controlsEnabled===false)return;orbit.current.distance=THREE.MathUtils.clamp(orbit.current.distance+e.deltaY*.007,3,10);e.preventDefault();};
    window.addEventListener('keydown',keydown);window.addEventListener('keyup',keyup);window.addEventListener('blur',blur);gl.domElement.addEventListener('pointerdown',down);gl.domElement.addEventListener('pointermove',move);gl.domElement.addEventListener('pointerup',up);gl.domElement.addEventListener('pointercancel',up);gl.domElement.addEventListener('wheel',wheel,{passive:false});
    return()=>{window.removeEventListener('keydown',keydown);window.removeEventListener('keyup',keyup);window.removeEventListener('blur',blur);gl.domElement.removeEventListener('pointerdown',down);gl.domElement.removeEventListener('pointermove',move);gl.domElement.removeEventListener('pointerup',up);gl.domElement.removeEventListener('pointercancel',up);gl.domElement.removeEventListener('wheel',wheel);};
  },[gl]);
  useEffect(()=>{if(props.controlsEnabled===false){keys.current.clear();orbit.current.dragging=false;}},[props.controlsEnabled]);
  useFrame(({clock},rawDelta)=>{
    const delta=Math.min(rawDelta,.06),{world,role,entered,serverTime}=latest.current;
    const now=serverTime.current;
    const player=role&&world?world.players[role]:null;
    const cinematic=world?.ceremony.phase==='countdown'||world?.ceremony.phase==='cut';
    const interaction=world?.interaction;
    const locked=!!cinematic||!!(interaction&&interaction.kind!=='hold')||player?.animation==='sit'||player?.animation==='eat'||player?.animation==='rest'||(interaction?.kind==='hold'&&interaction.from!==role);
    if(role&&player&&(lastRole.current!==role||!initialized.current||entered&&!wasEntered.current)){localPosition.current.fromArray(player.position);lastRole.current=role;initialized.current=true;}
    wasEntered.current=entered;
    if(player&&locked)localPosition.current.lerp(tmpVec.fromArray(player.position),1-Math.exp(-delta*6));
    else if(player&&(previousLocked.current||distance([localPosition.current.x,0,localPosition.current.z],player.position)>1.45))localPosition.current.fromArray(player.position);
    previousLocked.current=locked;
    // Step away from the chair instead of jumping beside it.
    if(wasEating.current&&player?.animation!=='eat')risingUntil.current=clock.elapsedTime+.6;
    wasEating.current=player?.animation==='eat';
    if(world)for(const r of ROLES)if(world.players[r].animation==='rest')settling.current[r]=clock.elapsedTime+1.1;
    let moving=false;
    if(locked||!entered)velocity.current.set(0,0,0);
    if(role&&player?.online&&entered&&!locked&&props.controlsEnabled!==false){
      const k=keys.current;let x=(k.has('KeyD')||k.has('ArrowRight')?1:0)-(k.has('KeyA')||k.has('ArrowLeft')?1:0)+props.input.current.x;
      let z=(k.has('KeyS')||k.has('ArrowDown')?1:0)-(k.has('KeyW')||k.has('ArrowUp')?1:0)+props.input.current.y;
      const length=Math.hypot(x,z),steering=length>.1;
      // Bodies have weight: speed builds over a few steps and eases out on release.
      if(steering){x/=Math.max(1,length);z/=Math.max(1,length);}else{x=0;z=0;}
      const a=orbit.current.yaw,dx=x*Math.cos(a)+z*Math.sin(a),dz=-x*Math.sin(a)+z*Math.cos(a);
      const speed=interaction?.kind==='hold'?1.7:k.has('ShiftLeft')||k.has('ShiftRight')?3.8:2.65;
      velocity.current.lerp(tmpVec.set(dx*speed,0,dz*speed),1-Math.exp(-delta*(steering?9:13)));
      if(!steering&&velocity.current.lengthSq()<.0025)velocity.current.set(0,0,0);
      moving=steering||velocity.current.lengthSq()>.0025;
      if(moving){const next=nextPosition.copy(localPosition.current).addScaledVector(velocity.current,delta);
        next.x=THREE.MathUtils.clamp(next.x,-15.8,15.8);next.z=THREE.MathUtils.clamp(next.z,-13.35,13.4);
        for(const [ox,oz,r]of props.birthday?BIRTHDAY_OBSTACLES:OBSTACLES){const d=Math.hypot(next.x-ox,next.z-oz);if(d<r+.2){const aa=Math.atan2(next.z-oz,next.x-ox);next.x=ox+Math.cos(aa)*(r+.2);next.z=oz+Math.sin(aa)*(r+.2);}}
        // Slide around the partner instead of walking through them.
        const partnerRole=ROLES.find(r=>r!==role)!,other=props.groups.current[partnerRole];
        if(other&&world?.players[partnerRole].online&&!interaction){
          const ox=next.x-other.position.x,oz=next.z-other.position.z,d=Math.hypot(ox,oz);
          if(d<PERSONAL_SPACE){const aa=d>.0001?Math.atan2(oz,ox):Math.atan2(dz,dx)+Math.PI;next.x=other.position.x+Math.cos(aa)*PERSONAL_SPACE;next.z=other.position.z+Math.sin(aa)*PERSONAL_SPACE;}
        }
        // A blocked step loses its speed instead of grinding into the obstacle.
        if(delta>0)velocity.current.set((next.x-localPosition.current.x)/delta,0,(next.z-localPosition.current.z)/delta);
        localPosition.current.copy(next);const group=props.groups.current[role];if(group&&steering)group.rotation.y=angularLerp(group.rotation.y,Math.atan2(dx,dz),1-Math.exp(-delta*13));
      }
    }
    if(role&&player?.online&&entered&&!locked&&(moving!==lastMoving.current||(moving&&clock.elapsedTime-lastPublish.current>.055))){const group=props.groups.current[role];onMoveRef.current([localPosition.current.x,0,localPosition.current.z],group?.rotation.y??player.rotation,moving?'walk':'idle');lastPublish.current=clock.elapsedTime;}
    lastMoving.current=moving;
    const wishing=props.birthday&&!moving&&byCandles(world);
    for(const r of ROLES){const g=props.groups.current[r],p=world?.players[r];if(!g||!p)continue;const oldX=g.position.x,oldZ=g.position.z;
      if(wishing){
        const side=r==='Sanath'?-1:1;
        const ease=props.reducedMotion?1:1-Math.exp(-delta*5);
        g.position.lerp(tmpVec.set(.378*side,0,1.51),ease);
        g.rotation.y=angularLerp(g.rotation.y,Math.PI+side*.27,ease);
      }else if(r===role&&!locked){if(clock.elapsedTime<Math.max(risingUntil.current,settling.current[r]))g.position.lerp(localPosition.current,1-Math.exp(-delta*(clock.elapsedTime<settling.current[r]?4:10)));else g.position.copy(localPosition.current);}else if(interaction?.kind!=='dance'||props.reducedMotion){tmpVec.fromArray(p.position);
        // Sharing cake brings them a step closer than the server's spacing;
        // both paired moments keep clear of the table.
        let facing=p.rotation;
        if(props.birthday&&world&&interaction?.kind==='hug'){
          const c=pairCenter(world,true,PAIR_CLEARANCE.hug);
          // A hug is chest to chest, offset a little so the heads pass side by side.
          const side=r==='Sanath'?-1:1;
          tmpVec.set(c.x+side*.17,0,c.z+side*.075);
        }
        if(props.birthday&&interaction?.kind==='feed'){
          const side=r===interaction.from?-1:1;
          tmpVec.set(side*FEED_GAP,0,FEED_Z);facing=-side*Math.PI/2;
        }
        g.position.lerp(tmpVec,1-Math.exp(-delta*(clock.elapsedTime<settling.current[r]?4:10)));g.rotation.y=angularLerp(g.rotation.y,facing,1-Math.exp(-delta*9));}
      if(props.birthday&&p.animation==='sit')g.position.z=-12.08;
      if(props.birthday&&cinematic&&world?.ceremony.startAt){
        const age=(now-world.ceremony.startAt)/1000;
        // Step shoulder to shoulder for the shared grip, then return to the saved spots.
        const f=1-step(age,10.72,11);
        g.position.lerp(tmpVec.set(r==='Sanath'?-.35:.35,0,1.485),f);
      }
      if(interaction?.kind==='dance'&&world&&!props.reducedMotion){
        const progress=THREE.MathUtils.clamp((now-interaction.startAt)/14000,0,1);
        const angle=Math.PI*2*progress-.2*Math.sin(progress*Math.PI*4);
        const c=pairCenter(world,!!props.birthday,PAIR_CLEARANCE.dance),mid=c.x;
        const side=r==='Sanath'?-1:1;
        const offset=.27*side; // closed dance hold
        g.position.x=THREE.MathUtils.lerp(g.position.x,mid+Math.cos(angle)*offset,1-Math.exp(-delta*12));
        g.position.z=THREE.MathUtils.lerp(g.position.z,c.z-Math.sin(angle)*offset,1-Math.exp(-delta*12));
        g.rotation.y=angularLerp(g.rotation.y,p.rotation+angle,1-Math.exp(-delta*12));
      }
      if(Math.hypot(g.position.x-oldX,g.position.z-oldZ)>.001)walkingUntil.current[r]=clock.elapsedTime+.13;
      const traveling=props.birthday&&cinematic?false:r===role&&!locked?moving:p.animation==='walk'||p.animation==='hold'&&clock.elapsedTime<walkingUntil.current[r];
      if(traveling!==walkingByRole.current[r]){walkingByRole.current[r]=traveling;props.onWalking(r,traveling);}
    }
    if(role&&player&&entered&&clock.elapsedTime-lastNear.current>.25){const p:Vec3=[localPosition.current.x,0,localPosition.current.z];let zone:Parameters<GardenProps['onNear']>[0]=null,index:number|undefined;
      if(props.birthday)zone=BIRTHDAY_STOPS.find(s=>distance(s.at,p)<2.2)?.zone??null;
      if(zone){}else if(distance(p,CAKE)<(props.birthday?3.45:3.2))zone='cake';else if(distance(p,BENCH)<2.7)zone='bench';else if(distance(p,LETTER)<1.9)zone='letter';else if(props.birthday&&distance(p,LUNCH)<2.4)zone='lunch';else if(props.birthday&&distance(p,REST)<2.6)zone='rest';else if(!props.birthday){index=MEMORY_POINTS.findIndex(m=>distance(p,m)<1.8);if(index>=0)zone='memory';else index=undefined;}props.onNear(zone,index);lastNear.current=clock.elapsedTime;}
    if(!entered||!role||!player){const a=props.reducedMotion?.46:.46+Math.sin(clock.elapsedTime*.035)*.025;cameraDestination.set(Math.sin(a)*11.8,5.7,Math.cos(a)*11.8);targetDestination.set(0,1.3,-1.5);}
    else if(props.birthday&&player.animation==='sit'){
      const age=world?.surpriseAt?(now-world.surpriseAt)/1000:0;
      const drift=props.reducedMotion?0:Math.sin(Math.min(42,age)*.14);
      cameraDestination.set(.29*drift,1.58,-6.65);
      targetDestination.set(0,1.68,-18);
    }
    else if(player.animation==='eat'){
      // Both seats and the whole table, also on a narrow phone screen.
      const back=Math.max(1,1.34*gl.domElement.height/gl.domElement.width);
      targetDestination.set(LUNCH[0],1.03-.12*(back-1),LUNCH[2]);
      cameraDestination.copy(targetDestination).add(tmpVec.set(.22,.72*back,2.35*back));
    }
    else if(player.animation==='rest'){
      // Looking down on the two of them in the grass, then up to the stars once they say good night.
      const back=Math.max(1,.76*gl.domElement.height/gl.domElement.width);
      const said=world?.goodnight?.[role],tilt=said?step((now-said)/1000,...NIGHT.tilt):0;
      // On a tall screen, leave room above their heads for the song.
      targetDestination.set(REST[0],.15,REST[2]+(back>1&&world?.songAt?.8:.22));
      cameraDestination.copy(targetDestination).add(tmpVec.set(.05,2.35*back,-1.05*back));
      targetDestination.lerp(tmpVec.copy(cameraDestination).add(point.set(0,3.5,2.3)),tilt);
    }
    else if(wishing){
      const aspect=gl.domElement.width/gl.domElement.height;
      const back=Math.max(1,.62/aspect);
      cameraDestination.set(.09*back,1.2+.98*back,CENTER-2.3*back);
      targetDestination.set(0,1.27,CENTER+.12);
    }
    else if(props.birthday&&cinematic&&world?.ceremony.startAt){
      const age=(now-world.ceremony.startAt)/1000;
      const aspect=gl.domElement.width/gl.domElement.height;
      const blend=props.reducedMotion?.48:step(age,1.3,3.55)-step(age,8.52,10.35);
      const sweep=props.reducedMotion?0:step(age,2.95,8.75);
      const angle=THREE.MathUtils.lerp(-.08,1.31+sweep*.58,blend);
      const radius=THREE.MathUtils.lerp(2.64,1.56,blend)*Math.max(1,(.76+.45*blend)/aspect);
      targetDestination.set(0,1.27-.13*blend,1.08-.08*blend);
      cameraDestination.copy(targetDestination).add(tmpVec.set(Math.sin(angle)*radius,
        (.68+blend*(.56+.37*sweep))*Math.max(1,.6/aspect),-Math.cos(angle)*radius));
    }
    else if(props.birthday&&interaction?.kind==='feed'){
      const back=Math.max(1,.95*gl.domElement.height/gl.domElement.width);
      targetDestination.set(0,1.3,FEED_Z-.12);
      cameraDestination.copy(targetDestination).add(tmpVec.set(.37,.65,1.78*back));
    }
    else if(cinematic&&!props.reducedMotion&&world?.ceremony.startAt){const age=(now-world.ceremony.startAt)/1000;if(age<4.5){cameraDestination.set(4.4,3.1,6);targetDestination.set(0,1.05,0);}else if(age<7.5){cameraDestination.set(2.5,2.45,3.3);targetDestination.set(0,1.15,.3);}else{cameraDestination.set(-5.7,4.1,6.3);targetDestination.set(0,1.3,-.5);}}
    else if((interaction?.kind==='dance'||interaction?.kind==='hug'||interaction?.kind==='feed')&&!props.reducedMotion){const a=props.groups.current.Sanath?.position,b=props.groups.current.Shutrappan?.position;if(a&&b){targetDestination.copy(a).add(b).multiplyScalar(.5).y=1.05;cameraDestination.copy(targetDestination).add(tmpVec.set(props.birthday?1.42:3.8,1.3,3.8));}}
    else if(player.animation==='sit'){targetDestination.set(0,1,-20);cameraDestination.set(localPosition.current.x+2.3,2.9,-8);}
    else{const o=orbit.current;targetDestination.copy(localPosition.current).add(tmpVec.set(0,1.13,0));cameraDestination.copy(targetDestination).add(tmpVec.set(Math.sin(o.yaw)*Math.cos(o.pitch)*o.distance,Math.sin(o.pitch)*o.distance,Math.cos(o.yaw)*Math.cos(o.pitch)*o.distance));cameraDestination.y=Math.max(cameraDestination.y,1.2);
      if(props.birthday&&o.yaw===0&&localPosition.current.z>0) {
        const pan=THREE.MathUtils.clamp(localPosition.current.x*.54,-.92,.92)*Math.min(1,localPosition.current.z/3)*Math.min(1,gl.domElement.width/gl.domElement.height*1.4);
        cameraDestination.x-=pan;targetDestination.x-=pan;
      }
      // Keep the camera in front of solid trunks instead of passing through them.
      const direction=tmpVec.copy(cameraDestination).sub(targetDestination);const total=direction.length();direction.normalize();for(const p of TREE_POSITIONS){const to=point.set(p[0],cameraDestination.y,p[2]).sub(targetDestination);const along=to.dot(direction);if(along>0&&along<total&&to.lengthSq()-along*along<.7){cameraDestination.copy(targetDestination).addScaledVector(direction,Math.max(1.8,along-.7));}}
    }
    const shot=props.birthday&&cinematic;
    camera.position.lerp(cameraDestination,props.reducedMotion?1:1-Math.exp(-delta*(shot?6:entered?3:1.2)));
    target.current.lerp(targetDestination,props.reducedMotion?1:1-Math.exp(-delta*(shot?6:4)));
    // During transitions between the follow camera and the table, rise over
    // the centre instead of driving through the players, platter or candles.
    if(props.birthday){
      const radius=Math.hypot(camera.position.x,camera.position.z-.22);
      const clearance=1-step(radius,.7,1.89);
      camera.position.y=Math.max(camera.position.y,1.44+1.46*clearance);
    }
    camera.lookAt(target.current);
  },-1);
  return null;
}

function PlayerFigure({ player, register, children }: { player:Player; register:(role:Role,group:THREE.Group|null)=>void; children:React.ReactNode }) {
  const group=useRef<THREE.Group>(null);
  const initialPose=useRef({position:player.position,rotation:player.rotation});
  useLayoutEffect(()=>{
    const g=group.current!;
    g.position.fromArray(initialPose.current.position);
    g.rotation.y=initialPose.current.rotation;
    register(player.role,g);
    return()=>register(player.role,null);
  },[player.role,register]);
  // The frame controller owns transforms after mounting. Network snapshots are
  // targets, never React position props that would bypass interpolation.
  return <group ref={group}>{children}</group>;
}

function World(props:GardenProps) {
  const groups=useRef<Partial<Record<Role,THREE.Group>>>({}),serverTime=useRef(Date.now()), offset=useRef(0), night=useRef(.15), animationTime=useRef(0);
  const [walking,setWalking]=useState<Record<Role,boolean>>({Sanath:false,Shutrappan:false});
  useEffect(()=>{setWalking({Sanath:false,Shutrappan:false});},[props.world?.resetAt]);
  const updateWalking=useCallback((role:Role,moving:boolean)=>setWalking(previous=>({...previous,[role]:moving})),[]);
  const key=props.role;
  useEffect(()=>{if(props.world)offset.current=props.world.serverNow-Date.now();},[props.world]);
  const ambient=useRef<THREE.AmbientLight>(null),sun=useRef<THREE.DirectionalLight>(null),fog=useRef<THREE.Fog>(null);
  const ready=useRef(false);const {gl}=useThree();
  useFrame(({clock})=>{
    serverTime.current=Date.now()+offset.current;
    const minutes=props.world?(serverTime.current-props.world.createdAt)/60000:0;
    night.current=props.birthday?1:THREE.MathUtils.clamp(.08+minutes/18, .08,.9);
    animationTime.current=props.world?.interaction&&(props.world.interaction.kind==='dance'||props.world.interaction.kind==='feed')?(serverTime.current-props.world.interaction.startAt)/1000:props.world?.ceremony.startAt?(serverTime.current-props.world.ceremony.startAt)/1000:clock.elapsedTime;
    if(ambient.current)ambient.current.intensity=props.birthday?.24:.72-night.current*.28;if(sun.current)sun.current.intensity=props.birthday?2.02:2.4-night.current*1.7;
    if(fog.current&&!props.birthday)fog.current.color.copy(duskFog).lerp(nightFog,night.current);
    if(!ready.current){ready.current=true;props.onReady?.();}
  },-2);
  useEffect(()=>{gl.setClearColor('#26282c');},[gl]);
  const setGroup=useCallback((role:Role,g:THREE.Group|null)=>{if(g)groups.current[role]=g;else delete groups.current[role];},[]);
  const posing=!!props.world?.photoAt && Math.abs(props.world.serverNow-props.world.photoAt)<1300;
  const ceremonyActive=props.world?.ceremony.phase==='countdown'||props.world?.ceremony.phase==='cut';
  return <>
    <fog ref={fog} attach="fog" args={props.birthday?['#534968',10,43]:['#9e8276',33,105]}/>
    {props.birthday?<BirthdaySky reducedMotion={props.reducedMotion}/>:<Twilight night={night} reducedMotion={props.reducedMotion}/>}
    {props.birthday&&<BirthdayFireworks reducedMotion={props.reducedMotion} surpriseAt={props.world?.surpriseAt} cutAt={props.world?.ceremony.startAt?props.world.ceremony.startAt+4250:null} serverTime={serverTime}/>} 
    <ambientLight ref={ambient} intensity={.7} color={props.birthday?'#ebd2fc':'#ded9ca'}/>
    <hemisphereLight args={props.birthday?['#9fbaff','#ad7575',.86]:['#a9b4cc','#78715c',1.1]}/>
    <directionalLight ref={sun} position={props.birthday?[-13,15,9]:[-18,15,-12]} color={props.birthday?'#ffca93':'#ffd5a4'} intensity={2.2} castShadow={props.quality!=='low'} shadow-mapSize-width={props.quality==='high'?2048:1024} shadow-mapSize-height={props.quality==='high'?2048:1024} shadow-camera-left={props.birthday?-12:-20} shadow-camera-right={props.birthday?12:20} shadow-camera-top={props.birthday?12:20} shadow-camera-bottom={props.birthday?-12:-20} shadow-camera-near={1} shadow-camera-far={70} shadow-bias={props.birthday?-.00016:-.0008} shadow-normalBias={props.birthday?.012:.04}/>
    <directionalLight position={props.birthday?[6,4,-10]:[12,8,15]} color={props.birthday?'#abcaff':'#a1b6d4'} intensity={props.birthday?1.78:.6}/>
    <pointLight position={props.birthday?[.25,3.85,1.45]:[0,4,2]} color="#ffdcaa" intensity={props.birthday?(ceremonyActive?6:4.8):ceremonyActive?24:17} distance={20} decay={2}/>
    {props.birthday&&props.quality!=='low'&&<GardenReflections/>}
    <Ground birthday={props.birthday}/>
    <mesh position={[0,-.4,-14.5]} scale={[55,.4,props.birthday?1.3:.8]}><sphereGeometry args={[1,28,10]}/><meshStandardMaterial color={props.birthday?"#423444":"#868876"} roughness={1}/></mesh>
    {!props.birthday&&<Lake reducedMotion={props.reducedMotion}/>}
    <Paths revealed={props.world?.ceremony.phase==='complete'} birthday={props.birthday}/>
    {props.birthday?<Orchard quality={props.quality} still={props.reducedMotion}/>:<><Trees quality={props.quality} reducedMotion={props.reducedMotion}/><Planting quality={props.quality}/></>}
    <StringLights halos={props.birthday||props.quality!=='low'}/>
    {props.birthday?<><BirthdayDecor/><Border quality={props.quality}/><PathLight/></>:<><Arch/><MemoryWalk/></>}
    <CakeTable world={props.world} serverTime={serverTime} birthdayCake={props.birthday?<><Drapery/><BirthdayCake ceremony={props.world?.ceremony} serverTime={serverTime} reducedMotion={props.reducedMotion} fed={props.world?.fed} feeding={props.world?.interaction?.kind==='feed'?props.world.interaction:null}/></>:null}/>
    {props.birthday?<><Furniture/><LunchTable seated={!!key&&props.world?.players[key].animation==='eat'} meals={props.world?.lunch} serverTime={serverTime} reducedMotion={props.reducedMotion} quality={props.quality}/><Stargazing world={props.world} role={key} serverTime={serverTime} reducedMotion={props.reducedMotion} quality={props.quality}/></>:<Bench/>}<LetterTable birthday={props.birthday}/>
    {!props.birthday&&[[-4.1,0,2.7],[4.1,0,2.7],[-3.8,0,-3],[3.8,0,-3],[-1.7,0,7],[1.7,0,7]].map((p,i)=><Lantern key={i} position={p as Vec3} light={props.quality!=='low'&&i<2}/>)}
    <Atmosphere birthday={props.birthday} quality={props.quality} reducedMotion={props.reducedMotion} world={props.world} serverTime={serverTime}/>
    {props.entered&&props.world&&ROLES.filter(r=>props.world!.players[r].online).map(r=>{const p=props.world!.players[r];let animation:Animation=p.animation;if(r===key&&walking[r]&&p.animation!=='hold')animation='walk';return <PlayerFigure key={r+props.world!.createdAt} player={p} register={setGroup}><Avatar role={r} posing={posing} birthday={props.birthday} reducedMotion={props.reducedMotion} animation={animation} moving={walking[r]} time={animationTime} mealAt={props.world!.lunch?.[r]} asleep={p.animation==='rest'&&!!props.world!.goodnight?.[r]&&props.world!.serverNow>props.world!.goodnight[r]!+2500} serverTime={serverTime} wishing={props.birthday&&byCandles(props.world)?props.world!.ceremony.phase:undefined} label={!ceremonyActive&&!(props.birthday&&byCandles(props.world))&&!props.world?.interaction&&p.animation!=='eat'&&p.animation!=='rest'&&distance(props.world!.players.Sanath.position,props.world!.players.Shutrappan.position)>1.15} holdSide={props.world?.interaction?.from===r?'right':'left'} feeding={props.world?.interaction?.from===r} piece={Math.max(0,props.world!.fed.indexOf(r))}/></PlayerFigure>;})}
    <WalkAndCamera key={props.world?.createdAt} {...props} serverTime={serverTime} time={animationTime} groups={groups} onWalking={updateWalking}/>
    {props.birthday&&<Suspense fallback={null}><PhysicsWorld groups={groups} socket={props.socket} role={props.role} reducedMotion={props.reducedMotion} popped={props.world?.popped} unwrapped={props.world?.unwrapped} round={props.world?.createdAt} active={props.entered&&props.controlsEnabled!==false} onNear={props.onNearProp} onTap={props.onTapProp}/></Suspense>}
    {props.birthday&&props.entered&&props.world&&props.onPhoto&&<GardenPhoto groups={groups} world={props.world} serverTime={serverTime} onPhoto={props.onPhoto}/>} 
  </>;
}

export default function Garden(props:GardenProps) {
  return <Canvas shadows={props.quality==='high'||(!props.birthday&&props.quality!=='low')} dpr={props.quality==='low'?[1,1]:props.quality==='medium'?[1,1.4]:[1,1.8]} camera={{position:[5.2,5.7,10.6],fov:43,near:.1,far:180}} gl={{antialias:props.quality!=='low',alpha:false,powerPreference:'high-performance',toneMapping:THREE.ACESFilmicToneMapping,toneMappingExposure:1.1}} style={{touchAction:'none'}}><Suspense fallback={null}><World {...props}/></Suspense></Canvas>;
}
