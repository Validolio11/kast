import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { liveQuery } from 'dexie'
import { cn, ContextMenu, Icon, useToast, type MenuAction } from '@/design-system'
import { SENT_MARK, TASK_LINE } from '@/data/notes'
import { db, type FileRec } from '@/data/db'
import { addImages, downloadImage } from '@/data/files'
import { addVideos, videoUrl } from '@/data/videos'
import { VideoViewer, Viewer } from './Attachments'
import {
  backspaceIntoMedia,
  ensureTrailingLine,
  fillPending,
  insertMedia as placeMedia,
  isMediaBlock,
  lineAfter,
  makePending,
  mediaBefore,
  setMediaWidth,
  toMediaBlock,
  videoLinkTarget,
} from './mediaBlocks'
import { adjacentMediaPoint, MEDIA_DRAG_TYPE, mediaDropPoint, moveMedia, type MediaDropPoint } from './mediaMove'
import './noteMedia.css'
import './noteLists.css'
import './noteBlocks.css'
import { SlashMenu } from './SlashMenu'
import { clearKind, hasContent, keepLine, kindOf, matchBlocks, setBlock, textRange, type BlockItem, type BlockKind } from './noteBlocks'
import {
  alignBlocks,
  alignOf,
  applyStyle,
  applyStyles,
  BASE_SIZE,
  blockOf,
  blocksIn,
  chipText,
  findAll,
  FONTS,
  fontStack,
  MARKS,
  ownStyles,
  makeChip,
  makeImage,
  makeLinkChip,
  inBrowser,
  inOwnWindow,
  makeLocalVideo,
  makeVideo,
  levelOf,
  maxLevel,
  normalizeLevels,
  parseVideo,
  plainText,
  sanitize,
  serialize,
  setLevel,
  styleAt,
  TEXT_COLORS,
  toggleNumbering,
  URL_RE,
  videoCover,
  WEIGHTS,
  type Align,
  type StyleProp,
  type Styles,
} from './richText'

export interface RichNoteHandle {
  /** Перетворити рядок під курсором на задачу */
  convertCurrent(): void
  focusStart(): void
  /** Вставити фото туди, де курсор (або в кінець) */
  insertImages(files: File[]): void
  /** Вставити фото й відео туди, де курсор (або в кінець) — окремими блоками */
  insertMedia(files: File[]): void
  /** Дописати рядки в кінець (те, що додали ззовні, поки нотатка відкрита) */
  appendHtml(html: string): void
}

interface MenuState {
  x: number
  y: number
  range: Range | null
  chip: HTMLElement | null
  img?: HTMLElement | null
  keyboard?: boolean
}

/**
 * Редактор нотатки з контекстним меню Karkas: шрифт, розмір, товщина,
 * нумерація, копіювати, вставити, «кнопка копіювання», видалити.
 */
/** Підсвітка діапазонів без зміни тексту (CSS Highlight API): справжнє виділення в браузері лише одне */
function highlight(name: string, ranges: Range[]) {
  const reg = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights
  const H = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight
  if (!reg || !H) return
  if (ranges.length) reg.set(name, new H(...ranges))
  else reg.delete(name)
}

