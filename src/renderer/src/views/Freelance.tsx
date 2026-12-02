/*
 * Вкладка «Фріланс»: зліва статистика, справа — робота. Один рядок вводу на все (пропозиція, оплата, витрата),
 * статуси одним кліком, решту Kast робить сам: проігнороване старіє саме, найм створює задачу,
 * закрита задача закриває замовлення, оплата бере домовлену суму й комісію платформи.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Button,
  CaptureField,
  cn,
  Icon,
  ListSection,
  Modal,
  PulseChip,
  PulseRow,
  RoundButton,
  RowAction,
  SegTabs,
  SettingRow,
  StagePips,
  Stepper,
  useToast,
  type IconName,
  type MarkerTone,
} from '@/design-system'
import { Page } from '@/components/Page'
import { FreelanceSide } from '@/components/FreelanceSide'
import { addEntry, markPaid, removeRecord, restoreRecord, saveSettings, setDealStatus, undoDeal, updateDeal, useFreelance, type FreelanceData } from '@/data/freelance'
import { DAY_MS, effectiveStatus, fmtMinutes, fmtMoney, parseEntry, pitchExport, PLATFORMS, platformLabel, STAGE, type Period } from '@/data/freelanceStats'
import type { Currency, Deal, DealStatus, FreelanceSettings, Money, Platform } from '@/data/db'
import { age, fmtShortDay, now, pluralWord } from '@/lib/time'

const PLATFORM_KEY = 'kast.freelance.platform'
const CATEGORY: Record<string, string> = { ads: 'Реклама', subscription: 'Підписка', connects: 'Конекти', other: 'Витрата' }
const PLATFORM_TABS = PLATFORMS.map(({ value, short }) => ({ value, label: short }))

export function Freelance({ captureRef, onOpen }: { captureRef: React.RefObject<HTMLInputElement | null>; onOpen: (id: string) => void }) {
  const data = useFreelance()
  const [period, setPeriod] = useState<Period>('month')
  const [offset, setOffset] = useState(0)
  const [editing, setEditing] = useState<string | null>(null)
  const [paying, setPaying] = useState<Deal | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const toast = useToast()

  /** Усі заявки з текстом і результатом — у буфер обміну, щоб вставити в чат з AI */
  const exportForAI = async () => {
    if (!data) return
    const { text, count } = pitchExport(data.deals, data.settings, now())
    if (!count) return toast({ kind: 'info', title: 'Ще нема заявок з текстом', text: 'Відкрийте пропозицію й вставте текст, який надіслали клієнту' })
    try {
      await navigator.clipboard.writeText(text)
      toast({ title: `Скопійовано ${count} ${pluralWord(count, ['заявку', 'заявки', 'заявок'])}`, text: 'Вставте в чат з AI — інструкція для аналізу вже всередині' })
    } catch {
      toast({ kind: 'error', title: 'Не вдалося скопіювати', text: 'Спробуйте ще раз' })
    }
  }

  return (
    <Page
      light="Мій"
      heavy="фріланс"
      sub="Пропозиції, клієнти й гроші — одним рядком"
      actions={
        <div className="flex gap-2">
          <RoundButton icon="clipboard" label="Заявки для AI: скопіювати тексти з результатами" onClick={exportForAI} />
          <RoundButton icon="settings" label="Налаштування фрілансу" onClick={() => setSettingsOpen(true)} />
        </div>
      }
      side={data ? <FreelanceSide data={data} period={period} offset={offset} onPeriod={setPeriod} onOffset={setOffset} /> : null}
      main={
        data ? (
          <>
            <EntryBar captureRef={captureRef} settings={data.settings} />
            <DealLists data={data} onEdit={setEditing} onPay={setPaying} onOpen={onOpen} />
            <DealEditor deal={data.deals.find((d) => d.id === editing) ?? null} data={data} onClose={() => setEditing(null)} onOpen={onOpen} />
            <PayDialog deal={paying} settings={data.settings} onClose={() => setPaying(null)} />
            <FreelanceSettingsModal open={settingsOpen} settings={data.settings} onClose={() => setSettingsOpen(false)} />
          </>
        ) : null
      }
    />
  )
}

