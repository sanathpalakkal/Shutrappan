import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useFinish } from './Materials';
import { makeHair } from './Hairstyles';

const tau=Math.PI*2;
const {smoothstep,lerp}=THREE.MathUtils;

// The face, brows, lids and smile share the same curved surface.
// All dimensions are in head space. Positive Z points out of the face.
function jaw(y:number,woman:boolean){
  const chin=Math.max(-y,0);
  const cheek=Math.exp(-((y+.196)**2)*16);
  return woman
    ? 1-.222*chin-.143*smoothstep(chin,-.014,.645)-.018*cheek
    : 1+.044*cheek-.132*chin+.016*Math.exp(-((y+.59)**2)*26);
}
function relief(x:number,y:number,woman:boolean){
  const l=Math.abs(x);
  const mound=(u:number,v:number,w:number,h:number)=>Math.exp(-(((l-u)/w)**2+((y-v)/h)**2));
  const nose=.105*mound(0,-.052,.139,.301)
    +(woman?.112:.15)*mound(0,-.204,woman?.118:.144,.099)
    +.091*mound(woman?.117:.134,-.226,.075,.073);
  const eyes=.091*mound(.35,.204,.33,.123)-.097*mound(.37,-.014,.26,.143);
  const cheeks=woman ? .073*mound(.49,-.214,.257,.187) : .116*mound(.524,-.256,.276,.205);
  const smile=(woman?.091:.103)*mound(0,-.482,.43,.204)-.034*mound(woman?.285:.328,-.391,.063,.064);
  const chin=woman ? .145*mound(0,-.74,.355,.174) : .169*mound(0,-.716,.414,.212);
  return nose+eyes+cheeks+smile+chin;
}
function front(x:number,y:number,woman:boolean){
  const depth=Math.sqrt(Math.max(0,1-(x/jaw(y,woman))**2-y*y));
  return depth*.936+relief(x,y,woman)*smoothstep(depth,0,.38);
}
function sculpt(woman:boolean){
  const g=new THREE.SphereGeometry(1,96,64,-Math.PI/2);
  const {position:p,uv}=g.attributes;
  for(let i=0;i<p.count;i++){
    const y=p.getY(i),z=p.getZ(i),x=p.getX(i)*jaw(y,woman);
    let width=x,height=y,depth=z>0?front(x,y,woman):z*1.022;
    if(woman&&y<-.11){
      // Lift the underside toward the ears, leaving a rounded chin in
      // front of the neck. The forward shift begins below the lower lip.
      const underJaw=1-smoothstep(z,.087,.575);
      width*=1-.044*smoothstep(-y,.11,.54)*underJaw;
      height+=.031*smoothstep(-y,.48,1)
        +.277*smoothstep(-y,.355,1.046)*underJaw;
      depth+=.151*smoothstep(-y,.54,.96)*smoothstep(z,-.29,.42);
    }
    p.setXYZ(i,width,height,depth);
    // Let the temples continue into the plain edge of the skin texture.
    uv.setXY(i,.5+x*.46,.5+y*.46+Math.min(0,z)*.95);
  }
  g.computeVertexNormals();return g;
}

function pigment(paint:(c:CanvasRenderingContext2D)=>void,size=512){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
  const c=canvas.getContext('2d')!;
  c.translate(size/2,size/2);c.scale(size/512,size/512);
  paint(c);
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  return map;
}

