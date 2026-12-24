import { memo, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { Instanced, seeded } from './SceneObjects';
import { ContactPatches, LightHalos, SoftShadow } from './SceneFinish';
import type { Quality } from '../../shared/types';

type Item={p:number[];s?:number[];r?:number[];color?:string};
const tau=Math.PI*2;
const leafColors=['#37694b','#437554','#244954','#799558','#638561'];
const petals=['#ffb0bd','#ef6987','#ffe7bb','#edb3cf','#e1bcf0'];

// A curled petal, reused for the leaves of the garden and the table bouquet.
function tiltOut(tilt:number,angle:number){
  const e=new THREE.Euler(tilt,angle,0,'YXZ').reorder('XYZ');
  return [e.x,e.y,e.z];
}

function petal(simple=false){
  const geometry=new THREE.PlaneGeometry(2,2,2,simple?2:4).rotateX(-Math.PI/2);
  const p=geometry.attributes.position;
  for(let i=0;i<p.count;i++){
    const z=p.getZ(i),x=p.getX(i);
    p.setXYZ(i,x*Math.sqrt(Math.max(.02,1-z*z))*(1+z*.27),x*x*(1-z*z)*.2+z*z*.25,z);
  }
  geometry.computeVertexNormals();return geometry;
}

export const Border=memo(function Border({quality}:{quality:Quality}){
  const data=useMemo(()=>{
    const shade:{p:number[];s:number[]}[]=[];
    const flowers:Item[]=[],leaves:Item[]=[],centers:Item[]=[],stems:Item[]=[],distant:Item[]=[];
    function bloom(i:number,x:number,z:number,y:number){
      stems.push({p:[x,y*.5-.02,z],s:[.009,y+.03,.009]});
      const r=.056+seeded(i+82)*.047;
      const a=i*1.63;
      const tilt=.16+seeded(i+150)*.6;
      const basis=new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt,a,0,'YXZ'));
      for(let j=0;j<7;j++){
        const turn=j*tau/7;
        const orientation=basis.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-.34,turn,0,'YXZ')));
        const point=new THREE.Vector3(0,0,r*.64).applyQuaternion(orientation);
        const e=new THREE.Euler().setFromQuaternion(orientation);
        flowers.push({p:[x+point.x,y+point.y,z+point.z],s:[r*.47,r*.67,r*.76],r:[e.x,e.y,e.z],color:petals[i%5]});
      }
      centers.push({p:[x,y+.009,z],s:[r*.42,r*.34,r*.42],color:i%3?'#f7bb57':'#b45d36'});
    }
    for(let i=0;i<440;i++){
      const a=seeded(i*11)*tau,r=4.8+seeded(i*11+1)*2.2;
      const x=r*Math.sin(a),z=r*Math.cos(a);
      if(Math.abs(x)<1.86||Math.abs(z)<1.19||Math.abs(z-5)<1.05&&x>4)continue;
      const height=.17+seeded(i*11+2)*.22;
      shade.push({p:[x,-.027,z],s:[.31,.1,.29]});
      for(let j=0;j<(quality==='low'?5:9);j++){
        const b=j*2.4+a;
        leaves.push({p:[x+.092*Math.sin(b),height*.36,z+.092*Math.cos(b)],s:[.069,.078,height*.67],
          r:tiltOut(-.6-seeded(i+j)*.35,b),color:leafColors[(i+j)%5]});
      }
      if(i%4!==0)bloom(i,x,z,height+.048);
    }
    // Loosely staggered rows past the paths hide the edge of the ground.
    for(let i=0;i<245;i++){
      const a=seeded(i*3)*tau,r=21+seeded(i*3+1)*11;
      const x=r*Math.sin(a),z=r*Math.cos(a);
      if(z< -13.6)continue;
      const h=.42+seeded(i*3+2)*.73;
      distant.push({p:[x,h*.24,z],s:[1.8,h*.67,1.63],color:['#1e3437','#22363c','#433451','#29253f'][i%4]});
    }
    return {flowers,leaves,centers,stems,distant,shade,blade:petal(quality==='low'),disk:new THREE.IcosahedronGeometry(1,0),
      stalk:new THREE.CylinderGeometry(.62,1,1,5),crown:new THREE.IcosahedronGeometry(1,0)};
  },[quality]);
  return <>
    <ContactPatches items={data.shade}/>
    <Instanced items={data.distant} geometry={data.crown} color="white" shadows={false}/>
    <Instanced items={data.leaves} geometry={data.blade} color="white" double shadows={false}/>
    <Instanced items={data.stems} geometry={data.stalk} color="#40784d"/>
    <Instanced items={data.flowers} geometry={data.blade} color="white" double shadows={false}/>
    <Instanced items={data.centers} geometry={data.disk} color="white"/>
  </>;
});