/* ───────── Рядок вводу ───────── */

/** Один рядок на все; що буде записано, видно ще до Enter — чипи під полем */
function EntryBar({ captureRef, settings }: { captureRef: React.RefObject<HTMLInputElement | null>; settings: FreelanceSettings }) {
  const toast = useToast()
  const [text, setText] = useState('')
  const [platform, setPlatform] = useState<Platform>(() => (localStorage.getItem(PLATFORM_KEY) as Platform) || 'upwork')
  useEffect(() => localStorage.setItem(PLATFORM_KEY, platform), [platform])
  const p = text.trim() ? parseEntry(text) : null
  const pf = p?.platform ?? platform
  const cur = p?.currency ?? settings.show

  const submit = async (v: string) => {
    // Поле звільняється одразу: наступний рядок можна писати, поки цей зберігається
    setText('')
    const res = await addEntry(v, platform, settings)
    if (!res.ok) {
      setText((cur) => cur || v)
      return toast({ kind: 'info', title: res.error })
    }
    toast({
      title: res.text,
      // Текст заявки — головне для аналізу в AI: підказуємо, де його додати
      text: res.kind === 'proposal' ? 'Текст заявки — клацніть на неї в списку' : undefined,
      action: {
        label: 'Скасувати',
        onClick: async () => {
          await removeRecord(res.id)
          if (res.restore) await saveSettings(res.restore)
        },
      },
    })
  }

  return (
    <section className="freelance-entry flex flex-col gap-3">
      <SegTabs compact label="Платформа" value={platform} options={PLATFORM_TABS} onChange={setPlatform} />
      <CaptureField
        ref={captureRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onSubmit={submit}
        placeholder="Пропозиція · +300$ оплата · −20$ реклама"
        aria-label="Запис: пропозиція, оплата (+) або витрата (−)"
        autoFocus
      />
      <div className="flex min-h-[30px] flex-wrap items-center gap-2 px-1" aria-live="polite">
        {p ? (
          <>
            <PulseChip tone={p.kind === 'proposal' ? 'steel' : p.kind === 'income' ? 'growth' : 'behind'}>
              {p.kind === 'proposal' ? (p.inbound || pf === 'fiverr' ? 'Клієнт написав сам' : 'Пропозиція') : p.kind === 'income' ? 'Оплата' : CATEGORY[p.category ?? 'other']}
            </PulseChip>
            <PulseChip tone="outline">{platformLabel(pf)}</PulseChip>
            {p.amount !== undefined && (
              <PulseChip tone="outline">
                {fmtMoney(p.amount, cur)}
                {p.kind === 'income' && settings.fees[pf] ? ` − ${settings.fees[pf]}% комісії` : ''}
              </PulseChip>
            )}
            {p.kind === 'proposal' && pf === 'upwork' && !p.inbound && <PulseChip tone="outline">{p.connects ?? settings.defaultConnects} конектів</PulseChip>}
            {p.kind === 'expense' && p.category === 'connects' && !!p.connects && <PulseChip tone="outline">{p.connects} конектів</PulseChip>}
            {p.kind !== 'proposal' && p.amount === undefined && <span className="text-[13px] font-semibold text-muted">допишіть суму</span>}
          </>
        ) : (
          <span className="text-[13px] font-semibold text-muted">Платформа словом: upwork, fh, fiverr, прямий · «запрошення» — клієнт прийшов сам · «20 конектів»</span>
        )}
      </div>
    </section>
  )
}

/* ───────── Списки ───────── */

const STATUS_LABEL: Record<DealStatus, string> = { sent: 'Знову чекає відповіді', ignored: 'Без відповіді', replied: 'Відповіли', hired: 'В роботі', done: 'Виконано' }
type Group = 'unpaid' | 'hired' | 'replied' | 'sent' | 'ignored' | 'closed'

/** Етапи шляху замовлення — стовпчики на початку рядка показують, докуди дійшло */
const STAGES = ['Подано', 'Розмова', 'В роботі', 'Виконано', 'Оплачено']
/** Обсяг роботи (подано, розмова) — violet; найм і гроші — growth; «Без відповіді» — докуди дійшла, тьмяно */
function stageOf(d: Deal, group: Group): { filled: number; tone: MarkerTone } {
  switch (group) {
    case 'closed':
      return { filled: 5, tone: 'growth' }
    case 'unpaid':
      return { filled: 4, tone: 'growth' }
    case 'hired':
      return { filled: 3, tone: 'growth' }
    case 'replied':
      return { filled: 2, tone: 'violet' }
    case 'ignored':
      return { filled: d.repliedAt ? 2 : 1, tone: 'violet' }
    default:
      return { filled: 1, tone: 'violet' }
  }
}

/** «сьогодні», «вчора», «3 дн тому», «2 тиж тому», «2 груд.» */
const ago = (ts: number) => {
  const a = age(ts)
  return /^\d+ (дн|тиж)$/.test(a) ? `${a} тому` : a
}

function DealLists({ data, onEdit, onPay, onOpen }: { data: FreelanceData; onEdit: (id: string) => void; onPay: (d: Deal) => void; onOpen: (id: string) => void }) {
  const { deals, money, settings: s, minutesByDeal } = data
  const toast = useToast()
  const paid = useMemo(() => new Set(money.filter((m) => m.kind === 'income' && m.dealId).map((m) => m.dealId!)), [money])
  const groups = useMemo(() => {
    const t = now()
    const g: Record<Group, Deal[]> = { unpaid: [], hired: [], replied: [], sent: [], ignored: [], closed: [] }
    for (const d of deals) {
      const st = effectiveStatus(d, t, s.ignoreDays)
      if (st === 'done') (paid.has(d.id) ? g.closed : g.unpaid).push(d)
      else g[st].push(d)
    }
    return g
  }, [deals, paid, s.ignoreDays])

  /** Статус одним кліком; «Скасувати» в підказці повертає все, як було */
  const move = async (d: Deal, status: DealStatus) => {
    const { placed, taskId, undo: before } = await setDealStatus(d, status, s)
    // «Скасувати» повертає дати й задачу точно як було: без нової задачі й без перерозкладу дня
    const undo = { label: 'Скасувати', onClick: () => undoDeal(before) }
    if (status === 'hired' && placed !== 'none')
      toast({
        title: 'Найняли!',
        text: placed === 'inbox' ? 'Задача вже у Вхідних' : 'Задача вже на сьогодні',
        action: taskId ? { label: 'Відкрити', onClick: () => onOpen(taskId) } : undefined,
      })
    else toast({ title: STATUS_LABEL[status], text: d.title, action: undo })
  }
  // Другий клік, поки перша оплата ще пишеться, не записує її вдруге
  const paying = useRef(new Set<string>())
  const pay = async (d: Deal) => {
    if (!d.amount) return onPay(d)
    if (paying.current.has(d.id)) return
    paying.current.add(d.id)
    try {
      const paid = await markPaid(d, s)
      if (paid)
        toast({
          title: `Оплачено ${fmtMoney(d.amount, d.currency)}`,
          text: s.fees[d.platform] ? `з комісією ${s.fees[d.platform]}%` : undefined,
          action: { label: 'Скасувати', onClick: () => undoDeal(paid) },
        })
    } finally {
      paying.current.delete(d.id)
    }
  }
  /** Клієнт прочитав (на Upwork — «Viewed»): статус лишається, позначка йде в статистику й експорт для AI */
  const markViewed = async (d: Deal) => {
    await updateDeal(d.id, { viewedAt: now() })
    toast({ title: 'Клієнт прочитав', text: d.title, action: { label: 'Скасувати', onClick: () => updateDeal(d.id, { viewedAt: null }) } })
  }
  const del = async (d: Deal) => {
    await removeRecord(d.id)
    toast({ kind: 'info', icon: 'trash', title: 'Видалено', text: d.title, action: { label: 'Скасувати', onClick: () => restoreRecord(d.id) } })
  }
  const act = (icon: IconName, label: string, onClick: () => void) => <RowAction key={label} icon={icon} label={label} onClick={onClick} />

  const row = (d: Deal, group: Group, actions: ReactNode[], muted?: boolean) => {
    const min = minutesByDeal.get(d.id)
    const st = stageOf(d, group)
    // Скільки з ignoreDays заявка вже мовчить — та сама шкала старіння, що й у Вхідних
    const waited = group === 'sent' ? (now() - d.sentAt) / (s.ignoreDays * DAY_MS) : 0
    const waitedDays = Math.floor((now() - d.sentAt) / DAY_MS)
    return (
      <PulseRow
        key={d.id}
        leading={<StagePips steps={STAGES.length} filled={st.filled} tone={st.tone} dim={muted} label={`Етап ${st.filled} з ${STAGES.length}: ${STAGES[st.filled - 1]}`} />}
        title={d.title}
        sub={[
          platformLabel(d.platform),
          d.client,
          d.jobType,
          d.viewedAt && STAGE[d.status] < 1 ? 'прочитав' : '',
          d.pitch?.trim() ? 'з текстом' : '',
          group === 'unpaid' && d.doneAt ? `виконано ${ago(d.doneAt)}` : age(d.sentAt),
        ]
          .filter(Boolean)
          .join(' · ')}
        age={waited > 0 ? { value: waited, tip: `Мовчить ${waitedDays} з ${s.ignoreDays} дн — потім сама піде в «Без відповіді»` } : undefined}
        meta={
          min || d.amount ? (
            <>
              {!!min && <span>{fmtMinutes(min)}</span>}
              {!!d.amount && <span className="font-bold text-soft">{fmtMoney(d.amount, d.currency)}</span>}
            </>
          ) : undefined
        }
        muted={muted}
        onClick={() => onEdit(d.id)}
        onDelete={() => del(d)}
        actions={
          <>
            {actions}
            <RowAction icon="trash" label="Видалити" tone="danger" onClick={() => del(d)} />
          </>
        }
      />
    )
  }

  return (
    <>
      {!deals.length && !money.length && (
        <div className="flex flex-col gap-2 rounded-card px-6 py-5 shadow-[inset_0_0_0_1px_var(--color-tile)]">
          <span className="text-[16px] font-extrabold">Почніть з одного рядка</span>
          <span className="text-[14px] font-semibold text-muted">
            Подали пропозицію — напишіть назву й Enter. Отримали гроші — «+450$». Заплатили за рекламу — «−20$ реклама». Решту статистика порахує сама.
          </span>
        </div>
      )}
      {groups.unpaid.length > 0 && (
        <ListSection icon="wallet" title="Чекає оплати" count={groups.unpaid.length}>
          {groups.unpaid.map((d) =>
            row(d, 'unpaid', [act('download', d.amount ? `Оплачено ${fmtMoney(d.amount, d.currency)}` : 'Оплачено', () => pay(d)), act('undo', 'Повернути в роботу', () => move(d, 'hired'))]),
          )}
        </ListSection>
      )}
      {groups.hired.length > 0 && (
        <ListSection icon="briefcase" title="В роботі" count={groups.hired.length}>
          {groups.hired.map((d) =>
            row(d, 'hired', [
              act('check', 'Виконано', () => move(d, 'done')),
              act('download', 'Оплачено', () => pay(d)),
              d.taskId && act('arrowUpRight', 'Відкрити задачу', () => onOpen(d.taskId!)),
            ]),
          )}
        </ListSection>
      )}
      {groups.replied.length > 0 && (
        <ListSection icon="mail" title="Розмови" count={groups.replied.length}>
          {groups.replied.map((d) => row(d, 'replied', [act('check', 'Найняли', () => move(d, 'hired')), act('archive', 'Не вийшло', () => move(d, 'ignored'))]))}
        </ListSection>
      )}
      {groups.sent.length > 0 && (
        <ListSection icon="send" title="Чекають відповіді" count={groups.sent.length}>
          {groups.sent.map((d) =>
            row(d, 'sent', [
              !d.viewedAt && act('eye', 'Прочитав', () => markViewed(d)),
              act('mail', 'Відповіли', () => move(d, 'replied')),
              act('check', 'Найняли', () => move(d, 'hired')),
              act('archive', 'Без відповіді', () => move(d, 'ignored')),
            ]),
          )}
        </ListSection>
      )}
      {groups.ignored.length > 0 && (
        <ListSection icon="archive" title="Без відповіді" count={groups.ignored.length} collapsible defaultOpen={false}>
          {groups.ignored.map((d) => row(d, 'ignored', [act('mail', 'Все ж відповіли', () => move(d, 'replied'))], true))}
        </ListSection>
      )}
      {groups.closed.length > 0 && (
        <ListSection icon="check" title="Завершені" count={groups.closed.length} collapsible defaultOpen={false}>
          {groups.closed.map((d) => row(d, 'closed', [], true))}
        </ListSection>
      )}
      {money.length > 0 && <MoneyList money={money} />}
    </>
  )
}

function MoneyList({ money }: { money: Money[] }) {
  const toast = useToast()
  const del = async (m: Money) => {
    await removeRecord(m.id)
    toast({ kind: 'info', icon: 'trash', title: 'Запис видалено', action: { label: 'Скасувати', onClick: () => restoreRecord(m.id) } })
  }
  return (
    <ListSection icon="table" title="Гроші" count={money.length} collapsible defaultOpen={false}>
      {money.slice(0, 50).map((m) => (
        <PulseRow
          key={m.id}
          title={m.note || (m.kind === 'income' ? 'Оплата' : CATEGORY[m.category ?? 'other'])}
          sub={[
            platformLabel(m.platform),
            m.kind === 'income' ? 'оплата' : m.category === 'connects' ? 'купівля конектів, рахується в пропозиціях' : CATEGORY[m.category ?? 'other'].toLowerCase(),
            fmtShortDay(m.at),
          ].join(' · ')}
          meta={
            <span className={cn('font-bold tabular-nums', m.kind === 'income' ? 'text-growth' : 'text-soft')}>
              {m.kind === 'income' ? '+' : '−'}
              {fmtMoney(m.amount, m.currency)}
              {m.fee ? <span className="ml-1.5 font-semibold text-muted">комісія {fmtMoney(m.fee, m.currency)}</span> : null}
            </span>
          }
          onDelete={() => del(m)}
          actions={<RowAction icon="trash" label="Видалити" tone="danger" onClick={() => del(m)} />}
        />
      ))}
    </ListSection>
  )
}

/* ───────── Редагування замовлення ───────── */

const STATUSES: { value: DealStatus; label: string }[] = [
  { value: 'sent', label: 'Подано' },
  { value: 'replied', label: 'Розмова' },
  { value: 'hired', label: 'В роботі' },
  { value: 'done', label: 'Виконано' },
]
const CURRENCIES: { value: Currency; label: string }[] = [
  { value: 'USD', label: '$' },
  { value: 'UAH', label: '₴' },
]
const toNumber = (v: string) => Number(v.replace(',', '.').replace(/[^\d.]/g, ''))

/** Усі поля замовлення в одному вікні; зберігається саме, без кнопки «Зберегти» */
function DealEditor({ deal, data, onClose, onOpen }: { deal: Deal | null; data: FreelanceData; onClose: () => void; onOpen: (id: string) => void }) {
  const toast = useToast()
  const jobs = useMemo(() => [...new Set(data.deals.map((d) => d.jobType?.trim()).filter(Boolean) as string[])], [data.deals])
  const clients = useMemo(() => [...new Set(data.deals.map((d) => d.client?.trim()).filter(Boolean) as string[])], [data.deals])
  const min = deal ? data.minutesByDeal.get(deal.id) : undefined
  const set = (patch: Partial<Deal>) => deal && updateDeal(deal.id, patch)
  // Конекти бувають лише в Upwork-пропозиції; повернулись до неї — свої конекти або типові, щоб витрати не зникли
  const connectsFor = (platform: Platform, inbound: 0 | 1) =>
    platform === 'upwork' && !inbound ? deal?.connects || data.settings.defaultConnects : 0
  return (
    <Modal open={!!deal} onClose={onClose} title={deal?.title || 'Замовлення'} description={deal ? `${platformLabel(deal.platform)} · ${fmtShortDay(deal.sentAt)}` : undefined}>
      {deal && (
        <div className="flex flex-col gap-4 pb-2">
          <Field label="Назва" value={deal.title} onSave={(title) => title.trim() && set({ title: title.trim() })} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Клієнт" value={deal.client ?? ''} list={clients} onSave={(client) => set({ client: client.trim() || undefined })} />
            <Field label="Тип роботи" value={deal.jobType ?? ''} list={jobs} placeholder="Експлейнер, лого…" onSave={(jobType) => set({ jobType: jobType.trim() || undefined })} />
          </div>
          <PitchField value={deal.pitch ?? ''} onSave={(pitch) => set({ pitch: pitch.trim() ? pitch : undefined })} />
          <div className="flex items-end gap-3">
            <Field label="Сума" value={deal.amount ? String(deal.amount) : ''} inputMode="decimal" placeholder="0" onSave={(v) => set({ amount: toNumber(v) > 0 ? toNumber(v) : undefined })} />
            <SegTabs label="Валюта" surface="canvas" value={deal.currency} options={CURRENCIES} onChange={(currency) => set({ currency })} />
          </div>
          <Label text="Платформа">
            {/* Не Upwork — конектів 0 (так рахують і старіші версії на інших пристроях); назад на Upwork — типова кількість, а не нуль */}
            <SegTabs compact label="Платформа" surface="canvas" value={deal.platform} options={PLATFORM_TABS} onChange={(platform) => set({ platform, connects: connectsFor(platform, deal.inbound) })} />
          </Label>
          <Label text="Статус">
            <SegTabs compact label="Статус" surface="canvas" value={deal.status === 'ignored' ? 'sent' : deal.status} options={STATUSES} onChange={(st) => setDealStatus(deal, st, data.settings)} />
          </Label>
          {deal.platform === 'upwork' && !deal.inbound && (
            <SettingRow title="Конекти" text="Скільки пішло на цю пропозицію">
              <Stepper size="sm" label="Конекти" value={deal.connects} min={0} max={100} onChange={(connects) => set({ connects })} />
            </SettingRow>
          )}
          {/* Прочитав — лише поки клієнт не відповів: відповідь і так означає, що прочитав */}
          {!deal.inbound && STAGE[deal.status] < 1 && !deal.repliedAt && (
            <SettingRow title="Клієнт прочитав" text="На Upwork — «Viewed»: видно, чи заявку відкривали">
              <SegTabs
                label="Клієнт прочитав"
                surface="canvas"
                value={deal.viewedAt ? 'yes' : 'no'}
                options={[
                  { value: 'no', label: 'Ні' },
                  { value: 'yes', label: 'Так' },
                ]}
                onChange={(v) => set({ viewedAt: v === 'yes' ? now() : null })}
              />
            </SettingRow>
          )}
          <SettingRow title="Клієнт прийшов сам" text="Запрошення чи повідомлення — не рахується як пропозиція">
            <SegTabs
              label="Клієнт прийшов сам"
              surface="canvas"
              value={deal.inbound ? 'yes' : 'no'}
              options={[
                { value: 'no', label: 'Ні' },
                { value: 'yes', label: 'Так' },
              ]}
              onChange={(v) => {
                const inbound = v === 'yes' ? 1 : 0
                set({ inbound, connects: connectsFor(deal.platform, inbound) })
              }}
            />
          </SettingRow>
          {deal.taskId && (
            <SettingRow title="Задача" text={min ? `витрачено ${fmtMinutes(min)}` : 'час рахує таймбокс у Фокусі'}>
              <Button size="sm" variant="steel" onClick={() => (onClose(), onOpen(deal.taskId!))}>
                Відкрити
              </Button>
            </SettingRow>
          )}
          <button
            onClick={async () => {
              await removeRecord(deal.id)
              onClose()
              toast({ kind: 'info', icon: 'trash', title: 'Видалено', text: deal.title, action: { label: 'Скасувати', onClick: () => restoreRecord(deal.id) } })
            }}
            className="flex h-11 items-center gap-2 self-start rounded-full px-4 text-[14px] font-bold text-muted transition-colors hover:bg-canvas hover:text-danger-text"
          >
            <Icon name="trash" size={16} />
            Видалити
          </button>
        </div>
      )}
    </Modal>
  )
}

/** Оплата, коли суму не домовлялись наперед: одне поле й Enter */
function PayDialog({ deal, settings, onClose }: { deal: Deal | null; settings: FreelanceSettings; onClose: () => void }) {
  const toast = useToast()
  const [v, setV] = useState('')
  const [cur, setCur] = useState<Currency>(settings.show)
  useEffect(() => {
    if (!deal) return
    setV('')
    setCur(deal.currency)
  }, [deal])
  // Enter двічі поспіль — одна оплата
  const busy = useRef(false)
  const save = async () => {
    const n = toNumber(v)
    if (!deal || !(n > 0) || busy.current) return
    busy.current = true
    try {
      const paid = await markPaid(deal, settings, n, cur)
      onClose()
      if (paid) toast({ title: `Оплачено ${fmtMoney(n, cur)}`, action: { label: 'Скасувати', onClick: () => undoDeal(paid) } })
    } finally {
      busy.current = false
    }
  }
  return (
    <Modal
      open={!!deal}
      onClose={onClose}
      size="sm"
      title="Скільки отримали?"
      description={deal?.title}
      footer={
        <Button variant="paper" onClick={save} disabled={!(toNumber(v) > 0)}>
          Записати оплату
        </Button>
      }
    >
      <div className="flex items-center gap-3 pb-2">
        <input autoFocus value={v} inputMode="decimal" onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} placeholder="0" aria-label="Сума оплати" className={inputCls} />
        <SegTabs label="Валюта" surface="canvas" value={cur} options={CURRENCIES} onChange={setCur} />
      </div>
    </Modal>
  )
}

