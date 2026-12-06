/*
 * Форматований текст нотатки: рядки — <div>, стилі — <span style> (шрифт, розмір, товщина, колір, маркер),
 * «кнопка копіювання» — нередагований чип. Зберігаємо HTML для вигляду й простий текст для пошуку,
 * заголовків і синхронізації.
 */

export const FONTS = [
  'Inter', 'Segoe UI', 'Segoe UI Variable', 'Arial', 'Bahnschrift', 'Calibri', 'Cambria', 'Candara', 'Comic Sans MS', 'Consolas',
  'Constantia', 'Corbel', 'Courier New', 'Franklin Gothic Medium', 'Gabriola', 'Georgia', 'Impact', 'Lucida Console', 'Lucida Sans Unicode',
  'Palatino Linotype', 'Segoe Print', 'Segoe Script', 'Sitka Text', 'Sylfaen', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana',
]
export const WEIGHTS = [
  { value: 300, label: 'Тонкий' },
  { value: 500, label: 'Звичайний' },
  { value: 800, label: 'Жирний' },
]
export const BASE_SIZE = 17

const STYLE_PROPS = ['font-family', 'font-size', 'font-weight', 'color', 'background-color'] as const
export type StyleProp = (typeof STYLE_PROPS)[number]
export type Styles = Partial<Record<StyleProp, string>>

