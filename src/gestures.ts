import type { Action, InputEvent } from './combat'

export type Landmark = {x:number; y:number; z:number; visibility?:number; presence?:number}
export type Pose = {at:number; aspect:number; points:Landmark[]}
export type CameraControls = 'easy' | 'detailed'
type Side = 0 | 1
type Point = Pick<Landmark,'x'|'y'|'z'>
export const upperBodyLines = [[11,12],[11,13],[13,15],[12,14],[14,16]] as const
const sides = [0,1] as const
const score = (p:Landmark) => Math.min(p.visibility ?? 0,p.presence ?? 1)
export const visibleUpperJoint = (p:Landmark | undefined):p is Landmark => Boolean(p &&
  Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z) &&
  p.x > .015 && p.x < .985 && p.y > .015 && p.y < .985 && score(p) >= .55)
const distance = (a:Point,b:Point) => Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const midpoint = (a:Point,b:Point):Point => ({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2})
const clampScale = (scale:number) => Math.max(.075,Math.min(.6,scale))
type Arm = {wrist:Point; elbow:Point; origin:'shoulder'|'elbow'; scale:number; inward:number}
type Memory = {at:number; arms:(Arm|undefined)[]}
type ArmSample = {at:number; wrist:Point; extension:number; alignment:number}
type Gate = {armed:boolean; quiet:number; chamber?:ArmSample; history:ArmSample[]}
const fresh = ():Gate => ({armed:false,quiet:0,history:[]})
const PUNCH_WINDOW_MS = 210

function easyPunch(gate:Gate, arm:Arm, at:number, threshold:number) {
  const {wrist,elbow,origin} = arm
  const forearmX = wrist.x-elbow.x, forearmY = wrist.y-elbow.y
  const lengths = Math.hypot(elbow.x,elbow.y)*Math.hypot(forearmX,forearmY)
  const alignment = lengths > .015 ? (elbow.x*forearmX+elbow.y*forearmY)/lengths : 0
  const sample = {at,wrist,extension:Math.hypot(wrist.x,wrist.y),alignment}
  const prior = gate.history.filter(frame=>at-frame.at <= PUNCH_WINDOW_MS)
  const old = prior[prior.length-1]
  gate.history = [...prior,sample]
  if (!gate.armed) {
    const quiet = old && distance(wrist,old.wrist)*1000/(at-old.at) < 1.5
    const resting = gate.chamber
      ? wrist.z >= gate.chamber.wrist.z-.085 && sample.extension <= gate.chamber.extension+.12
      : wrist.z > (origin === 'shoulder' ? -.55 : -.46)
    gate.quiet = quiet && resting && Math.abs(wrist.y)<.94 ? gate.quiet+1 : 0
    if (gate.quiet >= 2) { gate.armed = true; gate.chamber = sample }
    return 0
  }
  const chamber = gate.chamber!
  if (Math.abs(wrist.y) >= .94) return 0
  let strength = 0
  for (const start of prior) {
    const seconds = (at-start.at)/1000
    const forward = start.wrist.z-wrist.z
    const sideways = Math.abs(wrist.x-start.wrist.x)
    const vertical = Math.abs(wrist.y-start.wrist.y)
    if (chamber.wrist.z-wrist.z > .13*threshold && wrist.z < elbow.z-.09 &&
        forward > Math.max(.07*threshold,sideways*.5,vertical*.6) && forward/seconds > .9*threshold)
      strength = Math.max(strength,forward/seconds)
    // A slightly sideways punch opens the elbow and increases reach in the image,
    // even when the inferred depth barely changes.
    const extension = sample.extension-start.extension
    if (origin === 'shoulder' && alignment > .48 && alignment-chamber.alignment > .23 &&
        sample.extension-chamber.extension > .18*threshold && extension > .10*threshold &&
        extension/seconds > .95*threshold && sideways > vertical*.8)
      strength = Math.max(strength,extension/seconds)
  }
  return strength
}

