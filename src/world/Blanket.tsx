import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { LANTERNS, NIGHT, REST } from '../../shared/rest';
import { ROLES, type Quality, type Role, type WorldState } from '../../shared/types';
import { Sign } from './BirthdayDecor';
import { SoftShadow } from './SceneFinish';
import { Instanced, seeded } from './SceneObjects';

const smooth=THREE.MathUtils.smoothstep;
const COLS=56,ROWS=40,WIDTH=2.16;
const LINE_Z=1.32,POST_X=1.5;
const lineY=(x:number)=>1.36+.34*(x/POST_X)**2;

// Patchwork in night colours with a cream star or heart on every other square.
function patchwork(){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=512;
  const ctx=canvas.getContext('2d')!,cell=64;
  const cloth=['#39406f','#7a4f86','#4d5b94','#a8607f','#2f3563','#8f6fa8'];
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='34px Georgia, serif';
  for(let y=0;y<8;y++)for(let x=0;x<8;x++){
    ctx.fillStyle=cloth[(x*2+y*3)%cloth.length];ctx.fillRect(x*cell,y*cell,cell,cell);
    if((x+y)%2===0){ctx.fillStyle='#ffe9c4';ctx.fillText((x+y)%4?'♥\uFE0E':'★\uFE0E',(x+.5)*cell,(y+.53)*cell);}
    ctx.strokeStyle='#ffe9c466';ctx.lineWidth=1.5;ctx.setLineDash([5,4]);ctx.strokeRect(x*cell+4,y*cell+4,cell-8,cell-8);
  }
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
  return map;
}

// The quilt waits folded at their feet, then is drawn up over whoever lies down.
function Quilt({world,reducedMotion}:{world:WorldState|null;reducedMotion:boolean}){
  const map=useMemo(patchwork,[]);
  const geometry=useMemo(()=>new THREE.PlaneGeometry(1,1,COLS,ROWS),[]);
  useEffect(()=>()=>{map.dispose();geometry.dispose();},[map,geometry]);
  const cover=useRef({Sanath:-1,Shutrappan:-1});
  useFrame((_,delta)=>{
    const c=cover.current;let changed=false;
    for(const role of ['Sanath','Shutrappan'] as const){
      const p=world?.players[role],resting=!!p?.online&&p.animation==='rest';
      const goal=resting?2.4:0; // The first part of the wait lets them lie back.
      const before=c[role];
      if(before<0||reducedMotion)c[role]=goal;
      else if(before!==goal)c[role]=resting?Math.min(goal,before+delta):Math.max(0,before-delta*4);
      changed||=before!==c[role];
    }
    if(!changed)return;
    const left=smooth(c.Sanath,1.2,2.4),right=smooth(c.Shutrappan,1.2,2.4),pull=Math.max(left,right);
    const foot=THREE.MathUtils.lerp(-1.42,-1.13,pull),length=THREE.MathUtils.lerp(.3,1.33,pull);
    const p=geometry.attributes.position;
    for(let row=0;row<=ROWS;row++)for(let col=0;col<=COLS;col++){
      const x=(col/COLS-.5)*WIDTH,v=row/ROWS,z=foot+length*v;
      // Folded cloth stacks in soft waves.
      const folded=.1+.06*Math.sin(v*Math.PI)+.012*Math.sin(v*22);
      const body=.44-.03*smooth(-z,.1,.55)+.07*smooth(-z,.62,.86)*(1-smooth(-z,.93,1.12));
      const bump=(center:number,amount:number)=>amount*(body-.12)*smooth(.47-Math.abs(x-center),0,.25)*(1-smooth(-z,.98,1.13));
      let y=THREE.MathUtils.lerp(folded,.12+.007*Math.sin(x*19+z*8)+.006*Math.cos(z*21),pull);
      y+=Math.max(bump(-.36,smooth(left,0,.35)),bump(.36,smooth(right,0,.35)));
      const edge=Math.max(smooth(Math.abs(x),WIDTH/2-.09,WIDTH/2),smooth(v,.965,1),1-smooth(v,0,.05));
      p.setXYZ(row*(COLS+1)+col,x,y-Math.min(y-.055,.07)*edge,z);
    }
    p.needsUpdate=true;geometry.computeVertexNormals();geometry.computeBoundingSphere();
  });
  return <mesh geometry={geometry} castShadow receiveShadow>
    <meshStandardMaterial map={map} roughness={.92} side={THREE.DoubleSide}/>
  </mesh>;
}

