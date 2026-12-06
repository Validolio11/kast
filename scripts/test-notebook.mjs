// Run: node --test scripts/test-notebook.mjs
// Блокнот: фото й відео окремими блоками, як у Notion (.konveier/2-spec.md, К1–К14).
// DOM — happy-dom; модулі редактора транспілюються TypeScript-ом у тимчасову теку.
// mediaBlocks.ts може імпортувати лише ./richText і ./noteBlocks; videos.ts — ./db (тут заглушка) і @/lib/time.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, writeFile, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'
import { Window } from 'happy-dom'

/* ───────── DOM ───────── */
const win = new Window({ url: 'https://localhost/' })
for (const key of ['document', 'Node', 'NodeFilter', 'DOMParser', 'HTMLElement', 'Element', 'Text', 'Range', 'location', 'CSS']) {
  if (win[key] !== undefined) globalThis[key] = win[key]
}
globalThis.window = win
globalThis.getSelection = () => win.getSelection()

/* ───────── Модулі ───────── */
const SRC = new URL('../src/renderer/src/', import.meta.url)
const dir = await mkdtemp(join(tmpdir(), 'kast-note-'))
const MODULES = { richText: 'components/richText.ts', noteBlocks: 'components/noteBlocks.ts', mediaBlocks: 'components/mediaBlocks.ts', videos: 'data/videos.ts', time: 'lib/time.ts' }
const rewrite = (js) =>
  js.replace(/(from\s+|import\s*\(\s*)(['"])([^'"]+)\2/g, (all, head, q, spec) => {
    const base = spec.split('/').pop()
    if (base === 'db' || base === 'dexie') return `${head}${q}./db.mjs${q}`
    if (base in MODULES) return `${head}${q}./${base}.mjs${q}`
    return all
  })
for (const [name, path] of Object.entries(MODULES)) {
  const src = await readFile(fileURLToPath(new URL(path, SRC)), 'utf8')
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
  await writeFile(join(dir, `${name}.mjs`), rewrite(js))
}
// Заглушка бази: у цих тестах до неї не звертаються, вона лише дає імпорту зв'язатися
const table = () => ({ get: async () => undefined, add: async () => {}, put: async () => {}, delete: async () => {}, toArray: async () => [], filter: () => ({ primaryKeys: async () => [], toArray: async () => [] }), where: () => ({ equals: () => ({ toArray: async () => [] }) }) })
await writeFile(
  join(dir, 'db.mjs'),
  `const table = ${table.toString()}\nexport const db = { videos: table(), files: table(), notes: table(), tasks: table() }\nexport default class Dexie {}\n`,
)
const load = (name) => import(pathToFileURL(join(dir, `${name}.mjs`)).href)
const R = await load('richText')
const M = await load('mediaBlocks')
const V = await load('videos')

/* ───────── Помічники ───────── */
const ID = '11111111-2222-4333-8444-555555555555'
const ID2 = '66666666-7777-4888-9999-aaaaaaaaaaaa'
const ID3 = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff'
const YT = 'https://youtu.be/dQw4w9WgXcQ'

function editor(html) {
  const e = document.createElement('div')
  e.contentEditable = 'true'
  e.innerHTML = html
  document.body.replaceChildren(e)
  return e
}
/** Згорнутий діапазон у текстовому вузлі, що містить needle, на позиції offset у ньому */
function caretIn(root, needle, offset) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const t = walker.currentNode
    if (t.data.includes(needle)) {
      const r = document.createRange()
      r.setStart(t, offset)
      r.collapse(true)
      return r
    }
  }
  throw new Error(`немає тексту «${needle}»`)
}
function caretAt(node, offset = 0) {
  const r = document.createRange()
  r.setStart(node, offset)
  r.collapse(true)
  return r
}
/** Курсор стоїть на самому початку рядка line */
function atLineStart(range, line) {
  assert.ok(range.collapsed, 'курсор має бути згорнутим')
  assert.ok(range.startContainer === line || line.contains(range.startContainer), 'курсор має бути в рядку під медіа')
  const before = document.createRange()
  before.selectNodeContents(line)
  before.setEnd(range.startContainer, range.startOffset)
  assert.equal(before.toString(), '', 'курсор має бути на початку рядка')
}
const rows = (e) => Array.from(e.children)
const isEmptyLine = (div) => div.tagName === 'DIV' && !div.dataset.block && !div.textContent.trim() && !!div.querySelector('br')
const img = (id = ID) => R.makeImage(id)
const parse = (html) => {
  const box = document.createElement('div')
  box.innerHTML = html
  return box
}

/* ───────── Блоки медіа (З1) ───────── */

