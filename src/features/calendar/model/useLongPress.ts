import { useCallback, useEffect, useRef } from 'react'
import type { MouseEvent, PointerEvent } from 'react'

/** Movement (px) that cancels a long press, so scrolling the page never starts a move. */
const MOVE_TOLERANCE = 10

/** Pointer handlers that call `onLongPress` after `ms` of a steady press (touch or mouse). */
export function useLongPress(onLongPress: () => void, ms = 500) {
  const timer = useRef<number | null>(null)
  const origin = useRef<{ x: number; y: number } | null>(null)
  const callback = useRef(onLongPress)

  useEffect(() => {
    callback.current = onLongPress
  })

  const clear = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
    origin.current = null
  }, [])

  useEffect(() => clear, [clear])

  return {
    onPointerDown: (event: PointerEvent) => {
      clear()
      origin.current = { x: event.clientX, y: event.clientY }
      timer.current = window.setTimeout(() => {
        timer.current = null
        callback.current()
      }, ms)
    },
    onPointerMove: (event: PointerEvent) => {
      const start = origin.current
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_TOLERANCE) clear()
    },
    onPointerUp: clear,
    onPointerLeave: clear,
    onPointerCancel: clear,
    onContextMenu: (event: MouseEvent) => event.preventDefault(),
  }
}
