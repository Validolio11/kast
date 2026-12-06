/*
 * Блоки медіа, як у Notion: фото чи відео — окремий рядок верхнього рівня редактора
 * (<div data-block="media">), під яким завжди можна писати. Чистий DOM, без React і бази.
 * Контракт розмітки — .konveier/2-spec.md, розділ «Розмітка».
 */
import { blockOf, clampMediaWidth, MIN_MEDIA_WIDTH, makeMediaBlock as buildMediaBlock, type MediaBlockInit } from './richText'
import { hasContent } from './noteBlocks'

export const MIN_WIDTH = MIN_MEDIA_WIDTH

export type MediaAlign = 'left' | 'center' | 'right'
export type MediaBlockOptions = MediaBlockInit
export type PendingKind = 'image' | 'video'

const blockKind = (node: Node | null | undefined) => (node?.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement).dataset.block : undefined)

export function isMediaBlock(node: Node | null | undefined): node is HTMLElement {
  return !!node && node.nodeType === Node.ELEMENT_NODE && (node as HTMLElement).tagName === 'DIV' && blockKind(node) === 'media'
}

/** Рядок, у якому можна набирати текст: не медіа, не заготовка, не роздільник */
function isTextLine(node: Node | null | undefined): boolean {
  if (!node || node.nodeType !== Node.ELEMENT_NODE || (node as HTMLElement).tagName !== 'DIV') return false
  const kind = blockKind(node)
  return kind !== 'media' && kind !== 'media-pending' && kind !== 'divider'
}

const emptyLine = () => {
  const line = document.createElement('div')
  line.appendChild(document.createElement('br'))
  return line
}

/** Курсор на початку рядка */
const startOf = (line: HTMLElement) => {
  const r = document.createRange()
  r.setStart(line, 0)
  r.collapse(true)
  return r
}

export function makeMediaBlock(box: HTMLElement, opts: MediaBlockOptions = {}): HTMLElement {
  return buildMediaBlock(box, opts)
}

/** Фото чи відео, зібране в блок (готовий блок лишається як є) */
const asBlock = (box: HTMLElement) => (isMediaBlock(box) ? box : makeMediaBlock(box))

/** Є чи щось видиме в діапазоні: текст, чип чи старе медіа */
const rangeHas = (r: Range) => !!r.toString().trim() || !!r.cloneContents().querySelector('.note-chip, .note-img')

/** Рядок верхнього рівня, у якому стоїть курсор */
function rowAt(editor: HTMLElement, range: Range): HTMLElement | null {
  let node: Node | null = range.startContainer
  if (!editor.contains(node)) return null
  if (node === editor) {
    node = editor.childNodes[range.startOffset] ?? editor.lastChild
    if (!node) return null
  }
  return blockOf(editor, node)
}

/** Вставити медіа туди, де range: рядок ділиться, курсор — у рядок під останнім медіа */
export function insertMedia(editor: HTMLElement, range: Range, boxes: HTMLElement[]): Range {
  const blocks = boxes.map(asBlock)
  const row = rowAt(editor, range)
  if (!row) {
    editor.append(...blocks)
    return startOf(lineAfter(editor, blocks[blocks.length - 1]))
  }
  // Курсор у блоці медіа (підпис), заготовці чи роздільнику: нові блоки йдуть після нього
  if (!isTextLine(row)) {
    row.after(...blocks)
    return startOf(lineAfter(editor, blocks[blocks.length - 1]))
  }
  const before = document.createRange()
  before.selectNodeContents(row)
  before.setEnd(range.startContainer, range.startOffset)
  const after = document.createRange()
  after.selectNodeContents(row)
  after.setStart(range.startContainer, range.startOffset)
  const hasBefore = rangeHas(before)
  const hasAfter = rangeHas(after)

  if (!hasBefore && !hasAfter) {
    // Порожній рядок: блоки стають на його місце, а під ними — новий порожній рядок
    const line = emptyLine()
    row.replaceWith(...blocks, line)
    return startOf(line)
  }
  if (!hasBefore) {
    // Курсор на початку рядка: блоки над ним
    row.before(...blocks)
    return startOf(row)
  }
  if (!hasAfter) {
    // Курсор у кінці рядка: блоки під ним і новий порожній рядок
    const line = emptyLine()
    row.after(...blocks, line)
    return startOf(line)
  }
  // Посеред рядка: друга половина — копія рядка (тип списку, вирівнювання) з хвостом тексту й його стилями
  const tail = row.cloneNode(false) as HTMLElement
  tail.removeAttribute('data-checked')
  tail.appendChild(after.extractContents())
  row.after(...blocks, tail)
  return startOf(tail)
}

