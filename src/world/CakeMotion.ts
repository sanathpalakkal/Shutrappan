import * as THREE from 'three';

// The server clock drives the blade, both hands and the movable sector.
// The cake is modelled in its own units (RADIUS, HEIGHT, GRIP...) and drawn at
// SCALE: a 34 cm cake, 12 cm tall, on a pedestal stand at the front of the
// table, where the couple can reach it.
export const SCALE = .34;
export const CENTER = .85, TABLE_TOP = .875, BASE = .971, RADIUS = .50, HEIGHT = .345;
export const HALF_SLICE = Math.PI / 14;
export const GRIP = .855;
// The knife lies flat on the tablecloth to the left of the stand until lifted.
const REST_X = -.34, REST_Y = TABLE_TOP+.0105;
export const step = THREE.MathUtils.smootherstep;

export function cakeMotion(t:number, still=false) {
  const pickUp = step(t,-.72,.12), putDown = step(t,9.98,10.77);
  const across = step(t,-.28,.89)-step(t,9.15,10.45);
  const first = step(t,2.92,4.41)-step(t,4.63,5.5);
  const second = step(t,6.04,7.32)-step(t,8.48,9.47);
  const slide = SLICE_SLIDE*step(t,7.43,8.42);
  const press = first+second;
  const saw = still ? 0 : .03*Math.sin(t*13)*Math.sin(press*Math.PI);
  const angle = HALF_SLICE*(2*step(t,5.5,6.04)-1)*across;
  const resting = 1-pickUp+putDown;
  const roll = resting*Math.PI/2;
  const distance = SCALE*(GRIP+saw);
  const x = Math.sin(angle)*distance+REST_X*(1-across);
  const z = CENTER+Math.cos(angle)*distance+SCALE*slide*(1-step(t,9.08,10.12));
  // Tip the blade up during the lift so the tip clears the candles.
  const pitch=.32*(step(t,-.7,-.04)-step(t,.86,1.52)+step(t,9.03,9.37)-step(t,10.46,10.77));
  const lift=.52*(pickUp-putDown)-.085*(step(t,-.68,-.15)-step(t,.87,1.41)+step(t,9.05,9.4)-step(t,10.46,10.77));
  const y = BASE+SCALE*(.032+lift-.477*press)-(BASE+SCALE*.032-REST_Y)*resting;
  return { x,y,z,angle,roll,pitch,slide,first,second };
}

// Hand over hand: her fingers wrap the handle, his close over hers.
export function gripPoint(t:number, woman:boolean, still:boolean, target:THREE.Vector3) {
  const pose=cakeMotion(t,still);
  const offset=woman ? -.012 : .016, over=woman ? .004 : .03;
  return target.set(pose.x+offset*Math.sin(pose.angle),pose.y+over-Math.sin(pose.pitch)*offset,pose.z+offset*Math.cos(pose.angle));
}

// Solve the elbow in the plane of the shoulder, hand and elbow pole: by
// default out to the side; `out` and `back` turn it down and behind instead.
// Both segments keep their lengths even during an interrupted approach.
export function armSolver() {
  const down=new THREE.Vector3(0,-1,0);
  const axis=new THREE.Vector3(), elbow=new THREE.Vector3(), forearm=new THREE.Vector3();
  const inverse=new THREE.Quaternion();
  return (arm:THREE.Group, fore:THREE.Group, hand:THREE.Vector3, side:number, out=.78, back=.28) => {
    axis.copy(hand).sub(arm.position);
    const a=-fore.position.y, b=.331;
    const d=THREE.MathUtils.clamp(axis.length(),Math.abs(a-b)+.001,a+b-.0001);
    axis.normalize();
    const along=(a*a-b*b+d*d)/(2*d);
    elbow.set(side*out,-1,-back);
    elbow.addScaledVector(axis,-axis.dot(elbow)).setLength(Math.sqrt(Math.max(0,a*a-along*along)));
    elbow.addScaledVector(axis,along);
    forearm.copy(axis).multiplyScalar(d).sub(elbow);
    arm.quaternion.setFromUnitVectors(down,elbow.normalize());
    inverse.copy(arm.quaternion).invert();
    fore.quaternion.setFromUnitVectors(down,forearm.normalize().applyQuaternion(inverse));
  };
}

// The slice they cut is shared as two bites: whoever feeds first breaks off
// the pointed tip, the second takes the outer piece with the strawberry. Each
// is a block of the slice in cake units (radius, height and half-turn
// angles), the rest of the slice stays on the stand.
export type CakeBlock = { a0:number; a1:number; r0:number; r1:number; y0:number; y1:number };
export const SLICE_SLIDE = .222;
const BITE_Y = .155, BITE_SPLIT = .3;
export const SLICE_BASE: CakeBlock = { a0:-HALF_SLICE, a1:HALF_SLICE, r0:0, r1:RADIUS, y0:0, y1:BITE_Y };
export const BITES: CakeBlock[] = [
  { a0:-HALF_SLICE, a1:HALF_SLICE, r0:0, r1:BITE_SPLIT, y0:BITE_Y, y1:HEIGHT },
  { a0:-HALF_SLICE, a1:HALF_SLICE, r0:BITE_SPLIT, r1:RADIUS, y0:BITE_Y, y1:HEIGHT },
];
// Feeding timeline (seconds after the moment starts): reach and pinch the
// bite, lift it away at PICK, then carry it to the partner's lips.
export const FEED = { reach:.72, pick:.86, carry:[.95,2.14] as const, release:[2.13,2.6] as const, back:[2.83,4.48] as const };
// Centre of a bite in cake units (area centroid of the wedge section).
export function biteCentre(block:CakeBlock, out:THREE.Vector3) {
  const {r0,r1,y0,y1}=block;
  const r=2/3*(r1**3-r0**3)/(r1**2-r0**2);
  return out.set(0,(y0+y1)/2,r);
}
// World position of a bite still on the slice, once the slice is drawn out.
export function biteOnStand(index:number, out:THREE.Vector3) {
  biteCentre(BITES[index],out);
  return out.set(0,BASE+SCALE*out.y,CENTER+SCALE*(out.z+SLICE_SLIDE));
}
