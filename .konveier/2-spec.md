# Специфікація: фото й відео в блокноті, як у Notion
Версія: 2 · Бриф: `1-brif.md`

## Огляд
Фото й відео в нотатці стають **окремим блоком** — рядком верхнього рівня редактора `<div data-block="media">`, а не плаваючим `span` усередині рядка тексту. Під блоком завжди можна писати: вставка ділить рядок, курсор ставиться в рядок під медіа, наприкінці нотатки після медіа завжди є порожній рядок. У блоку є ширина (тягнути за край, 25–100 %), підпис і плашка-заготовка з меню «/» («Фото», «Відео»). Відео з диска зберігаються лише локально (нова таблиця Dexie `videos`, без синхронізації). Уся логіка DOM винесена в чисті модулі (`mediaBlocks.ts`, `richText.ts`), які тестуються в Node через happy-dom; React-компонент `RichNote.tsx` лише викликає їх.

## Розмітка (контракт для всіх задач)
```html
<!-- Блок медіа: рядок верхнього рівня редактора -->
<div data-block="media" contenteditable="false" data-width="60" style="text-align:center">
  <span class="note-img" data-file="<uuid>" style="width:60%">…</span>          <!-- фото -->
  <!-- або <span class="note-img note-video" data-url="https://…">…</span>        відео за посиланням -->
  <!-- або <span class="note-img note-video" data-local="<uuid>">…</span>        відео з диска -->
  <div class="note-caption" contenteditable="true" data-placeholder="Підпис">текст підпису</div>
</div>

<!-- Заготовка з меню «/»: не зберігається -->
<div data-block="media-pending" data-kind="image|video" contenteditable="false">…кнопки…</div>
```
- У збереженому HTML (`serialize`): `data-block="media"`, `data-width` (ціле 25–100; 100 — можна не писати), `style="text-align"` (center/right), медіа-`span` з `data-file` | `data-url` | `data-local`, підпис `<div class="note-caption">` лише з текстом і `<span style>` (без `contenteditable`). Ручки (`.note-media-drag`, `.note-media-resize`), `src`, плеєри, `media-pending` — не зберігаються.
- `sanitize` відновлює `contenteditable`, ручки, `style.width` з `data-width`, підпис робить редагованим. Невідомі атрибути відкидаються. `data-width` поза 25–100 обрізається до меж; не число — 100.
- Старі медіа всередині рядка тексту (`<div>текст<span class="note-img" data-size data-wrap>`) **не мігруються** — показуються як є.

## Контракт інтерфейсу для хвилі 2 (З3 ↔ З4)
Будову блоку дає З1 (уже в гілці): `div[data-block=media]` → діти в порядку `span.note-media-resize[data-side=left]`, `span.note-img` (`style.width = N%`; усередині — `img` або `.note-video-frame` і стара ручка `.note-media-drag`), `span.note-media-resize[data-side=right]`, `div.note-caption[data-placeholder="Підпис"]`. Вирівнювання — `style.textAlign` блоку (center/right). Заготовка: `div[data-block=media-pending][data-kind]` → `span.note-pending-title`, `button[data-act=upload]`, для відео ще `input.note-pending-link` і `button[data-act=link]`.

Класи станів (ставить і знімає З3, стилізує З4; `serialize` їх не зберігає):
| Клас | Де | Коли |
|---|---|---|
| `is-selected` | блок | клік по медіа або Backspace під ним (К20); Esc/клік деінде знімає |
| `is-captioning` | блок | «Підпис» у меню; знімається на blur підпису, якщо він порожній (порожній підпис З3 чистить до `:empty`, без `<br>`) |
| `is-resizing` | блок | поки тягнуть ручку ширини |
| `is-missing` | `span.note-video` | локального відео немає на пристрої; З3 кладе в `.note-video-frame` `<span class="note-video-missing">Відео на іншому пристрої</span>` |
| `is-playing` | `span.note-video` | як зараз; для локального — `<video src=blob controls autoplay playsinline>` у `.note-video-frame` |

Правила вигляду (З4):
- Блок — flex-рядок: `[ручка][медіа][ручка]`, підпис — окремим рядком на всю ширину (`flex-basis: 100%`); `justify-content` за вирівнюванням блоку. Медіа в блоці — без float, без `data-size`-ширини, кутові радіуси як у фото зараз.
- `.note-media-drag` усередині блоку схована (блок переносять ручкою ⋮⋮ рядка); у старих фото в тексті — як була.
- Ручки ширини: нульова ширина, видимий «язичок» по центру краю медіа; видно на hover блоку, `.is-selected`, `.is-resizing`; `cursor: ew-resize`; на дотик — зона 44 px. У `[aria-readonly=true]` — сховані.
- Підпис: прихований, якщо `:empty` і блок без `.is-captioning`; порожній у фокусі — плейсхолдер з `data-placeholder`.
- Заготовка — плашка на всю ширину з назвою, кнопкою «Завантажити» і (для відео) полем + «Вставити».

