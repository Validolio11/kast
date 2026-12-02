// Run: node --test scripts/test-freelance.mjs
// Фріланс: розбір рядка вводу, періоди, підсумки й темп пропозицій (src/renderer/src/data/freelanceStats.ts).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, writeFile, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'

const src = await readFile(fileURLToPath(new URL('../src/renderer/src/data/freelanceStats.ts', import.meta.url)), 'utf8')
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const file = join(await mkdtemp(join(tmpdir(), 'kast-fl-')), 'freelanceStats.mjs')
await writeFile(file, js)
const F = await import(pathToFileURL(file).href)

const DAY = 86_400_000
const NOW = new Date(2026, 11, 2, 12, 0) // середа, 2 грудня 2026
const S = { rate: 40, show: 'USD', connectPrice: 0.15, ignoreDays: 10 }
let n = 0
const deal = (p) => ({ type: 'deal', id: `d${++n}`, title: 't', platform: 'upwork', status: 'sent', inbound: 0, connects: 0, currency: 'USD', sentAt: NOW.getTime(), createdAt: 0, updatedAt: 0, deleted: 0, dirty: 0, ...p })
const money = (p) => ({ type: 'money', id: `m${++n}`, kind: 'income', platform: 'upwork', amount: 0, currency: 'USD', fee: 0, note: '', at: NOW.getTime(), createdAt: 0, updatedAt: 0, deleted: 0, dirty: 0, ...p })

test('рядок без знака — пропозиція; сума з $ — бюджет, голе число лишається в назві', () => {
  assert.deepEqual(F.parseEntry('3D лого анімація 300$ upwork'), { kind: 'proposal', title: '3D лого анімація', platform: 'upwork', amount: 300, currency: 'USD' })
  assert.deepEqual(F.parseEntry('Експлейнер для SaaS'), { kind: 'proposal', title: 'Експлейнер для SaaS' })
  assert.equal(F.parseEntry('Рілс 2 ролики').title, 'Рілс 2 ролики')
})

test('конекти словом; «4K» і «pop up» лишаються в назві', () => {
  assert.equal(F.parseEntry('лого 16 конектів').connects, 16)
  const k = F.parseEntry('Рілс 4K відео')
  assert.equal(k.connects, undefined)
  assert.equal(k.title, 'Рілс 4K відео')
  const up = F.parseEntry('Pop up анімація')
  assert.equal(up.platform, undefined)
  assert.equal(up.title, 'Pop up анімація')
  const p = F.parseEntry('лого 20 конектів fh')
  assert.equal(p.connects, 20)
  assert.equal(p.platform, 'fh')
  assert.equal(p.title, 'лого')
})

test('«+» — дохід, «−» — витрата з категорією; валюта словом чи знаком', () => {
  assert.deepEqual(F.parseEntry('+450$ upwork'), { kind: 'income', title: '', platform: 'upwork', amount: 450, currency: 'USD' })
  assert.deepEqual(F.parseEntry('+12000 грн прямий клієнт'), { kind: 'income', title: 'клієнт', platform: 'direct', amount: 12000, currency: 'UAH' })
  const e = F.parseEntry('-20$ реклама інстаграм')
  assert.equal(e.kind, 'expense')
  assert.equal(e.category, 'ads')
  assert.equal(e.amount, 20)
  assert.equal(F.parseEntry('−10 usd Freelancer Plus').category, 'subscription')
  assert.equal(F.parseEntry('–5$ кава').category, 'other')
  // Сума без валюти в грошах — валюта за замовчуванням
  const bare = F.parseEntry('+300')
  assert.equal(bare.amount, 300)
  assert.equal(bare.currency, undefined)
})

test('запрошення: клієнт прийшов сам', () => {
  const p = F.parseEntry('запрошення upwork моушн для лендингу')
  assert.equal(p.inbound, true)
  assert.equal(p.title, 'моушн для лендингу')
})

test('періоди: тиждень з понеділка, квартал, рік; торік — той самий період', () => {
  const w = F.periodRange('week', 0, NOW)
  assert.equal(new Date(w.from).getDay(), 1)
  assert.equal(new Date(w.from).getDate(), 30) // 30 листопада
  assert.equal(w.to - w.from, 7 * DAY)
  const m = F.periodRange('month', -1, NOW)
  assert.equal(new Date(m.from).getMonth(), 10)
  const q = F.periodRange('quarter', 0, NOW)
  assert.equal(new Date(q.from).getMonth(), 9)
  assert.equal(new Date(q.to).getFullYear(), 2027)
  const ly = F.periodRange('month', F.lastYearOffset('month', 0), NOW)
  assert.equal(new Date(ly.from).getFullYear(), 2025)
  assert.equal(new Date(ly.from).getMonth(), 11)
  assert.equal(F.rangeLabel('month', F.periodRange('month', 0, NOW)), 'Грудень 2026')
  assert.equal(F.rangeLabel('week', w), '30 листопада – 6 грудня')
  assert.equal(F.rangeLabel('quarter', q), 'IV квартал 2026')
})