/** Кольори тексту й маркера — лише з палітри (CSS-змінні в index.css), тож вставлений з інтернету колір не прилипне */
export const TEXT_COLORS = [
  { value: 'var(--note-c-red)', label: 'Червоний' },
  { value: 'var(--note-c-orange)', label: 'Помаранчевий' },
  { value: 'var(--note-c-brown)', label: 'Коричневий' },
  { value: 'var(--note-c-green)', label: 'Зелений' },
  { value: 'var(--note-c-teal)', label: 'Бірюзовий' },
  { value: 'var(--note-c-blue)', label: 'Синій' },
  { value: 'var(--note-c-violet)', label: 'Фіолетовий' },
  { value: 'var(--note-c-pink)', label: 'Рожевий' },
  { value: 'var(--note-c-grey)', label: 'Сірий' },
]
export const MARKS = [
  { value: 'var(--note-m-red)', label: 'Червоний' },
  { value: 'var(--note-m-orange)', label: 'Помаранчевий' },
  { value: 'var(--note-m-yellow)', label: 'Жовтий' },
  { value: 'var(--note-m-green)', label: 'Зелений' },
  { value: 'var(--note-m-teal)', label: 'Бірюзовий' },
  { value: 'var(--note-m-blue)', label: 'Синій' },
  { value: 'var(--note-m-violet)', label: 'Фіолетовий' },
  { value: 'var(--note-m-pink)', label: 'Рожевий' },
  { value: 'var(--note-m-grey)', label: 'Сірий' },
]
const PALETTE_RE = /^var\(--note-[cm]-[a-z]+\)$/
const COLOR_PROPS: StyleProp[] = ['color', 'background-color']
const NUMBER_PREFIX = /^\d+[.)]\s/
/** Типи блоків рядка (data-block) */
const BLOCKS = ['h1', 'h2', 'h3', 'todo', 'quote', 'callout', 'divider']
/** Підрівні нумерації: 2 — 1.1., 3 — 1.1.1. (перший рівень без атрибута) */
const LEVELS = ['2', '3']
export const MAX_LEVEL = 3
export const levelOf = (block: HTMLElement) => Number(block.dataset.level) || 1
export function setLevel(block: HTMLElement, level: number) {
  if (level > 1) block.dataset.level = String(Math.min(MAX_LEVEL, level))
  else block.removeAttribute('data-level')
}
/** Найглибший дозволений рівень: на один глибше за пункт над рядком (першим підпунктом бути не можна) */
export function maxLevel(block: HTMLElement) {
  const prev = block.previousElementSibling as HTMLElement | null
  return prev?.dataset.list === 'ol' ? Math.min(MAX_LEVEL, levelOf(prev) + 1) : 1
}
/** Підпункт без пункту над ним (номер прибрали, рядок видалили) підтягуємо вгору — інакше вийде «0.1.» */
export function normalizeLevels(editor: HTMLElement) {
  for (const b of Array.from(editor.children) as HTMLElement[]) {
    if (isMediaRow(b)) continue
    if (b.dataset.list !== 'ol') b.removeAttribute('data-level')
    else if (levelOf(b) > maxLevel(b)) setLevel(b, maxLevel(b))
  }
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const COPY_ICON =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2z"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>'

const LINK_ICON =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>'
const OPEN_ICON =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>'

/** Посилання цілком (http/https без пробілів) */
export const URL_RE = /^https?:\/\/[^\s<>"]+$/i

/** Чип-посилання в стилі «кнопки копіювання»: іконка, коротка адреса, кругла кнопка «Відкрити» */
export function makeLinkChip(url: string) {
  const chip = document.createElement('span')
  chip.className = 'note-chip note-link'
  chip.contentEditable = 'false'
  chip.dataset.url = url
  const label = url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')
  chip.innerHTML = `<span class="note-link-icon">${LINK_ICON}</span><span class="note-chip-text">${esc(label)}</span><button type="button" class="note-chip-copy note-chip-open" tabindex="-1" aria-label="Відкрити посилання">${OPEN_ICON}</button>`
  chip.title = url
  return chip
}

export type Align = 'left' | 'center' | 'right'
const ALIGNS: Align[] = ['center', 'right']

/** Вирівняти рядки: ліворуч — прибрати стиль, по центру чи праворуч — записати */
export function alignBlocks(blocks: HTMLElement[], align: Align) {
  for (const b of blocks) b.style.textAlign = align === 'left' ? '' : align
}

/** Поточне вирівнювання рядка */
export const alignOf = (block: HTMLElement | null): Align => (block?.style.textAlign === 'center' || block?.style.textAlign === 'right' ? block.style.textAlign : 'left')

export type ImgSize = 's' | 'm' | 'l'
export type ImgWrap = 'left' | 'right' | 'inline' | 'block'
const SIZES: ImgSize[] = ['s', 'm', 'l']
const WRAPS: ImgWrap[] = ['left', 'right', 'inline', 'block']
const FILE_ID = /^[0-9a-f-]{36}$/i

/* ───────── Блоки медіа (рядок верхнього рівня; логіка вставки — у mediaBlocks.ts) ───────── */

export const MIN_MEDIA_WIDTH = 25
/** Ширина медіа у %: ціле 25–100; не число — 100 */
export function clampMediaWidth(n: number) {
  if (!Number.isFinite(n)) return 100
  return Math.min(100, Math.max(MIN_MEDIA_WIDTH, Math.round(n)))
}
/** Блок медіа чи заготовка — рядок, який не є текстом */
const isMediaRow = (n: Node | null | undefined) => {
  const b = (n as HTMLElement | null)?.dataset?.block
  return b === 'media' || b === 'media-pending'
}

export interface MediaBlockInit {
  /** Ширина у %, 25–100; за замовчуванням 100 */
  width?: number
  caption?: string
  align?: Align
}

/** Блок медіа: рядок верхнього рівня з фото чи відео, двома ручками ширини й підписом */
export function makeMediaBlock(box: HTMLElement, opts: MediaBlockInit = {}) {
  const width = clampMediaWidth(opts.width ?? 100)
  const block = document.createElement('div')
  block.dataset.block = 'media'
  block.contentEditable = 'false'
  if (width < 100) block.dataset.width = String(width)
  if (opts.align === 'center' || opts.align === 'right') block.style.textAlign = opts.align
  // У блоці розмір і обтікання не потрібні: ширина — у відсотках
  box.removeAttribute('data-size')
  box.removeAttribute('data-wrap')
  box.style.width = `${width}%`
  const handle = (side: 'left' | 'right') => {
    const h = document.createElement('span')
    h.className = 'note-media-resize'
    h.dataset.side = side
    h.contentEditable = 'false'
    return h
  }
  const caption = document.createElement('div')
  caption.className = 'note-caption'
  caption.contentEditable = 'true'
  caption.dataset.placeholder = 'Підпис'
  if (opts.caption) caption.textContent = opts.caption
  block.append(handle('left'), box, handle('right'), caption)
  return block
}

/** Окрема ручка лишається доступною навіть коли всередині відео вже працює iframe. */
function mediaDragHandle() {
  return '<button type="button" class="note-media-drag" draggable="true" aria-label="Перемістити медіа" title="Перетягніть, щоб перемістити · Alt+↑ / Alt+↓"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="5" r="1.5"/><circle cx="15" cy="5" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="19" r="1.5"/><circle cx="15" cy="19" r="1.5"/></svg></button>'
}

/**
 * Фото всередині тексту, як у Word: розмір (третина / половина / уся ширина) і обтікання.
 * У HTML зберігаємо лише id файлу — саме зображення підставляється з бази при показі.
 */
export function makeImage(id: string, size: ImgSize = 'm', wrap: ImgWrap = 'left') {
  const box = document.createElement('span')
  box.className = 'note-img'
  box.contentEditable = 'false'
  box.dataset.file = id
  box.dataset.size = size
  box.dataset.wrap = wrap
  box.draggable = true
  box.innerHTML = '<img alt="" draggable="false">' + mediaDragHandle()
  return box
}

/** HTML для збереження: без вбудованих зображень і плеєрів (лише посилання на файли й відео) */
export function serialize(editor: HTMLElement) {
  const copy = editor.cloneNode(true) as HTMLElement
  copy.querySelectorAll('.note-media-drag').forEach((handle) => handle.remove())
  copy.querySelectorAll<HTMLElement>('.note-img').forEach((box) => {
    box.removeAttribute('draggable')
    box.classList.remove('is-moving', 'is-playing')
  })
  copy.querySelectorAll('.note-video').forEach((v) => (v.innerHTML = ''))
  copy.querySelectorAll('.note-img img').forEach((img) => img.removeAttribute('src'))
  // Блоки медіа: заготовки й ручки не зберігаємо; ширину, редагованість і вигляд відновлює sanitize
  copy.querySelectorAll('[data-block="media-pending"], .note-media-resize').forEach((n) => n.remove())
  copy.querySelectorAll<HTMLElement>('[data-block="media"]').forEach((block) => {
    block.removeAttribute('contenteditable')
    // Класи блоку — лише стани редактора (виділено, підпис, ширина): не зберігаємо
    block.removeAttribute('class')
    block.querySelectorAll<HTMLElement>('.note-img').forEach((m) => {
      m.className = m.classList.contains('note-video') ? 'note-img note-video' : 'note-img'
      m.removeAttribute('contenteditable')
      m.removeAttribute('style')
      m.innerHTML = ''
    })
    block.querySelectorAll<HTMLElement>('.note-caption').forEach((c) => {
      if (!c.textContent?.trim()) return void c.remove()
      c.removeAttribute('contenteditable')
      c.removeAttribute('data-placeholder')
    })
  })
  return copy.innerHTML
}

/* ───────── Відео за посиланням ───────── */

export interface VideoInfo {
  label: string
  /** Адреса вбудованого плеєра; host — домен сторінки (його вимагає Twitch) */
  embed: (host: string) => string
  thumb?: string
  /** Пряме посилання на файл — грає звичайний <video> */
  file?: boolean
  /** Плеєр не вбудовується в застосунок (Twitch) — відкривається окремим вікном */
  window?: boolean
  /** Плеєр не працює в Electron узагалі (Vimeo) — у застосунку відкривається в браузері */
  browser?: boolean
}

const inApp = () => location.protocol === 'app:' && !!window.kast
/** У застосунку (app://) Twitch грає окремим вікном; у браузері — як усі, в тексті */
export const inOwnWindow = (info: VideoInfo) => !!info.window && inApp()
/** У застосунку Vimeo відкривається у звичайному браузері (свій плеєр він Electron не віддає) */
export const inBrowser = (info: VideoInfo) => !!info.browser && inApp()

/** YouTube (зокрема Shorts і live), Vimeo, Twitch (канал, запис, кліп) і прямі .mp4/.webm/.mov */
export function parseVideo(raw: string): VideoInfo | null {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return null
  }
  const host = u.hostname.replace(/^(www\.|m\.)/, '')
  const path = u.pathname.split('/').filter(Boolean)
  const yt = (id: string | null | undefined): VideoInfo | null =>
    id && /^[\w-]{11}$/.test(id)
      ? {
          label: 'YouTube',
          thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          embed: () => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`,
        }
      : null
  if (host === 'youtu.be') return yt(path[0])
  if (host === 'youtube.com' || host === 'music.youtube.com') {
    if (path[0] === 'watch') return yt(u.searchParams.get('v'))
    if (['shorts', 'embed', 'live', 'v'].includes(path[0])) return yt(path[1])
    return null
  }
  if (host === 'vimeo.com' && /^\d+$/.test(path[0] ?? '')) {
    const id = path[0]
    return { label: 'Vimeo', browser: true, embed: () => `https://player.vimeo.com/video/${id}?autoplay=1` }
  }
  if (host === 'clips.twitch.tv' && path[0]) {
    const clip = path[0]
    return { label: 'Twitch', window: true, embed: (h) => `https://clips.twitch.tv/embed?clip=${clip}&parent=${h}&autoplay=true` }
  }
  if (host === 'twitch.tv' && path[0]) {
    if (path[0] === 'videos' && /^\d+$/.test(path[1] ?? '')) {
      const id = path[1]
      return { label: 'Twitch', window: true, embed: (h) => `https://player.twitch.tv/?video=${id}&parent=${h}&autoplay=true` }
    }
    if (path[1] === 'clip' && path[2]) {
      const clip = path[2]
      return { label: 'Twitch', window: true, embed: (h) => `https://clips.twitch.tv/embed?clip=${clip}&parent=${h}&autoplay=true` }
    }
    if (path.length === 1 && /^\w+$/.test(path[0])) {
      const channel = path[0]
      return { label: 'Twitch', window: true, embed: (h) => `https://player.twitch.tv/?channel=${channel}&parent=${h}&autoplay=true` }
    }
    return null
  }
  if (/^https:$/.test(u.protocol) && /\.(mp4|webm|mov|m4v)$/i.test(u.pathname)) return { label: 'Відео', file: true, embed: () => raw }
  return null
}

const PLAY_ICON =
  '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14z"/></svg>'

/** Обкладинка відео: картинка (якщо є), назва сервісу й кругла кнопка ▶ */
export function videoCover(box: HTMLElement) {
  // Відео з диска: без зовнішньої картинки, справжній плеєр підставляє редактор
  const local = !!box.dataset.local
  const info = local ? null : parseVideo(box.dataset.url ?? '')
  if (!local && !info) return
  const label = info ? info.label : 'Відео'
  box.innerHTML = `<span class="note-video-frame">${info?.thumb ? `<img src="${info.thumb}" alt="" draggable="false">` : ''}<span class="note-video-badge">${esc(label)}</span><span class="note-video-play">${PLAY_ICON}</span></span>` + mediaDragHandle()
}

/**
 * Відео в тексті виглядає як фото: ті самі розміри, обтікання й вирівнювання,
 * але з обкладинкою і кнопкою ▶. Зберігаємо лише посилання.
 */
export function makeVideo(url: string, size: ImgSize = 'm', wrap: ImgWrap = 'left') {
  const box = document.createElement('span')
  box.className = 'note-img note-video'
  box.contentEditable = 'false'
  box.dataset.url = url
  box.dataset.size = size
  box.dataset.wrap = wrap
  box.draggable = true
  videoCover(box)
  return box
}

/** Відео з диска (лише на цьому пристрої): у HTML — тільки id запису в db.videos */
export function makeLocalVideo(id: string): HTMLElement {
  const box = document.createElement('span')
  box.className = 'note-img note-video'
  box.contentEditable = 'false'
  box.dataset.local = id
  box.draggable = true
  videoCover(box)
  return box
}

/** Чип «кнопка копіювання»: текст + кругла кнопка копіювання */
export function makeChip(text: string) {
  const chip = document.createElement('span')
  chip.className = 'note-chip'
  chip.contentEditable = 'false'
  chip.innerHTML = `<span class="note-chip-text">${esc(text)}</span><button type="button" class="note-chip-copy" tabindex="-1" aria-label="Копіювати">${COPY_ICON}</button>`
  return chip
}
export const chipText = (chip: Element) =>
  (chip as HTMLElement).dataset?.url ?? chip.querySelector('.note-chip-text')?.textContent ?? ''

export function textToHtml(text: string) {
  if (!text) return '<div><br></div>'
  return text
    .split('\n')
    .map((l) => `<div>${l ? esc(l) : '<br>'}</div>`)
    .join('')
}

/** Спан зі стилем тексту: лише дозволені властивості (кольори — з палітри) */
function styledSpan(el: HTMLElement) {
  const span = document.createElement('span')
  for (const p of STYLE_PROPS) {
    const v = el.style.getPropertyValue(p)
    if (v && (!COLOR_PROPS.includes(p) || PALETTE_RE.test(v))) span.style.setProperty(p, v)
  }
  return span
}

/** Підпис медіа: лише текст, <br> і <span style>; решту розмітки розгортаємо в текст */
function cleanInline(from: Node, to: Node) {
  from.childNodes.forEach((n) => {
    if (n.nodeType === Node.TEXT_NODE) return void to.appendChild(document.createTextNode(n.textContent ?? ''))
    if (n.nodeType !== Node.ELEMENT_NODE) return
    const el = n as HTMLElement
    if (el.tagName === 'BR') return void to.appendChild(document.createElement('br'))
    if (el.tagName === 'SPAN' && el.getAttribute('style')) {
      const span = styledSpan(el)
      cleanInline(el, span)
      return void to.appendChild(span)
    }
    cleanInline(el, to)
  })
}

/** Блок медіа зі збереженого HTML; без валідного фото чи відео всередині — null */
function cleanMediaBlock(el: HTMLElement): HTMLElement | null {
  const m = el.querySelector<HTMLElement>('.note-img')
  if (!m) return null
  let box: HTMLElement
  if (m.classList.contains('note-video')) {
    const { local = '', url = '' } = m.dataset
    if (local) {
      if (!FILE_ID.test(local)) return null
      box = makeLocalVideo(local)
    } else if (parseVideo(url)) box = makeVideo(url)
    else return null
  } else {
    const { file = '' } = m.dataset
    if (!FILE_ID.test(file)) return null
    box = makeImage(file)
  }
  const raw = el.dataset.width
  const align = ALIGNS.includes(el.style.textAlign as Align) ? (el.style.textAlign as Align) : undefined
  const block = makeMediaBlock(box, { width: raw === undefined || !raw.trim() ? 100 : Number(raw), align })
  const caption = el.querySelector('.note-caption')
  if (caption) cleanInline(caption, block.querySelector('.note-caption')!)
  return block
}

/** Лишаємо тільки свою розмітку: рядки, стилі шрифту й чипи (дані можуть прийти із синхронізації) */
export function sanitize(html: string) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html')
  const out = document.createElement('div')
  const walk = (from: Node, to: Node) => {
    from.childNodes.forEach((n) => {
      if (n.nodeType === Node.TEXT_NODE) return void to.appendChild(document.createTextNode(n.textContent ?? ''))
      if (n.nodeType !== Node.ELEMENT_NODE) return
      const el = n as HTMLElement
      if (el.tagName === 'BR') return void to.appendChild(document.createElement('br'))
      if (el.classList.contains('note-video')) {
        const { url = '', size = 'm', wrap = 'left' } = el.dataset
        if (parseVideo(url))
          to.appendChild(makeVideo(url, SIZES.includes(size as ImgSize) ? (size as ImgSize) : 'm', WRAPS.includes(wrap as ImgWrap) ? (wrap as ImgWrap) : 'left'))
        return
      }
      if (el.classList.contains('note-img')) {
        const { file = '', size = 'm', wrap = 'left' } = el.dataset
        if (FILE_ID.test(file))
          to.appendChild(makeImage(file, SIZES.includes(size as ImgSize) ? (size as ImgSize) : 'm', WRAPS.includes(wrap as ImgWrap) ? (wrap as ImgWrap) : 'left'))
        return
      }
      if (el.classList.contains('note-link')) {
        const url = el.dataset.url ?? ''
        return void to.appendChild(URL_RE.test(url) ? makeLinkChip(url) : document.createTextNode(url))
      }
      if (el.classList.contains('note-chip')) return void to.appendChild(makeChip(el.querySelector('.note-chip-text')?.textContent ?? el.textContent ?? ''))
      if (el.tagName === 'DIV' && el.dataset.block === 'media-pending') return
      if (el.tagName === 'DIV' && el.dataset.block === 'media') {
        const block = to === out ? cleanMediaBlock(el) : null
        if (block) to.appendChild(block)
        return
      }
      if (el.tagName === 'DIV') {
        const div = document.createElement('div')
        if (el.dataset.list === 'ol' || el.dataset.list === 'ul') div.dataset.list = el.dataset.list
        if (div.dataset.list === 'ol' && LEVELS.includes(el.dataset.level ?? '')) div.dataset.level = el.dataset.level
        // Тип блока (як у Notion): лише відомі значення; роздільник — порожній і нередагований
        const kind = el.dataset.block ?? ''
        if (!div.dataset.list && BLOCKS.includes(kind)) {
          div.dataset.block = kind
          if (kind === 'todo' && el.dataset.checked === '1') div.dataset.checked = '1'
          if (kind === 'divider') {
            div.contentEditable = 'false'
            return void to.appendChild(div)
          }
        }
        // Вирівнювання рядка: лише по центру чи праворуч (ліворуч — типове)
        if (ALIGNS.includes(el.style.textAlign as Align)) div.style.textAlign = el.style.textAlign
        walk(el, div)
        return void to.appendChild(div)
      }
      if (el.tagName === 'SPAN' && el.getAttribute('style')) {
        const span = styledSpan(el)
        walk(el, span)
        return void to.appendChild(span)
      }
      walk(el, to)
    })
  }
  walk(doc.body, out)
  migrateTypedNumbers(out)
  return out.innerHTML || '<div><br></div>'
}

