# Paint Your Sky

An interaction study for The Timekeeper. Open http://127.0.0.1:5179/ in a browser with WebGL 2. The original experience still lives at the repository root. The prototype uses its night painting, train and local score alongside parallax, a Three.js drawing layer and a personal wish card based on your artwork.

## Run from the repository root

Use Node 24. The prototype shares Vite, MediaPipe, fonts, TypeScript, Playwright and static assets with its parent. Install both lockfiles on a fresh checkout.

```sh
npm ci
npm --prefix prototype ci
npm --prefix prototype run dev
```

- Drag with a mouse or finger to paint. Tap for a dot. The most recent 32 strokes stay until cleared or the page reloads.
- Select **?** to open the [Magic Guide](#magic-guide). Choose a drawing to see its effect or start the interactive tutorial.
- Pick Stardust Gold, Sakura Rose, Cosmic Violet, Celestial Blue, Aurora Mint, Moonlight Silver or the shifting Prism gradient. Changing tools leaves earlier strokes intact.
- Try **Stardust** for a sparkling line, **Aurora** for a ribbon, **Nebula** for mist or **Constellation** for linked stars. Faster movements shed comet sparks.
- Undo removes one stroke. Clear removes the drawing.
- A quiet piano loop begins after interaction. Use the sound button to mute music and effects. The piano eases back during a hold, pauses with the tab and gives way to the countdown score.
- Press **Hold for fireworks** with a pointer, Space or Enter. A silver ripple expands from the last drawing point as the city freezes. Release to launch a firework. Losing focus or tracking cancels the charge.
- Select **Use camera** (or **Camera** on mobile). Choose **Hand outline only** to start with your video hidden or **Mini video preview** to see the mirrored feed. Only then does the app request camera access. Both modes track your hand on the device. Cancel or press Escape to keep painting without a camera.
- Point your index finger with the other fingers curled to draw. Open your palm to stop. Make a fist briefly, then open your palm to release the light.
- **Hands-free colours and brushes** — Hold a V over the sky for a quarter second. The joystick centres on your starting position. Move the V left or right to change colour, down for the next brush or up for the previous one. Hold a direction to repeat every 0.6 seconds. Change direction directly or return the dot to the centre to stop. Open your palm to apply both choices. Press Escape, click the backdrop or move your hand out of view for over a second to cancel. Painting and fireworks pause while the picker is open.
- With the picker open, use the arrow keys or on-screen arrows to preview a combination. Choose **Apply** or the centre orb to use it. **Cancel** keeps your previous tools. Lower the V before raising it again to reopen the picker.
- To use the toolbar, move the V to a control. Aim with the index fingertip and wait for the ring to fill. Hold for 0.7 seconds to pick a colour or brush, 0.8 seconds to undo and 1.5 seconds to clear or stop the camera. Move away to cancel or to select the same control again.
- The eye icon hides video and keeps the skeleton visible. **Stop camera** turns off capture. The camera also stops on page exit, when the tab becomes hidden or after 30 seconds without a hand. Recognition uses local assets and never requires a microphone. No camera frames are persisted or uploaded.

## Magic Guide

1. Open **?** beside the camera button. Pick **Circle**, **Heart**, **Star**, **Wave**, **Hold** or **Infinity**. Each example shows where to start, how to move and what appears. You can use any brush and colour.
2. Select a shape again to replay its example. Pause and resume with the button on the illustration. Left and right arrow keys switch shapes. With reduced motion enabled, you see the completed examples.
3. Choose **Try it** to return to your painting with a short reminder. The preview leaves your drawing untouched. To dismiss the panel, use **×**, Escape or the area outside it.
4. For a guided first session, choose **Start tutorial**. Follow the instruction above the brushes. Select **?** during the tutorial to end it early.

**Mouse or touch** — Drag to draw, lift to finish, then choose a colour or brush. Hold the fireworks button and release.

**Camera** — Enable the camera first. Point your index finger to draw and open your palm to finish. Hold a V over the sky to change tools. Open your palm to confirm. Make a fist to charge a firework and open your palm to launch it. Inside the guide, aim the index tip of a V at a button until the ring fills, then lower the V before painting. You can stop the camera from the guide.

**Try a butterfly** — Choose Prism. Draw a sideways 8 in one continuous stroke, starting at the crossing. Make one loop on each side and return to the centre. Lift your finger or open your palm, then draw another 8 while the first butterfly is flying. Undo removes only the latest stroke and its butterfly.

## Sky Magic

Try any brush and colour. Lift your finger, release the mouse or open your palm to finish each shape. The sky responds without starting the countdown.

| Draw or hold | What happens |
| --- | --- |
| Circle or oval | A spiral galaxy turns inside the loop. |
| Heart | Stars connect along the outline. |
| Five-point star | Meteors cross the sky for four seconds. |
| A sideways 8 (∞) or a butterfly outline in one stroke | A butterfly in your ink lifts off and trails stardust for ten seconds. Try Prism for shifting colours. The original line stays on your card. |
| Horizontal wave with a peak and a valley | A curtain of light rises along the wave. |
| Start a stroke and stay still | A star grows after 0.45 seconds and reaches full size at 1.55 seconds. Release to keep it. |

The hold works on the open sky. Touch allows 12 CSS pixels of drift and the mouse allows 7. Camera tolerance scales with the shorter side of the screen. Moving away turns the mark into a normal stroke. A lost hand cancels growth. The separate **Hold for fireworks** button launches a firework on release.

Open your palm after drawing. If the camera briefly sees a V or an uncertain pose as you open your hand, the brush waits up to 120 ms at the last point. Holding a V longer cancels the pending effect. The picker still opens after 250 ms over the sky.

A local worker checks the newest mark and up to two adjoining strokes. Leave a small gap at most when closing a shape. Undo removes the corresponding effect and its light. The four most recent persistent effects animate while older decorations settle into a cached layer. Meteor showers and butterflies run separately. Reduced motion keeps persistent decorations still and lets the butterfly fade in place.

If the worker stops responding, a single timer follows the oldest pending sketch. After 1.5 seconds the app terminates the worker and checks the remaining sketches locally. Undo and Clear remove pending requests. Feedback runs after the stroke ends, so the message and sound can also play for held stars and local matches.

[Desktop preview](../previews/phase6c-magic.jpg) · [Portrait preview](../previews/phase6c-portrait.jpg) · [All brushes](../previews/phase6c-matrix.jpg)

## Midnight

1. Paint at your own pace. After one mark, select **I’m ready for 2027** by click, tap or a 1.5-second hover with your index fingertip. Use a V to move without painting. Ordinary fireworks keep you in the studio.
2. The simulated clock starts at 23:59:50, independent of the device clock. At 23:59:59 the city freezes and the music pauses. There is no time limit.
3. When **Make a wish** appears, close your fist and open your palm when ready. If your fist was already closed, open it first. Losing tracking cancels the gesture. You can also hold the button and release it with a mouse, touch, Space or Enter.
4. Your strokes light up as fireworks and 2027 appears. Reflections on the skyline and wet road follow the colour and timing of the bursts. The camera stops on release. Use **Back to painting** or Escape to return with your drawing intact and resume the piano. Leaving the countdown early also stops the camera.

## Your wish card

Four seconds after release, **Open my card** appears. Take as long as you like to watch the fireworks. Opening the card interprets the retained strokes locally. The drawing selects one of six themes, each with five English messages. Colour, stroke count and path length relative to the drawing’s size influence which message appears first. Each theme cycles through its five messages before repeating. Reloading resets the cycle.

| Try drawing | Card theme |
| --- | --- |
| A heart, even in blue | Love |
| One outlined or crossed star | Discovery |
| A leaf, with or without a central vein | Growth |
| A crescent moon | Peace |
| A circle with at least four separate outward rays | Courage |
| Three separate stars or five scattered dots | Abundance |

The matcher compares small outlines, so a recognizable shape usually takes priority over ink. Open, noisy or overlapping shapes may be interpreted differently. For abstract work, ink is weighted by the distance painted. Rose suggests Love, violet Discovery, mint Growth, blue or silver Peace, gold Courage and Prism Abundance. Strong patterns can change the result. For example, a set of tall vertical strokes suggests Growth, and a broad band of horizontal lines suggests Peace.

The card evaluates the whole drawing once when opened, independently of the effects shown while painting. Only the used message indices persist between paintings in memory. No external recognition service is used.

The card fits the retained brush strokes into the sky, preserving their proportions and colours. A dedicated Three.js camera layer excludes temporary sparks, the pointer and the city. Galaxies, heart constellations, auroras and grown stars print as still decorations. Meteor showers disappear while the original star remains. The card renderer adds the chosen skyline and message. The camera feed and hand landmarks never enter the export.

- **Save PNG** requests a download of the exact 1080 × 1350 image shown in the preview. If the in-app browser ignores the download, press and hold the image on a phone or right-click it on desktop.
- **Share** appears when the browser supports sharing the PNG as a file. It opens the device’s share sheet only when selected. Cancelling leaves the card open. If sharing fails, the same image is still available through **Save PNG**.
- **Paint again** starts with a blank sky, Stardust Gold and the camera off. Save first to keep a copy.
- **×** or Escape returns to the current painting without clearing it.

## City lighting

Draw a blue ribbon on the left and a rose trail on the right. Look for matching highlights on the clouds, windows, tracks and wet road. Try Prism for moving colours. Undo removes the last stroke and its reflections. A firework briefly illuminates the city, then the painting takes over again.

Passing cars and trains block the road and rail highlights. The shader reads opacity from the street canvas after each redraw and uses the current shower intensity to vary the sheen. Distant stars and moving clouds share a skyline outline that follows the buildings and Monas. The camera moves on display frames, independently of street and weather redraws. Adaptive resolution changes wait until a hold ends.

A one-time worker uses only the local night illustration to build a surface map. The drawing layer projects two rows of colour samples onto that map in the same WebGL context. The map follows the illustration during parallax and resizing. The render limit drops from 2200 to 1600 pixels on the long side if more than 8% of frames exceed 25 ms with at least six late frames in a 1.8-second window. A second slow window drops it to 1150 and reduces the weather workload. Resizing resets this limit. Slow camera detection can separately lower it to 1150 pixels.

If at least ten frames and more than 18% of samples still exceed 25 ms at the 1150 tier, another step caps the animated drawing and magic layers at 900 pixels and requests ambient updates at most 18 times per second. The city illustration, controls and print resolution stay independent. The tradeoff is softer live ink and less frequent weather updates during sustained load. Resizing or stopping the camera clears this last step.

## Living streets

Look down the boulevard on the right. Cars travel in both directions, with reflections from the painting on their roofs and windows. Make a fist or press **Hold for fireworks** to stop the traffic, train, breeze, birds, pedestrians and camera drift together. Open your palm or release the button to send up a firework and resume movement. Losing tracking cancels the hold without firing.

The street is a single cropped canvas anchored to the illustration. Vehicles reuse cached night sprites. The street updates separately from hand tracking and the brush. Reduced motion keeps the scene stationary while allowing colour changes.

## Weather and depth

The sky follows a 48-second cycle of active scene time. Clouds thicken, drizzle starts after seven seconds and clears by 29 seconds. Distant stars dim and the boulevard picks up small ripples. A hold stops the weather clock. Releasing a firework parts the clouds and interrupts the rain for a few seconds without restarting the cycle. Repeated releases continue from the current opening.

Cloud textures are generated once in a local worker. The illustrated city, drifting cloud banks and soft foreground highlights move at different speeds beneath the Three.js drawing layer. Reduced motion disables the animated weather and camera drift. No location or live weather service is used.

## Check the prototype

```sh
npm --prefix prototype test
npm --prefix prototype run build
node prototype/tests/browser.mjs
node prototype/tests/layout.mjs
node prototype/tests/recovery.mjs
node prototype/tests/session-bench.mjs 60
node prototype/tests/session-bench.mjs 120
node prototype/tests/painting.mjs
node prototype/tests/painting.mjs --bends
node prototype/tests/magic.mjs
node prototype/tests/city.mjs
node prototype/tests/world.mjs
node prototype/tests/weather.mjs
node prototype/tests/ending.mjs
node prototype/tests/ending.mjs --hands
node prototype/tests/cards.mjs
node prototype/tests/lighting-bench.mjs
node prototype/tests/lighting-bench.mjs --rain
node prototype/tests/lighting-bench.mjs --rain --wide
node prototype/tests/lighting-bench.mjs --rain --wide --arcs
node prototype/tests/lighting-bench.mjs --turnover
```

Browser checks use installed Chrome with simulated input. Append `--hands` to the browser.mjs command for optional simulated camera testing with the two local MediaPipe fixtures described in the parent README. The painting suite checks visible pixels in all 28 samples and feeds synthetic hand poses into the controls. It does not assess real webcam tracking. Screenshots stay under the ignored .local directory.

The ending checks exercise the production build on desktop and use a Vite development server for synthetic hand input in a portrait viewport. The latter uses a blank canvas stream to check track cleanup. Both runs compare the downloaded PNG with the preview and check music cue timing with Chrome muted. The desktop run also tests touch replay in a short landscape viewport.

### Phase 6D checks

The browser suite checks that cancelling camera setup makes no capture request and that a stream granted after cancellation stops immediately. The painting suite checks guide timing, keyboard navigation, touch targets and applying or cancelling a pending choice. The mobile ending suite simulates file sharing, cancellation and failure. It compares the shared PNG bytes with the preview in memory. No files leave the test page through Web Share.

On a physical phone, check camera permissions and tracking, switch apps and verify capture stops. In Safari, Chrome and the X in-app browser, check that the PNG reaches the chosen destination and that pressing and holding the preview offers an image action. Chrome simulation cannot verify native menus or the final save location.

The card suite checks every reading, compares ink with and without transient effects, and saves a six-theme contact sheet under `.local/personal-cards.jpg`. None of these checks uses a physical webcam.

The `--bends` run draws matching curves in opposite directions in every colour. Compare the paired rows in the generated screenshot. The top two rows show Aurora and the bottom two show Nebula. In each pair, the first row runs left to right.

The city test checks colour separation, Undo, Clear, portrait alignment and firework decay. The benchmark runs 32 strokes in Chrome at two viewport widths with synthetic pointer input, 2.5 seconds of warmup and 10 seconds of samples per size. It reports frame intervals and time to the next animation callback. This excludes camera capture and display latency. Pass a previous build directory as the first argument for comparison.

The world test compares regions of the street canvas before, during and after a hold. With reduced motion enabled, it checks that drawing changes the car reflections and that Undo restores the original colours.

The separate `--turnover` workload draws 32 open arcs at 1150 pixels, then replaces one per frame for eight frames. It counts bytes passed to WebGL `bufferSubData` across the scene, including transient particles. The result describes upload volume only. The card suite also compares the exported ink after 34 strokes with a full rebuild.

The weather test watches a full transition from dry sky to rain and back. It checks the hold, firework clearing, mobile layout and reduced motion. The optional `--rain` benchmark waits for the first shower before the warmup.

### Phase 6F.1 checks

The skyline polygon now stays fixed between resizes. The wrapper follows the city pan while the stars inside it keep their own slower parallax. On the lower rendering tiers the camera button, palette and firework control use darker glass without live blur. Density and size update together, and a screen already at or below 1600 physical pixels skips that intermediate tier.

Camera sweeps now use the distance between measured points as well as speed to decide how quickly the brush catches up. The new unit test supplies samples at 6, 8, 10 and 12 Hz. On an 8.3% horizontal move and its reversal the brush covers more than 90% of the distance on the first display frame without passing the measured point. This changes how the brush responds after receiving a sample. Inference still runs on the CPU.

**Rain comparison.** Chrome on Intel Iris Xe, DPR 1, 32 synthetic strokes and a 900-pixel final drawing width. The 2200-pixel runs alternated in the order 6F, 6F.1, 6F.1, 6F. The last detected spell was Aurora in each run. The final gesture adjustment affects only camera samples. The pointer measurements used the same rendering code.

| Width | Build | Mean frame | P95 frame | Frames over 25 ms | P95 input to callback | System CPU |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 1150 | 6F | 19.94 ms | 33.5 ms | 66 / 503 | 46.8 ms | 93% |
| 1150 | 6F.1 | 17.95 ms | 33.0 ms | 36 / 558 | 42.5 ms | 97% |
| 2200 | 6F | 35.89 ms | 66.8 ms | 166 / 280 | 77.4 ms | 100% |
| 2200 | 6F.1 | 36.80 ms | 83.0 ms | 151 / 274 | 83.3 ms | 100% |
| 2200 | 6F.1 | 27.10 ms | 50.2 ms | 165 / 372 | 61.0 ms | 92% |
| 2200 | 6F | 31.21 ms | 66.7 ms | 158 / 322 | 70.4 ms | 100% |

At 1150 pixels the late-frame share fell from 13.1% to 6.5% in this pair. At 2200 pixels the results varied too much to establish a speedup. The two builds each averaged about 67 ms at the 95th percentile across the two wide runs. Background load was uncontrolled. The harness samples whole-machine CPU and available memory around the workload. Run the scripts separately on an idle device before using the figures as a release criterion.

Use `--wide` for just the 2200-pixel viewport and `--arcs` to exercise open strokes without the intended wave trigger. Pass a previous build directory as the positional argument to the lighting benchmark or as `--dist=path/to/build` to the session benchmark.

In a subsequent 2200-pixel pair on 6F.1, open arcs triggered no spell at 83% CPU. They averaged 21.13 ms per frame, with a P95 of 34.2 ms and 99 of 474 frames above 25 ms. The waves triggered Aurora at 81% CPU, averaging 22.01 ms with a P95 of 49.9 ms and 112 of 455 frames above 25 ms. Aurora warrants profiling, though more than one in five frames still exceeded 25 ms without it. The paths differ as well as the effects.

**Tracking comparison.** Two consecutive 48-second runs at 1150 × 647 used the same local moving hand image, CPU detector, synthetic fingertip guidance and 42 sweeps. Both reached a drawing width of 900 pixels. The test checked that no detector assets loaded before consent and that the simulated tracks stopped.

| Build | System CPU | Frames/s | Valid hands/s | Median recognition | Median capture to next callback | P95 capture to next callback |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 6F | 93% | 49.44 | 7.33 | 123.6 ms | 138.6 ms | 239.8 ms |
| 6F.1 | 96% | 52.20 | 7.44 | 117.6 ms | 131.8 ms | 232.3 ms |

The 6F.1 run had a 6.8 ms shorter median interval from capture to the next animation callback. Most of that difference was inside recognition, which uses the same model on both builds. This pair cannot establish a consistent reduction in physical finger-to-screen delay. The separate turnover test recorded eight nonzero uploads totalling 1,225,432 bytes for strokes 33–40.

### Phase 6E.1 and 6F checks, 31 December 2026

The layout sweep passed at 18 viewport sizes. It checks both preview choices at the moment of the simulated permission request, including the text and controls inside the consent dialog. Twelve camera layouts passed with a simulated hand, including 480 × 320 with a mark and with the picker open. The recovery test targets the production spells worker specifically. It covers a silent worker, multiple pending sketches, cancellation before a reply, late replies, visible feedback and graphics recovery with track cleanup.

The rain benchmark uses 32 strokes and one moving pointer. Each row covers ten seconds of animation callbacks after warmup on Intel Iris Xe. Load varied between runs. Both 6F trials were slower than the 6E sample at both widths. Repeat under controlled load before attributing the difference to a specific change.

| Build | Viewport width | Final drawing width | Mean interval | P95 interval | P95 input to callback |
| --- | ---: | ---: | ---: | ---: | ---: |
| 6E | 1150 | 1150 | 16.69 ms | 16.8 ms | 19.8 ms |
| 6F | 1150 | 900 | 21.72 ms | 50.0 ms | 52.3 ms |
| 6F repeat | 1150 | 900 | 19.68 ms | 33.5 ms | 45.9 ms |
| 6E | 2200 | 1150 | 26.51 ms | 50.5 ms | 61.7 ms |
| 6F | 2200 | 900 | 41.66 ms | 83.1 ms | 86.6 ms |
| 6F repeat | 2200 | 900 | 31.50 ms | 66.7 ms | 66.1 ms |

At 1150 pixels, 84 of 461 intervals exceeded 25 ms in the first 6F run and 63 of 509 in the repeat. At 2200 pixels the counts were 160 of 242 and 162 of 319. The added low tier activated at both sizes. Rain strokes are grouped by pass, and the animated low-tier ambient surface now has a 720-pixel long edge, down from 820. This reduces the maximum pixel count by about 23%. It does not address the cost of compositing a large viewport.

The session test measures time inside the worker's recognition call separately from the round trip and logs 15-second intervals. The optional `--gpu` diagnostic supplies an explicit offscreen canvas. In Chrome the GPU worker reported ready after 2.43 seconds, then its first frame exceeded the three-second watchdog. Tracking switched to the main thread before a worker result arrived. The harness now rejects that case before measuring. The app keeps CPU inference and its existing timeout.

The 120-second CPU run used a 1150 × 647 viewport with a final drawing width of 900 pixels. The moving test image drove local inference, followed by 105 guided sweeps. Chrome averaged 53.84 animation callbacks and 9.34 valid hands per second. Across eight intervals the valid hand rate ranged from 5.99 to 12.52 per second. The first open palm appeared in 3.49 seconds. No camera assets loaded before consent, and all simulated tracks ended on stop.

| CPU session | Median | P95 |
| --- | ---: | ---: |
| Animation interval | 16.7 ms | 33.3 ms |
| Prepare frame | 0.7 ms | 1.9 ms |
| Recognition inside the worker | 90.4 ms | 186.7 ms |
| Worker round trip | 91.6 ms | 192.6 ms |
| Capture to result | 92.4 ms | 193.6 ms |
| Capture to next animation callback during a sweep | 102.8 ms | 209.5 ms |

Recognition accounts for most of the delay. The callback time excludes the physical camera, screen scanout and human gesture accuracy. Main-page JavaScript heap after forced collection went from 6.22 to 6.96 MiB and backing storage from 4.22 to 4.24 MiB. These figures exclude workers and GPU allocations. One run cannot establish a long-term memory trend.

For a test-only GPU warmup, run `node prototype/tests/session-bench.mjs 10 --gpu --warm`. The harness runs one blank frame before signalling readiness. That frame took 13.33 seconds and the first hand took 19.61 seconds from consent. The next ten seconds produced 76 worker results with median capture-to-result latency of 127.7 ms. The cold startup cost and limited sample give no reason to switch the app to GPU inference.

### Phase 6E checks, 31 December 2026

Run the checks above from the repository root. The layout test uses the production build with 15 viewport sizes and simulated camera denial. It checks for text clipping, overlapping controls, unreachable taps and camera permission requests before consent.

The recovery test blocks the entry script and checks the reload action. It also checks WebGL 2 availability, worker construction, worker startup, failed transfers, missing image APIs, a missing night image and the main-thread detector fallback. It forces WebGL context loss during blank-stream capture, verifies track cleanup and resumes pointer painting after restoration.

The production build creates Brotli sidecars for assets that shrink by at least 10%. Vite preview serves them to clients that request Brotli. Original files remain available for browsers that request identity encoding. Other static servers need content negotiation enabled to get the same transfer savings. The development server does not use these files.

| Files requested by the recovery test | Original bytes | Brotli bytes |
| --- | ---: | ---: |
| App JS, Three.js and CSS | 780,749 | 209,165 |
| Detector JS, SIMD runtime and model | 18,289,565 | 8,804,756 |

The two rows describe the same files with different encodings. They exclude artwork, fonts, music and the alternate non-SIMD runtime. The test checks that decoded files match the originals byte for byte. The worker and main-thread detector share one local module URL. Splitting Three.js into cacheable chunks keeps each script below 500 kB but still loads the renderer at startup.

The session benchmark needs the ignored local `.local/right_hands.jpg` test fixture. It creates a moving canvas stream at up to 30 Hz and runs the real local detector. After inference the test guides the fingertip through repeated sweeps and opens the palm between strokes. This exercises the brush, preview and stroke replacement under detector load. It cannot measure recognition accuracy or physical motion-to-display latency.

Measure with no other tests running. The frame rate counts animation callbacks. Valid hands exclude missing landmarks and results over 400 ms old. Latency starts at the video snapshot request. The worker round trip includes message scheduling. The next callback measurement is a proxy for when a point can be drawn. Heap readings after forced garbage collection cover the main page only and exclude worker and GPU allocations.

**Session results.** In one isolated 60-second Chrome run at 1150 × 647 on Intel Iris Xe, the page reached the artwork and font checkpoint after 4.13 seconds. The initial resource entries accounted for 720,490 encoded bytes and no camera assets. After choosing the outline preview the first simulated open hand appeared in 3.00 seconds.

| CPU detector, 52 synthetic sweeps | Median | P95 |
| --- | ---: | ---: |
| Animation interval | 16.7 ms | 49.9 ms |
| Frame preparation before transfer | 0.7 ms | 2.0 ms |
| Detector worker round trip | 138.9 ms | 268.0 ms |
| Snapshot request to result | 139.8 ms | 268.6 ms |
| Snapshot request to next animation callback on pointing samples | 163.4 ms | 285.9 ms |

The page averaged 45.87 frames and 6.4 valid hand results per second. Main page JS heap went from 6.28 to 6.71 MiB and backing storage from 4.22 to 4.24 MiB. One minute cannot establish long-term memory stability. An earlier run of the same build averaged 27.52 frames and 5.14 valid results per second. Machine load was uncontrolled. The worker path warrants follow-up before a live camera demo.

An optional comparison with `session-bench.mjs 60 --gpu` requested the GPU delegate in the test worker only. The detector reached the open-hand state but returned no worker samples and the benchmark failed. There is no valid GPU timing comparison on this setup. The application still uses the CPU detector.

### Phase 6C checks, 31 December 2026

Headless Chrome on Intel Iris Xe at DPR 1, using the same 32 synthetic strokes. Each row gives one run, in chronological order. All runs ended at a render width of 1150 pixels. The first 6C build kept the full street texture during slow frames. The final build reduces the street canvas to 54% of the native artwork dimensions and caps the weather layer at 820 pixels in low mode. The city illustration stays at its original resolution.

| Build | Weather | Viewport | Mean frame (ms) | P95 frame (ms) | P95 input to callback (ms) |
| --- | --- | ---: | ---: | ---: | ---: |
| 6B | Default | 1150 | 16.66 | 16.8 | 20.2 |
| 6B | Default | 2200 | 16.75 | 16.9 | 21.2 |
| 6B | Rain | 1150 | 16.66 | 16.8 | 19.5 |
| 6B | Rain | 2200 | 20.61 | 49.9 | 48.6 |
| 6C initial | Default | 1150 | 18.65 | 33.4 | 40.8 |
| 6C initial | Default | 2200 | 29.01 | 66.5 | 65.5 |
| 6C initial | Rain | 1150 | 31.06 | 66.9 | 71.4 |
| 6C initial | Rain | 2200 | 68.81 | 83.6 | 90.5 |
| 6B repeat | Rain | 1150 | 20.15 | 33.5 | 46.4 |
| 6B repeat | Rain | 2200 | 43.88 | 67.1 | 76.3 |
| 6C final | Rain | 1150 | 19.41 | 33.4 | 43.0 |
| 6C final | Rain | 2200 | 29.38 | 50.1 | 56.9 |
| 6C final | Default | 1150 | 20.99 | 50.0 | 45.8 |
| 6C final | Default | 2200 | 26.26 | 50.1 | 54.4 |

The 6B rain baseline varied considerably between runs. Final 6C still dropped frames and was slower than the initial 6B baseline. Repeat with controlled laptop load and physical camera input before drawing conclusions about tracking latency.

### Phase 6B comparison, 31 December 2026

One run per build and weather condition in headless Chrome on Intel Iris Xe, DPR 1. Each run sampled both viewport widths. The order was 6B then 5C for the default workload and 5C then 6B during rain. All runs finished at a render width of 1150 pixels. Times are in milliseconds.

| Weather | Viewport width | Build | Mean frame interval | P95 frame interval | P95 input to next callback |
| --- | ---: | --- | ---: | ---: | ---: |
| Default | 1150 | 5C | 19.72 | 33.3 | 36.5 |
| Default | 1150 | 6B | 17.12 | 16.9 | 24.3 |
| Default | 2200 | 5C | 23.72 | 50.0 | 50.0 |
| Default | 2200 | 6B | 19.48 | 33.4 | 41.5 |
| Rain | 1150 | 5C | 18.55 | 33.3 | 41.5 |
| Rain | 1150 | 6B | 18.28 | 33.3 | 38.7 |
| Rain | 2200 | 5C | 27.11 | 50.2 | 55.8 |
| Rain | 2200 | 6B | 22.82 | 49.9 | 49.5 |

The mean interval fell in these runs, but the largest delays during rain persisted. The previous day's 5C run also reached 16.9 ms P95 at 1150 pixels. Repeat on target hardware before attributing a specific speedup to the changes. This test excludes physical hand tracking, first paint and the cost of replacing old strokes.

In the separate `--turnover` run, frames for strokes 33–40 submitted 4,114,736 bytes in 5C and 1,261,688 bytes in 6B, a 69.3% reduction. The renderer reuses vertex slots for retained strokes and updates their draw order through smaller index buffers. This percentage only describes WebGL buffer updates.

### Local benchmark, 30 December 2026

Single runs on Intel Iris Xe in headless Chrome at device pixel ratio 1. Times are milliseconds. The wide viewport still missed frames under load, even after the renderer lowered its resolution.

| Build | Viewport width | Final render width | Mean frame interval | P95 frame interval | P95 input to next callback |
| --- | ---: | ---: | ---: | ---: | ---: |
| Phase 2 | 1150 | 1150 | 16.98 | 16.9 | 22.9 |
| Phase 3A | 1150 | 1150 | 16.75 | 16.8 | 22.3 |
| Phase 3B | 1150 | 1150 | 16.66 | 16.8 | 19.8 |
| Phase 3C during rain | 1150 | 1150 | 16.98 | 16.9 | 22.9 |
| Phase 5B | 1150 | 1150 | 16.66 | 16.9 | 23.9 |
| Phase 5C | 1150 | 1150 | 17.18 | 16.9 | 23.4 |
| Phase 2 | 2200 | 2200 | 18.96 | 33.4 | 37.1 |
| Phase 3A | 2200 | 1600 | 19.55 | 33.3 | 36.6 |
| Phase 3B | 2200 | 1600 | 17.38 | 17.0 | 25.7 |
| Phase 3C during rain | 2200 | 1150 | 23.62 | 49.8 | 52.4 |
| Phase 5B | 2200 | 1150 | 18.14 | 33.2 | 35.6 |
| Phase 5C | 2200 | 1150 | 18.11 | 33.2 | 31.4 |

The Phase 3C run includes the shower and both adaptive steps. The Phase 5B and 5C runs used the same default workload. Both had occasional long frames at 2200 pixels and dropped the render width to 1150. At 1150 pixels, the mean frame interval rose by 0.52 ms in Phase 5C. Single runs cannot establish a change in camera latency. Physical webcam and phone results remain unverified.