export const RichNote = forwardRef<RichNoteHandle, {
  html: string
  placeholder: string
  onChange: (html: string, text: string) => void
  onLineToTask: (title: string) => Promise<void>
  /** Редагування заблоковане: лише читати, виділяти й копіювати */
  readOnly?: boolean
  /** Куди прикріплювати фото (id нотатки чи задачі); без нього фото вставити не можна */
  imageOwner?: string
}>(function RichNote({ html, placeholder, onChange, onLineToTask, readOnly, imageOwner }, ref) {
  const editor = useRef<HTMLDivElement>(null)
  /** Шматки, додані з Ctrl: стиль із меню застосовується до всіх разом */
  const extra = useRef<Range[]>([])
  const paintExtra = () => highlight('kast-multi', extra.current)
  /** Пензлик формату: стилі, які переносимо на наступне виділення (до Esc чи «Готово») */
  const [painter, setPainter] = useState<Styles | null>(null)
  /** Пошук у нотатці (Ctrl+F): null — закритий */
  const [find, setFind] = useState<string | null>(null)
  const [hit, setHit] = useState({ i: 0, n: 0 })
  const found = useRef<Range[]>([])
  const findInput = useRef<HTMLInputElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  /** Меню «/»: де показати, що набрано після «/», вибраний пункт; turn — «Перетворити на» з ручки рядка */
  const [slash, setSlash] = useState<{ x: number; y: number; query: string; index: number; turn?: HTMLElement } | null>(null)
  /** Esc закрив меню — не відкривати знову, доки «/» не наберуть наново */
  const slashOff = useRef(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const [hover, setHover] = useState<{ block: HTMLElement; top: number } | null>(null)
  const [drop, setDrop] = useState<number | null>(null)
  const drag = useRef<{ block: HTMLElement; startY: number; moved: boolean; target: HTMLElement | null } | null>(null)
  const clearExtra = () => {
    if (!extra.current.length) return
    extra.current = []
    paintExtra()
  }
  const lastHtml = useRef<string | null>(null)
  const lastRange = useRef<Range | null>(null)
  const [empty, setEmpty] = useState(false)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [viewer, setViewer] = useState<{ files: FileRec[]; index: number } | null>(null)
  const [video, setVideo] = useState<string | null>(null)
  const mediaDrag = useRef<HTMLElement | null>(null)
  const [mediaMoving, setMediaMoving] = useState(false)
  const [dropMarker, setDropMarker] = useState<MediaDropPoint['marker'] | null>(null)
  const suppressMediaClickUntil = useRef(0)
  const toast = useToast()

  const el = () => editor.current!
  const isEmpty = (e: HTMLElement) => !plainText(e).trim() && !e.querySelector('.note-chip, .note-img')

  /** Підставити зображення у фото, яких ще не видно (після завантаження або коли файл приїхав із синхронізації) */
  const hydrate = useCallback(async () => {
    const e = editor.current
    if (!e) return
    for (const img of Array.from(e.querySelectorAll<HTMLImageElement>('.note-img[data-file] img:not([src])'))) {
      const id = (img.parentElement as HTMLElement).dataset.file!
      const file = await db.files.get(id)
      if (file && !file.deleted) img.src = file.data
    }
    // Відео з диска лежать лише на цьому пристрої: якщо файлу немає — кажемо про це замість кнопки ▶
    for (const v of Array.from(e.querySelectorAll<HTMLElement>('.note-video[data-local]:not(.is-missing)'))) {
      // Лише чи є запис: сам Blob (до 500 МБ) підвантажуємо, коли вмикають відтворення
      const has = !!(await db.videos.get(v.dataset.local!))
      const frame = v.querySelector('.note-video-frame')
      if (has || !frame || !v.isConnected) continue
      v.classList.add('is-missing')
      if (!frame.querySelector('.note-video-missing')) {
        const note = document.createElement('span')
        note.className = 'note-video-missing'
        note.textContent = 'Відео на іншому пристрої'
        frame.appendChild(note)
      }
    }
  }, [])

  /** Підписи редагуються лише в незаблокованій нотатці */
  const syncCaptions = useCallback(() => {
    editor.current?.querySelectorAll<HTMLElement>('.note-caption').forEach((c) => (c.contentEditable = readOnly ? 'false' : 'true'))
  }, [readOnly])
  useEffect(() => {
    syncCaptions()
    if (!readOnly && editor.current) ensureTrailingLine(editor.current)
  }, [readOnly, syncCaptions])

  const emit = useCallback(() => {
    const e = editor.current
    if (!e) return
    if (!e.firstChild || e.innerHTML === '<br>') e.innerHTML = '<div><br></div>'
    if (!readOnly && !e.querySelector('[data-block="media"].is-selected')) ensureTrailingLine(e)
    normalizeLevels(e)
    // Фокус і blur без змін не зберігаємо — інакше нотатка «оновлюється» і стрибає вгору списку
    const out = serialize(e)
    if (out === lastHtml.current) return
    setEmpty(isEmpty(e))
    lastHtml.current = out
    onChange(out, plainText(e))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onChange, readOnly])

  // Зовнішні зміни (синхронізація, швидкий запис) підхоплюємо, якщо ви зараз не друкуєте
  useLayoutEffect(() => {
    const e = editor.current
    if (!e || html === lastHtml.current) return
    if (lastHtml.current !== null && document.activeElement === e) return
    e.innerHTML = sanitize(html)
    if (!readOnly) ensureTrailingLine(e)
    syncCaptions()
    lastHtml.current = serialize(e)
    setEmpty(isEmpty(e))
    hydrate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, hydrate])

  // Файли нотатки змінилися (додали, приїхали з іншого ПК) — показуємо зображення
  useEffect(() => {
    if (!imageOwner) return
    const sub = liveQuery(() => db.files.where('owner').equals(imageOwner).count()).subscribe(() => hydrate())
    return () => sub.unsubscribe()
  }, [imageOwner, hydrate])

  // Запам'ятовуємо місце курсора, щоб кнопка «Додати фото» вставляла саме туди
  useEffect(() => {
    const onSel = () => {
      const sel = getSelection()
      if (sel?.rangeCount && editor.current?.contains(sel.getRangeAt(0).startContainer)) lastRange.current = sel.getRangeAt(0).cloneRange()
      // Курсор не живе в самому блоці медіа (поза підписом): переносимо його в рядок під ним
      const root = editor.current
      if (!root || readOnly || !sel?.isCollapsed || !sel.rangeCount) return
      const at = sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement
      const block = at?.closest<HTMLElement>('[data-block="media"]')
      if (!block || !root.contains(block) || at!.closest('.note-caption')) return
      const r = document.createRange()
      r.setStart(lineAfter(root, block), 0)
      r.collapse(true)
      sel.removeAllRanges()
      sel.addRange(r)
    }
    document.addEventListener('selectionchange', onSel)
    return () => document.removeEventListener('selectionchange', onSel)
  }, [readOnly])

  /** Файли → блоки медіа (фото й відео) у порядку вибору; відхилені й збої — одним сповіщенням із причиною */
  const makeBoxes = async (files: File[]) => {
    const boxes: HTMLElement[] = []
    const why = new Set<string>()
    for (const file of files) {
      try {
        if (file.type.startsWith('image/')) {
          const [id] = await addImages(imageOwner!, [file])
          if (id) boxes.push(makeImage(id))
          else why.add('Фото: підтримуються PNG, JPG, WebP, GIF')
        } else if (file.type.startsWith('video/')) {
          const { ids, rejected } = await addVideos(imageOwner!, [file])
          ids.forEach((id) => boxes.push(makeLocalVideo(id)))
          rejected.forEach((r) => why.add(r))
        } else why.add('Підтримуються фото й відео')
      } catch (err) {
        why.add(err instanceof Error && err.name === 'QuotaExceededError' ? 'Не вистачає місця на пристрої' : 'Файл не вдалося зберегти')
      }
    }
    if (why.size) toast({ kind: 'error', title: boxes.length ? 'Не все вдалося додати' : 'Не вдалося додати', text: Array.from(why).join('. ') })
    return boxes
  }
  /** Після вставки: курсор під медіа, підставити зображення, зберегти */
  const afterInsert = async (range: Range) => {
    el().focus()
    select(range)
    syncCaptions()
    await hydrate()
    emit()
  }

  /** Фото й відео — окремими блоками туди, де курсор (або в кінець): під ними можна писати */
  const insertMedia = async (files: File[], at?: Range | null) => {
    if (!imageOwner || readOnly) return
    const boxes = await makeBoxes(files)
    if (!editor.current?.isConnected || !boxes.length) return
    let range = at ?? lastRange.current
    if (!range || !el().contains(range.startContainer)) {
      range = document.createRange()
      range.selectNodeContents(el())
      range.collapse(false)
    }
    await afterInsert(placeMedia(el(), range, boxes))
  }

  /** Відео грає прямо в тексті; кнопка в куті розгортає великий плеєр */
  const playInline = async (box: HTMLElement) => {
    // Відео з диска: звичайний плеєр без «Розгорнути» (розгорнутий плеєр приймає лише посилання)
    if (box.dataset.local) {
      const frame = box.querySelector('.note-video-frame')
      if (!frame || box.classList.contains('is-missing')) return
      const src = await videoUrl(box.dataset.local)
      if (!src) return void hydrate()
      frame.innerHTML = `<video src="${src}" controls autoplay playsinline></video>`
      box.classList.add('is-playing')
      return
    }
    const info = parseVideo(box.dataset.url ?? '')
    const frame = box.querySelector('.note-video-frame')
    if (!info || !frame) return
    // Twitch у застосунку — окремим вікном (вбудовувати в app:// він не дозволяє), Vimeo — у браузері
    if (inOwnWindow(info)) return window.kast.video.window(info.embed('player.twitch.tv'))
    if (inBrowser(info)) return void window.open(box.dataset.url, '_blank')
    const player = info.file
      ? `<video src="${encodeURI(box.dataset.url!)}" controls autoplay playsinline></video>`
      : `<iframe src="${info.embed(location.hostname || 'localhost')}" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`
    frame.innerHTML = `${player}<button type="button" class="note-video-expand" aria-label="Розгорнути плеєр" title="Розгорнути"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/></svg></button>`
    box.classList.add('is-playing')
  }
  /** Великий плеєр поверх усього; вбудований у тексті зупиняємо, щоб не грали двоє */
  const expandVideo = (box: HTMLElement) => {
    if (box.dataset.local) return
    box.classList.remove('is-playing')
    videoCover(box)
    const info = parseVideo(box.dataset.url ?? '')
    if (info && inOwnWindow(info)) return window.kast.video.window(info.embed('player.twitch.tv'))
    if (info && inBrowser(info)) return void window.open(box.dataset.url, '_blank')
    setVideo(box.dataset.url ?? null)
  }

  /** Перегляд усіх фото нотатки в порядку тексту, починаючи з клікнутого */
  const openViewer = async (box: HTMLElement) => {
    const boxes = Array.from(el().querySelectorAll<HTMLElement>('.note-img[data-file]'))
    const files = (await Promise.all(boxes.map((b) => db.files.get(b.dataset.file!)))).filter((f): f is FileRec => !!f && !f.deleted)
    const index = Math.max(0, files.findIndex((f) => f.id === box.dataset.file))
    if (files.length) setViewer({ files, index })
  }

  const select = (range: Range) => {
    const sel = getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
  }
  const snapshot = () => el().innerHTML

  /** Знайти й підсвітити збіги; i — котрий із них поточний (по колу) */
  const runFind = (q: string, i = 0, reveal = true) => {
    found.current = findAll(el(), q)
    const n = found.current.length
    const k = n ? ((i % n) + n) % n : 0
    setHit({ i: k, n })
    highlight('kast-find', found.current)
    highlight('kast-find-now', n ? [found.current[k]] : [])
    if (n && reveal) revealRange(found.current[k])
  }
  /** Прокрутити так, щоб збіг було видно (спершу текст нотатки, потім сторінку) */
  const revealRange = (range: Range) => {
    const box = range.getBoundingClientRect()
    const s = scroller.current
    if (s) {
      const view = s.getBoundingClientRect()
      if (box.top < view.top || box.bottom > view.bottom) s.scrollTop += box.top - view.top - view.height / 3
    }
    const after = range.getBoundingClientRect()
    if (after.top < 0 || after.bottom > innerHeight) range.startContainer.parentElement?.scrollIntoView({ block: 'center' })
  }
  const openFind = () => {
    const sel = getSelection()
    const picked = sel?.rangeCount && el().contains(sel.anchorNode) ? sel.toString().trim() : ''
    const q = picked && !picked.includes('\n') && picked.length <= 60 ? picked : find ?? ''
    setFind(q)
    runFind(q, 0)
    requestAnimationFrame(() => findInput.current?.select())
  }
  /** Закрити пошук; з Esc — виділити поточний збіг, щоб одразу його правити */
  const closeFind = (pick: boolean) => {
    const cur = found.current[hit.i]
    setFind(null)
    found.current = []
    highlight('kast-find', [])
    highlight('kast-find-now', [])
    if (pick && cur && !cur.collapsed && !readOnly) {
      el().focus()
      select(cur)
    }
  }

  // Ctrl+F (і в українській розкладці): відкриває пошук у тій нотатці, яку зараз видно
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.altKey || e.code !== 'KeyF') return
      const s = scroller.current
      if (!s) return
      const box = s.getBoundingClientRect()
      const y = (Math.max(box.top, 0) + Math.min(box.bottom, innerHeight)) / 2
      const top = document.elementFromPoint(box.left + box.width / 2, y)
      if (!top || !s.contains(top)) return
      e.preventDefault()
      openFind()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })
  useEffect(() => () => ['kast-multi', 'kast-find', 'kast-find-now'].forEach((name) => highlight(name, [])), [])

  /** Пензлик: застосувати збережений формат до щойно виділеного (і до шматків, доданих з Ctrl) */
  const paintSelection = () => {
    if (!painter) return
    const sel = getSelection()
    if (!sel?.rangeCount || sel.isCollapsed || !el().contains(sel.getRangeAt(0).commonAncestorContainer)) return
    const results = [...extra.current, sel.getRangeAt(0)].map((x) => applyStyles(el(), x, painter))
    clearExtra()
    select(results[results.length - 1])
    emit()
  }
  /** Після дії — коротке сповіщення; для змін тексту — зі «Скасувати» */
  /** quiet — рутинне форматування: без сповіщення (повторна дія або меню повертають як було) */
  const done = (title: string, before?: string, quiet = false) => {
    emit()
    const root = editor.current
    const after = root?.innerHTML
    if (quiet) return
    toast(
      before === undefined
        ? { kind: 'info', title }
        : {
            kind: 'info',
            title,
            action: {
              label: 'Скасувати',
              onClick: () => {
                if (!root || !root.isConnected) return
                if (root.innerHTML !== after) return toast({ kind: 'info', title: 'Нотатку вже змінено — скасувати не вийде' })
                root.innerHTML = before
                emit()
              },
            },
          },
    )
  }

  /* ───────── Рядок → задача ───────── */
  const convert = async (block: HTMLElement | null, addLine: boolean) => {
    if (!block || readOnly) return
    const raw = block.textContent ?? ''
    if (raw.startsWith(SENT_MARK)) return
    const title = raw.replace(TASK_LINE, '').replace(/^[-•*]\s+/, '').replace(/^\d+\.\s/, '').trim()
    if (!title) return
    await onLineToTask(title)
    block.removeAttribute('data-list')
    block.removeAttribute('data-level')
    block.textContent = SENT_MARK + title
    if (addLine) {
      const next = document.createElement('div')
      next.appendChild(document.createElement('br'))
      block.after(next)
      const r = document.createRange()
      r.setStart(next, 0)
      r.collapse(true)
      select(r)
    }
    emit()
    toast({ title: 'Задачу додано у Вхідні' })
  }

  const currentBlock = () => {
    const sel = getSelection()
    if (!sel?.anchorNode || !el().contains(sel.anchorNode)) return null
    const node = sel.anchorNode === el() ? el().childNodes[sel.anchorOffset] ?? el().lastChild : sel.anchorNode
    return blockOf(el(), node)
  }

  useImperativeHandle(ref, () => ({
    insertImages: (files) => void insertMedia(files),
    insertMedia: (files) => void insertMedia(files),
    appendHtml: (html) => {
      const e = editor.current
      if (!e) return
      const box = document.createElement('div')
      box.innerHTML = sanitize(html)
      e.append(...Array.from(box.childNodes))
      emit()
    },
    convertCurrent: () => convert(currentBlock(), false),
    focusStart: () => {
      el().focus()
      const r = document.createRange()
      r.setStart(el(), 0)
      r.collapse(true)
      select(r)
    },
  }))

  /** Блок відео з посилання, яке саме в рядку: рядок стає блоком, курсор — під ним */
  const linkToBlock = (line: HTMLElement, url: string) => {
    const r = document.createRange()
    r.selectNodeContents(line)
    r.collapse(false)
    select(placeMedia(el(), r, [makeVideo(url)]))
    emit()
  }

  /** Набране посилання стає чипом (чи блоком відео, якщо воно саме в рядку), щойно після нього ставлять пробіл чи Enter */
  const linkifyBeforeCaret = (addSpace: boolean): boolean | 'block' => {
    const sel = getSelection()
    if (!sel?.isCollapsed || sel.anchorNode?.nodeType !== Node.TEXT_NODE || !el().contains(sel.anchorNode)) return false
    const node = sel.anchorNode as Text
    if (node.parentElement?.closest('.note-caption, [data-block="media-pending"]')) return false
    const before = node.data.slice(0, sel.anchorOffset)
    const m = before.match(/(https?:\/\/[^\s<>"]+)$/i)
    if (!m) return false
    const line = blockOf(el(), node)
    const asBlock = !!line && !!parseVideo(m[1]) && videoLinkTarget(line, m[1]) === 'block'
    const r = document.createRange()
    r.setStart(node, sel.anchorOffset - m[1].length)
    r.setEnd(node, sel.anchorOffset)
    r.deleteContents()
    if (asBlock) {
      linkToBlock(line!, m[1])
      return 'block'
    }
    const chip = makeLinkChip(m[1])
    r.insertNode(chip)
    const tail = document.createTextNode(addSpace ? ' ' : '')
    chip.after(tail)
    const c = document.createRange()
    c.setStart(tail, tail.length)
    c.collapse(true)
    select(c)
    emit()
    return true
  }

  /* ───────── Блоки медіа: виділення, клавіші, підпис, заготовки ───────── */

  /** Рядок, у якому можна набирати текст (не медіа, не заготовка, не роздільник) */
  const isLine = (n: Element | null | undefined): n is HTMLElement =>
    !!n && n.tagName === 'DIV' && !['media', 'media-pending', 'divider'].includes((n as HTMLElement).dataset.block ?? '')
  const selectedMedia = () => editor.current?.querySelector<HTMLElement>('[data-block="media"].is-selected') ?? null
  /** Зняти виділення з блоку; рядок під медіа в кінці нотатки, який прибрали Backspace-ом, повертається */
  const deselect = () => {
    const had = selectedMedia()
    if (!had) return
    editor.current?.querySelectorAll('.is-selected').forEach((b) => b.classList.remove('is-selected'))
    emit()
  }
  /** Виділити блок (кільце); курсор — у рядок під ним, а якщо його немає — ніде, щоб він не повернувся сам */
  const selectBlock = (block: HTMLElement) => {
    el().querySelectorAll('.is-selected').forEach((b) => b !== block && b.classList.remove('is-selected'))
    block.classList.add('is-selected')
    el().focus({ preventScroll: true })
    const next = block.nextElementSibling
    if (isLine(next)) caretTo(next, false)
    else {
      const r = document.createRange()
      r.setStart(el(), Array.from(el().children).indexOf(block) + 1)
      r.collapse(true)
      select(r)
    }
  }
  const lineStartRange = (line: HTMLElement, caret: Range, tail: boolean) => {
    const r = document.createRange()
    r.selectNodeContents(line)
    if (tail) r.setStart(caret.startContainer, caret.startOffset)
    else r.setEnd(caret.startContainer, caret.startOffset)
    return !r.toString() && !r.cloneContents().querySelector('.note-chip, .note-img')
  }

  /** Зняти виділення, а курсор із кореня редактора (де його лишив Backspace) повернути в рядок під блоком */
  const releaseBlock = (block: HTMLElement) => {
    const sel = getSelection()
    const lost = !sel?.rangeCount || sel.anchorNode === el()
    block.classList.remove('is-selected')
    if (lost) caretTo(lineAfter(el(), block), false)
    emit()
  }

  /** Enter, Backspace/Delete, стрілки, Esc і друк, коли блок виділено (К20) */
  const mediaKey = (e: React.KeyboardEvent, block: HTMLElement) => {
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      deselect()
      return true
    }
    // Alt+↑/↓ — перемістити блок (ручка .note-media-drag у блоці схована)
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      const box = block.querySelector<HTMLElement>('.note-img')
      if (box) moveAdjacent(box, e.key === 'ArrowUp' ? -1 : 1)
      return true
    }
    // Самі модифікатори й копіювання виділення не чіпають; будь-яка інша необроблена клавіша знімає його
    const keep = ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key) || ((e.ctrlKey || e.metaKey) && e.code === 'KeyC')
    if (!plain) {
      if (!keep) releaseBlock(block)
      return false
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      block.classList.remove('is-selected')
      // Новий порожній рядок одразу під блоком (К20), навіть якщо там уже є текст
      const next = block.nextElementSibling
      let line: HTMLElement
      if (isLine(next) && !hasContent(next)) line = next
      else {
        line = document.createElement('div')
        line.appendChild(document.createElement('br'))
        block.after(line)
      }
      caretTo(line, false)
      emit()
      return true
    }
    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault()
      removeImageBox(block.querySelector<HTMLElement>('.note-img') ?? block)
      return true
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      const down = e.key === 'ArrowDown' || e.key === 'ArrowRight'
      // Заготовки й роздільники проходимо повз: до найближчого рядка тексту чи іншого медіа
      let near = down ? block.nextElementSibling : block.previousElementSibling
      while (near && !isLine(near) && !isMediaBlock(near)) near = down ? near.nextElementSibling : near.previousElementSibling
      if (isMediaBlock(near)) selectBlock(near)
      else if (isLine(near)) {
        block.classList.remove('is-selected')
        caretTo(near, !down)
        emit()
      } else if (down) {
        block.classList.remove('is-selected')
        caretTo(lineAfter(el(), block), false)
        emit()
      }
      return true
    }
    if (e.key.length === 1 && !e.nativeEvent.isComposing) {
      // Друк при виділеному блоці — пише під ним
      e.preventDefault()
      block.classList.remove('is-selected')
      caretTo(lineAfter(el(), block), false)
      document.execCommand('insertText', false, e.key)
      return true
    }
    if (!keep) releaseBlock(block)
    return false
  }

  /** Backspace на початку рядка під медіа виділяє його, а не видаляє; Delete в кінці рядка над медіа — так само */
  const mediaEdgeKey = (key: 'Backspace' | 'Delete') => {
    const sel = getSelection()
    if (!sel?.isCollapsed || !sel.rangeCount || !el().contains(sel.anchorNode)) return false
    const line = currentBlock()
    if (!isLine(line)) return false
    const caret = sel.getRangeAt(0)
    if (key === 'Backspace') {
      if (!lineStartRange(line, caret, false)) return false
      const prev = line.previousElementSibling as HTMLElement | null
      if (prev?.dataset.block === 'media-pending') {
        prev.remove()
        emit()
        caretTo(line, false)
        return true
      }
      if (!mediaBefore(line)) return false
      const block = backspaceIntoMedia(el(), line)
      if (!block) return false
      selectBlock(block)
      emit()
      return true
    }
    const next = line.nextElementSibling
    if (!isMediaBlock(next) || !lineStartRange(line, caret, true)) return false
    selectBlock(next)
    return true
  }

  /** Підпис: Enter — в рядок під блоком, Backspace у порожньому — прибрати поле й виділити блок */
  const captionKey = (e: React.KeyboardEvent, caption: HTMLElement) => {
    if (readOnly) return
    const block = caption.closest<HTMLElement>('[data-block="media"]')
    if (!block) return
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault()
      const line = lineAfter(el(), block)
      el().focus()
      caretTo(line, false)
      emit()
    } else if (e.key === 'Backspace' && !caption.textContent?.trim()) {
      e.preventDefault()
      caption.replaceChildren()
      block.classList.remove('is-captioning')
      el().focus()
      selectBlock(block)
      emit()
    } else if (e.ctrlKey && ['KeyB', 'KeyI', 'KeyU'].includes(e.code)) e.preventDefault()
  }
  /** Підпис на blur: порожній — чистимо до :empty (без <br>) і ховаємо */
  const captionBlur = (caption: HTMLElement) => {
    if (caption.textContent?.trim()) return
    caption.replaceChildren()
    caption.closest('[data-block="media"]')?.classList.remove('is-captioning')
  }
  const startCaption = (box: HTMLElement) => {
    const block = box.closest<HTMLElement>('[data-block="media"]')
    const caption = block?.querySelector<HTMLElement>('.note-caption')
    if (!block || !caption) return
    block.classList.add('is-captioning')
    caption.contentEditable = 'true'
    caption.focus()
    const r = document.createRange()
    r.selectNodeContents(caption)
    r.collapse(false)
    select(r)
  }

  /** Заготовка: «Завантажити» відкриває вибір файлу, поле — посилання на відео */
  const pendingTarget = useRef<HTMLElement | null>(null)
  const removePending = (pending: HTMLElement) => {
    const prev = pending.previousElementSibling
    const next = pending.nextElementSibling
    pending.remove()
    el().focus()
    emit()
    const to = [prev, next, ...Array.from(el().children).reverse()].find((n) => isLine(n as Element | null)) as HTMLElement | undefined
    if (to) caretTo(to, to === prev)
  }
  const fillFrom = async (pending: HTMLElement, boxes: HTMLElement[]) => {
    if (!boxes.length || !el().contains(pending)) return
    await afterInsert(fillPending(el(), pending, boxes))
  }
  const submitLink = (pending: HTMLElement) => {
    const url = pending.querySelector<HTMLInputElement>('input')?.value.trim() ?? ''
    if (!parseVideo(url)) return toast({ kind: 'error', title: 'Не схоже на посилання на відео' })
    void fillFrom(pending, [makeVideo(url)])
  }
  const pendingKey = (e: React.KeyboardEvent, pending: HTMLElement) => {
    if (readOnly) return
    const input = (e.target as HTMLElement).closest('input')
    if (e.key === 'Escape' || (e.key === 'Backspace' && !input)) {
      e.preventDefault()
      e.stopPropagation()
      removePending(pending)
    } else if (e.key === 'Enter' && input) {
      e.preventDefault()
      submitLink(pending)
    }
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    const origin = e.target as HTMLElement
    const inPending = origin.closest<HTMLElement>('[data-block="media-pending"]')
    if (inPending && el().contains(inPending)) return pendingKey(e, inPending)
    const inCaption = origin.closest<HTMLElement>('.note-caption')
    if (inCaption && el().contains(inCaption)) return captionKey(e, inCaption)
    if (slash) {
      const list = matchBlocks(slash.query, !!imageOwner)
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!list.length) return
        e.preventDefault()
        const d = e.key === 'ArrowDown' ? 1 : -1
        return setSlash({ ...slash, index: (slash.index + d + list.length) % list.length })
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && list.length) {
        e.preventDefault()
        return pickBlock(list[Math.min(slash.index, list.length - 1)])
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        slashOff.current = true
        return setSlash(null)
      }
    }
    if (e.key === 'Escape' && extra.current.length) {
      e.preventDefault()
      e.stopPropagation()
      return clearExtra()
    }
    if (e.key === 'Escape' && painter) {
      e.preventDefault()
      e.stopPropagation()
      return setPainter(null)
    }
    const handle = (e.target as HTMLElement).closest('.note-media-drag')
    if (handle && !readOnly && e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      e.stopPropagation()
      const box = handle.closest<HTMLElement>('.note-img')
      if (box) moveAdjacent(box, e.key === 'ArrowUp' ? -1 : 1)
      return
    }
    if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
      e.preventDefault()
      const sel = getSelection()
      const range = sel?.rangeCount ? sel.getRangeAt(0) : null
      const rect = range?.getBoundingClientRect()
      openMenu(rect?.left ?? 0, rect?.bottom ?? 0, null, null, true)
      return
    }
    if (readOnly || e.nativeEvent.isComposing) return
    const picked = selectedMedia()
    if (picked && mediaKey(e, picked)) return
    // Tab — підпункт (1.1), Shift+Tab — рівень вище; поза нумерацією Tab працює як завжди
    if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey && shiftLevel(selectedBlocks(), e.shiftKey ? -1 : 1)) return e.preventDefault()
    if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === ' ' && listKey(' ')) return e.preventDefault()
    if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === 'Backspace' && listKey('Backspace')) return e.preventDefault()
    if (!e.metaKey && !e.altKey && (e.key === 'Backspace' || e.key === 'Delete') && mediaEdgeKey(e.key)) return e.preventDefault()
    if (e.key === ' ' && linkifyBeforeCaret(true)) return e.preventDefault()
    if (e.key === 'Enter' && !e.ctrlKey && linkifyBeforeCaret(false) === 'block') return e.preventDefault()
    // Браузерні Ctrl+B/I/U вставляють <b>/<i>/<u>, які Kast не зберігає. Жирний — нашим стилем, решта вимкнена.
    if (e.ctrlKey && ['KeyB', 'KeyI', 'KeyU'].includes(e.code)) {
      e.preventDefault()
      const sel = getSelection()
      if (e.code !== 'KeyB' || !sel?.rangeCount || sel.isCollapsed) return
      const range = sel.getRangeAt(0)
      const bold = styleAt(range).weight >= 700
      select(applyStyle(el(), range, 'font-weight', bold ? '500' : '800'))
      emit()
      return
    }
    // Ctrl+Shift+7 — нумерація, Ctrl+Shift+K — кнопка копіювання з виділеного (те саме, що в меню)
    if (e.ctrlKey && e.shiftKey && !e.altKey && (e.code === 'Digit7' || e.code === 'KeyK')) {
      e.preventDefault()
      const sel = getSelection()
      const range = sel?.rangeCount ? sel.getRangeAt(0).cloneRange() : null
      const picked = range && !range.collapsed ? range : null
      if (e.code === 'Digit7') numberSel(picked)
      else if (picked?.toString().trim()) chipFrom(picked)
      return
    }
    if (e.key !== 'Enter' || e.shiftKey) return
    const block = currentBlock()
    if (!block) return
    const text = block.textContent ?? ''
    const sel = getSelection()!
    const atEnd = (() => {
      const r = document.createRange()
      r.selectNodeContents(block)
      r.setStart(sel.focusNode!, sel.focusOffset)
      return !r.toString()
    })()
    if (e.ctrlKey || (TASK_LINE.test(text) && text.replace(TASK_LINE, '').trim() && atEnd)) {
      e.preventDefault()
      convert(block, !e.ctrlKey)
      return
    }
    if (!e.metaKey && !e.altKey && listKey('Enter')) e.preventDefault()
  }

  /** Рядки під курсором чи у виділенні */
  const selectedBlocks = () => {
    const sel = getSelection()
    if (!sel?.rangeCount || !el().contains(sel.anchorNode)) return []
    return blocksIn(el(), sel.getRangeAt(0))
  }
  /** Підпункт / рівень вище для пронумерованих рядків; false — рівні не змінились */
  const shiftLevel = (blocks: HTMLElement[], d: 1 | -1) => {
    const list = blocks.filter((b) => b.dataset.list === 'ol')
    let changed = false
    for (const b of list) {
      const level = Math.max(1, Math.min(maxLevel(b), levelOf(b) + d))
      if (level === levelOf(b)) continue
      setLevel(b, level)
      changed = true
    }
    if (changed) emit()
    return changed
  }

  /**
   * Тип рядка, як у Notion: Enter продовжує список чи чекбокс (після заголовка, цитати — звичайний рядок),
   * Enter на порожньому чи Backspace на початку знімає тип; пробіл після «#», «-», «>» чи «1.» — ставить.
   */
  const listKey = (key: ' ' | 'Enter' | 'Backspace') => {
    const sel = getSelection()
    if (!sel?.isCollapsed || !sel.rangeCount || !el().contains(sel.anchorNode)) return false
    const block = currentBlock()
    if (!block) return false
    const caret = sel.getRangeAt(0)
    if (caret.startContainer === el()) {
      const atEnd = caret.startOffset === el().childNodes.length
      caret.selectNodeContents(block)
      caret.collapse(!atEnd)
    }
    const before = document.createRange()
    before.selectNodeContents(block)
    before.setEnd(caret.startContainer, caret.startOffset)
    if (key === ' ') {
      const typed = before.toString()
      if (kindOf(block) !== 'text' || block.textContent !== typed || block.querySelector('.note-chip, .note-img, div')) return false
      const md = ({ '#': 'h1', '##': 'h2', '###': 'h3', '-': 'ul', '*': 'ul', '>': 'quote' } as Record<string, BlockKind>)[typed]
      // «1.» — пункт, «1.1» — підпункт, «1.1.1» — третій рівень (одразу під пунктом, що стоїть вище)
      const level = /^1[.)]$/.test(typed) ? 1 : /^\d+\.1\.?$/.test(typed) ? 2 : /^\d+\.\d+\.1\.?$/.test(typed) ? 3 : 0
      if (md) {
        before.deleteContents()
        setBlock(block, md)
      } else {
        if (!level || level > maxLevel(block)) return false
        before.deleteContents()
        block.dataset.list = 'ol'
        setLevel(block, level)
        if (!block.querySelector('br')) block.appendChild(document.createElement('br'))
      }
      caret.setStart(block, 0)
    } else {
      const kind = kindOf(block)
      if (kind === 'text' || kind === 'divider') return false
      if (key === 'Backspace') {
        if (before.toString() || before.cloneContents().querySelector('br, .note-chip, .note-img')) return false
        if (kind === 'ol' && levelOf(block) > 1) setLevel(block, levelOf(block) - 1)
        else clearKind(block)
      } else if (!hasContent(block)) {
        if (kind === 'ol' && levelOf(block) > 1) setLevel(block, levelOf(block) - 1)
        else clearKind(block)
      } else {
        const tail = document.createRange()
        tail.selectNodeContents(block)
        tail.setStart(caret.startContainer, caret.startOffset)
        const next = document.createElement('div')
        // Список і чекбокс продовжуються; після заголовка, цитати й виноски — звичайний текст
        if (kind === 'ol' || kind === 'ul') next.dataset.list = kind
        if (kind === 'ol') setLevel(next, levelOf(block))
        if (kind === 'todo') next.dataset.block = 'todo'
        next.style.textAlign = block.style.textAlign
        next.appendChild(tail.extractContents())
        if (!hasContent(next) && !next.querySelector('br')) {
          let empty: HTMLElement = next
          while (empty.lastElementChild?.tagName === 'SPAN' && (empty.lastElementChild as HTMLElement).contentEditable !== 'false') empty = empty.lastElementChild as HTMLElement
          empty.appendChild(document.createElement('br'))
        }
        if (!hasContent(block) && !block.querySelector('br')) block.appendChild(document.createElement('br'))
        block.after(next)
        // Курсор лишається всередині успадкованого стилю, а не перед порожнім спаном.
        let start: Node = next
        while (start.firstChild && (start.firstChild.nodeType === Node.TEXT_NODE || (start.firstChild instanceof HTMLElement && start.firstChild.tagName === 'SPAN' && start.firstChild.contentEditable !== 'false'))) start = start.firstChild
        caret.setStart(start, 0)
      }
    }
    caret.collapse(true)
    select(caret)
    emit()
    return true
  }

  /* ───────── Блоки й меню «/» ───────── */

  /** Курсор у кінець (чи на початок) рядка */
  const caretTo = (block: HTMLElement, atEnd: boolean) => {
    const r = document.createRange()
    if (!hasContent(block)) r.setStart(block, 0)
    else {
      r.selectNodeContents(block)
      r.collapse(!atEnd)
    }
    select(r)
  }

  /** Після введення: «/» на початку рядка чи після пробілу відкриває меню, далі набране — пошук */
  const updateSlash = () => {
    if (readOnly) return setSlash(null)
    const sel = getSelection()
    const block = currentBlock()
    if (!sel?.isCollapsed || !sel.rangeCount || !block || kindOf(block) === 'divider') return setSlash(null)
    const caret = sel.getRangeAt(0)
    const before = document.createRange()
    before.selectNodeContents(block)
    before.setEnd(caret.startContainer, caret.startOffset)
    const m = before.toString().match(/(?:^|\s)\/([^\s/]{0,24})$/)
    if (!m) {
      slashOff.current = false
      return setSlash(null)
    }
    if (slashOff.current) return
    let rect = caret.getBoundingClientRect()
    if (!rect.height) rect = block.getBoundingClientRect()
    setSlash((s) => ({ x: rect.left - 8, y: rect.top + Math.min(rect.height, 30) + 6, query: m[1], index: s && !s.turn && s.query === m[1] ? s.index : 0 }))
  }

  /** Вибір у меню: прибрати набране «/…» і змінити тип рядка (або вставити фото, створити задачу) */
  const pickBlock = (item: BlockItem) => {
    const s = slash
    setSlash(null)
    if (!s || readOnly) return
    const block = s.turn ?? currentBlock()
    if (!block || !el().contains(block)) return
    if (!s.turn) {
      const sel = getSelection()
      if (sel?.rangeCount) {
        const caret = sel.getRangeAt(0)
        const before = document.createRange()
        before.selectNodeContents(block)
        before.setEnd(caret.startContainer, caret.startOffset)
        const text = before.toString()
        const at = text.lastIndexOf('/')
        if (at >= 0) textRange(block, at, text.length)?.deleteContents()
        keepLine(block)
      }
    }
    el().focus()
    if (item.kind === 'image' || item.kind === 'video') {
      // Заготовка на місці порожнього рядка (чи під заповненим): «Завантажити» або посилання
      const pending = makePending(item.kind)
      if (hasContent(block)) block.after(pending)
      else block.replaceWith(pending)
      ensureTrailingLine(el())
      emit()
      return pending.querySelector<HTMLElement>('button')?.focus()
    }
    if (item.kind === 'task') {
      emit()
      return void convert(block, false)
    }
    caretTo(setBlock(block, item.kind), true)
    emit()
  }

  /* Ручка ⋮⋮: з'являється біля рядка під мишею; перетягнути — перемістити рядок, клік — «Перетворити на» */
  const blockAt = (clientY: number) => {
    for (const b of Array.from(el().children) as HTMLElement[]) {
      const r = b.getBoundingClientRect()
      if (clientY >= r.top - 4 && clientY <= r.bottom + 4) return b
    }
    return null
  }
  const handleTop = (b: HTMLElement) => {
    const box = scroller.current!
    const r = b.getBoundingClientRect()
    const top = r.top - box.getBoundingClientRect().top + box.scrollTop
    if (b.dataset.block === 'divider' || b.dataset.block === 'media-pending') return top + r.height / 2 - 12
    // Блок медіа: ручка по верху самого медіа, а не підпису
    const media = b.dataset.block === 'media' ? b.querySelector<HTMLElement>('.note-img') : null
    if (media) return top + (media.getBoundingClientRect().top - r.top) + 4
    const cs = getComputedStyle(b)
    const line = parseFloat(cs.lineHeight) || 27
    return top + (parseFloat(cs.paddingTop) || 0) + line / 2 - 12
  }
  const onHover = (e: React.MouseEvent) => {
    if (readOnly || drag.current || !editor.current) return
    const b = blockAt(e.clientY)
    if (b === hover?.block) return
    setHover(b ? { block: b, top: handleTop(b) } : null)
  }
  const onHandleDown = (e: React.PointerEvent) => {
    if (!hover) return
    e.preventDefault()
    drag.current = { block: hover.block, startY: e.clientY, moved: false, target: null }
    const move = (ev: PointerEvent) => {
      const d = drag.current
      const box = scroller.current
      if (!d || !box) return
      if (!d.moved && Math.abs(ev.clientY - d.startY) < 4) return
      d.moved = true
      const s = box.getBoundingClientRect()
      const kids = (Array.from(el().children) as HTMLElement[]).filter((k) => k !== d.block)
      d.target = kids.find((k) => {
        const r = k.getBoundingClientRect()
        return ev.clientY < r.top + r.height / 2
      }) ?? null
      const last = kids[kids.length - 1]
      const y = d.target ? d.target.getBoundingClientRect().top - 3 : last ? last.getBoundingClientRect().bottom + 1 : s.top
      setDrop(y - s.top + box.scrollTop)
      // Біля країв — прокручуємо, щоб можна було перенести далеко
      if (ev.clientY < s.top + 32) box.scrollTop -= 12
      else if (ev.clientY > s.bottom - 32) box.scrollTop += 12
    }
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      const d = drag.current
      drag.current = null
      setDrop(null)
      if (!d || !el().contains(d.block)) return
      if (!d.moved) {
        const media = isMediaBlock(d.block) ? d.block.querySelector<HTMLElement>('.note-img') : null
        // Клік по ручці блоку медіа — меню медіа, а не «Перетворити на»
        if (media) return openMenu(ev.clientX, ev.clientY, null, media)
        if (d.block.dataset.block === 'media-pending') return
        const r = d.block.getBoundingClientRect()
        el().focus()
        caretTo(d.block, true)
        slashOff.current = false
        return setSlash({ x: r.left - 8, y: r.top + Math.min(r.height, 36) + 6, query: '', index: 0, turn: d.block })
      }
      if ((d.target ?? null) !== (d.block.nextElementSibling ?? null)) {
        if (d.target) el().insertBefore(d.block, d.target)
        else el().appendChild(d.block)
        emit()
      }
      setHover(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  // Мобільна клавіатура надсилає пробіл через beforeinput, без звичайного keydown.
  useEffect(() => {
    const root = editor.current
    if (!root) return
    const beforeInput = (e: InputEvent) => {
      // Ввід без keydown (мобільна клавіатура, IME) при виділеному блоці — теж пише під ним
      const picked = readOnly || !e.inputType.startsWith('insert') ? null : selectedMedia()
      if (picked) {
        picked.classList.remove('is-selected')
        caretTo(lineAfter(root, picked), false)
      }
      if (readOnly || e.inputType !== 'insertText' || e.data !== ' ') return
      if ((e.target as HTMLElement).closest?.('.note-caption, [data-block="media-pending"]')) return
      if (listKey(' ') || linkifyBeforeCaret(true)) e.preventDefault()
    }
    root.addEventListener('beforeinput', beforeInput)
    return () => root.removeEventListener('beforeinput', beforeInput)
  })

  // CSS-номери не потрапляють у Range.toString(), тому копіюємо їх разом із текстом.
  const onCopy = (e: React.ClipboardEvent) => {
    const sel = getSelection()
    if (!sel?.rangeCount || sel.isCollapsed) return
    const range = sel.getRangeAt(0)
    if (!el().contains(range.commonAncestorContainer)) return
    e.preventDefault()
    e.clipboardData.setData('text/plain', plainText(el(), range))
  }

  // Вставляємо лише текст, без чужої розмітки; скріншот — у фото, одне посилання — чипом
  const onPaste = (e: React.ClipboardEvent) => {
    const origin = e.target as HTMLElement
    // У полі посилання заготовки вставка працює як у звичайному полі
    if (origin.closest('[data-block="media-pending"]')) return
    e.preventDefault()
    if (readOnly) return
    const files = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/'))
    if (files.length && imageOwner) {
      // З підпису медіа лягає блоком під цим блоком
      const sel = getSelection()
      return void insertMedia(files, sel?.rangeCount ? sel.getRangeAt(0) : null)
    }
    // У підписі — лише текст в один рядок
    if (origin.closest('.note-caption')) {
      const line = e.clipboardData.getData('text/plain').replace(/\s*\n\s*/g, ' ')
      if (line) document.execCommand('insertText', false, line)
      return
    }
    const text = e.clipboardData.getData('text/plain')
    if (URL_RE.test(text.trim())) {
      const sel = getSelection()
      if (!sel?.rangeCount) return
      const range = sel.getRangeAt(0)
      range.deleteContents()
      const video = !!parseVideo(text.trim())
      const line = blockOf(el(), range.startContainer)
      if (video && line && isLine(line) && !hasContent(line)) return linkToBlock(line, text.trim())
      const chip = makeLinkChip(text.trim())
      range.insertNode(chip)
      const tail = document.createTextNode('\u00a0')
      chip.after(tail)
      const c = document.createRange()
      c.setStart(tail, tail.length)
      c.collapse(true)
      select(c)
      return emit()
    }
    document.execCommand('insertText', false, text)
  }

  const clearMediaDrag = () => {
    mediaDrag.current?.classList.remove('is-moving')
    mediaDrag.current = null
    setMediaMoving(false)
    setDropMarker(null)
  }

  const moveAndNotify = (box: HTMLElement, destination: Range) => {
    const root = el()
    const original = document.createRange()
    original.setStartBefore(box)
    original.collapse(true)
    if (!moveMedia(root, box, destination)) return false
    emit()
    toast({
      kind: 'info',
      icon: 'menu',
      title: box.classList.contains('note-video') ? 'Відео переміщено' : 'Фото переміщено',
      action: {
        label: 'Скасувати',
        onClick: () => {
          // Повертаємо лише медіа: текст, дописаний після переміщення, не втрачається.
          if (!root.isConnected || root.getAttribute('aria-readonly') === 'true' || !root.contains(box) || !root.contains(original.startContainer)) return
          if (moveMedia(root, box, original.cloneRange())) emit()
        },
      },
    })
    return true
  }

  const onDragStart = (e: React.DragEvent) => {
    const box = (e.target as HTMLElement).closest<HTMLElement>('.note-img')
    if (!box || !el().contains(box)) return
    if (readOnly) return e.preventDefault()
    mediaDrag.current = box
    setMediaMoving(true)
    close()
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.clearData()
    e.dataTransfer.setData(MEDIA_DRAG_TYPE, 'move')
    e.dataTransfer.setDragImage(box, Math.min(30, box.clientWidth / 2), 20)
    box.classList.add('is-moving')
  }

  const onDragOver = (e: React.DragEvent) => {
    if (readOnly && (e.dataTransfer.types.includes(MEDIA_DRAG_TYPE) || e.dataTransfer.types.includes('Files'))) {
      e.preventDefault()
      e.dataTransfer.dropEffect = 'none'
      return
    }
    if (!e.dataTransfer.types.includes(MEDIA_DRAG_TYPE)) {
      if (e.dataTransfer.types.includes('Files')) e.preventDefault()
      return
    }
    e.preventDefault()
    if (readOnly || !mediaDrag.current) {
      e.dataTransfer.dropEffect = 'none'
      return
    }
    e.dataTransfer.dropEffect = 'move'
    const point = mediaDropPoint(el(), mediaDrag.current, e.target, e.clientX, e.clientY)
    setDropMarker(point?.marker ?? null)
    const scroll = e.currentTarget as HTMLElement
    const rect = scroll.getBoundingClientRect()
    if (e.clientY < rect.top + 40) scroll.scrollTop -= 14
    else if (e.clientY > rect.bottom - 40) scroll.scrollTop += 14
  }

  const moveAdjacent = (box: HTMLElement, direction: -1 | 1) => {
    const destination = adjacentMediaPoint(el(), box, direction)
    if (!destination) return
    if (!moveAndNotify(box, destination)) return
    box.querySelector<HTMLButtonElement>('.note-media-drag')?.focus()
    box.scrollIntoView({ block: 'nearest' })
  }

  // Медіа переноситься як атомарний вузол; чужий текст — лише без розмітки.
  const onDrop = (e: React.DragEvent) => {
    if (readOnly) return e.preventDefault()
    if (e.dataTransfer.types.includes(MEDIA_DRAG_TYPE)) {
      e.preventDefault()
      const moving = mediaDrag.current
      // Не копіюємо внутрішній drag у іншу нотатку: фото належить своїй нотатці.
      if (!moving) return
      const point = mediaDropPoint(el(), moving, e.target, e.clientX, e.clientY)
      clearMediaDrag()
      suppressMediaClickUntil.current = performance.now() + 250
      if (!point || !moveAndNotify(moving, point.range)) return
      const range = document.createRange()
      range.setStartAfter(moving)
      range.collapse(true)
      lastRange.current = range.cloneRange()
      return
    }
    const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/'))
    if (files.length && imageOwner) {
      e.preventDefault()
      // Фото чи відео лягає туди, куди його кинули
      return void insertMedia(files, mediaDropPoint(el(), null, e.target, e.clientX, e.clientY)?.range)
    }
    const text = e.dataTransfer.getData('text/plain')
    if (!text) return
    e.preventDefault()
    const range = mediaDropPoint(el(), null, e.target, e.clientX, e.clientY)?.range
    if (range) select(range)
    document.execCommand('insertText', false, text)
  }

  /** Ширина блоку: тягнемо ручку на краю медіа; по центру — симетрично, збоку — від протилежного краю */
  const onResizeDown = (e: React.PointerEvent) => {
    const handle = (e.target as HTMLElement).closest<HTMLElement>('.note-media-resize')
    const block = handle?.closest<HTMLElement>('[data-block="media"]')
    const media = block?.querySelector<HTMLElement>('.note-img')
    if (!handle || !block || !media || readOnly || e.button > 0) return
    e.preventDefault()
    e.stopPropagation()
    const startX = e.clientX
    const startW = media.getBoundingClientRect().width
    const full = block.clientWidth || 1
    const dir = handle.dataset.side === 'left' ? -1 : 1
    const k = alignOf(block) === 'center' ? 2 : 1
    block.classList.add('is-resizing')
    const move = (ev: PointerEvent) => setMediaWidth(block, ((startW + dir * k * (ev.clientX - startX)) / full) * 100)
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      block.classList.remove('is-resizing')
      suppressMediaClickUntil.current = performance.now() + 250
      emit()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  // Кнопка копіювання в чипі
  const onClick = async (e: React.MouseEvent) => {
    // Клік по фото — перегляд у повному розмірі
    const target = e.target as HTMLElement
    // Квадратик чекбокса — ліві 30 px рядка: ставить і знімає галочку
    const todo = target.closest('[data-block="todo"]') as HTMLElement | null
    if (todo && todo.parentElement === editor.current && !readOnly && e.clientX - todo.getBoundingClientRect().left < 30) {
      e.preventDefault()
      if (todo.dataset.checked) todo.removeAttribute('data-checked')
      else todo.dataset.checked = '1'
      emit()
      return
    }
    const handle = target.closest('.note-media-drag')
    if (handle || performance.now() < suppressMediaClickUntil.current) {
      e.preventDefault()
      if (handle && !readOnly && matchMedia('(hover: none), (pointer: coarse)').matches) {
        const media = handle.closest('.note-img') as HTMLElement | null
        if (media) openMenu(e.clientX, e.clientY, null, media)
      }
      return
    }
    // Кнопки заготовки «/»: вибір файлу чи вставка посилання
    const act = target.closest<HTMLButtonElement>('[data-block="media-pending"] button[data-act]')
    const pending = act?.closest<HTMLElement>('[data-block="media-pending"]')
    if (act && pending) {
      e.preventDefault()
      if (readOnly) return
      if (act.dataset.act === 'link') return submitLink(pending)
      pendingTarget.current = pending
      if (fileInput.current) fileInput.current.accept = pending.dataset.kind === 'video' ? 'video/*' : 'image/*'
      return fileInput.current?.click()
    }
    if (target.closest('.note-caption')) return
    const vid = target.closest('.note-video') as HTMLElement | null
    if (vid) {
      e.preventDefault()
      const row = vid.closest<HTMLElement>('[data-block="media"]')
      // Клік, що вмикає відтворення, блок не виділяє: інакше друк і пробіл йшли б повз плеєр
      if (row && !readOnly && vid.classList.contains('is-missing')) selectBlock(row)
      if (target.closest('.note-video-expand')) return expandVideo(vid)
      if (!vid.classList.contains('is-playing') && !vid.classList.contains('is-missing')) void playInline(vid)
      return
    }
    const box = target.closest('.note-img') as HTMLElement | null
    if (box) {
      // Фото в блоці: клік виділяє блок, переглядач — подвійний клік чи меню «Відкрити»; старе фото в тексті відкривається кліком
      const row = box.closest<HTMLElement>('[data-block="media"]')
      if (!row) return void openViewer(box)
      if (!readOnly) selectBlock(row)
      else void openViewer(box)
      return
    }
    const link = (e.target as HTMLElement).closest('.note-link') as HTMLElement | null
    if (link?.dataset.url) {
      e.preventDefault()
      return void window.open(link.dataset.url, '_blank')
    }
    const btn = (e.target as HTMLElement).closest('.note-chip-copy')
    if (!btn) return
    e.preventDefault()
    const chip = btn.closest('.note-chip') as HTMLElement
    await copy(chipText(chip), true)
    chip.classList.add('is-copied')
    setTimeout(() => chip.classList.remove('is-copied'), 1200)
  }

  /* ───────── Меню ───────── */
  const openMenu = (x: number, y: number, chip: HTMLElement | null, img: HTMLElement | null = null, keyboard = false) => {
    const sel = getSelection()
    const range = sel?.rangeCount && el().contains(sel.getRangeAt(0).commonAncestorContainer) ? sel.getRangeAt(0).cloneRange() : null
    setMenu({ x, y, range, chip, img, keyboard })
  }

  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault()
    const target = e.target as HTMLElement
    const img = target.closest('.note-img') as HTMLElement | null
    if (img) return openMenu(e.clientX, e.clientY, null, img)
    openMenu(e.clientX, e.clientY, target.closest('.note-chip') as HTMLElement | null)
  }

  /** Рядки, яких стосується вирівнювання: рядок фото, виділені рядки або рядок із курсором */
  const alignTargets = (): HTMLElement[] => {
    if (menu?.img) return [blockOf(el(), menu.img)].filter((b): b is HTMLElement => !!b)
    if (menu?.range) return blocksIn(el(), menu.range)
    return [currentBlock()].filter((b): b is HTMLElement => !!b)
  }
  const align = (value: Align) => {
    alignBlocks(alignTargets(), value)
    emit()
    setMenu((m) => (m ? { ...m } : m))
  }

  /** Фото чи відео прибирається з тексту (зі «Скасувати»); блок — цілим, курсор — у сусідній рядок */
  const removeImageBox = (box: HTMLElement) => {
    const row = box.closest<HTMLElement>('[data-block="media"]')
    row?.classList.remove('is-selected', 'is-captioning')
    const before = snapshot()
    const title = box.classList.contains('note-video') ? 'Відео прибрано' : 'Фото прибрано'
    if (!row || !el().contains(row)) {
      box.remove()
      return done(title, before)
    }
    const near = [row.nextElementSibling, row.previousElementSibling]
    row.remove()
    done(title, before)
    el().focus()
    const to = [...near, el().lastElementChild].find((n) => isLine(n)) as HTMLElement | undefined
    if (to) caretTo(to, to !== near[0])
  }

  const close = useCallback(() => {
    if (menu?.keyboard && editor.current?.isConnected) {
      el().focus()
      if (menu.range) select(menu.range)
    }
    setMenu(null)
  }, [menu])

  const copy = async (text: string, quiet = false) => {
    try {
      await navigator.clipboard.writeText(text)
      if (!quiet) toast({ title: 'Скопійовано' })
    } catch {
      toast({ kind: 'error', title: 'Не вдалося скопіювати', text: 'Виділіть текст і натисніть Ctrl+C' })
    }
  }

  const hasText = (!!menu?.range && !menu.range.collapsed && !!menu.range.toString().trim()) || extra.current.length > 0
  const formatRange = menu?.range ?? extra.current[0]

  /** Усі виділені шматки: додані з Ctrl і поточне виділення */
  const allRanges = () =>
    [...extra.current, ...(menu?.range && !menu.range.collapsed ? [menu.range] : [])].filter((x) => !x.collapsed && x.toString().trim())

  const restyle = (styles: Styles) => {
    const ranges = allRanges()
    if (!ranges.length) return
    // Діапазони «живі»: після зміни одного решта підлаштовуються під новий DOM
    const results = ranges.map((x) => applyStyles(el(), x, styles))
    const last = results[results.length - 1]
    extra.current = results.slice(0, -1)
    paintExtra()
    select(last)
    setMenu((m) => (m ? { ...m, range: last.cloneRange() } : m))
    emit()
  }

  const copyItem: MenuAction = menu?.chip
    ? { label: menu.chip.classList.contains('note-link') ? 'Копіювати посилання' : 'Копіювати', icon: 'copy', shortcut: 'Ctrl+C', onSelect: () => (copy(chipText(menu.chip!)), close()) }
    : {
        label: 'Копіювати',
        icon: 'copy',
        shortcut: 'Ctrl+C',
        disabled: !hasText,
        onSelect: () => (copy(allRanges().map((x) => plainText(el(), x)).join('\n')), clearExtra(), close()),
      }

  // Заблокована нотатка: з меню лишається тільки копіювання
  const isLink = !!menu?.chip?.classList.contains('note-link')
  const openItem: MenuAction = { label: 'Відкрити', icon: 'arrowUpRight', onSelect: () => (window.open(chipText(menu!.chip!), '_blank'), close()) }
  const imgBox = menu?.img ?? null
  const isVideo = !!imgBox?.classList.contains('note-video')
  const isLocal = !!imgBox?.dataset.local
  /** Медіа в блоці (нове) чи старе фото в тексті */
  const inBlock = !!imgBox?.closest('[data-block="media"]')
  const captionItem: MenuAction[] = imgBox && inBlock && !readOnly ? [{ label: 'Підпис', icon: 'type', onSelect: () => (close(), startCaption(imgBox)) }] : []
  const legacyItem: MenuAction[] =
    imgBox && !inBlock && !readOnly
      ? [
          {
            label: 'Окремим блоком',
            icon: 'wrapBlock',
            onSelect: () => {
              const before = snapshot()
              close()
              toMediaBlock(el(), imgBox)
              done('Фото стало окремим блоком', before, true)
            },
          },
        ]
      : []
  const removeItem: MenuAction[] = imgBox && !readOnly ? [{ label: 'Прибрати з нотатки', icon: 'trashLines', tone: 'danger', onSelect: () => (close(), removeImageBox(imgBox)) }] : []
  const imageItems: MenuAction[] = imgBox && !isVideo
    ? [
        { label: 'Відкрити', icon: 'image', onSelect: () => (close(), openViewer(imgBox)) },
        {
          label: 'Завантажити',
          icon: 'download',
          onSelect: async () => {
            close()
            const file = await db.files.get(imgBox.dataset.file!)
            if (file) downloadImage(file)
          },
        },
      ]
    : []
  const moveItems: MenuAction[] = imgBox && !readOnly
    ? [
        { label: 'Перемістити вище', icon: 'arrowUp', disabled: !adjacentMediaPoint(el(), imgBox, -1), onSelect: () => (close(), moveAdjacent(imgBox, -1)) },
        { label: 'Перемістити нижче', icon: 'arrowDown', disabled: !adjacentMediaPoint(el(), imgBox, 1), onSelect: () => (close(), moveAdjacent(imgBox, 1)) },
      ]
    : []
  const videoItems: MenuAction[] = isVideo
    ? isLocal
      ? []
      : [
          { label: 'Розгорнути плеєр', icon: 'play', onSelect: () => (close(), expandVideo(imgBox!)) },
          { label: 'Відкрити в браузері', icon: 'arrowUpRight', onSelect: () => (close(), window.open(imgBox!.dataset.url, '_blank')) },
          { label: 'Копіювати посилання', icon: 'copy', onSelect: () => (copy(imgBox!.dataset.url ?? ''), close()) },
          ...(readOnly
            ? []
            : [
                {
                  label: 'Показати як посилання',
                  icon: 'link',
                  onSelect: () => {
                    const before = snapshot()
                    const chip = makeLinkChip(imgBox!.dataset.url ?? '')
                    const row = imgBox!.closest<HTMLElement>('[data-block="media"]')
                    // Блок відео стає рядком з посиланням; текст підпису переходить у рядок під ним
                    if (row) {
                      const line = document.createElement('div')
                      line.append(chip, document.createTextNode('\u00a0'))
                      const caption = row.querySelector('.note-caption')?.textContent?.trim()
                      row.replaceWith(line)
                      if (caption) {
                        const under = document.createElement('div')
                        under.textContent = caption
                        line.after(under)
                      }
                    } else imgBox!.replaceWith(chip)
                    close()
                    done('Відео стало посиланням', before)
                  },
                } as MenuAction,
              ]),
        ]
    : []
  /** «Підпункт» і «Рівень вище» — тільки коли рядок під курсором уже в нумерації */
  const levelItems = (): MenuAction[] => {
    // Список пунктів будується на кожному рендері — до появи редактора й без меню рахувати нічого
    if (!menu || !editor.current) return []
    const range = menu.range
    const blocks = (range ? blocksIn(el(), range) : [currentBlock()]).filter((b): b is HTMLElement => b?.dataset.list === 'ol')
    if (!blocks.length) return []
    const act = (d: 1 | -1) => () => {
      const before = snapshot()
      shiftLevel(blocks, d)
      close()
      done('', before, true)
    }
    return [
      ...(blocks.some((b) => levelOf(b) < maxLevel(b)) ? [{ label: 'Підпункт', icon: 'indent', shortcut: 'Tab', onSelect: act(1) } as MenuAction] : []),
      ...(blocks.some((b) => levelOf(b) > 1) ? [{ label: 'Рівень вище', icon: 'outdent', shortcut: 'Shift+Tab', onSelect: act(-1) } as MenuAction] : []),
    ]
  }

  /** Нумерація для виділення або рядка під курсором (меню й Ctrl+Shift+7) */
  const numberSel = (range: Range | null) => {
    const blocks = range ? blocksIn(el(), range) : [currentBlock()].filter((b): b is HTMLElement => !!b)
    if (!blocks.length) return close()
    const before = snapshot()
    const on = toggleNumbering(blocks)
    close()
    done(on ? 'Нумерацію додано' : 'Нумерацію прибрано', before, true)
  }
  /** Кнопка копіювання з виділеного тексту (меню й Ctrl+Shift+K) */
  const chipFrom = (range: Range) => {
    const text = range.toString().replace(/\s+/g, ' ').trim()
    const before = snapshot()
    range.deleteContents()
    const chip = makeChip(text)
    range.insertNode(chip)
    const space = document.createTextNode(' ')
    chip.after(space)
    const r = document.createRange()
    r.setStartAfter(space)
    r.collapse(true)
    select(r)
    close()
    done('Кнопку додано', before, true)
  }

  const items: MenuAction[] = imgBox
    ? [...imageItems, ...videoItems, ...captionItem, ...legacyItem, ...moveItems, ...removeItem]
    : readOnly
    ? isLink
      ? [openItem, copyItem]
      : [copyItem]
    : menu?.chip
    ? [
        ...(isLink ? [openItem] : []),
        ...(isLink && parseVideo(chipText(menu!.chip!))
          ? [
              {
                label: 'Показати як відео',
                icon: 'play',
                onSelect: () => {
                  const before = snapshot()
                  const chip = menu!.chip!
                  const url = chipText(chip)
                  const line = blockOf(el(), chip)
                  chip.remove()
                  close()
                  if (line) {
                    // Відео — блоком під рядком
                    const end = document.createRange()
                    end.selectNodeContents(line)
                    end.collapse(false)
                    placeMedia(el(), end, [makeVideo(url)])
                  }
                  done('Посилання стало відео', before, true)
                },
              } as MenuAction,
            ]
          : []),
        copyItem,
        {
          label: 'Звичайний текст',
          icon: 'removeFormat',
          onSelect: () => {
            const before = snapshot()
            menu.chip!.replaceWith(document.createTextNode(chipText(menu.chip!)))
            close()
            done('Кнопку прибрано', before, true)
          },
        },
        {
          label: 'Видалити',
          icon: 'trashLines',
          tone: 'danger',
          onSelect: () => {
            const before = snapshot()
            menu.chip!.remove()
            close()
            done('Видалено', before)
          },
        },
      ]
    : [
        { label: 'Нумерація', icon: 'listOrdered', shortcut: 'Ctrl+Shift+7', onSelect: () => numberSel(menu?.range ?? null) },
        ...levelItems(),
        {
          label: 'Пензлик формату',
          icon: 'brush',
          onSelect: () => {
            const range = menu?.range ?? lastRange.current
            if (range) setPainter(ownStyles(el(), range))
            clearExtra()
            close()
          },
        },
        copyItem,
        {
          label: 'Вставити',
          icon: 'clipboardPaste',
          shortcut: 'Ctrl+V',
          onSelect: async () => {
            const range = menu?.range
            close()
            try {
              const text = await navigator.clipboard.readText()
              if (!text) return
              el().focus()
              if (range) select(range)
              const before = snapshot()
              document.execCommand('insertText', false, text)
              done('Вставлено', before, true)
            } catch {
              toast({ kind: 'error', title: 'Не вдалося вставити', text: 'Скористайтеся Ctrl+V у нотатці' })
            }
          },
        },
        {
          label: 'Кнопка копіювання',
          icon: 'copyPlus',
          tone: 'growth',
          shortcut: 'Ctrl+Shift+K',
          disabled: !hasText,
          onSelect: () => chipFrom(menu!.range!),
        },
        {
          label: 'Видалити',
          icon: 'trashLines',
          tone: 'danger',
          shortcut: 'Delete',
          disabled: !hasText,
          onSelect: () => {
            const before = snapshot()
            el().focus()
            for (const x of allRanges()) {
              select(x)
              document.execCommand('delete')
            }
            clearExtra()
            close()
            done('Видалено', before)
          },
        },
      ]

  return (
    <>
      {find !== null && (
        <div className="mb-3 flex h-11 shrink-0 items-center gap-1 rounded-[22px] bg-canvas p-1 pl-4 text-white">
          <Icon name="search" size={16} className="shrink-0 text-muted" />
          <input
            ref={findInput}
            value={find}
            onChange={(e) => {
              setFind(e.target.value)
              runFind(e.target.value, 0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                runFind(find, hit.i + (e.shiftKey ? -1 : 1))
              } else if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                closeFind(true)
              }
            }}
            placeholder="Пошук у нотатці"
            aria-label="Пошук у нотатці"
            className="h-full min-w-0 flex-1 bg-transparent px-2 text-[15px] font-semibold caret-growth outline-none placeholder:text-muted"
          />
          {find.trim() && (
            <span aria-live="polite" className="shrink-0 px-1.5 text-[13px] font-bold whitespace-nowrap text-muted tabular-nums">
              {hit.n ? `${hit.i + 1} з ${hit.n}` : 'Немає'}
            </span>
          )}
          <button
            type="button"
            aria-label="Попередній збіг"
            data-tip="Попередній · Shift+Enter"
            disabled={!hit.n}
            onClick={() => runFind(find, hit.i - 1)}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-steel disabled:opacity-40 disabled:hover:bg-transparent"
          >
            <Icon name="arrowUp" size={17} />
          </button>
          <button
            type="button"
            aria-label="Наступний збіг"
            data-tip="Наступний · Enter"
            disabled={!hit.n}
            onClick={() => runFind(find, hit.i + 1)}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-steel disabled:opacity-40 disabled:hover:bg-transparent"
          >
            <Icon name="arrowDown" size={17} />
          </button>
          <button
            type="button"
            aria-label="Закрити пошук"
            onClick={() => closeFind(false)}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-paper text-ink"
          >
            <Icon name="x" size={16} strokeWidth={2.4} />
          </button>
        </div>
      )}
      {painter && (
        <div className="mb-3 flex h-11 shrink-0 items-center gap-2.5 rounded-[22px] bg-canvas p-1 pl-4 text-white">
          <Icon name="brush" size={17} className="shrink-0 text-growth" />
          <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">Пензлик: виділіть текст, щоб перенести формат</span>
          <button type="button" onClick={() => setPainter(null)} className="h-9 shrink-0 rounded-full bg-paper px-4 text-[13px] font-bold text-ink">
            Готово
          </button>
        </div>
      )}
      {/* Текст і галерея фото гортаються разом; клік у порожнє місце під текстом ставить курсор у кінець */}
      <div
        ref={scroller}
        onMouseMove={onHover}
        onMouseLeave={() => !drag.current && setHover(null)}
        onScroll={() => slash && setSlash(null)}
        // Ліве поле під ручку ⋮⋮ (на телефоні ручки немає — і поля теж)
        className="relative -ml-7 min-h-0 flex-1 overflow-y-auto pl-7 max-[640px]:ml-0 max-[640px]:pl-0"
        onMouseDown={(e) => {
          if (e.target !== e.currentTarget || readOnly) return
          e.preventDefault()
          el().focus()
          const r = document.createRange()
          r.selectNodeContents(el())
          r.collapse(false)
          select(r)
        }}
        onDragOver={onDragOver}
        onDragLeave={(e) => {
          if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return
          setDropMarker(null)
        }}
        onDragEnd={() => {
          suppressMediaClickUntil.current = performance.now() + 250
          clearMediaDrag()
        }}
        onDrop={(e) => e.target === e.currentTarget && onDrop(e)}
      >
        <div
          ref={editor}
          contentEditable={!readOnly}
          suppressContentEditableWarning
          spellCheck
          role="textbox"
          aria-multiline
          aria-label="Текст нотатки"
          aria-readonly={readOnly || undefined}
          data-media-moving={mediaMoving || undefined}
          data-painting={painter ? '' : undefined}
          data-placeholder={placeholder}
          data-empty={(empty && !readOnly) || undefined}
          onInput={(e) => {
            const origin = e.target as HTMLElement
            // Текст підпису й поле посилання заготовки — не рядки нотатки: без «---», «/» і типів рядка
            if (origin.closest('[data-block="media-pending"]')) return
            if (origin.closest('.note-caption')) return emit()
            clearExtra()
            // «---» у порожньому рядку — роздільник, як у Notion
            const line = currentBlock()
            if (line && kindOf(line) === 'text' && line.textContent === '---' && !line.querySelector('.note-chip, .note-img')) {
              line.textContent = ''
              caretTo(setBlock(line, 'divider'), true)
            }
            emit()
            updateSlash()
            if (find !== null) runFind(find, hit.i, false)
          }}
          onMouseUp={() => painter && requestAnimationFrame(paintSelection)}
          onMouseDown={(e) => {
            if (slash) setSlash(null)
            if (e.button !== 0) return
            // Клік повз виділений блок знімає виділення
            if (!(e.target as HTMLElement).closest('.is-selected .note-img')) deselect()
            // Ctrl + виділення додає ще один шматок (як у Word); звичайний клік — починає наново
            if (e.ctrlKey || e.metaKey) {
              const sel = getSelection()
              if (sel?.rangeCount && !sel.isCollapsed && el().contains(sel.getRangeAt(0).commonAncestorContainer)) {
                extra.current = [...extra.current, sel.getRangeAt(0).cloneRange()]
                paintExtra()
              }
            } else clearExtra()
          }}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onCopy={onCopy}
          onDragStart={onDragStart}
          onDrop={onDrop}
          onClick={onClick}
          onDoubleClick={(e) => {
            // Фото в блоці відкривається в переглядачі подвійним кліком
            const box = (e.target as HTMLElement).closest<HTMLElement>('[data-block="media"] .note-img[data-file]')
            if (box) void openViewer(box)
          }}
          onPointerDown={onResizeDown}
          onContextMenu={onContextMenu}
          onBlur={(e) => {
            const origin = e.target as HTMLElement
            const caption = origin.closest<HTMLElement>('.note-caption')
            if (caption) captionBlur(caption)
            else if (origin === editor.current && !(e.relatedTarget instanceof Node && el().contains(e.relatedTarget))) {
              // Фокус пішов з редактора — виділення блоку знімаємо (рядок під ним повертається)
              el().querySelectorAll('.is-selected').forEach((b) => b.classList.remove('is-selected'))
            }
            emit()
          }}
          className="note-editor min-h-full w-full text-[17px] leading-[1.6] font-medium text-ink outline-none"
        />
        {hover && !readOnly && (
          <button
            type="button"
            className="note-block-handle"
            style={{ top: hover.top }}
            onPointerDown={onHandleDown}
            aria-label="Перетягнути рядок або змінити його тип"
            data-tip="Перетягнути · клік — змінити тип"
          >
            <Icon name="grip" size={16} strokeWidth={2.6} />
          </button>
        )}
        {drop !== null && <span aria-hidden className="note-block-drop" style={{ top: drop }} />}
        <input
          ref={fileInput}
          type="file"
          accept="image/*,video/*"
          multiple
          hidden
          onChange={async (e) => {
            const files = Array.from(e.target.files ?? [])
            e.target.value = ''
            const pending = pendingTarget.current
            pendingTarget.current = null
            if (!files.length || readOnly || !imageOwner) return
            // Файли з заготовки «/» замінюють її; решта — туди, де курсор
            if (pending && el().contains(pending)) await fillFrom(pending, await makeBoxes(files))
            else void insertMedia(files)
          }}
        />
      </div>
      {slash && (
        <SlashMenu
          items={matchBlocks(slash.query, !!imageOwner)}
          index={slash.index}
          x={slash.x}
          y={slash.y}
          title={slash.turn ? 'Перетворити на' : 'Блоки'}
          onPick={pickBlock}
          onHover={(index) => setSlash((v) => (v ? { ...v, index } : v))}
        />
      )}
      {dropMarker && <span aria-hidden className="note-media-drop-marker" style={dropMarker} />}
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          label={isVideo ? 'Дії з відео' : imgBox ? 'Дії з фото' : menu.chip ? (isLink ? 'Дії з посиланням' : 'Дії з кнопкою копіювання') : 'Дії з виділеним'}
          items={items}
          autoFocus={menu.keyboard}
          onClose={close}
          header={
            readOnly || menu.chip ? undefined : (
              <div className="flex flex-col gap-2">
                {!imgBox && hasText && formatRange && <FormatBar range={formatRange} own={ownStyles(el(), formatRange)} onStyle={(prop, value) => restyle({ [prop]: value })} />}
                <AlignBar value={alignOf(alignTargets()[0] ?? null)} onChange={align} />
              </div>
            )
          }
        />
      )}
      {video && <VideoViewer url={video} onClose={() => setVideo(null)} />}
      {viewer && (
        <Viewer
          images={viewer.files}
          index={viewer.index}
          onIndex={(index) => setViewer((v) => (v ? { ...v, index } : v))}
          onClose={() => setViewer(null)}
          onRemove={
            readOnly
              ? undefined
              : (file) => {
                  setViewer(null)
                  const box = el().querySelector<HTMLElement>(`.note-img[data-file="${file.id}"]`)
                  if (box) removeImageBox(box)
                }
          }
        />
      )}
    </>
  )
})