function complexion(skin:string,woman:boolean){
  return pigment(c=>{
    c.fillStyle=skin;c.fillRect(-256,-256,512,512);
    function shade(x:number,y:number,w:number,h:number,color:string){
      c.save();c.translate(x*235.52,-y*235.52);c.scale(w*235.52,h*235.52);
      const g=c.createRadialGradient(0,0,0,0,0,1);
      g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
      c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
    }
    shade(0,.727,.97,.324,'#55282769');
    shade(0,.36,.36,.315,'#ffe1ad29');
    shade(0,-.48,.38,.144,'#8a3d3040');
    shade(0,-.235,.226,.136,'#dc6f5c83');
    shade(0,-.29,.191,.063,woman?'#6e292038':'#6e29205a');
    shade(0,-.153,.10,.105,'#ffe2c456');
    if(woman)shade(0,.02,.05,.2,'#ffe6cc30');
    shade(0,-.56,.218,.063,woman?'#6621213c':'#66212153');
    shade(0,woman?-.713:-.685,.231,.124,woman?'#ffcfab23':'#ffcfab48');
    for(const side of [-1,1]){
      c.save();c.scale(side,1);
      if(woman)shade(.493,-.216,.282,.162,'#ed616c6b');
      else shade(.518,-.256,.318,.162,'#d754525e');
      shade(.401,.043,.359,.198,woman?'#67312d4e':'#67312d69');
      shade(.334,.109,.274,.07,woman?'#71332c4e':'#71332c69');
      shade(.184,-.092,.092,.211,'#722f2545');
      shade(.273,-.304,.192,.126,'#ffceac44');
      shade(.756,.527,.312,.342,'#65281a60');
      shade(.38,-.112,.222,.089,'#ffce9977');
      shade(.39,.18,.322,.099,'#6f332948');
      shade(.122,-.262,.048,.022,woman?'#461d1a5c':'#461d1a9a');
      shade(woman?.285:.331,-.389,.059,.07,'#63282672');
      shade(.85,-.03,.225,.628,'#70352a54');
      c.restore();
    }
  });
}

function iris(){
  return pigment(c=>{
    c.fillStyle='#fcf0e4';c.fillRect(-256,-256,512,512);
    const disk=(x:number,y:number,r:number,ink:string|CanvasGradient)=>{
      c.fillStyle=ink;c.beginPath();c.arc(x,y,r,0,tau);c.fill();
    };
    const brown=c.createRadialGradient(0,-18,61,0,0,145);
    brown.addColorStop(0,'#24141b');brown.addColorStop(.54,'#884d2c');
    brown.addColorStop(.84,'#492824');brown.addColorStop(1,'#21141c');
    disk(0,0,147,'#1f131a');disk(0,0,138,brown);
    for(let i=0;i<90;i++){
      const a=i*tau/90+Math.sin(i*7.3)*.03,r0=70+Math.sin(i*3.1)*8;
      c.strokeStyle=i%3?'#b47a4a55':'#2a161c66';c.lineWidth=2+Math.abs(Math.sin(i*5.7))*3;
      c.beginPath();c.moveTo(Math.cos(a)*r0,Math.sin(a)*r0);c.lineTo(Math.cos(a)*134,Math.sin(a)*134);c.stroke();
    }
    c.lineWidth=12;c.strokeStyle='#1d1016';c.beginPath();c.arc(0,0,141,0,tau);c.stroke();
    disk(0,-6,74,'#100f18');
    const shadow=c.createLinearGradient(0,-141,0,38);
    shadow.addColorStop(0,'#251420bd');shadow.addColorStop(1,'#25142000');
    c.fillStyle=shadow;c.fillRect(-256,-256,512,512);
    disk(-46,-50,25,'#fffdf3');disk(50,44,10,'#fff1d9c0');
  },256);
}

// Build curved patches with the vertex normals of the deformed shape.
// An optional tint lets several small features share the same draw call.
type PatchPoint=[number,number,number,THREE.Color?];
function patch(w:number,h:number,point:(u:number,v:number)=>PatchPoint){
  const g=new THREE.PlaneGeometry(1,1,w,h);
  const {position:p,uv}=g.attributes;
  let colors:THREE.BufferAttribute|undefined;
  for(let i=0;i<p.count;i++){
    const [x,y,z,c]=point(uv.getX(i),uv.getY(i));
    p.setXYZ(i,x,y,z);
    if(c){
      colors??=new THREE.BufferAttribute(new Float32Array(p.count*3),3);
      colors.setXYZ(i,c.r,c.g,c.b);
    }
  }
  if(colors)g.setAttribute('color',colors);
  g.computeVertexNormals();return g;
}