/**
 * Старі нотатки (до справжньої нумерації) мали номер прямо в тексті: «1. …», «2. …».
 * Перетворюємо лише послідовність від 1 щонайменше з двох рядків і лише в нотатці без нумерації взагалі:
 * рядок «2024. Рік підсумків» чи одиночне «1) варіант» лишаються такими, як їх набрали.
 */
function migrateTypedNumbers(root: HTMLElement) {
  if (root.querySelector('[data-list]')) return
  let run: HTMLElement[] = []
  const finish = () => {
    if (run.length >= 2) for (const div of run) if (stripNumber(div)) div.dataset.list = 'ol'
    run = []
  }
  for (const node of Array.from(root.children) as HTMLElement[]) {
    const n = node.tagName === 'DIV' && !isMediaRow(node) ? Number((node.textContent ?? '').match(/^(\d+)[.)]\s/)?.[1]) : NaN
    if (n === run.length + 1) run.push(node)
    else {
      finish()
      if (n === 1) run.push(node)
    }
  }
  finish()
}

/** Рядок (блок) верхнього рівня, у якому лежить вузол; голий текст угорі загортаємо в <div> */
export function blockOf(editor: HTMLElement, node: Node | null): HTMLElement | null {
  let n: Node | null = node
  if (n === editor) n = editor.childNodes[Math.min(editor.childNodes.length - 1, 0)] ?? null
  while (n && n.parentNode !== editor) n = n.parentNode
  if (!n) return null
  if (n.nodeType === Node.ELEMENT_NODE && (n as HTMLElement).tagName === 'DIV') return n as HTMLElement
  const div = document.createElement('div')
  editor.insertBefore(div, n)
  div.appendChild(n)
  return div
}