test('пропозиція без відповіді сама стає проігнорованою через ignoreDays', () => {
  const old = deal({ sentAt: NOW.getTime() - 11 * DAY })
  assert.equal(F.effectiveStatus(old, NOW.getTime(), 10), 'ignored')
  assert.equal(F.effectiveStatus(deal({}), NOW.getTime(), 10), 'sent')
  assert.equal(F.effectiveStatus({ ...old, status: 'replied' }, NOW.getTime(), 10), 'replied')
})

test('підсумки: воронка, гроші, конекти, клієнти, валюта', () => {
  const r = F.periodRange('month', 0, NOW)
  const before = NOW.getTime() - 60 * DAY
  const deals = [
    deal({ connects: 16 }),
    deal({ connects: 16, status: 'replied' }),
    deal({ connects: 16, status: 'hired', hiredAt: NOW.getTime(), client: 'Acme', amount: 400 }),
    deal({ inbound: 1, platform: 'fiverr', status: 'done', hiredAt: NOW.getTime(), doneAt: NOW.getTime(), client: 'Bob', amount: 200 }),
    deal({ sentAt: before, status: 'done', hiredAt: before, client: 'acme ' }), // Acme наймав і раніше
    deal({ deleted: 1, connects: 99 }),
  ]
  const ms = [
    money({ amount: 400, fee: 40 }),
    money({ amount: 4000, currency: 'UAH', fee: 0, platform: 'direct' }), // $100
    money({ kind: 'expense', category: 'ads', amount: 20, platform: 'direct' }),
    money({ amount: 999, at: before }),
  ]
  const t = F.totals(deals, ms, S, r)
  assert.equal(t.proposals, 3)
  assert.equal(t.connects, 48)
  assert.equal(t.replied, 2)
  assert.equal(t.hiredFromProposals, 1)
  assert.equal(t.hires, 2)
  assert.equal(t.gross, 500)
  assert.equal(t.fees, 40)
  assert.equal(t.net, 460)
  assert.ok(Math.abs(t.spend.connects - 7.2) < 1e-9)
  assert.ok(Math.abs(t.profit - (460 - 7.2 - 20)) < 1e-9)
  assert.equal(t.repeatClients, 1)
  assert.equal(t.newClients, 1)
  assert.equal(t.avgCheck, 300)
  // Окремо по платформі
  const up = F.totals(deals, ms, S, r, { platform: 'upwork' })
  assert.equal(up.gross, 400)
  assert.equal(up.hires, 1)
  // У гривнях
  const uah = F.totals(deals, ms, { ...S, show: 'UAH' }, r)
  assert.equal(uah.gross, 20000)
})

test('дати статусів: вперед ставляться, назад стираються, «Скасувати» повертає як було', () => {
  const t0 = 1000
  const t1 = 2000
  const sent = { status: 'sent', repliedAt: null, hiredAt: null, doneAt: null }
  const hired = { ...sent, ...F.statusPatch(sent, 'hired', t0) }
  assert.deepEqual(hired, { status: 'hired', repliedAt: t0, hiredAt: t0, doneAt: null })
  // Назад у розмову — найму не було
  assert.deepEqual(F.statusPatch(hired, 'replied', t1), { status: 'replied', repliedAt: t0, hiredAt: null, doneAt: null })
  // Без відповіді після розмови пам'ятає відповідь, «Подано» — ні
  assert.equal(F.statusPatch(hired, 'ignored', t1).repliedAt, t0)
  assert.equal(F.statusPatch(hired, 'sent', t1).repliedAt, null)
  // Виконано, потім «Скасувати» в «Виконано» знову — дата виконання не зсувається
  const done = { ...hired, ...F.statusPatch(hired, 'done', t1) }
  assert.equal(done.doneAt, t1)
  assert.equal(F.statusPatch(done, 'done', 9999).doneAt, t1)
  assert.equal(F.statusPatch(done, 'hired', 9999).doneAt, null)
})