function eye(woman:boolean,side:number,part:'eye'|'lash'|'closed'){
  const g=patch(24,part==='eye'?10:3,(u,v)=>{
    const t=2*u-1;
    const x=side*.385+t*(woman?.229:.245);
    const span=Math.max(.0001,1-t*t)**.719;
    const base=-.043+side*t*(woman?.031:.013);
    const top=(woman?.146:.147)*span*(woman?1+.12*side*t:1),low=-(woman?.098:.111)*span;
    const y=base+(part==='eye'?lerp(low,top,v):
      (part==='closed'?-.05*span:top-.012*span)+(woman?.037+.016*side*t:.026)*Math.sqrt(span)*v);
    const z=front(x,y,woman)+(part==='eye'?.011+.098*span*4*v*(1-v):.029+.006*Math.sin(v*Math.PI));
    return [x,y,z];
  });
  const {uv,position:p}=g.attributes;
  const span=woman?.573:.541;
  for(let i=0;i<p.count;i++)uv.setXY(i,.5+(p.getX(i)-side*.357)/span,.5+(p.getY(i)+.027)/span);
  return g;
}

function brows(woman:boolean){
  const pieces:THREE.BufferGeometry[]=[];
  for(const side of [-1,1]){
    pieces.push(patch(24,5,(u,v)=>{
      const t=side>0?u:1-u;
      const x=side*((woman?.152:.121)+t*(woman?.49:.548));
      const mid=(woman?.238:.227)+Math.sin(t*Math.PI)*(woman?.054:.061)-.033*t;
      const width=(woman?.05:.093)*Math.pow(1-t,.48)*(.87+.28*Math.sin(t*Math.PI))*smoothstep(t,-.008,.101);
      const y=mid+(v-.5)*width;
      return [x,y,front(x,y,woman)+.009+width*.224*Math.sin(v*Math.PI)];
    }));
  }
  return mergeGeometries(pieces);
}

// With open=1 the lips part into a rounded opening for a bite; the upper
// teeth stay put and the lower lip drops. Both shapes share one topology, so
// the open one serves as a morph target of the smile.
function smile(woman:boolean,open=0){
  const lip=new THREE.Color(woman?'#c05a66':'#90423b'),lower=new THREE.Color(woman?'#e88a8f':'#c9665b');
  const mouth=new THREE.Color(open?'#4a1620':'#692632'),teeth=new THREE.Color('#ffefe0');
  const bands:THREE.BufferGeometry[]=[];
  for(const part of ['lower','inside','teeth','upper']){
    bands.push(patch(32,4,(u,v)=>{
      const t=2*u-1,span=1-t*t,x=t*(woman?.262:.336)*(1-.16*open);
      const line=-.378-(woman?.053:.061)*span+.012*open*span;
      const smiling=(woman?.026:.084)*span;
      const opening=smiling+open*(woman?.15:.17)*Math.pow(span,.55);
      const bow=(woman?.028:.024)*span*(1+.41*Math.exp(-(((Math.abs(t)-.22)/.21)**2)));
      const edge=line-opening;
      let y:number,depth:number,color:THREE.Color;
      if(part==='upper'){
        y=line+bow*v;
        color=lip;depth=.016*(1-v)+.016*Math.sin(Math.PI*v);
      }else if(part==='lower'){
        y=edge-.048*span*(1-v);
        color=lip.clone().lerp(lower,.82*Math.sin(Math.PI*v));
        depth=.021*Math.sin(Math.PI*v)+.011*v;
      }else if(part==='teeth'){
        y=line-smiling*(woman?.714:.744)*(1-v)*(1-smoothstep(Math.abs(t),.65,.93));
        color=teeth.clone().multiplyScalar(1-.35*t*t-.09*v);
        depth=.015;
      }else{
        y=edge+opening*v;
        color=mouth;depth=.009;
      }
      return [x,y,front(x,y,woman)+.0045+depth*span,color];
    }));
  }
  return mergeGeometries(bands);
}
function lips(woman:boolean){
  const closed=smile(woman),open=smile(woman,1);
  closed.morphAttributes.position=[open.attributes.position];
  closed.morphAttributes.normal=[open.attributes.normal];
  closed.morphAttributes.color=[open.attributes.color];
  return closed;
}

