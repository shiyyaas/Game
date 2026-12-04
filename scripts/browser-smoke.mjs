import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const url = process.env.TEST_URL || 'http://localhost:4173'
const executablePath = process.env.CHROMIUM_PATH || '/usr/bin/chromium'
const args = ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']

async function pageFor(browser) {
  const page = await browser.newPage({viewport:{width:1280,height:840}})
  const errors = []
  page.on('pageerror',error=>errors.push(error.message))
  page.on('request',request=>{
    if (/^https?:/.test(request.url()) && new URL(request.url()).origin !== new URL(url).origin)
      errors.push('External request: ' + request.url())
  })
  return {page,errors}
}

async function verifyDeniedAndMatch() {
  const browser = await chromium.launch({executablePath,args})
  try {
    const {page,errors} = await pageFor(browser)
    await page.addInitScript(()=>{
      Math.random = () => .99
      window.cameraRequests = 0
      navigator.mediaDevices.getUserMedia = async () => {
        window.cameraRequests++
        throw new DOMException('Smoke test denied camera access','NotAllowedError')
      }
    })
    await page.goto(url)
    assert.equal(await page.locator('#stage canvas').count(),1)
    assert.equal(await page.evaluate(()=>window.cameraRequests),0)
    await page.getByRole('button',{name:'Webcam',exact:true}).click()
    await page.getByText('Camera access denied. Keyboard controls are available.').waitFor()
    assert.equal(await page.evaluate(()=>window.cameraRequests),1)
    await page.getByRole('button',{name:'Start match'}).click()
    await page.keyboard.press('Escape')
    await page.getByRole('heading',{name:'Paused'}).waitFor()
    await page.keyboard.press('Escape')
    for (let i=0;i<10;i++) {
      await page.keyboard.press('KeyK')
      const expected = String(Math.max(0,100-(i+1)*11))
      await page.waitForFunction(value=>document.querySelector('#bot-value').textContent===value,expected)
      if (i<9) await new Promise(resolve=>setTimeout(resolve,560))
    }
    await page.getByRole('heading',{name:'You win'}).waitFor()
    await page.getByRole('button',{name:'Rematch'}).click()
    assert.equal(await page.locator('#bot-value').textContent(),'100')
    assert.equal(await page.locator('#timer').textContent(),'60')
    assert.deepEqual(errors,[])
    console.log('Passed: no startup camera request, denied permission, keyboard damage, pause, KO, results and rematch.')
  } finally { await browser.close() }
}

async function verifyDelegates() {
  const browser = await chromium.launch({executablePath,args:[
    ...args,'--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',
  ]})
  try {
    for (const requested of ['CPU','GPU']) {
      const {page,errors} = await pageFor(browser)
      await page.goto(url)
      await page.evaluate(()=>{
        const acquire = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
        navigator.mediaDevices.getUserMedia = async options=>{
          const stream = await acquire(options)
          window.smokeTracks = stream.getTracks()
          return stream
        }
      })
      await page.getByRole('button',{name:'Settings'}).click()
      await page.locator('#delegate').selectOption(requested)
      await page.locator('#graphics').selectOption('low')
      await page.locator('#show-debug').check()
      await page.getByRole('button',{name:'Close settings'}).click()
      await page.getByRole('button',{name:'Webcam',exact:true}).click()
      await page.getByText('Webcam + keyboard active').waitFor()
      const preview = await page.locator('#camera').boundingBox()
      assert(preview && preview.width >= 450, 'Camera preview should expand in webcam mode')
      await page.getByRole('button',{name:'Training',exact:true}).click()
      await page.getByRole('button',{name:'Start training'}).click()
      await page.waitForFunction(()=>/Tracking lost|arrived late/.test(document.querySelector('#camera-state').textContent))
      assert(await page.locator('#debug').innerText().then(text=>/Pose [1-9]\d* FPS/.test(text) || text.includes('Inference')))
      const samples = []
      for (let i=0;i<7;i++) {
        await new Promise(resolve=>setTimeout(resolve,550))
        samples.push((await page.locator('#debug').innerText()).replaceAll('\n',' | '))
      }
      assert(samples.some(sample=>/Pose [1-9]\d* FPS/.test(sample)))
      assert(samples.every(sample=>sample.includes('Tracking 0%')))
      assert.equal(await page.locator('#bot-value').textContent(),'100')
      await page.getByRole('button',{name:'Keyboard',exact:true}).click()
      assert(await page.evaluate(()=>window.smokeTracks.length > 0 && window.smokeTracks.every(track=>track.readyState==='ended')))
      assert.equal(await page.locator('#camera').evaluate(video=>video.srcObject),null)
      assert.deepEqual(errors,[])
      console.log(requested + ' (fake webcam, Low spec):\n' + samples.join('\n'))
      await page.close()
    }
    console.log('Passed: worker inference while rendering, fake input rejected, switching modes ends camera tracks.')
  } finally { await browser.close() }
}

await verifyDeniedAndMatch()
await verifyDelegates()
