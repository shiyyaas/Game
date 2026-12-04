import test from 'node:test'
import assert from 'node:assert/strict'
import {Gestures, type Landmark} from '../src/gestures'
import {Fight, moves} from '../src/combat'

const neutral = ():Landmark[] => {
  const p:Landmark[] = Array.from({length:33},()=>({x:.5,y:.5,z:0,visibility:.99}))
  const set = (i:number,x:number,y:number,z:number) => Object.assign(p[i],{x,y,z})
  set(11,.58,.35,0); set(12,.42,.35,0)
  set(13,.61,.46,-.025); set(14,.39,.46,0)
  set(15,.59,.39,-.067); set(16,.41,.39,-.035)
  set(23,.55,.55,0); set(24,.45,.55,0)
  set(25,.55,.725,0); set(26,.45,.725,0)
  set(27,.55,.9,0); set(28,.45,.9,0)
  return p
}
function sequence() {
  const detector = new Gestures()
  let at = 0
  const frame = (edit?:(p:Landmark[])=>void, gap=33) => {
    const points = neutral()
    edit?.(points)
    at += gap
    return detector.process({points,at,aspect:4/3})
  }
  for(let i=0;i<43;i++) assert.deepEqual(frame(),[])
  assert.equal(detector.calibrated,true)
  return {detector,frame}
}
const move = (p:Landmark[],i:number,delta:Partial<Landmark>) => Object.assign(p[i],delta)
const jab = (p:Landmark[]) => move(p,15,{z:-.125})
const action = (events:ReturnType<Gestures['process']>)=>events[0]?.action

test('jab emits at the extension peak and starts combat before the arm recovers',()=>{
  const {frame} = sequence()
  const fight = new Fight('rookie',true)
  assert.deepEqual(frame(p=>move(p,15,{z:-.082})),[])
  const peak = frame(jab)
  assert.equal(action(peak),'jab')
  fight.input(peak[0])
  fight.step()
  assert.equal(fight.player.attack?.move,'jab')
  for(let i=0;i<moves.jab.startup;i++) {
    assert.deepEqual(frame(jab),[])
    fight.step()
  }
  assert.equal(fight.bot.hp,93)
  for(let i=0;i<4;i++) frame()
  assert.equal(action(frame(jab)),'jab')
})
test('rear straight, hook, and uppercut have distinct peak sequences',()=>{
  assert.equal(action(sequence().frame(p=>move(p,16,{z:-.133}))), 'cross')
  assert.equal(action(sequence().frame(p=>move(p,15,{x:.468,z:-.074}))), 'hook')
  assert.equal(action(sequence().frame(p=>move(p,15,{y:.278,z:-.067}))), 'uppercut')
})
test('leg gestures require visible legs and distinct motion',()=>{
  const front = (p:Landmark[]) => { move(p,25,{y:.62,z:-.065}); move(p,27,{y:.68,z:-.17}) }
  assert.equal(action(sequence().frame(front)), 'frontKick')
  assert.equal(action(sequence().frame(p=>{
    move(p,25,{y:.619,z:-.06}); move(p,27,{x:.45,y:.68,z:-.121})
  })), 'roundhouse')
  assert.equal(action(sequence().frame(p=>{
    move(p,25,{y:.584,z:-.1}); move(p,27,{y:.71,z:-.04})
  })), 'knee')
  assert.deepEqual(sequence().frame(p=>{front(p);move(p,28,{visibility:.2})}),[])
})
test('missing torso, hidden wrist and stale gaps cannot trigger phantom attacks',()=>{
  const {detector,frame} = sequence()
  assert.deepEqual(frame(p=>{jab(p);move(p,11,{visibility:.1})}),[])
  assert.equal(detector.confidence,0)
  assert.deepEqual(frame(jab),[])
  for(let i=0;i<5;i++) frame()
  assert.deepEqual(frame(p=>{jab(p);move(p,15,{visibility:.15})}),[])
  assert.deepEqual(frame(jab),[])
  for(let i=0;i<5;i++) frame()
  assert.deepEqual(frame(jab,300),[])
})
test('sustained defensive postures emit their own actions',()=>{
  const cases = {
    highGuard:(p:Landmark[])=>{move(p,15,{y:.322});move(p,16,{y:.322})},
    lowGuard:(p:Landmark[])=>{[11,12,23,24].forEach(i=>p[i].y+=.023);move(p,15,{y:.5});move(p,16,{y:.5})},
    duck:(p:Landmark[])=>{[11,12,13,14,15,16,23,24].forEach(i=>p[i].y+=.09)},
    slip:(p:Landmark[])=>{[11,12,13,14,15,16].forEach(i=>p[i].x+=.065)},
  }
  for (const [name,edit] of Object.entries(cases)) {
    const {frame}=sequence()
    assert.deepEqual(frame(edit),[])
    assert.deepEqual(frame(edit),[])
    assert.deepEqual(frame(edit),[])
    assert.equal(action(frame(edit)),name)
  }
})

test('a slow camera can calibrate from shoulders and hips before the fists are visible',()=>{
  const detector = new Gestures()
  for(let at=0;at<=1200;at+=400) {
    const points = neutral()
    for(const index of [13,14,15,16]) points[index].visibility = .1
    assert.deepEqual(detector.process({points,aspect:4/3,at},false),[])
  }
  assert.equal(detector.calibrated,true)
  for(let at=1300;at<=1500;at+=50) detector.process({points:neutral(),aspect:4/3,at})
  const points = neutral()
  jab(points)
  points[16].visibility = .1
  assert.equal(action(detector.process({points,aspect:4/3,at:1550})),'jab')
})

test('a late result maintains tracking without emitting an attack',()=>{
  const detector = new Gestures()
  for(let at=0;at<=1400;at+=33) detector.process({points:neutral(),aspect:4/3,at})
  const points = neutral()
  jab(points)
  assert.deepEqual(detector.process({points,aspect:4/3,at:1430},false),[])
  assert.equal(detector.calibrated,true)
  assert.ok(detector.confidence > .9)
})
