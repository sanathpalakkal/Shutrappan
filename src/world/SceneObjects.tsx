import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MEMORY_POINTS, type Quality, type WorldState } from '../../shared/types';
import { useFinish } from './Materials';
import { ContactPatches, LightHalos, SoftShadow, useSurfaceTexture } from './SceneFinish';

export function seeded(n: number) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
const temp = new THREE.Object3D();

export function Inscription({ text, width = 2, position = [0,0,0], rotation = [0,0,0], color = '#e9d8b7', size = 54 }: { text: string; width?: number; position?: [number,number,number]; rotation?: [number,number,number]; color?: string; size?: number }) {
  const texture = useMemo(() => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const ctx = c.getContext('2d')!;
    ctx.font = `italic ${size}px Georgia`; ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text,512,128,960);
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; return map;
  },[text,color,size]);
  useEffect(() => () => texture.dispose(), [texture]);
  return <mesh position={position} rotation={rotation}><planeGeometry args={[width,width/4]}/><meshBasicMaterial map={texture} transparent side={THREE.DoubleSide} depthWrite={false}/></mesh>;
}

export function Instanced({ items, geometry, color, roughness = .85, emissive, emissiveIntensity = 0, metalness=0, map, shadows=true, double=false }: { items: { p: number[]; s?: number[]; r?: number[]; color?: string }[]; geometry: THREE.BufferGeometry; color: string; roughness?: number; emissive?: string; emissiveIntensity?: number; metalness?:number; map?:THREE.Texture; shadows?:boolean; double?:boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    items.forEach((v,i) => { temp.position.set(v.p[0],v.p[1],v.p[2]); temp.scale.set(...(v.s || [1,1,1]) as [number,number,number]); temp.rotation.set(...(v.r || [0,0,0]) as [number,number,number]); temp.updateMatrix(); ref.current!.setMatrixAt(i,temp.matrix); if(v.color) ref.current!.setColorAt(i,new THREE.Color(v.color)); });
    ref.current.instanceMatrix.needsUpdate = true; if(ref.current.instanceColor) ref.current.instanceColor.needsUpdate=true; ref.current.computeBoundingSphere();
  },[items,geometry]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return <instancedMesh ref={ref} args={[geometry,undefined,items.length]} castShadow={shadows} receiveShadow={shadows}><meshStandardMaterial map={map} metalness={metalness} side={double?THREE.DoubleSide:THREE.FrontSide} color={color} roughness={roughness} emissive={emissive} emissiveIntensity={emissiveIntensity}/></instancedMesh>;
}

export const TREE_POSITIONS: [number,number,number][] = [[-13,0,8],[12,0,8],[-15,0,1],[14,0,1],[-13,0,-8],[12,0,-8],[-10,0,-15],[10,0,-16],[-19,0,-9],[19,0,-6],[-20,0,10],[20,0,11],[-3,0,15],[8,0,15]];
export const Trees = memo(function Trees({ reducedMotion, quality, birthday=false }: { birthday?:boolean; reducedMotion: boolean; quality: Quality }) {
  const crowns = useRef<THREE.Group>(null);
  const geometry = useMemo(() => new THREE.IcosahedronGeometry(1, quality === 'high' ? 2 : 1),[quality]);
  const trunks = useMemo(() => new THREE.CylinderGeometry(.13,.24,1,9),[]);
  const data = useMemo(() => {
    const foliage: { p:number[]; s:number[]; color:string }[] = [], branches: {p:number[];s:number[];r:number[]}[]=[];
    TREE_POSITIONS.forEach(([x,,z], i) => {
      const h = 4 + seeded(i+14)*2;
      branches.push({p:[x,h*.5,z],s:[1,h,1],r:[0,0,seeded(i)*.07]});
      for(let j=0;j<27;j++) { const a=j*2.399; const radius=.4+Math.sqrt(seeded(i*91+j))*1.8; const size=.65+seeded(i*31+j)*.45; foliage.push({p:[x+Math.cos(a)*radius,h+.1+seeded(i*39+j)*1.8,z+Math.sin(a)*radius],s:[size,.64+seeded(j+i*7)*.7,size*.9],color:(birthday?['#302d4a','#4d4067','#524071','#695181']:['#354837','#42533c','#4c5e40','#586547'])[Math.floor(seeded(i*20+j)*4)]}); }
      for(let j=0;j<3;j++) branches.push({p:[x+Math.cos(j*2.1)*.35,h*.78,z+Math.sin(j*2.1)*.35],s:[.5,h*.5,.5],r:[.4*Math.sin(j*2.1),0,.5*Math.cos(j*2.1)]});
    }); return {foliage,branches};
  },[birthday]);
  useFrame(({clock}) => { if(crowns.current && !reducedMotion) crowns.current.rotation.z = Math.sin(clock.elapsedTime*.25)*.002; });
  return <><Instanced items={data.branches} geometry={trunks} color="#655544"/><group ref={crowns}><Instanced items={data.foliage} geometry={geometry} color="#ffffff"/></group></>;
});