Точки входу: `RichNoteHandle.insertMedia(files)` (заглушка вже в гілці, реалізує З3); `Attachments.tsx` експортує `pickMedia(onFiles)` (accept `image/*,video/*`), `useImageDrop` пропускає і відео-файли (З4).

## Рішення
| Рішення | Чому | Відкинуто |
|---|---|---|
| Медіа — рядок верхнього рівня `div[data-block=media]` | Як у Notion; текст після медіа завжди в окремому рядку; працюють наявні ручка ⋮⋮ рядка, перенесення й вирівнювання рядків | Лишити `span` у тексті з `float` — саме це ламає введення |
| Логіка в `components/mediaBlocks.ts` (чистий DOM) | Можна покрити тестами в Node + happy-dom; `RichNote.tsx` і так 1750 рядків | Писати логіку прямо в компоненті |
| Ширина у % (`data-width`), за замовчуванням 100 | Не залежить від ширини вікна й телефона | Пікселі; три фіксовані розміри s/m/l |
| Підпис — `div.note-caption` усередині блоку | Зберігається разом із нотаткою, потрапляє в пошук і простий текст | Окреме поле в базі |
| Відео з диска — Dexie-таблиця `videos` (Blob), поза синхронізацією | Великі файли не забивають хмару; працює і в Electron, і на Android | Supabase Storage (поза межами брифу); файли в папці userData (не працює на Android) |
| Заготовка «/» — DOM-елемент, який не зберігається | Не лишає «сміття» в нотатці, якщо її покинули | Зберігати порожній блок |
| Старі `float`-фото не мігрувати; у меню — «Окремим блоком» | Бриф: показувати як є; перетворення — одним кліком | Автоміграція всіх нотаток (ризик зламати верстку) |
| Посилання на відео: саме в рядку → блок відео; посеред тексту → чип-посилання | Не рве речення; з чипа — «Показати як відео» | Завжди блок |
| Тести DOM — happy-dom (dev), збірка TS для тестів — esbuild (вже є через vite) | Без змін у збірці додатка | jsdom (важчий) |

## Критерії приймання
Модуль `M` = `src/renderer/src/components/mediaBlocks.ts`, `R` = `src/renderer/src/components/richText.ts`.

