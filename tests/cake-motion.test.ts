import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BASE, CENTER, HALF_SLICE, RADIUS, SCALE, armSolver, cakeMotion, gripPoint } from '../src/world/CakeMotion.ts';

test('each stroke lands on a radial edge before the wedge slides clear',()=>{
  for(const still of [false,true]){
    for(const [t,sign] of [[4.5,-1],[7.4,1]]){
      const p=cakeMotion(t,still);
      assert.equal(p.angle,sign*HALF_SLICE);
      assert.ok(Math.abs(p.y-SCALE*.075-BASE)<1e-6);
      assert.equal(p.slide,0);
      assert.equal(p.roll,0);
    }
    let slide=0;
    for(let frame=0;frame<=660;frame++){
      const {slide:next}=cakeMotion(frame/60,still);
      assert.ok(next>=slide);
      assert.ok(next+RADIUS<.77,'slice must stay on the platter');
      slide=next;
    }
    assert.ok(slide>.2);
    const end=cakeMotion(11,still),late=cakeMotion(8000,still);
    assert.deepEqual(late,end);
    assert.equal(end.roll,Math.PI/2);
    assert.ok(Math.abs(end.x)>RADIUS*SCALE,'the knife rests beside the stand');
  }
});

test('both inside hands can reach the shared grip during the cuts',()=>{
  const solve=armSolver();
  const target=new THREE.Vector3(),world=new THREE.Vector3();
  for(const woman of [false,true]){
    const side=woman?1:-1;
    const root=new THREE.Group(),waist=new THREE.Group(),arm=new THREE.Group(),fore=new THREE.Group(),hand=new THREE.Group();
    root.position.set(side*.35,0,1.485);
    root.rotation.y=Math.PI;
    root.add(waist);waist.add(arm);arm.add(fore);fore.add(hand);
    waist.position.y=.91;waist.rotation.x=.17;
    arm.position.set(side*(woman?.19:.225),1.365-.91,0);
    fore.position.y=-.307;hand.position.y=-.331;
    for(let frame=90;frame<520;frame++){
      gripPoint(frame/60,woman,false,world);
      assert.ok(world.z>CENTER+RADIUS*SCALE,'hands stay outside the smaller cake');
      waist.worldToLocal(target.copy(world));
      solve(arm,fore,target,side);
      const error=hand.getWorldPosition(target).distanceTo(world);
      assert.ok(error<.01,`missed by ${error} at frame ${frame}`);
    }
  }
});
