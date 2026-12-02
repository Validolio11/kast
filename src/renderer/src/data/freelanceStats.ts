/*
 * Фріланс: чиста логіка без бази й React — розбір рядка вводу, періоди, підсумки, темп пропозицій.
 * Тести: scripts/test-freelance.mjs
 */
import type { Currency, Deal, DealStatus, ExpenseCat, Money, Platform } from './db'

export const DAY_MS = 86_400_000

export const PLATFORMS: { value: Platform; label: string; short: string }[] = [
  { value: 'upwork', label: 'Upwork', short: 'Upwork' },
  { value: 'fh', label: 'Freelancehunt', short: 'FH' },
  { value: 'fiverr', label: 'Fiverr', short: 'Fiverr' },
  { value: 'direct', label: 'Прямі клієнти', short: 'Прямі' },
]
export const platformLabel = (p: Platform) => PLATFORMS.find((x) => x.value === p)?.label ?? p

/* ───────── Розбір одного рядка ───────── */

export interface Parsed {
  kind: 'proposal' | 'income' | 'expense'
  title: string
  platform?: Platform
  amount?: number
  currency?: Currency
  connects?: number
  category?: ExpenseCat
  /** Клієнт прийшов сам (запрошення, написав першим) */
  inbound?: boolean
}

const PLATFORM_WORDS: Record<string, Platform> = {
  upwork: 'upwork', апворк: 'upwork', апворку: 'upwork',
  fh: 'fh', фх: 'fh', freelancehunt: 'fh', фрілансхант: 'fh', хант: 'fh',
  fiverr: 'fiverr', fiver: 'fiverr', фівер: 'fiverr', файвер: 'fiverr',
  direct: 'direct', прямий: 'direct', прямі: 'direct', пряме: 'direct', напряму: 'direct',
}
// \p{L} замість \w: \w у JavaScript не бачить кирилиці
const USD = /^(\$|usd|дол|долар\p{L}*|бакс\p{L}*)$/iu
const UAH = /^(₴|грн|uah|гривн\p{L}*)$/iu
const INBOUND = /^(запрош\p{L}*|invite\p{L}*|інвайт\p{L}*|написав|написала)$/iu
const CONNECTS = /^(конект\p{L}*|connects?)$/iu

/** Слово без розділових знаків по краях (кома після слова не заважає впізнати платформу) */
const bare = (w: string) => w.toLowerCase().replace(/^[^\p{L}\p{N}$₴]+|[^\p{L}\p{N}$₴]+$/gu, '')

const GROUPED = /(?<![\d.,])\d{1,3}(?:[   ]\d{3})+(?!\d)/g
const CURRENCY_AFTER = /^(?:[.,]\d{1,2})?\s*(?:[$₴]|usd|uah|грн|дол|бакс|гривн)/iu
const CONNECTS_AFTER = /^\s*(?:конект|connect)/iu

/**
 * «1 200 грн» → «1200 грн»: тисячі через пробіл — звичний український запис.
 * В оплаті й витраті число завжди сума; у пропозиції — лише з валютою поруч, щоб «5 100$» не з'їло «5 відео».
 * Трійка перед «конектів» — їхня кількість, не тисячі: «−$15 100 конектів» — це $15 за 100 конектів.
 */
function joinThousands(text: string, money: boolean) {
  return text.replace(GROUPED, (m: string, at: number) => fold(m, text[at - 1] ?? '', text.slice(at + m.length), money))
}

function fold(m: string, before: string, after: string, money: boolean): string {
  if (CONNECTS_AFTER.test(after)) {
    // Остання трійка відходить конектам, решта — сума: «$1 500 100 конектів» → «$1500 100 конектів»
    const cut = m.search(/\s\d{3}$/)
    const head = m.slice(0, cut)
    const tail = m.slice(cut)
    return (/\s/.test(head) ? fold(head, before, tail + after, money) : head) + tail
  }
  const priced = /[$₴]/.test(before) || CURRENCY_AFTER.test(after)
  return money || priced ? m.replace(/\s/g, '') : m
}

/**
 * Один рядок — один запис. «+» на початку — дохід, «−» — витрата, інакше — пропозиція.
 * Платформа впізнається словом (upwork, fh, fiverr, прямий), сума — числом з $ або грн, конекти — «16 конектів».
 */