export function blocksIn(editor: HTMLElement, range: Range) {
  if (range.collapsed) {
    const node = range.startContainer === editor ? editor.childNodes[range.startOffset] ?? editor.lastChild : range.startContainer
    const one = blockOf(editor, node)
    return one ? [one] : []
  }
  const all = Array.from(editor.children).filter((b) => range.intersectsNode(b) && !rangeIn(b, range).collapsed) as HTMLElement[]
  if (all.length) return all
  const one = blockOf(editor, range.startContainer)
  return one ? [one] : []
}

/** Номери малює CSS; якщо всі рядки вже в списку — прибрати нумерацію. */
export function toggleNumbering(rows: HTMLElement[]) {
  const blocks = rows.filter((b) => !isMediaRow(b))
  if (!blocks.length) return false
  const all = blocks.every((b) => b.dataset.list === 'ol')
  blocks.forEach((b) => {
    if (all) {
      b.removeAttribute('data-list')
      b.removeAttribute('data-level')
    } else {
      b.dataset.list = 'ol'
      b.removeAttribute('data-block')
      b.removeAttribute('data-checked')
    }
  })
  return !all
}

function stripNumber(block: HTMLElement) {
  const prefix = (block.textContent ?? '').match(NUMBER_PREFIX)?.[0]
  if (!prefix) return false
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  range.setStart(block, 0)
  let left = prefix.length
  while (walker.nextNode()) {
    const text = walker.currentNode as Text
    if (left > text.length) {
      left -= text.length
      continue
    }
    range.setEnd(text, left)
    // Текст чипа чи медіа не є набраним маркером списку.
    if (range.cloneContents().querySelector('.note-chip, .note-img')) return false
    range.deleteContents()
    if (!block.textContent && !block.querySelector('br, .note-chip, .note-img')) block.appendChild(document.createElement('br'))
    return true
  }
  return false
}

