/** Приватний drag payload: між редакторами його не перетворюємо на звичайний текст. */
export const MEDIA_DRAG_TYPE = 'application/x-kast-note-media'

export interface MediaDropPoint {
  range: Range
  marker: { left: number; top: number; width: number; height: number }
}

const MEDIA_BLOCK = '[data-block="media"]'
/** Блок медіа (рядок верхнього рівня), у якому лежить вузол */
const blockAround = (editor: HTMLElement, node: Element | null) => {
  const block = node?.closest<HTMLElement>(MEDIA_BLOCK) ?? null
  return block && block.parentNode === editor ? block : null
}

/** Розташування поряд з медіа, а не всередині його contentEditable=false вмісту. */
function beside(box: HTMLElement, after: boolean) {
  const range = document.createRange()
  if (after) range.setStartAfter(box)
  else range.setStartBefore(box)
  range.collapse(true)
  return range
}

export function mediaDropPoint(editor: HTMLElement, moving: HTMLElement | null, target: EventTarget | null, x: number, y: number): MediaDropPoint | null {
  const element = target instanceof Element ? target : null
  const hit = element?.closest<HTMLElement>('.note-img, .note-chip, ' + MEDIA_BLOCK)
  if (hit && editor.contains(hit)) {
    if (hit === moving || moving?.contains(hit) || hit.contains(moving)) return null
    const row = blockAround(editor, hit)
    if (row) {
      // Блок медіа переносять цілим рядком: ціль — верх чи низ блоку
      const rect = (row.querySelector<HTMLElement>('.note-img') ?? row).getBoundingClientRect()
      const full = row.getBoundingClientRect()
      const after = y > full.top + full.height / 2
      return { range: beside(row, after), marker: { left: rect.left, top: after ? full.bottom + 2 : full.top - 2, width: rect.width, height: 3 } }
    }
    const rect = hit.getBoundingClientRect()
    const block = hit.dataset.wrap === 'block' || hit.dataset.size === 'l'
    const after = block ? y > rect.top + rect.height / 2 : (x > rect.left + rect.width / 2) !== (hit.dataset.wrap === 'right')
    return {
      range: beside(hit, after),
      marker: block
        ? { left: rect.left, top: after ? rect.bottom + 4 : rect.top - 4, width: rect.width, height: 3 }
        : { left: after !== (hit.dataset.wrap === 'right') ? rect.right + 5 : rect.left - 5, top: rect.top, width: 3, height: rect.height },
    }
  }

  let range = document.caretRangeFromPoint(x, y)
  if (!range || !editor.contains(range.startContainer)) {
    range = document.createRange()
    range.selectNodeContents(editor)
    range.collapse(y < editor.getBoundingClientRect().top)
  }
  if (moving?.contains(range.startContainer)) return null
  // Chromium може повернути граничну точку всередині атомарного фото/плеєра.
  const parent = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement
  const media = parent?.closest<HTMLElement>('.note-img, .note-chip, ' + MEDIA_BLOCK)
  if (media) return mediaDropPoint(editor, moving, media, x, y)
  range.collapse(true)
  const rect = range.getBoundingClientRect()
  const line = parent?.getBoundingClientRect() ?? editor.getBoundingClientRect()
  return {
    range,
    marker: { left: rect.height ? rect.left : line.left, top: rect.height ? rect.top : line.top, width: 3, height: rect.height || 28 },
  }
}

/** Переміщуємо саме наявний вузол: id фото, форматування й URL не клонуються. */
export function moveMedia(editor: HTMLElement, box: HTMLElement, destination: Range) {
  const row = blockAround(editor, box)
  if (row) return moveRow(editor, row, destination)
  if (!editor.contains(box) || !editor.contains(destination.startContainer) || box.contains(destination.startContainer)) return false
  const container = destination.startContainer instanceof Element ? destination.startContainer : destination.startContainer.parentElement
  if (container?.closest('.note-img, .note-chip')) return false
  const parent = box.parentNode!
  const index = Array.prototype.indexOf.call(parent.childNodes, box) as number
  if (destination.startContainer === parent && (destination.startOffset === index || destination.startOffset === index + 1)) return false
  // Старе фото в тексті не може стояти між рядками голим вузлом — дамо йому власний рядок
  if (destination.startContainer === editor) {
    const line = document.createElement('div')
    line.appendChild(box)
    destination.insertNode(line)
    return true
  }
  destination.insertNode(box)
  return true
}

/** Блок медіа — рядок верхнього рівня: переносимо його цілим між рядками */
function moveRow(editor: HTMLElement, block: HTMLElement, destination: Range) {
  const at = destination.startContainer
  if (!editor.contains(at) || block.contains(at)) return false
  let reference: Node | null
  if (at === editor) reference = editor.childNodes[destination.startOffset] ?? null
  else {
    let row: Node = at
    while (row.parentNode !== editor) row = row.parentNode!
    // На початку рядка — перед ним, будь-де далі — після нього
    const head = document.createRange()
    head.selectNodeContents(row)
    head.setEnd(at, destination.startOffset)
    const atStart = !head.toString() && !head.cloneContents().querySelector('.note-img, .note-chip')
    reference = atStart ? row : row.nextSibling
  }
  if (reference === block || reference === block.nextSibling) return false
  editor.insertBefore(block, reference)
  return true
}

/** Клавіатурний і контекстний варіант: на один елемент/абзац у потрібний бік. */
export function adjacentMediaPoint(editor: HTMLElement, box: HTMLElement, direction: -1 | 1): Range | null {
  let node: Node = blockAround(editor, box) ?? box
  while (node !== editor) {
    let sibling = direction < 0 ? node.previousSibling : node.nextSibling
    // Порожні текстові вузли — лише наслідок splitText після insertNode.
    while (sibling?.nodeType === Node.TEXT_NODE && !sibling.textContent?.trim()) sibling = direction < 0 ? sibling.previousSibling : sibling.nextSibling
    if (sibling) {
      const range = document.createRange()
      if (direction < 0) range.setStartBefore(sibling)
      else range.setStartAfter(sibling)
      range.collapse(true)
      return range
    }
    if (!node.parentNode) return null
    node = node.parentNode
  }
  return null
}
