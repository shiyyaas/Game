import type { Action, InputEvent } from './combat'

export type Landmark = {x:number; y:number; z:number; visibility?:number; presence?:number}
export type Pose = {at:number; aspect:number; points:Landmark[]}
type Side = 0 | 1
type Point = Pick<Landmark,'x'|'y'|'z'>
const sides = [0,1] as const
const indices = { shoulder:[11,12], elbow:[13,14], wrist:[15,16], hip:[23,24], knee:[25,26], ankle:[27,28] } as const
const torso = [11,12,23,24]
const avg = (a:number,b:number) => (a+b)/2
const middle = ({x,y,z}:Point,b:Point) => ({x:avg(x,b.x),y:avg(y,b.y),z:avg(z,b.z)})
const dist = (a:Point,b:Point) => Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const score = (p?:Landmark) => Math.min(p?.visibility ?? 0,p?.presence ?? 1)
const visible = (p:Landmark | undefined, min=.64) => Boolean(p &&
  Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z) &&
  p.x > .015 && p.x < .985 && p.y > .015 && p.y < .985 && score(p) >= min)
const SAMPLE_MS = 1200
type Anchor = { scale:number; x:number; y:number; hipY:number; lead:Side; sign:number }
type Limb = { wrist?:Point; elbow?:Point; shoulder:Point; hip:Point; knee?:Point; ankle?:Point }
type Memory = {at:number; limbs:Limb[]}
const fresh = () => ({armed:false,quiet:0})
type Gate = ReturnType<typeof fresh>

