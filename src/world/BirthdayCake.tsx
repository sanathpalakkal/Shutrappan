import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Ceremony, Role } from '../../shared/types';
import { Instanced, seeded } from './SceneObjects';
import { LightHalos, SoftShadow } from './SceneFinish';
import { useFinish } from './Materials';
import { BASE, BITES, CENTER, FEED, GRIP, HALF_SLICE, HEIGHT, RADIUS, SCALE, SLICE_BASE, TABLE_TOP, biteCentre, cakeMotion, step, type CakeBlock } from './CakeMotion';

type Clock = React.MutableRefObject<number>;
type Detail = {p:number[]; s?:number[]; r?:number[]; color?:string};
const TAU = Math.PI*2;
const cream='#fff1d9';
const top = HEIGHT;
const ring=(a:number,r:number,y:number)=>[r*Math.sin(a),y,r*Math.cos(a)];
const candles = Array.from({length:23},(_,i)=>{
  const outer=i<15;
  const a=.49+(outer?i/14:(i-15)/7)*(TAU-.98);
  const [x,y,z]=ring(a,outer?.315:.17,top);
  return {x,y,z,height:outer?.199:.251,color:['#f16686','#ffb857','#c6a3ee','#ffb2a3'][i%4]};
});

const Candles=memo(function Candles({litAt,blownAt,time,still}:{
  litAt:number; blownAt:number; time:Clock; still:boolean
}){
  const light=useRef<THREE.PointLight>(null), flames=useRef<THREE.InstancedMesh>(null);
  const smoke=useRef<THREE.InstancedMesh>(null);
  const transform=useMemo(()=>new THREE.Object3D(),[]);
  const {wax,wick,stripe,sticks,tips,threads,bands}=useMemo(()=>{
    const sticks:Detail[]=[],tips:Detail[]=[],threads:Detail[]=[],bands:Detail[]=[];
    candles.forEach(({x,y,z,height:h,color})=>{
      sticks.push({p:[x,y+h/2,z],s:[1,h,1],color});
      for(let i=0;i<6;i++)bands.push({p:[x,y+h*(i+.5)/6,z],r:[.33,0,.24]});
      threads.push({p:[x,y+h+.009,z]});
      tips.push({p:[x,y+h+.051,z]});
    });
    return {wax:new THREE.CylinderGeometry(.012,.014,1,12),wick:new THREE.CylinderGeometry(.002,.0026,.023,6),
      stripe:new THREE.CylinderGeometry(.014,.014,.006,12),sticks,tips,threads,bands};
  },[]);
  useFrame(()=>{
    if(!light.current||!flames.current||!smoke.current)return;
    const t=litAt?(time.current-litAt)/1000:-1;
    const blow=blownAt?(time.current-blownAt)/1000:-1;
    const burning=t>=0&&blow<.65, fading=!still&&blow>=0&&blow<2.6;
    flames.current.visible=burning;
    smoke.current.visible=fading;
    light.current.intensity=0;
    if(!burning&&!fading)return;
    let power=0;
    for(let i=0;i<tips.length;i++){
      const [x,y,z]=tips[i].p;
      const age=blow-(.32-z)*.63;
      const heat=still?Number(t>=0&&blow<0):step(t,.012*i,.012*i+.16)*(1-step(age,0,.2));
      const f=still?1:1+.11*Math.sin(8*t+11*i)+.075*Math.sin(17*t+i);
      power+=heat*f;
      transform.position.set(x,y-.038*(1-heat),z-.03*(1-heat));
      transform.scale.set(.016*heat,.043*f*heat,.016*heat);
      transform.rotation.set(still?0:-(1-heat),0,still?0:.14*Math.sin(t*5+i));
      transform.updateMatrix();
      flames.current.setMatrixAt(i,transform.matrix);
      if(fading)for(let j=0;j<5;j++){
        const a=age-j*.09;
        const s=.027*step(a,0,.2)*(1-step(a,.43,1.45));
        transform.position.set(x+.04*Math.sin(a*5+i)*a,y-.016+a*.29,z-a*.13);
        transform.scale.set(s,s*2.3,s);
        transform.rotation.set(-.39,0,.36*Math.cos(a*5+i));
        transform.updateMatrix();
        smoke.current.setMatrixAt(i*5+j,transform.matrix);
      }
    }
    light.current.intensity=power*.013;
    flames.current.instanceMatrix.needsUpdate=true;
    if(fading)smoke.current.instanceMatrix.needsUpdate=true;
  });
  return <>
    <Instanced items={sticks} geometry={wax} color="white"/>
    <Instanced items={threads} geometry={wick} color="#442139"/>
    <Instanced items={bands} shadows={false} geometry={stripe} color={cream}/>
    <instancedMesh ref={flames} args={[undefined,undefined,tips.length]} frustumCulled={false}>
      <sphereGeometry args={[1,12,10]}/>
      <shaderMaterial vertexShader={`
        varying float h;
        void main(){
          h=position.y*.5+.5;
          vec3 p=position;
          p.xz*=1.42-1.06*h;
          gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
        }`}
        fragmentShader={`varying float h;
        void main(){gl_FragColor=vec4(mix(vec3(1.,.99,.78),vec3(1.,.39,.04),pow(h,1.8)),1.);}`}/>
    </instancedMesh>
    {litAt>0&&!blownAt&&<LightHalos positions={tips} size={.13}/>}
    <instancedMesh ref={smoke} visible={false} args={[undefined,undefined,tips.length*5]} frustumCulled={false}>
      <sphereGeometry args={[1,7,6]}/>
      <meshBasicMaterial color="#ffecd8" transparent opacity={.084} depthWrite={false}/>
    </instancedMesh>
    <pointLight ref={light} position={[0,top+.62,.35]} color="#ffaf4f" distance={2.2} intensity={0}/>
  </>;
});

