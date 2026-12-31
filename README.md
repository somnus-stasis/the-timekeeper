# The Timekeeper

Paint the night sky over Jakarta, turn your drawing into fireworks and take home a New Year’s wish card.

**[Try the live demo](https://the-timekeeper-89g.pages.dev/)** · [Magic Guide](#magic-guide) · [Gallery](#gallery) · [Wish cards](#wish-cards) · [Run locally](#run-locally)

[![A butterfly takes flight above Monas from a rainbow infinity stroke](previews/butterfly.jpg)](https://the-timekeeper-89g.pages.dev/)

## Magic Guide

Try **Prism** and draw a sideways 8 in one continuous stroke. Start at the crossing and finish there. Lift your finger or release the mouse to watch a butterfly take flight.

Open **?** to replay any example or start the interactive tutorial. All six effects work with every brush and colour.

| Try this | Watch for |
| --- | --- |
| Draw a sideways 8 in one stroke | A butterfly takes flight |
| Draw a heart | A constellation follows the outline |
| Close a circle | A spiral galaxy fills the loop |
| Trace a five-point star | A meteor shower crosses the sky |
| Draw a wave | An aurora rises along the stroke |
| Hold still on the sky | A star grows at your fingertip |

For hands-free painting, choose **Use camera** and **Hand outline only**. Point to draw, open your palm to finish and hold up a V to change tools. [See all gestures and controls](prototype/README.md#magic-guide).

## Gallery

| Learn a shape | Combine effects |
| --- | --- |
| ![Magic Guide showing how a circle becomes a spiral galaxy](previews/magic-guide.jpg) | ![A galaxy, shooting stars, a heart and an aurora above Jakarta](previews/sky-magic.jpg) |
| **Paint with a hand outline** | **Freeze the city** |
| ![A heart constellation with a simulated hand skeleton in the preview](previews/hand-tracking.jpg) | ![A rainbow brushstroke stays bright as the city turns silver during a firework charge](previews/time-freeze.jpg) |

[All 28 brush and colour combinations](previews/brushes.jpg) · [Portrait mode on a phone](previews/mobile-heart.jpg)

The hand preview uses simulated landmarks. You can play the full experience with a mouse or touchscreen.

## Wish cards

After your first mark, select **I’m ready for 2027**. The simulated clock pauses at 23:59:59. Hold to make a wish, then release to light up the city.

![Golden 2027 numerals and fireworks over the Jakarta skyline](previews/fireworks.jpg)

Choose **Open my card** to see how your drawing shapes your wish. Each of the six themes has five messages. Save the result as a 1080 × 1350 PNG or share it on supported devices.

![Six illustrated wish cards for Courage, Peace, Discovery, Love, Growth and Abundance](previews/wish-cards.jpg)

## Tech stack

- **TypeScript and Vite** build the static site.
- **Three.js, WebGL 2 and Canvas 2D** render the brushes, city reflections, fireworks and cards.
- **MediaPipe** tracks hand gestures locally after consent. **Web Audio** plays the piano and sound effects.

## Run locally

Use Node.js 24, npm and a browser with WebGL 2. Run these commands from the repository root. The two lockfiles cover shared dependencies and the Three.js app.

```sh
npm ci
npm --prefix prototype ci
npm --prefix prototype run dev
```

Open [127.0.0.1:5179](http://127.0.0.1:5179/). Camera access requires localhost or HTTPS. Hand tracking runs locally with MediaPipe after consent. The app uses no microphone and keeps camera frames out of the saved card.

## Build and verify

```sh
npm --prefix prototype test
npm --prefix prototype run build
```

The static site is **`prototype/dist/`**. For Cloudflare Pages, use the repository root as the working directory, Node.js 24 and `npm ci && npm --prefix prototype ci && npm --prefix prototype test && npm --prefix prototype run build`. Set the output directory to `prototype/dist`. No backend or API keys are required.

See [browser checks](prototype/README.md#check-the-prototype) for more coverage. Optional hand tests and session benchmarks use [fist.jpg](https://storage.googleapis.com/mediapipe-assets/fist.jpg) and [right_hands.jpg](https://storage.googleapis.com/mediapipe-assets/right_hands.jpg). Place the fixtures in `.local/` at the repository root, keeping their filenames.

### Link previews

The [1200 × 630 social card](public/paint-your-sky.jpg) ships with the site. The build uses `CF_PAGES_URL` to identify the Pages project and removes the deployment prefix. For a custom domain or a build outside Pages, set the build environment variable `SITE_URL` to the final HTTPS origin. Without either variable, local builds use a relative image path and omit the canonical URL.

To regenerate the JPEG with Chrome installed, run `node prototype/scripts/share-card.mjs` from the repository root. The renderer uses local artwork, fonts and the same butterfly as the painting tool.

## Credits

Made by [@zarkai_dev](https://x.com/zarkai_dev).

- The four Jakarta skies are aligned ImageGen illustrations. The hourglass is an original SVG.
- **Quiet Hours** is a locally synthesized piano loop. Its [generator](prototype/scripts/piano.mjs) is included. **Last Day** is an original piano and strings score made with Sound.
- The [MediaPipe gesture model](https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task) lives in `public/vision/`. The [asset setup script](scripts/vendor.mjs) copies the MediaPipe runtime and the SIL Open Font License files for DM Sans and Cormorant Garamond from installed packages during development startup and production builds.

## Original experience

The first version at the repository root lets you guide the last day of 2026 from dawn to midnight in one minute. After `npm ci`, run `npm run dev -- --port 5178` and open [127.0.0.1:5178](http://127.0.0.1:5178/). Its separate production build goes to `dist/`.

<details>
<summary>Original controls and verification</summary>

- Begin enables audio. Use the bars in the upper right to mute.
- Choose **Mouse or touch** to play without permission prompts. Drag the scene or seek bar left and right. Tap pause and resume. Keyboard users can use the slider, or left and right arrows and Space when focus is outside controls.
- Choose **Use my hand** for optional local recognition. Hold one open palm near center. Move it toward the left edge to rewind or right edge to speed up. Close the hand to pause. Open it again to resume.
- At 23:59:59, hold a fresh fist or press **Hold time**. Make a silent wish. Open your hand or press **Let go**. Missing tracking cannot trigger release.
- **View my card** shows the PNG before saving. **Start again** draws without replacement until all 30 readings have appeared in this tab. The hourglass returns to the opening.
- Switching modes, leaving the page, hiding the tab or releasing stops the camera. No footage, wishes, personal data, or results are stored or transmitted by the app. Downloads are explicit.

### Verification

```sh
npm test
npm run build
npm run test:assets
npm run test:browser
npm run test:gestures
```

Browser checks require Chrome and the original production build. The gesture check uses the local sample images described above.

</details>