- **К1** — `M.insertMedia(editor, range, [box])`, коли курсор посеред рядка «Привіт|світ»: рядок ділиться на `<div>Привіт</div>`, блок медіа, `<div>світ</div>`; повертається згорнутий Range на початку рядка «світ». Стилі рядка (`span style`) і тип списку зберігаються в обох половинах. Перевірка: авто
- **К2** — `insertMedia` у порожній рядок: порожній рядок замінюється блоком медіа, під ним новий порожній рядок `<div><br></div>`, курсор у ньому. Курсор у кінці непорожнього рядка: блок іде після рядка, під блоком новий порожній рядок. Перевірка: авто
- **К3** — `insertMedia` з трьома медіа: три блоки поспіль у тому ж порядку, під останнім — рядок тексту, курсор там; між блоками порожніх рядків немає. Перевірка: авто
- **К4** — `M.ensureTrailingLine(editor)`: якщо останній рядок — медіа, заготовка чи роздільник, додає `<div><br></div>`; повторний виклик нічого не змінює; на нотатці, що закінчується текстом, нічого не змінює. Перевірка: авто
- **К5** — `M.makeMediaBlock(box, { width?, caption?, align? })` створює розмітку з контракту; `M.setMediaWidth(block, n)` обрізає до 25–100, округлює до цілого, пише `data-width` і `style.width` медіа. Перевірка: авто
- **К6** — `R.serialize` → `R.sanitize` → `R.serialize` для блоку медіа (фото, відео-посилання, локальне відео) дає той самий HTML: зберігаються id/URL, ширина, вирівнювання, підпис (зі стилями тексту); у збереженому HTML немає `.note-media-drag`, `.note-media-resize`, `src`, `contenteditable`, `media-pending`. Перевірка: авто
- **К7** — `R.sanitize` відкидає: блок медіа без валідного медіа всередині, `data-local` не у форматі uuid, `data-url`, яке не розпізнає `parseVideo`, чужі атрибути (`onclick`, чужі `class`); `data-width="5"` → 25, `"300"` → 100, `"abc"` → 100. Перевірка: авто
- **К8** — Стара розмітка (фото/відео-`span` з `data-size`/`data-wrap` усередині рядка тексту) після `sanitize` лишається там само з тими самими `data-size`/`data-wrap`. `M.toMediaBlock(editor, legacyBox)` виносить його в окремий блок між половинами рядка (як у К1), ширина з `data-size`: s→33, m→50, l→100. Перевірка: авто
- **К9** — `R.plainText`: блок медіа без підпису не дає рядка; з підписом — рядок із текстом підпису; блок відео-посилання — URL (і підпис наступним рядком, якщо є). `R.findAll(editor, 'слово')` знаходить слово в підписі. Перевірка: авто
- **К10** — Клавіші біля медіа: `M.mediaBefore(line)` повертає блок медіа одразу над рядком (або null). `M.backspaceIntoMedia(editor, line)`: порожній рядок під медіа видаляється, повертається блок медіа (його виділити, не видаляти); непорожній — рядок не змінюється, повертається блок медіа. `M.lineAfter(editor, block)` повертає рядок тексту одразу під блоком, а якщо там немає рядка тексту — створює `<div><br></div>`. Перевірка: авто
- **К11** — Заготовка: `M.makePending('image' | 'video')` має `data-block="media-pending"`, `data-kind`, кнопку «Завантажити» (і для відео — поле з placeholder «Вставте посилання на відео» та кнопку «Вставити»); `serialize` її не зберігає; `M.fillPending(editor, pending, [box…])` замінює заготовку блоками медіа і повертає курсор у рядок під ними. Перевірка: авто
- **К12** — `M.videoLinkTarget(line, url)`: якщо рядок, крім цього URL, порожній — `'block'`, інакше — `'chip'`. Перевірка: авто
- **К13** — `src/renderer/src/data/videos.ts`: `checkVideoFile({ type, size })` пропускає `video/*` до 500 МБ включно (повертає `null`), на решту повертає причину українською (`'Це не відео'`, `'Відео більше за 500 МБ'`); `localVideoIds(html)` повертає id з `data-local` усіх відео в HTML (для прибирання невикористаних). Перевірка: авто
- **К14** — База: `db.ts` має версію 4 з таблицею `videos: 'id, owner'`; у `sync/engine.ts` немає згадок `videos`. Перевірка: авто (статична перевірка вихідного коду)
- **К15** — У запущеному додатку: Ctrl+V скріншота посеред рядка → фото окремим блоком на всю ширину, курсор під ним, набраний текст іде під фото; те саме для перетягування файлу й «Додати фото чи відео». Перевірка: ручна (pnpm dev, браузерна панель)
- **К16** — Ширина: тягну ручку на краю фото/відео → ширина змінюється плавно, після закриття й відкриття нотатки зберігається; у меню фото немає рядів «Обтікання текстом» і «Розмір». Перевірка: ручна
- **К17** — Підпис: пункт меню «Підпис» показує поле під медіа і ставить туди курсор; Enter у підписі переводить курсор у рядок під блоком; порожній підпис не видно, коли поле не у фокусі. Перевірка: ручна
- **К18** — «/фото» і «/відео» вставляють заготовку на місці рядка; «Завантажити» відкриває вибір файлу, вибраний файл замінює заготовку; посилання у полі відео + Enter/«Вставити» → блок відео; Esc або Backspace на заготовці прибирає її. Перевірка: ручна
- **К19** — Відео з диска: додається (меню, «/відео», перетягування, Ctrl+V файлу), грає в нотатці; після перезапуску додатка грає; запис у нотатці на пристрої без файлу показує «Відео на іншому пристрої»; файл понад 500 МБ — сповіщення з причиною. Перевірка: ручна
- **К20** — Клавіатура: клік по медіа виділяє блок (кільце); Enter → новий рядок під ним; Backspace/Delete → прибрати зі «Скасувати»; Backspace на початку рядка під медіа не видаляє медіа мовчки (К10); стрілки вгору/вниз проходять повз медіа. Перевірка: ручна
- **К21** — Заблокована нотатка: немає ручок ширини, підпис не редагується, заготовки не вставляються. Стара нотатка з фото «з обтіканням» відкривається без втрат; у її меню є «Окремим блоком». Перевірка: ручна
- **К22** — `pnpm typecheck`, `pnpm test:notebook`, `pnpm test:freelance`, `pnpm test:mobile`, `pnpm test:gtasks`, `pnpm audit:design` — зелені. Перевірка: авто

