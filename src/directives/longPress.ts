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
 * The finger that opened a sheet is still down on it, and Android turns that
 * held finger into a text selection in the sheet. Until it lifts, nothing may
 * be selected.
 */
function holdSelectionUntilRelease(): void {
  const block = (event: Event) => event.preventDefault()
  const release = () => {
    document.removeEventListener('selectstart', block, true)
    document.removeEventListener('pointerup', release, true)
    document.removeEventListener('touchend', release, true)
    document.removeEventListener('touchcancel', release, true)
    clearTimeout(fallback)
    window.getSelection()?.removeAllRanges()
  }
  document.addEventListener('selectstart', block, true)
  document.addEventListener('pointerup', release, true)
  document.addEventListener('touchend', release, true)
  document.addEventListener('touchcancel', release, true)
  // Should the lift never arrive, selecting works again after a while.
  const fallback = setTimeout(release, 5_000)
}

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
    /** A finger is down and has not moved or lifted: the press may still count. */
    let pressing = false

    const cancel = () => {
      clearTimeout(timer)
      timer = undefined
    }
    const end = () => {
      cancel()
      pressing = false
    }
    const fire = () => {
      cancel()
      pressing = false
      fired = true
      holdSelectionUntilRelease()
      try {
        navigator.vibrate?.(12)
      } catch {
        // No vibration on this device.
      }
      element._longPress?.handler()
    }
    const down = (event: PointerEvent) => {
      if (event.button > 0) return
      fired = false
      pressing = true
      startX = event.clientX
      startY = event.clientY
      cancel()
      timer = setTimeout(fire, LONG_PRESS_MS)
    }
    const move = (event: PointerEvent) => {
      if (!pressing) return
      if (Math.abs(event.clientX - startX) > SLOP_PX || Math.abs(event.clientY - startY) > SLOP_PX)
        end()
    }
    const click = (event: MouseEvent) => {
      if (!fired) return
      fired = false
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    // Android's WebView takes over a held finger after the system's touch-and-hold
    // delay (often 400 ms): it cancels the pointer and sends contextmenu. That is
    // the long press too, so it fires the handler instead of the browser's menu.
    const contextMenu = (event: Event) => {
      event.preventDefault()
      if (pressing && !fired) fire()
    }
    // A cancel from scrolling ends the press; a cancel from holding still is
    // followed by contextmenu, so the press stays possible until then.
    const pointerCancel = () => cancel()

    element.addEventListener('pointerdown', down)
    element.addEventListener('pointermove', move)
    element.addEventListener('pointerup', end)
    element.addEventListener('pointercancel', pointerCancel)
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
        element.removeEventListener('pointerup', end)
        element.removeEventListener('pointercancel', pointerCancel)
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