/* ───────── Налаштування ───────── */

function FreelanceSettingsModal({ open, settings: s, onClose }: { open: boolean; settings: FreelanceSettings; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Фріланс" description="Один раз налаштували — далі Kast рахує сам">
      <div className="flex flex-col pb-2">
        <SettingRow title="Підсумки в">
          <SegTabs
            label="Валюта підсумків"
            surface="canvas"
            value={s.show}
            options={[
              { value: 'USD', label: 'Долари' },
              { value: 'UAH', label: 'Гривні' },
            ]}
            onChange={(show) => saveSettings({ show })}
          />
        </SettingRow>
        <SettingRow title="Курс" text="Гривень за долар — для перерахунку між валютами">
          <SmallNum value={s.rate} suffix="₴" onSave={(v) => toNumber(v) > 0 && saveSettings({ rate: toNumber(v) })} />
        </SettingRow>
        <SettingRow title="Ціна конекту Upwork" text={`Пропозиція на ${s.defaultConnects} конектів коштує ${fmtMoney(s.defaultConnects * s.connectPrice, 'USD')}`}>
          <SmallNum value={s.connectPrice} suffix="$" onSave={(v) => saveSettings({ connectPrice: toNumber(v) })} />
        </SettingRow>
        <SettingRow title="Конектів на пропозицію" text="Підставляється саме; інше число — «20 конектів» у рядку">
          <Stepper size="sm" label="Конектів на пропозицію" value={s.defaultConnects} min={0} max={100} onChange={(defaultConnects) => saveSettings({ defaultConnects })} />
        </SettingRow>
        {/* Чотири поля не влазять поруч із підписом — окремим рядком під ним */}
        <div className="flex flex-col gap-2 pb-2">
          <SettingRow title="Комісія платформ" text="Віднімається від оплати сама" />
          <div className="grid grid-cols-2 gap-2 min-[520px]:grid-cols-4">
            {PLATFORMS.map((p) => (
              <label key={p.value} className="flex flex-col gap-1.5 text-[13px] font-bold text-grey">
                <span className="px-1">{p.short}</span>
                <SmallNum value={s.fees[p.value]} suffix="%" onSave={(v) => toNumber(v) < 100 && saveSettings({ fees: { ...s.fees, [p.value]: toNumber(v) } })} />
              </label>
            ))}
          </div>
        </div>
        <SettingRow title="Коли найняли" text="Куди Kast сам кладе задачу замовлення">
          <SegTabs
            label="Коли найняли"
            surface="canvas"
            value={s.autoTask}
            options={[
              { value: 'off', label: 'Нікуди' },
              { value: 'inbox', label: 'Вхідні' },
              { value: 'today', label: 'Сьогодні' },
            ]}
            onChange={(autoTask) => saveSettings({ autoTask })}
          />
        </SettingRow>
        <SettingRow title="Без відповіді через" text="Стільки днів тиші — і пропозиція сама йде в «Без відповіді»">
          <Stepper size="sm" label="Днів до «Без відповіді»" value={s.ignoreDays} min={2} max={60} unit=" дн" onChange={(ignoreDays) => saveSettings({ ignoreDays })} />
        </SettingRow>
        <SettingRow title="Норма пропозицій на день" text={s.dailyNorm ? 'Видно в «Сьогодні»' : '0 — не показувати в «Сьогодні»'}>
          <Stepper size="sm" label="Норма пропозицій на день" value={s.dailyNorm} min={0} max={50} onChange={(dailyNorm) => saveSettings({ dailyNorm })} />
        </SettingRow>
      </div>
    </Modal>
  )
}

