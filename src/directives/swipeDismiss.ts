import type { Directive } from 'vue'

type Handler = () => unknown

interface SwipeDismissElement extends HTMLElement {
  _swipeDismiss?: {
    handler: Handler
    cleanup: () => void
  }
}

/** Moving less than this is still a tap. */
const SLOP_PX = 8
/** A quick flick closes the sheet even when it moved only a little (px per ms). */
const FLICK_SPEED = 0.6
const SETTLE_MS = 200

/**
 * `v-swipe-dismiss="close"` on a bottom sheet: dragging it down moves it with
 * the finger, and letting go far or fast enough slides it away and closes it.
 * A short drag springs back. A sheet that scrolls only starts the drag from its
 * handle and title, so its content can still be scrolled.
 */
export const vSwipeDismiss: Directive<SwipeDismissElement, Handler> = {
  mounted(sheet, binding) {
    let pointerId: number | undefined
    let startY = 0
    let startTime = 0
    let offset = 0
    let dragging = false
    let dragged = false

    // While the whole sheet fits, any part of it can be dragged; the browser must
    // then leave vertical moves to us instead of trying to scroll.
    const fit = () => {
      sheet.style.touchAction = sheet.scrollHeight <= sheet.clientHeight ? 'none' : ''
    }
    const resize = new ResizeObserver(fit)
    resize.observe(sheet)
    fit()

    const place = (y: number, animate: boolean) => {
      sheet.style.transition = animate ? `transform ${SETTLE_MS}ms ease` : 'none'
      sheet.style.transform = y > 0 ? `translateY(${y}px)` : ''
    }

    const down = (event: PointerEvent) => {
      if (event.button > 0 || pointerId !== undefined) return
      const target = event.target as Element
      // Fields, and areas that drag something of their own (a photo to crop).
      if (target.closest('input, textarea, select, [data-no-swipe-dismiss]')) return
      // Scrolled content first scrolls back up before the sheet can be pulled down.
      for (let node: Element | null = target; node && node !== sheet.parentElement;) {
        if (node.scrollTop > 0) return
        node = node.parentElement
      }
      pointerId = event.pointerId
      startY = event.clientY
      startTime = event.timeStamp
      offset = 0
      dragging = false
      dragged = false
    }
    const move = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return
      const dy = event.clientY - startY
      if (!dragging) {
        if (dy < -SLOP_PX) pointerId = undefined
        if (dy <= SLOP_PX) return
        dragging = true
        dragged = true
        sheet.setPointerCapture(event.pointerId)
      }
      offset = Math.max(0, dy)
      place(offset, false)
    }
    const up = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return
      pointerId = undefined
      if (!dragging) return
      dragging = false
      const speed = offset / Math.max(1, event.timeStamp - startTime)
      if (offset > Math.min(120, sheet.offsetHeight * 0.3) || speed > FLICK_SPEED) {
        place(sheet.offsetHeight + 40, true)
        setTimeout(() => {
          sheet._swipeDismiss?.handler()
          // A sheet that may not close right now (still saving) comes back.
          setTimeout(() => {
            if (sheet.isConnected) place(0, true)
          }, 60)
        }, SETTLE_MS)
      } else {
        place(0, true)
      }
    }
    const cancel = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return
      pointerId = undefined
      dragging = false
      place(0, true)
    }
    // Letting go after a drag is not a tap on whatever the finger ended on.
    const click = (event: MouseEvent) => {
      if (!dragged) return
      dragged = false
      event.preventDefault()
      event.stopImmediatePropagation()
    }

    sheet.addEventListener('pointerdown', down)
    sheet.addEventListener('pointermove', move)
    sheet.addEventListener('pointerup', up)
    sheet.addEventListener('pointercancel', cancel)
    sheet.addEventListener('click', click, true)
    sheet._swipeDismiss = {
      handler: binding.value,
      cleanup: () => {
        resize.disconnect()
        sheet.removeEventListener('pointerdown', down)
        sheet.removeEventListener('pointermove', move)
        sheet.removeEventListener('pointerup', up)
        sheet.removeEventListener('pointercancel', cancel)
        sheet.removeEventListener('click', click, true)
      },
    }
  },
  updated(sheet, binding) {
    if (sheet._swipeDismiss) sheet._swipeDismiss.handler = binding.value
  },
  beforeUnmount(sheet) {
    sheet._swipeDismiss?.cleanup()
  },
}