export class Gestures {
  sensitivity = 1
  confidence = 0
  legsVisible = false
  status = 'Stand facing the camera with both hands raised.'
  private anchor?:Anchor
  private samples:{at:number; scale:number; shoulder:Point; hip:Point; leadDepth:number; sign:number}[] = []
  private hands = [fresh(),fresh()]
  private feet = [fresh(),fresh()]
  private previous?:Memory
  private lastAttack = -Infinity
  private posture?:Action
  private postureSince = 0
  private lastDefense = -Infinity
  constructor(private leadArm:'auto'|'left'|'right' = 'auto') {}
  get calibrated() { return Boolean(this.anchor) }
  reset() {
    this.anchor = undefined
    this.samples = []
    this.lose()
  }
  lose() {
    this.previous = undefined
    this.hands = [fresh(),fresh()]
    this.feet = [fresh(),fresh()]
    this.posture = undefined
    this.confidence = 0
    this.legsVisible = false
    if (!this.anchor) this.samples = []
    this.status = 'Tracking lost. Center your body and keep your shoulders and hips in view.'
  }
  private arm(gate:Gate, neutral:boolean) {
    if (!neutral) { gate.quiet = 0; return }
    if (++gate.quiet >= 2) gate.armed = true
  }
  process({points,at,aspect}:Pose):InputEvent[] {
    if (!torso.every(i=>visible(points[i])) || !Number.isFinite(aspect) || aspect <= 0) {
      this.lose()
      return []
    }
    const point = (i:number):Point => ({x:points[i].x*aspect,y:points[i].y,z:points[i].z*aspect})
    const shoulders = middle(point(11),point(12)), hips = middle(point(23),point(24))
    const scale = Math.hypot(shoulders.x-hips.x,shoulders.y-hips.y)
    const handVisible = sides.map(side=>visible(points[indices.wrist[side]]) && visible(points[indices.elbow[side]]))
    this.legsVisible = [...indices.knee,...indices.ankle].every(i=>visible(points[i],.72))
    this.confidence = torso.reduce((sum,i)=>sum+score(points[i]),0)/torso.length
    if (scale < .095 || scale > .43 || Math.abs(point(11).x-point(12).x) < scale*.48) {
      this.lose()
      this.status = 'Face the camera squarely. Step closer or farther until your torso fits.'
      return []
    }
    const sign = Math.sign(point(11).x-point(12).x)
    if (!this.anchor) {
      if (!handVisible.every(Boolean)) {
        this.samples = []
        this.status = 'Show both elbows and wrists to calibrate.'
        return []
      }
      const wrists = [point(15),point(16)]
      if (wrists.some(wrist=>wrist.y < shoulders.y-scale*.4 || wrist.y > shoulders.y+scale*.65)) {
        this.samples = []
        this.status = 'Hold your fists near chest height with one slightly forward.'
        return []
      }
      const base = this.samples[0]
      if (base && (Math.abs(scale-base.scale)>base.scale*.15 || dist(shoulders,base.shoulder)>base.scale*.24 ||
        base.sign !== sign || at-this.samples[this.samples.length-1].at>220)) this.samples = []
      this.samples.push({at,scale,shoulder:shoulders,hip:hips,leadDepth:wrists[0].z-wrists[1].z,sign})
      const progress = at-this.samples[0].at
      if (progress < SAMPLE_MS || this.samples.length < 6) {
        this.status = `Hold your stance · ${Math.min(99,Math.round(progress/SAMPLE_MS*100))}%`
        return []
      }
      const mean = (get:(sample:typeof this.samples[number])=>number) => this.samples.reduce((sum,sample)=>sum+get(sample),0)/this.samples.length
      this.anchor = {scale:mean(s=>s.scale),x:mean(s=>s.hip.x),y:mean(s=>s.shoulder.y),
        hipY:mean(s=>s.hip.y),lead:this.leadArm === 'left' ? 0 : this.leadArm === 'right' ? 1 : mean(s=>s.leadDepth) <= 0 ? 0 : 1,sign}
      this.samples = []
    }
    const anchor = this.anchor
    if (sign !== anchor.sign || scale < anchor.scale*.62 || scale > anchor.scale*1.48) {
      this.lose()
      this.status = 'Return to your calibrated stance or recalibrate.'
      return []
    }
    const relative = (p:Point,base:Point):Point => ({x:(p.x-base.x)/anchor.scale,
      y:(p.y-base.y)/anchor.scale,z:(p.z-base.z)/anchor.scale})
    const limbs = sides.map((side):Limb=>{
      const shoulder = point(indices.shoulder[side]), hip = point(indices.hip[side])
      return {
        shoulder,hip,
        wrist:handVisible[side] ? relative(point(indices.wrist[side]),shoulder) : undefined,
        elbow:handVisible[side] ? relative(point(indices.elbow[side]),shoulder) : undefined,
        knee:this.legsVisible ? relative(point(indices.knee[side]),hip) : undefined,
        ankle:this.legsVisible ? relative(point(indices.ankle[side]),hip) : undefined,
      }
    })
    this.status = !handVisible.every(Boolean) ? 'Show both hands for reliable punches and guards.'
      : this.legsVisible ? `Tracking · ${anchor.lead === 0 ? 'left' : 'right'} hand leads`
      : `Tracking upper body · ${anchor.lead === 0 ? 'left' : 'right'} leads · step back to enable kicks.`
    const previous = this.previous
    this.previous = {at,limbs}
    if (!previous || at-previous.at > 210 || at <= previous.at) {
      this.hands = [fresh(),fresh()]
      this.feet = [fresh(),fresh()]
      return []
    }
    const dt = (at-previous.at)/1000
    const threshold = 1/this.sensitivity
    const candidates: {action:Action; gate:Gate; strength:number}[] = []
    for (const side of sides) {
      const {wrist,elbow,knee,ankle} = limbs[side]
      const old = previous.limbs[side]
      const hand = this.hands[side], foot = this.feet[side]
      // Side-specific inward motion is invariant to preview mirroring.
      const inward = anchor.sign*(side === 0 ? -1 : 1)
      if (wrist && elbow && old.wrist && handVisible.every(Boolean)) {
        const dz = (old.wrist.z-wrist.z)/dt, dy = (old.wrist.y-wrist.y)/dt
        const dx = (wrist.x-old.wrist.x)*inward/dt
        this.arm(hand, wrist.z > -.52 && wrist.y > -.19 && Math.abs(wrist.x)<.59 && Math.hypot(dx,dy,dz)<2.4)
        if (hand.armed && wrist.y < .69 && wrist.y > -.83) {
          if (dy > 2.15*threshold && wrist.y < -.24 && wrist.z < -.25 && wrist.y < elbow.y-.33 && dy > Math.abs(dx)*1.15)
            candidates.push({action:'uppercut',gate:hand,strength:dy/2.15})
          else if (dx > 2.65*threshold && wrist.x*inward > .53 && wrist.z < -.27 && dx > dz*1.18)
            candidates.push({action:'hook',gate:hand,strength:dx/2.65})
          else if (dz > 2.05*threshold && wrist.z < -.62 && wrist.z < elbow.z-.20 && dz > Math.abs(dx)*1.08 && dz > dy*1.05)
            candidates.push({action:side === anchor.lead ? 'jab' : 'cross',gate:hand,strength:dz/2.05})
        }
      } else this.hands[side] = fresh()
      if (knee && ankle && old.knee && old.ankle) {
        const lift = (old.knee.y-knee.y)/dt, drive = (old.ankle.z-ankle.z)/dt
        const sweep = (ankle.x-old.ankle.x)*inward/dt
        this.arm(foot,knee.y > .59 && Math.abs(lift)<1.9)
        if (foot.armed && knee.y < .53 && knee.z < -.24) {
          if (sweep > 2.45*threshold && ankle.x*inward > .44 && ankle.y < .70 && dist(knee,ankle) > .48)
            candidates.push({action:'roundhouse',gate:foot,strength:sweep/2.45})
          else if (drive > 2.05*threshold && ankle.z < -.72 && ankle.z < knee.z-.22 && ankle.y < .82)
            candidates.push({action:'frontKick',gate:foot,strength:drive/2.05})
          else if (lift > 2.65*threshold && knee.y < .24 && knee.z < -.43 && ankle.y-knee.y > .39 && ankle.z > knee.z+.13)
            candidates.push({action:'knee',gate:foot,strength:lift/2.65})
        }
      } else this.feet[side] = fresh()
    }
    candidates.sort((a,b)=>b.strength-a.strength)
    if (candidates.length) {
      candidates.forEach(({gate})=>{gate.armed=false;gate.quiet=0})
      const [best,other] = candidates
      if (at-this.lastAttack >= 225 && (!other || best.strength > other.strength*1.22)) {
        this.lastAttack = at
        return [{action:best.action,at}]
      }
    }
    if (at-this.lastAttack < 230 || !handVisible.every(Boolean)) return []
    const wristY = limbs.map(l=>l.wrist!.y)
    const shoulderDrop = (shoulders.y-anchor.y)/anchor.scale
    const hipDrop = (hips.y-anchor.hipY)/anchor.scale
    const lean = (shoulders.x-hips.x)/anchor.scale
    const shift = (hips.x-anchor.x)/anchor.scale
    const action:Action | undefined =
      shoulderDrop > .35 && hipDrop > .22 ? 'duck'
      : Math.abs(lean) > .31 ? 'slip'
      : wristY.every(y=>y < -.09) ? 'highGuard'
      : wristY.every(y=>y > .52) && shoulderDrop > .09 ? 'lowGuard'
      : Math.abs(shift) > .43 ? (shift > 0 ? 'left' : 'right') : undefined
    if (this.posture !== action) { this.posture = action; this.postureSince = at }
    if (action && at-this.postureSince >= 90 && at-this.lastDefense > 90) {
      this.lastDefense = at
      return [{action,at}]
    }
    return []
  }
}