/** Частина рядка всередині виділення; межа на початку наступного рядка його не включає. */
function rangeIn(node: Node, range: Range) {
  const sub = document.createRange()
  sub.selectNodeContents(node)
  if (range.compareBoundaryPoints(Range.START_TO_START, sub) > 0) sub.setStart(range.startContainer, range.startOffset)
  if (range.compareBoundaryPoints(Range.END_TO_END, sub) < 0) sub.setEnd(range.endContainer, range.endOffset)
  // Початок текстового вузла і початок його спана — різні DOM-межі без видимого вмісту між ними.
  if (!sub.toString() && !sub.cloneContents().querySelector('br, .note-chip, .note-img')) sub.collapse(true)
  return sub
}

/** Обгортає частину кожного рядка з діапазону в <span> зі стилем; повертає нове виділення */
export const applyStyle = (editor: HTMLElement, range: Range, prop: StyleProp, value: string) => applyStyles(editor, range, { [prop]: value })

/** Кілька властивостей за раз (пензлик формату); порожнє значення — прибрати властивість */
export function applyStyles(editor: HTMLElement, range: Range, styles: Styles) {
  const props = Object.keys(styles) as StyleProp[]
  const set = (s: HTMLElement) => props.forEach((p) => (styles[p] ? s.style.setProperty(p, styles[p]!) : s.style.removeProperty(p)))
  const strip = (root: ParentNode) =>
    root.querySelectorAll<HTMLSpanElement>('span[style]').forEach((s) => {
      props.forEach((p) => s.style.removeProperty(p))
      if (!s.getAttribute('style')) s.replaceWith(...Array.from(s.childNodes))
    })
  // Спан без жодного стилю зайвий: розгортаємо, а межі виділення ставимо по його вмісту
  const bounds: [Node, Node][] = []
  const keep = (span: HTMLSpanElement) => {
    if (span.getAttribute('style')) return void bounds.push([span, span])
    const kids = Array.from(span.childNodes)
    if (!kids.length) return void span.remove()
    span.replaceWith(...kids)
    bounds.push([kids[0], kids[kids.length - 1]])
  }
  for (const row of blocksIn(editor, range)) {
    // У блоці медіа стилізується лише підпис
    const block = isMediaRow(row) ? row.querySelector<HTMLElement>('.note-caption') : row
    if (!block) continue
    const sub = document.createRange()
    sub.selectNodeContents(block)
    if (block.contains(range.startContainer) || block === range.startContainer) sub.setStart(range.startContainer, range.startOffset)
    if (block.contains(range.endContainer) || block === range.endContainer) sub.setEnd(range.endContainer, range.endOffset)
    if (sub.collapsed || !sub.toString()) continue
    // Виділення вже точно збігається з одним стилізованим спаном — міняємо його, а не вкладаємо новий
    const own = ownSpan(sub, block)
    if (own) {
      set(own)
      strip(own)
      keep(own)
      continue
    }
    const frag = sub.extractContents()
    // Вкладені спани з тими самими властивостями більше не потрібні
    strip(frag)
    const span = document.createElement('span')
    set(span)
    span.appendChild(frag)
    sub.insertNode(span)
    keep(span)
  }
  if (!bounds.length) return range
  const next = document.createRange()
  const [a] = bounds[0]
  const [, b] = bounds[bounds.length - 1]
  if (a === b && a.nodeType === Node.ELEMENT_NODE) next.selectNodeContents(a)
  else {
    next.setStartBefore(a)
    next.setEndAfter(b)
  }
  return next
}

