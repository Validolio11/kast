/*
 * Karkas Pulse для Kast: чорне полотно, капсули, цифра — герой, зелений лише для росту.
 * Кожна сторінка збирається однаково: PageHead (компактний заголовок в один рядок) → PageGrid (колонка 400px + основна).
 * Джерело токенів і правил — дизайн-система «Karkas Pulse» у конструкторі.
 */
import { createContext, forwardRef, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type InputHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon, type IconName } from './Icon'
import { cn } from './utils'
import { useSlidingPill } from './motion'

/* ───────────── Знак ───────────── */
/** Блоковий K на колі paper — знак Kast у тій самій формі, що й знак Karkas */
export function KastMark({ size = 44 }: { size?: number }) {
  return (
    <span className="grid shrink-0 place-items-center rounded-full bg-paper text-ink" style={{ width: size, height: size }}>
      <svg width={size * 0.5} height={size * 0.5} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M3 2h7v7h3V2h8v7l-4 4 4 4v5h-8v-7h-3v7H3z" />
      </svg>
    </span>
  )
}

/* ───────────── Шапка ───────────── */
export interface NavTab<T extends string> {
  id: T
  label: string
  icon?: IconName
  /** Нейтральна цифра поруч (не червоний бейдж) */
  count?: number
  tip?: string
  /** Другорядна вкладка: менший рядок із відступом під головною */
  sub?: boolean
}

/** Ліве меню для комп’ютера; мобільна навігація залишається окремою. */
export function AppSidebar<T extends string>({ tabs, active, onSelect, onSettings, settingsBadge }: {
  tabs: NavTab<T>[]
  active: T
  onSelect: (id: T) => void
  onSettings: () => void
  settingsBadge?: ReactNode
}) {
  // Вибрана вкладка — пігулка, що перебігає між пунктами (Tab pill)
  const { host, pill } = useSlidingPill<HTMLElement>('[aria-current="page"]', active, 'bg-paper')
  return (
    <aside className="app-sidebar" aria-label="Головне меню">
      <div className="app-sidebar-brand drag">
        <KastMark size={40} />
        <span className="sidebar-label text-[22px] font-extrabold tracking-tight">Kast</span>
      </div>
      <nav ref={host} className="app-sidebar-nav no-drag relative isolate" aria-label="Розділи">
        {pill}
        {tabs.map(t => {
          const selected = t.id === active
          return (
            <button key={t.id} onClick={() => onSelect(t.id)} aria-label={t.count ? `${t.label}, ${t.count}` : t.label} aria-current={selected ? 'page' : undefined} title={`${t.label}${t.tip ? ` · ${t.tip}` : ''}`} className={cn('sidebar-nav-item', t.sub && 'sidebar-nav-sub', selected ? 'text-ink font-extrabold' : 'text-grey hover:bg-tile hover:text-paper font-semibold')}>
              {t.icon && <Icon name={t.icon} size={t.sub ? 16 : 21} className="shrink-0" />}
              <span className="sidebar-label min-w-0 flex-1 truncate text-left">{t.label}</span>
              {!!t.count && <span className={cn('sidebar-count text-[12px] font-bold tabular-nums', selected ? 'text-paper-muted' : 'text-muted')}>{t.count > 999 ? '999+' : t.count}</span>}
            </button>
          )
        })}
      </nav>
      <div className="app-sidebar-footer no-drag">
        <button className="sidebar-nav-item text-grey hover:bg-tile hover:text-paper font-semibold" aria-label="Налаштування" title="Налаштування · Ctrl + ," onClick={onSettings}>
          <Icon name="cog" size={21} className="shrink-0" />
          <span className="sidebar-label min-w-0 flex-1 truncate text-left">Налаштування</span>
          {settingsBadge && <span className="sidebar-status grid shrink-0">{settingsBadge}</span>}
        </button>
      </div>
    </aside>
  )
}

/** Заголовок активної сторінки знаходиться в шапці над робочою областю. */
export function AppHeader({ title, headingRef, actions, windowControls }: {
  title: string
  headingRef: (element: HTMLDivElement | null) => void
  actions?: ReactNode
  windowControls?: ReactNode
}) {
  return (
    <header className="desktop-app-header app-header drag min-w-0 shrink-0 items-center gap-4 select-none" aria-label="Панель вікна">
      <div ref={headingRef} className="app-header-heading min-w-0 flex-1" data-fallback={title} />
      <div className="app-header-actions no-drag flex shrink-0 items-center justify-end gap-2">
        {actions}
        {windowControls}
      </div>
    </header>
  )
}

/** Шапка 76px: знак, вкладки-капсули по центру, дії й кнопки вікна праворуч. Порожні місця тягнуть вікно. */
export function AppMobileHeader<T extends string>({
  tabs,
  active,
  onSelect,
  actions,
  windowControls,
}: {
  tabs: NavTab<T>[]
  active: T
  onSelect: (id: T) => void
  actions?: ReactNode
  windowControls?: ReactNode
}) {
  const { host: navHost, pill: navPill } = useSlidingPill<HTMLElement>('[aria-current="page"]', active, 'bg-paper')
  return (
    <header className="mobile-app-header app-header drag grid min-h-[76px] min-w-0 w-full shrink-0 grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-4 py-4 select-none">
      <KastMark />
      <span className="mobile-current-title">{tabs.find((t) => t.id === active)?.label}</span>
      <nav ref={navHost} aria-label="Розділи" className="app-nav relative isolate flex min-w-0 items-center justify-center gap-1">
        {navPill}
        {tabs.map((t) => {
          const on = t.id === active
          return (
            <button
              key={t.id}
              onClick={() => onSelect(t.id)}
              aria-current={on ? 'page' : undefined}
              data-tip={t.tip}
              className={cn(
                'app-nav-item no-drag inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-5 text-[15px] whitespace-nowrap transition-colors duration-150 max-[900px]:px-4',
                on ? 'font-extrabold text-ink' : 'font-semibold text-grey hover:bg-tile hover:text-paper',
              )}
            >
              {t.icon && <Icon name={t.icon} size={21} className="mobile-nav-icon" />}
              <span>{t.label}</span>
              {!!t.count && <span className={cn('app-nav-count text-[13px] font-bold tabular-nums', on ? 'text-paper-muted' : 'text-muted')}>{t.count}</span>}
            </button>
          )
        })}
      </nav>
      <div className="app-header-actions no-drag flex min-w-0 items-center justify-end gap-2">
        {actions}
        {windowControls}
      </div>
    </header>
  )
}