export const Planting = memo(function Planting({ quality, birthday=false }: { quality: Quality; birthday?: boolean }) {
  const blade = useMemo(() => { const g = new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute([-.045,0,0,.045,0,0,.018,.35,.025],3)); g.computeVertexNormals(); return g; },[]);
  const leaf = useMemo(() => new THREE.IcosahedronGeometry(1,1),[]);
  const bloom = useMemo(() => new THREE.IcosahedronGeometry(.09,1),[]);
  const data = useMemo(() => {
    const grass:{p:number[];s:number[];r:number[];color:string}[] = [], flowers:{p:number[];s:number[];r:number[];color:string}[] = [], shrubs:{p:number[];s:number[];color:string}[]=[];
    const count = quality==='low' ? 900 : quality==='medium' ? 2300 : 4400;
    for(let i=0;i<count;i++) { const x=(seeded(i*8)-.5)*37,z=(seeded(i*8+1)-.5)*32; const r=Math.hypot(x,z); if(r<4.7 || (Math.abs(x)<1.4 && z<0) || (Math.abs(x)<2.5 && z>0) || z < -14) continue; grass.push({p:[x,birthday?-.035:.025,z],s:birthday?[.57,.19+seeded(i*8+2)*.52,.5]:[1, .55+seeded(i*8+2)*1.3,1],r:[0,seeded(i*8+3)*6.28,0],color:['#58684a','#6d7750','#8c8757'][i%3]}); }
    if(!birthday)for(let i=0;i<270;i++) { const angle = seeded(i*4)*Math.PI*2, radius=4.8+seeded(i*4+1)*2.4; const x=Math.cos(angle)*radius,z=Math.sin(angle)*radius; if(Math.abs(x)<1.8 || (x>3.8&&Math.abs(z)<1.4)) continue; const y=.2+seeded(i+9)*.3; shrubs.push({p:[x,.16,z],s:[.24,.19,.22],color:'#586349'}); for(let petal=0;petal<5;petal++){const a=petal*2.4+i;flowers.push({p:[x+Math.cos(a)*.043,y+petal*.002,z+Math.sin(a)*.043],s:[.65,.22,.88],r:[.1,a,.15],color:(birthday?['#fbb1c2','#ec659c','#ffe4bb','#d6abfb']:['#ddc8b9','#ae8491','#eadbc2','#c6b7ca'])[i%4]});} }
    return {grass,flowers,shrubs};
  },[quality,birthday]);
  return <><Instanced items={data.grass} geometry={blade} color="#ffffff"/>{!birthday&&<><Instanced items={data.shrubs} geometry={leaf} color="#ffffff"/><Instanced items={data.flowers} geometry={bloom} color="#ffffff"/></>}</>;
});