test('К1: медіа посеред рядка ділить його, курсор — на початку другої половини', () => {
  const e = editor('<div>Привітсвіт</div>')
  const r = M.insertMedia(e, caretIn(e, 'Привіт', 6), [img()])
  const [a, block, b] = rows(e)
  assert.equal(rows(e).length, 3)
  assert.equal(a.textContent, 'Привіт')
  assert.ok(M.isMediaBlock(block))
  assert.equal(block.querySelector('.note-img').dataset.file, ID)
  assert.equal(b.textContent, 'світ')
  atLineStart(r, b)
})

test('К1: обидві половини зберігають стиль тексту й тип списку', () => {
  const e = editor('<div data-list="ul"><span style="font-weight: 800;">Привітсвіт</span></div>')
  M.insertMedia(e, caretIn(e, 'Привіт', 6), [img()])
  const [a, block, b] = rows(e)
  assert.ok(M.isMediaBlock(block))
  assert.equal(a.dataset.list, 'ul')
  assert.equal(b.dataset.list, 'ul')
  assert.equal(a.querySelector('span[style]')?.textContent, 'Привіт')
  assert.equal(b.querySelector('span[style]')?.textContent, 'світ')
  assert.equal(b.querySelector('span[style]').style.fontWeight, '800')
})

test('К2: у порожній рядок — блок замість рядка, під ним новий порожній рядок із курсором', () => {
  const e = editor('<div>a</div><div><br></div><div>b</div>')
  const r = M.insertMedia(e, caretAt(e.children[1], 0), [img()])
  const list = rows(e)
  assert.equal(list.length, 4)
  assert.equal(list[0].textContent, 'a')
  assert.ok(M.isMediaBlock(list[1]))
  assert.ok(isEmptyLine(list[2]))
  assert.equal(list[3].textContent, 'b')
  atLineStart(r, list[2])
})

test('К2: у кінці непорожнього рядка — блок після рядка, під ним порожній рядок із курсором', () => {
  const e = editor('<div>abc</div>')
  const r = M.insertMedia(e, caretIn(e, 'abc', 3), [img()])
  const list = rows(e)
  assert.equal(list.length, 3)
  assert.equal(list[0].textContent, 'abc')
  assert.ok(M.isMediaBlock(list[1]))
  assert.ok(isEmptyLine(list[2]))
  atLineStart(r, list[2])
})

test('К3: три фото — три блоки поспіль у тому ж порядку, курсор під останнім', () => {
  const e = editor('<div>x</div>')
  const r = M.insertMedia(e, caretIn(e, 'x', 1), [img(ID), img(ID2), img(ID3)])
  const list = rows(e)
  assert.equal(list.length, 5)
  assert.deepEqual(list.slice(1, 4).map((b) => (M.isMediaBlock(b) ? b.querySelector('.note-img').dataset.file : null)), [ID, ID2, ID3])
  assert.ok(isEmptyLine(list[4]))
  atLineStart(r, list[4])
})

test('К4: після медіа, заготовки чи роздільника в кінці нотатки завжди є рядок; повтор нічого не змінює', () => {
  for (const last of [() => M.makeMediaBlock(img()), () => M.makePending('image'), () => parse('<div data-block="divider" contenteditable="false"></div>').firstChild]) {
    const e = editor('<div>x</div>')
    e.appendChild(last())
    M.ensureTrailingLine(e)
    assert.equal(rows(e).length, 3)
    assert.ok(isEmptyLine(rows(e)[2]))
    M.ensureTrailingLine(e)
    assert.equal(rows(e).length, 3)
  }
  const e = editor('<div>текст</div>')
  M.ensureTrailingLine(e)
  assert.equal(e.innerHTML, '<div>текст</div>')
})

test('К5: makeMediaBlock — розмітка з контракту', () => {
  const block = M.makeMediaBlock(img(), { width: 60, caption: 'Підпис', align: 'center' })
  assert.equal(block.tagName, 'DIV')
  assert.equal(block.dataset.block, 'media')
  assert.equal(block.contentEditable, 'false')
  assert.equal(block.dataset.width, '60')
  assert.equal(block.style.textAlign, 'center')
  const media = block.querySelector('.note-img[data-file]')
  assert.equal(media.dataset.file, ID)
  assert.equal(media.style.width, '60%')
  const caption = block.querySelector('.note-caption')
  assert.equal(caption.textContent, 'Підпис')
  assert.equal(caption.contentEditable, 'true')
  assert.ok(block.querySelector('.note-media-resize'), 'є ручка ширини')
  const plain = M.makeMediaBlock(img())
  assert.ok(!plain.dataset.width || plain.dataset.width === '100', 'типова ширина — 100 %')
  assert.ok(M.isMediaBlock(plain))
  assert.ok(!M.isMediaBlock(parse('<div>текст</div>').firstChild))
  assert.equal(M.MIN_WIDTH, 25)
})