export function parseEntry(input: string): Parsed {
  let text = input.trim()
  let kind: Parsed['kind'] = 'proposal'
  if (/^\+/.test(text)) kind = 'income'
  else if (/^[-−–]/.test(text)) kind = 'expense'
  if (kind !== 'proposal') text = text.slice(1).trim()
  text = joinThousands(text, kind !== 'proposal')

  const out: Parsed = { kind, title: '' }
  const words = text.split(/\s+/).filter(Boolean)
  const keep: string[] = []
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    const b = bare(w)
    const next = words[i + 1] ? bare(words[i + 1]) : ''
    if (!out.platform && PLATFORM_WORDS[b]) {
      out.platform = PLATFORM_WORDS[b]
      continue
    }
    if (kind === 'proposal' && INBOUND.test(b)) {
      out.inbound = true
      continue
    }
    // Число з валютою: $300, 300$, 300 usd, 1200грн; «20 конектів» — конекти («4K» лишається в назві: це роздільність)
    const num = /^([$₴])?(\d+(?:[.,]\d{1,2})?)(\$|₴|usd|uah|грн|дол)?$/i.exec(b)
    if (num) {
      const value = Number(num[2].replace(',', '.'))
      const pre = num[1] ?? ''
      const suf = (num[3] ?? '').toLowerCase()
      if (CONNECTS.test(next)) {
        out.connects = Math.round(value)
        if (CONNECTS.test(next)) i++
        continue
      }
      let cur: Currency | undefined
      if (pre === '$' || USD.test(suf)) cur = 'USD'
      else if (pre === '₴' || UAH.test(suf)) cur = 'UAH'
      else if (USD.test(next)) {
        cur = 'USD'
        i++
      } else if (UAH.test(next)) {
        cur = 'UAH'
        i++
      }
      // Голе число в назві пропозиції («3D лого», «2 ролики») — частина назви; у грошах — сума
      if (out.amount === undefined && (cur || kind !== 'proposal')) {
        out.amount = value
        out.currency = cur
        continue
      }
    }
    keep.push(w)
  }
  out.title = keep.join(' ').replace(/^[,.;:\s—–-]+|[,;:\s—–-]+$/g, '')
  if (kind === 'expense') {
    const t = out.title.toLowerCase()
    // «−$15 100 конектів»: число з «конектів» уже забране з назви, тож купівлю видно й за ним
    out.category =
      out.connects !== undefined || /конект|connect/.test(t)
        ? 'connects'
        : /реклам|\bads?\b|promot|промо|таргет/.test(t)
          ? 'ads'
          : /підпис|subscri|plus|membership|тариф|\bpro\b/.test(t)
            ? 'subscription'
            : 'other'
  }
  return out
}

/* ───────── Періоди ───────── */

export type Period = 'week' | 'month' | 'quarter' | 'year'
export interface Range {
  from: number
  /** Не включно */
  to: number
}

/** Скільки періодів у році — щоб узяти «той самий період торік» */
const PER_YEAR: Record<Period, number> = { week: 52, month: 12, quarter: 4, year: 1 }

/** Період зі зсувом: 0 — поточний, −1 — попередній. Тиждень — з понеділка. */
export function periodRange(period: Period, offset: number, now: Date): Range {
  const y = now.getFullYear()
  const m = now.getMonth()
  if (period === 'week') {
    const start = new Date(y, m, now.getDate() - ((now.getDay() + 6) % 7) + offset * 7)
    return { from: start.getTime(), to: new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7).getTime() }
  }
  if (period === 'month') return { from: new Date(y, m + offset, 1).getTime(), to: new Date(y, m + offset + 1, 1).getTime() }
  if (period === 'quarter') {
    const q = Math.floor(m / 3) + offset
    return { from: new Date(y, q * 3, 1).getTime(), to: new Date(y, q * 3 + 3, 1).getTime() }
  }
  return { from: new Date(y + offset, 0, 1).getTime(), to: new Date(y + offset + 1, 0, 1).getTime() }
}

export const lastYearOffset = (period: Period, offset: number) => offset - PER_YEAR[period]