function Wire({ from, to, lights = 22, halos = true }: {from:[number,number,number];to:[number,number,number];lights?:number;halos?:boolean}) {
  const path = useMemo(() => { const points=[]; for(let i=0;i<=40;i++){const f=i/40; points.push(new THREE.Vector3(THREE.MathUtils.lerp(from[0],to[0],f),THREE.MathUtils.lerp(from[1],to[1],f)-Math.sin(f*Math.PI)*1.1,THREE.MathUtils.lerp(from[2],to[2],f)));} return new THREE.CatmullRomCurve3(points); },[from[0],from[1],from[2],to[0],to[1],to[2]]);
  const bulb=useMemo(()=>new THREE.SphereGeometry(.065,8,8),[]), socket=useMemo(()=>new THREE.CylinderGeometry(.026,.026,.11,6),[]);
  const bulbs=useMemo(()=>Array.from({length:lights},(_,i)=>{const p=path.getPoint((i+.5)/lights);return {p:[p.x,p.y-.15,p.z]};}),[path,lights]);
  const sockets=useMemo(()=>bulbs.map(b=>({p:[b.p[0],b.p[1]+.095,b.p[2]]})),[bulbs]);
  return <group><mesh><tubeGeometry args={[path,40,.016,5,false]}/><meshStandardMaterial color="#453b2e"/></mesh><Instanced items={sockets} geometry={socket} color="#6a5c3d"/><Instanced items={bulbs} geometry={bulb} color="#fff4cc" emissive="#ffd190" emissiveIntensity={5}/>{halos&&<LightHalos positions={bulbs}/>}</group>;
}

export const StringLights = memo(function StringLights({halos=true}:{halos?:boolean}) {
  const poles:[number,number,number][]=[[-8,0,7],[8,0,7],[-8,0,-6],[8,0,-6]];
  return <group>{poles.map((p,i)=><group key={i} position={p}><mesh position={[0,3,0]} castShadow><cylinderGeometry args={[.075,.1,6,10]}/><meshStandardMaterial color="#796343" metalness={.25} roughness={.65}/></mesh><mesh position={[0,6.07,0]}><sphereGeometry args={[.12,10,10]}/><meshStandardMaterial color="#ccb184" metalness={.5} roughness={.35}/></mesh></group>)}<Wire from={[-8,5.9,7]} to={[8,5.9,7]} halos={halos}/><Wire from={[-8,5.9,-6]} to={[8,5.9,-6]} halos={halos}/><Wire from={[-8,5.9,7]} to={[8,5.9,-6]} lights={30} halos={halos}/><Wire from={[8,5.9,7]} to={[-8,5.9,-6]} lights={30} halos={halos}/></group>;
});

export function Candle({ position, scale = 1, flame = true }: {position:[number,number,number];scale?:number;flame?:boolean}) {
  const ref=useRef<THREE.Mesh>(null);
  useFrame(({clock})=>{if(ref.current){ref.current.scale.y=.065*(1+Math.sin(clock.elapsedTime*7+position[0]*3)*.12);}});
  return <group position={position} scale={scale}><mesh position={[0,.13,0]} castShadow><cylinderGeometry args={[.067,.07,.26,12]}/><meshStandardMaterial color="#f2dcb0" roughness={.75}/></mesh><mesh position={[0,.27,0]}><cylinderGeometry args={[.006,.006,.035,5]}/><meshBasicMaterial color="#3d3024"/></mesh>{flame&&<mesh ref={ref} position={[0,.315,0]} scale={[.026,.065,.026]}><sphereGeometry args={[1,8,10]}/><meshBasicMaterial color="#ffdb92" toneMapped={false}/></mesh>}</group>;
}

export function Lantern({position, light=false}: {position:[number,number,number];light?:boolean}) {
  return <group position={position}><mesh position={[0,.04,0]} castShadow><boxGeometry args={[.38,.08,.38]}/><meshStandardMaterial color="#766448" metalness={.65} roughness={.35}/></mesh><Candle position={[0,.08,0]} scale={.95}/>{[-1,1].flatMap(x=>[-1,1].map(z=><mesh key={`${x}${z}`} position={[x*.16,.32,z*.16]}><boxGeometry args={[.025,.55,.025]}/><meshStandardMaterial color="#776045" metalness={.65}/></mesh>))}<mesh position={[0,.6,0]} castShadow><coneGeometry args={[.3,.17,4]}/><meshStandardMaterial color="#746143" metalness={.65} roughness={.4}/></mesh><mesh position={[0,.745,0]}><torusGeometry args={[.06,.012,5,12]}/><meshStandardMaterial color="#8c7750"/></mesh>{light&&<pointLight position={[0,.4,0]} color="#ffc983" intensity={1.8} distance={4} decay={2}/>}</group>;
}

