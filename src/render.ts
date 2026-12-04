import * as T from 'three'
import { type Fight, type Fighter, moves } from './combat'

export type Graphics = 'low' | 'standard'
type Point = [number, number, number]
const vec = (p: Point) => new T.Vector3(...p)
const up = new T.Vector3(0,1,0)

class Boxer {
  root = new T.Group()
  private skin: T.MeshStandardMaterial
  private cloth: T.MeshStandardMaterial
  private gloves: T.MeshStandardMaterial
  private boots = new T.MeshStandardMaterial({color:0x252733, roughness:.62})
  private pale = new T.MeshStandardMaterial({color:0xe9d8cf})
  private sphere = new T.SphereGeometry(1,12,10)
  private cylinder = new T.CylinderGeometry(1,1,1,9)
  private body: T.Mesh
  private shorts: T.Mesh
  private waistband: T.Mesh
  private head: T.Mesh
  private hair: T.Mesh
  private brow: T.Mesh
  private nose: T.Mesh
  private arms: [T.Mesh,T.Mesh,T.Mesh,T.Mesh][] = []
  private legs: [T.Mesh,T.Mesh,T.Mesh][] = []
  constructor(color: number, skin: number, bot: boolean) {
    this.skin = new T.MeshStandardMaterial({color:skin, roughness:.72})
    this.cloth = new T.MeshStandardMaterial({color:bot ? 0x30344f : 0x383044, roughness:.8})
    this.gloves = new T.MeshStandardMaterial({color, roughness:.45})
    this.body = this.ball(this.skin)
    this.shorts = this.ball(this.cloth)
    this.waistband = this.ball(this.gloves)
    this.head = this.ball(this.skin)
    this.hair = this.ball(this.boots)
    this.brow = this.ball(this.boots)
    this.nose = this.ball(this.skin)
    for (let side = 0; side < 2; side++) {
      this.arms.push([this.rod(this.skin), this.rod(this.skin), this.ball(this.gloves), this.ball(this.pale)])
      this.legs.push([this.rod(this.cloth), this.rod(this.skin), this.ball(this.boots)])
    }
  }
  private mesh(geometry:T.BufferGeometry, mat:T.Material) {
    const mesh = new T.Mesh(geometry,mat)
    this.root.add(mesh)
    return mesh
  }
  private ball(mat:T.Material) { return this.mesh(this.sphere,mat) }
  private rod(mat:T.Material) { return this.mesh(this.cylinder,mat) }
  private place(obj:T.Mesh, p:Point, scale:Point) {
    obj.position.set(...p)
    obj.scale.set(...scale)
  }
  private link(obj:T.Mesh, from:Point, to:Point, radius:number) {
    const a = vec(from), b = vec(to)
    const axis = b.clone().sub(a)
    obj.position.copy(a).lerp(b,.5)
    obj.scale.set(radius,axis.length(),radius)
    obj.quaternion.setFromUnitVectors(up,axis.normalize())
  }
  update(f:Fighter, frame:number) {
    const move = f.attack && moves[f.attack.move]
    const p = move && f.attack ? Math.min(1,f.attack.age / move.startup, (move.startup + move.active + move.recovery - f.attack.age) / (move.recovery + move.active)) : 0
    const strike = f.attack?.move
    const kicking = strike === 'frontKick' || strike === 'roundhouse' || strike === 'knee'
    const dipping = f.defense === 'duck' ? .52 : f.defense === 'lowGuard' ? .27 : 0
    const lean = (f.defense === 'slip' ? -.31 : 0) - (f.stun ? .12 : 0) + (!kicking ? p*.29 : -p*.18)
    const bob = Math.sin(frame*.12)*.025
    this.root.position.set(f.x,0,0)
    this.root.scale.x = f.facing
    this.skin.emissive.setHex(f.flash ? 0x6e2424 : 0)
    this.place(this.body,[lean*.5,1.26-dipping+bob,0],[.237,.35,.28])
    this.place(this.shorts,[0,.93-dipping*.55,0],[.23,.205,.25])
    this.place(this.waistband,[0,1.04-dipping*.62,0],[.236,.062,.253])
    this.place(this.head,[.025+lean,1.71-dipping+bob,0],[.145,.198,.158])
    this.place(this.hair,[-.023+lean,1.829-dipping+bob,0],[.129,.098,.162])
    this.place(this.brow,[.112+lean,1.744-dipping+bob,.107],[.049,.016,.022])
    this.place(this.nose,[.165+lean,1.699-dipping+bob,.024],[.033,.039,.043])
    this.arms.forEach(([upper,lower,glove,cuff],i) => {
      const sign = i ? 1 : -1
      const near = i === 1
      const isPunching = !kicking && (strike === 'cross' || strike === 'uppercut' ? !near : near)
      const punch = isPunching ? p : 0
      const raised = f.defense === 'highGuard' ? .18 : f.defense === 'lowGuard' ? -.31 : 0
      const hand: Point = [.31 + sign*.055 + lean + punch*(strike === 'hook' ? .54 : .8),
        1.43-dipping+raised + (strike === 'uppercut' ? punch*.37 : 0),
        sign*.28 + (strike === 'hook' ? punch*.29 : 0)]
      const elbow: Point = [-.055+lean + punch*.6,1.16-dipping+punch*.23,sign*.31]
      this.link(upper,[lean*.48,1.47-dipping,sign*.215],elbow,.092)
      this.link(lower,elbow,hand,.073)
      this.place(glove,hand,[.127,.12,.111])
      this.place(cuff,vec(elbow).lerp(vec(hand),.76).toArray(),[.079,.082,.08])
    })
    this.legs.forEach(([thigh,shin,boot],i) => {
      const sign = i ? 1 : -1
      const kick = i && kicking ? p : 0
      const stride = f.walking ? Math.sin(frame*.28)*sign*.24 : 0
      const foot: Point = [sign*.25+stride + kick*(strike === 'knee' ? .25 : 1.07),.104+kick*(strike === 'knee' ? .51 : .92),sign*.24 + (strike === 'roundhouse' ? kick*.36 : 0)]
      const knee: Point = [sign*.105+stride*.5+dipping*.29+kick*.59,.49+kick*.52-dipping*.2,sign*.19]
      this.link(thigh,[0,.93-dipping*.55,sign*.13],knee,.12)
      this.link(shin,knee,foot,.08)
      this.place(boot,[foot[0]+.055,foot[1],foot[2]],[.18,.095,.102])
    })
  }
}