test('К5: setMediaWidth обрізає до 25–100 і округлює', () => {
  const block = M.makeMediaBlock(img())
  const media = block.querySelector('.note-img')
  assert.equal(M.setMediaWidth(block, 10), 25)
  assert.equal(block.dataset.width, '25')
  assert.equal(media.style.width, '25%')
  assert.equal(M.setMediaWidth(block, 150), 100)
  assert.equal(M.setMediaWidth(block, 47.6), 48)
  assert.equal(block.dataset.width, '48')
  assert.equal(media.style.width, '48%')
})

/* ───────── Розмітка (З1) ───────── */

const STRIPPED = /note-media-drag|note-media-resize|contenteditable|\ssrc=|media-pending/

test('К6: фото, відео за посиланням і відео з диска переживають збереження й відкриття', () => {
  const e = editor('<div>до</div>')
  const photo = M.makeMediaBlock(img(), { width: 60, caption: 'Підпис', align: 'center' })
  photo.querySelector('.note-caption').innerHTML = '<span style="font-weight: 800;">жир</span> текст'
  e.append(photo, M.makeMediaBlock(R.makeVideo(YT), { width: 80 }), M.makeMediaBlock(R.makeLocalVideo(ID2), { caption: 'Моє відео' }), parse('<div>після</div>').firstChild)
  const s1 = R.serialize(e)
  assert.doesNotMatch(s1, STRIPPED)
  assert.match(s1, new RegExp(`data-file="${ID}"`))
  assert.match(s1, /data-url="https:\/\/youtu\.be\/dQw4w9WgXcQ"/)
  assert.match(s1, new RegExp(`data-local="${ID2}"`))
  assert.match(s1, /data-width="60"/)
  assert.match(s1, /text-align: center/)
  assert.match(s1, /жир/)
  const again = editor(R.sanitize(s1))
  assert.equal(R.serialize(again), s1)
  const blocks = rows(again).filter((b) => b.dataset.block === 'media')
  assert.equal(blocks.length, 3)
  for (const b of blocks) {
    assert.equal(b.contentEditable, 'false')
    assert.equal(b.querySelector('.note-caption')?.contentEditable ?? 'true', 'true')
    assert.ok(b.querySelector('.note-media-resize'), 'ручки ширини повертаються')
  }
  assert.equal(blocks[0].querySelector('.note-caption span[style]').style.fontWeight, '800')
  assert.equal(blocks[0].querySelector('.note-img').style.width, '60%')
})

test('К6: тимчасові стани редактора (виділено, підпис, файлу немає, грає) не потрапляють у збережене', () => {
  const e = editor('')
  const block = M.makeMediaBlock(R.makeLocalVideo(ID2), { caption: 'x' })
  block.classList.add('is-selected', 'is-captioning', 'is-resizing')
  block.querySelector('.note-img').classList.add('is-missing', 'is-playing', 'is-moving')
  e.append(block)
  const saved = R.serialize(e)
  assert.doesNotMatch(saved, /is-(selected|captioning|resizing|missing|playing|moving)/)
  assert.match(saved, /class="note-img note-video"/)
})

test('К7: sanitize відкидає зламані медіа й чужі атрибути, ширину обрізає', () => {
  const out = (html) => parse(R.sanitize(html))
  assert.equal(out(`<div data-block="media"><span class="note-img" data-file="nope"></span></div>`).querySelector('[data-block="media"]'), null)
  assert.equal(out(`<div data-block="media"><span class="note-img note-video" data-local="../../x"></span></div>`).querySelector('[data-block="media"], [data-local]'), null)
  assert.equal(out(`<div data-block="media"><span class="note-img note-video" data-url="https://example.com/page"></span></div>`).querySelector('[data-block="media"], .note-video'), null)
  const evil = out(`<div data-block="media" onclick="x()" class="evil" data-width="5"><span class="note-img" data-file="${ID}" onerror="y()"></span></div>`)
  const block = evil.querySelector('[data-block="media"]')
  assert.ok(block)
  assert.equal(block.getAttribute('onclick'), null)
  assert.equal(block.querySelector('[onerror]'), null)
  assert.ok(!block.classList.contains('evil'))
  assert.equal(block.dataset.width, '25')
  for (const w of ['300', 'abc']) {
    const b = out(`<div data-block="media" data-width="${w}"><span class="note-img" data-file="${ID}"></span></div>`).querySelector('[data-block="media"]')
    assert.equal(b.dataset.width ?? '100', '100', `data-width="${w}"`)
  }
})

