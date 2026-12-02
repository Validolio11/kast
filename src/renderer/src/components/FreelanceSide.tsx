/*
 * Ліва колонка вкладки «Фріланс»: статистика за період. Зверху — головне (прибуток і темп пропозицій),
 * нижче — деталі. Колір лише зі змістом: зелений — ріст, червоний — спад; решта тиха.
 */
import { useMemo, type ReactNode } from 'react'
import { BarChart, cn, Icon, InfoRow, SegTabs } from '@/design-system'
import type { FreelanceData } from '@/data/freelance'
import {
  compareLabelFor,
  delta,
  fmtMinutes,
  fmtMoney,
  jobTypes,
  lastYearOffset,
  pace,
  periodRange,
  PLATFORMS,
  rangeLabel,
  shortLabel,
  topClientShare,
  totals,
  type Period,
} from '@/data/freelanceStats'
import { now, nowDate } from '@/lib/time'

const PERIODS: { value: Period; label: string }[] = [
  { value: 'week', label: 'Тиждень' },
  { value: 'month', label: 'Місяць' },
  { value: 'quarter', label: 'Квартал' },
  { value: 'year', label: 'Рік' },
]

export function FreelanceSide({
  data,
  period,
  offset,
  onPeriod,
  onOffset,
}: {
  data: FreelanceData
  period: Period
  offset: number
  onPeriod: (p: Period) => void
  onOffset: (n: number) => void
}) {
  const { deals, money, settings: s, minutesByDeal } = data
  const stats = useMemo(() => {
    const now = nowDate()
    const r = periodRange(period, offset, now)
    const prevR = periodRange(period, offset - 1, now)
    const yearR = periodRange(period, lastYearOffset(period, offset), now)
    const opts = { minutesByDeal }
    const series = Array.from({ length: 6 }, (_, i) => {
      const br = periodRange(period, offset - 5 + i, now)
      return { label: shortLabel(period, br), value: Math.max(0, Math.round(totals(deals, money, s, br).net)) }
    })
    return {
      r,
      prevR,
      yearR,
      cur: totals(deals, money, s, r, opts),
      prev: totals(deals, money, s, prevR, opts),
      year: totals(deals, money, s, yearR, opts),
      platforms: PLATFORMS.map((p) => ({ ...p, t: totals(deals, money, s, r, { ...opts, platform: p.value }) })).filter(
        (p) => p.t.proposals || p.t.hires || p.t.gross || p.t.spend.total,
      ),
      jobs: jobTypes(deals, s, r).slice(0, 3),
      top: topClientShare(deals, money, s, r),
      series,
    }
  }, [deals, money, s, minutesByDeal, period, offset])
  const p = useMemo(() => pace(deals, now()), [deals])
  const { cur, prev, year } = stats
  const $ = (n: number) => fmtMoney(n, s.show)
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—')
  const empty = !cur.proposals && !cur.hires && !cur.gross && !cur.spend.total

  return (
    <>
      <SegTabs compact label="Період" value={period} options={PERIODS} onChange={(v) => (onPeriod(v), onOffset(0))} />
      <div className="flex items-center gap-1 px-1">
        <NavBtn icon="chevronLeft" label="Попередній період" onClick={() => onOffset(offset - 1)} />
        <span className="min-w-0 flex-1 truncate text-center text-[15px] font-extrabold">{rangeLabel(period, stats.r)}</span>
        <NavBtn icon="chevronRight" label="Наступний період" disabled={offset >= 0} onClick={() => onOffset(offset + 1)} />
      </div>

      {/* Герой: чистий прибуток і порівняння з попереднім періодом і тим самим періодом торік */}
      <section className="flex flex-col gap-4 rounded-card bg-paper p-6 text-ink" aria-label="Чистий прибуток">
        <div className="flex flex-col gap-1.5">
          <span className="text-[14px] font-extrabold text-paper-muted">Чистий прибуток</span>
          <span className="text-[44px] leading-none font-extrabold tracking-[-0.045em] tabular-nums">{$(cur.profit)}</span>
          <span className="text-[13px] font-semibold text-paper-muted">
            дохід {$(cur.gross)} · комісії {$(cur.fees)} · витрати {$(cur.spend.total)}
          </span>
        </div>
        <div className="flex flex-col gap-1.5">
          <Compare value={delta(cur.profit, prev.profit)} label={compareLabelFor(period, stats.prevR)} />
          <Compare value={delta(cur.profit, year.profit)} label={compareLabelFor(period, stats.yearR)} />
        </div>
      </section>

      {/* Темп: помітно менше пропозицій, ніж звично, — видно одразу, без жодних дій */}
      {p.drop !== null ? (
        <InfoRow tone="accent" icon="trendingDown" title={`Подаєтесь менше на ${Math.round(p.drop * 100)}%`} text={`${p.week} за 7 днів, звично ${Math.round(p.usual)}`} />
      ) : (
        p.week + p.usual > 0 && <InfoRow icon="trendingUp" title={`${p.week} за 7 днів`} text={p.usual ? `звично ${Math.round(p.usual)} на тиждень` : 'пропозицій'} />
      )}

      {empty ? (
        <p className="px-1 text-[14px] font-semibold text-muted">За цей період ще нічого не записано.</p>
      ) : (
        <>
          <Group title="Пропозиції">
            <Row label="Подано" value={String(cur.proposals)} change={delta(cur.proposals, prev.proposals)} />
            <Row label="Відповіли" value={`${cur.replied} · ${pct(cur.replied, cur.proposals)}`} />
            <Row label="Найняли" value={`${cur.hiredFromProposals} · ${pct(cur.hiredFromProposals, cur.proposals)}`} />
            {cur.connects > 0 && <Row label="Конектів" value={String(cur.connects)} />}
            {cur.hires > cur.hiredFromProposals && <Row label="Найняли без пропозиції" value={String(cur.hires - cur.hiredFromProposals)} />}
          </Group>

          <Group title="Витрати">
            {cur.spend.connects > 0 && <Row label="Конекти" value={$(cur.spend.connects)} />}
            {cur.spend.ads > 0 && <Row label="Реклама" value={$(cur.spend.ads)} />}
            {cur.spend.subscription > 0 && <Row label="Підписки" value={$(cur.spend.subscription)} />}
            {cur.spend.other > 0 && <Row label="Інше" value={$(cur.spend.other)} />}
            <Row label="Разом" value={$(cur.spend.total)} change={delta(cur.spend.total, prev.spend.total)} badUp />
            {cur.costPerClient !== null && <Row label="Ціна одного клієнта" value={$(cur.costPerClient)} />}
          </Group>

          <Group title="Клієнти">
            <Row label="Нові" value={String(cur.newClients)} change={delta(cur.newClients, prev.newClients)} />
            <Row label="Повторні" value={String(cur.repeatClients)} />
            {cur.avgCheck !== null && <Row label="Середній чек" value={$(cur.avgCheck)} />}
            {cur.hours > 0 && <Row label="Годин на замовлення" value={fmtMinutes(cur.hours * 60)} />}
            {cur.hourly !== null && <Row label="Чисто за годину" value={$(cur.hourly)} />}
          </Group>

          {stats.top && stats.top.share >= 0.5 && (
            <InfoRow icon="info" title={`${Math.round(stats.top.share * 100)}% доходу від ${stats.top.client}`} text="залежність від одного клієнта" />
          )}

          {stats.platforms.length > 0 && (
            <Group title="Платформи">
              {stats.platforms.map(({ value, label, t }) => (
                <Row
                  key={value}
                  label={label}
                  sub={`${t.proposals} проп. · ${t.hires} найм.${t.spend.total ? ` · витрати ${$(t.spend.total)}` : ''}`}
                  value={$(t.net - t.spend.total)}
                />
              ))}
            </Group>
          )}

          {stats.jobs.length > 0 && (
            <Group title="Що наймають">
              {stats.jobs.map((j) => (
                <Row key={j.jobType} label={j.jobType} sub={`${j.proposals} проп. · ${j.hired} найм.`} value={j.avg !== null ? $(j.avg) : pct(j.hired, j.proposals)} />
              ))}
            </Group>
          )}
        </>
      )}

      {stats.series.some((b) => b.value) && (
        <section className="rounded-card px-5 py-4 shadow-[inset_0_0_0_1px_var(--color-tile)]">
          <h3 className="text-[13px] font-extrabold text-grey">Чистий дохід</h3>
          <BarChart data={stats.series} height={170} unit={s.show === 'USD' ? ' $' : ' ₴'} summary={`Чистий дохід: ${stats.series.map((b) => `${b.label} ${b.value}`).join(', ')}`} initialActive={5} />
        </section>
      )}
    </>
  )
}

