import test from 'node:test';
import assert from 'node:assert/strict';
import {keyboardPress} from '../src/shared/keyboardPress.ts';
const pointer=(pointerType='touch',extra={})=>({pointerType,button:0,isPrimary:true,preventDefault(){},...extra});
const click=(detail=1)=>({detail,preventDefault(){}});
test('touch, pen and mouse presses work without a click; the following click does not duplicate input',()=>{
 for(const kind of ['touch','pen','mouse']){
  let value='';const handlers=keyboardPress(()=>value+='.'),back=keyboardPress(()=>value=value.slice(0,-1));
  handlers.onpointerdown(pointer(kind));assert.equal(value,'.');
  handlers.onclick(click());assert.equal(value,'.');
  handlers.onpointerdown(pointer(kind));assert.equal(value,'..');
  back.onpointerdown(pointer(kind));assert.equal(value,'.');
  back.onclick(click());assert.equal(value,'.');
  back.onpointerdown(pointer(kind));assert.equal(value,'');
 }
});
test('click-only accessibility and Enter/Space activation remain available after a dropped pointer click',()=>{
 let count=0;const handlers=keyboardPress(()=>count++);
 handlers.onclick(click());assert.equal(count,1);
 for(const key of ['Enter',' ']){
  handlers.onpointerdown(pointer());
  let stopped=false;handlers.onkeydown({key,stopPropagation(){stopped=true}});
  assert.equal(stopped,true);handlers.onclick(click());
 }
 assert.equal(count,5);
});
test('secondary touches and right-button presses do not type',()=>{
 let count=0;const handlers=keyboardPress(()=>count++);
 handlers.onpointerdown(pointer('touch',{isPrimary:false}));handlers.onpointerdown(pointer('mouse',{button:2}));
 assert.equal(count,0);
});

test('rapid repeat presses do not duplicate when the driver delays both clicks',()=>{
 let count=0;const handlers=keyboardPress(()=>count++);
 handlers.onpointerdown(pointer());handlers.onpointerdown(pointer());
 assert.equal(count,2);handlers.onclick(click());handlers.onclick(click());
 assert.equal(count,2);
 handlers.onpointerdown(pointer());handlers.onclick(click(0));
 assert.equal(count,4); // A separate assistive activation still works.
});