export function WindowControls({
  maximized,
  onMinimize,
  onToggleMaximize,
  onClose,
}: {
  maximized: boolean
  onMinimize: () => void
  onToggleMaximize: () => void
  onClose: () => void
}) {
  const btn = 'grid size-9 place-items-center rounded-full text-soft transition-colors hover:bg-steel hover:text-white'
  return (
    <div className="desktop-window-controls ml-2 flex shrink-0 items-center gap-0.5 rounded-[26px] bg-tile p-1">
      <button className={btn} onClick={onMinimize} aria-label="Згорнути">
        <Icon name="minus" size={16} />
      </button>
      <button className={btn} onClick={onToggleMaximize} aria-label={maximized ? 'Відновити' : 'Розгорнути'}>
        <Icon name={maximized ? 'copy' : 'square'} size={14} />
      </button>
      <button className={cn(btn, 'hover:bg-behind')} onClick={onClose} aria-label="Закрити у трей">
        <Icon name="x" size={16} />
      </button>
    </div>
  )
}

/** Кругла кнопка-іконка 44/56px */
export function RoundButton({
  icon,
  label,
  onClick,
  badge,
  size = 44,
  tone = 'tile',
}: {
  icon: IconName
  label: string
  onClick: () => void
  badge?: ReactNode
  size?: 44 | 56
  tone?: 'tile' | 'paper' | 'paper-line'
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      data-tip={label}
      className={cn(
        'relative grid shrink-0 place-items-center rounded-full transition-[background-color,transform] duration-150 active:scale-[0.97]',
        tone === 'tile' && 'bg-tile text-paper hover:bg-steel',
        tone === 'paper' && 'bg-paper text-ink hover:bg-white',
        tone === 'paper-line' && 'bg-paper-line text-ink hover:bg-[#d8d8d6]',
      )}
      style={{ width: size, height: size }}
    >
      <Icon name={icon} size={size === 56 ? 20 : 18} />
      {badge && <span className="absolute right-px bottom-px grid">{badge}</span>}
    </button>
  )
}

/* ───────────── Сторінка ───────────── */
/**
 * Заголовок сторінки в один рядок: тонка й жирна частини зі спільною базовою лінією.
 * Компактний розмір залишає більше місця для вмісту; на вузькому екрані текст обрізається.
 */
export const PageHeaderContext = createContext<HTMLElement | null>(null)

export function PageHead({ light, heavy, sub, actions }: { light: string; heavy: string; sub?: ReactNode; actions?: ReactNode }) {
  const host = useContext(PageHeaderContext)
  const content = (
    <div className="page-head mb-7 flex animate-enter items-start justify-between gap-5">
      <div className="flex min-w-0 flex-1 flex-col items-start gap-3.5">
        <h1 title={`${light} ${heavy}`} className="w-full truncate text-[clamp(28px,3vw,40px)] leading-[1.1] tracking-[-0.035em] uppercase">
          <span className="font-light">{light}</span>{' '}
          <span className="font-extrabold">{heavy}</span>
        </h1>
        {sub && <div className="text-[14px] font-bold text-grey">{sub}</div>}
      </div>
      {actions && <div className="no-drag flex shrink-0 flex-wrap items-center justify-end gap-2">{actions}</div>}
    </div>
  )
  return host ? createPortal(content, host) : content
}

/** Гнучкі колонки; перемикання залежить від ширини вмісту після бокового меню. */
export function PageGrid({ side, main, fill }: { side: ReactNode; main: ReactNode; fill?: boolean }) {
  return (
    <div
      className={cn(
        'page-grid grid min-w-0 w-full items-start gap-6',
        fill && 'page-grid-fill items-stretch',
      )}
    >
      {/* Висоту й кількість колонок визначає доступна ширина робочої області. */}
      <div className="page-grid-side enter-stagger flex min-w-0 flex-col gap-3 [--enter-base:80ms]">
        {side}
      </div>
      {/* Перший список у колонці починається без верхнього відступу — рівно з полем ліворуч */}
      <div className={cn('page-grid-main enter-stagger flex min-w-0 flex-col gap-3 [--enter-base:160ms] [&>section:first-child>h2]:mt-0')}>
        {main}
      </div>
    </div>
  )
}

/* ───────────── Поле запису ───────────── */
export interface CaptureFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onSubmit'> {
  icon?: IconName
  onSubmit: (value: string) => void
  /** Поле-фільтр: без кнопки відправлення */
  search?: boolean
  /** Кругла paper-кнопка праворуч, коли поле порожнє (наприклад, «Нова нотатка») */
  action?: { icon: IconName; label: string; onClick: () => void }
}

