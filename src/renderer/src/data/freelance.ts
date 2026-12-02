/*
 * Фріланс: запис і зміни. Усе, що можна зробити саме, робиться саме:
 * найняли — з'являється задача; задачу закрили — замовлення виконано; оплата — одним кліком з домовленою сумою.
 */
import { useLiveQuery } from 'dexie-react-hooks'
import { now } from '@/lib/time'
import { db, type Currency, type Deal, type DealStatus, type FreelanceSettings, type Money, type Platform, type Task } from './db'
import { captureToInbox, complete, takeToToday, touch, update, type Placement } from './tasks'
import { convert, fmtMoney, parseEntry, sentSince, statusPatch } from './freelanceStats'

export const DEFAULT_SETTINGS: FreelanceSettings = {
  type: 'settings',
  id: 'settings',
  rate: 42,
  show: 'USD',
  connectPrice: 0.15,
  defaultConnects: 16,
  fees: { upwork: 10, fh: 0, fiverr: 20, direct: 0 },
  autoTask: 'inbox',
  ignoreDays: 10,
  dailyNorm: 0,
  updatedAt: 0,
  deleted: 0,
  dirty: 0,
}

/** Збережені налаштування поверх типових: нові поля в майбутніх версіях не ламають старі записи */
const withDefaults = (s?: FreelanceSettings): FreelanceSettings =>
  s ? { ...DEFAULT_SETTINGS, ...s, fees: { ...DEFAULT_SETTINGS.fees, ...s.fees } } : DEFAULT_SETTINGS

export interface FreelanceData {
  deals: Deal[]
  money: Money[]
  settings: FreelanceSettings
  /** Хвилини, витрачені на задачі замовлень (з таймбоксу Фокусу) */
  minutesByDeal: Map<string, number>
}

export function useFreelance(): FreelanceData | undefined {
  return useLiveQuery(async () => {
    const rows = await db.freelance.toArray()
    const deals: Deal[] = []
    const money: Money[] = []
    let settings: FreelanceSettings | undefined
    for (const r of rows) {
      if (r.type === 'settings') settings = r
      else if (r.deleted) continue
      else if (r.type === 'deal') deals.push(r)
      else money.push(r)
    }
    const minutesByDeal = new Map<string, number>()
    const linked = await db.tasks.filter((t) => !!t.dealId && !t.deleted).toArray()
    for (const t of linked) minutesByDeal.set(t.dealId!, (minutesByDeal.get(t.dealId!) ?? 0) + (t.spentMin ?? 0))
    deals.sort((a, b) => b.sentAt - a.sentAt)
    money.sort((a, b) => b.at - a.at)
    return { deals, money, settings: withDefaults(settings), minutesByDeal }
  })
}

/** Норма пропозицій для «Сьогодні»: null — норму не задано */
export function useProposalsToday(dayStart: number) {
  return useLiveQuery(async () => {
    const s = withDefaults((await db.freelance.get('settings')) as FreelanceSettings | undefined)
    if (!s.dailyNorm) return null
    const deals = (await db.freelance.where('type').equals('deal').toArray()) as Deal[]
    return { norm: s.dailyNorm, done: sentSince(deals, dayStart) }
  }, [dayStart])
}

export async function saveSettings(patch: Partial<FreelanceSettings>) {
  const cur = withDefaults((await db.freelance.get('settings')) as FreelanceSettings | undefined)
  await db.freelance.put(touch({ ...cur, ...patch, type: 'settings' as const, id: 'settings' as const, deleted: 0 as const }))
}

const uid = () => crypto.randomUUID()
const round2 = (n: number) => Math.round(n * 100) / 100

export type EntryResult =
  /** restore — налаштування, які запис змінив сам (ціна конекту): «Скасувати» повертає й їх */
  | { ok: true; id: string; kind: 'proposal' | 'income' | 'expense'; text: string; restore?: Partial<FreelanceSettings> }
  | { ok: false; error: string }

/**
 * Один рядок вводу — один запис. Платформа зі слова в рядку або остання вибрана;
 * валюта — зі знака чи слова, інакше валюта показу; конекти Upwork — типові, якщо не вказано.
 */
