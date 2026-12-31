import { defineConfig } from 'vite'
import { readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { brotliCompress, constants } from 'node:zlib'
import { promisify } from 'node:util'

const compress = promisify(brotliCompress)

// Pages can supply a deployment-specific hostname. Point shared links at the stable site.
function shareTags({ SITE_URL, CF_PAGES_URL }) {
  let origin = ''
  if (SITE_URL || CF_PAGES_URL) {
    const site = new URL(SITE_URL || CF_PAGES_URL)
    if (site.protocol !== 'https:' || site.pathname !== '/' || site.username || site.password || site.search || site.hash)
      throw new Error('Use a public HTTPS origin for SITE_URL, without a path or credentials.')
    if (!SITE_URL && /^[^.]+\.[^.]+\.pages\.dev$/.test(site.hostname))
      site.hostname = site.hostname.slice(site.hostname.indexOf('.') + 1)
    origin = site.origin
  }
  const image = origin + '/paint-your-sky.jpg'
  const tags = [
    { tag: 'meta', attrs: { property: 'og:image', content: image }, injectTo: 'head-prepend' },
    { tag: 'meta', attrs: { name: 'twitter:image', content: image } },
  ]
  if (origin) {
    tags.push(
      { tag: 'link', attrs: { rel: 'canonical', href: origin + '/' } },
      { tag: 'meta', attrs: { property: 'og:url', content: origin + '/' } },
    )
  }
  return tags
}

const types = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
}

// Only compress compiled assets and the local detector. The original paths
// remain usable on static hosts that don't negotiate Brotli sidecars.
async function assets(dir) {
  const paths = []
  for (const folder of ['assets', 'vision', 'vision/wasm']) {
    for (const name of await readdir(join(dir, folder))) {
      if (types[extname(name)]) paths.push(folder + '/' + name)
    }
  }
  return paths
}

export default defineConfig({
  publicDir: '../public',
  server: { fs: { allow: ['..'] } },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/three/build/three.core')) return 'three-core'
          if (id.includes('/three/build/three.module')) return 'three-webgl'
        },
      },
    },
  },
  plugins: [{
    name: 'share-metadata',
    transformIndexHtml() {
      return shareTags(process.env)
    },
  }, {
    name: 'local-compression',
    async writeBundle({ dir }) {
      for (const path of await assets(dir)) {
        const input = await readFile(join(dir, path))
        if (input.length < 4096) continue
        const br = await compress(input, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } })
        if (br.length < input.length * 0.9) await writeFile(join(dir, path + '.br'), br)
      }
    },
    async configurePreviewServer({ config, middlewares }) {
      const dir = resolve(config.root, config.build.outDir)
      const files = new Map()
      for (const path of await assets(dir)) {
        const file = join(dir, path + '.br')
        const size = await stat(file).then(s => s.size, () => 0)
        if (size) files.set('/' + path, { file, size, type: types[extname(path)] })
      }
      middlewares.use((req, res, next) => {
        const asset = files.get(req.url.split('?')[0])
        if (!asset || req.method !== 'GET' || req.headers.range) return next()
        res.setHeader('Vary', 'Accept-Encoding')
        if (!req.headers['accept-encoding']?.split(',').some(value => value.trim() === 'br')) return next()
        res.setHeader('Content-Encoding', 'br')
        res.setHeader('Content-Type', asset.type)
        res.setHeader('Content-Length', asset.size)
        createReadStream(asset.file).on('error', next).pipe(res)
      })
    },
  }],
})