/** Капсула 56px на tile: пишеш і Enter. Фокус — внутрішня зелена обвідка, як у пошуку Karkas. */
export const CaptureField = forwardRef<HTMLInputElement, CaptureFieldProps>(function CaptureField(
  { icon = 'plus', onSubmit, search, action, className, value, autoFocus, ...rest },
  ref,
) {
  const has = typeof value === 'string' && value.trim().length > 0
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (has) onSubmit((value as string).trim())
      }}
      className={cn(
        'group flex h-14 shrink-0 items-center gap-3 rounded-full bg-tile pr-1.5 pl-5 transition-shadow duration-150',
        'focus-within:shadow-[inset_0_0_0_2px_var(--color-growth)]',
        className,
      )}
    >
      <Icon name={icon} size={18} className="shrink-0 text-grey" />
      <input
        ref={ref}
        value={value}
        autoFocus={autoFocus && !matchMedia('(max-width: 759px)').matches}
        className="h-full min-w-0 flex-1 bg-transparent text-[16px] font-semibold text-paper caret-growth outline-none placeholder:text-muted"
        {...rest}
      />
      {has && !search ? (
        <button
          type="submit"
          aria-label="Додати"
          className="grid size-11 shrink-0 animate-pop place-items-center rounded-full bg-paper text-ink transition active:scale-90"
        >
          <Icon name="arrowRight" size={18} />
        </button>
      ) : (
        action && (
          <button
            type="button"
            onClick={action.onClick}
            aria-label={action.label}
            data-tip={action.label}
            data-tip-align="end"
            className="grid size-11 shrink-0 place-items-center rounded-full bg-paper text-ink transition active:scale-90"
          >
            <Icon name={action.icon} size={18} />
          </button>
        )
      )}
    </form>
  )
})

/* ───────────── Картка ───────────── */
export type CardTone = 'tile' | 'paper' | 'growth' | 'data' | 'steel' | 'outline'
const cardTone: Record<CardTone, string> = {
  tile: 'bg-tile text-white',
  paper: 'bg-paper text-ink',
  growth: 'bg-growth text-ink',
  data: 'bg-data text-white',
  steel: 'bg-steel text-white',
  outline: 'text-paper shadow-[inset_0_0_0_1px_var(--color-tile)]',
}

export function Card({ tone = 'tile', className, children, style }: { tone?: CardTone; className?: string; children: ReactNode; style?: CSSProperties }) {
  return (
    <section className={cn('relative overflow-hidden rounded-card p-6', cardTone[tone], className)} style={style}>
      {children}
    </section>
  )
}

/** Заголовок списку 22px/800 з тихою цифрою; icon — гола іконка стану групи (docs/design-markers.md) */
export function ListTitle({
  children,
  count,
  collapsible,
  open = true,
  onToggle,
  icon,
}: {
  children: ReactNode
  count?: ReactNode
  collapsible?: boolean
  open?: boolean
  onToggle?: () => void
  icon?: IconName
}) {
  const inner = (
    <>
      {icon && <Icon name={icon} size={20} className="shrink-0 text-grey" />}
      {children}
      {count !== undefined && <span className="text-[15px] font-bold text-muted tabular-nums">{count}</span>}
      {collapsible && <Icon name="chevronDown" size={18} className={cn('text-muted transition-transform duration-200', !open && '-rotate-90')} />}
    </>
  )
  return (
    <h2 className="mt-4 mb-1 ml-3.5 flex items-center gap-2.5 text-[22px] font-extrabold tracking-[-0.02em]">
      {collapsible ? (
        <button onClick={onToggle} aria-expanded={open} className="flex items-center gap-2.5 rounded-full">
          {inner}
        </button>
      ) : (
        inner
      )}
    </h2>
  )
}

/** Група зі згортанням: заголовок і рядки */
export function ListSection({
  title,
  count,
  collapsible,
  defaultOpen = true,
  first,
  icon,
  children,
}: {
  title: string
  count?: ReactNode
  collapsible?: boolean
  defaultOpen?: boolean
  /** Перша група на сторінці — без верхнього відступу */
  first?: boolean
  icon?: IconName
  children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className={cn('flex flex-col gap-2', first && '[&>h2]:mt-0')}>
      <ListTitle icon={icon} count={count} collapsible={collapsible} open={open} onToggle={() => setOpen((o) => !o)}>
        {title}
      </ListTitle>
      {(!collapsible || open) && children}
    </section>
  )
}

/* ───────────── Рядок задачі ───────────── */
/** Капсула 60px з тонкою обвідкою tile; дії з'являються при наведенні */
/** Сторінка ще з'являється (перша секунда): рядки, що вже є, їдуть разом зі своєю секцією */
export const EnteringContext = createContext(false)

/**
 * Клас появи рядка вирішується раз, при монтуванні: рядок, що був на сторінці під час її появи, не анімується
 * ніколи (інакше, коли поява закінчується, анімація вмикається й рядки підстрибують удруге). Анімується лише доданий пізніше.
 */
export function useRowEnter() {
  const entering = useContext(EnteringContext)
  const [cls] = useState(() => (entering ? '' : 'row-enter'))
  return cls
}

