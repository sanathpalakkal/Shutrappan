import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { LANTERNS, NIGHT, REST } from '../../shared/rest';
import { ROLES, type Quality, type Role, type WorldState } from '../../shared/types';
import { Sign } from './BirthdayDecor';
import { mouths, rigs } from './CakeShare';
import { Instanced, seeded } from './SceneObjects';

const smooth=THREE.MathUtils.smoothstep;
const LINE_Z=1.32,POST_X=1.5;
const lineY=(x:number)=>1.36+.34*(x/POST_X)**2;

// Paper lanterns on a line above their heads. They go out one at a time.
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

// Short, soft grass and little white and yellow flowers where they lie.
const Meadow=memo(function Meadow(){
  const {flowers,hearts,grass,bloom,heart}=useMemo(()=>{
    const flowers:{p:number[];s:number[];r:number[];color:string}[]=[],hearts:{p:number[]}[]=[];
    const position:number[]=[],colors:number[]=[],shade=new THREE.Color();
    // Where two people lie, flowers stay out of the way.
    const underneath=(x:number,z:number)=>Math.abs(x)<.72&&z>-.98&&z<.98;
    for(let i=0;i<150;i++){
      const a=seeded(i*7+900)*Math.PI*2,r=.5+2.1*Math.sqrt(seeded(i*7+901));
      const x=r*Math.cos(a),z=r*Math.sin(a)*1.05,h=.035+.05*seeded(i*7+902);
      if(underneath(x,z)&&!(Math.abs(x)<.07&&z<-.25))continue;
      const size=.034+.02*seeded(i*7+903);
      flowers.push({p:[x,h,z],s:[size,size,size],r:[(seeded(i+31)-.5)*.6,seeded(i+57)*6.28,(seeded(i+83)-.5)*.6],color:i%5<3?'#fff6e2':'#ffc64f'});
      hearts.push({p:[x,h+.006,z]});
    }
    for(let i=0;i<5200;i++){
      const a=seeded(i*5+40)*Math.PI*2,r=2.7*Math.sqrt(seeded(i*5+41)),x=r*Math.cos(a),z=r*Math.sin(a);
      const h=.03+.05*seeded(i*5+42),t=seeded(i*5+43)*6.28,dx=Math.cos(t),dz=Math.sin(t);
      position.push(x+.011*dx,-.034,z+.011*dz,x-.011*dx,-.034,z-.011*dz,x+.04*dz,h,z-.04*dx);
      shade.set(['#5f7a3c','#6d8443','#4c6a40','#857f45'][i%4]).multiplyScalar(1.5);
      colors.push(.03,.07,.03,.03,.07,.03,...shade.toArray());
    }
    const grass=new THREE.BufferGeometry();
    grass.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
    grass.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    return {flowers,hearts,grass,bloom:daisy(),heart:new THREE.SphereGeometry(.0105,8,5)};
  },[]);
  useEffect(()=>()=>grass.dispose(),[grass]);
  return <>
    <mesh geometry={grass}><meshBasicMaterial vertexColors side={THREE.DoubleSide} toneMapped={false}/></mesh>
    <Instanced items={flowers} geometry={bloom} color="#fff" double shadows={false} emissive="#6b5a45" emissiveIntensity={.35}/>
    <Instanced items={hearts} geometry={heart} color="#f2a62e" shadows={false}/>
  </>;
});
// Six slim petals, one unit across the radius.
function daisy(){
  return mergeGeometries(Array.from({length:6},(_,i)=>new THREE.SphereGeometry(1,8,5).scale(.24,.06,.5).translate(0,.1,.56).rotateX(-.12).rotateY(i*Math.PI/3)));
}

const SETTLE=1.7; // Seconds until someone who lies down has found a comfortable spot.
type Ends={ear:THREE.Vector3;neck:THREE.Vector3;chest:THREE.Vector3;edge:THREE.Vector3};
const ends=():Ends=>({ear:new THREE.Vector3(),neck:new THREE.Vector3(),chest:new THREE.Vector3(),edge:new THREE.Vector3()});