/**
 * Перша буква виділення. Виділення мишкою часто починається в кінці попереднього вузла
 * (пробіл перед словом) — тоді стиль треба брати не звідти, а з першого видимого символу.
 */
function firstText(range: Range): Node {
  const start = range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer.childNodes[range.startOffset] ?? range.startContainer : range.startContainer
  if (range.collapsed) return start
  const root = range.commonAncestorContainer
  const walker = document.createTreeWalker(root.nodeType === Node.TEXT_NODE ? root.parentNode ?? root : root, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const t = walker.currentNode as Text
    if (!range.intersectsNode(t)) continue
    const from = t === range.startContainer ? range.startOffset : 0
    const to = t === range.endContainer ? range.endOffset : t.length
    if (t.data.slice(from, to).trim()) return t
  }
  return start
}

/** Стилі, записані в тексті на початку діапазону (не обчислені): для пензлика і позначок у меню */
export function ownStyles(editor: HTMLElement, range: Range): Record<StyleProp, string> {
  const out = Object.fromEntries(STYLE_PROPS.map((p) => [p, ''])) as Record<StyleProp, string>
  for (let n: Node | null = firstText(range); n && n !== editor; n = n.parentNode) {
    if (n.nodeType !== Node.ELEMENT_NODE || (n as HTMLElement).tagName !== 'SPAN') continue
    for (const p of STYLE_PROPS) out[p] ||= (n as HTMLElement).style.getPropertyValue(p)
  }
  return out
}