export async function addEntry(input: string, fallback: Platform, s: FreelanceSettings): Promise<EntryResult> {
  const p = parseEntry(input)
  const platform = p.platform ?? fallback
  const currency: Currency = p.currency ?? s.show
  const t = now()
  if (p.kind === 'proposal') {
    if (!p.title) return { ok: false, error: 'Напишіть, на що подаєтесь' }
    // Fiverr — клієнти пишуть самі; на інших платформах «запрошення» в рядку
    const inbound = p.inbound || platform === 'fiverr'
    const deal: Deal = {
      type: 'deal',
      id: uid(),
      title: p.title,
      platform,
      status: inbound ? 'replied' : 'sent',
      inbound: inbound ? 1 : 0,
      connects: platform === 'upwork' && !inbound ? (p.connects ?? s.defaultConnects) : 0,
      amount: p.amount,
      currency,
      sentAt: t,
      repliedAt: inbound ? t : null,
      createdAt: t,
      updatedAt: t,
      deleted: 0,
      dirty: 1,
    }
    await db.freelance.add(deal)
    return { ok: true, id: deal.id, kind: 'proposal', text: inbound ? 'Клієнт написав сам — уже в розмовах' : 'Пропозицію записано' }
  }
  if (!p.amount) return { ok: false, error: p.kind === 'income' ? 'Вкажіть суму: +300$' : 'Вкажіть суму: −20$ реклама' }
  const money: Money = {
    type: 'money',
    id: uid(),
    kind: p.kind,
    platform,
    amount: p.amount,
    currency,
    fee: p.kind === 'income' ? round2((p.amount * (s.fees[platform] ?? 0)) / 100) : 0,
    category: p.kind === 'expense' ? p.category : undefined,
    note: p.title,
    at: t,
    createdAt: t,
    updatedAt: t,
    deleted: 0,
    dirty: 1,
  }
  await db.freelance.add(money)
  if (p.kind === 'income') return { ok: true, id: money.id, kind: p.kind, text: 'Оплату записано' }
  if (p.category !== 'connects') return { ok: true, id: money.id, kind: p.kind, text: 'Витрату записано' }
  // Купівля конектів: ціна одного конекту береться з неї сама — далі кожна пропозиція рахує її, а не типову
  if (p.connects) {
    const connectPrice = Math.round((convert(p.amount, currency, 'USD', s.rate) / p.connects) * 1000) / 1000
    if (connectPrice > 0 && connectPrice !== s.connectPrice) {
      await saveSettings({ connectPrice })
      return {
        ok: true,
        id: money.id,
        kind: p.kind,
        text: `Конекти записано · ціна конекту тепер ${fmtMoney(connectPrice, 'USD')}`,
        restore: { connectPrice: s.connectPrice },
      }
    }
  }
  return { ok: true, id: money.id, kind: p.kind, text: 'Конекти записано · їхню ціну вже рахують пропозиції' }
}

export const updateDeal = (id: string, patch: Partial<Deal>) => db.freelance.update(id, touch(patch) as never)
export const removeRecord = (id: string) => db.freelance.update(id, touch({ deleted: 1 as const }) as never)
export const restoreRecord = (id: string) => db.freelance.update(id, touch({ deleted: 0 as const }) as never)

/** Те, що змінює закриття чи відкриття задачі: «Скасувати» повертає саме це, без перерозкладу дня */
type TaskPlace = Pick<Task, 'id' | 'status' | 'kind' | 'planDate' | 'doneAt' | 'order' | 'inboxAt' | 'staleAt' | 'stepsDone'>

/** Зліпок до зміни статусу чи оплати: «Скасувати» повертає замовлення й задачу точно як було й не створює нових задач */
export interface DealUndo {
  dealId: string
  deal: Pick<Deal, 'status' | 'repliedAt' | 'hiredAt' | 'doneAt'>
  task: TaskPlace | null
  /** Коли зроблено зміну — щоб прибрати запис «Готово», який лишив повтор задачі */
  at: number
  /** Оплата, яку треба прибрати */
  moneyId?: string
}