export function PulseRow({
  leading,
  title,
  sub,
  meta,
  actions,
  onClick,
  done,
  selected,
  muted,
  age,
  finishing,
  onMenu,
  onDelete,
}: {
  leading?: ReactNode
  title: ReactNode
  sub?: ReactNode
  meta?: ReactNode
  actions?: ReactNode
  onClick?: () => void
  /** Контекстне меню: права кнопка, клавіша меню або Shift+F10 (тоді — під рядком) */
  onMenu?: (x: number, y: number) => void
  /** Delete на рядку у фокусі — видалити (з «Скасувати» в підказці) */
  onDelete?: () => void
  done?: boolean
  selected?: boolean
  muted?: boolean
  /** Старіння: маленька шкала перед мета-даними (value 0…1) і підказка з кількістю днів */
  age?: { value: number; tip: string }
  /** Задачу щойно виконано: спливає «+1 зроблено», рядок від'їжджає й тьмяніє, потім іде у «Зроблено» */
  finishing?: boolean
}) {
  const enter = useRowEnter()
  return (
    <div
      className={cn(
        'pulse-row group relative flex min-h-[60px] items-center gap-3.5 rounded-[30px] pr-4 pl-3.5 transition-colors duration-150',
        enter,
        finishing && 'animate-row-away',
        selected ? 'bg-steel' : 'shadow-[inset_0_0_0_1px_var(--color-tile)] hover:bg-tile',
        onClick && 'cursor-pointer',
      )}
      onClick={onClick}
      onContextMenu={
        onMenu &&
        ((e) => {
          e.preventDefault()
          onMenu(e.clientX, e.clientY)
        })
      }
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return
        if (onClick && e.key === 'Enter') onClick()
        if (onDelete && e.key === 'Delete') {
          e.preventDefault()
          onDelete()
        }
        if (onMenu && (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey))) {
          e.preventDefault()
          const r = e.currentTarget.getBoundingClientRect()
          onMenu(r.left + 24, r.bottom)
        }
      }}
      tabIndex={onClick ? 0 : undefined}
      role={onClick ? 'button' : undefined}
    >
      {leading && (
        <div className="flex shrink-0 items-center" onClick={(e) => e.stopPropagation()}>
          {leading}
        </div>
      )}
      <div className="min-w-0 flex-1 py-3">
        <div className={cn('truncate text-[15px] font-semibold text-white', muted && 'text-grey', done && 'text-muted line-through decoration-violet decoration-2')}>
          {title}
        </div>
        {sub && <div className="mt-0.5 truncate text-[13px] font-semibold text-muted">{sub}</div>}
      </div>
      {actions && (
        <div
          className="pulse-row-actions flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100"
          onClick={(e) => e.stopPropagation()}
        >
          {actions}
        </div>
      )}
      {(meta || (age && age.value > 0)) && (
        <div
          className={cn('pulse-row-meta flex shrink-0 items-center gap-2 text-[13px] font-semibold text-muted transition-opacity duration-200', finishing && 'opacity-0')}
          onClick={(e) => e.stopPropagation()}
        >
          {age && age.value > 0 && <AgeScale {...age} />}
          {meta}
        </div>
      )}
      {finishing && (
        <span className="pointer-events-none absolute top-1/2 right-5 -mt-[13px] h-[26px] animate-plus-up rounded-[13px] bg-growth px-2.5 text-[13px] leading-[26px] font-extrabold text-ink">
          +1 зроблено
        </span>
      )}
    </div>
  )
}

/**
 * Шкала старіння: маленька доріжка, у ній зелена капсула з відступом (стиль усіх прогрес-ліній Kast).
 * Заповнюється з віком задачі; останні дні перед «Колись» штрихи рухаються. Без червоного «прострочено».
 */
function AgeScale({ value, tip }: { value: number; tip: string }) {
  const v = Math.max(0, Math.min(1, value))
  return (
    <span role="img" aria-label={tip} data-tip={tip} data-tip-align="end" className="mr-1 grid h-[30px] items-center">
      <span className="relative block h-3 w-20 overflow-hidden rounded-full bg-white/[0.06]">
        {v > 0 && (
          <span
            className={cn('absolute inset-y-[2px] left-[2px] animate-grow-in rounded-full bg-growth transition-[width] duration-700 ease-pulse [--grow-from:8px]', v >= 0.85 && 'animate-[grow-in_1.1s_var(--ease-pulse)_0.3s_backwards,pulse_2s_cubic-bezier(0.4,0,0.6,1)_1.4s_infinite]')}
            style={{ width: `max(8px, calc((100% - 4px) * ${v}))` }}
          />
        )}
        {/* Обводка окремим шаром над штриховкою, щоб не ховалась під заповненням */}
        <span aria-hidden className="pointer-events-none absolute inset-0 rounded-full shadow-[inset_0_0_0_1px_rgb(255_255_255/0.18)]" />
      </span>
    </span>
  )
}

/** Кругла галочка 32px: порожня — обвідка steel, виконано — paper */
const SPARKS = [0, 45, 90, 135, 180, 225, 270, 315]

/** Кругла галочка 32px. Коли її ставлять кліком — пружинить, лінія малюється, розлітаються 8 зелених іскор. */
export function CheckCircle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  const [burst, setBurst] = useState(0)
  return (
    <button
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={() => {
        if (!checked) setBurst((b) => b + 1)
        onChange(!checked)
      }}
      className={cn(
        'relative grid size-8 place-items-center rounded-full transition-[background-color,box-shadow,color] duration-200 active:scale-90',
        checked
          ? cn('bg-paper text-ink', burst > 0 && 'animate-check-pop')
          : 'text-transparent shadow-[inset_0_0_0_2px_var(--color-steel)] hover:text-muted hover:shadow-[inset_0_0_0_2px_var(--color-paper)]',
      )}
    >
      <svg key={checked ? burst : 'off'} width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M20 6 9 17l-5-5" pathLength={1} className={cn(checked && burst > 0 && 'animate-check-draw [stroke-dasharray:1]')} />
      </svg>
      {checked &&
        burst > 0 &&
        SPARKS.map((a) => (
          <span
            key={`${burst}-${a}`}
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-1/2 -m-[2.5px] size-[5px] animate-spark rounded-full bg-growth"
            style={{ '--a': `${a}deg` } as CSSProperties}
          />
        ))}
    </button>
  )
}