function Rose({position, color = '#d4a1a2', scale = 1}: {position:[number,number,number];color?:string;scale?:number}) {
  return <group position={position} scale={scale}>{[0,1,2,3,4].map(i=><mesh key={i} rotation={[.4, i*2.399, i*.7]} scale={[.085,.045,.065]} position={[Math.cos(i*2.399)*.035, i*.007, Math.sin(i*2.399)*.035]}><sphereGeometry args={[1,8,6]}/><meshStandardMaterial color={color} roughness={.9}/></mesh>)}</group>;
}
function Chair({position,rotation=0}: {position:[number,number,number];rotation?:number}) {
  return <group position={position} rotation={[0,rotation,0]}>{[-1,1].flatMap(x=>[-1,1].map(z=><mesh key={`${x}${z}`} position={[x*.23,.24,z*.22]} castShadow><cylinderGeometry args={[.025,.035,.48,8]}/><meshStandardMaterial color="#b29b72" metalness={.45} roughness={.5}/></mesh>))}<mesh position={[0,.49,0]} castShadow><boxGeometry args={[.55,.09,.55]}/><meshStandardMaterial color="#e0d2b8" roughness={.9}/></mesh>{[-1,1].map(x=><mesh key={x} position={[x*.25,.77,-.24]}><cylinderGeometry args={[.025,.025,.63,8]}/><meshStandardMaterial color="#b29b72" metalness={.45}/></mesh>)}<mesh position={[0,1,-.24]}><boxGeometry args={[.52,.19,.04]}/><meshStandardMaterial color="#bfa77e" metalness={.4} roughness={.55}/></mesh></group>;
}