const ALIGN_OPTIONS: { value: Align; label: string; icon: 'alignLeft' | 'alignCenter' | 'alignRight' }[] = [
  { value: 'left', label: 'Ліворуч', icon: 'alignLeft' },
  { value: 'center', label: 'По центру', icon: 'alignCenter' },
  { value: 'right', label: 'Праворуч', icon: 'alignRight' },
]

/** Вирівнювання рядка (чи рядка з фото): ліворуч, по центру, праворуч */
function AlignBar({ value, onChange }: { value: Align; onChange: (v: Align) => void }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="px-1 text-[12px] font-bold text-muted">Вирівнювання</span>
      <div role="group" aria-label="Вирівнювання" className="flex gap-0.5 rounded-[19px] bg-tile p-[3px]">
        {ALIGN_OPTIONS.map((o) => (
          <button
            key={o.value}
            aria-pressed={o.value === value}
            aria-label={o.label}
            data-tip={o.label}
            onClick={() => onChange(o.value)}
            className={cn('grid h-[34px] flex-1 place-items-center rounded-2xl', o.value === value ? 'bg-paper text-ink' : 'text-white hover:bg-steel')}
          >
            <Icon name={o.icon} size={17} />
          </button>
        ))}
      </div>
    </div>
  )
}

type ColorMode = 'color' | 'background-color'
const COLOR_MODES: { value: ColorMode; label: string }[] = [
  { value: 'color', label: 'Текст' },
  { value: 'background-color', label: 'Маркер' },
]
/** Як колір виглядатиме на папері нотатки (маркер напівпрозорий) */
const onPaper = (c: string) => `linear-gradient(${c}, ${c}), var(--color-paper)`

