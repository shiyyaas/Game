import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource/barlow-condensed/latin-800.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-800.css'
import './style.css'
import { Webcam } from './webcam'
import type { CameraOptions } from './webcam'
import { Fight, STEP, labels } from './combat'
import { keyboard } from './input'
import { Arena } from './render'
import { ui } from './ui'

const view = ui(document.getElementById('app')!)
const {get} = view
let arena:Arena | undefined
try { arena = new Arena(view.stage) }
catch { view.stage.classList.add('no-webgl') }
let training = false
let fight = new Fight(view.difficulty(),training)
let ready = true
let last = 0
let elapsed = 0
const settingsOpen = () => view.dialog.open
function setup() {
  fight = new Fight(view.difficulty(),training)
  ready = true
  view.refresh(fight)
  view.overlay(true,training ? 'Training room' : 'Ready to fight?',
    arena ? (training ? 'Practice your moves against a stationary rival.' : 'Choose your controls and start the round.') : 'WebGL unavailable. The match and health display still work.',
    training ? 'Start training' : 'Start match')
}
function start() {
  if (fight.phase === 'results') setup()
  if (fight.phase === 'paused') fight.pause()
  ready = false
  elapsed = 0
  view.overlay(false)
  get('start').blur()
}
function pause() {
  if (ready || fight.phase === 'results' || settingsOpen()) return
  fight.pause()
  if (fight.phase === 'paused') view.overlay(true,'Paused','Take a breath.','Resume')
  else start()
}
function selectMode(next:boolean) {
  training = next
  get('versus').setAttribute('aria-pressed',String(!next))
  get('training').setAttribute('aria-pressed',String(next))
  get('versus').classList.toggle('chosen',!next)
  get('training').classList.toggle('chosen',next)
  setup()
}
get('versus').onclick = () => selectMode(false)
get('training').onclick = () => selectMode(true)
get('pause').onclick = pause
get('restart').onclick = () => { setup(); start(); get('restart').blur() }
get('start').onclick = start
get('settings').onclick = () => {
  if (fight.phase === 'playing' && !ready) pause()
  view.dialog.showModal()
  fight.clearInput()
}
get('difficulty').onchange = () => { fight.difficulty = view.difficulty() }
get('graphics').onchange = () => arena?.setGraphics(view.graphics())
let cameraSelected = false
const value = (id:string) => get<HTMLInputElement>(id).value
const deviceSelect = get<HTMLSelectElement>('camera-device')
async function updateDevices() {
  const devices = await navigator.mediaDevices?.enumerateDevices()
  if (!devices || !cameraSelected) return
  const old = deviceSelect.value
  deviceSelect.replaceChildren(new Option('Default camera',''))
  for (const device of devices.filter(d=>d.kind === 'videoinput' && d.deviceId)) {
    deviceSelect.add(new Option(device.label || `Camera ${deviceSelect.length}`,device.deviceId))
  }
  if ([...deviceSelect.options].some(option=>option.value === old)) deviceSelect.value = old
}
let previousCameraState = ''
const camera = new Webcam(view.video,(state,msg)=>{
  const status = get('camera-state')
  if (status.textContent !== msg) status.textContent = msg
  get('mode-status').textContent = state === 'active' ? 'Webcam + keyboard active'
    : state === 'starting' ? 'Starting webcam…' : 'Keyboard active'
  if (state === 'active' && state !== previousCameraState) void updateDevices().catch(()=>{})
  previousCameraState = state
},event=>{
  const message = labels[event.action] + (ready ? ' detected · start the match or training' : ' detected')
  if (get('camera-action').textContent !== message) get('camera-action').textContent = message
  if (ready || settingsOpen() || fight.phase !== 'playing') return false
  fight.input(event)
  return true
},()=>fight.clearPose(),points=>view.drawPose(points))
function selectInput(webcam:boolean) {
  cameraSelected = webcam
  get('game-layout').classList.toggle('webcam-layout',webcam)
  get('camera-action').textContent = ''
  get('keyboard').classList.toggle('chosen',!webcam)
  get('webcam').classList.toggle('chosen',webcam)
  get('keyboard').setAttribute('aria-pressed',String(!webcam))
  get('webcam').setAttribute('aria-pressed',String(webcam))
  get('key-guide').hidden = webcam
  get('camera-guide').hidden = !webcam
  fight.clearInput()
  if (webcam) void camera.start({device:deviceSelect.value,
    delegate:value('delegate') as CameraOptions['delegate'],
    controls:value('camera-controls') as CameraOptions['controls'],
    sensitivity:Number(value('sensitivity')),lead:value('lead') as CameraOptions['lead']})
  else { camera.stop(); get('mode-status').textContent = 'Keyboard active' }
}
get('keyboard').onclick = () => selectInput(false)
get('webcam').onclick = () => selectInput(true)
get('calibrate').onclick = () => { get('camera-action').textContent = ''; camera.calibrate() }
for (const id of ['camera-device','delegate','lead']) {
  get(id).onchange = () => { if (cameraSelected) selectInput(true) }
}
const refreshCameraControls = () => {
  const controls = value('camera-controls') as CameraOptions['controls']
  get('easy-guide').hidden = controls !== 'easy'
  get('detail-guide').hidden = controls !== 'detailed'
  get<HTMLSelectElement>('lead').disabled = controls === 'easy'
  get('camera-action').textContent = ''
  camera.controls = controls
}
get('camera-controls').onchange = refreshCameraControls
refreshCameraControls()
get('sensitivity').oninput = () => { camera.sensitivity = Number(value('sensitivity')) }
const mirror = () => get('camera-screen').classList.toggle('mirror',get<HTMLInputElement>('mirror').checked)
get('mirror').onchange = mirror
mirror()
window.addEventListener('pagehide',()=>{ if(cameraSelected) selectInput(false) })
selectInput(false)
keyboard(event => { if (!ready && !settingsOpen()) fight.input(event) }, pause, () => fight.clearInput())
selectMode(false)
document.addEventListener('visibilitychange',()=>{ if(document.hidden && fight.phase === 'playing') pause() })
let renderedFrame = -1
let renderedFight:Fight | undefined
let previousPhase:Fight['phase'] | undefined
let fps = 0, frames = 0, sampledAt = 0
const debug = get('debug')
get('show-debug').onchange = () => { debug.hidden = !get<HTMLInputElement>('show-debug').checked }
function loop(now:number) {
  frames++
  if (!sampledAt) sampledAt = now
  if (now-sampledAt >= 500) {
    fps = arena ? Math.round(frames*1000/(now-sampledAt)) : 0
    frames = 0
    sampledAt = now
    const stats = camera.readStats(now)
    if (!debug.hidden) debug.textContent = `Render ${fps} FPS · Pose ${stats.fps} FPS (${stats.delegate})
Tracking ${Math.round(stats.confidence*100)}% · Inference ${stats.inference?.toFixed(1) ?? '—'} ms
Frame → action ${stats.frameToAction?.toFixed(1) ?? '—'} ms`
  }
  if (!ready && fight.phase === 'playing') {
    elapsed += Math.min(125,now-(last || now))
    while (elapsed >= STEP) { fight.step(); elapsed -= STEP }
  }
  last = now
  if (fight.phase === 'results' && (previousPhase !== 'results' || fight !== renderedFight)) {
    const title = fight.result === 'win' ? 'You win' : fight.result === 'loss' ? 'Rival wins' : 'Draw'
    view.overlay(true,title,`${fight.player.hp} HP · ${fight.bot.hp} HP`,'Rematch','ROUND COMPLETE')
  }
  previousPhase = fight.phase
  if (renderedFrame !== fight.frame || renderedFight !== fight) {
    view.refresh(fight)
    renderedFrame = fight.frame
    renderedFight = fight
  }
  arena?.render(fight)
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)