const MONTHS = ['січень', 'лютий', 'березень', 'квітень', 'травень', 'червень', 'липень', 'серпень', 'вересень', 'жовтень', 'листопад', 'грудень']
const MONTHS_GEN = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня']
const QUARTERS = ['I', 'II', 'III', 'IV']
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** «Грудень 2026», «IV квартал 2026», «2026», «30 листопада – 6 грудня» */
export function rangeLabel(period: Period, r: Range): string {
  const a = new Date(r.from)
  if (period === 'year') return String(a.getFullYear())
  if (period === 'quarter') return `${QUARTERS[Math.floor(a.getMonth() / 3)]} квартал ${a.getFullYear()}`
  if (period === 'month') return `${cap(MONTHS[a.getMonth()])} ${a.getFullYear()}`
  const b = new Date(r.to - DAY_MS)
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()}–${b.getDate()} ${MONTHS_GEN[b.getMonth()]}`
    : `${a.getDate()} ${MONTHS_GEN[a.getMonth()]} – ${b.getDate()} ${MONTHS_GEN[b.getMonth()]}`
}

/** Підпис стовпчика графіка: «гру», «IV кв», «2026», «30.11» */
export function shortLabel(period: Period, r: Range): string {
  const a = new Date(r.from)
  if (period === 'year') return String(a.getFullYear())
  if (period === 'quarter') return `${QUARTERS[Math.floor(a.getMonth() / 3)]} кв`
  if (period === 'month') return MONTHS[a.getMonth()].slice(0, 3)
  return `${a.getDate()}.${String(a.getMonth() + 1).padStart(2, '0')}`
}

/** Підпис порівняння: «до листопада 2026», «до IV кв. 2025», «до 2025», «до 23–29 листопада» */
export function compareLabelFor(period: Period, r: Range): string {
  const a = new Date(r.from)
  if (period === 'year') return `до ${a.getFullYear()}`
  if (period === 'quarter') return `до ${QUARTERS[Math.floor(a.getMonth() / 3)]} кв. ${a.getFullYear()}`
  if (period === 'month') return `до ${MONTHS_GEN[a.getMonth()]} ${a.getFullYear()}`
  return `до ${rangeLabel('week', r)}${new Date(r.from).getFullYear() !== new Date().getFullYear() ? ` ${a.getFullYear()}` : ''}`
}

/** «2 год 15 хв», «45 хв», «3 год» */
export function fmtMinutes(min: number) {
  const m = Math.round(min)
  const h = Math.floor(m / 60)
  const rest = m % 60
  return h ? (rest ? `${h} год ${rest} хв` : `${h} год`) : `${rest} хв`
}

/* ───────── Гроші ───────── */

export function convert(amount: number, from: Currency, to: Currency, rate: number) {
  if (from === to || !rate) return amount
  return from === 'USD' ? amount * rate : amount / rate
}

export function fmtMoney(amount: number, cur: Currency) {
  const abs = Math.abs(amount)
  const n = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: abs > 0 && abs < 10 ? 2 : 0 }).format(abs)
  const sign = amount < 0 ? '−' : ''
  return cur === 'USD' ? `${sign}$${n}` : `${sign}${n} ₴`
}

/** Зміна у відсотках; null — порівнювати нема з чим */
export function delta(cur: number, prev: number): number | null {
  if (!prev) return null
  return (cur - prev) / Math.abs(prev)
}

/* ───────── Підсумки ───────── */

export interface StatSettings {
  rate: number
  show: Currency
  connectPrice: number
  ignoreDays: number
}

/** Пропозиція без відповіді довше за ignoreDays сама стає проігнорованою — нічого не треба натискати */
export function effectiveStatus(d: Pick<Deal, 'status' | 'sentAt'>, now: number, ignoreDays: number): DealStatus {
  return d.status === 'sent' && now - d.sentAt > ignoreDays * DAY_MS ? 'ignored' : d.status
}
/** Стадія воронки: 0 — без відповіді, 1 — розмова, 2 — найняли, 3 — виконано */
export const STAGE: Record<DealStatus, number> = { sent: 0, ignored: 0, replied: 1, hired: 2, done: 3 }

/**
 * Дати замовлення під новий статус. Кожна дата відповідає стадії: назад по воронці — дата пізнішої стадії стирається,
 * вперед — ставиться, якщо її ще не було. «Без відповіді» після розмови пам'ятає, що відповідь була; «Подано» — ні.
 */
export function statusPatch(d: Pick<Deal, 'status' | 'repliedAt' | 'hiredAt' | 'doneAt'>, status: DealStatus, t: number) {
  return {
    status,
    repliedAt: status === 'sent' ? null : status === 'ignored' ? (d.repliedAt ?? null) : (d.repliedAt ?? t),
    hiredAt: STAGE[status] >= 2 ? (d.hiredAt ?? t) : null,
    doneAt: status === 'done' ? (d.status === 'done' ? (d.doneAt ?? t) : t) : null,
  }
}

export interface Totals {
  proposals: number
  connects: number
  /** З поданих: скільки клієнт хоча б прочитав (відповідь теж означає, що прочитав) */
  viewed: number
  /** З поданих у цей період: скільки відповіли й скільки найняли */
  replied: number
  hiredFromProposals: number
  /** Усі найми за період, разом із клієнтами, що прийшли самі */
  hires: number
  gross: number
  fees: number
  net: number
  spend: { connects: number; ads: number; subscription: number; other: number; total: number }
  profit: number
  newClients: number
  repeatClients: number
  avgCheck: number | null
  costPerClient: number | null
  /** Години на замовлення, завершені в цей період, і чистий дохід за годину по оплачених з них */
  hours: number
  hourly: number | null
}

const inRange = (t: number | null | undefined, r: Range) => t != null && t >= r.from && t < r.to

export function totals(
  deals: Deal[],
  money: Money[],
  s: StatSettings,
  r: Range,
  opts: { platform?: Platform; minutesByDeal?: Map<string, number> } = {},
): Totals {
  const P = opts.platform
  const ds = deals.filter((d) => !d.deleted && (!P || d.platform === P))
  const ms = money.filter((m) => !m.deleted && (!P || m.platform === P))
  const to = (n: number, c: Currency) => convert(n, c, s.show, s.rate)

  const sent = ds.filter((d) => !d.inbound && inRange(d.sentAt, r))
  // Конекти — лише Upwork (захист для старих записів, у яких лишились конекти іншої платформи)
  const connects = sent.reduce((a, d) => a + (d.platform === 'upwork' ? d.connects || 0 : 0), 0)
  const hiredDeals = ds.filter((d) => inRange(d.hiredAt, r))

  let gross = 0
  let fees = 0
  const spend = { connects: to(connects * s.connectPrice, 'USD'), ads: 0, subscription: 0, other: 0, total: 0 }
  for (const m of ms) {
    if (!inRange(m.at, r)) continue
    if (m.kind === 'income') {
      gross += to(m.amount, m.currency)
      fees += to(m.fee || 0, m.currency)
    }
    // Купівля конектів — не витрата періоду: кожна пропозиція вже рахує ціну своїх конектів, інакше гроші пішли б двічі
    else if (m.category !== 'connects') spend[m.category ?? 'other'] += to(m.amount, m.currency)
  }
  spend.total = spend.connects + spend.ads + spend.subscription + spend.other
  const net = gross - fees

  // Клієнт — за ім'ям; без імені кожне замовлення — окремий клієнт.
  // Новий — уперше найняв саме в цьому періоді; повторний — наймав і раніше.
  const key = (d: Deal) => d.client?.trim().toLowerCase() || `#${d.id}`
  const firstHire = new Map<string, number>()
  for (const d of ds) if (d.hiredAt != null) firstHire.set(key(d), Math.min(firstHire.get(key(d)) ?? Infinity, d.hiredAt))
  const seen = new Set<string>()
  let newClients = 0
  let repeatClients = 0
  for (const d of hiredDeals) {
    const k = key(d)
    if (seen.has(k)) continue
    seen.add(k)
    if ((firstHire.get(k) ?? Infinity) < r.from) repeatClients++
    else newClients++
  }
  const priced = hiredDeals.filter((d) => d.amount)
  const avgCheck = priced.length ? priced.reduce((a, d) => a + to(d.amount!, d.currency), 0) / priced.length : null

  // Ставка за годину: чистий дохід по оплачених замовленнях, завершених у період, поділений на їхні години.
  // Неоплачене замовлення додає години, але не ставку: інакше вона просідає, поки клієнт не заплатить.
  let minutes = 0
  let paidMinutes = 0
  let earned = 0
  for (const d of ds) {
    if (!inRange(d.doneAt, r)) continue
    const min = opts.minutesByDeal?.get(d.id) ?? 0
    if (!min) continue
    minutes += min
    let dealEarned = 0
    for (const m of money) if (!m.deleted && m.kind === 'income' && m.dealId === d.id) dealEarned += to(m.amount - (m.fee || 0), m.currency)
    if (!dealEarned) continue
    paidMinutes += min
    earned += dealEarned
  }

  return {
    proposals: sent.length,
    connects,
    viewed: sent.filter((d) => d.viewedAt || STAGE[d.status] >= 1 || d.repliedAt).length,
    // «Не вийшло» після розмови — відповідь усе одно була
    replied: sent.filter((d) => STAGE[d.status] >= 1 || d.repliedAt).length,
    hiredFromProposals: sent.filter((d) => STAGE[d.status] >= 2).length,
    hires: hiredDeals.length,
    gross,
    fees,
    net,
    spend,
    profit: net - spend.total,
    newClients,
    repeatClients,
    avgCheck,
    costPerClient: hiredDeals.length ? spend.total / hiredDeals.length : null,
    hours: minutes / 60,
    hourly: paidMinutes && earned ? earned / (paidMinutes / 60) : null,
  }
}