export const Drapery=memo(function Drapery(){
  const data=useMemo(()=>{
    const cloth=new THREE.CylinderGeometry(1,1,1,240,14,true);
    const pos=cloth.attributes.position;
    for(let i=0;i<pos.count;i++){
      const a=Math.atan2(pos.getX(i),pos.getZ(i));
      const f=.5-pos.getY(i),swag=Math.sin(a*6)**2;
      const ripple=.025*Math.cos(36*a)+.008*Math.sin(72*a);
      const r=1.321+f*(.05+ripple)+.017*Math.sin(f*Math.PI);
      pos.setXYZ(i,r*Math.sin(a),.874-f*(.394+.109*swag),r*Math.cos(a));
    }
    cloth.computeVertexNormals();
    const trim:Item[]=[],posies:Item[]=[],seeds:Item[]=[],leaves:Item[]=[];
    for(let i=0;i<192;i++){
      const a=i*tau/192;
      const r=1.366+.024*Math.cos(36*a)+.008*Math.sin(72*a);
      trim.push({p:[r*Math.sin(a),.528-.106*Math.sin(a*6)**2,r*Math.cos(a)],s:[.026,.023,.026],
        color:i%16?'#ffe5c5':'#efaa66'});
    }
    for(let i=0;i<14;i++){
      const a=i*2.399,r=.038*Math.sqrt(i),b=.29+seeded(i)*.22;
      const x=r*Math.sin(a),y=.354-r*.53,z=r*Math.cos(a);
      for(let j=0;j<13;j++){
        const angle=j*2.4,rad=.055*(1-j/15);
        posies.push({p:[x+rad*Math.sin(angle),y+j*.003,z+rad*Math.cos(angle)],s:[.033,.041,.037],
          r:tiltOut(-b-j*.067,angle),color:['#fff0c9','#ff8997','#de4975','#fff0d9'][i%4]});
      }
      seeds.push({p:[x,y+.047,z],s:[.021,.02,.021]});
      leaves.push({p:[x,.225,z],s:[.044,.06,.123],r:tiltOut(-.22,a),color:leafColors[i%5]});
    }
    return {cloth,trim,posies,seeds,leaves,round:new THREE.SphereGeometry(1,7,4),petal:petal(),
      vase:[[0,0],[.082,0],[.09,.014],[.09,.042],[.123,.097],[.124,.14],[.083,.192],[.082,.215],[.102,.221]].map(v=>new THREE.Vector2(...v))};
  },[]);
  return <>
    <mesh geometry={data.cloth} receiveShadow castShadow>
      <meshStandardMaterial color="#bb596e" roughness={.45} metalness={.12} side={THREE.DoubleSide}/>
    </mesh>
    <Instanced geometry={data.round} shadows={false} items={data.trim} color="#fff" roughness={.35}/>
    <group position={[-.96,.876,-.35]}>
      <SoftShadow y={.001} width={.51} opacity={.6}/>
      <mesh castShadow><latheGeometry args={[data.vase,36]}/><meshStandardMaterial color="#d69a53" roughness={.29} metalness={.38}/></mesh>
      <Instanced geometry={data.petal} double items={data.posies} color="#fff"/>
      <Instanced geometry={data.round} items={data.seeds} color="#e5a036"/>
      <Instanced geometry={data.petal} double items={data.leaves} color="#fff"/>
    </group>
  </>;
});

// One draw call for pools of candlelight. No extra shadow maps on phones.
export const PathLight=memo(function PathLight(){
  const lights=useMemo(()=>{
    const list:Item[]=[];
    for(const s of [-1,1]){
      for(let j=0;j<9;j++)list.push({p:[s*2.38,.27,4.45+j]});
      for(let j=0;j<12;j++)list.push({p:[s*(j<5?1.4:2.18),.27,-4-j*.78]});
      for(const [x,z] of [[4.1,2.7],[3.8,-3],[2.42,7],[1.85,-12]])list.push({p:[s*x,.38,z]});
    }
    const g=new THREE.PlaneGeometry(2.37,2.37).rotateX(-Math.PI/2);
    const m=new THREE.InstancedMesh(g,new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
      vertexShader:`varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 v;void main(){float glow=exp(-5.*dot(v,v));gl_FragColor=vec4(1.,.49,.15,.36*glow);}`
    }),list.length);
    list.forEach(({p:[x,,z]},i)=>m.setMatrixAt(i,new THREE.Matrix4().makeTranslation(x,Math.hypot(x,z)<4.65?.023:-.027,z)));
    return {list,m};
  },[]);
  useEffect(()=>()=>{lights.m.geometry.dispose();lights.m.material.dispose();lights.m.dispose()},[lights]);
  return <><primitive object={lights.m}/><LightHalos positions={lights.list} size={1.02}/></>;
});