// One pair of white wired earphones for two. The phone rests on his chest, or
// on hers with the second earbud left in the grass until he comes.
function Earphones({world}:{world:WorldState|null}){
  const settled=useRef<Record<Role,number>>({Sanath:-1,Shutrappan:-1});
  const root=useRef<THREE.Group>(null),phone=useRef<THREE.Group>(null),flower=useRef<THREE.Group>(null);
  const buds=useRef<(THREE.Group|null)[]>([]),wires=useRef<(THREE.Mesh|null)[]>([]);
  const parts=useMemo(()=>({body:new RoundedBoxGeometry(.078,.158,.01,3,.0048),bloom:daisy(),
    hers:ends(),his:ends(),split:new THREE.Vector3(),plug:new THREE.Vector3(),bend:new THREE.Vector3(),
    q:new THREE.Quaternion(),key:'',screen:(()=>{
      const canvas=document.createElement('canvas');canvas.width=128;canvas.height=256;
      const c=canvas.getContext('2d')!,g=c.createLinearGradient(0,0,0,256);
      g.addColorStop(0,'#3a2c5e');g.addColorStop(1,'#120d22');c.fillStyle=g;c.fillRect(0,0,128,256);
      c.fillStyle='#e58fae';c.beginPath();c.roundRect(24,46,80,80,10);c.fill();
      c.fillStyle='#fff3e0';c.font='46px Georgia, serif';c.textAlign='center';c.fillText('♥\uFE0E',64,103);
      c.fillStyle='#ffffff55';c.fillRect(24,160,80,4);c.fillStyle='#fff3e0';c.fillRect(24,160,34,4);
      c.beginPath();c.moveTo(56,186);c.lineTo(78,199);c.lineTo(56,212);c.fill();
      const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;return map;
    })()}),[]);
  useEffect(()=>()=>{parts.body.dispose();parts.bloom.dispose();parts.screen.dispose();for(const w of wires.current)w?.geometry.dispose();},[parts]);
  useFrame((_,delta)=>{
    const ready=(role:Role)=>{
      const p=world?.players[role],lying=!!p?.online&&p.animation==='rest';
      const before=settled.current[role];
      settled.current[role]=lying?(before<0?0:before+delta):-1;
      return lying&&settled.current[role]>=SETTLE&&!!rigs.get(role)&&!!mouths.get(role)?.parent;
    };
    const him=ready('Sanath'),her=ready('Shutrappan'),group=root.current!;
    group.visible=him||her;
    if(!group.visible){parts.key='';return;}
    const {hers,his,split,plug,bend,q}=parts;
    const place=(role:Role,e:Ends,both:boolean)=>{
      const body=rigs.get(role)!.body,head=mouths.get(role)!.parent!,out=role==='Sanath'?1:-1;
      body.updateWorldMatrix(true,true);
      head.localToWorld(e.ear.set(out*.163,-.04,.035));
      body.localToWorld(e.neck.set(out*.105,1.43,.105));
      body.localToWorld(e.chest.set(both?-out*.03:0,1.30,.165));
      body.localToWorld(e.edge.set(-out*.2,1.25,.125));
      return {body,head,out};
    };
    const both=him&&her,owner:Role=him?'Sanath':'Shutrappan';
    const a=her?place('Shutrappan',hers,both):null,b=him?place('Sanath',his,both):null;
    const {body,out}=(b??a)!;
    body.localToWorld(split.set(-out*.05,1.21,.168));
    body.localToWorld(plug.set(out*.05,1.13,.162));
    const screen=phone.current!;
    body.localToWorld(screen.position.set(out*.06,1.05,.168));
    body.getWorldQuaternion(q);
    screen.quaternion.copy(q);screen.rotateZ(out*.16);
    // A white flower tucked into her hair, by the ear that has the earbud.
    flower.current!.visible=her;
    if(a){a.head.localToWorld(flower.current!.position.set(a.out*.142,.07,.075));a.head.getWorldQuaternion(flower.current!.quaternion);flower.current!.rotateZ(-a.out*.75);flower.current!.rotateX(Math.PI/2-.25);}
    const curves:THREE.Vector3[][]=[];
    [a,b].forEach((side,i)=>{
      const bud=buds.current[i]!,e=i?his:hers;
      if(side){
        bud.position.copy(e.ear);side.head.getWorldQuaternion(bud.quaternion);
        if(i===1||!both)curves.push([e.ear,e.neck.clone(),e.chest.clone().lerp(split,.35),split]);
        else{
          // From her side the wire dips into the gap between them.
          bend.copy(hers.edge).lerp(his.edge,.5).y-=.085;
          curves.push([e.ear,e.neck.clone(),e.chest.clone(),e.edge.clone(),bend.clone(),his.edge.clone(),split]);
        }
      }else{
        // The spare earbud waits in the empty place.
        const x=REST[0]+(i?-.3:.3),y=.05,z=REST[2]+.62;
        bud.position.set(x,y,z);bud.quaternion.setFromAxisAngle(bend.set(1,0,0),-Math.PI/2);
        const e2=(i?hers:his).edge;
        curves.push([bud.position,new THREE.Vector3(x+(i?.1:-.1),.045,z-.14),e2.clone().lerp(bud.position,.35).setY(.07),e2.clone(),split]);
      }
    });
    curves.push([split,split.clone().lerp(plug,.5).setX((split.x+plug.x)/2+.012),plug]);
    // Rebuild the wires only when someone has actually moved.
    const key=owner+curves.flat().map(v=>v.toArray().map(n=>Math.round(n*700))).join();
    if(key===parts.key)return;
    parts.key=key;
    curves.forEach((points,i)=>{
      const wire=wires.current[i]!;wire.geometry.dispose();
      wire.geometry=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points,false,'centripetal'),i<2?48:10,i<2?.0032:.0042,6);
    });
  });
  const white=<meshStandardMaterial color="#fffdf8" emissive="#fff3e6" emissiveIntensity={.32} roughness={.35}/>;
  return <group ref={root} visible={false}>
    {[0,1,2].map(i=><mesh key={i} ref={m=>{wires.current[i]=m;}} frustumCulled={false}>{white}</mesh>)}
    {[0,1].map(i=><group key={i} ref={g=>{buds.current[i]=g;}}>
      <mesh scale={[.017,.018,.02]}><sphereGeometry args={[1,14,10]}/>{white}</mesh>
      <mesh position={[0,-.022,.006]}><capsuleGeometry args={[.0058,.026,3,8]}/>{white}</mesh>
    </group>)}
    <group ref={phone}>
      <mesh geometry={parts.body} castShadow><meshStandardMaterial color="#17151c" metalness={.4} roughness={.3}/></mesh>
      <mesh position={[0,0,.0056]}><planeGeometry args={[.07,.149]}/><meshBasicMaterial map={parts.screen} toneMapped={false}/></mesh>
    </group>
    <group ref={flower} scale={.044}>
      <mesh geometry={parts.bloom}><meshStandardMaterial color="#fff6e2" emissive="#8a7a60" emissiveIntensity={.3} side={THREE.DoubleSide}/></mesh>
      <mesh position={[0,.16,0]} scale={[.24,.14,.24]}><sphereGeometry args={[1,10,6]}/><meshStandardMaterial color="#f2a62e"/></mesh>
    </group>
  </group>;
}

export const Stargazing=memo(function Stargazing({world,role,serverTime,reducedMotion,quality}:{
  world:WorldState|null;role:Role|null;serverTime:React.MutableRefObject<number>;reducedMotion:boolean;quality:Quality;
}){
  const mine=role?world?.goodnight?.[role]:undefined;
  const startAt=mine??world?.goodnight?.Sanath??world?.goodnight?.Shutrappan;
  const resting=!!role&&world?.players[role].animation==='rest';
  const occupied=ROLES.some(r=>world?.players[r].online&&world.players[r].animation==='rest');
  return <>
    <group position={REST}>
      <Meadow/>
      <PaperLanterns startAt={startAt} serverTime={serverTime} quality={quality}/>
      {!occupied&&<Sign title="Under the stars" at={[0,2.5,LINE_Z]}/>}
    </group>
    <Earphones world={world}/>
    {resting&&<DeepSky startAt={mine} serverTime={serverTime} still={reducedMotion}/>}
    {resting&&!reducedMotion&&<ShootingStar startAt={mine} serverTime={serverTime}/>}
  </>;
});