function NavBtn({ icon, label, onClick, disabled }: { icon: 'chevronLeft' | 'chevronRight'; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="grid size-10 shrink-0 place-items-center rounded-full text-grey transition-colors hover:bg-tile hover:text-paper disabled:opacity-30 disabled:hover:bg-transparent"
    >
      <Icon name={icon} size={18} />
    </button>
  )
}

/** Зміна до іншого періоду: зелена капсула — ріст, червона — спад */
function Compare({ value, label }: { value: number | null; label: string }) {
  if (value === null) return <span className="text-[13px] font-semibold text-paper-muted">{label}: ще немає даних</span>
  const up = value >= 0
  return (
    <span className="flex items-center gap-2 text-[13px] font-bold">
      <span className={cn('inline-flex h-6 items-center gap-1 rounded-chip px-2 tabular-nums', up ? 'bg-growth text-ink' : 'bg-behind text-ink')}>
        <Icon name={up ? 'trendingUp' : 'trendingDown'} size={13} />
        {up ? '+' : '−'}
        {Math.abs(Math.round(value * 100))}%
      </span>
      <span className="text-paper-muted">{label}</span>
    </span>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col rounded-card px-5 py-4 shadow-[inset_0_0_0_1px_var(--color-tile)]">
      <h3 className="mb-1 text-[13px] font-extrabold text-grey">{title}</h3>
      {children}
    </section>
  )
}

/** Рядок статистики: назва ліворуч, число праворуч; зміна — маленька й кольорова лише зі змістом */
function Row({ label, sub, value, change, badUp }: { label: string; sub?: string; value: string; change?: number | null; badUp?: boolean }) {
  const good = change != null && (badUp ? change <= 0 : change >= 0)
  return (
    <div className="flex min-h-9 items-center justify-between gap-3 border-b border-hairline py-1.5 last:border-b-0">
      <div className="min-w-0">
        <div className="truncate text-[14px] font-semibold text-soft">{label}</div>
        {sub && <div className="truncate text-[12px] font-semibold text-muted">{sub}</div>}
      </div>
      <div className="flex shrink-0 items-baseline gap-2">
        {change != null && change !== 0 && (
          <span className={cn('text-[12px] font-bold tabular-nums', good ? 'text-growth' : 'text-danger-text')}>
            {change > 0 ? '+' : '−'}
            {Math.abs(Math.round(change * 100))}%
          </span>
        )}
        <span className="text-[15px] font-extrabold text-white tabular-nums">{value}</span>
      </div>
    </div>
  )
}
