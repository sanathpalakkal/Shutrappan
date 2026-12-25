import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { LUNCH, LUNCH_SEAT } from '../../shared/lunch';
import { ROLES, type Quality, type Role } from '../../shared/types';
import { Sign } from './BirthdayDecor';
import { lunchMotion } from './LunchMotion';
import { useFinish } from './Materials';
import { SoftShadow } from './SceneFinish';
import { Instanced, seeded } from './SceneObjects';

type Item={p:number[];s?:number[];r?:number[];color?:string};
const tau=Math.PI*2,TOP=.86,PLATE_X=.41;
const brass='#d99d53',dark='#654435';
const riceColors=['#fff3d6','#fbe3a4','#f9c653','#fff8e8','#f0962e','#f6d27a'];
const sideOf=(role:Role)=>role==='Sanath'?-1:1;

// World position where the fingers meet the food on a plate.
export const platePoint=(role:Role,out:THREE.Vector3)=>
  out.set(LUNCH[0]+sideOf(role)*(PLATE_X+.035),TOP+.047,LUNCH[2]+.02);

const lathe=(points:number[][],segments=40)=>new THREE.LatheGeometry(points.map(([x,y])=>new THREE.Vector2(x,y)),segments);
const grain=()=>new THREE.SphereGeometry(1,5,4);
const moundAt=(r:number,height:number)=>height*Math.pow(Math.max(0,1-r*r),.65);

// A heap of long rice grains over a solid core, so no gaps show through.
function heap(count:number,rx:number,rz:number,height:number,seed:number):Item[]{
  return Array.from({length:count},(_,i)=>{
    const r=Math.sqrt(seeded(seed+i*4)),a=i*2.39996;
    const lift=moundAt(r*.98,height);
    return {p:[r*Math.sin(a)*rx,lift+.002,r*Math.cos(a)*rz],s:[.0032,.0029,.0098],
      r:[(seeded(seed+i*4+1)-.5)*1.1,seeded(seed+i*4+2)*tau,0],
      color:riceColors[Math.floor(seeded(seed+i*4+3)*riceColors.length)]};
  });
}
function core(height:number){
  const points=Array.from({length:12},(_,i)=>[1-i/11,moundAt(1-i/11,height*.97)]);
  return lathe(points,36);
}

// Roast chicken: browned skin with darker, charred patches.
function drumstick(){
  const g=lathe([[0,0],[.017,.002],[.031,.016],[.037,.038],[.036,.06],[.027,.088],[.016,.112],[.010,.127],[0,.129]],22);
  const p=g.attributes.position,colors=new Float32Array(p.count*3);
  const pale=new THREE.Color('#d57a2b'),char=new THREE.Color('#6b2811'),c=new THREE.Color();
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const n=.5+.5*Math.sin(x*170+y*60)*Math.cos(z*150-y*85);
    p.setXYZ(i,x*(1+.07*n),y,z*(.9+.07*n));
    c.copy(pale).lerp(char,.12+.75*n*n).toArray(colors,i*3);
  }
  g.setAttribute('color',new THREE.BufferAttribute(colors,3));
  g.computeVertexNormals();return g;
}
function Chicken({meat,...props}:{meat?:React.Ref<THREE.Mesh>;position:[number,number,number];rotation:[number,number,number];scale?:number}){
  const flesh=useMemo(drumstick,[]);
  useEffect(()=>()=>flesh.dispose(),[flesh]);
  return <group {...props}>
    <mesh ref={meat} geometry={flesh} castShadow><meshStandardMaterial vertexColors roughness={.38}/></mesh>
    <mesh position={[0,.115,0]}><capsuleGeometry args={[.0062,.066,4,8]}/><meshStandardMaterial color="#f3e2c4" roughness={.6}/></mesh>
    <mesh position={[0,.153,0]} scale={[.0115,.008,.009]}><sphereGeometry args={[1,10,8]}/><meshStandardMaterial color="#f3e2c4" roughness={.6}/></mesh>
  </group>;
}