export function CakeTable({ world, serverTime, birthdayCake }: { birthdayCake?:React.ReactNode; world: WorldState|null; serverTime: React.MutableRefObject<number> }) {
  const knife=useRef<THREE.Group>(null);
  const linen=useSurfaceTexture('linen');
  const cut=world?.ceremony.phase==='cut'||world?.ceremony.phase==='complete';
  useFrame(()=>{if(knife.current&&world?.ceremony.startAt){const t=(serverTime.current-world.ceremony.startAt)/1000; knife.current.position.y= t<4.5 ? 1.54 : 1.54-Math.min(.32,(t-4.5)*.11); knife.current.rotation.z=t<4.5 ? -.1 : Math.sin((t-4.5)*3)*.045;}});
  return <group>
    <mesh position={[0,.39,0]} castShadow><cylinderGeometry args={[.13,.36,.78,12]}/><meshStandardMaterial color="#866e4e" metalness={.3} roughness={.5}/></mesh>
    <mesh position={[0,.82,0]} castShadow receiveShadow><cylinderGeometry args={birthdayCake?[1.32,1.32,.11,96]:[1.48,1.48,.11,64]}/><meshStandardMaterial color={birthdayCake?"#f3d6e1":"#e5d8c1"} map={linen} bumpMap={linen} bumpScale={.007} roughness={.92}/></mesh>
    {!birthdayCake&&<mesh position={[0,.68,0]}><cylinderGeometry args={[1.49,1.52,.28,64,1,true]}/><meshStandardMaterial color="#d8cbb5" map={linen} bumpMap={linen} bumpScale={.007} roughness={.95} side={THREE.DoubleSide}/></mesh>}
    {birthdayCake?<SoftShadow y={.052} width={3.75} depth={3.39} opacity={.69}/>:<mesh position={[0,.9,-.05]} receiveShadow><cylinderGeometry args={[.64,.61,.055,48]}/><meshStandardMaterial color="#bda36d" metalness={.7} roughness={.26}/></mesh>}
    {birthdayCake ?? <><mesh position={[0,1.075,-.05]} castShadow><cylinderGeometry args={[.49,.5,.31,48,1,false,cut?.18:0,cut?Math.PI*2-.3:Math.PI*2]}/><meshStandardMaterial color="#f3e7cd" roughness={.58}/></mesh>
    <mesh position={[0,1.32,-.05]} castShadow><cylinderGeometry args={[.33,.34,.2,48]}/><meshStandardMaterial color="#f8ead3" roughness={.52}/></mesh>
    {[.93,1.21,1.24,1.415].map((y,i)=><mesh key={y} position={[0,y,-.05]} rotation={[Math.PI/2,0,0]}><torusGeometry args={[i<2?.492:.332,.013,6,48]}/><meshStandardMaterial color={i%2?'#cdb77e':'#f8ead7'} metalness={i%2?.35:0} roughness={.55}/></mesh>)}
    <Inscription text="2" position={[0,1.68,-.025]} width={.65} size={220} color="#cdb27a"/>
    <Inscription text="Happy 2nd Anniversary" position={[0,1.065,.451]} width={.8} size={48} color="#8f795d"/>
    {[-.22,.22].map(x=><Candle key={x} position={[x,1.42,-.05]} scale={.35}/>)}
    {[0,1,2,3,4].map(i=><Rose key={i} position={[Math.cos(i*.8+1)*.35,1.42,Math.sin(i*.8+1)*.28-.05]} scale={.6} color={i%2?'#dfb7ad':'#e9dec4'}/>)}
    </>}
    {!birthdayCake&&<group position={[-.96,.89,-.35]}><mesh position={[0,.1,0]}><sphereGeometry args={[.12,12,10]}/><meshStandardMaterial color="#a9905a" metalness={.6} roughness={.3}/></mesh>{Array.from({length:7},(_,i)=><Rose key={i} position={[Math.cos(i*2.4)*.13,.24+seeded(i)*.1,Math.sin(i*2.4)*.12]} color={i%3?'#e4d4b9':'#b88285'}/>)}</group>}
    {!birthdayCake&&<><Candle position={[-.94,.89,.33]} scale={1.2}/><Candle position={[.94,.89,-.32]} scale={1.4}/><Candle position={[1.07,.89,.1]} scale={.85}/></>}
    {!birthdayCake&&<pointLight position={[0,1.8,0]} color="#ffe0aa" intensity={3} distance={6}/>}
    {!birthdayCake&&cut&&[-1,1].map(x=><group key={x} position={[x*.8,.9,.66]}><mesh><cylinderGeometry args={[.19,.19,.02,24]}/><meshStandardMaterial color="#ded6c4" roughness={.4}/></mesh><mesh position={[0,.065,0]} rotation={[0,.35,0]}><cylinderGeometry args={[.14,.14,.12,3]}/><meshStandardMaterial color="#f0d5b6"/></mesh></group>)}
    {!birthdayCake&&world&&(world.ceremony.phase==='countdown'||world.ceremony.phase==='cut')&&<group ref={knife} position={[0,1.5,.68]} rotation={[0,0,-.1]}><mesh position={[0,0,-.21]}><boxGeometry args={[.055,.02,.5]}/><meshStandardMaterial color="#d9d8d0" metalness={.9} roughness={.17}/></mesh><mesh position={[0,0,.16]} rotation={[Math.PI/2,0,0]}><capsuleGeometry args={[.04,.22,4,8]}/><meshStandardMaterial color="#cab183" metalness={.4}/></mesh></group>}
    {!birthdayCake&&<><Chair position={[-2.35,0,-.5]} rotation={-.8}/><Chair position={[2.35,0,-.5]} rotation={.8}/></>}
  </group>;
}

