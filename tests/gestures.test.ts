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
  detector.controls = 'detailed'
  let at = 0
  const frame = (edit?:(p:Landmark[])=>void, gap=33) => {
    const points = neutral()
    edit?.(points)
    at += gap
    return detector.process({points,at,aspect:4/3})
  }
  for(let i=0;i<43;i++) assert.deepEqual(frame(),[])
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
test('one visible arm can punch without the torso, opposite arm, or calibration',()=>{
  const {frame} = partial([11,13,15])
  for(let i=0;i<3;i++) assert.deepEqual(frame(),[])
  assert.equal(action(frame(p=>move(p,15,{z:-.155}))),'jab')
})

test('losing the opposite arm during a punch leaves the striking arm active',()=>{
  const {frame} = sequence()
  assert.equal(action(frame(points=>{
    for (const joint of [12,14,16]) points[joint].visibility = .1
    jab(points)
  })),'jab')
})

test('a visible forearm can punch before either shoulder appears',()=>{
  const {frame} = partial([13,15])
  for(let i=0;i<3;i++) assert.deepEqual(frame(),[])
  assert.equal(action(frame(p=>move(p,15,{z:-.155}))),'jab')
})

test('an arm returning after occlusion does not fire until rearmed',()=>{
  const {frame} = sequence()
  assert.deepEqual(frame(p=>move(p,15,{visibility:.1})),[])
  assert.deepEqual(frame(jab),[])
  for(let i=0;i<4;i++) frame()
  assert.deepEqual(frame(jab,300),[])
})

test('leg-only motion is ignored in upper-body camera mode',()=>{
  const {frame} = sequence()
  assert.deepEqual(frame(p=>{move(p,25,{y:.62,z:-.065});move(p,27,{y:.68,z:-.17})}),[])
})

function partial(visible:number[]) {
  const detector = new Gestures()
  detector.controls = 'detailed'
  let at = 0
  return { frame(edit?:(p:Landmark[])=>void) {
    const points = neutral()
    points.forEach((point,index)=>{if (!visible.includes(index)) point.visibility = .1})
    edit?.(points)
    at+=33
    return detector.process({points,at,aspect:4/3})
  }}
}

test('sustained defensive postures emit their own actions',()=>{
  const cases = {
    highGuard:(p:Landmark[])=>{move(p,15,{y:.322});move(p,16,{y:.322})},
    lowGuard:(p:Landmark[])=>{[11,12,23,24].forEach(i=>p[i].y+=.023);move(p,15,{y:.5});move(p,16,{y:.5})},
    duck:(p:Landmark[])=>{[11,12,13,14,15,16,23,24].forEach(i=>p[i].y+=.09)},
    slip:(p:Landmark[])=>{[11,13,15].forEach(i=>p[i].y+=.061)},
  }
  for (const [name,edit] of Object.entries(cases)) {
    const {frame}=sequence()
    assert.deepEqual(frame(edit),[])
    assert.deepEqual(frame(edit),[])
    assert.deepEqual(frame(edit),[])
    assert.equal(action(frame(edit)),name)
  }
})

test('one visible arm can guard and shoulders alone can duck',()=>{
  const guard = partial([11,13,15])
  const shoulders = partial([11,12])
  guard.frame()
  shoulders.frame()
  for(let i=0;i<3;i++) {
    guard.frame(p=>move(p,15,{y:.32}))
    shoulders.frame(p=>{ p[11].y+=.09; p[12].y+=.09 })
  }
  assert.equal(action(guard.frame(p=>move(p,15,{y:.32}))),'highGuard')
  assert.equal(action(shoulders.frame(p=>{ p[11].y+=.09; p[12].y+=.09 })),'duck')
})

test('a late result maintains tracking without emitting an attack',()=>{
  const detector = new Gestures()
  detector.controls = 'detailed'
  for(let at=0;at<=1400;at+=33) detector.process({points:neutral(),aspect:4/3,at})
  const points = neutral()
  jab(points)
  assert.deepEqual(detector.process({points,aspect:4/3,at:1430},false),[])
  assert.ok(detector.confidence > .9)
})

test('easy mode accepts a short forward punch from either hand once per extension',()=>{
  for (const [joint,elbow,otherArm] of [[15,13,[12,14,16]],[16,14,[11,13,15]]] as const) {
    const detector = new Gestures()
    let time = 0
    const frame = (z:number) => {
      const points = neutral()
      for (const index of otherArm) points[index].visibility = 0
      points[joint].z = z
      points[elbow].z = -.018
      return detector.process({points,at:time+=33,aspect:4/3})
    }
    for(let i=0;i<3;i++) assert.deepEqual(frame(-.034),[])
    assert.equal(action(frame(-.082)),'jab')
    for(let i=0;i<8;i++) assert.deepEqual(frame(-.082),[])
    for(let i=0;i<4;i++) assert.deepEqual(frame(-.034),[])
    assert.equal(action(frame(-.082)),'jab')
  }
})

test('easy mode moves with a small shoulder shift and guards with one raised hand',()=>{
  for (const expected of ['left','highGuard','duck']) {
    const detector = new Gestures()
    detector.process({points:neutral(),at:33,aspect:4/3})
    let events:ReturnType<Gestures['process']> = []
    for(let at=66;at<=165;at+=33) {
      const points = neutral()
      if (expected === 'left') for (const i of [11,12,13,14,15,16]) points[i].x+=.054
      if (expected === 'highGuard') points[15].y-=.054
      if (expected === 'duck') for (const i of [11,12,13,14,15,16]) points[i].y+=.055
      events.push(...detector.process({points,at,aspect:4/3}))
    }
    assert.equal(action(events),expected)
  }
})

test('easy punch uses elbow opening when the camera reports little depth change',()=>{
  const detector = new Gestures()
  for(const at of [0,50,100]) assert.deepEqual(detector.process({points:neutral(),at,aspect:4/3}),[])
  const points = neutral()
  move(points,13,{x:.51,y:.37})
  move(points,15,{x:.44,y:.39})
  assert.equal(action(detector.process({points,at:170,aspect:4/3})),'jab')
  for(const at of [205,240,300,375,450])
    assert.deepEqual(detector.process({points,at,aspect:4/3}),[])
})

test('easy punch can accumulate small forward steps over irregular frame intervals',()=>{
  const detector = new Gestures()
  for(const at of [0,50,100]) assert.deepEqual(detector.process({points:neutral(),at,aspect:4/3}),[])
  const step = (at:number,z:number) => {
    const points = neutral()
    move(points,15,{z})
    return detector.process({points,at,aspect:4/3})
  }
  assert.deepEqual(step(139,-.076),[])
  assert.deepEqual(step(178,-.084),[])
  assert.equal(action(step(213,-.094)),'jab')
})

test('easy mode ignores slow reaches and moving the whole upper body sideways',()=>{
  const detector = new Gestures()
  let at = 0
  for (const progress of [0,0,0,.1,.2,.3,.4,.5,.6,.7,.8,.9,1]) {
    const points = neutral()
    move(points,13,{x:.61-progress*.10,y:.46-progress*.09})
    move(points,15,{x:.59-progress*.15})
    for(const i of [11,12,13,14,15,16]) points[i].x += progress*.05
    const events = detector.process({points,at:at+=120,aspect:4/3})
    assert.ok(events.every(event=>event.action !== 'jab'))
  }
})