test('розмова, що не вийшла, лишається у відповідях воронки', () => {
  const t = F.totals([deal({ status: 'ignored', repliedAt: NOW.getTime() }), deal({})], [], S, F.periodRange('month', 0, NOW))
  assert.equal(t.proposals, 2)
  assert.equal(t.replied, 1)
})

test('ставка за годину: чистий дохід по завершених замовленнях / години', () => {
  const d = deal({ status: 'done', hiredAt: NOW.getTime(), doneAt: NOW.getTime() })
  const t = F.totals([d], [money({ amount: 500, fee: 50, dealId: d.id })], S, F.periodRange('month', 0, NOW), { minutesByDeal: new Map([[d.id, 300]]) })
  assert.equal(t.hours, 5)
  assert.equal(t.hourly, 90)
})

test('ставка за годину: неоплачене замовлення додає години, але не тягне ставку вниз', () => {
  const paid = deal({ status: 'done', hiredAt: NOW.getTime(), doneAt: NOW.getTime() })
  const unpaid = deal({ status: 'done', hiredAt: NOW.getTime(), doneAt: NOW.getTime() })
  const minutesByDeal = new Map([[paid.id, 180], [unpaid.id, 180]])
  const t = F.totals([paid, unpaid], [money({ amount: 300, dealId: paid.id })], S, F.periodRange('month', 0, NOW), { minutesByDeal })
  assert.equal(t.hours, 6)
  assert.equal(t.hourly, 100)
})

test('тисячі через пробіл: «+1 200 грн» — 1200, а «5 100$» у пропозиції — сума лише з валютою', () => {
  assert.deepEqual(F.parseEntry('+1 200 грн аванс'), { kind: 'income', title: 'аванс', amount: 1200, currency: 'UAH' })
  assert.equal(F.parseEntry('+1 500$').amount, 1500)
  assert.equal(F.parseEntry('−2 400 грн підписка').amount, 2400)
  assert.equal(F.parseEntry('+12 000').amount, 12000)
  const p = F.parseEntry('Промо 2 ролики 1 500$')
  assert.equal(p.amount, 1500)
  assert.equal(p.title, 'Промо 2 ролики')
  // Без валюти в пропозиції числа лишаються в назві як були
  assert.equal(F.parseEntry('Рілс 5 100 кадрів').title, 'Рілс 5 100 кадрів')
})

test('трійка перед «конектів» — кількість конектів, а не тисячі суми', () => {
  const buy = F.parseEntry('−$15 100 конектів')
  assert.equal(buy.kind, 'expense')
  assert.equal(buy.amount, 15)
  assert.equal(F.parseEntry('−15 100 конектів').amount, 15)
  const p = F.parseEntry('upwork $300 100 конектів')
  assert.equal(p.amount, 300)
  assert.equal(p.connects, 100)
  const big = F.parseEntry('лого $1 500 100 конектів')
  assert.equal(big.amount, 1500)
  assert.equal(big.connects, 100)
  assert.equal(big.title, 'лого')
})

test('купівля конектів — окрема категорія й не йде у витрати вдруге', () => {
  const buy = F.parseEntry('−$15 100 конектів')
  assert.equal(buy.category, 'connects')
  assert.equal(buy.connects, 100)
  assert.equal(F.parseEntry('−$15 конекти upwork').category, 'connects')
  assert.equal(F.parseEntry('−$20 реклама').category, 'ads')
  const r = F.periodRange('month', 0, NOW)
  const t = F.totals(
    [deal({ connects: 100 })],
    [money({ kind: 'expense', category: 'connects', amount: 15 }), money({ kind: 'expense', category: 'ads', amount: 20 })],
    S,
    r,
  )
  // 100 конектів × $0.15 — один раз, з пропозиції; купівля за $15 удруге не рахується
  assert.ok(Math.abs(t.spend.connects - 15) < 1e-9)
  assert.ok(Math.abs(t.spend.total - 35) < 1e-9)
})

test('результат заявки: прочитав, відповів, найняли, тиша', () => {
  const now = NOW.getTime()
  assert.equal(F.outcome(deal({}), now, 10), 'waiting')
  assert.equal(F.outcome(deal({ viewedAt: now }), now, 10), 'viewedWaiting')
  assert.equal(F.outcome(deal({ sentAt: now - 11 * DAY, viewedAt: now - 10 * DAY }), now, 10), 'viewedSilent')
  assert.equal(F.outcome(deal({ sentAt: now - 11 * DAY }), now, 10), 'silent')
  assert.equal(F.outcome(deal({ status: 'replied', repliedAt: now }), now, 10), 'talking')
  assert.equal(F.outcome(deal({ status: 'ignored', repliedAt: now }), now, 10), 'talkedNoHire')
  assert.equal(F.outcome(deal({ status: 'done', hiredAt: now }), now, 10), 'hired')
})

