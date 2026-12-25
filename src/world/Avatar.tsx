import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Animation, Ceremony, Role } from '../../shared/types';

import { FEED, armSolver, biteOnStand, cakeMotion, step } from './CakeMotion';
import { CakeBite } from './BirthdayCake';
import { lunchMotion, BITE } from './LunchMotion';
import { Morsel, platePoint } from './Lunch';
import { SoftShadow } from './SceneFinish';
import { BareArm, DressPanels, Hand, TailoredLimb } from './OccasionWear';
import { dressColor, PhotoOutfit, shirtColor, useShirtFabric } from './PhotoOutfit';
import { mouthPoint, StorybookHead } from './StorybookHead';
import { mouths, rigs } from './CakeShare';
function Part({ position = [0, 0, 0], scale = [1, 1, 1], color, children }: { position?: [number, number, number]; scale?: [number, number, number]; color: string; children?: React.ReactNode }) {
  return <mesh position={position} scale={scale} castShadow>{children || <sphereGeometry args={[1, 16, 12]} />}<meshStandardMaterial color={color} roughness={.78}/></mesh>;
}
function Limb({ length, radius, color }: { length: number; radius: number; color: string }) {
  return <mesh position={[0, -length / 2, 0]} castShadow><capsuleGeometry args={[radius, length - radius * 2, 5, 10]}/><meshStandardMaterial color={color} roughness={.8}/></mesh>;
}

