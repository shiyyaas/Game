# Afterbell validation

## Automated checks

Run `npm run typecheck`, `npm test`, and `npm run build`. The tests cover duplicate damage in an active window, shared keyboard and camera combat rules, guard and evasion, accepted-action combos, results, and rematch state. Synthetic gesture sequences cover the four webcam strikes, defensive actions, emission near the motion peak, recovery, and rejection of low visibility or stale input.

Run `npm run test:browser` against the production preview. The browser test asserts that the camera is requested only after selecting Webcam, a denied permission still allows a complete keyboard match and rematch, the pose worker runs alongside rendering, a fake camera pattern produces zero tracking confidence and no damage, and returning to Keyboard ends all active media tracks. It compares CPU with requested GPU using the same fake camera and graphics preset.

## Manual webcam checklist

Record browser and OS versions, hardware, camera device/resolution, lighting, delegate requested and used, graphics preset, and sensitivity. Test near the intended playing distance with enough clear space for each motion.

- [ ] Load the app and confirm there is no camera prompt until you select Webcam. Deny the prompt and complete a keyboard round. Check pause, results, and rematch.
- [ ] Allow the camera. Confirm the preview is mirrored by default and that toggling mirroring only changes the preview. Test the device selector if you have a second camera.
- [ ] In Easy mode, try short forward punches with either hand, block with one hand, shift sideways, and duck. Hold a punch extended, then return to your stance and punch again.
- [ ] Switch to Detailed mode and try each Lead hand setting. Confirm that a straight lead punch gives Jab and a straight rear punch gives Cross.
- [ ] In Training, try 10 repetitions each of Jab, Cross, Hook, and Uppercut. Record correct, missed, premature, duplicate, and misclassified actions. Hold the extended position briefly on some trials and check that the action can begin at the peak.
- [ ] Try high guard, low guard, duck, slip, and both lateral weight shifts. Confirm guard and movement stop when returning to neutral. Try a jab-cross-hook combo, allowing each animation to recover.
- [ ] Crop out the lower body and hide one arm. Verify the visible arm can still punch and only its visible segments are drawn. Hide its wrist and confirm that arm cannot attack. Show it again and return to neutral to resume. Verify kicks and knees still work through the keyboard.
- [ ] Switch to Keyboard during a camera session and confirm the camera indicator turns off. Reopen Webcam, then navigate away and confirm capture stops.
- [ ] Play a round at all difficulties. Compare CPU and GPU with the same lighting, camera, settings, and preset. Record the actual delegate shown in the overlay and note any fallbacks. Repeat on the target EliteBook and record any visual stalls, late poses or missed gestures.

## Measuring latency

**Frame → action** in the debug overlay is elapsed browser time from the video frame callback to dispatch of a recognized action into the game input path. **Inference** covers the synchronous MediaPipe call in the worker. **Pose FPS** counts completed results over the trailing second, including results discarded for age. **Tracking** is the mean visibility/presence score of the visible shoulder, elbow, and wrist landmarks. It can be zero with a real camera when a usable person is absent. None of these values measures physical motion-to-screen latency.

For an end-to-end measurement, put the player and display in the same phone-video shot. Record at 120 or 240 fps and use Training. For each of at least 10 straight punches per tested configuration, count frames from a consistent physical onset (first forward motion of the wrist from the settled stance) to the first visible attack animation frame. Record misses separately. Convert frames to milliseconds using `frames × 1000 ÷ recording fps`. Report per-configuration sample count, median, and 90th percentile, and keep the browser overlay values separate. Mark physical peak in the recording if you also want a peak-to-animation measurement, and label it separately from the onset measurement.

## Earlier cloud smoke test

Tested on the cloud Linux machine with 5 available logical CPUs on an AMD EPYC 9V74 host, Chromium 156, ANGLE/SwiftShader software rendering, a 1280 × 840 browser viewport, Low spec graphics, and Chromium's synthetic webcam. Measurements below are the ranges from seven consecutive overlay samples during Training, including startup of the pose FPS counter.

| Requested | Actual during sampling | Render FPS | Pose FPS | Last inference per sample |
|---|---|---:|---:|---:|
| CPU | CPU | 21–26 | 3–7 | 111.5–156.3 ms |
| GPU | CPU after fallback | 24–29 | 4–9 | 65.8–128.7 ms |

In this environment, CPU completed inference while the arena rendered. The GPU delegate initialized, then timed out during inference in a diagnostic run. The hardened production smoke run switched to CPU and completed. The second row measures CPU after fallback. It supplies no GPU throughput figure. Tracking remained at 0% with the synthetic video, so there are no frame-to-action measurements.

Physical camera gestures, physical motion-to-screen latency, an accelerated GPU run, and the HP EliteBook 840 G1 were not tested. The production build succeeded with a Vite size warning for the 568 kB JavaScript entry chunk (146 kB gzip). The worker, model, and WASM load on selection of Webcam.