function ownSpan(range: Range, block: HTMLElement): HTMLSpanElement | null {
  const text = range.toString()
  let n: Node | null = range.commonAncestorContainer
  let found: HTMLSpanElement | null = null
  while (n && n !== block) {
    if (n.nodeType === Node.ELEMENT_NODE && (n as HTMLElement).tagName === 'SPAN' && (n as HTMLElement).getAttribute('style')) {
      if ((n as HTMLElement).textContent === text) found = n as HTMLSpanElement
      else break
    }
    n = n.parentNode
  }
  return found
}

/** Усі збіги тексту в нотатці (без урахування регістру); слово може бути розбите стилями на кілька вузлів */
export function findAll(editor: HTMLElement, query: string): Range[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const out: Range[] = []
  for (const block of Array.from(editor.children)) {
    const nodes: Text[] = []
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement?.closest('.note-chip, .note-img, [data-block="media-pending"]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    })
    while (walker.nextNode()) nodes.push(walker.currentNode as Text)
    const text = nodes.map((t) => t.data).join('').toLowerCase()
    // Початок кожного вузла в загальному рядку блоку
    const starts: number[] = []
    nodes.reduce((at, t) => (starts.push(at), at + t.length), 0)
    const at = (i: number, end: boolean): [Text, number] => {
      let k = nodes.length - 1
      while (k > 0 && (end ? starts[k] >= i : starts[k] > i)) k--
      return [nodes[k], i - starts[k]]
    }
    for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + q.length)) {
      const r = document.createRange()
      r.setStart(...at(i, false))
      r.setEnd(...at(i + q.length, true))
      out.push(r)
    }
  }
  return out
}

