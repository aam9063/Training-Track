import { NavLink } from 'react-router-dom'
import type { ComponentType, ReactNode } from 'react'
import { navTileClass } from './navTile'

export interface AppShellNavItem {
  to: string
  /** Label under the icon. Kept short; it renders condensed through Archivo's wdth axis. */
  label: string
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>
  /** Match the path exactly instead of as a prefix. */
  end?: boolean
}

export interface AppRailProps {
  /** Logo link at the top. */
  brand: ReactNode
  items: AppShellNavItem[]
  /** Slot pinned at the bottom, e.g. the theme toggle. */
  footer?: ReactNode
  /** Accessible name of the navigation landmark. */
  label: string
}

/**
 * Desktop floating rail (lg+): white, 84 px wide, inset 12 px, logo tile on top, icon over a
 * short label per item, active item on the mint rounded-16 tile with ink text, footer pinned at
 * the bottom. One scene shadow, no border.
 */
export function AppRail({ brand, items, footer, label }: AppRailProps) {
  return (
    <aside className="fixed inset-y-3 left-3 z-40 hidden w-[84px] flex-col items-center rounded-panel bg-surface py-4 shadow-scene lg:flex">
      <div className="mb-4 shrink-0">{brand}</div>
      <nav aria-label={label} className="no-scrollbar min-h-0 w-full flex-1 overflow-y-auto px-2">
        <ul className="flex flex-col gap-1.5">
          {items.map((item) => {
            const Icon = item.icon
            return (
              <li key={item.to}>
                <NavLink to={item.to} end={item.end} className={({ isActive }) => navTileClass(isActive, 'min-h-[60px] justify-center px-1 py-2')}>
                  <Icon className="size-5" aria-hidden />
                  <span className="line-clamp-2">{item.label}</span>
                </NavLink>
              </li>
            )
          })}
        </ul>
      </nav>
      {footer ? <div className="mt-3 flex w-full shrink-0 justify-center px-2">{footer}</div> : null}
    </aside>
  )
}

export interface AppBottomBarProps {
  items: AppShellNavItem[]
  /** Accessible name of the navigation landmark. */
  label: string
}

/**
 * Mobile floating bottom tab bar (< lg): white, fully rounded, inset 16 px from the edges and
 * above the home indicator (safe area), icon over label per tab, active tab on the mint
 * rounded-16 tile with ink text, 52 px tall targets.
 */
export function AppBottomBar({ items, label }: AppBottomBarProps) {
  return (
    <nav
      aria-label={label}
      className="fixed inset-x-4 bottom-[calc(16px+env(safe-area-inset-bottom))] z-40 rounded-full bg-surface p-2 shadow-scene lg:hidden"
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
  children: ReactNode
}

/**
 * Athlete app frame. No top bar: every screen renders its own title and its floating cards.
 * Desktop: canvas background with the rail on the left. Mobile: mist background, content padded
 * so the floating bottom bar and the safe areas never cover it.
 */
export function AppShell({ rail, bottomBar, children }: AppShellProps) {
  return (
    <div className="min-h-dvh bg-mist text-ink lg:bg-canvas">
      {rail}
      <main className="overflow-x-hidden pb-[calc(104px+env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)] lg:min-h-dvh lg:py-3 lg:pl-[108px] lg:pr-3">
        {children}
      </main>
      {bottomBar}
    </div>
  )
}