// Each cut exposes a full cross section, with the same layers on the slice.
function crumbTexture() {
  const c=document.createElement('canvas');c.width=512;c.height=352;
  const ctx=c.getContext('2d')!;
  ctx.fillStyle=cream;ctx.fillRect(0,0,512,352);
  for(const y of [34,148,264]){
    ctx.fillStyle='#eab67c';ctx.fillRect(0,y,498,76);
    for(let i=0;i<4400;i++){
      ctx.fillStyle=i%3?'#ffe1a789':'#a54b223d';
      ctx.beginPath();ctx.arc(seeded(i+y)*498,y+seeded(i*7)*76,.35+seeded(i*3)*2.1,0,TAU);ctx.fill();
    }
    if(y===264)continue;
    ctx.fillStyle='#c92a4e';ctx.fillRect(0,y+76,498,9);
    for(let i=0;i<9;i++){
      const x=29+54*i;
      ctx.fillStyle='#fa5c64';ctx.beginPath();ctx.ellipse(x,y+87,20,16,.18,0,TAU);ctx.fill();
      ctx.fillStyle='#ffb598';ctx.beginPath();ctx.ellipse(x,y+89,12,10,.18,0,TAU);ctx.fill();
    }
  }
  const map=new THREE.CanvasTexture(c);
  map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;return map;
}

// One layer texture for the cake, the slice and any bite in a hand.
let sharedCrumb:THREE.CanvasTexture|null=null;
const crumb=()=>sharedCrumb??=crumbTexture();

// Swept pastry-bag ridges twist up to a bent tip.
function whippedCream(close:boolean){
  const g=new THREE.SphereGeometry(1,close?24:8,close?8:5),p=g.attributes.position;
  for(let i=0;i<p.count;i++){
    const h=(p.getY(i)+1)*.5, a=Math.atan2(p.getZ(i),p.getX(i))+h*1.95;
    const r=(1.16-.58*h)*(1+.19*Math.cos(a*8));
    p.setXYZ(i,p.getX(i)*r+.37*h**4,h,p.getZ(i)*r);
  }
  g.computeVertexNormals();return g;
}