export class Arena {
  private renderer:T.WebGLRenderer
  private scene = new T.Scene()
  private camera = new T.PerspectiveCamera(34,1,.1,100)
  private player = new Boxer(0xff524d,0xba7559,false)
  private bot = new Boxer(0x8a9aff,0x95786e,true)
  private shadows:T.Mesh[] = []
  private sparks = new T.Group()
  private graphics:Graphics = 'standard'
  private width = 0
  private height = 0
  constructor(private stage: HTMLElement) {
    this.renderer = new T.WebGLRenderer({antialias:true, alpha:false, powerPreference:'low-power'})
    stage.prepend(this.renderer.domElement)
    this.renderer.domElement.setAttribute('aria-label','Side view of the 3D boxing arena')
    this.renderer.outputColorSpace = T.SRGBColorSpace
    this.scene.background = new T.Color(0x181820)
    this.scene.fog = new T.FogExp2(0x191923,.046)
    this.scene.add(new T.HemisphereLight(0xffe6dc,0x60587b,2.12))
    const warm = new T.DirectionalLight(0xffac8f,2.5)
    warm.position.set(-4,7,3)
    const rim = new T.DirectionalLight(0x858aff,2.3)
    rim.position.set(2,5,-3)
    this.scene.add(warm,rim,this.player.root,this.bot.root,this.sparks)
    this.build()
  }
  private build() {
    const box = (x:number,y:number,z:number,w:number,h:number,d:number,color:number) => {
      const m = new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color,roughness:.92}))
      m.position.set(x,y,z)
      this.scene.add(m)
    }
    box(0,-.19,0,13.8,.32,5,0x716279)
    box(0,-.43,0,14,.24,5.2,0x24222f)
    box(0,-.088,2.48,13.8,.035,.055,0xc05d63)
    box(0,-.055,-2.39,13.8,.025,.055,0xc48c91)
    const backdrop = document.createElement('canvas')
    backdrop.width = 1024
    backdrop.height = 256
    const wall = backdrop.getContext('2d')!
    const wash = wall.createLinearGradient(0,0,1024,256)
    wash.addColorStop(0,'#171925')
    wash.addColorStop(.36,'#353041')
    wash.addColorStop(.6,'#322b3c')
    wash.addColorStop(1,'#161b2d')
    wall.fillStyle = wash
    wall.fillRect(0,0,1024,256)
    for (let x=0;x<1024;x+=32) {
      wall.fillStyle = '#0d0c1799'
      wall.fillRect(x,0,3,256)
      wall.fillStyle = '#9d86af22'
      wall.fillRect(x+3,0,1,256)
    }
    wall.fillStyle = '#14142199'
    wall.fillRect(0,34,1024,21)
    wall.fillRect(0,214,1024,27)
    for (const x of [143,312,512,712,881]) {
      wall.shadowColor = x < 512 ? '#ff6b66' : '#8294ff'
      wall.shadowBlur = 21
      wall.fillStyle = x < 512 ? '#ae6972' : '#797db0'
      wall.fillRect(x-37,44,74,3)
    }
    wall.shadowBlur = 0
    wall.textAlign = 'center'
    wall.fillStyle = '#ba9db02b'
    wall.font = '900 37px sans-serif'
    wall.fillText('AFTERBELL',512,143)
    const wallMap = new T.CanvasTexture(backdrop)
    wallMap.colorSpace = T.SRGBColorSpace
    const backWall = new T.Mesh(new T.PlaneGeometry(24,6),new T.MeshBasicMaterial({map:wallMap}))
    backWall.position.set(0,2,-5.02)
    this.scene.add(backWall)
    for (const x of [-6.8,6.8]) {
      box(x, .78,-2.35,.16,1.65,.17,0x393547)
      box(x,1.3,-2.35,.28,.34,.26,x < 0 ? 0xcd565b : 0x696caa)
    }
    for(const y of [.48,.88,1.28]) box(0,y,-2.36,13.6,.031,.036,0xa47785)
    const center = new T.Mesh(new T.RingGeometry(.75,.78,48),new T.MeshBasicMaterial({color:0x9c8297,side:T.DoubleSide}))
    center.rotation.x = -Math.PI/2
    center.position.y = -.024
    this.scene.add(center)
    for (let i=0;i<2;i++) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 64
      const ctx = canvas.getContext('2d')!
      const gradient = ctx.createRadialGradient(32,32,1,32,32,31)
      gradient.addColorStop(0,'rgba(21,14,29,.54)')
      gradient.addColorStop(1,'rgba(21,14,29,0)')
      ctx.fillStyle = gradient
      ctx.fillRect(0,0,64,64)
      const shadow = new T.Mesh(new T.PlaneGeometry(1.65,.9),new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false}))
      shadow.rotation.x = -Math.PI/2
      this.scene.add(shadow)
      this.shadows.push(shadow)
    }
    const sparkMat = new T.MeshBasicMaterial({color:0xff925e})
    for(let i=0;i<8;i++) this.sparks.add(new T.Mesh(new T.BoxGeometry(.13,.028,.028), sparkMat))
  }
  setGraphics(graphics:Graphics) { this.graphics = graphics; this.width = 0 }
  render(fight:Fight) {
    const {clientWidth:w,clientHeight:h} = this.stage
    if (!w || !h) return
    if (w !== this.width || h !== this.height) {
      this.width = w
      this.height = h
      this.renderer.setPixelRatio(this.graphics === 'low' ? .72 : Math.min(devicePixelRatio,1.5))
      this.renderer.setSize(w,h,false)
      this.camera.aspect = w/h
      this.camera.updateProjectionMatrix()
    }
    const distance = Math.abs(fight.player.x-fight.bot.x)
    const midpoint = (fight.player.x+fight.bot.x)*.5
    const zoom = Math.max(7.1, (distance + 3.2) / Math.max(.55,this.camera.aspect) / .59)
    this.camera.position.set(midpoint*.84,2.15,zoom)
    this.camera.lookAt(midpoint*.84,1.04,0)
    this.player.update(fight.player,fight.frame)
    this.bot.update(fight.bot,fight.frame)
    this.shadows[0].position.set(fight.player.x,-.019,0)
    this.shadows[1].position.set(fight.bot.x,-.019,0)
    const hit = fight.lastHit
    const age = hit ? fight.frame-hit.frame : 100
    this.sparks.visible = Boolean(hit && age < 9)
    if (hit && this.sparks.visible) {
      const target = hit.target === 'bot' ? fight.bot : fight.player
      this.sparks.position.set(target.x + target.facing*.19,1.32,.43)
      this.sparks.children.forEach((spark,i) => {
        const angle = i*Math.PI/4
        const radius = .15+age*.048
        spark.position.set(Math.cos(angle)*radius,Math.sin(angle)*radius,0)
        spark.rotation.z = angle
        spark.scale.setScalar(1-age*.075)
      })
    }
    this.renderer.render(this.scene,this.camera)
  }
}
