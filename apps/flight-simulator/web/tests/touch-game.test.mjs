import {test} from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {existsSync} from 'node:fs'
registerHooks({resolve(specifier,context,next){
 if(specifier.startsWith('.')){const url=new URL(specifier+'.ts',context.parentURL);if(existsSync(url))return next(url.href,context)}
 return next(specifier,context)
}})
const {Game}=await import('../src/flight/game.ts')
const {CONFIG}=await import('../src/flight/config.ts')
function game(){return new Game(Object.fromEntries(['onScenario','onBreak','onRepair','onCharge','onDeploy','onDurableEnd','onEmergency'].map(key=>[key,()=>{}])))}
test('cargo failure reduces accumulated score and repair stops the loss',()=>{
 const g=game();g.score=5000;g.breakRandom(['cargo']);g.update(1000)
 assert.ok(g.score<5000);assert.equal(g.cargoLost,CONFIG.CARGO_LOSS_PER_SEC)
 assert.ok(g.pendingEvents.some(event=>event.type==='cargo_loss'))
 assert.equal(g.tapRepair('cargo'),true);const score=g.score;g.update(1000);assert.ok(g.score>score);assert.equal(g.cargoLost,600)
})
test('cargo cannot reduce score below zero or overrun the last frame',()=>{
 const g=game();g.breakRandom(['cargo']);g.update(1000);assert.equal(g.score,0)
 g.elapsedMs=CONFIG.GAME_SECONDS*1000-10;g.score=1000;const loss=g.cargoLost;g.update(1000);assert.ok(g.cargoLost-loss<=6.001)
})
test('blasters cannot fire until repaired',()=>{
 const g=game();assert.equal(g.shot(),true);g.breakRandom(['blasters']);assert.equal(g.shot(),false);assert.equal(g.shots,1);g.tapRepair('blasters');assert.equal(g.shot(),true)
})
test('engines slow flight and earnings; shields multiply collision damage',()=>{
 const healthy=game(),broken=game();broken.breakRandom(['engines']);assert.ok(broken.speed<healthy.speed);assert.ok(broken.pointsPerSec<healthy.pointsPerSec)
 const shielded=game(),unshielded=game();unshielded.breakRandom(['shields']);shielded.hit('asteroid');unshielded.hit('asteroid');assert.equal(unshielded.damageTaken,shielded.damageTaken*2)
})
test('snapshots preserve lost cargo and Temporal thresholds across a reload',()=>{
 const g=game();g.score=12000;g.nextThreshold=20000;g.breakRandom(['cargo']);g.update(1000);const restored=game();restored.restore(g.snapshot());assert.equal(restored.cargoLost,g.cargoLost);assert.equal(restored.nextThreshold,20000);assert.equal(restored.broken('cargo'),true)
})
test('ring chance uses resolved hits and misses, with a 50 percent start',()=>{
 const g=game();assert.equal(g.accuracy,.5);g.shot();assert.equal(g.accuracy,.5)
 g.destroyed('mine',1,30);assert.equal(g.accuracy,1)
 g.missed();assert.equal(g.accuracy,.5);g.missed();assert.equal(g.accuracy,1/3)
 g.enemyDestroyed(30);assert.equal(g.accuracy,.5)
})
test('manual repair earns remaining 1000 point bonus only on the final tap',()=>{
 const g=game();g.elapsedMs=45000;g.breakRandom(['engines']);assert.equal(g.systems.engines.need,3)
 const before=g.score;g.tapRepair('engines');g.tapRepair('engines');assert.equal(g.score,before)
 g.elapsedMs+=1500;assert.equal(g.repairBonusRemaining('engines'),.5);g.tapRepair('engines');assert.equal(g.score-before,500)
 g.tapRepair('engines');assert.equal(g.score-before,500)
})
test('late repairs and automatic Temporal repairs earn no repair bonus',()=>{
 const g=game();g.breakRandom(['engines']);g.elapsedMs+=3001;const before=g.score;g.tapRepair('engines');assert.equal(g.score,before)
 g.breakRandom(['engines']);g.charges=1;g.deployTemporal();assert.equal(g.score,before);assert.equal(g.broken('engines'),false)
})