async function snapshot(deal: Deal, at: number): Promise<DealUndo> {
  const fresh = await db.freelance.get(deal.id)
  const d = fresh?.type === 'deal' ? fresh : deal
  const t = d.taskId ? await db.tasks.get(d.taskId) : undefined
  return {
    dealId: d.id,
    deal: { status: d.status, repliedAt: d.repliedAt ?? null, hiredAt: d.hiredAt ?? null, doneAt: d.doneAt ?? null },
    task:
      t && !t.deleted
        ? { id: t.id, status: t.status, kind: t.kind, planDate: t.planDate, doneAt: t.doneAt, order: t.order, inboxAt: t.inboxAt, staleAt: t.staleAt, stepsDone: t.stepsDone }
        : null,
    at,
  }
}

/** «Скасувати» після статусу чи оплати */
export async function undoDeal(u: DealUndo) {
  if (u.moneyId) await removeRecord(u.moneyId)
  await updateDeal(u.dealId, u.deal)
  if (!u.task) return
  const { id, ...place } = u.task
  await update(id, place)
  // Задача з повтором, закрита цією зміною, лишила окремий запис у «Готово» — він уже зайвий
  const copies = await db.tasks.filter((x) => x.repeatOf === id && !x.deleted && (x.doneAt ?? 0) >= u.at).toArray()
  for (const c of copies) await update(c.id, { deleted: 1 })
}

/**
 * Новий статус одним кліком. Найняли — задача Kast з'являється сама (у Вхідні чи на сьогодні, як у налаштуваннях);
 * виконано — задача теж закривається. Повертає, куди лягла задача, щоб показати це в підказці, і зліпок для «Скасувати».
 */
export async function setDealStatus(
  deal: Deal,
  status: DealStatus,
  s: FreelanceSettings,
): Promise<{ placed: Placement | 'none'; taskId: string | null; undo: DealUndo }> {
  const t = now()
  const undo = await snapshot(deal, t)
  const patch: Partial<Deal> = statusPatch(deal, status, t)

  let placed: Placement | 'none' = 'none'
  const task = deal.taskId ? await db.tasks.get(deal.taskId) : undefined
  const alive = task && !task.deleted
  if (status === 'hired' && !alive && s.autoTask !== 'off') {
    const created = await captureToInbox(deal.client ? `${deal.title} · ${deal.client}` : deal.title, { dealId: deal.id })
    patch.taskId = created.id
    placed = s.autoTask === 'today' ? await takeToToday(created.id) : 'inbox'
  }
  await updateDeal(deal.id, patch)
  // Задача йде слідом за замовленням: виконано — закривається; повернули в роботу — відкривається знову
  if (alive && status === 'done' && task.status !== 'done') await complete(task.id, true)
  if (alive && status === 'hired' && task.status === 'done') await complete(task.id, false)
  return { placed, taskId: patch.taskId ?? deal.taskId ?? null, undo }
}

/**
 * Оплата за замовлення: сума — домовлена (або вказана), комісія — за відсотком платформи.
 * Замовлення вже виконане й оплачене (другий клік, поки список не оновився) — нічого не записуємо.
 * Повертає зліпок для «Скасувати»: оплата зникає, замовлення й задача — як були до неї.
 */
export async function markPaid(deal: Deal, s: FreelanceSettings, amount = deal.amount, currency: Currency = deal.currency): Promise<DealUndo | null> {
  if (!amount) return null
  const t = now()
  const undo = await snapshot(deal, t)
  const money: Money = {
    type: 'money',
    id: uid(),
    kind: 'income',
    platform: deal.platform,
    amount,
    currency,
    fee: round2((amount * (s.fees[deal.platform] ?? 0)) / 100),
    note: deal.title,
    dealId: deal.id,
    at: t,
    createdAt: t,
    updatedAt: t,
    deleted: 0,
    dirty: 1,
  }
  const added = await db.transaction('rw', db.freelance, async () => {
    const fresh = await db.freelance.get(deal.id)
    if (fresh?.type === 'deal' && fresh.status === 'done' && (await isPaid(deal.id))) return false
    await db.freelance.add(money)
    return true
  })
  if (!added) return null
  // Оплатили, а «виконано» ще не натиснули — замовлення явно здане
  if (deal.status !== 'done') await setDealStatus({ ...deal }, 'done', s)
  return { ...undo, moneyId: money.id }
}

const isPaid = async (dealId: string) =>
  (await db.freelance
    .where('type')
    .equals('money')
    .filter((m) => m.type === 'money' && !m.deleted && m.kind === 'income' && m.dealId === dealId)
    .count()) > 0
