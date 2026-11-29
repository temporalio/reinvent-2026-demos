import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {touchTarget} from '../src/flight/touchAim.ts';
function fixture(width,height){
 const camera=new THREE.PerspectiveCamera(84,width/height,.1,1000);camera.updateMatrixWorld();
 const world=(x,y,z=-100,radius=1)=>({position:new THREE.Vector3(x,y,z),radius});
 return {camera,world,pick:(aim,targets)=>touchTarget(aim,camera,width,height,targets)};
}
test('portrait taps can miss a small target by 70 pixels and still lock on',()=>{
 const f=fixture(540,960),t=f.world(0,0);
 assert.equal(f.pick({x:140/540,y:0},[t]),t);
 assert.equal(f.pick({x:0,y:140/960},[t]),t);
 assert.equal(f.pick({x:.8,y:0},[t]),undefined);
});
test('landscape and scaled views retain generous circular screen-space targeting',()=>{
 for(const [w,h] of [[960,540],[1080,1920],[1920,1080]]){
  const f=fixture(w,h),t=f.world(0,0),padding=Math.max(72,Math.min(180,Math.min(w,h)*.14));
  assert.equal(f.pick({x:2*(padding-5)/w,y:0},[t]),t);
  assert.equal(f.pick({x:0,y:2*(padding-5)/h},[t]),t);
 }
});
test('nearest visible target wins; behind-camera and offscreen objects never steal taps',()=>{
 const f=fixture(540,960),near=f.world(0,0),other=f.world(8,0);
 assert.equal(f.pick({x:0,y:0},[other,near]),near);
 assert.equal(f.pick({x:0,y:0},[f.world(0,0,100),f.world(1000,0)]),undefined);
});
test('large target silhouettes remain hittable beyond their centers padding',()=>{
 const f=fixture(540,960),t=f.world(0,0,-15,4);
 assert.equal(f.pick({x:.5,y:0},[t]),t);
});
