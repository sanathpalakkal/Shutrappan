import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Quality } from '../../shared/types';
import { REST } from '../../shared/rest';
import { Instanced, seeded, TREE_POSITIONS } from './SceneObjects';
import { LightHalos } from './SceneFinish';

type Piece={p:number[];s?:number[];r?:number[];color?:string};
const tau=2*Math.PI;

// Cutouts of small sprays, distributed in three dimensions around each branch.
// Alpha testing avoids sorting translucent layers and keeps the silhouettes crisp.
function spray(){
  const c=document.createElement('canvas');c.width=c.height=256;
  const ctx=c.getContext('2d')!;
  ctx.lineCap='round';
  function twig(x:number,y:number,angle:number,len:number,depth:number,seed:number) {
    const u=x+Math.cos(angle)*len,v=y+Math.sin(angle)*len;
    if(depth===0){
      ctx.save();ctx.translate(x,y);ctx.rotate(angle);
      ctx.fillStyle=['#9ea491','#bcc7b1','#edf3d0','#ffe0b2','#aebb9d'][seed%5];
      ctx.beginPath();ctx.moveTo(-4,0);ctx.bezierCurveTo(4,-13,14,-8,len,-2);
      ctx.quadraticCurveTo(9,11,-4,0);ctx.fill();
      ctx.restore();return;
    }
    ctx.strokeStyle=depth===3?'#6a5741':'#90a57b';ctx.lineWidth=depth+1;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
    for(let i=0;i<6;i++){
      const f=.19+i*.151;
      twig(x+f*(u-x),y+f*(v-y),angle+(i%2?1:-1)*(.36+seeded(seed+i)*.99),len*.68,depth-1,seed*7+i);
    }
  }
  twig(126,222,-1.56,93,3,47);
  const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;
  return map;
}