/** Простий текст нотатки: рядок на блок, чип — своїм текстом (innerText ламає рядки на чипах) */
export function plainText(editor: HTMLElement, range?: Range) {
  const textOf = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').replace(/\u00a0/g, ' ')
    if (node.nodeType === Node.DOCUMENT_FRAGMENT_NODE) return Array.from(node.childNodes).map(textOf).join('')
    if (node.nodeType !== Node.ELEMENT_NODE) return ''
    const el = node as HTMLElement
    if (el.classList.contains('note-chip') || el.classList.contains('note-video')) return chipText(el)
    if (el.tagName === 'BR') return ''
    return Array.from(el.childNodes).map(textOf).join('')
  }
  // Ті самі лічильники, що й у CSS: [1-й рівень, 2-й, 3-й]
  const count = [0, 0, 0]
  const lines: string[] = []
  for (const node of Array.from(editor.childNodes)) {
    const numbered = node instanceof HTMLElement && node.tagName === 'DIV' && node.dataset.list === 'ol'
    const level = numbered ? levelOf(node) : 0
    if (!numbered) count.fill(0)
    else {
      count[level - 1]++
      count.fill(0, level)
    }
    if (range && (!range.intersectsNode(node) || range.collapsed)) continue
    if (isMediaRow(node)) {
      // Блок медіа: посилання на відео (воно саме є змістом) і підпис; заготовка й фото без підпису рядка не дають
      const media = node as HTMLElement
      if (media.dataset.block === 'media') {
        const url = media.querySelector<HTMLElement>('.note-video')?.dataset.url
        if (url) lines.push(url)
        const caption = textOf(media.querySelector('.note-caption') ?? document.createDocumentFragment()).trim()
        if (caption) lines.push(caption)
      }
      continue
    }
    const sub = range ? rangeIn(node, range) : null
    if (sub?.collapsed) continue
    const text = textOf(sub ? sub.cloneContents() : node)
    // Маркери списку й чекбокса — і в копіюванні, і в пошуку
    const el = node instanceof HTMLElement ? node : null
    const mark = el?.dataset.list === 'ul' ? '• ' : el?.dataset.block === 'todo' ? (el.dataset.checked === '1' ? '☑ ' : '☐ ') : ''
    lines.push(numbered ? `${count.slice(0, level).join('.')}. ${text}` : mark + text)
  }
  return lines.join('\n').replace(/\s+$/, '')
}

/** Простий текст збереженої сторінки (без відкритого редактора) */
export function htmlToText(html: string) {
  const box = document.createElement('div')
  box.innerHTML = sanitize(html)
  return plainText(box)
}

/** Поточний стиль на початку виділення — для показу в меню */
export function styleAt(range: Range) {
  const node = firstText(range)
  const el = (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement) as HTMLElement | null
  if (!el) return { font: 'Inter', size: BASE_SIZE, weight: 500 }
  const cs = getComputedStyle(el)
  const family = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim()
  return {
    font: family === 'SF Pro Display' || family === 'Inter Variable' ? 'Inter' : family,
    size: Math.round(parseFloat(cs.fontSize)) || BASE_SIZE,
    weight: Number(cs.fontWeight) || 500,
  }
}

export const fontStack = (name: string) => (name === 'Inter' ? "'Inter Variable', 'Segoe UI', sans-serif" : `'${name}', 'Segoe UI', sans-serif`)