export function Bench() {
  return <group position={[0,0,-12]}>{[-1.12,1.12].map(x=><group key={x} position={[x,0,0]}><mesh position={[0,.31,0]} castShadow><boxGeometry args={[.1,.62,.68]}/><meshStandardMaterial color="#6c624d" metalness={.6} roughness={.55}/></mesh><mesh position={[0,.75,.29]} castShadow><boxGeometry args={[.08,.85,.08]}/><meshStandardMaterial color="#6c624d" metalness={.6}/></mesh></group>)}{[-.22,0,.22].map(z=><mesh key={z} position={[0,.56,z]} castShadow><boxGeometry args={[2.65,.095,.19]}/><meshStandardMaterial color="#bba27a" roughness={.76}/></mesh>)}{[.84,1.07].map(y=><mesh key={y} position={[0,y,.3]} castShadow><boxGeometry args={[2.65,.17,.08]}/><meshStandardMaterial color="#ac916c" roughness={.76}/></mesh>)}<Lantern position={[-1.85,0,0]} light/><Lantern position={[1.85,0,0]} light/></group>;
}

export function MemoryWalk() {
  return <group>{MEMORY_POINTS.map((p,i)=><group key={i} position={p} rotation={[0,Math.atan2(-p[0],-p[2]),0]}><mesh position={[0,.65,0]} castShadow><cylinderGeometry args={[.022,.036,1.3,8]}/><meshStandardMaterial color="#ab926b" metalness={.55} roughness={.4}/></mesh><mesh position={[0,1.38,0]} castShadow><boxGeometry args={[.9,.72,.065]}/><meshStandardMaterial color="#baa075" metalness={.65} roughness={.3}/></mesh><mesh position={[0,1.38,.036]}><planeGeometry args={[.8,.62]}/><meshStandardMaterial color={['#8d796e','#9d8b7b','#787b79','#887474','#a38b72','#76847b'][i]} roughness={.95}/></mesh><Inscription text={['The Beginning','Our First Year','The Distance','Through It All','Two Years','Our Next Chapter'][i]} position={[0,1.38,.041]} width={.75} size={70}/><Inscription text={`0${i+1}`} position={[0,1.62,.042]} width={.19} size={140}/><mesh position={[0,1.02,.052]}><planeGeometry args={[.25,.008]}/><meshBasicMaterial color="#ebd7ae"/></mesh><Lantern position={[.57,0,.05]}/><mesh position={[0,.028,0]} rotation={[-Math.PI/2,0,0]}><ringGeometry args={[.66,.68,40]}/><meshBasicMaterial color="#d5bc80" transparent opacity={.6}/></mesh></group>)}</group>;
}

export function LetterTable({birthday=false}:{birthday?:boolean}) {
  return <group position={[6,0,0]}><mesh position={[0,.4,0]} castShadow><cylinderGeometry args={[.07,.13,.8,12]}/><meshStandardMaterial color="#8c7455"/></mesh><mesh position={[0,.82,0]} castShadow><cylinderGeometry args={[.65,.65,.07,32]}/><meshStandardMaterial color="#c1aa82" roughness={.7}/></mesh><mesh position={[0,.871,.12]} rotation={[-Math.PI/2,0,-.2]}><planeGeometry args={[.41,.27]}/><meshStandardMaterial color="#f0e3c8" side={THREE.DoubleSide}/></mesh><mesh position={[0,.876,.12]} rotation={[-Math.PI/2,0,0]}><circleGeometry args={[.035,16]}/><meshStandardMaterial color="#984d53" roughness={.35}/></mesh><Candle position={[-.3,.86,-.1]}/>{!birthday&&<Inscription text="For You" position={[0,1.4,0]} width={1.2} size={80}/>}</group>;
}

function Terrace({stones}:{stones:{p:number[];s:number[];r:number[];color:string}[]}){
  const contacts=useMemo(()=>stones.map(({p,s,r})=>({p:[p[0],Math.hypot(p[0],p[2])<4.65?.012:-.029,p[2]],s,r})),[stones]);
  const terrace=useFinish('terrace'),limestone=useFinish('limestone');
  const slab=useMemo(()=>{
    const g=new THREE.CylinderGeometry(1,1,.084,14,2);
    const {position:p,uv}=g.attributes;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),z=p.getZ(i),a=Math.atan2(z,x);
      const r=(p.getY(i)>.01?.944:1)*(.963+.054*Math.cos(3*a)+.047*Math.sin(5*a));
      p.setXYZ(i,x*r,p.getY(i),z*r);
      uv.setXY(i,.5+x*.5,.5+z*.5);
    }
    g.computeVertexNormals();return g;
  },[]);
  return <>
    <mesh position={[0,.008,0]} rotation={[-Math.PI/2,0,0]} receiveShadow>
      <circleGeometry args={[4.65,96]}/>
      <meshStandardMaterial color="#947675" map={terrace} bumpMap={terrace} bumpScale={.018} roughness={.72}/>
    </mesh>
    <mesh position={[0,.01,0]} rotation={[-Math.PI/2,0,0]}>
      <ringGeometry args={[4.42,4.46,96]}/><meshStandardMaterial color="#ecc183" metalness={.46} roughness={.41}/>
    </mesh>
    <ContactPatches items={contacts}/>
    <Instanced items={stones} geometry={slab} map={limestone} color="#fff" roughness={.75}/>
  </>;
}