export function RowAction({ icon, label, onClick, tone = 'ghost' }: { icon: IconName; label: string; onClick: () => void; tone?: 'ghost' | 'danger' }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      data-tip={label}
      className={cn(
        'grid h-11 w-9 place-items-center rounded-full text-muted transition-colors duration-150 hover:bg-tile hover:text-paper',
        tone === 'danger' && 'hover:text-danger-text',
      )}
    >
      <Icon name={icon} size={17} />
    </button>
  )
}

/* ───────────── Чипи ───────────── */
export type PulseChipTone = 'canvas' | 'steel' | 'growth' | 'data' | 'behind' | 'paper' | 'tile' | 'outline'
const chipTone: Record<PulseChipTone, string> = {
  canvas: 'bg-canvas text-white',
  steel: 'bg-steel text-white',
  growth: 'bg-growth text-ink',
  data: 'bg-data text-white',
  behind: 'bg-behind text-ink',
  paper: 'bg-paper text-ink',
  tile: 'bg-tile text-soft',
  outline: 'text-muted shadow-[inset_0_0_0_1px_var(--color-steel)]',
}

/** Чип 30px: стан або надзаголовок картки (з крапкою кольору змісту) */
export function PulseChip({
  tone = 'canvas',
  dot,
  icon,
  children,
  className,
}: {
  tone?: PulseChipTone
  dot?: string
  icon?: IconName
  children: ReactNode
  className?: string
}) {
  return (
    <span className={cn('inline-flex h-[30px] items-center gap-2 rounded-chip px-3 text-[13px] font-extrabold whitespace-nowrap', chipTone[tone], className)}>
      {dot && <span className="size-2 rounded-full" style={{ background: dot }} />}
      {icon && <Icon name={icon} size={14} />}
      {children}
    </span>
  )
}

export interface ChipOption<T extends string> {
  value: T
  label: string
  icon: IconName
}

/** Чип, що одним кліком перемикає на наступний варіант */
export function CycleChip<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: ChipOption<T>[]
  onChange: (v: T) => void
  label: string
}) {
  const i = Math.max(0, options.findIndex((o) => o.value === value))
  const cur = options[i]
  return (
    <button
      onClick={() => onChange(options[(i + 1) % options.length].value)}
      aria-label={`${label}: ${cur.label}. Натисніть, щоб змінити`}
      data-tip={label}
      className={cn(
        'inline-flex h-[30px] items-center gap-1.5 rounded-chip px-3 text-[13px] font-extrabold transition-colors duration-150 active:scale-95',
        i === 0 ? 'text-muted shadow-[inset_0_0_0_1px_var(--color-steel)] hover:text-paper' : 'bg-canvas text-white hover:bg-steel',
      )}
    >
      <Icon name={cur.icon} size={14} />
      {cur.label}
    </button>
  )
}

/* ───────────── Перемикачі ───────────── */
/** Перемикач Pulse: група на tile, вкладки 40px, вибрана — paper */
export function SegTabs<T extends string>({
  value,
  options,
  onChange,
  label,
  surface = 'tile',
  compact,
}: {
  value: T
  options: { value: T; label: string; icon?: IconName }[]
  onChange: (v: T) => void
  label: string
  surface?: 'tile' | 'canvas'
  /** Вужчі вкладки, щоб 4 варіанти вмістились у колонку 400px */
  compact?: boolean
}) {
  // Вибране — пігулка, що перебігає й розтягується в бік руху (Segmented control)
  const { host, pill } = useSlidingPill<HTMLDivElement>('[aria-checked="true"]', value, 'bg-paper')
  const group = (
    <div
      ref={host}
      role="radiogroup"
      aria-label={label}
      className={cn(
        'seg-tabs relative isolate gap-1 rounded-[26px] p-1',
        // compact — рівна сітка: 4 в ряд, а коли тісно — 2×2, без «обрубка» на другому рядку
        compact ? 'seg-tabs-compact grid w-full' : 'flex w-fit max-w-full flex-wrap',
        surface === 'tile' ? 'bg-tile' : 'bg-canvas',
      )}
      onKeyDown={(e) => {
        const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
        if (!dir) return
        e.preventDefault()
        const i = options.findIndex((o) => o.value === value)
        onChange(options[(i + dir + options.length) % options.length].value)
      }}
    >
      {pill}
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(o.value)}
            className={cn(
              'inline-flex h-10 items-center gap-1.5 rounded-control text-[14px] whitespace-nowrap transition-colors duration-150',
              compact ? 'justify-center px-2' : 'px-[18px]',
              on ? 'font-extrabold text-ink' : 'font-bold text-soft hover:text-white',
            )}
          >
            {o.icon && <Icon name={o.icon} size={15} />}
            {o.label}
          </button>
        )
      })}
    </div>
  )
  return compact ? <div className="seg-tabs-host">{group}</div> : group
}

/** Перемикач 56×32: увімкнено — growth */
export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn('relative h-8 w-14 shrink-0 rounded-2xl transition-colors duration-200', checked ? 'bg-growth' : 'bg-steel')}
    >
      <span
        className={cn(
          'absolute top-1 left-1 size-6 rounded-xl transition-[transform,background-color] duration-[250ms] ease-pulse',
          checked ? 'translate-x-6 bg-canvas' : 'bg-grey',
        )}
      />
    </button>
  )
}

/* ───────────── Штрихування ───────────── */
/**
 * Знак частки шляху: риски 2px з нахилом 10° і кроком 9px.
 * Смуга заповнюється зліва обрізанням за 1,6 с, потім риски біжать на крок за 0,35 с.
 */