export const Orchard=memo(function Orchard({quality,still}:{quality:Quality;still:boolean}){
  const sprays=useRef<THREE.Mesh>(null);
  const map=useMemo(spray,[]);
  const data=useMemo(()=>{
    const wood:Piece[]=[],bulbs:Piece[]=[],grassPos:number[]=[],grassColor:number[]=[];
    const pos:number[]=[],uv:number[]=[],indices:number[]=[],colors:number[]=[];
    const basis=new THREE.Object3D(),p=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
    const canopy=['#206058','#35644e','#69845b','#374952','#2e655d','#345044'].map(c=>new THREE.Color(c));
    function branch(a:THREE.Vector3,b:THREE.Vector3,w:number){
      const r=new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(up,p.subVectors(b,a).normalize()));
      wood.push({p:a.clone().lerp(b,.5).toArray(),s:[w,a.distanceTo(b)+.055,w],r:[r.x,r.y,r.z]});
    }
    TREE_POSITIONS.forEach(([x,,z],t)=>{
      const root=new THREE.Vector3(x,-.18,z),h=4+seeded(t+14)*1.75;
      const fork=root.clone().add(new THREE.Vector3(seeded(t)-.5,h*.60,.23));
      branch(root,fork,.34);
      for(let i=0;i<9;i++){
        const a=i*2.4+t,d=i===0?.2:1.6+seeded(t*10+i);
        const start=root.clone().lerp(fork,.69+.3*seeded(i+34));
        const tip=new THREE.Vector3(x+d*Math.cos(a),h+1.5-d*.46+.65*seeded(i*5+t),z+d*Math.sin(a));
        const bend=tip.clone().lerp(start,.48);bend.y-=.48;
        branch(start,bend,.142);branch(bend,tip,.091);
        for(let j=0;j<(quality==='low'?13:quality==='high'?25:18);j++){
          const k=1234*t+i*47+j;
          const angle=2.4*j,dist=1.68*Math.sqrt(seeded(k+2341)),w=1.68+seeded(k)*1.04;
          basis.position.set(tip.x+Math.cos(angle)*dist,tip.y+seeded(k+871)*1.74-dist*.55,tip.z+Math.sin(angle)*dist);
          basis.rotation.set(seeded(k+93)*2-1,angle,3*seeded(k+331)-1.5,'YXZ');
          basis.scale.set(w,w*.91,1);basis.updateMatrix();
          const color=canopy[k%canopy.length];
          const n=pos.length/3;
          for(let v=0;v<4;v++){
            const u=v%2,y=v>>1;
            pos.push(...p.set(u-.5,y-.5,0).applyMatrix4(basis.matrix).toArray());
            uv.push(u,y);
            colors.push(...color.clone().multiplyScalar(y?1.3:.43).toArray());
          }
          indices.push(n,n+1,n+2,n+2,n+1,n+3);
        }
      }
      for(let j=0;j<34;j++){
        const a=j*1.14;
        bulbs.push({p:root.clone().lerp(fork,.19+.8*j/34).add(p.set(.32*Math.cos(a),0,.32*Math.sin(a))).toArray()});
      }
    });
    // A lower layer of small foliage breaks up the hedge behind the entrance.
    for(let i=0;i<560;i++){
      const angle=i*2.39996,dist=17.5+seeded(4*i)*4.9;
      const x=Math.sin(angle)*dist,z=Math.cos(angle)*dist;
      if(z<-13.6)continue;
      const w=1.5+seeded(i*8)*1.3,h=1.23+seeded(i*4+1)*1.3;
      const base=pos.length/3,tint=canopy[i%6];
      for(let j=0;j<4;j++){
        const u=j%2,y=j>>1;
        const dx=w*(u-.5),yaw=angle+.92*Math.sin(i);
        pos.push(x+Math.cos(yaw)*dx,y*h-.31,z-Math.sin(yaw)*dx);
        uv.push(u,y);
        colors.push(...tint.clone().multiplyScalar(y?.86:.15).toArray());
      }
      indices.push(base,base+1,base+2,base+2,base+1,base+3);
    }
    // Multiple bent blades per clump share one color-only draw.
    const color=new THREE.Color();
    for(let i=0;i<(quality==='low'?2150:quality==='high'?5800:3700);i++){
      const x=seeded(i*11)*34-17,z=seeded(i*11+1)*28-14;
      if(Math.hypot(x,z)<4.72||Math.abs(x)<(z>0?1.33:1.25))continue;
      if(Math.abs(Math.abs(x)-2.42)<.3&&Math.abs(z-7)<.33)continue;
      if(Math.abs(x-REST[0])<.95&&Math.abs(z-REST[2])<1.2)continue; // Tall blades would grow through anyone lying here.
      const h=.058+.122*seeded(i*11+2);
      color.set(['#526840','#55704a','#324d44','#826c4b'][i%4]);
      for(let j=0;j<5;j++){
        const a=i+j*2.4,dx=Math.cos(a),dz=Math.sin(a);
        grassPos.push(x+.02*dx,-.036,z+.02*dz,x-.02*dx,-.036,z-.02*dz,x+.102*dz,h*(.6+.4*Math.cos(a*4)),z-.102*dx);
        grassColor.push(.009,.026,.016,.012,.03,.016,...color.toArray());
      }
    }
    const leaves=new THREE.BufferGeometry();
    leaves.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    leaves.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    leaves.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    leaves.setIndex(indices);
    const grass=new THREE.BufferGeometry();
    grass.setAttribute('position',new THREE.Float32BufferAttribute(grassPos,3));
    grass.setAttribute('color',new THREE.Float32BufferAttribute(grassColor,3));
    return {wood,bulbs,grass,leaves};
  },[quality]);
  const branch=useMemo(()=>new THREE.CylinderGeometry(.53,1,1,7),[]);
  const lamp=useMemo(()=>new THREE.IcosahedronGeometry(.035,0),[]);
  useEffect(()=>()=>map.dispose(),[map]);
  useFrame(({clock})=>{
    if(sprays.current)sprays.current.rotation.z=still?0:Math.sin(clock.elapsedTime*.62)*.0019;
  });
  return <>
    <Instanced items={data.wood} geometry={branch} color="#503b32"/>
    <mesh ref={sprays} geometry={data.leaves}>
      <meshBasicMaterial map={map} alphaTest={.34} side={THREE.DoubleSide} vertexColors toneMapped={false}/>
    </mesh>
    <mesh geometry={data.grass}><meshBasicMaterial side={THREE.DoubleSide} vertexColors toneMapped={false}/></mesh>
    <Instanced items={data.bulbs} geometry={lamp} color="#fff6da" emissive="#ffab4b" emissiveIntensity={4} shadows={false}/>
    <LightHalos positions={data.bulbs} size={.55}/>
  </>;
});