test('К8: старі фото й відео в тексті лишаються на місці', () => {
  const html = `<div>текст<span class="note-img" data-file="${ID}" data-size="s" data-wrap="left"></span> далі</div><div>x<span class="note-img note-video" data-url="${YT}" data-size="l" data-wrap="block"></span></div>`
  const box = parse(R.sanitize(html))
  const photo = box.querySelector('.note-img[data-file]')
  assert.equal(photo.parentElement, box.children[0])
  assert.equal(photo.dataset.size, 's')
  assert.equal(photo.dataset.wrap, 'left')
  const video = box.querySelector('.note-video')
  assert.equal(video.parentElement, box.children[1])
  assert.equal(video.dataset.size, 'l')
  assert.equal(video.dataset.wrap, 'block')
  assert.equal(box.querySelector('[data-block="media"]'), null)
})

test('К8: «Окремим блоком» виносить старе фото з рядка, ширина з розміру', () => {
  for (const [size, width] of [['s', '33'], ['m', '50'], ['l', '100']]) {
    const e = editor(R.sanitize(`<div>до<span class="note-img" data-file="${ID}" data-size="${size}" data-wrap="left"></span>після</div>`))
    const block = M.toMediaBlock(e, e.querySelector('.note-img'))
    const [a, b, c] = rows(e)
    assert.equal(rows(e).length, 3)
    assert.equal(a.textContent, 'до')
    assert.equal(b, block)
    assert.ok(M.isMediaBlock(block))
    assert.equal(block.querySelector('.note-img').dataset.file, ID)
    assert.equal(block.dataset.width ?? '100', width, `розмір ${size}`)
    assert.equal(c.textContent, 'після')
  }
})

test('К9: простий текст і пошук бачать підпис, блок без підпису рядка не дає', () => {
  const e = editor('<div>Рядок</div>')
  e.append(M.makeMediaBlock(img()), parse('<div>Кінець</div>').firstChild)
  assert.equal(R.plainText(e), 'Рядок\nКінець')
  const e2 = editor('<div>Рядок</div>')
  e2.append(M.makeMediaBlock(img(), { caption: 'Мій підпис' }), parse('<div>Кінець</div>').firstChild)
  assert.equal(R.plainText(e2), 'Рядок\nМій підпис\nКінець')
  assert.equal(R.findAll(e2, 'підпис').length, 1)
  const e3 = editor('')
  e3.append(M.makeMediaBlock(R.makeVideo(YT), { caption: 'Про відео' }))
  assert.equal(R.plainText(e3), `${YT}\nПро відео`)
})

/* ───────── Клавіші, заготовка, посилання (З1) ───────── */

test('К10: mediaBefore знаходить медіа одразу над рядком', () => {
  const e = editor('<div>a</div>')
  const block = M.makeMediaBlock(img())
  const b = parse('<div>b</div>').firstChild
  e.append(block, b)
  assert.equal(M.mediaBefore(b), block)
  assert.equal(M.mediaBefore(e.children[0]), null)
})

test('К10: Backspace під медіа: порожній рядок зникає, медіа лишається', () => {
  const e = editor('<div>a</div>')
  const block = M.makeMediaBlock(img())
  const line = parse('<div><br></div>').firstChild
  e.append(block, line)
  assert.equal(M.backspaceIntoMedia(e, line), block)
  assert.ok(!e.contains(line))
  assert.ok(e.contains(block))
})

test('К10: Backspace під медіа: непорожній рядок не змінюється, медіа не видаляється', () => {
  const e = editor('<div>a</div>')
  const block = M.makeMediaBlock(img())
  const line = parse('<div>текст</div>').firstChild
  e.append(block, line)
  assert.equal(M.backspaceIntoMedia(e, line), block)
  assert.ok(e.contains(line))
  assert.equal(line.textContent, 'текст')
  assert.ok(e.contains(block))
  assert.equal(M.backspaceIntoMedia(e, e.children[0]), null)
})

test('К10: lineAfter повертає або створює рядок тексту під медіа', () => {
  const e = editor('')
  const first = M.makeMediaBlock(img(ID))
  const second = M.makeMediaBlock(img(ID2))
  const text = parse('<div>далі</div>').firstChild
  e.append(first, second, text)
  assert.equal(M.lineAfter(e, second), text)
  const between = M.lineAfter(e, first)
  assert.equal(between.previousElementSibling, first)
  assert.equal(between.nextElementSibling, second)
  assert.ok(isEmptyLine(between))
  const e2 = editor('')
  const last = M.makeMediaBlock(img())
  e2.append(last)
  const made = M.lineAfter(e2, last)
  assert.equal(made.previousElementSibling, last)
  assert.ok(isEmptyLine(made))
})