/** Колір: перемикач «Текст / Маркер» і одна палітра для вибраного */
function ColorPicker({ own, onStyle }: { own: Record<StyleProp, string>; onStyle: (prop: StyleProp, value: string) => void }) {
  const [mode, setMode] = useState<ColorMode>('color')
  const options = mode === 'color' ? TEXT_COLORS : MARKS
  const value = own[mode]
  return (
    <div className="flex flex-col gap-1.5">
      <div role="group" aria-label="Що фарбувати" className="flex gap-0.5 rounded-[19px] bg-tile p-[3px]">
        {COLOR_MODES.map((m) => {
          const on = m.value === mode
          const mark = m.value === 'background-color' && own['background-color']
          return (
            <button
              key={m.value}
              type="button"
              aria-pressed={on}
              onClick={() => setMode(m.value)}
              className={cn('flex h-[34px] flex-1 items-center justify-center gap-2 rounded-2xl text-[14px] font-bold', on ? 'bg-paper text-ink' : 'text-white hover:bg-steel')}
            >
              {/* Іконка показує поточний колір: літера — кольором тексту, підкладка — маркером */}
              <span
                className={cn('grid h-[22px] w-[22px] place-items-center rounded-[7px]', mark && 'text-ink')}
                style={m.value === 'color' ? { color: own.color || undefined } : mark ? { background: onPaper(mark) } : { boxShadow: 'inset 0 0 0 1.5px currentColor' }}
              >
                <Icon name="type" size={14} strokeWidth={2.6} />
              </span>
              {m.label}
            </button>
          )
        })}
      </div>
      <div role="group" aria-label={mode === 'color' ? 'Колір тексту' : 'Колір маркера'} className="flex gap-px rounded-[20px] bg-tile px-2 py-[3px]">
        <button
          type="button"
          aria-label="Без кольору"
          data-tip="Без кольору"
          aria-pressed={!value}
          onClick={() => onStyle(mode, '')}
          className="note-swatch-btn grid h-[34px] min-w-0 flex-1 place-items-center"
        >
          {/* Вибір — кільце навколо кружечка: вузька кнопка не дає капсулі збігтися із заокругленням ряду */}
          <span className="note-swatch grid place-items-center bg-steel text-white">
            <Icon name="x" size={10} strokeWidth={3} />
          </span>
        </button>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-label={o.label}
            data-tip={o.label}
            aria-pressed={o.value === value}
            onClick={() => onStyle(mode, o.value)}
            className="note-swatch-btn grid h-[34px] min-w-0 flex-1 place-items-center"
          >
            <span className="note-swatch" style={{ background: onPaper(o.value) }} />
          </button>
        ))}
      </div>
    </div>
  )
}