// On the slice, `part` splits the garnish between the base (bottom piping)
// and the outer bite (strawberry and pearls) so each moves with its piece.
const Garnish=memo(function Garnish({slice,part}:{slice:boolean;part?:'base'|'top'}){
  // Only change detail when crossing the boundary. A dead band avoids
  // rebuilding the icing while the camera rests near the threshold.
  const [close,setClose]=useState(false);
  useFrame(({camera})=>{
    const d=camera.position.lengthSq();
    if(close?d>36:d<25)setClose(!close);
  });
  const data=useMemo(()=>{
    const berries:Detail[]=[],seeds:Detail[]=[],leaves:Detail[]=[],piping:Detail[]=[],pearls:Detail[]=[];
    for(let i=0;i<28;i++){
      const a=i*TAU/28;
      if((i===0)!==slice||part==='base')continue;
      const [x,y,z]=ring(a,.424,HEIGHT+.063);
      if(i%2===0){
        berries.push({p:[x,y,z],s:[.057,.077,.057],color:i%3?'#c91731':'#e12c39'});
        for(let n=0;n<43;n++){
          const h=(n+.5)/24-1, b=n*2.4;
          const r=.057*Math.sqrt(1-h*h)*(1+.26*h);
          seeds.push({p:[x+r*Math.cos(b),y+.077*h,z+r*Math.sin(b)],s:[.0028,.0042,.0028]});
        }
        for(let n=0;n<6;n++){
          const b=n*TAU/6+a;
          leaves.push({p:[x+.019*Math.sin(b),y+.074,z+.019*Math.cos(b)],s:[.011,.004,.03],r:[0,b,.12],color:n%2?'#4c783a':'#77963b'});
        }
      }else piping.push({p:[x,HEIGHT-.01,z],s:[.058,.112,.058],r:[0,a,0]});
    }
    for(let i=0;i<56;i++){
      if((i<2||i>=54)!==slice)continue;
      const a=(i+.5)*TAU/56;
      if(part!=='top')piping.push({p:ring(a,RADIUS-.01,-.003),s:[.032,.052,.03],r:[0,a,0]});
      if(part!=='base')pearls.push({p:ring(a,RADIUS+.001,.208-.04*Math.sin(a*7)**2),s:[.009,.009,.009]});
    }
    if(!slice){
      for(let i=0;i<5;i++)piping.push({p:ring(i*TAU/5,.074,HEIGHT-.01),s:[.051,.11,.051]});
    }
    const fruit=new THREE.SphereGeometry(1,close?20:10,close?16:6),p=fruit.attributes.position;
    for(let i=0;i<p.count;i++){
      const f=1+.26*p.getY(i);p.setXYZ(i,p.getX(i)*f,p.getY(i),p.getZ(i)*f);
    }
    fruit.computeVertexNormals();
    return {berries,seeds,leaves,piping,pearls,fruit,swirl:whippedCream(close),stone:new THREE.IcosahedronGeometry(1,0),leaf:new THREE.SphereGeometry(1,6,4)};
  },[slice,close,part]);
  return <>
    <Instanced items={data.berries} geometry={data.fruit} color="#fff" roughness={.28}/>
    <Instanced items={data.leaves} geometry={data.leaf} color="#fff"/>
    {close&&<Instanced items={data.seeds} geometry={data.stone} color="#ffd595" shadows={false}/>}
    <Instanced items={data.pearls} shadows={false} geometry={data.stone} color="#ffc477" roughness={.33}/>
    <Instanced items={data.piping} geometry={data.swirl} color={cream} roughness={.64}/>
  </>;
});

const Sector=memo(function Sector({slice,map}:{slice:boolean;map:THREE.Texture}){
  const icing=useFinish('icing');
  const start=slice?-HALF_SLICE:HALF_SLICE;
  const arc=slice?2*HALF_SLICE:TAU-2*HALF_SLICE;
  const glaze=useMemo(()=>{
    const profile=[[RADIUS+.003,HEIGHT-.064],[RADIUS+.008,HEIGHT-.055],[RADIUS+.008,HEIGHT-.022],[RADIUS+.003,HEIGHT-.008],[RADIUS-.012,HEIGHT],[0,HEIGHT]];
    const g=new THREE.LatheGeometry(profile.map(([x,y])=>new THREE.Vector2(x,y)),slice?12:156,start,arc);
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const a=Math.atan2(p.getX(i),p.getZ(i));
      const drip=(.025+.026*Math.cos(7*a)**2)*(.5+.5*Math.cos(28*a))**2;
      if(i%profile.length<2)p.setY(i,p.getY(i)-drip);
    }
    g.computeVertexNormals();return g;
  },[start,arc,slice]);
  return <>
    <mesh position={[0,(HEIGHT-.014)/2,0]} castShadow receiveShadow>
      <cylinderGeometry args={[RADIUS,RADIUS,HEIGHT-.014,slice?10:130,1,false,start,arc]}/>
      <meshStandardMaterial color="#f49399" map={icing} bumpMap={icing} bumpScale={.00065} roughness={.64}/>
    </mesh>
    <mesh geometry={glaze} castShadow receiveShadow><meshStandardMaterial color={cream} roughness={.48}/></mesh>
    {[-1,1].map(sign=><group key={sign} rotation={[0,sign*HALF_SLICE,0]}>
      <mesh position={[0,HEIGHT/2,RADIUS/2]} rotation={[0,-Math.PI/2,0]}>
        <planeGeometry args={[RADIUS,HEIGHT]}/><meshStandardMaterial map={map} side={THREE.DoubleSide} roughness={.91}/>
      </mesh>
    </group>)}
    <Garnish slice={slice}/>
  </>;
});