/** Після медіа, заготовки чи роздільника в кінці нотатки завжди є рядок для тексту */
export function ensureTrailingLine(editor: HTMLElement): void {
  const last = editor.lastElementChild
  if (!last) return
  const kind = blockKind(last)
  if (kind === 'media' || kind === 'media-pending' || kind === 'divider') editor.appendChild(emptyLine())
}

export function setMediaWidth(block: HTMLElement, width: number): number {
  const w = clampMediaWidth(width)
  if (w < 100) block.dataset.width = String(w)
  else block.removeAttribute('data-width')
  const media = block.querySelector<HTMLElement>('.note-img')
  if (media) media.style.width = `${w}%`
  return w
}

export function mediaBefore(line: HTMLElement): HTMLElement | null {
  const prev = line.previousElementSibling
  return isMediaBlock(prev) ? prev : null
}

/**
 * Backspace на початку рядка під медіа: порожній рядок прибираємо, непорожній лишаємо.
 * Саме медіа не видаляється — повертаємо його, щоб редактор його виділив.
 */
export function backspaceIntoMedia(editor: HTMLElement, line: HTMLElement): HTMLElement | null {
  const block = mediaBefore(line)
  if (!block) return null
  if (!hasContent(line) && editor.contains(line)) line.remove()
  return block
}

/** Рядок тексту одразу під блоком; якщо його немає — новий порожній */
export function lineAfter(editor: HTMLElement, block: HTMLElement): HTMLElement {
  const next = block.nextElementSibling
  if (isTextLine(next)) return next as HTMLElement
  const line = emptyLine()
  if (block.parentNode === editor) block.after(line)
  else editor.appendChild(line)
  return line
}

const button = (act: string, label: string) => {
  const b = document.createElement('button')
  b.type = 'button'
  b.dataset.act = act
  b.textContent = label
  return b
}

/** Заготовка, яку ставить меню «/»: кнопка вибору файлу (і поле посилання для відео). Не зберігається. */
export function makePending(kind: PendingKind): HTMLElement {
  const box = document.createElement('div')
  box.dataset.block = 'media-pending'
  box.dataset.kind = kind
  box.contentEditable = 'false'
  const title = document.createElement('span')
  title.className = 'note-pending-title'
  title.textContent = kind === 'video' ? 'Відео' : 'Фото'
  box.append(title, button('upload', 'Завантажити'))
  if (kind === 'video') {
    const input = document.createElement('input')
    input.type = 'url'
    input.className = 'note-pending-link'
    input.setAttribute('placeholder', 'Вставте посилання на відео')
    box.append(input, button('link', 'Вставити'))
  }
  return box
}

/** Замінити заготовку блоками медіа; курсор — у рядку під ними */
export function fillPending(editor: HTMLElement, pending: HTMLElement, boxes: HTMLElement[]): Range {
  const blocks = boxes.map(asBlock)
  if (pending.parentNode === editor) pending.replaceWith(...blocks)
  else editor.append(...blocks)
  return startOf(lineAfter(editor, blocks[blocks.length - 1]))
}

/** Ширина старого фото за його розміром: s — третина, m — половина, l — уся ширина */
const LEGACY_WIDTH: Record<string, number> = { s: 33, m: 50, l: 100 }

/** «Окремим блоком»: старе фото чи відео виноситься з тексту в блок між половинами рядка */
export function toMediaBlock(editor: HTMLElement, legacyBox: HTMLElement): HTMLElement {
  const row = blockOf(editor, legacyBox)
  const width = LEGACY_WIDTH[legacyBox.dataset.size ?? ''] ?? 100
  if (!row) {
    const alone = makeMediaBlock(legacyBox, { width })
    editor.appendChild(alone)
    lineAfter(editor, alone)
    return alone
  }
  // Спершу відрізаємо хвіст рядка (усе після медіа), потім виймаємо саме медіа
  const tail = document.createRange()
  tail.setStartAfter(legacyBox)
  tail.setEnd(row, row.childNodes.length)
  const holder = document.createElement('div')
  holder.appendChild(tail.extractContents())
  const hasRest = hasContent(holder)
  legacyBox.remove()
  const block = makeMediaBlock(legacyBox, { width })
  row.after(block)
  if (!hasContent(row)) row.remove()
  else if (!row.querySelector('br') && !row.textContent) row.appendChild(document.createElement('br'))
  if (hasRest) {
    const line = row.cloneNode(false) as HTMLElement
    line.removeAttribute('data-checked')
    line.append(...Array.from(holder.childNodes))
    block.after(line)
  } else lineAfter(editor, block)
  return block
}

/** Посилання на відео: якщо в рядку нічого, крім нього, — блок відео, інакше чип-посилання в тексті */
export function videoLinkTarget(line: HTMLElement, url: string): 'block' | 'chip' {
  if (line.querySelector('.note-chip, .note-img')) return 'chip'
  return (line.textContent ?? '').trim() === url.trim() ? 'block' : 'chip'
}
