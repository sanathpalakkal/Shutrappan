import { memo, useMemo } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Instanced } from './SceneObjects';
import { LightHalos, SoftShadow } from './SceneFinish';
import { useFinish } from './Materials';

type Piece={p:number[];s?:number[];r?:number[];color?:string};
const sites=[[-4.1,2.7],[4.1,2.7],[-3.8,-3],[3.8,-3],[-2.42,7],[2.42,7],[-1.85,-12],[1.85,-12]];
const brass='#d99d53',dark='#654435';

export const Furniture=memo(function Furniture(){
  const wood=useFinish('wood');
  const batch=useMemo(()=>{
    const boards:Piece[]=[],metal:Piece[]=[],caps:Piece[]=[],handles:Piece[]=[],rivets:Piece[]=[];
    const candles:Piece[]=[],flames:Piece[]=[],cushions:Piece[]=[];
    for(const [x,z] of sites){
      const base=Math.hypot(x,z)<4.65?.016:-.03;
      for(const [y,w,h,color] of [[.028,.39,.055,dark],[.065,.36,.025,brass],[.53,.386,.03,brass],[.558,.414,.033,dark]] as const)
        metal.push({p:[x,base+y,z],s:[w,h,w],color});
      for(const i of [-1,1])for(const j of [-1,1]){
        metal.push({p:[x+i*.158,base+.3,z+j*.158],s:[.022,.465,.022],color:dark});
        rivets.push({p:[x+i*.162,base+.56,z+j*.162],s:[.021,.021,.021]});
      }
      caps.push({p:[x,base+.655,z],r:[0,Math.PI/4,0]});
      rivets.push({p:[x,base+.754,z],s:[.035,.032,.035]});
      handles.push({p:[x,base+.825,z]});
      candles.push({p:[x,base+.203,z],s:[.091,.26,.091]});
      flames.push({p:[x,base+.388,z],s:[.028,.066,.028]});
    }
    for(const s of [-1,1]){
      // Cast-iron legs and curved rails support the slatted teak bench.
      const x=s*1.114;
      for(const side of [-1,1]){
        metal.push({p:[x,.235,-12+side*.239],s:[.077,.55,.085],r:[-.19*side,0,0],color:dark});
        metal.push({p:[x,.011,-12+side*.285],s:[.126,.052,.137],color:brass});
      }
      metal.push({p:[x,.479,-12],s:[.106,.071,.708],color:dark});
      metal.push({p:[x,.827,-11.706],s:[.081,.758,.076],r:[.14,0,0],color:dark});
      metal.push({p:[x,.76,-12.22],s:[.054,.346,.054],color:dark});
      boards.push({p:[x,.934,-11.975],s:[.124,.059,.62],color:'#a9633d'});
      rivets.push({p:[x,1.21,-11.657],s:[.055,.038,.055]});
      for(let i=0;i<3;i++)rivets.push({p:[x,.777+.15*i,-11.667+.022*i],s:[.021,.021,.018]});

      // The two chairs stay centered on their existing collision footprints.
      const yaw=s*.8,cos=Math.cos(yaw),sin=Math.sin(yaw);
      const point=(dx:number,y:number,dz:number)=>[s*2.35+dx*cos+dz*sin,y,-.5+dz*cos-dx*sin];
      cushions.push({p:point(0,.49,0),s:[.555,.105,.54],r:[0,yaw,0]});
      for(const side of [-1,1]){
        metal.push({p:point(side*.227,.239,.21),s:[.034,.47,.034],r:[0,yaw,0],color:brass});
        metal.push({p:point(side*.227,.574,-.212),s:[.034,1.15,.034],r:[0,yaw,0],color:brass});
        rivets.push({p:point(side*.227,1.159,-.212),s:[.037,.037,.037]});
      }
      for(let i=0;i<3;i++)metal.push({p:point(0,.59+.251*i,-.212),s:[.47,.033,.03],r:[0,yaw,0],color:brass});
      for(let i=-2;i<=2;i++)metal.push({p:point(i*.075,.84,-.212),s:[.014,.5,.014],r:[0,yaw,0],color:brass});
    }
    for(let i=0;i<3;i++){
      boards.push({p:[0,.56,-12.22+i*.21],s:[2.64,.092,.194],color:'#c58659'});
      boards.push({p:[0,.777+.15*i,-11.722+.022*i],s:[2.64,.132,.079],r:[.14,0,0],color:'#bd794b'});
    }
    return {boards,metal,caps,handles,rivets,candles,flames,cushions,
      slat:new RoundedBoxGeometry(1,1,1,1,.06),frame:new THREE.BoxGeometry(),
      roof:new THREE.CylinderGeometry(.044,.293,.177,4),loop:new THREE.TorusGeometry(.07,.011,6,20),
      stud:new THREE.SphereGeometry(1,8,6),wax:new THREE.CylinderGeometry(.95,1,1,16),
      flame:new THREE.SphereGeometry(1,8,6),pad:new RoundedBoxGeometry(1,1,1,2,.16)};
  },[]);
  return <>
    <Instanced items={batch.boards} geometry={batch.slat} map={wood} color="white" roughness={.5}/>
    <Instanced items={batch.metal} geometry={batch.frame} color="white" roughness={.36} metalness={.53}/>
    <Instanced items={batch.caps} geometry={batch.roof} color="#995935" roughness={.36} metalness={.6}/>
    <Instanced items={batch.handles} geometry={batch.loop} color={brass} metalness={.48} roughness={.32}/>
    <Instanced items={batch.rivets} geometry={batch.stud} color={brass} metalness={.44} roughness={.33}/>
    <Instanced items={batch.cushions} geometry={batch.pad} color="#f6d2b4" roughness={.8}/>
    <Instanced items={batch.candles} geometry={batch.wax} color="#ffe7a6" emissive="#ff8b1b" emissiveIntensity={.67} shadows={false}/>
    <Instanced items={batch.flames} geometry={batch.flame} color="#fff4cc" emissive="#ffbb58" emissiveIntensity={6} shadows={false}/>
    <LightHalos positions={batch.flames} size={1.62}/>
    <group position={[0,0,-12]}><SoftShadow width={3.85} depth={1.65} y={-.025} opacity={.84}/></group>
    {[-1,1].map(s=><group key={s} position={[s*2.35,0,-.5]}><SoftShadow y={.018} width={1.32}/></group>)}
  </>;
});

