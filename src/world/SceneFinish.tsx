import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

// A soft contact patch grounds objects even with real-time shadows disabled.
export function SoftShadow({y,width,depth=width,opacity=.55}:{y:number;width:number;depth?:number;opacity?:number}) {
  return <mesh position={[0,y,0]} rotation={[-Math.PI/2,0,0]} renderOrder={-1}>
    <planeGeometry args={[width,depth]}/>
    <shaderMaterial transparent depthWrite={false} uniforms={{strength:{value:opacity}}}
      vertexShader={`varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`}
      fragmentShader={`varying vec2 v;uniform float strength;void main(){float r=length(v);gl_FragColor=vec4(.065,.022,.08,strength*(1.-smoothstep(.15,1.,r)));}`}/>
  </mesh>;
}

// Ground contact for small, static props in one transparent pass per batch.
// The dark edge is baked into each patch, independent of shadow-map quality.
export function ContactPatches({items}:{items:{p:number[];s:number[];r?:number[]}[]}){
  const mesh=useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(()=>{
    const xform=new THREE.Object3D(),batch=mesh.current!;
    items.forEach(({p,s,r},i)=>{
      xform.position.fromArray(p);
      xform.rotation.set(-Math.PI/2,r?.[1]??0,0,'YXZ');
      xform.scale.set(s[0]*2.75,s[2]*2.75,1);
      xform.updateMatrix();batch.setMatrixAt(i,xform.matrix);
    });
    batch.instanceMatrix.needsUpdate=true;batch.computeBoundingSphere();
  },[items]);
  return <instancedMesh ref={mesh} args={[undefined,undefined,items.length]} renderOrder={-2}>
    <planeGeometry/>
    <shaderMaterial transparent depthWrite={false}
      vertexShader={`varying vec2 v;void main(){
        v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`}
      fragmentShader={`varying vec2 v;void main(){
        gl_FragColor=vec4(.028,.016,.047,.67*(1.-smoothstep(.36,1.,dot(v,v))));
      }`}/>
  </instancedMesh>;
}

// Small local textures add surface variation without downloads or large assets.
export function useSurfaceTexture(kind: 'grass' | 'linen' | 'meadow') {
  const texture=useMemo(()=>{
    const isGround=kind!=='linen';
    const size=isGround?512:256;
    const canvas=document.createElement('canvas');canvas.width=size;canvas.height=size;
    const ctx=canvas.getContext('2d')!;
    const pixels=ctx.createImageData(size,size);
    let seed=kind==='grass'?27183:6811;
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const i=(y*size+x)*4;
      const broad=Math.sin(x/23)*Math.sin(y/39)*5+Math.sin((x+y)/51)*3;
      const weave=kind==='linen'?((x%4===0||y%4===0)?-12:0):0;
      const brightness=kind==='meadow'
        ? Math.round(211+random()*54-27+3.8*broad+12*Math.cos(x/9+y/7))
        : Math.round(236+random()*15-7+weave+(kind==='grass'?broad:0));
      pixels.data[i]=brightness;pixels.data[i+1]=brightness;pixels.data[i+2]=brightness;pixels.data[i+3]=255;
    }
    ctx.putImageData(pixels,0,0);
    if(isGround)for(let i=0;i<(kind==='meadow'?3900:1600);i++){
      const x=random()*size,y=random()*size;
      ctx.strokeStyle=i%3===0?'rgba(162,164,134,.14)':'rgba(81,99,66,.12)';
      ctx.lineWidth=(kind==='meadow'?1.4:.7)+random()*.6;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+(random()-.5)*4,y+3+random()*9);ctx.stroke();
    }
    const result=new THREE.CanvasTexture(canvas);
    result.wrapS=result.wrapT=THREE.RepeatWrapping;
    result.repeat.set(isGround?35:5,kind==='grass'?9.3:kind==='meadow'?18:5);
    result.colorSpace=THREE.SRGBColorSpace;
    result.anisotropy=4;
    return result;
  },[kind]);
  useEffect(()=>()=>texture.dispose(),[texture]);
  return texture;
}

export function LightHalos({ positions, size=.56 }: {size?:number;positions:{p:number[]}[]}) {
  const mesh=useRef<THREE.InstancedMesh>(null);
  useEffect(()=>{
    if(!mesh.current)return;
    const transform=new THREE.Matrix4();
    positions.forEach(({p},i)=>{transform.makeTranslation(p[0],p[1],p[2]);mesh.current!.setMatrixAt(i,transform);});
    mesh.current.instanceMatrix.needsUpdate=true;
    mesh.current.computeBoundingSphere();
  },[positions]);
  return <instancedMesh ref={mesh} args={[undefined,undefined,positions.length]} renderOrder={2}>
    <planeGeometry args={[size,size]}/>
    <shaderMaterial transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false}
      vertexShader={`varying vec2 vUv;void main(){vUv=uv;vec4 center=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);center.xy+=position.xy;gl_Position=projectionMatrix*center;}`}
      fragmentShader={`varying vec2 vUv;void main(){float r=length(vUv-.5);float glow=exp(-r*r*29.)*(1.-smoothstep(.30,.5,r));gl_FragColor=vec4(1.,.70,.36,glow*.19);}`}/>
  </instancedMesh>;
}