/** Верх меню: шрифт (зі списком і пошуком), розмір, товщина, колір і маркер — як у Karkas */
function FormatBar({ range, own, onStyle }: { range: Range; own: Record<StyleProp, string>; onStyle: (prop: StyleProp, value: string) => void }) {
  const cur = styleAt(range)
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const fonts = FONTS.filter((f) => f.toLowerCase().includes(q.trim().toLowerCase()))
  const size = (d: number) => onStyle('font-size', `${Math.max(8, Math.min(96, cur.size + d))}px`)
  const weight = WEIGHTS.reduce((a, b) => (Math.abs(b.value - cur.weight) < Math.abs(a.value - cur.weight) ? b : a)).value
  const list = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  /** Шрифт до відкриття списку: Esc повертає його після перегляду стрілками */
  const original = useRef<string | null>(null)

  useEffect(() => setQ(''), [open])
  // Вибраний шрифт завжди видно в списку (гортаємо лише список, не сторінку — інакше меню закриється)
  useEffect(() => {
    const box = list.current
    const item = box?.querySelector<HTMLElement>('[aria-selected=true]')
    if (!box || !item) return
    if (item.offsetTop < box.scrollTop) box.scrollTop = item.offsetTop
    else if (item.offsetTop + item.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = item.offsetTop + item.offsetHeight - box.clientHeight
  }, [open, cur.font, q])

  const toggle = () => {
    if (!open) original.current = own['font-family']
    setOpen((o) => !o)
  }
  /** Стрілки: наступний / попередній шрифт одразу застосовується до тексту — видно наживо */
  const onListKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      e.stopPropagation()
      if (!fonts.length) return
      const i = fonts.indexOf(cur.font)
      const next = i < 0 ? (e.key === 'ArrowDown' ? 0 : fonts.length - 1) : Math.max(0, Math.min(fonts.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))
      if (next === i) return
      onStyle('font-family', fontStack(fonts[next]))
      // Застосування стилю ставить виділення в текст і забирає фокус — повертаємо його в поле, щоб гортати далі
      search.current?.focus({ preventScroll: true })
    } else if (e.key === 'Enter') {
      e.preventDefault()
      // Набрали назву без стрілок — Enter бере перший збіг
      if (fonts.length && !fonts.includes(cur.font)) onStyle('font-family', fontStack(fonts[0]))
      setOpen(false)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (original.current !== null && own['font-family'] !== original.current) onStyle('font-family', original.current)
      setOpen(false)
    }
  }

  return (
    <div className="relative flex flex-col gap-1.5">
      <button
        onClick={toggle}
        aria-expanded={open}
        aria-label="Шрифт"
        className="flex h-10 items-center justify-between gap-2 rounded-[19px] bg-tile pr-3 pl-4 text-[15px] font-semibold"
        style={{ fontFamily: fontStack(cur.font) }}
      >
        <span className="truncate">{cur.font}</span>
        <Icon name="chevronDown" size={12} strokeWidth={2.6} className={cn('shrink-0 opacity-70 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="absolute inset-x-0 top-[46px] z-10 flex flex-col gap-1 rounded-[18px] bg-tile p-1.5 shadow-menu">
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            ref={search}
            onKeyDown={onListKey}
            data-own-escape
            placeholder="Пошук шрифту"
            aria-label="Пошук шрифту, стрілки — переглянути наживо"
            className="h-9 rounded-[12px] bg-canvas px-3 text-[14px] font-semibold text-white caret-growth outline-none placeholder:text-muted"
          />
          <div ref={list} role="listbox" aria-label="Шрифти" className="relative flex h-[236px] flex-col gap-0.5 overflow-y-auto overscroll-contain">
            {fonts.map((f) => (
              <button
                key={f}
                role="option"
                aria-selected={f === cur.font}
                onClick={() => {
                  onStyle('font-family', fontStack(f))
                  setOpen(false)
                }}
                className={cn(
                  'h-9 shrink-0 truncate rounded-[12px] px-3 text-left text-[15px]',
                  f === cur.font ? 'bg-paper text-ink' : 'text-white hover:bg-steel',
                )}
                style={{ fontFamily: fontStack(f) }}
              >
                {f}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="flex gap-1.5">
        <div role="group" aria-label="Розмір шрифту" className="flex items-center gap-0.5 rounded-[19px] bg-tile p-[3px]">
          <button onClick={() => size(-1)} aria-label="Менше" className="h-[34px] w-[34px] rounded-2xl text-[18px] font-bold hover:bg-steel">
            −
          </button>
          <span aria-live="polite" className="min-w-[26px] text-center text-[14px] font-extrabold tabular-nums">
            {cur.size || BASE_SIZE}
          </span>
          <button onClick={() => size(1)} aria-label="Більше" className="h-[34px] w-[34px] rounded-2xl text-[18px] font-bold hover:bg-steel">
            +
          </button>
        </div>
        <div role="group" aria-label="Товщина" className="flex flex-1 gap-0.5 rounded-[19px] bg-tile p-[3px]">
          {WEIGHTS.map((w) => (
            <button
              key={w.value}
              aria-pressed={w.value === weight}
              aria-label={w.label}
              onClick={() => onStyle('font-weight', String(w.value))}
              className={cn('h-[34px] flex-1 rounded-2xl text-[15px]', w.value === weight ? 'bg-paper text-ink' : 'text-white hover:bg-steel')}
              style={{ fontWeight: w.value }}
            >
              Аа
            </button>
          ))}
        </div>
      </div>
      <ColorPicker own={own} onStyle={onStyle} />
    </div>
  )
}
