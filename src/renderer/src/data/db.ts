import Dexie, { type Table } from 'dexie'

/** scheduled — повторювана задача чекає свого дня (planDate), до того її не видно в «Сьогодні» */
export type TaskStatus = 'inbox' | 'today' | 'someday' | 'done' | 'dropped' | 'scheduled'
export type TaskKind = 'main' | 'small'
/** Намір реалізації: коли саме я це зроблю */
export type When = 'any' | 'morning' | 'afternoon' | 'evening'

/** Спільні поля для синхронізації */
export interface Syncable {
  updatedAt: number
  deleted: 0 | 1
  /** 1 — змінено локально й ще не відправлено */
  dirty: 0 | 1
}

export interface Task extends Syncable {
  id: string
  title: string
  notes: string
  status: TaskStatus
  kind: TaskKind
  when: When
  /** Поточний крок — завжди лише один (ковзний: зробили — питаємо наступний) */
  firstStep: string
  /** Форматовані нотатки задачі (посилання-чипи, кнопки копіювання); notes — простий текст для пошуку */
  notesHtml?: string
  /** Скільки кроків уже зроблено в цій задачі */
  stepsDone?: number
  /** Повтор: через скільки днів після виконання задача повертається (1 — щодня); немає — не повторюється */
  repeat?: number
  /** Запис про виконання повторюваної задачі: id самої задачі (щоб зняття галочки повернуло її, а не дублювало) */
  repeatOf?: string
  /** Черга кроків після поточного: на екрані їх не видно, наступний піднімається, коли поточний зроблено */
  nextSteps?: string[]
  order: number
  /** День, на який задача запланована (YYYY-MM-DD) */
  planDate: string | null
  /** Коли задача востаннє потрапила у Вхідні — для тихого «старіння» */
  inboxAt: number
  /** Коли задачу автоматично перенесено в «Колись» */
  staleAt: number | null
  doneAt: number | null
  sourceNoteId: string | null
  createdAt: number
  /** Замовлення з вкладки «Фріланс», з якого створено задачу */
  dealId?: string
  /** Скільки хвилин на задачу пішло: таймбокс Фокусу додає сам, можна виправити вручну */
  spentMin?: number
}

/* ───────── Фріланс ───────── */
export type Platform = 'upwork' | 'fh' | 'fiverr' | 'direct'
export type Currency = 'USD' | 'UAH'
/** sent — подано й чекаємо; ignored — без відповіді; replied — відповіли; hired — найняли; done — замовлення виконано */
export type DealStatus = 'sent' | 'ignored' | 'replied' | 'hired' | 'done'
/** connects — купівля конектів Upwork: у витрати не йде, бо ціну конектів уже рахує кожна пропозиція */
export type ExpenseCat = 'ads' | 'subscription' | 'connects' | 'other'

/** Пропозиція чи звернення клієнта, яке може стати замовленням */
export interface Deal extends Syncable {
  type: 'deal'
  id: string
  title: string
  platform: Platform
  status: DealStatus
  /** 1 — клієнт прийшов сам (запрошення, повідомлення на Fiverr, рекомендація); у пропозиції не рахується */
  inbound: 0 | 1
  /** Конекти Upwork, витрачені на пропозицію */
  connects: number
  client?: string
  /** Тип роботи: експлейнер, лого-анімація… — щоб бачити, що наймають найчастіше */
  jobType?: string
  /** Домовлена сума */
  amount?: number
  currency: Currency
  /** Текст заявки, який надіслали клієнту — для аналізу в AI: що спрацювало, а що ні */
  pitch?: string
  /** Клієнт прочитав заявку (на Upwork — «Viewed»), але ще не відповів; статус воронки не змінює */
  viewedAt?: number | null
  sentAt: number
  repliedAt?: number | null
  hiredAt?: number | null
  doneAt?: number | null
  /** Задача Kast, створена при наймі */
  taskId?: string | null
  createdAt: number
}

/** Гроші: дохід (сума до комісії, комісія окремо) або витрата */
export interface Money extends Syncable {
  type: 'money'
  id: string
  kind: 'income' | 'expense'
  platform: Platform
  amount: number
  currency: Currency
  /** Комісія платформи в тій самій валюті; запам'ятовується при записі, щоб зміна відсотка не переписувала історію */
  fee: number
  category?: ExpenseCat
  note: string
  dealId?: string | null
  at: number
  createdAt: number
}

export interface FreelanceSettings extends Syncable {
  type: 'settings'
  id: 'settings'
  /** Гривень за долар */
  rate: number
  /** У чому показувати підсумки */
  show: Currency
  /** Ціна одного конекту Upwork, $ */
  connectPrice: number
  defaultConnects: number
  /** Комісія платформ, % */
  fees: Record<Platform, number>
  /** Куди класти задачу, коли найняли */
  autoTask: 'off' | 'inbox' | 'today'
  /** Через скільки днів пропозиція без відповіді вважається проігнорованою */
  ignoreDays: number
  /** Скільки пропозицій на день — норма в «Сьогодні»; 0 — не показувати */
  dailyNorm: number
}

export type FreelanceRec = Deal | Money | FreelanceSettings

export interface Note extends Syncable {
  id: string
  /** Простий текст: заголовок — перший рядок; для пошуку й синхронізації */
  body: string
  /** Форматований текст першої сторінки (шрифти, нумерація, кнопки копіювання) */
  html?: string
  /** Усі сторінки нотатки (HTML); перша дублюється в html для старих версій */
  pages?: string[]
  /** 1 — нотатка «Швидкі записи» (одна на акаунт; позначка синхронізується, тож другий ПК не створює дубль) */
  quick?: 1
  pinned: 0 | 1
  /** Емодзі зліва від назви (у списку й на аркуші) */
  icon?: string
  /** 1 — редагування заблоковане: текст можна лише читати й копіювати */
  locked?: 1
  createdAt: number
}

/** Фото чи скріншот, прикріплений до нотатки або задачі; стиснене зображення як data URL */
export interface FileRec extends Syncable {
  id: string
  /** id нотатки чи задачі, до якої прикріплено */
  owner: string
  data: string
  w: number
  h: number
  createdAt: number
}

/** Відео з диска: лишається на цьому пристрої, у синхронізацію не йде */
export interface VideoRec {
  id: string
  owner: string
  blob: Blob
  name: string
  type: string
  size: number
  createdAt: number
}

export interface Day extends Syncable {
  date: string
  plannedAt: number | null
  closedAt: number | null
}

export interface Meta {
  key: string
  value: unknown
}

class KastDB extends Dexie {
  tasks!: Table<Task, string>
  notes!: Table<Note, string>
  days!: Table<Day, string>
  files!: Table<FileRec, string>
  videos!: Table<VideoRec, string>
  freelance!: Table<FreelanceRec, string>
  meta!: Table<Meta, string>

  constructor() {
    super('kast')
    this.version(1).stores({
      tasks: 'id, status, planDate, doneAt, dirty',
      notes: 'id, updatedAt, dirty',
      days: 'date, dirty',
      meta: 'key',
    })
    // Фото та скріншоти в нотатках і задачах
    this.version(2).stores({ files: 'id, owner, dirty' })
    // Фріланс: пропозиції, гроші й налаштування в одній таблиці (поле type)
    this.version(3).stores({ freelance: 'id, type, dirty' })
    // Відео з диска: лише на цьому пристрої
    this.version(4).stores({ videos: 'id, owner' })
  }
}

export const db = new KastDB()

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const row = await db.meta.get(key)
  return row ? (row.value as T) : fallback
}
export const setMeta = (key: string, value: unknown) => db.meta.put({ key, value })