// The mouthful held in the fingertips.
export const Morsel=memo(function Morsel(){
  const data=useMemo(()=>({grain:grain(),items:Array.from({length:26},(_,i):Item=>{
    const y=1-2*(i+.5)/26,r=Math.sqrt(1-y*y),a=i*2.4;
    return {p:[.0125*r*Math.sin(a),.0105*y,.0125*r*Math.cos(a)],s:[.0031,.0029,.0088],r:[seeded(i)*3,seeded(i+40)*tau,0],color:riceColors[i%6]};
  })}),[]);
  return <>
    <mesh scale={[.0125,.0105,.0125]}><sphereGeometry args={[1,10,8]}/><meshStandardMaterial color="#e9a13e" roughness={.7}/></mesh>
    <Instanced items={data.items} geometry={data.grain} color="#fff" roughness={.6} shadows={false}/>
    <mesh position={[-.004,-.006,.008]} rotation={[.4,.6,0]} scale={[.009,.007,.011]}><sphereGeometry args={[1,8,6]}/><meshStandardMaterial color="#a04a1c" roughness={.45}/></mesh>
  </>;
});

function Plate({role,mealAt,serverTime,quality}:{role:Role;mealAt?:number;serverTime:React.MutableRefObject<number>;quality:Quality}){
  const food=useRef<THREE.Group>(null),meat=useRef<THREE.Mesh>(null),shown=useRef(1);
  const data=useMemo(()=>({
    dish:lathe([[0,0],[.083,0],[.094,.005],[.128,.019],[.132,.0235],[.129,.021],[.093,.008],[.078,.006],[0,.006]],48),
    rim:new THREE.TorusGeometry(.1305,.0016,6,56),
    core:core(.036),grain:grain(),rice:heap(quality==='low'?170:300,.082,.082,.036,role==='Sanath'?31:977),
    // What is left behind on an empty plate.
    stray:Array.from({length:9},(_,i):Item=>({p:[.07*Math.sin(i*2.4)*seeded(i+3),.0085,.07*Math.cos(i*2.4)*seeded(i+3)],s:[.0032,.0029,.0098],r:[0,i*1.9,0],color:riceColors[i%6]})),
    strayGrain:grain(),
  }),[quality,role]);
  useFrame((_,delta)=>{
    const {left}=lunchMotion(mealAt,serverTime.current);
    shown.current=THREE.MathUtils.lerp(shown.current,left,1-Math.exp(-delta*7));
    const f=shown.current;
    if(food.current){food.current.visible=f>.02;food.current.scale.set(.42+.58*f,.25+.75*f,.42+.58*f);}
    // The meat gets thinner until only the bone remains.
    if(meat.current){meat.current.visible=f>.05;meat.current.scale.set(.3+.7*f,1,.3+.7*f);}
  });
  const s=sideOf(role);
  return <group position={[s*PLATE_X,TOP,0]}>
    <SoftShadow y={.0015} width={.36} opacity={.5}/>
    <mesh geometry={data.dish} castShadow receiveShadow><meshStandardMaterial color="#fff6ea" roughness={.22} side={THREE.DoubleSide}/></mesh>
    <mesh geometry={data.rim} position={[0,.0232,0]} rotation={[Math.PI/2,0,0]}><meshStandardMaterial color="#d8a04e" metalness={.6} roughness={.3}/></mesh>
    <Instanced items={data.stray} geometry={data.strayGrain} color="#fff" shadows={false}/>
    <group ref={food} position={[0,.006,0]}>
      <mesh geometry={data.core} scale={[.082,1,.082]}><meshStandardMaterial color="#efb84f" roughness={.8}/></mesh>
      <Instanced items={data.rice} geometry={data.grain} color="#fff" roughness={.6} shadows={false}/>
      {/* Curry poured over the side of the rice nearest the diner. */}
      <mesh position={[s*.036,.017,.018]} rotation={[0,0,-s*.42]} scale={[.043,.0135,.047]}><sphereGeometry args={[1,24,14]}/><meshStandardMaterial color="#b9431a" roughness={.2}/></mesh>
      <mesh position={[s*.04,.029,.008]} scale={[.016,.01,.014]}><sphereGeometry args={[1,12,8]}/><meshStandardMaterial color="#97421c" roughness={.35}/></mesh>
    </group>
    <Chicken meat={meat} position={[-s*.032,.036,-.066]} rotation={[Math.PI/2,0,.25*s]} scale={.86}/>
  </group>;
}

