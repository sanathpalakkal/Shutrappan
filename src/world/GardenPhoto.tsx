import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { ROLES, type Role, type WorldState } from '../../shared/types';

// Render only on the shutter frame. Keeping preserveDrawingBuffer off saves
// a second full-screen colour buffer during ordinary play, especially on phones.
export function GardenPhoto({groups,world,serverTime,onPhoto}:{
  groups:React.MutableRefObject<Partial<Record<Role,THREE.Group>>>;
  world:WorldState;serverTime:React.MutableRefObject<number>;onPhoto:(dataUrl:string)=>void;
}) {
  const lastFrame=useRef<number|null>(null);
  const lens=useMemo(()=>new THREE.PerspectiveCamera(43,1,.1,180),[]);
  useFrame(({gl,scene})=>{
    const at=world.photoAt;
    if(!at||at===lastFrame.current||serverTime.current<at||serverTime.current-at>3000)return;
    const figures=ROLES.flatMap(role=>{
      const figure=groups.current[role];
      return figure&&world.players[role].online?[{figure,player:world.players[role],yaw:figure.rotation.y,position:figure.position.clone()}]:[];
    });
    if(!figures.length)return;
    lastFrame.current=at;
    const a=figures[0].figure.position,b=figures[figures.length-1].figure.position;
    const mid=a.clone().lerp(b,.5);
    mid.y=1;
    lens.aspect=gl.domElement.width/gl.domElement.height;
    const d=Math.max(3.85,(a.distanceTo(b)+1.2)/(.78*lens.aspect));
    const seated=figures.every(({player})=>player.animation==='sit');
    let angle=Math.atan2(a.z-b.z,b.x-a.x);
    if(Math.cos(angle)<0)angle+=Math.PI;
    // Photograph the seated couple against the lake, or face the lens
    // toward the middle of the garden for an unobstructed background.
    if(mid.z<-.8&&!seated)angle+=Math.PI;
    lens.position.copy(mid).add(new THREE.Vector3(Math.sin(angle)*d,1.15,Math.cos(angle)*d));
    // Pose shoulder-to-shoulder just for this render. Keep ongoing interactions
    // and the lakeside view in the wider, candid frame.
    if (figures.every(({player})=>['idle','walk','wave'].includes(player.animation))) {
      angle=mid.z<-.8?Math.PI:0;
      figures.forEach(({figure},i)=>{
        figure.position.copy(mid);
        figure.position.y=0;
        figure.position.x+=(i-(figures.length-1)/2)*.56*Math.cos(angle);
      });
      // Leave headroom for the rounded hairstyles, including on wide screens.
      mid.y=lens.aspect<.65 ? 1.34 : 1.55;
      const distance=Math.max(1.32,(figures.length===1?.78:1.34)/(.78*lens.aspect));
      lens.position.copy(mid).add(new THREE.Vector3(0,.11,Math.cos(angle)*distance));
    }
    if(figures.some(({player})=>player.animation==='rest')){
      // Look down on the blanket from its foot instead of across it.
      mid.y=.35;lens.position.copy(mid).add(new THREE.Vector3(0,d*.62,-d*.8));
    }
    lens.lookAt(mid);lens.updateProjectionMatrix();
    const hidden:THREE.Sprite[]=[];
    for(const {figure,player} of figures){
      if(['idle','walk','wave'].includes(player.animation))figure.rotation.y=angle;
      figure.traverse(obj=>{if(obj instanceof THREE.Sprite&&obj.visible){obj.visible=false;hidden.push(obj);}});
    }
    try {
      gl.render(scene,lens);
      onPhoto(gl.domElement.toDataURL('image/png'));
    } finally {
      for(const {figure,yaw,position} of figures){figure.rotation.y=yaw;figure.position.copy(position);}
      hidden.forEach(obj=>{obj.visible=true;});
    }
  });
  return null;
}
