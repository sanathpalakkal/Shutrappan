import * as THREE from 'three';
import type { Role } from '../../shared/types';

// Each birthday head publishes the centre of its mouth, so the partner who
// feeds a piece of cake can bring it exactly to the lips.
export const mouths=new Map<Role,THREE.Object3D>();
// Each birthday avatar also publishes its body and shoulders, so paired
// moments (holding hands, hugging, dancing) can aim at the partner's real
// hands, back and shoulders every frame and stay connected while moving.
export type Rig={body:THREE.Object3D;arms:{[side:number]:THREE.Object3D}};
export const rigs=new Map<Role,Rig>();