function Steam({still}:{still:boolean}){
  const puffs=useRef<THREE.Group>(null);
  const map=useMemo(()=>{
    const c=document.createElement('canvas');c.width=c.height=64;
    const ctx=c.getContext('2d')!,g=ctx.createRadialGradient(32,32,2,32,32,31);
    g.addColorStop(0,'#fff8');g.addColorStop(.5,'#fff3');g.addColorStop(1,'#fff0');
    ctx.fillStyle=g;ctx.fillRect(0,0,64,64);
    return new THREE.CanvasTexture(c);
  },[]);
  useEffect(()=>()=>map.dispose(),[map]);
  useFrame(({clock})=>puffs.current?.children.forEach((o,i)=>{
    const t=(clock.elapsedTime*.27+i*.29)%1,sprite=o as THREE.Sprite;
    const curry=i%2===1;
    o.position.set(.035*Math.sin(i*2.1+t*4),TOP+.12+t*.34,(curry?.42:-.09)+.03*Math.cos(i+t*3));
    o.scale.setScalar(.09+.17*t);
    sprite.material.opacity=.3*Math.sin(Math.PI*t);
  }));
  if(still)return null;
  return <group ref={puffs}>{[0,1,2,3,4,5].map(i=><sprite key={i}><spriteMaterial map={map} transparent opacity={0} depthWrite={false}/></sprite>)}</group>;
}

const LunchFurniture=memo(function LunchFurniture(){
  const wood=useFinish('wood');
  const data=useMemo(()=>{
    const boards:Item[]=[],metal:Item[]=[],pads:Item[]=[];
    for(let i=0;i<6;i++)boards.push({p:[-.535+i*.214,TOP-.022,0],s:[.21,.044,1.34],color:i%2?'#b97a4e':'#c4875b'});
    for(const x of [-1,1]){
      for(const z of [-1,1])metal.push({p:[x*.57,.40,z*.58],s:[.05,.86,.05],color:dark});
      metal.push({p:[x*.57,.785,0],s:[.036,.05,1.12],color:dark});
      // One chair each, facing the other across the table.
      const at=x*LUNCH_SEAT;
      pads.push({p:[at,.556,0],s:[.46,.1,.5]});
      for(const z of [-1,1]){
        metal.push({p:[at-x*.19,.235,z*.21],s:[.034,.53,.034],color:brass});
        metal.push({p:[at+x*.235,.58,z*.21],s:[.034,1.22,.034],color:brass});
      }
      for(let i=0;i<3;i++)metal.push({p:[at+x*.235,.69+i*.235,0],s:[.03,.034,.43],color:brass});
      for(let i=-2;i<=2;i++)metal.push({p:[at+x*.235,.92,i*.07],s:[.014,.46,.014],color:brass});
    }
    return {boards,metal,pads,board:new RoundedBoxGeometry(1,1,1,1,.05),frame:new THREE.BoxGeometry(),pad:new RoundedBoxGeometry(1,1,1,2,.16)};
  },[]);
  return <>
    <Instanced items={data.boards} geometry={data.board} map={wood} color="#fff" roughness={.5}/>
    <Instanced items={data.metal} geometry={data.frame} color="#fff" roughness={.36} metalness={.5}/>
    <Instanced items={data.pads} geometry={data.pad} color="#f6d2b4" roughness={.8}/>
    <mesh position={[0,TOP+.0015,0]} receiveShadow><boxGeometry args={[.5,.003,1.36]}/><meshStandardMaterial color="#a83f5b" roughness={.75}/></mesh>
    {[-1,1].map(s=><mesh key={s} position={[s*.236,TOP+.0035,0]}><boxGeometry args={[.012,.001,1.36]}/><meshStandardMaterial color="#f2c06d" metalness={.4} roughness={.4}/></mesh>)}
    <SoftShadow y={-.024} width={3.1} depth={2.1} opacity={.8}/>
  </>;
});