// Hand-local frame of a closed fist: back of the hand along +X, the handle
// running across the palm from the heel (little finger) out past the index.
const UP=new THREE.Vector3(0,1,0);
const GRIP_AXIS=new THREE.Vector3(0,-.45,1).normalize();
const GRIP_BASIS=new THREE.Matrix4().makeBasis(new THREE.Vector3(1,0,0),GRIP_AXIS,new THREE.Vector3(1,0,0).cross(GRIP_AXIS)).transpose();
export function Avatar({ role, animation, moving, time, wishing, posing=false, birthday=false, reducedMotion=false, label = true, holdSide = 'right', feeding = true, piece: bite = 0, mealAt, asleep=false, serverTime }: { role: Role; animation: Animation; wishing?:Ceremony['phase']; moving: boolean; time: React.MutableRefObject<number>; posing?:boolean; birthday?:boolean; reducedMotion?:boolean; label?: boolean; holdSide?: 'left'|'right'; feeding?: boolean; piece?: number; mealAt?: number; asleep?: boolean; serverTime?: React.MutableRefObject<number> }) {
  const isWoman = role === 'Shutrappan';
  const textile=useShirtFabric(birthday,isWoman);
  const skin = birthday ? isWoman?'#bd7f62':'#ac6d4e' : '#bd886e';
  const body = useRef<THREE.Group>(null);
  const lArm = useRef<THREE.Group>(null), rArm = useRef<THREE.Group>(null);
  const lFore = useRef<THREE.Group>(null), rFore = useRef<THREE.Group>(null);
  const lLeg = useRef<THREE.Group>(null), rLeg = useRef<THREE.Group>(null);
  const lShin = useRef<THREE.Group>(null), rShin = useRef<THREE.Group>(null);
  const exhale=useRef(0), lie=useRef(animation==='rest'?1:0);
  const solve=useMemo(armSolver,[]);
  const target=useMemo(()=>new THREE.Vector3(),[]),rest=useMemo(()=>new THREE.Vector3(),[]);
  const upper=useRef<THREE.Group>(null), piece=useRef<THREE.Group>(null), morsel=useRef<THREE.Group>(null);
  const mouth=useRef<THREE.Group>(null), mouthOpen=useRef(0);
  const lHand=useRef<THREE.Group>(null), rHand=useRef<THREE.Group>(null);
  const pair=useMemo(()=>({mine:new THREE.Vector3(),theirs:new THREE.Vector3(),point:new THREE.Vector3(),dir:new THREE.Vector3(),origin:new THREE.Vector3()}),[]);
  const feedPoints=useMemo(()=>({home:new THREE.Vector3(),above:new THREE.Vector3(),turn:new THREE.Quaternion(),held:new THREE.Quaternion(),from:new THREE.Vector3(),to:new THREE.Vector3(),toward:new THREE.Vector3(),desired:new THREE.Vector3(),aim:new THREE.Vector3(),got:new THREE.Vector3()}),[]);
  const partner:Role=role==='Sanath'?'Shutrappan':'Sanath';
  const gripL=useRef(0),gripR=useRef(0);
  const knife=useMemo(()=>({q:new THREE.Quaternion(),hand:new THREE.Quaternion(),fore:new THREE.Quaternion(),euler:new THREE.Euler(),
    k:new THREE.Vector3(),x:new THREE.Vector3(),n:new THREE.Vector3(),e1:new THREE.Vector3(),e3:new THREE.Vector3(),
    fist:new THREE.Vector3(),wrist:new THREE.Vector3(),m:new THREE.Matrix4()}),[]);
  useEffect(()=>{
    const anchor=mouth.current;
    if(!birthday||!anchor||!body.current||!lArm.current||!rArm.current)return;
    const rig={body:body.current,arms:{[-1]:lArm.current,[1]:rArm.current}};
    mouths.set(role,anchor);rigs.set(role,rig);
    return()=>{if(mouths.get(role)===anchor)mouths.delete(role);if(rigs.get(role)===rig)rigs.delete(role);};
  },[birthday,role]);
  const skirt=useRef<THREE.Group>(null);
  const dressRig=useMemo(()=>({upper,lLeg,rLeg,lShin,rShin}),[]);
  const head = useRef<THREE.Group>(null);
  const nameMap = useMemo(() => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128;
    const ctx = c.getContext('2d')!; ctx.font = '400 44px Georgia'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff5dc';
    if(birthday){ctx.shadowColor='#1a1119';ctx.shadowBlur=8;ctx.lineWidth=5;ctx.strokeStyle='#301929ac';ctx.strokeText(role,256,60);}
    ctx.fillText(role, 256, 60);
    ctx.fillStyle = '#bcad8a'; ctx.font = '18px Arial'; ctx.letterSpacing = '4px'; if(!birthday) ctx.fillText(isWoman ? 'THE OTHER HALF' : 'YOUR STORY', 256, 96);
    const texture = new THREE.CanvasTexture(c); texture.colorSpace = THREE.SRGBColorSpace; return texture;
  }, [role, isWoman, birthday]);
  useEffect(()=>()=>nameMap.dispose(),[nameMap]);
  useFrame(({ clock }, delta) => {
    if (!body.current) return;
    const t = clock.elapsedTime, walking = moving || animation === 'walk';
    if(wishing==='blown'&&isWoman)exhale.current+=delta;
    else exhale.current=0;
    const blow=wishing==='blown'&&isWoman&&!reducedMotion?1-step(exhale.current,.28,1.22):0;
    const dance = animation === 'dance';
    const beat = reducedMotion?0:Math.max(0,time.current)*Math.PI*1.25;
    const stride = birthday&&walking ? Math.sin(t*9.5)*.52 : dance ? Math.sin(beat)*.18 : walking ? Math.sin(t * 8) * .42 : Math.sin(t * 1.25) * .018;
    const sit = animation === 'sit', hug = animation === 'hug', cut = animation === 'cut', feed = animation === 'feed', wave = animation === 'wave', hold = animation === 'hold', eat = birthday && animation === 'eat', seated = sit || eat, resting = birthday && animation === 'rest';
    const meal=lunchMotion(eat?mealAt:null,serverTime?.current??0);
    const ease = 1 - Math.exp(-delta * 11);
    body.current.position.y = THREE.MathUtils.lerp(body.current.position.y, seated ? (birthday?-.171:-.22) : birthday&&walking ? -.026+.034*Math.cos(t*9.5)**2 : dance ? .029*Math.sin(beat*2) : walking ? Math.abs(Math.sin(t * 8)) * .025 : Math.sin(t * 1.7) * .008, ease);
    const set = (ref: React.RefObject<THREE.Group | null>, x: number, z: number) => {
      if (ref.current) { ref.current.rotation.x = THREE.MathUtils.lerp(ref.current.rotation.x, x, ease); ref.current.rotation.z = THREE.MathUtils.lerp(ref.current.rotation.z, z, ease); }
    };
    set(lLeg, seated ? -1.05 : stride, 0); set(rLeg, seated ? -1.05 : -stride, 0);
    set(lShin, seated ? 1.05 : walking ? Math.max(0, -stride) * .8 : .03, 0); set(rShin, seated ? 1.05 : walking ? Math.max(0, stride) * .8 : .03, 0);
    if(birthday && seated) {
      set(lLeg,-1.38,0);set(rLeg,-1.38,0);
      set(lShin,1.53,0);set(rShin,1.53,0);
    }
    if(birthday && walking) {
      const lift=Math.cos(t*9.5);
      set(lShin,Math.max(0,-lift)*.73,0);
      set(rShin,Math.max(0,lift)*.73,0);
    }
    const cutStroke = Math.sin(Math.max(0, time.current) * 1.5) * .07;
    set(lArm, dance ? -1.10-.055*Math.sin(beat) : hug ? -1.1 : cut ? -1.2 + cutStroke : feed ? -.4 : sit ? -.6 : hold && holdSide==='left' ? -.07 : stride * -.7, hug ? -.43 : cut ? -.25 : hold && holdSide==='left' ? -.38 : .08);
    set(rArm, dance ? -1.19+.055*Math.sin(beat) : hug ? -1.18 : wave ? -.5 : cut ? -1.2 + cutStroke : feed && feeding ? -1.38 : sit ? -.6 : hold && holdSide==='right' ? -.07 : stride * .7, hug ? .43 : cut ? .23 : wave ? 2.2 : hold && holdSide==='right' ? .38 : -.08);
    set(lFore, dance ? -.86 : hug ? -.75 : cut ? -.28 : sit ? -.35 : -.12, 0);
    set(rFore, dance ? -.27 : wave ? -.8 + Math.sin(t * 9) * .18 : hug ? -.65 : feed && feeding ? -.45 : cut ? -.28 : sit ? -.35 : -.12, wave ? Math.sin(t * 9) * .16 : 0);
    body.current.rotation.z = THREE.MathUtils.lerp(body.current.rotation.z, dance ? .06*Math.sin(beat)*(isWoman?-1:1) : cut ? (isWoman ? -1:1)*(birthday?.028:.12) : 0,ease);
    if(birthday&&upper.current&&head.current){
      const age=time.current;
      if(!cut&&!feed&&!dance&&!wave&&!seated&&!hold&&!hug) {
        set(lArm,-.12-.74*stride,-.14);
        set(rArm,-.12+.74*stride,.14);
        set(lFore,-.22,0);
        set(rFore,-.22,0);
      }
      // The feeder turns to the cake to pick up the bite, then offers it.
      const offer=feed?feeding?step(age,...FEED.carry)-step(age,...FEED.back):step(age,1.2,2.0)-step(age,...FEED.back):0;
      const picking=feed&&feeding?step(age,-.1,.5)-step(age,1.0,1.7):0;
      upper.current.rotation.y=THREE.MathUtils.lerp(upper.current.rotation.y,.3*picking,ease);
      const chew=reducedMotion?0:.22*Math.sin(Math.max(0,age-3.02)*8.4)**2*(step(age,2.95,3.1)-step(age,4.1,4.6));
      mouthOpen.current=feed&&!feeding?step(age,1.32,1.95)*(1-step(age,2.5,2.95))+chew:0;
      if(eat&&meal.eating){
        const chewing=reducedMotion?0:.2*Math.sin((meal.t-2.7)*8.4)**2*(step(meal.t,2.7,2.85)-step(meal.t,3.9,4.3));
        mouthOpen.current=step(meal.t,1.85,2.25)*(1-step(meal.t,2.45,2.72))+chewing;
      }
      const grip=cut?(isWoman?step(age,.44,1.26)-step(age,8.82,9.42):step(age,-1.22,-.72)-step(age,10.77,11)):0;
      const lean=wishing?.074+.29*blow:hug?.075:dance?.035:cut?.17*grip:feed?(feeding?.11*offer+.14*picking:.21*offer):eat?.07+.10*meal.reach:walking?.068:0;
      upper.current.rotation.x=THREE.MathUtils.lerp(upper.current.rotation.x,lean,ease);
      head.current.rotation.y=THREE.MathUtils.lerp(head.current.rotation.y,resting?(isWoman?1:-1)*(asleep?.42:.2):cut?(isWoman?.27:-.27)*(1+step(age,9.4,10.8)):hug?.62:.45*picking,ease);
      for(const h of [lHand.current,rHand.current])h?.rotation.set(0,0,0);
      gripL.current=gripR.current=0;
      if(cut)body.current.updateWorldMatrix(true,true);
      for(const side of [-1,1]){
        const arm=(side<0?lArm:rArm).current!, fore=(side<0?lFore:rFore).current!;
        arm.rotation.y=THREE.MathUtils.lerp(arm.rotation.y,0,ease);
        fore.rotation.y=THREE.MathUtils.lerp(fore.rotation.y,0,ease);
        if(cut){
          // At a half turn, local +X points towards world -X.
          if(side===(isWoman?1:-1)){
            // Her fist closes around the handle; his hand closes over hers
            // (and holds the knife alone before she joins and after she lets go).
            const pose=cakeMotion(age,reducedMotion),K=knife;
            const hers=step(age,.44,1.26)-step(age,8.82,9.42);
            K.q.setFromEuler(K.euler.set(pose.pitch,pose.angle,pose.roll,'YXZ'));
            K.k.set(0,0,-1).applyQuaternion(K.q);K.x.set(1,0,0).applyQuaternion(K.q);
            // Knuckles up, turned a little toward her side of the table.
            K.n.set(0,1,0).addScaledVector(K.x,.3);K.n.addScaledVector(K.k,-K.n.dot(K.k)).normalize();
            K.fist.set(pose.x,pose.y,pose.z).addScaledVector(K.k,-.004);
            // His palm rests on the back of hers: one hand's thickness up, and
            // across, since his fingers come from the other side of the handle.
            if(!isWoman)K.fist.addScaledVector(K.n,.037*hers).addScaledVector(K.e3.crossVectors(K.n,K.k),-.094*hers);
            K.e1.copy(K.n).multiplyScalar(side);K.e3.crossVectors(K.e1,K.k);
            K.m.makeBasis(K.e1,K.k,K.e3).multiply(GRIP_BASIS);
            K.hand.setFromRotationMatrix(K.m);
            // The wrist sits where the closed fist puts the handle in the palm.
            K.wrist.set(-side*.032,-.052,0).applyQuaternion(K.hand);
            target.copy(K.fist).sub(K.wrist);
            arm.parent!.worldToLocal(target);
            // Waiting hands rest just above the table edge, never on the cloth.
            target.lerp(rest.set(arm.position.x+side*.05,1.0,.1),1-grip);
            // Elbow down and back, tucked in rather than flared toward the partner.
            solve(arm,fore,target,side,.2,.55);
            arm.updateMatrixWorld(true);
            const hand=(side<0?lHand:rHand).current!;
            fore.getWorldQuaternion(K.fore);
            hand.quaternion.identity().slerp(K.fore.invert().multiply(K.hand),grip);
            (side<0?gripL:gripR).current=grip*(isWoman?1:1-.38*hers);
          }else{
            // The free arm hangs relaxed beside the body, clear of the skirt.
            // Close to the idle pose, so it can be set directly.
            arm.rotation.set(-.1,0,side*(isWoman?.17:.12));
            fore.rotation.set(-.24,0,isWoman?side*.1:0);
          }
        }
      }
      if(isWoman&&!cut&&!seated&&!dance&&!hug){
        // Her bare arms hang outside the flared skirt: hold each hanging arm a
        // little away from the body and turn the forearm out at the elbow.
        for(const side of [-1,1]){
          if(side>0&&(wave||feed&&feeding))continue;
          const arm=(side<0?lArm:rArm).current!, fore=(side<0?lFore:rFore).current!;
          const hanging=1-THREE.MathUtils.smoothstep(-arm.rotation.x,.45,.85);
          arm.rotation.z=side*Math.max(side*arm.rotation.z,.165*hanging);
          fore.rotation.z=side*Math.max(side*fore.rotation.z,.1*hanging);
        }
      }
      if(feed&&feeding&&piece.current){
        // Stand at the table edge, reach over to the slice they cut, pinch
        // the bite and lift it straight to the partner's lips.
        const a=rArm.current!, f=rFore.current!, parent=a.parent!;
        const {home,above,turn,held,from,to,toward,desired,aim,got}=feedPoints;
        // The other arm hangs relaxed at the side.
        lArm.current!.rotation.set(-.1,0,-(isWoman?.17:.12));lFore.current!.rotation.set(-.24,0,isWoman?-.1:0);
        body.current.updateWorldMatrix(true,true);
        biteOnStand(bite,from);
        const lips=mouths.get(partner);
        if(lips)lips.getWorldPosition(to);
        else parent.localToWorld(to.set(0,1.52,.5));
        parent.localToWorld(toward.set(0,1.32,0)).sub(to).normalize();
        // Rest the tip at the lips, then slip it in as the mouth closes.
        to.addScaledVector(toward,.012-.024*step(age,2.02,2.5));
        parent.localToWorld(home.set(a.position.x+.05,1.0,.12));
        const carry=step(age,...FEED.carry),back=step(age,...FEED.back);
        if(age<FEED.carry[0]){
          // Over the bite first, then down onto it: the hand stays high above the cloth.
          above.copy(from);above.y+=.08;
          desired.copy(home).lerp(above,step(age,-.1,.5)).lerp(from,step(age,.42,FEED.reach));
        }else if(age<FEED.back[0]){
          desired.lerpVectors(from,to,carry);desired.y+=.09*Math.sin(Math.PI*carry);
        }else{
          desired.lerpVectors(to,home,back);desired.y+=.04*Math.sin(Math.PI*back);
        }
        // Aim the wrist so the fingertips land on the point.
        aim.copy(desired);
        for(let i=0;i<3;i++){
          solve(a,f,parent.worldToLocal(target.copy(aim)),1);
          a.updateMatrixWorld(true);
          piece.current.getWorldPosition(got);
          aim.add(desired).sub(got);
        }
        // Lifted as it lies on the slice, then turned tip first toward the partner.
        got.subVectors(to,from).setY(0).normalize();
        turn.setFromAxisAngle(UP,Math.atan2(-got.x,-got.z));
        held.identity().slerp(turn,step(age,FEED.carry[0],1.6));
        rHand.current!.getWorldQuaternion(piece.current.quaternion).invert().multiply(held);
        piece.current.visible=age>=FEED.pick&&age<FEED.release[1];
        piece.current.scale.setScalar(Math.max(.001,1-step(age,...FEED.release)));
        gripR.current=.45*(step(age,.5,FEED.pick)-step(age,2.2,2.6));
      }
      if(eat&&morsel.current){
        // Mandi is eaten by hand, with the right one: local -X, as they face +Z.
        const own=body.current,{home,desired,aim,got,from,to}=feedPoints;
        own.updateWorldMatrix(true,true);
        // The other forearm rests on the edge of the table.
        const other=rArm.current!;
        solve(other,rFore.current!,other.parent!.worldToLocal(own.localToWorld(target.set(.215,1.085,.30))),1,.6,.5);
        const a=lArm.current!,f=lFore.current!;
        own.localToWorld(home.set(-.215,1.075,.37));
        platePoint(role,from);
        if(!reducedMotion){
          // Small circles while the fingers mix rice and curry together.
          const mix=step(meal.t,.6,.85)-step(meal.t,1.1,BITE.pick);
          from.x+=.022*mix*Math.sin(meal.t*11);from.z+=.022*mix*Math.cos(meal.t*11);
        }
        mouth.current!.getWorldPosition(to);
        desired.copy(home).lerp(from,meal.reach).lerp(to,meal.lift);
        desired.y+=.05*Math.sin(Math.PI*meal.reach)*(1-meal.lift);
        aim.copy(desired);
        for(let i=0;i<4;i++){
          solve(a,f,a.parent!.worldToLocal(target.copy(aim)),-1,.75,.2);
          a.updateMatrixWorld(true);
          morsel.current.getWorldPosition(got);
          aim.add(desired).sub(got);
        }
        morsel.current.visible=meal.holding;
        morsel.current.scale.setScalar(Math.max(.001,1-step(meal.t,...BITE.release)));
        gripL.current=meal.eating?.45*(step(meal.t,.7,BITE.pick)-step(meal.t,2.4,2.75)):0;
      }
      const rig=rigs.get(partner);
      const near=!!rig&&body.current.getWorldPosition(pair.mine).distanceTo(rig.body.getWorldPosition(pair.theirs))<1.4;
      const pairing=near&&(hold||hug||dance);
      if(wave||pairing){
        upper.current.updateMatrixWorld(true);
        const {mine,theirs,point,dir,origin}=pair;
        const arms=(side:number)=>[(side<0?lArm:rArm).current!,(side<0?lFore:rFore).current!] as const;
        const reach=(side:number,world:THREE.Vector3,out=.78,back=.28)=>{
          const [arm,fore]=arms(side);
          solve(arm,fore,arm.parent!.worldToLocal(target.copy(world)),side,out,back);
        };
        const onPartner=(x:number,y:number,z:number)=>rig!.body.localToWorld(point.set(x,y,z));
        // Unit vector along one of my own body axes, in world space.
        const axis=(x:number,z:number)=>{body.current!.getWorldPosition(origin);return body.current!.localToWorld(dir.set(x,0,z)).sub(origin).normalize();};
        if(wave){
          // Upper arm raised out to the side, forearm upright, waving from the
          // elbow with the palm turned forward and a loose wrist.
          const swing=reducedMotion?0:Math.sin(t*7.5);
          reach(1,arms(1)[0].parent!.localToWorld(point.set(.37+.055*swing,1.6,.11)),.95,-.15);
          rHand.current?.rotation.set(0,1.45,.25*swing);
        }
        if(pairing&&hold){
          // Hands meet halfway between the two shoulders, at hip height and a
          // little forward; both partners aim at the same point every frame.
          const side=holdSide==='right'?1:-1;
          arms(side)[0].getWorldPosition(mine);rig!.arms[-side].getWorldPosition(theirs);
          point.addVectors(mine,theirs).multiplyScalar(.5);
          point.y-=.48;point.addScaledVector(axis(0,1),.05);
          point.addScaledVector(theirs.sub(mine).setY(0).normalize(),-.014);
          reach(side,point,.3,.6);
          (side<0?lHand:rHand).current?.rotation.set(0,-side*.9,side*.15);
        }
        if(pairing&&hug){
          // He holds her around the back of the waist; her arms go over his
          // shoulders. Elbows open out to the sides.
          for(const side of [-1,1]){
            reach(side,isWoman?onPartner(-side*.095,1.41,-.075):onPartner(-side*.105,1.04,-.115),.95,.05);
            // Her wrists bend so the hands lie flat on his upper back.
            (side<0?lHand:rHand).current?.rotation.set(isWoman?1.15:0,side*(isWoman?.6:1.2),0);
          }
        }
        if(pairing&&dance){
          // Closed dance hold: one pair of hands clasped out to the side at
          // shoulder height, his other hand on her back, hers on his shoulder.
          const clasp=isWoman?1:-1;
          arms(clasp)[0].getWorldPosition(mine);rig!.arms[-clasp].getWorldPosition(theirs);
          point.addVectors(mine,theirs).multiplyScalar(.5);
          point.y-=.03;point.addScaledVector(axis(clasp,0),.28);
          reach(clasp,point,.55,.45);
          (clasp<0?lHand:rHand).current?.rotation.set(0,-clasp*1.2,0);
          if(isWoman)reach(-1,onPartner(.15,1.35,-.015),.95,.05);
          else reach(1,onPartner(-.1,1.12,-.105),.75,.2);
        }
      }
    }
    if(birthday){
      // Sit down on the blanket, then lie back, turning about the hips. The
      // group stands at the hips, so getting up simply runs the same way back.
      lie.current=reducedMotion?+resting:THREE.MathUtils.clamp(lie.current+(resting?delta/1.9:-delta/.9),0,1);
      const down=step(lie.current,0,.5),back=step(lie.current,.42,1),own=body.current;
      const tilt=-Math.PI/2*back;
      own.rotation.x=tilt;
      own.position.z=-.87*Math.sin(tilt);
      // Lying down, the skirt settles flat under the quilt.
      skirt.current?.scale.setZ(1-.66*back);
      if(lie.current>0){
        own.position.y=THREE.MathUtils.lerp(.87,.26,down)-.87*Math.cos(tilt);
        const knee=1.45*Math.sin(Math.PI*down);
        for(const [leg,shin] of [[lLeg,lShin],[rLeg,rShin]] as const){
          leg.current!.rotation.set(-1.52*down*(1-back)-.5*Math.sin(Math.PI*down),0,0);
          shin.current!.rotation.set(knee,0,0);
        }
        for(const side of [-1,1]){
          const arm=(side<0?lArm:rArm).current!,fore=(side<0?lFore:rFore).current!;
          // One hand on the tummy, the other out on the quilt to find the partner's.
          const inner=side===(isWoman?1:-1);
          rest.set(side*.27,.76,.05);
          target.set(...(inner?[side*.345,.80,.075]:[side*.07,1.045,.215]) as [number,number,number]);
          target.lerp(rest,1-back);
          solve(arm,fore,target,side,inner?.3:.95,inner?.6:.25);
          if(inner)(side<0?lHand:rHand).current?.rotation.set(0,-side*.9*back,0);
        }
      }
    }
    if (head.current) { head.current.rotation.x = THREE.MathUtils.lerp(head.current.rotation.x, resting ? .1 : wishing?.17-.08*blow:cut ? (birthday?.29*(1-step(time.current,8.4,10.3)):.17) : feed ? -.07 : eat ? .05+.2*meal.reach*(1-meal.lift) : .015 * Math.sin(t), ease); head.current.rotation.z = THREE.MathUtils.lerp(head.current.rotation.z, dance ? .07*Math.sin(beat*.5)*(isWoman?-1:1) : hug ? .1 : posing && !reducedMotion && !cut && !feed ? (isWoman?.105:-.065) : 0, ease); }
  },-.5); // Pose the limbs before the dress samples their rotations.
  const topColor = isWoman ? birthday ? dressColor:'#b78487' : birthday ? shirtColor : '#e9e0ca';
  return <group>
    {birthday&&<SoftShadow y={.056} width={1.06} depth={.71} opacity={.74}/>}
    <group ref={body}>
      <group ref={upper} position={[0,.91,0]}><group position={[0,-.91,0]}>
      {textile?<PhotoOutfit woman={isWoman} map={textile} skin={skin}/>:<Part position={[0, 1.14, 0]} scale={isWoman ? [.19, .29, .115] : [.225, .31, .125]} color={topColor}/>}
      <Part position={[0, .89, 0]} scale={[.175, .17, birthday&&!isWoman?.114:.125]} color={isWoman ? birthday?topColor:'#a66f79' : '#303739'}/>
      {isWoman&&textile&&<group ref={skirt}><DressPanels map={textile} rig={dressRig}/></group>}
      {isWoman&&!birthday&&<mesh position={[0,.70,0]} castShadow><cylinderGeometry args={[.155, .29, .47, 32]}/><meshStandardMaterial color={topColor} roughness={.88}/></mesh>}
      {!birthday && isWoman && <mesh position={[0, .985, 0]}><cylinderGeometry args={[.179, .18, .035, 24]}/><meshStandardMaterial color="#c0a376" metalness={.35} roughness={.48}/></mesh>}
      {!birthday && !isWoman && <><Part position={[-.067, 1.405, .09]} scale={[.06, .07, .025]} color="#f9efdd"/><Part position={[.067, 1.405, .09]} scale={[.06, .07, .025]} color="#f9efdd"/>{[1.29, 1.19, 1.09].map(y => <Part key={y} position={[0,y,.129]} scale={[.009,.009,.007]} color="#8a8273"/>)}</>}
      {!birthday&&<Part position={[0, 1.455, 0]} scale={[.061,.093,.06]} color={skin}/>}
      <group ref={head} position={[0, birthday?(isWoman?1.609:1.626):1.635, .006]}>
        {birthday ? <><StorybookHead eyesClosed={asleep||isWoman&&wishing==='lit'} girl={isWoman} skin={skin} still={reducedMotion||posing} mouth={mouthOpen}/><group ref={mouth} position={mouthPoint(isWoman)}/></> : <>
        <Part scale={[.123, .171, .112]} color={skin}/>
        <Part position={[0, -.095, .028]} scale={[.081, .065, .079]} color={skin}/>
        {[-1, 1].map(side => <group key={side}>
          <Part position={[side * .121, -.006, -.009]} scale={[.021,.041,.025]} color={skin}/>
          <Part position={[side * .045, .021, .099]} scale={[.023,.012,.011]} color="#ede5d8"/>
          <Part position={[side * .044, .021, .109]} scale={[.009,.011,.005]} color="#372922"/>
          <Part position={[side * .044, .046, .096]} scale={[.03,.007,.01]} color="#3c2c25"/>
          {isWoman && <Part position={[side * .126, -.048, -.005]} scale={[.008,.018,.008]} color="#d7b579"/>}
        </group>)}
        <Part position={[0,-.012,.113]} scale={[.021,.034,.023]} color={skin}/>
        <Part position={[0,-.068,.105]} scale={[.03,.005,.006]} color="#844e49"/>
        <Part position={[0,.085,-.03]} scale={[.13,.1,.12]} color="#28201e"/>
        {isWoman ? <><Part position={[0,-.08,-.087]} scale={[.143,.23,.06]} color="#28201e"/>{[-1,1].map(s => <Part key={s} position={[s * .113,-.095,-.014]} scale={[.034,.23,.059]} color="#352822"/>)}</> : <><Part position={[-.045,.135,.022]} scale={[.103,.049,.092]} color="#302521"/><Part position={[.074,.106,.012]} scale={[.045,.052,.078]} color="#302521"/></>}
        </>}
      </group>
      {[-1,1].map(side => <group key={side} ref={side < 0 ? lArm : rArm} position={[side * (isWoman ? .19 : .225), 1.365, 0]}>
        {birthday?isWoman?<>
          <BareArm part="upper" skin={skin}/>
          <TailoredLimb part="shortSleeve" map={textile} woman color={topColor}/>
        </>:<TailoredLimb part="sleeve" map={textile} woman={false} color={topColor}/>:<Limb length={.275} radius={.055} color={topColor}/>}
        <group ref={side < 0 ? lFore : rFore} position={[0,birthday?-.307:-.26,0]}>
          {birthday?isWoman?<BareArm part="forearm" skin={skin}/>:<TailoredLimb part="forearm" map={textile} woman={false} color={topColor}/>:<Limb length={.26} radius={.042} color={isWoman?skin:topColor}/>} {!birthday && !isWoman && <Part position={[0,-.235,0]} scale={[.045,.027,.043]} color="#f4e9d5"/>}{birthday&&!isWoman&&<mesh position={[0,-.272,0]}><cylinderGeometry args={[.047,.041,.046,20]}/><meshStandardMaterial color={topColor} roughness={.78}/></mesh>}{birthday?<group ref={side<0?lHand:rHand} position={[0,-.331,0]}>
            <Hand side={side} skin={skin} grip={side<0?gripL:gripR}/>
            {side>0&&animation==='feed'&&feeding&&<group ref={piece} position={[-.024,-.079,.012]} visible={false}><CakeBite index={bite}/></group>}
            {side<0&&animation==='eat'&&<group ref={morsel} position={[.024,-.079,.012]} visible={false}><Morsel/></group>}
          </group>:<><Part position={[0,-.295,.014]} scale={[.035,.059,.025]} color={skin}/><Part position={[-side*.028,-.277,.025]} scale={[.017,.033,.015]} color={skin}/></>}
          {!birthday&&side>0&&animation==='feed'&&feeding&&<mesh position={[0,-.35,.02]}><boxGeometry args={[.075,.065,.065]}/><meshStandardMaterial color="#edddbf" roughness={.65}/></mesh>}</group>
      </group>)}
      </group></group>
      {[-1,1].map(side => <group key={side} ref={side < 0 ? lLeg : rLeg} position={[side*.096,.87,0]}>
        {birthday?<TailoredLimb part="thigh" woman={isWoman} color={isWoman ? skin : '#292734'}/>:<Limb length={.42} radius={isWoman ? .065 : .079} color={isWoman ? skin : '#303739'}/>}
        <group ref={side < 0 ? lShin : rShin} position={[0,-.405,0]}>{birthday?<TailoredLimb part="calf" woman={isWoman} color={isWoman ? skin : '#292734'}/>:<Limb length={.39} radius={.055} color={isWoman ? skin : '#303739'}/>}
          {birthday&&<Part position={[0,-.445,.045]} scale={[.063,.017,.131]} color="#372323"/>}<Part position={[0,birthday?-.415:-.39,.045]} scale={[.06,.048,.125]} color={birthday?isWoman?'#b78a72':'#503633':isWoman?'#b5a086':'#43362d'}/></group>
      </group>)}
    </group>
    {label && <sprite position={[0,birthday?2.013:2.04,0]} scale={[1.6,.4,1]}><spriteMaterial map={nameMap} transparent opacity={.86} depthWrite={false}/></sprite>}
  </group>;
}