## Задачі

### З0 — Тестова обв'язка (етап 3, до коду)
- Хвиля: 0 (етап 3)
- Файли: `package.json` (dev-залежність `happy-dom`, скрипт `test:notebook`), `pnpm-lock.yaml`, `scripts/test-notebook.mjs` (новий), заглушки `src/renderer/src/components/mediaBlocks.ts` і `src/renderer/src/data/videos.ts` (лише сигнатури з `throw new Error('Не реалізовано')`)
- Закриває: інфраструктуру для К1–К14, К22
- Нотатки: `scripts/test-notebook.mjs` збирає модулі через esbuild (alias `@` → `src/renderer/src`, `db`/Dexie — заглушка), реєструє глобали happy-dom.

### З1 — Блоки медіа й розмітка
- Хвиля: 1
- Залежить від: З0
- Файли (власність): `src/renderer/src/components/mediaBlocks.ts`, `src/renderer/src/components/richText.ts`, `src/renderer/src/components/mediaMove.ts`
- Читати можна: `src/renderer/src/components/noteBlocks.ts`, `src/renderer/src/components/RichNote.tsx`
- Закриває: К1–К12
- Тести: `scripts/test-notebook.mjs` (розділи «блоки медіа», «розмітка», «клавіші»)
- Нотатки для виконавця:
  - Експорти `mediaBlocks.ts`: `MIN_WIDTH = 25`, `isMediaBlock(node)`, `makeMediaBlock(box, opts?)`, `insertMedia(editor, range, boxes): Range`, `ensureTrailingLine(editor)`, `setMediaWidth(block, n)`, `mediaBefore(line)`, `backspaceIntoMedia(editor, line)`, `lineAfter(editor, block)`, `makePending(kind)`, `fillPending(editor, pending, boxes): Range`, `toMediaBlock(editor, legacyBox): HTMLElement`, `videoLinkTarget(line, url)`.
  - `richText.ts`: `makeLocalVideo(id)`; `sanitize`/`serialize`/`plainText`/`findAll` за контрактом; `makeImage`/`makeVideo` лишаються для старої розмітки. Ручка ширини — `<span class="note-media-resize" data-side="left|right">`, додається в `sanitize`/`makeMediaBlock`, вирізається в `serialize`.
  - `mediaMove.ts`: перенесення блоку медіа — цілим рядком (між рядками верхнього рівня), Alt+↑/↓ — на рядок вище/нижче.
  - Без React і без звернень до `db`.

### З2 — Локальні відео
- Хвиля: 1
- Залежить від: З0
- Файли (власність): `src/renderer/src/data/videos.ts`, `src/renderer/src/data/db.ts`, `src/renderer/src/App.tsx`
- Читати можна: `src/renderer/src/data/files.ts`, `src/renderer/src/sync/engine.ts`
- Закриває: К13, К14
- Тести: `scripts/test-notebook.mjs` (розділ «відео з диска»)
- Нотатки для виконавця:
  - `db.ts`: `VideoRec { id, owner, blob: Blob, name, type, size, createdAt }`, `this.version(4).stores({ videos: 'id, owner' })`. У `sync/engine.ts` нічого не додавати.
  - `videos.ts`: `MAX_VIDEO = 500 * 1024 * 1024`, `checkVideoFile(f)`, `addVideos(owner, files): Promise<{ ids: string[]; rejected: string[] }>`, `videoUrl(id): Promise<string | null>` (object URL з кешем), `localVideoIds(html)`, `cleanupVideos()` — видаляє записи старші 30 днів, на які не посилається жодна нотатка чи задача (як `cleanupFiles`).
  - `App.tsx`: викликати `cleanupVideos()` поруч із `cleanupFiles()`.