/* ───────── Заявки для AI: текст і чим закінчилось ───────── */

export type Outcome = 'hired' | 'talking' | 'talkedNoHire' | 'viewedSilent' | 'silent' | 'viewedWaiting' | 'waiting'
export const OUTCOME_LABEL: Record<Outcome, string> = {
  hired: 'Найняли',
  talking: 'Відповів, ще розмовляємо',
  talkedNoHire: 'Відповів, але не найняв',
  viewedSilent: 'Прочитав і не відповів',
  silent: 'Без відповіді',
  viewedWaiting: 'Прочитав, ще чекаю',
  waiting: 'Ще чекаю відповіді',
}

/** Чим закінчилась заявка — з урахуванням того, що тиша довше за ignoreDays — це вже «без відповіді» */
export function outcome(d: Pick<Deal, 'status' | 'sentAt' | 'repliedAt' | 'viewedAt'>, now: number, ignoreDays: number): Outcome {
  const st = effectiveStatus(d, now, ignoreDays)
  if (STAGE[st] >= 2) return 'hired'
  if (st === 'replied') return 'talking'
  if (d.repliedAt) return 'talkedNoHire'
  if (st === 'ignored') return d.viewedAt ? 'viewedSilent' : 'silent'
  return d.viewedAt ? 'viewedWaiting' : 'waiting'
}

