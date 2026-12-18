// Browser capability checks for the PWA install prompt.

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  const nav = window.navigator as Navigator & { standalone?: boolean }
  return window.matchMedia?.('(display-mode: standalone)').matches === true || nav.standalone === true
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  const touchMac = /Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1
  return /iPhone|iPad|iPod/i.test(ua) || touchMac
}
