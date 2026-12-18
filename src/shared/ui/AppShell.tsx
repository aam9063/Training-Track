import { NavLink } from 'react-router-dom'
import type { ComponentType, ReactNode } from 'react'
import { cx } from './cx'
import { navTileClass } from './navTile'

export interface AppShellNavItem {
  to: string
  /** Label under the icon. Kept short; it renders condensed through Archivo's wdth axis. */
  label: string
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>
  /** Match the path exactly instead of as a prefix. */
  end?: boolean
  /** Unread count; shows a dot and adds the count to the accessible name when > 0. */
  badge?: number
}

function Badge({ count }: { count: number | undefined }) {
  if (!count || count <= 0) return null
  return (
    <>
      <span aria-hidden="true" className="absolute right-1.5 top-1 size-2 rounded-full bg-danger" />
      <span className="sr-only">{`, ${count} sin leer`}</span>
    </>
  )
}

export interface AppRailProps {
  /** Logo link at the top. */
  brand: ReactNode
  items: AppShellNavItem[]
  /** Slot at the bottom, e.g. the theme toggle. */
  footer?: ReactNode
  /** Accessible name of the navigation landmark. */
  label?: string
}

/**
 * Desktop floating rail (lg+): 84 px wide, inset 12 px, logo on top, icon with
 * a short label under it per item, active item on the accent-surface tile,
 * footer slot at the bottom. One scene shadow, no border.
 */
export function AppRail({ brand, items, footer, label = 'Navegación principal' }: AppRailProps) {
  return (
    <aside className="fixed inset-y-3 left-3 z-40 hidden w-[84px] flex-col items-center rounded-panel bg-surface py-4 shadow-scene lg:flex">
      <div className="mb-3 shrink-0">{brand}</div>
      <nav aria-label={label} className="no-scrollbar min-h-0 w-full flex-1 overflow-y-auto px-2">
        <ul className="flex flex-col gap-1">
          {items.map((item) => {
            const Icon = item.icon
            return (
              <li key={item.to}>
                <NavLink to={item.to} end={item.end} className={({ isActive }) => navTileClass(isActive, 'px-1 py-2')}>
                  <Icon className="size-5" aria-hidden />
                  <span className="line-clamp-2">{item.label}</span>
                  <Badge count={item.badge} />
                </NavLink>
              </li>
            )
          })}
        </ul>
      </nav>
      {footer ? <div className="mt-3 w-full shrink-0 px-2">{footer}</div> : null}
    </aside>
  )
}

export interface AppBottomBarProps {
  items: AppShellNavItem[]
  /** Accessible name of the navigation landmark. */
  label?: string
}

/**
 * Mobile floating bottom tab bar (< lg): inset 14 px from the edges and above the
 * home indicator (safe-area), icon + label per tab, active tab on the accent tile,
 * 52 px tall targets.
 */
export function AppBottomBar({ items, label = 'Navegación principal' }: AppBottomBarProps) {
  return (
    <nav
      aria-label={label}
      className="fixed inset-x-[14px] bottom-[calc(14px+env(safe-area-inset-bottom))] z-50 rounded-panel bg-surface p-1.5 shadow-scene lg:hidden"
    >
      <ul className="flex gap-1">
        {items.map((item) => {
          const Icon = item.icon
          return (
            <li key={item.to} className="min-w-0 flex-1">
              <NavLink
                to={item.to}
                end={item.end}
                className={({ isActive }) => navTileClass(isActive, 'min-h-[52px] justify-center px-1 py-1.5')}
              >
                <Icon className="size-[22px]" aria-hidden />
                <span className="max-w-full truncate">{item.label}</span>
                <Badge count={item.badge} />
              </NavLink>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

export interface AppShellProps {
  /** Desktop rail, usually an <AppRail>. */
  rail: ReactNode
  /** Mobile tab bar, usually an <AppBottomBar>. */
  bottomBar: ReactNode
  /** Mobile header; the shell reserves room under it on small screens. */
  mobileHeader?: ReactNode
  /** Desktop bar above the content card (search, account). */
  topBar?: ReactNode
  children: ReactNode
}

/**
 * Athlete app frame. Desktop: canvas background, floating rail on the left and
 * the content as a floating card. Mobile: paper background, content padded so
 * the floating header and bottom bar never cover it.
 */
export function AppShell({ rail, bottomBar, mobileHeader, topBar, children }: AppShellProps) {
  return (
    <div className="min-h-dvh bg-paper text-ink lg:bg-canvas">
      {mobileHeader}
      {rail}
      <div
        className={cx(
          'pb-[calc(96px+env(safe-area-inset-bottom))] lg:py-3 lg:pl-[108px] lg:pr-3',
          mobileHeader ? 'pt-[calc(84px+env(safe-area-inset-top))] lg:pt-3' : null,
        )}
      >
        {topBar ? <div className="mb-3 hidden lg:block">{topBar}</div> : null}
        <main className="overflow-x-hidden lg:min-h-[calc(100dvh-24px)] lg:rounded-panel lg:bg-surface lg:shadow-scene">
          {children}
        </main>
      </div>
      {bottomBar}
    </div>
  )
}
