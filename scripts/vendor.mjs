import { cpSync, statSync, mkdirSync } from 'node:fs'
mkdirSync('public/licenses', { recursive: true })
for (const face of ['dm-sans', 'cormorant-garamond']) {
  cpSync(
    'node_modules/@fontsource/' + face + '/LICENSE',
    'public/licenses/' + face + '.txt',
  )
}
cpSync('node_modules/@mediapipe/tasks-vision/wasm', 'public/vision/wasm', {
  recursive: true,
})
if (statSync('public/vision/gesture_recognizer.task').size !== 8373440)
  throw new Error('Incomplete gesture model')