// One big platter to share, a bowl of curry and the usual sides.
const Dishes=memo(function Dishes({quality}:{quality:Quality}){
  const data=useMemo(()=>{
    const bits:Item[]=[],leaves:Item[]=[];
    for(let i=0;i<34;i++){
      const r=.25+.62*seeded(i+9),a=i*2.4;
      const nut=i%2===0;
      bits.push({p:[r*Math.sin(a)*.2,moundAt(r,.082)+.0215,r*Math.cos(a)*.27],s:nut?[.0055,.0028,.0095]:[.0058,.0048,.0066],
        r:[.3,i*1.7,0],color:nut?'#f1cf97':'#5b2a18'});
    }
    const leaf=(x:number,y:number,z:number,i:number)=>leaves.push({p:[x,y,z],s:[.0075,.0016,.0105],r:[.35*Math.sin(i*3),i*1.9,.3*Math.cos(i)],color:['#4e9a3b','#6bb04a','#3c7e35'][i%3]});
    for(let i=0;i<22;i++){const r=.15+.75*seeded(i+77),a=i*2.4;leaf(r*Math.sin(a)*.2,moundAt(r,.082)+.0245,-.09+r*Math.cos(a)*.27,i);}
    for(let i=0;i<13;i++){const r=.085*Math.sqrt(seeded(i+170)),a=i*2.4;leaf(r*Math.sin(a),.086,.42+r*Math.cos(a),i);}
    return {bits,leaves,
      tray:lathe([[0,0],[.8,0],[.9,.006],[1,.03],[1.02,.035],[1,.031],[.9,.01],[.8,.0075],[0,.0075]],64),
      core:core(.082),rice:heap(quality==='low'?650:quality==='medium'?1100:1500,.2,.27,.082,4021),
      grain:grain(),bit:new THREE.SphereGeometry(1,7,5),leaf:new THREE.SphereGeometry(1,6,4),
      handi:lathe([[0,.006],[.06,.006],[.098,.03],[.112,.06],[.104,.088],[.118,.1],[.121,.098],[.109,.086],[.117,.06],[.103,.026],[.063,0],[0,0]],48),
      cup:lathe([[0,.005],[.028,.005],[.046,.02],[.053,.044],[.056,.044],[.05,.018],[.03,0],[0,0]],32),
      glass:lathe([[0,.004],[.024,.004],[.032,.118],[.034,.118],[.027,0],[0,0]],28),
    };
  },[quality]);
  return <group position={[0,TOP+.003,0]}>
    <group position={[0,0,-.09]}>
      <SoftShadow y={.002} width={.62} depth={.8} opacity={.5}/>
      <mesh geometry={data.tray} scale={[.235,1,.31]} castShadow receiveShadow><meshStandardMaterial color="#d08a4a" metalness={.7} roughness={.28} side={THREE.DoubleSide}/></mesh>
      <mesh geometry={data.core} position={[0,.0195,0]} scale={[.2,1,.27]}><meshStandardMaterial color="#eeb348" roughness={.8}/></mesh>
      <group position={[0,.0195,0]}><Instanced items={data.rice} geometry={data.grain} color="#fff" roughness={.6} shadows={false}/></group>
      <Instanced items={data.bits} geometry={data.bit} color="#fff" roughness={.5} shadows={false}/>
      {[0,1,2,3,4].map(i=>{
        const a=i*tau/5+.5;
        return <Chicken key={i} position={[.032*Math.sin(a),.112,.05*Math.cos(a)]} rotation={new THREE.Euler(1.78,a,0,'YXZ').reorder('XYZ').toArray().slice(0,3) as [number,number,number]} scale={1.05}/>;
      })}
    </group>
    <group position={[0,0,.42]}>
      <SoftShadow y={.002} width={.34} opacity={.55}/>
      <mesh geometry={data.handi} castShadow><meshStandardMaterial color="#b8652f" metalness={.72} roughness={.28} side={THREE.DoubleSide}/></mesh>
      {[-1,1].map(s=><mesh key={s} position={[s*.124,.082,0]} rotation={[Math.PI/2,0,0]}><torusGeometry args={[.018,.0042,8,20]}/><meshStandardMaterial color={brass} metalness={.65} roughness={.3}/></mesh>)}
      <mesh position={[0,.08,0]} rotation={[-Math.PI/2,0,0]}><circleGeometry args={[.106,40]}/><meshStandardMaterial color="#b63d15" roughness={.14}/></mesh>
      {[[-.042,-.03,.7],[.045,-.036,2],[.01,.045,3.4],[-.055,.036,5],[.062,.03,1]].map(([x,z,r],i)=>
        <mesh key={i} position={[x,.081,z]} rotation={[0,r,.15]} scale={[.029,.014,.02]}><sphereGeometry args={[1,14,10]}/><meshStandardMaterial color={i%2?'#9b4519':'#873512'} roughness={.3}/></mesh>)}
      {[[.02,-.06],[-.012,.004],[-.075,-.008],[.05,.066],[.082,-.012],[-.028,.075]].map(([x,z],i)=>
        <mesh key={i} position={[x,.0806,z]} rotation={[-Math.PI/2,0,0]}><circleGeometry args={[.006+.004*(i%3),14]}/><meshStandardMaterial color="#ee8427" roughness={.1}/></mesh>)}
    </group>
    <Instanced items={data.leaves} geometry={data.leaf} color="#fff" roughness={.7} shadows={false}/>
    {([[-.115,-.51,'#fdf6e4'],[.115,-.51,'#c93a22']] as const).map(([x,z,color],i)=><group key={i} position={[x,0,z]}>
      <mesh geometry={data.cup} castShadow><meshStandardMaterial color="#fff3e2" roughness={.25} side={THREE.DoubleSide}/></mesh>
      <mesh position={[0,.036,0]} rotation={[-Math.PI/2,0,0]}><circleGeometry args={[.05,28]}/><meshStandardMaterial color={color} roughness={.35}/></mesh>
    </group>)}
    {[-1,1].map(s=><group key={s} position={[s*.43,0,-s*.27]}>
      <mesh position={[0,.05,0]}><cylinderGeometry args={[.028,.0245,.09,24]}/><meshStandardMaterial color="#e6ec9d" roughness={.15} emissive="#8f9a3c" emissiveIntensity={.25}/></mesh>
      <mesh geometry={data.glass}><meshStandardMaterial color="#e9f5ff" transparent opacity={.28} roughness={.06} side={THREE.DoubleSide} depthWrite={false}/></mesh>
      <mesh position={[.03,.117,0]} rotation={[0,.5,Math.PI/2]}><cylinderGeometry args={[.021,.021,.005,20]}/><meshStandardMaterial color="#b8d64b" roughness={.4}/></mesh>
    </group>)}
  </group>;
});

export function LunchTable({meals,serverTime,reducedMotion,quality,seated}:{
  seated:boolean;  meals?:Partial<Record<Role,number>>;serverTime:React.MutableRefObject<number>;reducedMotion:boolean;quality:Quality;
}){
  return <group position={LUNCH}>
    <LunchFurniture/>
    {/* The sign would hang in front of the view from the table. */}
    {!seated&&<Sign title="Lunch for you" at={[0,2.5,0]}/>}
    <Dishes quality={quality}/>
    {ROLES.map(role=><Plate key={role} role={role} mealAt={meals?.[role]} serverTime={serverTime} quality={quality}/>)}
    <Steam still={reducedMotion}/>
  </group>;
}