export class Gestures {
  sensitivity = 1
  controls:CameraControls = 'easy'
  confidence = 0
  status = 'Bring a shoulder and arm into view.'
  private center?:Point
  private level?:number
  private handedness?:Side
  private hands = [fresh(),fresh()]
  private previous?:Memory
  private lastAttack = -Infinity
  private posture?:Action
  private postureSince = 0
  private lastDefense = -Infinity
  constructor(private leadArm:'auto'|'left'|'right' = 'auto') {}
  reset() {
    this.center = undefined
    this.level = undefined
    this.handedness = undefined
    this.lastAttack = -Infinity
    this.lastDefense = -Infinity
    this.lose()
  }
  lose() {
    this.previous = undefined
    this.hands = [fresh(),fresh()]
    this.posture = undefined
    this.confidence = 0
    this.status = 'Tracking lost. Bring an arm or your shoulders into view.'
  }
  private arm(gate:Gate, neutral:boolean) {
    if (!neutral) { gate.quiet = 0; return }
    if (++gate.quiet >= 2) gate.armed = true
  }
  process({points,at,aspect}:Pose, allowActions = true):InputEvent[] {
    if (!Number.isFinite(aspect) || aspect <= 0) { this.lose(); return [] }
    const point = (index:number):Point | undefined => {
      const p = points[index]
      return visibleUpperJoint(p) ? {x:p.x*aspect,y:p.y,z:p.z*aspect} : undefined
    }
    const left = point(11), right = point(12)
    const shoulders = left && right ? midpoint(left,right) : undefined
    const width = left && right ? Math.abs(left.x-right.x) : undefined
    const bodyScale = width && width > .05 ? clampScale(width*.94) : undefined
    const level = left && right ? left.y-right.y : undefined
    if (shoulders && bodyScale) {
      this.center ??= shoulders
      this.level ??= level
    }
    const recent = this.previous && at > this.previous.at && at-this.previous.at <= 260 ? this.previous : undefined
    const arms = sides.map((side):Arm | undefined=>{
      const shoulder = side === 0 ? left : right
      const elbow = point(13+side), wrist = point(15+side)
      if (!elbow || !wrist) return undefined
      const origin = shoulder ? 'shoulder' : 'elbow'
      const base = shoulder ?? elbow
      const old = recent?.arms[side]
      // Keep the scale stable through a motion and when the opposite shoulder leaves view.
      const scale = bodyScale ?? old?.scale ?? clampScale(shoulder ? distance(shoulder,elbow)*1.7 : distance(elbow,wrist)*1.7)
      const relative = (p:Point):Point => ({x:(p.x-base.x)/scale,y:(p.y-base.y)/scale,z:(p.z-base.z)/scale})
      const inward = left && right ? Math.sign(left.x-right.x)*(side === 0 ? -1 : 1) : old?.inward ?? (side === 0 ? -1 : 1)
      return {wrist:relative(wrist),elbow:relative(elbow),origin,scale,inward}
    })
    const count = arms.filter(Boolean).length
    if (!count && !shoulders) { this.lose(); return [] }
    const joints = [11,12,13,14,15,16].map(i=>points[i]).filter(visibleUpperJoint)
    this.confidence = joints.reduce((sum,p)=>sum+score(p),0)/joints.length
    this.status = count === 2 ? 'Tracking both arms' : count === 1
      ? `Tracking ${arms[0] ? 'left' : 'right'} arm` : 'Tracking shoulders · show an elbow and wrist to punch.'
    const [leftArm,rightArm] = arms
    if (leftArm?.origin === 'shoulder' && rightArm?.origin === 'shoulder' &&
        leftArm.wrist.z > -.58 && rightArm.wrist.z > -.58 && this.handedness === undefined)
      this.handedness = leftArm.wrist.z <= rightArm.wrist.z ? 0 : 1
    this.previous = allowActions ? {at,arms} : undefined
    if (!allowActions || !recent) {
      this.hands = [fresh(),fresh()]
      if (allowActions && this.controls === 'easy') {
        for (const side of sides) {
          const arm = arms[side]
          if (arm) easyPunch(this.hands[side],arm,at,1/this.sensitivity)
        }
      }
      this.posture = undefined
      return []
    }
    const dt = (at-recent.at)/1000
    const threshold = 1/this.sensitivity
    const easy = this.controls === 'easy'
    const candidates: {action:Action; gate:Gate; strength:number}[] = []
    const lead = this.leadArm === 'auto' ? this.handedness ?? 0 : this.leadArm === 'left' ? 0 : 1
    for (const side of sides) {
      const arm = arms[side], old = recent.arms[side]
      if (easy && arm && !old) {
        const hand = this.hands[side] = fresh()
        easyPunch(hand,arm,at,threshold)
        continue
      }
      if (!arm || !old || arm.origin !== old.origin || arm.inward !== old.inward ||
          Math.abs(arm.scale-old.scale) > old.scale*.3) {
        this.hands[side] = fresh()
        continue
      }
      const {wrist,elbow,inward,origin} = arm
      const hand = this.hands[side]
      if (easy) {
        const strength = easyPunch(hand,arm,at,threshold)
        if (strength) candidates.push({action:'jab',gate:hand,strength})
        continue
      }
      const dz = (old.wrist.z-wrist.z)/dt, dy = (old.wrist.y-wrist.y)/dt
      const dx = (wrist.x-old.wrist.x)*inward/dt
      const centered = origin === 'shoulder'
      this.arm(hand,wrist.z > (centered ? -.58 : -.42) && wrist.y > (centered ? -.48 : -.78) &&
        wrist.y < .69 && Math.abs(wrist.x)<.70 && Math.hypot(dx,dy,dz)<2.4)
      if (!hand.armed || wrist.y >= .69 || wrist.y <= -.83) continue
      if (dy > 2.15*threshold && wrist.y < -.24 && wrist.z < -.25 && wrist.y < elbow.y-.33 && dy > Math.abs(dx)*1.15)
        candidates.push({action:'uppercut',gate:hand,strength:dy/2.15})
      else if (dx > 2.65*threshold && wrist.x*inward > .53 && wrist.z < -.27 && dx > dz*1.18)
        candidates.push({action:'hook',gate:hand,strength:dx/2.65})
      else if (dz > 1.65*threshold && wrist.z < (centered ? -.56 : -.44) && wrist.z < elbow.z-.16 &&
               dz > Math.abs(dx)*1.08 && dz > dy*1.05)
        candidates.push({action:side === lead ? 'jab' : 'cross',gate:hand,strength:dz/1.65})
    }
    candidates.sort((a,b)=>b.strength-a.strength)
    if (candidates.length) {
      for (const {gate} of candidates) { gate.armed = false; gate.quiet = 0; gate.history = [] }
      const [best,other] = candidates
      if (at-this.lastAttack >= 225 && (!other || best.strength > other.strength*1.22)) {
        this.lastAttack = at
        return [{action:best.action,at}]
      }
    }
    if (at-this.lastAttack < 230) return []
    const wristY = arms.flatMap(arm=>arm?.origin === 'shoulder' ? [arm.wrist.y] : [])
    const drop = this.center && shoulders && bodyScale ? (shoulders.y-this.center.y)/bodyScale : 0
    const shift = this.center && shoulders && bodyScale ? (shoulders.x-this.center.x)/bodyScale : 0
    const tilt = this.level !== undefined && level !== undefined && bodyScale ? (level-this.level)/bodyScale : 0
    const action:Action | undefined =
      easy ? (drop > .25 ? 'duck'
        : Math.abs(shift) > .30 ? (shift > 0 ? 'left' : 'right')
        : wristY.some(y=>y < -.04) ? 'highGuard' : undefined)
      : drop > .35 ? 'duck'
      : Math.abs(tilt) > .26 ? 'slip'
      : wristY.length && wristY.every(y=>y < -.09) ? 'highGuard'
      : wristY.length && wristY.every(y=>y > .52) && drop > .09 ? 'lowGuard'
      : Math.abs(shift) > .43 ? (shift > 0 ? 'left' : 'right') : undefined
    if (this.posture !== action) { this.posture = action; this.postureSince = at }
    if (action && at-this.postureSince >= 90 && at-this.lastDefense > 90) {
      this.lastDefense = at
      return [{action,at}]
    }
    return []
  }
}