### З3 — Редактор: вставка, клавіші, ширина, підпис, заготовки
- Хвиля: 2
- Залежить від: З1, З2
- Файли (власність): `src/renderer/src/components/RichNote.tsx`, `src/renderer/src/components/noteBlocks.ts`, `src/renderer/src/components/SlashMenu.tsx`
- Читати можна: усе з З1, З2
- Закриває: К15–К21 (логіка)
- Тести: ручні К15–К21 (+ К22)
- Нотатки для виконавця:
  - `RichNoteHandle`: додати `insertMedia(files: File[])` (фото → `addImages`, відео → `addVideos`, відхилені — тост з причиною); `insertImages` лишити як псевдонім.
  - Усі шляхи вставки (Ctrl+V, перетягування, меню, «/») → `insertMedia` з `mediaBlocks.ts`; після кожної зміни — `ensureTrailingLine`.
  - `noteBlocks.ts`: пункт `video` («Відео», іконка `play`, ключі «відео video mp4 youtube»); `image` → заготовка, а не одразу діалог.
  - Меню фото/відео: прибрати ряди «Розмір» і «Обтікання»; додати «Підпис»; для старих медіа в тексті — «Окремим блоком» (`toMediaBlock`).
  - Ручка ⋮⋮ рядка на блоці медіа: перетягнути — як рядок; клік — меню медіа (не «Перетворити на»).
  - Заблокована нотатка: підписи `contentEditable=false`, ручки ширини не працюють.
  - Локальне відео: `videoUrl(id)` → `<video controls>`; немає файлу → «Відео на іншому пристрої».
  - `<input type=file accept="image/*,video/*">`.

### З4 — Вигляд блоків медіа й точки входу
- Хвиля: 2
- Залежить від: З1
- Файли (власність): `src/renderer/src/index.css` (лише розділ медіа), `src/renderer/src/components/noteMedia.css`, `src/renderer/src/components/Attachments.tsx`, `src/renderer/src/views/Notebook.tsx`, `src/renderer/src/flows/Focus.tsx`
- Читати можна: `src/renderer/src/components/RichNote.tsx`, `src/renderer/src/design-system/*`, `docs/design-markers.md`
- Закриває: К15–К18, К21 (вигляд і точки входу)
- Тести: ручні + `pnpm audit:design`
- Нотатки для виконавця:
  - Перед роботою — навичка `anti-slop-ui`; токени Karkas (`--color-paper`, `--color-canvas`, `--color-growth`…), радіуси концентричні.
  - CSS: `div[data-block=media]` (відступ 8 px згори/знизу, ширина медіа, вирівнювання рядка), `.note-media-resize` (вертикальна риска по центру краю, видно на hover/виділенні, `cursor: ew-resize`, на дотик 44 px), `.note-caption` (14 px, приглушений колір, плейсхолдер лише у фокусі), `.is-selected` (кільце `growth`), `[data-block=media-pending]` (плашка з кнопкою «Завантажити» і полем посилання), `.note-video.is-missing`.
  - `Attachments.tsx`: `pickImages` → `pickMedia` (accept `image/*,video/*`), `useImageDrop` приймає і відео; кнопка «Додати фото чи відео».
  - `Notebook.tsx`, `Focus.tsx`: виклики → `editorRef.current?.insertMedia(files)`, пункт меню «Додати фото чи відео».

## Хвилі
| Хвиля | Задачі | Паралельно |
|---|---|---|
| 0 (етап 3) | З0 — тести й заглушки | — |
| 1 | З1, З2 | так (різні файли) |
| 2 | З3, З4 | так (різні файли; спільний контракт — розмітка вище) |

## Покриття
| Критерій | Задачі | Тести |
|---|---|---|
| К1–К5 | З1 | `scripts/test-notebook.mjs` — блоки медіа |
| К6–К9 | З1 | `scripts/test-notebook.mjs` — розмітка |
| К10–К12 | З1 | `scripts/test-notebook.mjs` — клавіші, заготовка, посилання |
| К13 | З2 | `scripts/test-notebook.mjs` — відео з диска |
| К14 | З2 | `scripts/test-notebook.mjs` — статична перевірка db/engine |
| К15 | З3, З4 | ручна |
| К16 | З1, З3, З4 | ручна |
| К17 | З3, З4 | ручна |
| К18 | З1, З3, З4 | ручна |
| К19 | З2, З3 | ручна |
| К20 | З1, З3 | ручна |
| К21 | З3, З4 | ручна |
| К22 | усі | `pnpm typecheck` + усі `test:*` + `audit:design` |

## Команди
- Тести: `pnpm test:notebook` (новий: `node --test scripts/test-notebook.mjs`), `pnpm test:freelance`, `pnpm test:mobile`, `pnpm test:gtasks`
- Типи: `pnpm typecheck`
- Дизайн: `pnpm audit:design`
- Запуск: `pnpm dev`

## Зміни
- v1 — початкова версія
- v2 — розділ «Контракт інтерфейсу для хвилі 2»: будова блоку від З1, класи станів, правила вигляду; `serialize` не зберігає класи станів (новий тест у К6); заглушка `RichNoteHandle.insertMedia`
