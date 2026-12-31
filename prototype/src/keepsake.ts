import { paintCard } from '../../src/cards'
import type { Reading } from '../../src/themes'
import type { LitStroke } from './contract'
import { createReader } from './reading'
import './keepsake.css'

const SAVE_STATUS =
  'Download requested. If it doesn’t save, press and hold or right-click the card image.'
const SHARE_FALLBACK =
  'Couldn’t open share sheet. Use Save PNG, or press and hold the card image to save it.'

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  )
}

function createShareFile(blob: Blob, filename: string): File | undefined {
  if (typeof File !== 'function') return undefined
  try {
    return new File([blob], filename, { type: 'image/png' })
  } catch {
    return undefined
  }
}

function canShareFile(file: File | undefined): file is File {
  if (!file) return false
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function'
  ) {
    return false
  }
  try {
    return navigator.canShare({ files: [file] })
  } catch {
    return false
  }
}

export function createKeepsake(
  root: HTMLElement,
  strokes: readonly LitStroke[],
  snapshot: () => HTMLCanvasElement,
  night: HTMLImageElement,
  restart: () => void,
) {
  const open = document.createElement('button')
  open.type = 'button'
  open.id = 'open-card'
  open.hidden = true
  open.textContent = 'Open my card'
  const sheet = document.createElement('section')
  sheet.id = 'keepsake'
  sheet.hidden = true
  sheet.tabIndex = -1
  sheet.setAttribute('role', 'dialog')
  sheet.setAttribute('aria-modal', 'true')
  sheet.setAttribute('aria-label', 'Your wish for 2027')
  sheet.innerHTML = `
    <img id="portrait" alt="">
    <div class="card-controls">
      <div class="card-actions">
        <a id="save-card">
          <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>
          Save PNG
        </a>
        <button id="share-card" type="button" hidden>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4m0 0-4 4m4-4 4 4M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>
          Share
        </button>
        <button id="replay" type="button">Paint again</button>
      </div>
      <a id="card-creator" href="https://x.com/zarkai_dev" target="_blank" rel="noopener noreferrer"
         aria-label="Made by @zarkai_dev on X (opens in a new tab)">
        Made by <span>@zarkai_dev</span>
        <svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12 12 4M4 4h8v8"/></svg>
      </a>
    </div>`
  const status = document.createElement('p')
  status.id = 'card-status'
  status.setAttribute('role', 'status')
  status.setAttribute('aria-live', 'polite')
  status.setAttribute('aria-atomic', 'true')
  const image = sheet.querySelector<HTMLImageElement>('#portrait')!
  const controls = sheet.querySelector<HTMLElement>('.card-controls')!
  const save = sheet.querySelector<HTMLAnchorElement>('#save-card')!
  const share = sheet.querySelector<HTMLButtonElement>('#share-card')!
  const again = sheet.querySelector<HTMLButtonElement>('#replay')!
  root.append(open, sheet, status)

  let result: Reading | undefined
  const read = createReader()
  let url: string | undefined
  let shareFile: File | undefined
  let sharing = false
  let epoch = 0
  let trapped = false
  let opener: HTMLElement | null = null
  let backNode: HTMLButtonElement | null = null
  let backAnchor: {
    parent: Node
    next: Node | null
    label: string | null
    title: string
  } | null = null
  const priorInert = new Map<HTMLElement, boolean>()

  again.onclick = restart

  save.onclick = (e) => {
    if (!url || sheet.hidden) {
      e.preventDefault()
      return
    }
    status.textContent = SAVE_STATUS
  }

  share.onclick = async () => {
    const file = shareFile
    const id = epoch
    if (!file || sharing || sheet.hidden) return
    if (
      typeof navigator === 'undefined' ||
      typeof navigator.share !== 'function'
    ) {
      shareFile = undefined
      share.hidden = true
      status.textContent = SHARE_FALLBACK
      return
    }
    sharing = true
    share.disabled = true
    status.textContent = 'Opening share options…'
    try {
      await navigator.share({ files: [file] })
      if (id !== epoch || sheet.hidden) return
      status.textContent = 'Share sheet finished.'
    } catch (error) {
      if (id !== epoch || sheet.hidden) return
      status.textContent = isAbortError(error) ? '' : SHARE_FALLBACK
    } finally {
      if (id === epoch) {
        sharing = false
        share.disabled = false
        if (
          !sheet.hidden &&
          !share.hidden &&
          (!document.activeElement ||
            document.activeElement === document.body ||
            !sheet.contains(document.activeElement))
        ) {
          share.focus({ preventScroll: true })
        }
      }
    }
  }

  function focusables(): HTMLElement[] {
    return Array.from(
      sheet.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => {
      if (el.hidden || el.closest('[hidden], [inert]')) return false
      const style = getComputedStyle(el)
      return style.display !== 'none' && style.visibility !== 'hidden'
    })
  }

  function onKeyDown(e: KeyboardEvent) {
    if (sheet.hidden || e.key !== 'Tab') return
    const items = focusables()
    if (!items.length) {
      e.preventDefault()
      sheet.focus({ preventScroll: true })
      return
    }
    const first = items[0]
    const last = items[items.length - 1]
    const current = document.activeElement
    if (e.shiftKey) {
      if (current === first || current === sheet || !sheet.contains(current)) {
        e.preventDefault()
        last.focus({ preventScroll: true })
      }
    } else if (
      current === last ||
      current === sheet ||
      !sheet.contains(current)
    ) {
      e.preventDefault()
      first.focus({ preventScroll: true })
    }
  }

  function onFocusIn(e: FocusEvent) {
    if (sheet.hidden) return
    const target = e.target
    if (target instanceof Node && sheet.contains(target)) return
    const items = focusables()
    ;(items[0] ?? sheet).focus({ preventScroll: true })
  }

  function isolate(parent: ParentNode | null, keep: HTMLElement) {
    if (!parent) return
    for (const child of Array.from(parent.children)) {
      if (
        child instanceof HTMLElement &&
        child !== keep &&
        child.tagName !== 'SCRIPT' &&
        child.tagName !== 'STYLE'
      ) {
        if (!priorInert.has(child)) priorInert.set(child, child.inert)
        child.inert = true
      }
    }
  }

  function enterModal() {
    const back = root.querySelector<HTMLButtonElement>('#back')
    if (back && !sheet.contains(back) && back.parentNode) {
      backNode = back
      backAnchor = {
        parent: back.parentNode,
        next: back.nextSibling,
        label: back.getAttribute('aria-label'),
        title: back.title,
      }
      back.setAttribute('aria-label', 'Close card and return to painting')
      back.title = 'Close card and return to painting'
      sheet.prepend(back)
    }
    controls.append(status)
    isolate(root, sheet)
    isolate(root.parentElement, root)
    open.hidden = true
    sheet.hidden = false
    root.classList.add('show-card')
    if (!trapped) {
      document.addEventListener('keydown', onKeyDown, true)
      document.addEventListener('focusin', onFocusIn, true)
      trapped = true
    }
    save.focus({ preventScroll: true })
  }

  function exitModal(restoreFocus: boolean) {
    if (trapped) {
      document.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('focusin', onFocusIn, true)
      trapped = false
    }
    for (const [el, wasInert] of priorInert) el.inert = wasInert
    priorInert.clear()
    if (backNode && backAnchor) {
      if (backAnchor.label === null) backNode.removeAttribute('aria-label')
      else backNode.setAttribute('aria-label', backAnchor.label)
      backNode.title = backAnchor.title
      if (backAnchor.next && backAnchor.next.parentNode === backAnchor.parent) {
        backAnchor.parent.insertBefore(backNode, backAnchor.next)
      } else {
        backAnchor.parent.appendChild(backNode)
      }
    }
    backNode = null
    backAnchor = null
    if (status.parentNode !== root) root.append(status)
    sheet.hidden = true
    root.classList.remove('show-card')
    const target = opener
    opener = null
    if (
      restoreFocus &&
      target &&
      target.isConnected &&
      !target.hidden &&
      !target.closest('[hidden], [inert]')
    ) {
      target.focus({ preventScroll: true })
    }
  }

  async function backdrop(sky: string) {
    if (sky !== 'night') {
      const img = new Image()
      img.src = '/art/' + sky + '.webp'
      try {
        await img.decode()
        return img
      } catch {
        /* Use the loaded Jakarta night plate if the theme sky is missing. */
      }
    }
    return night.naturalWidth ? night : undefined
  }

  open.onclick = async () => {
    if (open.disabled) return
    const id = ++epoch
    const active = document.activeElement
    opener =
      active instanceof HTMLElement && active !== document.body ? active : open
    open.disabled = true
    open.textContent = 'Preparing…'
    status.textContent = ''
    try {
      result ??= read(strokes, innerWidth, innerHeight)
      const reading = result
      const [sky] = await Promise.all([
        backdrop(reading.theme.sky),
        document.fonts.ready,
      ])
      if (id !== epoch) return
      const canvas = document.createElement('canvas')
      canvas.width = 1080
      canvas.height = 1350
      paintCard(canvas, reading, { ink: snapshot(), sky })
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png'),
      )
      if (id !== epoch) return
      if (!blob) throw new Error('PNG encoding failed')
      const filename = 'The-Timekeeper-2027-' + reading.theme.name + '.png'
      const nextUrl = URL.createObjectURL(blob)
      dispose()
      url = nextUrl
      image.src = save.href = nextUrl
      image.alt = canvas.getAttribute('aria-label')!
      save.download = filename
      const file = createShareFile(blob, filename)
      shareFile = canShareFile(file) ? file : undefined
      share.hidden = !shareFile
      await image.decode()
      if (id !== epoch) {
        if (url === nextUrl) dispose()
        return
      }
      enterModal()
    } catch {
      if (id !== epoch) return
      exitModal(false)
      dispose()
      status.textContent = 'Couldn’t prepare your card. Please try again.'
      open.textContent = 'Try again'
      open.disabled = false
      if (!open.hidden) open.focus({ preventScroll: true })
    }
  }

  function dispose() {
    if (url) URL.revokeObjectURL(url)
    url = undefined
    shareFile = undefined
    sharing = false
    image.removeAttribute('src')
    image.alt = ''
    save.removeAttribute('href')
    save.removeAttribute('download')
    share.hidden = true
    share.disabled = false
  }

  const onPageHide = (e: PageTransitionEvent) => {
    if (!e.persisted) dispose()
  }
  window.addEventListener('pagehide', onPageHide)

  return {
    get visible() {
      return !sheet.hidden
    },
    offer() {
      open.hidden = false
      const active = document.activeElement
      if (!active || active === document.body || root.contains(active)) {
        open.focus({ preventScroll: true })
      }
    },
    reset() {
      epoch++
      const wasOpen = !sheet.hidden
      open.hidden = true
      open.disabled = false
      open.textContent = 'Open my card'
      status.textContent = ''
      exitModal(wasOpen)
      dispose()
      result = undefined
    },
  }
}
