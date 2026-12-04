# Game

**Afterbell** is an original, single-player 3D fighting game for a laptop browser. Fight a bot in the Foundry or practice against a stationary rival. The game shows the fighters from the side while the webcam faces you.

## Run locally

Use Node.js 22.12+ on the Node 22 line, or Node.js 24 LTS, and a current desktop Chrome or Edge with hardware acceleration enabled.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. Webcam mode requires HTTPS or localhost and browser permission. Open the game directly in the browser if an embedded preview does not permit camera use. The model, WebAssembly, fonts, and game assets are served with the app. The game has no backend or account.

```sh
npm run typecheck
npm test
npm run build
npm run preview -- --host 127.0.0.1 --port 4173
```

With the production preview running, run `npm run test:browser` in a second terminal. It uses `/usr/bin/chromium` by default. Set `CHROMIUM_PATH` to the installed Chromium or Chrome executable and `TEST_URL` if you used a different address. The smoke test uses Chromium software rendering and a fake camera to exercise the worker and permission flow. It also plays a deterministic keyboard match to a knockout and starts a rematch.

To deploy, serve `dist/` over HTTPS and use the response headers in [public/_headers](public/_headers) on the page and worker files. Vite's development and preview servers send those headers automatically. Camera frames, landmarks, and gesture decisions stay in the browser. The pose worker restricts asset requests to the app origin. The app does not save frames or pose data.

## Controls

| Action | Keyboard | Webcam |
|---|---|---|
| Move | A/D or Left/Right arrows | Shift your weight to either side and return to center to stop |
| Jab | J | Straight punch with the calibrated lead hand |
| Cross | K | Straight punch with the rear hand |
| Hook | L | Sweep a bent arm across your centerline |
| Uppercut | U | Drive a fist upward from chest level |
| High guard | W | Hold both fists just above shoulder height |
| Low guard | S | Lower your stance slightly and keep both hands near your waist |
| Duck | Left Shift | Lower your shoulders and hips by bending your knees |
| Slip | Space | Lean your shoulders laterally while keeping your hips centered |
| Front kick | I | Lift a knee and extend the foot towards the camera |
| Roundhouse | O | Lift a leg and sweep the lower leg across your body |
| Knee strike | P | Drive a bent knee forward and upward |

Escape toggles pause. Use **Start match** to begin a 60-second round, **Restart** to reset it, and **Rematch** from results. A knockout ends the round early. At time, the fighter with more health wins. Training has unlimited time and shows accepted actions and combos. Training combos include **Jab → Cross → Hook**, **Cross → Front kick**, **Jab → Cross → Uppercut**, and **Hook → Roundhouse**. Let each animation recover before starting the next attack.

For webcam play, click **Webcam**, allow access, and stand still with your shoulders and hips in view. Hold your lead fist slightly forward if you want the game to detect your lead hand automatically. Green dots in the larger preview mark visible joints. The camera pane shows detected moves even before a round starts. Use **Recalibrate** after changing distance or camera position. Keep both hands, shoulders, and hips visible. Step back until both knees and ankles are visible for kicks. Make controlled motions with room around you. Keyboard controls also work while webcam mode is selected. **Keyboard** closes the camera stream.

**Settings** includes bot difficulty, graphics, camera device, lead hand, preview mirroring, gesture sensitivity, delegate, and the performance overlay. Start with **Low spec · EliteBook 840 G1** for that laptop. It uses a reduced render pixel ratio, simple fighter meshes, and cheap contact shadows. Both graphics presets request the same camera frame rate and accept new pose work whenever the worker is available.

## Design

- [Combat](src/combat.ts) runs at 60 fixed simulation steps per second and owns move phases, hit tests, guard, damage, the timer, combo recognition, and results. Each swing can connect once per active window. Keyboard and webcam pass timestamped action events into this same simulation. A slow frame may run several fixed steps. Backgrounding the tab pauses the round.
- The bot chooses movement, defense, and attacks from fighter spacing and a decision timer. Rookie, Contender, and Champion use different attack pools, decision cadence, defense frequency, and movement speed. The AI has no access to keyboard state, pose, or pending player actions.
- [Webcam](src/webcam.ts) transfers a single frame into a [module worker](src/pose-worker.ts) running MediaPipe Pose Landmarker Lite in VIDEO mode. Busy frames are skipped. Results older than 320 ms cannot trigger actions. Results up to 650 ms old can still update framing and calibration. CPU is the default delegate. GPU mode falls back to CPU on delegate errors, unresponsive inference, or repeated late results. A generation check rejects messages from closed camera sessions.
- [Gestures](src/gestures.ts) uses torso-relative scale, joint geometry, depth, and velocity. A confident motion can emit at extension or sweep. Returning to neutral re-arms the relevant arm or leg. Low-confidence torso or cropped limbs suppress relevant actions. No temporal classifier or training dataset is included.
- [Rendering](src/render.ts) uses independently posed Three.js meshes. The [UI](src/ui.ts) reflects the simulation state. The local app can still accept keyboard input and show match state if WebGL initialization fails, though the 3D presentation requires WebGL 2.

## Assets and references

The arena, fighters, animation poses, and icons were made for Afterbell using procedural geometry, textures, and vectors. Inter and Barlow Condensed are distributed under the SIL Open Font License. Three.js uses MIT, and MediaPipe Tasks Vision uses Apache 2.0. Copies of the licenses and the MediaPipe notice are in [public/licenses](public/licenses).

The bundled Google MediaPipe Pose Landmarker Lite model is the float16 Lite task distributed by MediaPipe. This copy came from the `pose-landmarker-react-native@0.1.0` npm archive, which carries the Google model in its Android assets. The model's SHA-256 is `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a`. [Google model documentation](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker) · [Published npm archive](https://www.npmjs.com/package/pose-landmarker-react-native/v/0.1.0)

Architecture and interaction references were the [MediaPipe Web guide](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker?tab=Web), [Three.js docs](https://threejs.org/docs/), [Throw Hands](https://github.com/AndrewYin04/throwhands), and [Glove Up](https://github.com/GencSaracaydin/glove-up).

## Evaluation

See [TESTING.md](TESTING.md) for the measured cloud smoke test, the manual webcam checklist, and the separate phone-video procedure for measuring motion-to-screen latency. Physical webcam gesture accuracy and performance on the HP EliteBook 840 G1 remain unverified.