const AI_PROMPT = [
  'Нижче — мої заявки на фриланс-проєкти: текст, який я надіслав клієнту, і чим це закінчилось.',
  'Порівняй заявки, після яких мені відповіли або найняли, з тими, які прочитали й промовчали або на які не відповіли:',
  'що спрацювало (перше речення, довжина, конкретика під проєкт, питання клієнту, приклади робіт, ціна й строки) і які помилки повторюються.',
  'Дай 5 конкретних порад і перепиши одну найслабшу заявку краще. Заявки зі статусом «ще чекаю» не оцінюй — вони без результату.',
].join(' ')

/**
 * Заявки з текстом — одним Markdown-текстом для чату з AI: інструкція, підсумок, далі кожна заявка з результатом.
 * Нові зверху; без тексту — не потрапляють (нема що аналізувати).
 */
export function pitchExport(deals: Deal[], s: Pick<StatSettings, 'ignoreDays'>, now: number): { text: string; count: number } {
  const list = deals.filter((d) => !d.deleted && d.pitch?.trim()).sort((a, b) => b.sentAt - a.sentAt)
  if (!list.length) return { text: '', count: 0 }
  const day = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' })
  const outs = list.map((d) => outcome(d, now, s.ignoreDays))
  const n = (...keys: Outcome[]) => outs.filter((o) => keys.includes(o)).length
  const m10 = list.length % 10
  const m100 = list.length % 100
  const word = m10 === 1 && m100 !== 11 ? 'заявка' : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 'заявки' : 'заявок'
  const summary = [
    `${list.length} ${word}`,
    `найняли ${n('hired')}`,
    `відповіли ${n('talking', 'talkedNoHire')}`,
    `прочитали без відповіді ${n('viewedSilent')}`,
    `без відповіді ${n('silent')}`,
    `ще чекаю ${n('viewedWaiting', 'waiting')}`,
  ].join(' · ')
  const blocks = list.map((d, i) => {
    const o = outs[i]
    const result = o === 'hired' && d.amount ? `${OUTCOME_LABEL[o]} (${fmtMoney(d.amount, d.currency)})` : OUTCOME_LABEL[o]
    const meta = [platformLabel(d.platform), d.client && `клієнт: ${d.client}`, d.jobType && `тип роботи: ${d.jobType}`].filter(Boolean).join(' · ')
    const sent = [`Подано: ${day.format(new Date(d.sentAt))}`, d.platform === 'upwork' && d.connects ? `конектів: ${d.connects}` : '', d.inbound ? 'клієнт написав першим' : '']
      .filter(Boolean)
      .join(' · ')
    const quote = d.pitch!.trim().split(/\r?\n/).map((l) => `> ${l}`.trimEnd()).join('\n')
    return [`## ${i + 1}. ${d.title}`, `- Результат: ${result}`, `- ${meta}`, `- ${sent}`, '', 'Текст заявки:', '', quote].join('\n')
  })
  return { text: ['# Мої заявки на фриланс-проєкти', '', AI_PROMPT, '', `Разом: ${summary}`, '', ...blocks.flatMap((b) => ['---', '', b, ''])].join('\n').trimEnd() + '\n', count: list.length }
}