test('експорт для AI: лише заявки з текстом, нові зверху, з результатом і цитатою', () => {
  const now = NOW.getTime()
  const out = F.pitchExport(
    [
      deal({ title: 'Лого', pitch: 'Привіт!\nЗроблю за 3 дні.', status: 'hired', hiredAt: now, amount: 300, client: 'Acme', connects: 16, sentAt: now - DAY }),
      deal({ title: 'Рілс', pitch: 'Маю схожий кейс', viewedAt: now, sentAt: now - 20 * DAY }),
      deal({ title: 'Без тексту' }),
      deal({ title: 'Видалена', pitch: 'x', deleted: 1 }),
    ],
    { ignoreDays: 10 },
    now,
  )
  assert.equal(out.count, 2)
  assert.ok(out.text.startsWith('# Мої заявки'))
  assert.ok(out.text.includes('Разом: 2 заявки · найняли 1'))
  assert.ok(out.text.indexOf('## 1. Лого') < out.text.indexOf('## 2. Рілс'))
  assert.ok(out.text.includes('- Результат: Найняли ($300)'))
  assert.ok(out.text.includes('клієнт: Acme'))
  assert.ok(out.text.includes('> Привіт!\n> Зроблю за 3 дні.'))
  assert.ok(out.text.includes('- Результат: Прочитав і не відповів'))
  assert.ok(!out.text.includes('Без тексту'))
  assert.deepEqual(F.pitchExport([deal({})], { ignoreDays: 10 }, now), { text: '', count: 0 })
})

test('прочитали: позначка «прочитав» або відповідь', () => {
  const t = F.totals([deal({ viewedAt: NOW.getTime() }), deal({ status: 'replied', repliedAt: NOW.getTime() }), deal({})], [], S, F.periodRange('month', 0, NOW))
  assert.equal(t.viewed, 2)
})

test('конекти рахуються лише для Upwork-пропозицій', () => {
  const r = F.periodRange('month', 0, NOW)
  const t = F.totals([deal({ connects: 16 }), deal({ connects: 16, platform: 'fh' })], [], S, r)
  assert.equal(t.connects, 16)
})

test('темп: «присів» — помітно менше звичного тижня', () => {
  const now = NOW.getTime()
  const usual = Array.from({ length: 20 }, (_, i) => deal({ sentAt: now - 8 * DAY - i * DAY })) // 20 за 4 тижні = 5 на тиждень
  const p = F.pace([...usual, deal({ sentAt: now - DAY })], now)
  assert.equal(p.week, 1)
  assert.equal(p.usual, 5)
  assert.ok(Math.abs(p.drop - 0.8) < 1e-9)
  // Звичний темп — без попередження; мало історії — теж без
  assert.equal(F.pace([...usual, ...Array.from({ length: 5 }, () => deal({ sentAt: now - DAY }))], now).drop, null)
  assert.equal(F.pace([deal({ sentAt: now - 20 * DAY })], now).drop, null)
})

test('типи робіт і залежність від одного клієнта', () => {
  const r = F.periodRange('month', 0, NOW)
  const a = deal({ jobType: 'Лого', status: 'hired', hiredAt: NOW.getTime(), amount: 300, client: 'A' })
  const jobs = F.jobTypes([a, deal({ jobType: 'лого' }), deal({ jobType: 'Експлейнер' })], S, r)
  assert.equal(jobs[0].jobType, 'Лого')
  assert.equal(jobs[0].proposals, 2)
  assert.equal(jobs[0].hired, 1)
  const top = F.topClientShare([a], [money({ amount: 300, dealId: a.id }), money({ amount: 100 })], S, r)
  assert.equal(top.client, 'A')
  assert.equal(top.share, 0.75)
})

test('гроші: формат і зміна', () => {
  assert.equal(F.fmtMoney(1240, 'USD'), '$1 240')
  assert.equal(F.fmtMoney(-5.5, 'UAH'), '−5,5 ₴')
  assert.equal(F.delta(120, 100), 0.2)
  assert.equal(F.delta(5, 0), null)
})
