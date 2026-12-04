import type {InputEvent} from './combat'
import {Gestures, type Landmark, type CameraControls} from './gestures'
import type {Delegate, FromWorker, ToWorker} from './pose-worker'

export type CameraOptions = {device:string; delegate:Delegate; sensitivity:number; controls:CameraControls; lead:'auto'|'left'|'right'}
export type CameraStats = {delegate:string; fps:number; confidence:number; frameToAction:number|null; inference:number|null}
export type CameraState = 'starting' | 'active' | 'offline'
const MAX_ACTION_AGE = 320
const MAX_TRACKING_AGE = 650
const WATCHDOG = 3200
export class Webcam {
  private worker?:Worker
  private stream?:MediaStream
  private generation = 0
  private callback?:number
  private watchdog?:number
  private busy = false
  private attemptedCpu = false
  private lateFrames = 0
  private gestures = new Gestures()
  private results:number[] = []
  private lastFrameAt = 0
  private state:CameraState = 'offline'
  stats:CameraStats = {delegate:'—',fps:0,confidence:0,frameToAction:null,inference:null}
  constructor(private video:HTMLVideoElement,private notify:(state:CameraState,msg:string)=>void,
    private emit:(event:InputEvent)=>boolean, private clearPose:()=>void, private drawPose:(points:Landmark[])=>void) {}
  private post(data:ToWorker,transfer:Transferable[] = []) { this.worker?.postMessage(data,transfer) }
  private setState(state:CameraState,msg:string) { this.state = state; this.notify(state,msg) }
  set sensitivity(value:number) { this.gestures.sensitivity = value }
  set controls(value:CameraControls) { this.gestures.controls = value; this.calibrate() }
  calibrate() {
    this.gestures.reset()
    this.drawPose([])
    this.clearPose()
    this.stats.confidence = 0
    if (this.state === 'active') this.setState('active','Bring an elbow and wrist into view.')
  }
  async start(options:CameraOptions) {
    this.stop()
    const generation = this.generation
    this.setState('starting','Waiting for camera access…')
    this.gestures = new Gestures(options.lead)
    this.gestures.controls = options.controls
    this.sensitivity = options.sensitivity
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access requires HTTPS or localhost.')
      if (!('requestVideoFrameCallback' in this.video) || typeof createImageBitmap !== 'function')
        throw new Error('This browser lacks the webcam frame APIs. Use a current Chrome or Edge browser.')
      const stream = await navigator.mediaDevices.getUserMedia({
        audio:false,
        video:{width:{ideal:640},height:{ideal:480},frameRate:{ideal:30,max:30},
          ...(options.device ? {deviceId:{exact:options.device}} : {facingMode:'user'})},
      })
      if (generation !== this.generation) { stream.getTracks().forEach(track=>track.stop()); return }
      this.stream = stream
      stream.getVideoTracks().forEach(track=>track.addEventListener('ended',()=>{
        if (generation === this.generation) this.fail('Camera disconnected. Keyboard controls are available.')
      }))
      this.video.srcObject = stream
      await this.video.play()
      if (generation !== this.generation) return
      this.setState('starting','Loading the on-device pose model…')
      this.startWorker(options.delegate,generation)
    } catch (error) {
      if (generation !== this.generation) return
      const reason = error instanceof DOMException && error.name === 'NotAllowedError'
        ? 'Camera access denied.' : error instanceof Error ? error.message : 'Camera unavailable.'
      this.fail(reason + ' Keyboard controls are available.')
    }
  }
  private startWorker(delegate:Delegate,generation:number) {
    clearTimeout(this.watchdog)
    if (this.callback !== undefined) this.video.cancelVideoFrameCallback(this.callback)
    this.callback = undefined
    this.worker?.terminate()
    this.busy = false
    this.lateFrames = 0
    this.lastFrameAt = 0
    this.results = []
    this.gestures.lose()
    this.clearPose()
    this.stats = {delegate:'—',fps:0,confidence:0,frameToAction:null,inference:null}
    this.attemptedCpu = delegate === 'CPU'
    const worker = this.worker = new Worker(new URL('./pose-worker.ts',import.meta.url),{type:'module'})
    worker.onmessage = ({data}:MessageEvent<FromWorker>) => {
      if (this.worker === worker) this.receive(data,generation)
    }
    worker.onerror = () => {
      if (this.worker === worker && generation === this.generation) this.recover('Pose worker failed to load.',generation)
    }
    this.post({type:'init',delegate,
      model:new URL(import.meta.env.BASE_URL + 'models/pose_landmarker_lite.task',location.origin).href})
    this.watchdog = window.setTimeout(()=>{
      if (generation === this.generation) this.recover('Pose model timed out.',generation)
    },30000)
  }
  private recover(reason:string,generation:number) {
    if (!this.attemptedCpu) {
      this.setState('starting',reason + ' Switching to CPU…')
      this.startWorker('CPU',generation)
    } else this.fail(reason + ' Keyboard controls are available.')
  }
  private receive(data:FromWorker,generation:number) {
    if (generation !== this.generation) return
    clearTimeout(this.watchdog)
    if (data.type === 'error') { this.fail('Pose unavailable. ' + data.message + ' Keyboard controls are available.'); return }
    if (data.type === 'ready') {
      this.stats.delegate = data.delegate
      if (data.delegate === 'CPU') this.attemptedCpu = true
      this.busy = false
      this.calibrate()
      this.setState('active','Bring an elbow and wrist into view.')
      if (this.callback === undefined) this.schedule(generation)
      return
    }
    this.busy = false
    const now = performance.now()
    this.results = this.results.filter(time=>now-time<1000)
    this.results.push(now)
    this.stats.fps = this.results.length
    this.stats.inference = data.inference
    const age = now-data.at
    this.lateFrames = age > MAX_ACTION_AGE ? this.lateFrames+1 : 0
    if (this.lateFrames >= 12 && !this.attemptedCpu) {
      this.recover('GPU pose results repeatedly arrived late.',generation)
      return
    }
    if (age > MAX_TRACKING_AGE) {
      this.gestures.lose()
      this.drawPose([])
      this.clearPose()
      this.stats.confidence = 0
      this.setState('active','Pose result arrived late. Try Low spec graphics or another pose delegate.')
      return
    }
    this.drawPose(data.points)
    const events = this.gestures.process(data,age <= MAX_ACTION_AGE)
    this.stats.confidence = this.gestures.confidence
    if (!this.stats.confidence) this.clearPose()
    for (const event of events) {
      if (this.emit(event)) this.stats.frameToAction = performance.now()-event.at
    }
    this.setState('active',age > MAX_ACTION_AGE && this.gestures.confidence > 0
      ? 'Tracking is slow. Try Low spec graphics or change the pose delegate.' : this.gestures.status)
  }
  private schedule(generation:number) {
    this.callback = this.video.requestVideoFrameCallback(at=>{
      this.callback = undefined
      if (generation !== this.generation) return
      this.lastFrameAt = at
      this.schedule(generation)
      if (this.busy || document.hidden) return
      this.busy = true
      const worker = this.worker
      createImageBitmap(this.video).then(frame=>{
        if (generation !== this.generation || worker !== this.worker) { frame.close(); return }
        if (performance.now()-at > MAX_ACTION_AGE) { frame.close(); this.busy = false; return }
        try {
          this.post({type:'frame',frame,at},[frame])
          this.watchdog = window.setTimeout(()=>{
            if (generation === this.generation) this.recover('Pose worker stopped responding.',generation)
          },WATCHDOG)
        } catch {
          frame.close()
          this.fail('Could not send a camera frame to the pose worker.')
        }
      }).catch(()=>{
        if (generation === this.generation && worker === this.worker) { this.busy = false; this.gestures.lose(); this.clearPose() }
      })
    })
  }
  readStats(now:number) {
    if (this.state === 'active' && now-this.lastFrameAt > 550 && this.lastFrameAt) {
      this.gestures.lose()
      this.drawPose([])
      this.clearPose()
      this.stats.confidence = 0
      this.stats.fps = 0
      this.setState('active','Camera frames paused. Check your camera connection.')
    }
    if (!this.results.length || now-this.results[this.results.length-1]>1000) this.stats.fps = 0
    return this.stats
  }
  private fail(msg:string) { this.stop(); this.setState('offline',msg) }
  stop() {
    this.generation++
    this.state = 'offline'
    clearTimeout(this.watchdog)
    if (this.callback !== undefined) this.video.cancelVideoFrameCallback(this.callback)
    this.callback = undefined
    this.worker?.terminate()
    this.worker = undefined
    this.stream?.getTracks().forEach(track=>track.stop())
    this.stream = undefined
    this.video.pause()
    this.video.srcObject = null
    this.busy = false
    this.lastFrameAt = 0
    this.results = []
    this.stats = {delegate:'—',fps:0,confidence:0,frameToAction:null,inference:null}
    this.gestures.reset()
    this.drawPose([])
    this.clearPose()
  }
}