/* ───────── Поля ───────── */

const inputCls =
  'h-12 w-full min-w-0 rounded-full bg-canvas px-5 text-[15px] font-semibold text-paper caret-growth outline-none placeholder:text-muted focus:shadow-[inset_0_0_0_2px_var(--color-growth)]'

function Label({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <span className="px-1 text-[13px] font-extrabold text-grey">{text}</span>
      {children}
    </div>
  )
}

/**
 * Текст заявки: як надіслали клієнту, з абзацами. Зберігається, коли виходите з поля (Enter — новий рядок).
 * Потім усе йде в «Заявки для AI» разом із результатом.
 */
function PitchField({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  // Вікно закрили Escape чи кліком повз — blur не настає, а текст заявки губити не можна: зберігаємо при закритті
  const latest = useRef({ v, value, onSave })
  latest.current = { v, value, onSave }
  useEffect(
    () => () => {
      const { v: cur, value: saved, onSave: save } = latest.current
      if (cur !== saved) save(cur)
    },
    [],
  )
  const words = v.trim() ? v.trim().split(/\s+/).length : 0
  return (
    <Label text="Текст заявки">
      <textarea
        value={v}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => v !== value && onSave(v)}
        rows={5}
        placeholder="Вставте текст, який надіслали клієнту, — для аналізу в AI: що спрацювало, а що ні"
        aria-label="Текст заявки"
        className="min-h-32 w-full min-w-0 resize-y rounded-[24px] bg-canvas px-5 py-3.5 text-[15px] leading-[1.45] font-semibold text-paper caret-growth outline-none placeholder:text-muted focus:shadow-[inset_0_0_0_2px_var(--color-growth)]"
      />
      {words > 0 && <span className="px-1 text-[12px] font-semibold text-muted tabular-nums">{words} {pluralWord(words, ['слово', 'слова', 'слів'])}</span>}
    </Label>
  )
}