// Mouth centre in the parent of the head group, for whoever feeds this face.
export const mouthPoint=(girl:boolean)=>new THREE.Vector3(0,girl?-.087:-.086,girl?.148:.153);

export const StorybookHead=memo(function StorybookHead({girl,skin,still,eyesClosed=false,mouth}:{
  girl:boolean;skin:string;still:boolean;eyesClosed?:boolean;mouth?:React.MutableRefObject<number>
}){
  const open=useRef<THREE.Group>(null),shut=useRef<THREE.Mesh>(null),lipMesh=useRef<THREE.Mesh>(null);
  const fibers=useFinish('hair');
  const data=useMemo(()=>{
    const pair=(part:'eye'|'lash'|'closed')=>mergeGeometries([-1,1].map(s=>eye(girl,s,part)));
    return {face:sculpt(girl),tone:complexion(skin,girl),hair:makeHair(girl),
      eyes:pair('eye'),iris:iris(),rim:pair('lash'),closed:pair('closed'),
      brows:brows(girl),lips:lips(girl)};
  },[girl,skin]);
  useEffect(()=>()=>{data.tone.dispose();data.iris.dispose();},[data]);
  useFrame(({clock})=>{
    const blink=eyesClosed||(!still&&(clock.elapsedTime+(girl?1.63:.7))%(girl?4.7:5.1)<.115);
    if(open.current&&shut.current){open.current.visible=!blink;shut.current.visible=blink;}
    const influences=lipMesh.current?.morphTargetInfluences;
    if(influences)influences[0]=mouth?.current??0;
  });
  return <group scale={girl?[.145,.174,.153]:[.155,.173,.157]}>
    <mesh geometry={data.face} castShadow>
      <meshStandardMaterial map={data.tone} roughness={.63} emissiveMap={data.tone} emissive="#ffefef" emissiveIntensity={.15}/>
    </mesh>
    <group ref={open}>
      <mesh geometry={data.eyes}>
        <meshStandardMaterial map={data.iris} roughness={.36} emissiveMap={data.iris} emissive="#fff1d7" emissiveIntensity={.27}/>
      </mesh>
      <mesh geometry={data.rim}><meshStandardMaterial color="#23151b"/></mesh>
    </group>
    <mesh ref={shut} geometry={data.closed} visible={false}><meshStandardMaterial color="#34181c"/></mesh>
    <mesh geometry={data.brows}><meshStandardMaterial color={girl?'#402724':'#291a1a'} roughness={.72}/></mesh>
    <mesh ref={lipMesh} geometry={data.lips} morphTargetInfluences={[0]}><meshStandardMaterial vertexColors roughness={.58} side={THREE.DoubleSide}/></mesh>
    <mesh geometry={data.hair} castShadow><meshStandardMaterial map={fibers} vertexColors roughness={.57}/></mesh>
    {[-1,1].map(s=><group key={s} position={[s*1.016,-.188,.108]}>
      <mesh scale={[.148,.197,.119]}><sphereGeometry args={[1,16,10]}/><meshStandardMaterial color={skin}/></mesh>
      <mesh position={[s*.039,.016,.081]} scale={[.064,.112,.047]}><sphereGeometry args={[1,12,8]}/><meshStandardMaterial color="#a35543"/></mesh>
      {girl&&<group position={[s*.025,-.111,.105]}>
        <mesh><sphereGeometry args={[.05,10,8]}/><meshStandardMaterial color="#edbc79" metalness={.53} roughness={.24}/></mesh>
        <mesh position={[0,0,.029]}><icosahedronGeometry args={[.036,0]}/><meshStandardMaterial color="#fff7ee" emissive="#d4d2ec" emissiveIntensity={.45} roughness={.17}/></mesh>
      </group>}
    </group>)}
  </group>;
});



