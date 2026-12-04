export const STEP = 1000 / 60
export const ROUND_SECONDS = 60
export const moves = {
  jab:        { startup: 5, active: 4, recovery: 10, reach: 1.58, height: 1.43, damage: 7,  level: 'high' },
  cross:      { startup: 8, active: 4, recovery: 13, reach: 1.72, height: 1.4,  damage: 11, level: 'high' },
  hook:       { startup: 9, active: 5, recovery: 15, reach: 1.38, height: 1.45, damage: 13, level: 'high' },
  uppercut:   { startup: 10,active: 5, recovery: 17, reach: 1.28, height: 1.32, damage: 16, level: 'high' },
  frontKick:  { startup: 11,active: 5, recovery: 17, reach: 2.0,  height: 1.02, damage: 12, level: 'low' },
  roundhouse: { startup: 15,active: 5, recovery: 21, reach: 2.12, height: 1.19, damage: 17, level: 'low' },
  knee:       { startup: 9, active: 4, recovery: 15, reach: 1.14, height: .89, damage: 14, level: 'low' },
} as const
export type Move = keyof typeof moves
export type Defense = 'highGuard' | 'lowGuard' | 'duck' | 'slip'
export type Action = Move | Defense | 'left' | 'right'
export type InputEvent = { action: Action; at: number; pressed?: boolean }
export type Difficulty = 'rookie' | 'contender' | 'champion'
export type Fighter = {
  x: number; facing: number; hp: number; stun: number; flash: number
  defense?: Defense; attack?: { move: Move; age: number; spent: boolean }
  walking: number
}
export const labels: Record<Action, string> = {
  jab:'Jab', cross:'Cross', hook:'Hook', uppercut:'Uppercut', frontKick:'Front kick',
  roundhouse:'Roundhouse', knee:'Knee strike', highGuard:'High guard', lowGuard:'Low guard',
  duck:'Duck', slip:'Slip', left:'Move left', right:'Move right',
}
export const bindings: Record<string, Action> = {
  KeyA:'left', KeyD:'right', ArrowLeft:'left', ArrowRight:'right',
  KeyJ:'jab', KeyK:'cross', KeyL:'hook', KeyU:'uppercut', KeyI:'frontKick', KeyO:'roundhouse',
  KeyP:'knee', KeyW:'highGuard', KeyS:'lowGuard', ShiftLeft:'duck', Space:'slip',
}
const presets = {
  rookie: { delay: 42, chance: .67, block: .11, move: .7, pool: ['jab','cross','frontKick'] },
  contender: { delay: 27, chance: .76, block: .22, move: .91, pool: ['jab','cross','hook','frontKick','knee'] },
  champion: { delay: 16, chance: .9, block: .32, move: 1.07, pool: Object.keys(moves) },
}
const fighter = (x: number, facing: number): Fighter => ({x, facing, hp:100, stun:0, flash:0, walking:0})
const defenses: Defense[] = ['highGuard','lowGuard','duck','slip']
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max,n))
export const isMove = (action: Action): action is Move => Object.hasOwn(moves, action)
export class Fight {
  player = fighter(-.8, 1)
  bot = fighter(.8, -1)
  frame = 0
  phase: 'playing' | 'paused' | 'results' = 'playing'
  result?: 'win' | 'loss' | 'draw'
  lastAction?: Action
  lastHit?: { target: 'player' | 'bot'; blocked: boolean; frame: number }
  combo?: { name: string; frame: number }
  private history: { move: Move; frame: number }[] = []
  private held = new Set<Action>()
  private poseHeld = new Map<Action, number>()
  private pending: Move[] = []
  private thinkAt = 24
  private botIntent?: Action
  constructor(public difficulty: Difficulty = 'contender', public training = false, private random = Math.random) {}
  get seconds() { return this.training ? Infinity : Math.max(0, Math.ceil(ROUND_SECONDS - this.frame / 60)) }
  input(event: InputEvent) {
    if (this.phase !== 'playing') return
    if (isMove(event.action)) {
      if (event.pressed !== false && this.pending.length < 4) this.pending.push(event.action)
    } else if (event.pressed === undefined) {
      this.poseHeld.clear()
      this.poseHeld.set(event.action,this.frame + 12)
    } else if (event.pressed) this.held.add(event.action)
    else this.held.delete(event.action)
  }
  clearInput() { this.held.clear(); this.poseHeld.clear(); this.pending = []; this.player.defense = undefined }
  clearPose() { this.poseHeld.clear() }
  pause() {
    if (this.phase === 'results') return
    this.clearInput()
    this.phase = this.phase === 'paused' ? 'playing' : 'paused'
  }
  private begin(f: Fighter, move: Move) {
    if (f.attack || f.stun) return false
    f.attack = {move, age:0, spent:false}
    f.defense = undefined
    return true
  }
  private accept(move: Move) {
    this.lastAction = move
    this.history = this.history.filter(item => this.frame - item.frame <= 100).slice(-2)
    this.history.push({ move, frame:this.frame })
    const sequence = this.history.map(item => item.move).join(',')
    const combos: Record<string,string> = {'jab,cross,hook':'One-two-hook','cross,frontKick':'Break step','jab,cross,uppercut':'Rising three','hook,roundhouse':'Around the corner'}
    for (const [pattern,name] of Object.entries(combos)) {
      if (sequence === pattern || sequence.endsWith(',' + pattern)) this.combo = {name, frame:this.frame}
    }
  }
  private advance(f: Fighter, direction: number, defense?: Defense, speed = 1) {
    f.flash = Math.max(0,f.flash - 1)
    if (f.stun) f.stun--
    if (f.attack) {
      const move = moves[f.attack.move]
      if (++f.attack.age >= move.startup + move.active + move.recovery) f.attack = undefined
    }
    f.defense = f.attack || f.stun ? undefined : defense
    f.walking = f.attack || f.stun ? 0 : direction
    f.x = clamp(f.x + f.walking * .064 * speed * (defense ? .45 : 1), -5.5, 5.5)
  }
  private hit(a: Fighter, b: Fighter) {
    const attack = a.attack
    if (!attack || attack.spent) return
    const move = moves[attack.move]
    if (attack.age < move.startup || attack.age >= move.startup + move.active) return
    const distance = (b.x - a.x) * a.facing
    const crouched = b.defense === 'duck' || b.defense === 'lowGuard'
    const hurtTop = b.defense === 'duck' ? 1.14 : crouched ? 1.56 : 1.83
    const hurtRadius = .26
    if (b.defense === 'slip' && move.level === 'high') return
    if (distance < 0 || distance - hurtRadius > move.reach || move.height - .11 > hurtTop) return
    attack.spent = true
    const blocked = b.defense === (move.level === 'high' ? 'highGuard' : 'lowGuard')
    return { damage: blocked ? Math.max(1, Math.floor(move.damage / 5)) : move.damage, blocked }
  }
  step() {
    if (this.phase !== 'playing') return
    this.frame++
    for (const [action,until] of this.poseHeld) if (until <= this.frame) this.poseHeld.delete(action)
    const holding = (action:Action) => this.held.has(action) || this.poseHeld.has(action)
    const defense = [...defenses].reverse().find(holding)
    const direction = Number(holding('right')) - Number(holding('left'))
    const distance = Math.abs(this.player.x - this.bot.x)
    const profile = presets[this.difficulty]
    if (!this.training && this.frame >= this.thinkAt) {
      this.thinkAt = this.frame + profile.delay + Math.floor(this.random() * 13)
      const choice = this.random()
      this.botIntent = distance > 1.62 ? (this.bot.facing > 0 ? 'right' : 'left')
        : choice < profile.block ? (this.random() < .55 ? 'highGuard' : 'lowGuard')
        : choice < profile.chance ? profile.pool[Math.floor(this.random() * profile.pool.length)] as Move : undefined
    }
    const previousDefense = this.player.defense
    this.advance(this.player, direction, defense)
    this.advance(this.bot, this.botIntent === 'left' ? -1 : this.botIntent === 'right' ? 1 : 0,
      defenses.includes(this.botIntent as Defense) ? this.botIntent as Defense : undefined, profile.move)
    if (this.player.defense && previousDefense !== this.player.defense) this.lastAction = this.player.defense
    const action = this.pending.shift()
    if (action && this.begin(this.player, action)) this.accept(action)
    if (this.botIntent && isMove(this.botIntent)) {
      this.begin(this.bot, this.botIntent)
      this.botIntent = undefined
    }
    const side = this.player.x <= this.bot.x ? 1 : -1
    if (Math.abs(this.player.x - this.bot.x) < .65) {
      const middle = clamp((this.player.x + this.bot.x) / 2, -5.175, 5.175)
      this.player.x = middle - side * .325
      this.bot.x = middle + side * .325
    }
    if (!this.player.attack) this.player.facing = side
    if (!this.bot.attack) this.bot.facing = -side
    const hits = [[this.bot,this.hit(this.player,this.bot),'bot'],[this.player,this.hit(this.bot,this.player),'player']] as const
    for (const [target, hit, name] of hits) {
      if (!hit) continue
      target.hp = Math.max(0, target.hp - hit.damage)
      if (this.training && !target.hp) target.hp = 100
      target.flash = 8
      target.stun = hit.blocked ? 4 : 10
      if (!hit.blocked) target.attack = undefined
      target.defense = undefined
      this.lastHit = {target:name, blocked:hit.blocked, frame:this.frame}
    }
    if (!this.training && (!this.player.hp || !this.bot.hp || !this.seconds)) {
      this.phase = 'results'
      this.result = this.player.hp === this.bot.hp ? 'draw' : this.player.hp > this.bot.hp ? 'win' : 'loss'
      this.clearInput()
    }
  }
}
