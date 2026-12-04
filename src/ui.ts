import type { Landmark } from './gestures'
import { type Action, type Difficulty, type Fight, labels } from './combat'
import type { Graphics } from './render'
const svg = (path:string) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`
const cameraIcon = svg('<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/>')
const keyboardIcon = svg('<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M6 9h1m3 0h1m3 0h1m3 0h.5M6 13h1m3 0h1m3 0h1m3 0h.5M8 16h8"/>')
const gear = svg('<circle cx="12" cy="12" r="3"/><path d="m10 3-.5 2.3-2 .9-2-.9-2.2 2.2 1 2-1 2L1 12l.4 3 2.3.4 1 2-1 2 2.3 2 2-1 2 .8.5 2h3l.5-2 2-.8 2 1 2.2-2-1-2 1-2 2.3-.4.4-3-2.3-.5-1-2 1-2-2.2-2.2-2 .9-2-.9L14 3z" transform="translate(1 0) scale(.92)"/>')
const pauseIcon = svg('<path d="M9 5v14M15 5v14"/>')
const arrow = svg('<path d="M5 12h14m-6-6 6 6-6 6"/>')
const mark = svg('<path d="m4 14 5-8h5l-5 8H4Zm6 4 5-8h5l-5 8h-5Z" fill="currentColor" stroke="none"/>')
const keyGroups = [
  ['Movement',[['A / D','Move'],['⇧','Duck'],['Space','Slip']]],
  ['Punches',[['J','Jab'],['K','Cross'],['L','Hook'],['U','Uppercut']]],
  ['Defense',[['W','High guard'],['S','Low guard']]],
  ['Kicks',[['I','Front kick'],['O','Roundhouse'],['P','Knee strike']]],
] as const

export function ui(root:HTMLElement) {
  root.innerHTML = `
    <header class="bar"><div class="brand"><span class="mark">${mark}</span><span>AFTERBELL</span></div>
      <button class="quiet" id="settings">${gear}<span>Settings</span></button></header>
    <div class="shell">
      <section class="intro"><div><div class="eyebrow"><span></span> FIGHT CLUB</div>
      <h1>Step into the ring<span>.</span></h1></div>
      <div class="modes" aria-label="Game mode"><button id="versus" class="chosen">Quick match</button><button id="training">Training</button></div></section>
      <div class="layout" id="game-layout">
        <section class="match" aria-label="Match">
          <div class="stage" id="stage">
            <div class="hud"><div class="health"><div><strong>YOU</strong><span id="player-value">100</span></div><div class="track"><i id="player-health"></i></div></div>
            <div class="clock"><span id="round-label">ROUND 01</span><strong id="timer">60</strong></div>
            <div class="health rival"><div><strong>RIVAL</strong><span id="bot-value">100</span></div><div class="track"><i id="bot-health"></i></div></div></div>
            <div id="callout" class="callout" aria-live="polite"></div>
            <div id="overlay" class="overlay"><div><span class="eyebrow" id="overlay-label">THE RING</span><h2 id="overlay-title">Ready to fight?</h2>
            <p id="overlay-copy">Choose your controls and start the round.</p><button id="start" class="primary">Start match ${arrow}</button></div></div>
            <output id="debug" class="debug" hidden></output>
          </div>
          <div class="matchbar"><div class="venue"><i></i><span>THE FOUNDRY</span></div><div class="match-actions"><button id="restart" class="quiet">Restart</button><button id="pause" class="quiet">${pauseIcon} Pause <kbd>Esc</kbd></button></div></div>
        </section>
        <aside class="panel">
          <div class="panel-head"><h2>Controls</h2><p>Choose how you fight.</p></div>
          <div class="input-tabs" aria-label="Input method"><button id="keyboard" class="chosen">${keyboardIcon} Keyboard</button><button id="webcam">${cameraIcon} Webcam</button></div>
          <div id="key-guide" class="guide">${keyGroups.map(([group,keys])=>`<section><h3>${group}</h3><div class="key-grid">${keys.map(([key,label])=>`<div><kbd>${key}</kbd><span>${label}</span></div>`).join('')}</div></section>`).join('')}</div>
          <div id="camera-guide" class="guide camera-guide" hidden><div class="camera-screen" id="camera-screen"><video id="camera" muted playsinline></video><svg id="camera-pose" aria-hidden="true"></svg></div><div class="camera-feedback"><p id="camera-state" role="status">Camera off</p><output id="camera-action" aria-live="polite"></output><button id="calibrate" class="quiet">Recalibrate</button></div><details><summary>Webcam moves</summary><p>Face the camera with a staggered stance and your lead hand forward. Punch forward for a jab or cross, sweep across for a hook, and drive upward for an uppercut.</p><p>Raise both hands for high guard. Lower your stance with both hands at your waist for low guard. Bend your knees to duck or lean sideways to slip. Raise and extend a leg forward for a front kick, sweep across for a roundhouse, or drive a bent knee upward. Shift your weight left or right to move in that direction on screen.</p></details></div>
          <div class="panel-foot"><span></span><output id="mode-status">Keyboard active</output></div>
        </aside>
      </div>
      <footer><span>AFTERBELL</span><span>Single-player motion fighting</span></footer>
    </div>
    <dialog id="preferences"><form method="dialog"><div class="dialog-head"><h2>Settings</h2><button class="quiet" aria-label="Close settings">✕</button></div>
      <label>Bot difficulty<select id="difficulty"><option value="rookie">Rookie</option><option value="contender" selected>Contender</option><option value="champion">Champion</option></select></label>
      <label>Graphics<select id="graphics"><option value="standard">Standard</option><option value="low">Low spec · EliteBook 840 G1</option></select></label>
      <label>Camera<select id="camera-device"><option value="">Default camera</option></select></label>
      <label>Gesture sensitivity<input id="sensitivity" type="range" min="0.75" max="1.30" step="0.05" value="1"></label>
      <label>Lead hand<select id="lead"><option value="auto">Detect during calibration</option><option value="left">Left</option><option value="right">Right</option></select></label>
      <label>Pose delegate<select id="delegate"><option value="CPU" selected>CPU</option><option value="auto">Auto (GPU with CPU fallback)</option><option value="GPU">GPU with CPU fallback</option></select></label>
      <label>Mirror camera preview<input id="mirror" type="checkbox" checked></label>
      <label>Performance overlay<input id="show-debug" type="checkbox"></label>
    </form></dialog>`
  const get = <E extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as E
  return {
    get,
    drawPose(points:Landmark[]) {
      const overlay = document.getElementById('camera-pose')!
      const video = get<HTMLVideoElement>('camera')
      if (!points.length || !video.videoWidth) { overlay.replaceChildren(); return }
      const aspect = video.videoWidth / video.videoHeight
      overlay.setAttribute('viewBox',`0 0 ${100*aspect} 100`)
      const joints = [11,12,13,14,15,16,23,24,25,26,27,28]
      const dots = joints.flatMap(index=>{
        const point = points[index]
        if (!point || (point.visibility ?? 0) < .45) return []
        const dot = document.createElementNS('http://www.w3.org/2000/svg','circle')
        dot.setAttribute('cx',String(point.x*100*aspect))
        dot.setAttribute('cy',String(point.y*100))
        dot.setAttribute('r','1')
        dot.setAttribute('fill','#a2e5be')
        dot.setAttribute('stroke','#14261f')
        dot.setAttribute('stroke-width','.35')
        return [dot]
      })
      overlay.replaceChildren(...dots)
    },
    stage:get('stage'), video:get<HTMLVideoElement>('camera'), dialog:get<HTMLDialogElement>('preferences'),
    difficulty:()=>get<HTMLSelectElement>('difficulty').value as Difficulty,
    graphics:()=>get<HTMLSelectElement>('graphics').value as Graphics,
    overlay(show:boolean,title='',copy='',button='',tag='THE RING') {
      get('overlay').hidden = !show
      get('overlay-title').textContent = title
      get('overlay-copy').textContent = copy
      get('overlay-label').textContent = tag
      get('start').innerHTML = button + ' ' + arrow
    },
    refresh(fight:Fight) {
      const values = [['player',fight.player.hp],['bot',fight.bot.hp]] as const
      for(const [name,hp] of values) {
        get(name+'-value').textContent = String(hp)
        get(name+'-health').style.transform = `scaleX(${hp/100})`
      }
      get('timer').textContent = fight.training ? '∞' : String(fight.seconds).padStart(2,'0')
      get('round-label').textContent = fight.training ? 'TRAINING' : 'ROUND 01'
      const copy = fight.combo && fight.frame-fight.combo.frame < 110 ? fight.combo.name : ''
      const last = fight.training && fight.lastAction ? labels[fight.lastAction as Action] : ''
      const callout = get('callout')
      if (callout.textContent !== (copy || last)) callout.textContent = copy || last
    },
  }
}
