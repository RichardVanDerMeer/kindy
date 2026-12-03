import type { Directive } from 'vue'

type Handler = () => unknown

interface LongPressElement extends HTMLElement {
  _longPress?: {
    handler: Handler
    cleanup: () => void
  }
}

/** How long a finger rests before the press counts, as on Android. */
export const LONG_PRESS_MS = 480
/** Moving further than this is scrolling or swiping, not pressing. */
const SLOP_PX = 10

/**
 * `v-long-press="handler"`: holding the element runs the handler; the tap that
 * ends the press then does not also open what the element normally opens.
 * Scrolling or swiping away cancels it.
 */
export const vLongPress: Directive<LongPressElement, Handler> = {
  mounted(element, binding) {
    let timer: ReturnType<typeof setTimeout> | undefined
    let startX = 0
    let startY = 0
    let fired = false

    const cancel = () => {
      clearTimeout(timer)
      timer = undefined
    }
    const down = (event: PointerEvent) => {
      if (event.button > 0) return
      fired = false
      startX = event.clientX
      startY = event.clientY
      cancel()
      timer = setTimeout(() => {
        timer = undefined
        fired = true
        try {
          navigator.vibrate?.(12)
        } catch {
          // No vibration on this device.
        }
        element._longPress?.handler()
      }, LONG_PRESS_MS)
    }
    const move = (event: PointerEvent) => {
      if (!timer) return
      if (Math.abs(event.clientX - startX) > SLOP_PX || Math.abs(event.clientY - startY) > SLOP_PX)
        cancel()
    }
    const click = (event: MouseEvent) => {
      if (!fired) return
      fired = false
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    // The browser's own long-press menu (copy, open link) would cover the sheet.
    const contextMenu = (event: Event) => event.preventDefault()

    element.addEventListener('pointerdown', down)
    element.addEventListener('pointermove', move)
    element.addEventListener('pointerup', cancel)
    element.addEventListener('pointercancel', cancel)
    element.addEventListener('pointerleave', cancel)
    element.addEventListener('click', click, true)
    element.addEventListener('contextmenu', contextMenu)
    element.classList.add('long-pressable')
    element._longPress = {
      handler: binding.value,
      cleanup: () => {
        cancel()
        element.removeEventListener('pointerdown', down)
        element.removeEventListener('pointermove', move)
        element.removeEventListener('pointerup', cancel)
        element.removeEventListener('pointercancel', cancel)
        element.removeEventListener('pointerleave', cancel)
        element.removeEventListener('click', click, true)
        element.removeEventListener('contextmenu', contextMenu)
      },
    }
  },
  updated(element, binding) {
    if (element._longPress) element._longPress.handler = binding.value
  },
  beforeUnmount(element) {
    element._longPress?.cleanup()
  },
}