export function Paths({ revealed, birthday=false }: { revealed: boolean; birthday?:boolean }) {
  const plane=useMemo(()=>new THREE.CylinderGeometry(1,1,.035,8),[]);
  const pebble=useMemo(()=>{
    if(!birthday)return new THREE.IcosahedronGeometry(1,0);
    const g=new THREE.PlaneGeometry(2,2,2,1).rotateX(-Math.PI/2);
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++)p.setXYZ(i,p.getX(i)*.8,p.getX(i)**2,p.getZ(i)*(1-.43*Math.abs(p.getX(i))));
    g.computeVertexNormals();return g;
  },[birthday]);
  const data=useMemo(()=>{
    const stones:{p:number[];s:number[];r:number[];color:string}[]=[],petals:{p:number[];s:number[];r:number[];color:string}[]=[];
    for(let i=0;i<24;i++){const z=12-i*.72;stones.push({p:[Math.sin(i*.6)*.17,.032,z],s:birthday?[.81+seeded(i+11)*.17,1,.295]:[.86,.5,.3],r:[0,seeded(i)*(birthday?.12:.3),0],color:i%3===0?'#b6b19b':'#c5bca4'});}
    for(let i=0;i<44;i++){const t=i/43*Math.PI*1.22-.3;stones.push({p:[-Math.sin(t)*8.4,.025,Math.cos(t)*7.4-2],s:[.62,.5,.3],r:[0,t,0],color:'#b9b39a'});}
    for(let i=0;i<600;i++){const a=seeded(i*6)*Math.PI*2,r=1.8+seeded(i*6+1)*(birthday?2.83:3);petals.push({p:[Math.cos(a)*r,birthday?.026:.065,Math.sin(a)*r],s:[.034,.009,.055],r:[0,seeded(i+3)*6.28,seeded(i)*.25],color:['#e3bcb0','#d0aaa5','#e5d2b6'][i%3]});}
    if(birthday)stones.forEach((s,i)=>{
      s.p[1]=Math.hypot(s.p[0],s.p[2])<4.8?-.019:-.034;
      s.s[1]=1;s.r[1]+=(seeded(i*6)-.5)*.21;
      s.color=['#caad8f','#d6bfa9','#bfa18d','#b39a84'][i%4];
    });
    return {stones,petals};
  },[birthday]);
  return <>{birthday?<Terrace stones={data.stones}/>:<><mesh position={[0,.008,0]} rotation={[-Math.PI/2,0,0]} receiveShadow><circleGeometry args={[4.65,72]}/><meshStandardMaterial color="#a9a389" roughness={1}/></mesh><mesh position={[0,.025,0]} rotation={[-Math.PI/2,0,0]}><ringGeometry args={[4.45,4.52,72]}/><meshStandardMaterial color="#c6bc9e" roughness={.9}/></mesh><Instanced items={data.stones} geometry={plane} color="#fff"/></>}<Instanced items={data.petals} geometry={pebble} color="#fff" shadows={!birthday}/>{revealed&&Array.from({length:12},(_,i)=><group key={i}>{[-1,1].map(side=><mesh key={side} position={[side*.97,.06,-3.8-i*.66]}><sphereGeometry args={[.035,8,8]}/><meshBasicMaterial color="#efce84" toneMapped={false}/></mesh>)}</group>)}</>;
}