// Paper lanterns on a line above the pillows. They go out one at a time.
function PaperLanterns({startAt,serverTime,quality}:{startAt?:number;serverTime:React.MutableRefObject<number>;quality:Quality}){
  const paper=useRef<(THREE.MeshStandardMaterial|null)[]>([]),glow=useRef<(THREE.SpriteMaterial|null)[]>([]);
  const lamp=useRef<THREE.PointLight>(null);
  const lanterns=useMemo(()=>Array.from({length:LANTERNS},(_,i)=>{
    const x=(i/(LANTERNS-1)-.5)*2*(POST_X-.24);
    return {x,y:lineY(x)-.15,color:['#ffb765','#ff9d83','#ffca7d','#f59cbf'][i%4],order:(i*3)%LANTERNS};
  }),[]);
  const {shape,line,halo}=useMemo(()=>{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
    const ctx=canvas.getContext('2d')!,g=ctx.createRadialGradient(32,32,0,32,32,32);
    g.addColorStop(0,'#ffb45f99');g.addColorStop(.4,'#ff9a4433');g.addColorStop(1,'#ffb86a00');
    ctx.fillStyle=g;ctx.fillRect(0,0,64,64);
    const points=Array.from({length:25},(_,i)=>{const x=(i/12-1)*POST_X;return new THREE.Vector3(x,lineY(x),LINE_Z);});
    return {shape:new THREE.SphereGeometry(.1,18,12).scale(1,1.12,1),
      line:new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),24,.006,5),halo:new THREE.CanvasTexture(canvas)};
  },[]);
  useEffect(()=>()=>{shape.dispose();line.dispose();halo.dispose();},[shape,line,halo]);
  useFrame(({clock})=>{
    const age=startAt?(serverTime.current-startAt)/1000:-1;let total=0;
    lanterns.forEach(({order},i)=>{
      const out=NIGHT.lanterns+order*.8;
      const lit=(1-smooth(age,out,out+.9))*(1+.05*Math.sin(clock.elapsedTime*2.3+i*1.7));
      total+=lit;
      const p=paper.current[i],g=glow.current[i];
      if(p)p.emissiveIntensity=.03+.62*lit;
      if(g)g.opacity=lit;
    });
    if(lamp.current)lamp.current.intensity=2.6*total/LANTERNS;
  });
  return <>
    {[-1,1].map(s=><mesh key={s} position={[s*POST_X,.86,LINE_Z]} castShadow><cylinderGeometry args={[.026,.036,1.72,10]}/><meshStandardMaterial color="#a9774a" roughness={.6}/></mesh>)}
    {[-1,1].map(s=><mesh key={s} position={[s*POST_X,1.74,LINE_Z]}><sphereGeometry args={[.045,12,8]}/><meshStandardMaterial color="#d99d53" metalness={.5} roughness={.35}/></mesh>)}
    <mesh geometry={line}><meshStandardMaterial color="#6e5142" roughness={.8}/></mesh>
    {lanterns.map(({x,y,color},i)=><group key={i} position={[x,y,LINE_Z]}>
      <mesh geometry={shape}><meshStandardMaterial ref={m=>{paper.current[i]=m;}} color={color} emissive="#ff8a35" emissiveIntensity={.6} roughness={.8}/></mesh>
      {[-1,1].map(s=><mesh key={s} position={[0,s*.108,0]}><cylinderGeometry args={[.034,.034,.016,12]}/><meshStandardMaterial color="#8a5a3a" roughness={.6}/></mesh>)}
      <sprite scale={.85}><spriteMaterial ref={m=>{glow.current[i]=m;}} map={halo} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} fog={false}/></sprite>
    </group>)}
    {quality!=='low'&&<pointLight ref={lamp} position={[0,1.25,LINE_Z-.35]} color="#ffc182" distance={5} decay={2}/>}
  </>;
}