export function Hatch({ value, color, live = true }: { value: number; color: string; live?: boolean }) {
  const id = useId().replace(/:/g, '')
  const [still, setStill] = useState(false)
  useEffect(() => setStill(matchMedia('(prefers-reduced-motion: reduce)').matches), [])
  const pct = Math.max(0, Math.min(100, value))
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-y-0 left-0 animate-hatch-fill transition-[width] duration-700 ease-pulse"
      style={{ width: `${pct}%` }}
    >
      <svg width="100%" height="100%" className="block">
        <defs>
          <pattern id={id} x="0" width="9" height="40" patternUnits="userSpaceOnUse" patternTransform="rotate(10)">
            {live && !still && <animate attributeName="x" from="0" to="9" dur="0.35s" repeatCount="indefinite" />}
            <line x1="1.5" y1="-10" x2="1.5" y2="50" stroke={color} strokeWidth="2" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${id})`} />
      </svg>
    </div>
  )
}

/** Скляна підкладка над штрихуванням, щоб риски не різали літери */
export function Glass({ children, className, tone = 'tile' }: { children: ReactNode; className?: string; tone?: 'tile' | 'growth' | 'data' }) {
  const bg = { tile: 'rgb(31 31 31 / 0.75)', growth: 'rgb(19 242 135 / 0.75)', data: 'rgb(100 8 250 / 0.75)' }[tone]
  return (
    <span className={cn('relative rounded-[28px] backdrop-blur-[2.5px]', className)} style={{ background: bg }}>
      {children}
    </span>
  )
}

/* ───────────── Стани ───────────── */
/**
 * Інфо-рядок: тихий рядок заввишки з рядок задачі для стану, підсумку чи підказки.
 * Стоїть у правій колонці над списками й замінює великі картки — сторінка не роздувається.
 * progress малює під текстом штрих Pulse на частку шляху; праворуч — значення або одна дія.
 */
export function InfoRow({
  icon,
  title,
  text,
  children,
  tone = 'quiet',
  progress,
  tip,
}: {
  icon: IconName
  title: ReactNode
  text?: ReactNode
  children?: ReactNode
  /** accent — зелена обвідка: стан, що чекає дії (наприклад, «Час закрити день») */
  tone?: 'quiet' | 'accent'
  progress?: number
  tip?: string
}) {
  // На фіолетовій заливці прогресу сірий текст губиться — світліший
  const filled = progress !== undefined && progress > 0
  return (
    <div
      data-tip={tip}
      className={cn(
        'relative flex min-h-[60px] shrink-0 items-center gap-3.5 overflow-hidden rounded-[30px] py-2 pr-2 pl-5',
        tone === 'accent' ? 'shadow-[inset_0_0_0_1px_var(--color-growth)]' : 'shadow-[inset_0_0_0_1px_var(--color-tile)]',
      )}
    >
      {/* Прогрес — капсула всередині рядка з відступом 6px; не вужча за власну висоту */}
      {filled && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-1.5 left-1.5 animate-grow-in rounded-[24px] bg-data transition-[width] duration-700 ease-pulse [--grow-from:48px]"
          style={{ width: `max(48px, calc((100% - 12px) * ${Math.min(100, progress) / 100}))` }}
        />
      )}
      <Icon name={icon} size={18} className={cn('relative shrink-0', tone === 'accent' ? 'text-growth' : filled ? 'text-white/75' : 'text-muted')} />
      {/* До двох рядків замість обрізання: у вузькій колонці підказка лишається прочитною */}
      <p className={cn('relative min-w-0 flex-1 line-clamp-2 text-[15px] leading-[1.25] font-semibold', filled ? 'text-white/75' : 'text-muted')}>
        <span className={tone === 'accent' ? 'text-growth' : 'text-white'}>{title}</span>
        {text && <span> · {text}</span>}
      </p>
      {children && <div className="relative flex shrink-0 items-center gap-2 pr-2">{children}</div>}
    </div>
  )
}

/** Тиждень у мініатюрі для інфо-рядка: сім стовпчиків, висота — частка від найкращого дня */
export function MiniWeek({ days }: { days: { label: string; count: number; today?: boolean }[] }) {
  const max = Math.max(1, ...days.map((d) => d.count))
  return (
    <div className="flex h-7 gap-1" role="img" aria-label={days.map((d) => `${d.label} ${d.count}`).join(', ')}>
      {days.map((d) => (
        <span key={d.label} title={`${d.label}: ${d.count}`} className={cn('relative w-2 overflow-hidden rounded-full', d.today ? 'bg-steel' : 'bg-tile')}>
          {d.count > 0 && (
            <span
              className={cn('absolute inset-x-0 bottom-0 rounded-full', d.today ? 'bg-growth' : 'bg-soft')}
              style={{ height: `${30 + (d.count / max) * 70}%` }}
            />
          )}
        </span>
      ))}
    </div>
  )
}

/* ───────────── Маркери груп і статистики (docs/design-markers.md) ───────────── */
/** Колір маркера — лише зі змістом: обсяг роботи, ріст, витрати, повторне */
export type MarkerTone = 'violet' | 'growth' | 'behind' | 'soft'
const markBg: Record<MarkerTone, string> = { violet: 'bg-violet', growth: 'bg-growth', behind: 'bg-behind', soft: 'bg-soft' }

/** Назва групи з голою іконкою: групу впізнаєш оком, не читаючи */
export function GroupTitle({ icon, children, className }: { icon: IconName; children: ReactNode; className?: string }) {
  return (
    <h3 className={cn('flex items-center gap-2 text-[13px] font-extrabold text-grey', className)}>
      <Icon name={icon} size={15} className="shrink-0" />
      <span className="min-w-0 truncate">{children}</span>
    </h3>
  )
}

/** Частка від цілого: тонка капсула на треку steel */
export function MeterBar({ value, tone = 'violet', label }: { value: number; tone?: MarkerTone; label?: string }) {
  const v = Math.max(0, Math.min(1, value || 0))
  return (
    <span role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} className="relative block h-1.5 w-full overflow-hidden rounded-full bg-steel">
      {v > 0 && <span className={cn('absolute inset-y-0 left-0 min-w-1.5 rounded-full transition-[width] duration-700 ease-pulse', markBg[tone])} style={{ width: `${v * 100}%` }} />}
    </span>
  )
}

/** Склад цілого: одна капсула, поділена на частини (проміжок 2px); opacity — відтінок тієї ж ролі */
export interface SplitPart {
  value: number
  tone: MarkerTone
  opacity?: number
  label: string
}
export function SplitBar({ parts }: { parts: SplitPart[] }) {
  const shown = parts.filter((p) => p.value > 0)
  const total = shown.reduce((a, p) => a + p.value, 0)
  if (!total) return null
  return (
    <span role="img" aria-label={shown.map((p) => `${p.label} ${Math.round((p.value / total) * 100)}%`).join(', ')} className="flex h-1.5 w-full gap-0.5">
      {shown.map((p) => (
        <span key={p.label} title={p.label} className={cn('min-w-1.5 rounded-full', markBg[p.tone])} style={{ flexGrow: p.value, flexBasis: 0, opacity: p.opacity }} />
      ))}
    </span>
  )
}

/**
 * Етап у воронці на початку рядка: стовпчики як у MiniWeek, заповнені до поточного кроку.
 * Колір — зі змістом етапу (обсяг роботи — violet, найм і гроші — growth); тьмяне — справа, що вже не рухається.
 */
export function StagePips({ steps, filled, tone, dim, label }: { steps: number; filled: number; tone: MarkerTone; dim?: boolean; label: string }) {
  return (
    // На телефоні дії рядка видно завжди — стовпчики вужчі, щоб назва не стискалась (поріг мобільного вигляду — 760px)
    <span role="img" aria-label={label} data-tip={label} className={cn('flex h-6 items-center gap-1 px-1 max-[759px]:gap-0.5 max-[759px]:px-0', dim && 'opacity-45')}>
      {Array.from({ length: steps }, (_, i) => (
        <span key={i} className={cn('h-5 w-1.5 rounded-full max-[759px]:h-4 max-[759px]:w-1', i < filled ? markBg[tone] : 'bg-steel')} />
      ))}
    </span>
  )
}

/** Крапка частини зі SplitBar — щоб рядок і смужку зв'язувало око */
export function Dot({ tone, opacity }: { tone: MarkerTone; opacity?: number }) {
  return <span aria-hidden className={cn('inline-block size-2 shrink-0 rounded-full', markBg[tone])} style={{ opacity }} />
}

/* ───────────── Синхронізація й оновлення ───────────── */
export type SyncState = 'local' | 'synced' | 'syncing' | 'offline' | 'error'
const syncMap: Record<SyncState, { label: string; dot: string }> = {
  local: { label: 'Лише на цьому ПК', dot: 'bg-muted' },
  synced: { label: 'Синхронізовано', dot: 'bg-growth' },
  syncing: { label: 'Синхронізую…', dot: 'bg-growth animate-pulse' },
  offline: { label: 'Офлайн — збережено локально', dot: 'bg-muted' },
  error: { label: 'Помилка синхронізації', dot: 'bg-behind' },
}

export function SyncDot({ state }: { state: SyncState }) {
  return <span role="img" aria-label={syncMap[state].label} className={cn('size-2.5 rounded-full shadow-[0_0_0_3px_var(--color-canvas)]', syncMap[state].dot)} />
}
export const syncLabel = (s: SyncState) => syncMap[s].label

export function UpdatePill({ version, onClick }: { version: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      data-tip={`Встановити ${version} і перезапустити`}
      className="inline-flex h-11 shrink-0 animate-pop items-center gap-2 rounded-full bg-growth px-5 text-[15px] font-extrabold text-ink transition hover:brightness-110 active:scale-[0.97]"
    >
      <Icon name="download" size={16} />
      Оновити
    </button>
  )
}

/* ───────────── Тиждень ───────────── */
/** Сім днів: висота штрихування — частка від найкращого дня. Зелений — лише сьогодні й лише коли є зроблене. */
export function WeekStrip({ days }: { days: { label: string; count: number; today?: boolean; future?: boolean }[] }) {
  const max = Math.max(1, ...days.map((d) => d.count))
  return (
    <div className="grid grid-cols-7 gap-1.5" role="list" aria-label="Зроблено за тиждень">
      {days.map((d) => {
        const grew = d.today && d.count > 0
        return (
        <div
          key={d.label}
          role="listitem"
          aria-label={`${d.label}: ${d.count}`}
          className={cn(
            'relative flex h-24 flex-col justify-between overflow-hidden rounded-[22px] p-2.5',
            grew ? 'bg-growth text-ink' : d.today ? 'bg-steel' : 'bg-canvas',
          )}
        >
          {d.count > 0 && (
            <div className="absolute inset-x-0 bottom-0" style={{ height: `${(d.count / max) * 100}%` }}>
              <Hatch value={100} color={grew ? 'rgb(9 10 10 / 0.35)' : '#3a3a3c'} live={false} />
            </div>
          )}
          <span className={cn('relative text-[12px] font-bold', grew ? 'text-ink' : d.today ? 'text-white' : 'text-muted')}>{d.label}</span>
          <span className={cn('relative text-[26px] leading-none font-extrabold tracking-[-0.04em] tabular-nums', d.future && 'text-dim')}>
            {d.future ? '·' : d.count}
          </span>
        </div>
        )
      })}
    </div>
  )
}

/* ───────────── Налаштування ───────────── */
export function SettingRow({ title, text, children }: { title: string; text?: ReactNode; children?: ReactNode }) {
  return (
    <div className="setting-row flex min-h-[52px] items-center justify-between gap-3 px-1 py-2">
      <div className="min-w-0">
        <div className="text-[16px] font-bold">{title}</div>
        {text && <div className="mt-0.5 text-[13px] font-semibold text-muted">{text}</div>}
      </div>
      {children && <div className="setting-row-controls shrink-0">{children}</div>}
    </div>
  )
}

/* ───────────── ContextMenu ───────────── */
export interface MenuAction {
  label: string
  icon: IconName
  onSelect: () => void
  /** growth — особлива дія; danger — видалення (завжди останнім) */
  tone?: 'default' | 'growth' | 'danger'
  disabled?: boolean
  /** Гаряча клавіша дії — тихо праворуч, щоб наступного разу обійтися без меню */
  shortcut?: string
}

/**
 * Темне меню Pulse біля курсора: canvas, радіус 26, пункти 48px з іконкою 20px у круглому бейджі 34px.
 * Закривається Esc, кліком поза ним, прокруткою чи втратою фокусу вікна. ↑ ↓ — пункти, Enter — дія.
 */
export function ContextMenu({
  x,
  y,
  label,
  header,
  items,
  onClose,
  autoFocus,
}: {
  x: number
  y: number
  label: string
  header?: ReactNode
  items: MenuAction[]
  onClose: () => void
  autoFocus?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<CSSProperties>({ left: x, top: y })

  useEffect(() => {
    if (autoFocus) ref.current?.querySelector<HTMLElement>('[role=menuitem]:not(:disabled)')?.focus({ preventScroll: true })
  }, [autoFocus])

  // Тримаємо меню в межах вікна; вище за вікно — гортається всередині
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    const room = innerHeight - 16
    if (height > room) return setPos({ left: Math.max(8, Math.min(x, innerWidth - width - 8)), top: 8, maxHeight: room, overflowY: 'auto' })
    setPos({
      left: Math.max(8, Math.min(x, innerWidth - width - 8)),
      top: Math.max(8, Math.min(y + height > innerHeight - 8 ? y - height : y, innerHeight - height - 8)),
    })
  }, [x, y])

  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !(e.target as HTMLElement | null)?.closest?.('[data-own-escape]')) {
        e.preventDefault()
        onClose()
      }
    }
    const close = () => onClose()
    // Відкриття клавіатури змінює розмір WebView; меню з пошуком шрифту має лишатись відкритим.
    const resize = () => { if (!matchMedia('(max-width: 759px)').matches) onClose() }
    const back = (e: Event) => {
      if (e.defaultPrevented) return
      e.preventDefault()
      e.stopImmediatePropagation()
      onClose()
    }
    // Прокрутка сторінки закриває меню; прокрутка всередині (список шрифтів) — ні
    const scroll = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) onClose()
    }
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('scroll', scroll, true)
    document.addEventListener('keydown', key, true)
    window.addEventListener('blur', close)
    window.addEventListener('resize', resize)
    document.addEventListener('kast:back', back, true)
    return () => {
      document.removeEventListener('pointerdown', down, true)
      document.removeEventListener('scroll', scroll, true)
      document.removeEventListener('keydown', key, true)
      window.removeEventListener('blur', close)
      window.removeEventListener('resize', resize)
      document.removeEventListener('kast:back', back, true)
    }
  }, [onClose])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const buttons = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('[role=menuitem]:not(:disabled)') ?? [])
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
    buttons[(i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus()
  }

  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      onKeyDown={onKeyDown}
      // Кнопки меню не забирають виділення в редакторі
      onMouseDown={(e) => {
        if ((e.target as HTMLElement).closest('button')) e.preventDefault()
      }}
      onContextMenu={(e) => e.preventDefault()}
      className="context-menu no-drag fixed z-[130] flex w-max min-w-[288px] max-w-[min(380px,calc(100vw-16px))] origin-top-left animate-menu-in flex-col gap-0.5 rounded-[26px] bg-canvas p-1.5 text-white shadow-menu"
      style={pos}
    >
      {header && <div className="mb-1 border-b border-tile px-1 pt-1 pb-2.5">{header}</div>}
      {items.map((it) => (
        <button
          key={it.label}
          role="menuitem"
          disabled={it.disabled}
          onClick={() => {
            it.onSelect()
          }}
          className={cn(
            'group flex h-12 items-center gap-3 rounded-[20px] pr-3.5 pl-1.5 text-left text-[15px] font-bold transition-colors duration-150 hover:bg-tile focus-visible:bg-tile focus-visible:outline-none disabled:opacity-40 disabled:hover:bg-transparent',
            it.tone === 'growth' && 'text-growth',
            it.tone === 'danger' && 'text-danger-text',
          )}
        >
          {/* Іконка 20px у круглому бейджі 34px: колір бейджа повторює зміст дії */}
          <span
            className={cn(
              'grid size-[34px] shrink-0 place-items-center rounded-full transition-colors duration-150',
              it.tone === 'growth'
                ? 'bg-growth text-ink'
                : it.tone === 'danger'
                  ? 'bg-behind/15 text-danger-text group-hover:bg-behind/25'
                  : 'bg-tile text-white group-hover:bg-steel group-focus-visible:bg-steel',
            )}
          >
            <Icon name={it.icon} size={20} />
          </span>
          <span className="min-w-0 flex-1">{it.label}</span>
          {it.shortcut && <kbd className="ml-3 shrink-0 font-sans text-[12px] font-bold whitespace-nowrap text-muted">{it.shortcut}</kbd>}
        </button>
      ))}
    </div>,
    document.body,
  )
}
