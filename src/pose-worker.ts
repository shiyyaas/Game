import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import wasmLoader from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url'
import wasmBinary from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url'
import type { Landmark } from './gestures'

export type Delegate = 'auto' | 'CPU' | 'GPU'
type RuntimeDelegate = 'CPU' | 'GPU'
export type ToWorker = {type:'init'; delegate:Delegate; model:string} |
  {type:'frame'; frame:ImageBitmap; at:number}
export type FromWorker = {type:'ready'; delegate:RuntimeDelegate} |
  {type:'pose'; at:number; aspect:number; points:Landmark[]; inference:number} |
  {type:'error'; message:string}

// This worker only loads same-origin runtime assets. Exclude SDK telemetry even
// when the static host does not support response-header configuration.
const localAsset = (url:string) => {
  const asset = new URL(url,self.location.href)
  if (asset.origin !== self.location.origin) throw new TypeError('External pose worker requests are disabled')
  return asset.href
}
const fetchAsset = self.fetch.bind(self)
self.fetch = async (input,init) => {
  localAsset(input instanceof Request ? input.url : String(input))
  return fetchAsset(input,{...init,redirect:'error'})
}
const AssetRequest = self.XMLHttpRequest
self.XMLHttpRequest = class extends AssetRequest {
  open(method:string,url:string | URL,async = true,username?:string | null,password?:string | null) {
    super.open(method,localAsset(String(url)),async,username,password)
  }
}

let landmarker:PoseLandmarker | undefined
let chosen:RuntimeDelegate
let model:string
let crashed = false
const send = (data:FromWorker) => self.postMessage(data)
const absolute = (url:string) => new URL(url,self.location.origin).href
async function initialize(delegate:RuntimeDelegate) {
  landmarker?.close()
  landmarker = undefined
  // Module worker uses the ESM loader, with matching WASM from the locked package.
  const fileset = await FilesetResolver.forVisionTasks(undefined)
  landmarker = await PoseLandmarker.createFromOptions({
    ...fileset,wasmLoaderPath:absolute(wasmLoader),wasmBinaryPath:absolute(wasmBinary),
  },{
    baseOptions:{modelAssetPath:model,delegate},runningMode:'VIDEO',numPoses:1,
    minPoseDetectionConfidence:.55,minPosePresenceConfidence:.55,minTrackingConfidence:.55,
    outputSegmentationMasks:false,
  })
  chosen = delegate
  send({type:'ready',delegate})
}
const message = (e:unknown) => e instanceof Error ? e.message : String(e)
self.onmessage = async ({data}:MessageEvent<ToWorker>) => {
  if (data.type === 'init') {
    model = data.model
    try {
      if (data.delegate === 'CPU') await initialize('CPU')
      else {
        try { await initialize('GPU') }
        catch { await initialize('CPU') }
      }
    } catch (error) { send({type:'error',message:message(error)}) }
    return
  }
  const {frame,at} = data
  try {
    if (!landmarker || crashed) throw new Error('Pose worker is unavailable')
    const start = performance.now()
    const {landmarks} = landmarker.detectForVideo(frame,at)
    send({type:'pose',at,aspect:frame.width/frame.height,points:landmarks[0]?.slice(0,17) ?? [],inference:performance.now()-start})
  } catch (error) {
    if (chosen === 'GPU') {
      try { await initialize('CPU') }
      catch (fallback) { crashed = true; send({type:'error',message:message(fallback)}) }
    } else { crashed = true; send({type:'error',message:message(error)}) }
  } finally { frame.close() }
}