// Eyes adjust to the dark: once the lanterns go out, far more stars and a faint
// band of the Milky Way come through in the part of the sky overhead.
function DeepSky({startAt,serverTime,still}:{startAt?:number;serverTime:React.MutableRefObject<number>;still:boolean}){
  const group=useRef<THREE.Group>(null),material=useRef<THREE.ShaderMaterial>(null);
  const uniforms=useMemo(()=>({show:{value:0},time:{value:0},scale:{value:1}}),[]);
  const geometry=useMemo(()=>{
    const position:number[]=[],look:number[]=[];
    // Built around +Y, then leaned toward where the camera ends up looking.
    const lean=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3(0,3.5,2.3).normalize());
    const p=new THREE.Vector3();
    for(let i=0;i<1500;i++){
      const band=i%5<3,a=seeded(i*5+3)*Math.PI*2,r=Math.sqrt(seeded(i*5+4));
      const along=(seeded(i*5+3)-.5)*2.6,across=(seeded(i*5+4)+seeded(i*5+5)+seeded(i*5+6)-1.5)*.32;
      if(band)p.set(along*.82-across*.57,1,along*.57+across*.82);else p.set(Math.cos(a)*r*1.3,1,Math.sin(a)*r*1.3);
      p.normalize().multiplyScalar(105).applyQuaternion(lean);
      position.push(p.x,p.y,p.z);
      const bright=seeded(i*5+7)**(band?9:5);
      look.push(1.3+3.6*bright,.3+.7*bright,seeded(i*5+8)*6.28,seeded(i*5+9));
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
    g.setAttribute('look',new THREE.Float32BufferAttribute(look,4));
    return g;
  },[]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  useFrame(({camera,clock,gl})=>{
    if(!group.current||!material.current)return;
    const {show,time,scale}=material.current.uniforms;
    group.current.position.copy(camera.position);
    const age=startAt?(serverTime.current-startAt)/1000:-1;
    show.value=smooth(age,NIGHT.tilt[0],NIGHT.tilt[1]+.5);
    time.value=still?0:clock.elapsedTime;
    scale.value=gl.getPixelRatio();
    group.current.visible=show.value>0;
  });
  return <group ref={group} visible={false}><points geometry={geometry} frustumCulled={false}>
    <shaderMaterial ref={material} uniforms={uniforms} transparent depthWrite={false} blending={THREE.AdditiveBlending}
      vertexShader={`attribute vec4 look;uniform float time,scale,show;varying vec3 tint;void main(){
        float twinkle=.78+.22*sin(time*(1.+look.w*1.8)+look.z);
        tint=mix(vec3(.72,.82,1.),vec3(1.,.87,.7),look.w)*look.y*twinkle*show;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=look.x*scale*1.7;
      }`}
      fragmentShader={`varying vec3 tint;void main(){
        vec2 p=gl_PointCoord-.5;float d=dot(p,p);
        gl_FragColor=vec4(tint*(exp(-34.*d)+.25*exp(-11.*d))*(1.-smoothstep(.16,.25,d)),1.);
      }`}/>
  </points></group>;
}

// Crosses the part of the sky the camera has tilted up to.
function ShootingStar({startAt,serverTime}:{startAt?:number;serverTime:React.MutableRefObject<number>}){
  const mesh=useRef<THREE.Mesh>(null),material=useRef<THREE.ShaderMaterial>(null),size=useThree(state=>state.size);
  const uniforms=useMemo(()=>({fade:{value:0}}),[]);
  useFrame(({camera})=>{
    const star=mesh.current;if(!star||!material.current)return;
    const t=startAt?((serverTime.current-startAt)/1000-NIGHT.star)/1.7:-1;
    star.visible=t>0&&t<1;
    if(!star.visible)return;
    const reach=16*Math.min(1,size.width/size.height);
    star.quaternion.copy(camera.quaternion);
    star.position.set(reach*(.85-1.7*t),14.5-reach*.62*t,-60).applyQuaternion(camera.quaternion).add(camera.position);
    star.rotateZ(Math.atan2(.62,1.7));
    material.current.uniforms.fade.value=Math.sin(Math.PI*Math.min(1,t*1.04))**.7;
  });
  return <mesh ref={mesh} visible={false} frustumCulled={false} renderOrder={3}>
    <planeGeometry args={[11,.55]}/>
    <shaderMaterial ref={material} uniforms={uniforms} transparent depthWrite={false} blending={THREE.AdditiveBlending}
      vertexShader={`varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`}
      fragmentShader={`varying vec2 v;uniform float fade;void main(){
        float y=abs(v.y-.5)*2.,tail=pow(1.-v.x,2.4);
        float streak=tail*exp(-y*y*60./(.12+tail));
        vec2 d=vec2((v.x-.03)*20.,y);
        float head=exp(-dot(d,d)*7.);
        gl_FragColor=vec4(vec3(1.,.95,.82)*(streak+head*1.6)*fade,1.);
      }`}/>
  </mesh>;
}

export const Blanket=memo(function Blanket({world,role,serverTime,reducedMotion,quality}:{
  world:WorldState|null;role:Role|null;serverTime:React.MutableRefObject<number>;reducedMotion:boolean;quality:Quality;
}){
  const mine=role?world?.goodnight?.[role]:undefined;
  const startAt=mine??world?.goodnight?.Sanath??world?.goodnight?.Shutrappan;
  const {mat,pillow}=useMemo(()=>({mat:new RoundedBoxGeometry(2.3,.07,2.66,3,.034),pillow:new RoundedBoxGeometry(1,1,1,5,.42)}),[]);
  const pillows=useMemo(()=>[-1,1].map(s=>({p:[s*.36,.135,.86],s:[.62,.19,.42],r:[.06,-s*.06,0],color:s<0?'#fff1dc':'#ffd3da'})),[]);
  useEffect(()=>()=>mat.dispose(),[mat]);
  const resting=!!role&&world?.players[role].animation==='rest';
  const occupied=ROLES.some(r=>world?.players[r].online&&world.players[r].animation==='rest');
  return <group position={REST}>
    <group position={[0,0,-.12]}><SoftShadow y={.012} width={3.5} depth={3.7} opacity={.8}/></group>
    <mesh geometry={mat} position={[0,.035,-.13]} castShadow receiveShadow><meshStandardMaterial color="#e7c9b4" roughness={.95}/></mesh>
    <Instanced items={pillows} geometry={pillow} color="#fff" roughness={.92}/>
    <Quilt world={world} reducedMotion={reducedMotion}/>
    <PaperLanterns startAt={startAt} serverTime={serverTime} quality={quality}/>
    {!occupied&&<Sign title="Good night" at={[0,2.5,LINE_Z]}/>}
    {resting&&<group position={[-REST[0],-REST[1],-REST[2]]}><DeepSky startAt={mine} serverTime={serverTime} still={reducedMotion}/>{!reducedMotion&&<ShootingStar startAt={mine} serverTime={serverTime}/>}</group>}
  </group>;
});