/* ───────── Темп: чи не «присів» я з пропозиціями ───────── */

export interface Pace {
  /** Подано за останні 7 днів */
  week: number
  /** Звичайний тиждень: середнє за 4 тижні перед тим */
  usual: number
  /** Наскільки менше звичного (0.4 — на 40%); null — усе гаразд або ще мало історії */
  drop: number | null
}

export function pace(deals: Deal[], now: number): Pace {
  const out = deals.filter((d) => !d.deleted && !d.inbound)
  const count = (from: number, to: number) => out.filter((d) => d.sentAt >= from && d.sentAt < to).length
  const week = count(now - 7 * DAY_MS, now + 1)
  const usual = count(now - 35 * DAY_MS, now - 7 * DAY_MS) / 4
  const drop = usual >= 3 && week < usual * 0.7 ? 1 - week / usual : null
  return { week, usual, drop }
}

/** Скільки пропозицій подано від моменту from (наприклад, від півночі) */
export const sentSince = (deals: Deal[], from: number) => deals.filter((d) => !d.deleted && !d.inbound && d.sentAt >= from).length

/* ───────── Типи робіт і клієнти ───────── */

export interface JobStat {
  jobType: string
  proposals: number
  hired: number
  /** Середня сума найнятих, у валюті показу */
  avg: number | null
}

/** Який тип роботи наймають найчастіше — від кращого до гіршого */
export function jobTypes(deals: Deal[], s: StatSettings, r: Range): JobStat[] {
  const map = new Map<string, Deal[]>()
  for (const d of deals) {
    if (d.deleted || !d.jobType?.trim() || !inRange(d.sentAt, r)) continue
    const k = d.jobType.trim().toLowerCase()
    map.set(k, [...(map.get(k) ?? []), d])
  }
  return [...map.values()]
    .map((list) => {
      const hired = list.filter((d) => STAGE[d.status] >= 2)
      const priced = hired.filter((d) => d.amount)
      return {
        jobType: list[0].jobType!.trim(),
        proposals: list.length,
        hired: hired.length,
        avg: priced.length ? priced.reduce((a, d) => a + convert(d.amount!, d.currency, s.show, s.rate), 0) / priced.length : null,
      }
    })
    .sort((a, b) => b.hired / b.proposals - a.hired / a.proposals || b.proposals - a.proposals)
}

/** Частка доходу від найбільшого клієнта за період (0…1) — ризик залежності від одного замовника */
export function topClientShare(deals: Deal[], money: Money[], s: StatSettings, r: Range): { client: string; share: number } | null {
  const byDeal = new Map(deals.filter((d) => !d.deleted).map((d) => [d.id, d]))
  const sums = new Map<string, number>()
  let total = 0
  for (const m of money) {
    if (m.deleted || m.kind !== 'income' || !inRange(m.at, r)) continue
    const v = convert(m.amount, m.currency, s.show, s.rate)
    total += v
    const client = (m.dealId && byDeal.get(m.dealId)?.client?.trim()) || ''
    if (client) sums.set(client, (sums.get(client) ?? 0) + v)
  }
  if (!total) return null
  let best: { client: string; share: number } | null = null
  for (const [client, v] of sums) if (!best || v / total > best.share) best = { client, share: v / total }
  return best
}
