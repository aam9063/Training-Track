import { cx } from './cx'

export interface BrandMarkProps {
  /** Tile size utility, e.g. `size-10`. */
  className?: string
}

/**
 * The green TrainingTrack mark (`/img/logo-user.png`, dark variant in dark mode) framed on its
 * shield inside a rounded tile. Decorative: the surrounding link or heading carries the name.
 */
export function BrandMark({ className = 'size-10' }: BrandMarkProps) {
  const img = 'absolute inset-0 size-full origin-[50%_38%] scale-[2.2] object-cover'
  return (
    <span aria-hidden="true" className={cx('relative block shrink-0 overflow-hidden rounded-control bg-paper', className)}>
      <img src="/img/logo-user.png" alt="" className={cx(img, 'dark:hidden')} />
      <img src="/img/logo-user-dark.png" alt="" className={cx(img, 'hidden dark:block')} />
    </span>
  )
}