// Any part of the slice as a solid: cut faces show the sponge and jam
// layers, the outside keeps the pink icing under the cream glaze, the top
// is cream. Groups: 0 cut (layer texture), 1 icing, 2 cream.
function blockGeometry({a0,a1,r0,r1,y0,y1}:CakeBlock){
  const pos:number[][]=[[],[],[]],nor:number[][]=[[],[],[]],uv:number[][]=[[],[],[]];
  const P=(a:number,r:number,y:number)=>new THREE.Vector3(r*Math.sin(a),y,r*Math.cos(a));
  const e1=new THREE.Vector3(),e2=new THREE.Vector3();
  // Two triangles, wound so the face points along the given normal(s).
  const quad=(g:number,v:THREE.Vector3[],n:THREE.Vector3[],t:number[][])=>{
    e1.subVectors(v[1],v[0]);e2.subVectors(v[2],v[0]);
    const order=e1.cross(e2).dot(n[0].clone().add(n[2]))>=0?[0,1,2,0,2,3]:[0,2,1,0,3,2];
    for(const i of order){pos[g].push(v[i].x,v[i].y,v[i].z);nor[g].push(n[i].x,n[i].y,n[i].z);uv[g].push(t[i][0],t[i][1]);}
  };
  const steps=Math.max(3,Math.ceil((a1-a0)/.05)),glaze=HEIGHT-.072,U=498/512;
  const up=new THREE.Vector3(0,1,0),down=new THREE.Vector3(0,-1,0);
  // Horizontal cut faces sample the sponge band so crumbs show.
  const crumbUv=(a:number,r:number)=>[.15+.6*(a-a0)/(a1-a0)*r1/RADIUS,.05+.17*r/RADIUS];
  for(let i=0;i<steps;i++){
    const a=a0+(a1-a0)*i/steps,b=a0+(a1-a0)*(i+1)/steps;
    const na=new THREE.Vector3(Math.sin(a),0,Math.cos(a)),nb=new THREE.Vector3(Math.sin(b),0,Math.cos(b));
    const ua=(a-a0)*r1/RADIUS*.5,ub=(b-a0)*r1/RADIUS*.5;
    // Outside: icing below the glaze line, cream above; or a cut face.
    if(r1>=RADIUS-1e-6){
      const bands:[number,number,number][]=[[y0,Math.min(y1,glaze),1],[Math.max(y0,glaze),y1,2]];
      for(const [lo,hi,g] of bands)if(hi>lo+1e-6)
        quad(g,[P(a,r1,lo),P(b,r1,lo),P(b,r1,hi),P(a,r1,hi)],[na,nb,nb,na],[[ua,lo/HEIGHT],[ub,lo/HEIGHT],[ub,hi/HEIGHT],[ua,hi/HEIGHT]]);
    }else quad(0,[P(a,r1,y0),P(b,r1,y0),P(b,r1,y1),P(a,r1,y1)],[na,nb,nb,na],[[ua,y0/HEIGHT],[ub,y0/HEIGHT],[ub,y1/HEIGHT],[ua,y1/HEIGHT]]);
    if(r0>1e-6){const ia=na.clone().negate(),ib=nb.clone().negate();
      quad(0,[P(a,r0,y0),P(b,r0,y0),P(b,r0,y1),P(a,r0,y1)],[ia,ib,ib,ia],[[ua,y0/HEIGHT],[ub,y0/HEIGHT],[ub,y1/HEIGHT],[ua,y1/HEIGHT]]);}
    const topG=y1>=HEIGHT-1e-6?2:0;
    quad(topG,[P(a,r0,y1),P(b,r0,y1),P(b,r1,y1),P(a,r1,y1)],[up,up,up,up],[crumbUv(a,r0),crumbUv(b,r0),crumbUv(b,r1),crumbUv(a,r1)]);
    quad(0,[P(a,r0,y0),P(b,r0,y0),P(b,r1,y0),P(a,r1,y0)],[down,down,down,down],[crumbUv(a,r0),crumbUv(b,r0),crumbUv(b,r1),crumbUv(a,r1)]);
  }
  // The two radial cut faces show the layers, as on the cake itself.
  for(const [a,sign] of [[a0,-1],[a1,1]] as const){
    const n=new THREE.Vector3(Math.cos(a),0,-Math.sin(a)).multiplyScalar(sign);
    quad(0,[P(a,r0,y0),P(a,r1,y0),P(a,r1,y1),P(a,r0,y1)],[n,n,n,n],[[r0/RADIUS*U,y0/HEIGHT],[r1/RADIUS*U,y0/HEIGHT],[r1/RADIUS*U,y1/HEIGHT],[r0/RADIUS*U,y1/HEIGHT]]);
  }
  const g=new THREE.BufferGeometry(),all=[0,1,2];
  g.setAttribute('position',new THREE.Float32BufferAttribute(all.flatMap(i=>pos[i]),3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(all.flatMap(i=>nor[i]),3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(all.flatMap(i=>uv[i]),2));
  let start=0;for(const i of all){g.addGroup(start,pos[i].length/3,i);start+=pos[i].length/3;}
  return g;
}
const Block=memo(function Block({block}:{block:CakeBlock}){
  const icing=useFinish('icing');
  const geometry=useMemo(()=>blockGeometry(block),[block]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return <mesh geometry={geometry} castShadow receiveShadow>
    <meshStandardMaterial attach="material-0" map={crumb()} roughness={.91}/>
    <meshStandardMaterial attach="material-1" color="#f49399" map={icing} bumpMap={icing} bumpScale={.00065} roughness={.64}/>
    <meshStandardMaterial attach="material-2" color={cream} roughness={.48}/>
  </mesh>;
});
// A bite as it is held: the same block and garnish, centred on the fingers.
export const CakeBite=memo(function CakeBite({index}:{index:number}){
  const centre=useMemo(()=>biteCentre(BITES[index],new THREE.Vector3()),[index]);
  return <group scale={SCALE}><group position={[-centre.x,-centre.y,-centre.z]}>
    <Block block={BITES[index]}/>{index===1&&<Garnish slice part="top"/>}
  </group></group>;
});

function Knife({time,startAt,still}:{time:Clock;startAt:number;still:boolean}){
  const handle=useRef<THREE.Group>(null);
  const shape=useMemo(()=>{
    const s=new THREE.Shape();
    s.moveTo(.036,-.135);s.lineTo(.036,-GRIP);
    s.quadraticCurveTo(-.07,-GRIP+.02,-.075,-GRIP+.17);
    s.lineTo(-.075,-.135);s.closePath();return s;
  },[]);
  useFrame(()=>{
    const t=startAt?(time.current-startAt)/1000:-2;
    const {x,y,z,angle,roll,pitch}=cakeMotion(t,still);
    handle.current!.position.set(x,y,z);
    handle.current!.rotation.set(pitch,angle,roll,'YXZ');
  });
  return <group ref={handle}><group scale={SCALE}>
    <mesh rotation={[Math.PI/2,Math.PI/2,0]} position={[-.004,0,0]} castShadow>
      <extrudeGeometry args={[shape,{depth:.008,bevelSize:.002,bevelThickness:.002,bevelSegments:2}]}/>
      <meshStandardMaterial color="#e2edf7" metalness={.31} roughness={.24}/>
    </mesh>
    <mesh position={[0,-.069,-.421]}><boxGeometry args={[.012,.01,.568]}/><meshStandardMaterial color="#fffaf1" roughness={.17}/></mesh>
    <group rotation={[Math.PI/2,0,0]}>
      <mesh castShadow><capsuleGeometry args={[.034,.26,6,16]}/><meshStandardMaterial color="#573028" roughness={.34}/></mesh>
      {[-.146,-.128,.126,.142].map(z=><mesh key={z} position={[0,z,0]}>
        <cylinderGeometry args={[.036,.036,.009,20]}/><meshStandardMaterial color="#ffcb75" metalness={.45} roughness={.27}/>
      </mesh>)}
    </group>
  </group></group>;
}

// A thin score remains in the icing when the first stroke lifts away.
const CutMarks=memo(function CutMarks({time,startAt}:{time:Clock;startAt:number}){
  const left=useRef<THREE.Group>(null),right=useRef<THREE.Group>(null);
  const crumbs=useRef<THREE.Group>(null);
  const bits=useMemo(()=>Array.from({length:29},(_,i)=>{
    const z=.31+seeded(i*5)*.32;
    const x=(i%2?1:-1)*(.015+seeded(i)*.109);
    const r=.003+seeded(i*3)*.006;
    return {p:[x,r*.63,z],s:[r,r*.72,r],color:i%3?'#dfa463':'#c95a48'};
  }),[]);
  const sphere=useMemo(()=>new THREE.IcosahedronGeometry(1,0),[]);
  useFrame(()=>{
    const age=(time.current-startAt)/1000;
    left.current!.visible=age>3.5&&age<7.54;
    right.current!.visible=age>6.58&&age<7.54;
    crumbs.current!.scale.setScalar(step(age,7.44,8.3));
  });
  return <group>
    {[-1,1].map(side=><group key={side} ref={side<0?left:right} rotation={[0,side*HALF_SLICE,0]}>
      <mesh position={[0,HEIGHT+.0005,.245]}>
        <boxGeometry args={[.006,.001,.49]}/><meshStandardMaterial color="#aa644c"/>
      </mesh>
    </group>)}
    <group ref={crumbs}><Instanced geometry={sphere} items={bits} color="#fff"/></group>
  </group>;
});

// A porcelain pedestal stand: a foot, a slender stem and a gilt-rimmed plate.
const CakeStand=memo(function CakeStand(){
  const profile=useMemo(()=>[[0,0],[.105,0],[.108,.006],[.096,.013],[.045,.022],[.024,.032],[.018,.06],[.022,.074],
    [.06,BASE-TABLE_TOP-.02],[.228,BASE-TABLE_TOP-.012],[.232,BASE-TABLE_TOP-.004],[.226,BASE-TABLE_TOP],[0,BASE-TABLE_TOP]]
    .map(([r,y])=>new THREE.Vector2(r,y)),[]);
  return <group position={[0,TABLE_TOP,0]}>
    <SoftShadow y={.002} width={.56} opacity={.6}/>
    <mesh castShadow receiveShadow><latheGeometry args={[profile,72]}/><meshStandardMaterial color="#f7e9db" roughness={.31}/></mesh>
    {[.214,.229].map(r=><mesh key={r} position={[0,BASE-TABLE_TOP-.002,0]} rotation={[Math.PI/2,0,0]}>
      <torusGeometry args={[r,.0024,6,72]}/><meshStandardMaterial color="#ebb965" metalness={.39} roughness={.27}/>
    </mesh>)}
  </group>;
});

export function BirthdayCake({ceremony,serverTime,reducedMotion,fed=[],feeding=null}:{
  ceremony?:Ceremony;serverTime:Clock;reducedMotion:boolean;
  // Who has fed so far, in order, and a feeding moment in progress.
  fed?:Role[];feeding?:{from:Role;startAt:number}|null
}){
  const wedge=useRef<THREE.Group>(null);
  const bites=useRef<(THREE.Group|null)[]>([]);
  const map=crumb();
  const start=ceremony?.startAt??0;
  const blown=useRef(0);
  if(ceremony?.phase==='lit'||ceremony?.phase==='waiting')blown.current=0;
  else if(ceremony?.phase==='blown'&&!blown.current)blown.current=serverTime.current;
  useFrame(()=>{
    const t=ceremony?.phase==='complete'?11:start?(serverTime.current-start)/1000:-2;
    wedge.current!.position.z=cakeMotion(t,reducedMotion).slide;
    // A bite leaves the slice the moment the feeder's fingers lift it.
    BITES.forEach((_,i)=>{
      const g=bites.current[i];if(!g)return;
      const who=fed[i],lifting=!!who&&feeding?.from===who&&serverTime.current<feeding.startAt+FEED.pick*1000;
      g.visible=!who||lifting;
    });
  });
  return <>
    <group position={[0,0,CENTER]}>
      <CakeStand/>
      <SoftShadow y={BASE+.001} width={.43} opacity={.49}/>
      <group position={[0,BASE,0]} scale={SCALE}>
        <Sector slice={false} map={map}/>
        <group ref={wedge}>
          <Block block={SLICE_BASE}/><Garnish slice part="base"/>
          {BITES.map((b,i)=><group key={i} ref={g=>{bites.current[i]=g;}}><Block block={b}/>{i===1&&<Garnish slice part="top"/>}</group>)}
        </group>
        {!!start&&<CutMarks time={serverTime} startAt={start}/>}
        <Candles time={serverTime} still={reducedMotion} litAt={ceremony?.litAt??0} blownAt={blown.current||start}/>
      </group>
    </group>
    <Knife time={serverTime} startAt={start} still={reducedMotion}/>
  </>;
}