/** Поле, що зберігається при виході з нього або Enter */
function Field({ label, value, onSave, placeholder, list, inputMode }: { label: string; value: string; onSave: (v: string) => void; placeholder?: string; list?: string[]; inputMode?: 'decimal' }) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  const id = `fl-list-${label}`
  return (
    <Label text={label}>
      <input
        value={v}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => v !== value && onSave(v)}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        placeholder={placeholder}
        inputMode={inputMode}
        list={list?.length ? id : undefined}
        aria-label={label}
        className={inputCls}
      />
      {!!list?.length && (
        <datalist id={id}>
          {list.map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
      )}
    </Label>
  )
}

function SmallNum({ value, suffix, onSave }: { value: number; suffix: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(String(value))
  useEffect(() => setV(String(value)), [value])
  return (
    <span className="flex h-10 items-center gap-1 rounded-full bg-canvas pr-3 pl-4 focus-within:shadow-[inset_0_0_0_2px_var(--color-growth)]">
      <input
        value={v}
        inputMode="decimal"
        onChange={(e) => setV(e.target.value)}
        onBlur={() => v !== String(value) && onSave(v)}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className="w-12 min-w-0 flex-1 bg-transparent text-right text-[15px] font-bold text-paper tabular-nums caret-growth outline-none"
      />
      <span className="text-[13px] font-bold text-muted">{suffix}</span>
    </span>
  )
}
