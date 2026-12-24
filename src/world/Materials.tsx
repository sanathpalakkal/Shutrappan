import { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';

// Small local maps use the mesh UVs, including the folds of the garments.
type Finish='wood'|'limestone'|'terrace'|'silk'|'hair'|'icing';
export function useFinish(kind:Finish) {
  const map=useMemo(()=>{
    const size=kind==='terrace'?1024:kind==='icing'?128:256;
    const c=document.createElement('canvas');c.width=c.height=size;
    const g=c.getContext('2d')!,pixels=g.createImageData(size,size);
    const tau=2*Math.PI;
    const cloth=kind==='silk';
    const stone=kind==='limestone'||kind==='terrace';
    const fibers=Array.from({length:size},(_,i)=>(.5+.5*Math.sin(142*i)*Math.cos(51*i)));
    let seed=345;
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const u=x/size*tau,v=y/size*tau,r=seed/4294967296-.5;
      let value=238+r*23;
      if(kind==='wood'){
        const grain=v+.23*Math.sin(u)+.12*Math.cos(u*2+v*2)+.03*Math.sin(u*8+v);
        value=203+16*Math.sin(6*grain)+9*Math.sin(22*grain)+r*28;
      }else if(stone){
        const vein=Math.sin(4*u+2*v+2*Math.sin(v*2+.7*Math.sin(u))+Math.cos(u*9+v)*.3);
        value=217+r*40+11*Math.cos(u+v*3)+11*Math.cos(5*u-v*4)+8*vein-22*vein**16;
      }else if(kind==='hair'){
        value=158+86*fibers[(x+Math.floor(4*Math.sin(v+u))+size)%size]+r*10;
      }else if(cloth)value=225+r*22+9*Math.sin(u*64)*Math.cos(v*64);
      const j=(y*size+x)*4;
      pixels.data[j]=pixels.data[j+1]=pixels.data[j+2]=value;pixels.data[j+3]=255;
    }
    g.putImageData(pixels,0,0);
    if(kind==='terrace'){
      g.translate(size/2,size/2);
      g.lineWidth=2;g.strokeStyle='#4d393a8c';
      for(let i=0;i<10;i++){
        const r=51.2*(i+1),n=(i+1)*6;
        g.beginPath();g.arc(0,0,r,0,tau);g.stroke();
        for(let j=0;j<n;j++){
          g.rotate(tau/n);g.beginPath();g.moveTo(0,r-51.2);g.lineTo(0,r);g.stroke();
        }
        g.rotate(.15);
      }
      g.strokeStyle='#fff6cf';g.lineWidth=4;
      for(const r of [428,474,494]){g.beginPath();g.arc(0,0,r,0,tau);g.stroke();}
      for(let j=0;j<80;j++){
        g.rotate(tau/80);g.beginPath();g.ellipse(0,451,9,20,.55,0,tau);g.stroke();
      }
    }
    if(cloth){
      g.strokeStyle='#fff7d567';g.lineWidth=1.6;
      for(let y=16;y<256;y+=32)for(let x=16;x<256;x+=32){
        g.save();g.translate(x,y);
        for(let i=0;i<4;i++){
          g.rotate(tau/4);g.beginPath();g.ellipse(0,5,2.9,5,0,0,tau);g.stroke();
        }
        g.restore();
      }
    }
    const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
    tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.anisotropy=4;
    if(cloth)tex.repeat.set(3,1.6);
    if(kind==='wood')tex.repeat.set(2,1);
    if(kind==='icing')tex.repeat.set(9,1);
    return tex;
  },[kind]);
  useEffect(()=>()=>map.dispose(),[map]);
  return map;
}

// Static sky and festoon radiance for the standard materials. Three prefilters
// this small HDR map once. No cubemap camera or reflection pass during play.
function gardenRadiance(){
  const w=256,h=128,pixels=new Uint16Array(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const phi=x/w*Math.PI*2,lat=(y/h-.5)*Math.PI;
    const sky=Math.max(0,Math.sin(lat));
    const glow=Math.exp(-Math.abs(lat-.09)*4);
    const strip=Math.exp(-((lat-.47-.14*Math.cos(phi*4))**2)*90);
    const lamp=strip*(.22+7*Math.max(0,Math.cos(phi*22))**12);
    const rgb=[.056+.14*sky+.51*glow+lamp,.033+.21*sky+.27*glow+lamp*.6,.033+.46*sky+.33*glow+lamp*.25,1];
    for(let i=0;i<4;i++)pixels[(y*w+x)*4+i]=THREE.DataUtils.toHalfFloat(rgb[i]);
  }
  const map=new THREE.DataTexture(pixels,w,h,THREE.RGBAFormat,THREE.HalfFloatType);
  map.mapping=THREE.EquirectangularReflectionMapping;
  map.magFilter=map.minFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}

export function GardenReflections(){
  const scene=useThree(state=>state.scene);
  useEffect(()=>{
    const map=gardenRadiance(),previous=scene.environment,level=scene.environmentIntensity;
    scene.environment=map;scene.environmentIntensity=.54;
    return ()=>{scene.environment=previous;scene.environmentIntensity=level;map.dispose();};
  },[scene]);
  return null;
}