test('К11: заготовка «/фото» і «/відео» — кнопки, поле посилання, не зберігається', () => {
  const photo = M.makePending('image')
  assert.equal(photo.dataset.block, 'media-pending')
  assert.equal(photo.dataset.kind, 'image')
  assert.equal(photo.contentEditable, 'false')
  assert.ok(Array.from(photo.querySelectorAll('button')).some((b) => b.textContent.includes('Завантажити')))
  const video = M.makePending('video')
  assert.equal(video.dataset.kind, 'video')
  assert.ok(Array.from(video.querySelectorAll('button')).some((b) => b.textContent.includes('Завантажити')))
  assert.ok(Array.from(video.querySelectorAll('button')).some((b) => b.textContent.includes('Вставити')))
  assert.equal(video.querySelector('input')?.getAttribute('placeholder'), 'Вставте посилання на відео')
  const e = editor('<div>a</div>')
  e.append(photo, parse('<div>b</div>').firstChild)
  const saved = R.serialize(e)
  assert.doesNotMatch(saved, /media-pending|Завантажити/)
  assert.match(saved, /<div>a<\/div>/)
  assert.match(saved, /<div>b<\/div>/)
})

test('К11: fillPending ставить медіа на місце заготовки, курсор — під ними', () => {
  const e = editor('<div>a</div>')
  const pending = M.makePending('image')
  e.append(pending)
  const r = M.fillPending(e, pending, [img(ID), img(ID2)])
  assert.ok(!e.contains(pending))
  const list = rows(e)
  assert.equal(list[0].textContent, 'a')
  assert.deepEqual(list.slice(1, 3).map((b) => (M.isMediaBlock(b) ? b.querySelector('.note-img').dataset.file : null)), [ID, ID2])
  assert.ok(list[3] && !M.isMediaBlock(list[3]))
  atLineStart(r, list[3])
})

test('К12: посилання на відео саме в рядку — блок, посеред тексту — чип', () => {
  assert.equal(M.videoLinkTarget(parse(`<div>${YT}</div>`).firstChild, YT), 'block')
  assert.equal(M.videoLinkTarget(parse(`<div> ${YT} </div>`).firstChild, YT), 'block')
  assert.equal(M.videoLinkTarget(parse(`<div>дивись ${YT}</div>`).firstChild, YT), 'chip')
})

/* ───────── Відео з диска (З2) ───────── */

test('К13: checkVideoFile — лише відео до 500 МБ, причина українською', () => {
  assert.equal(V.MAX_VIDEO, 500 * 1024 * 1024)
  assert.equal(V.checkVideoFile({ type: 'video/mp4', size: 10 }), null)
  assert.equal(V.checkVideoFile({ type: 'video/webm', size: V.MAX_VIDEO }), null)
  assert.equal(V.checkVideoFile({ type: 'video/mp4', size: V.MAX_VIDEO + 1 }), 'Відео більше за 500 МБ')
  assert.equal(V.checkVideoFile({ type: 'image/png', size: 10 }), 'Це не відео')
  assert.equal(V.checkVideoFile({ type: '', size: 10 }), 'Це не відео')
})

test('К13: localVideoIds — id локальних відео з HTML, без фото й посилань', () => {
  const html = `<div data-block="media"><span class="note-img note-video" data-local="${ID}"></span></div><div data-block="media"><span class="note-img" data-file="${ID2}"></span></div><div><span class="note-img note-video" data-url="${YT}"></span></div><div data-block="media"><span class="note-img note-video" data-local="${ID3}"></span></div><div data-block="media"><span class="note-img note-video" data-local="${ID}"></span></div>`
  assert.deepEqual([...new Set(V.localVideoIds(html))].sort(), [ID, ID3].sort())
  assert.deepEqual(V.localVideoIds('<div>без відео</div>'), [])
})

test('К14: таблиця videos у базі (версія 4) і поза синхронізацією', async () => {
  const dbSrc = await readFile(fileURLToPath(new URL('data/db.ts', SRC)), 'utf8')
  assert.match(dbSrc, /version\(4\)\.stores\(\{\s*videos:\s*'id, owner'\s*\}\)/)
  const engine = await readFile(fileURLToPath(new URL('sync/engine.ts', SRC)), 'utf8')
  assert.doesNotMatch(engine, /videos/)
})
