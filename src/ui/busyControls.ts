import type { PiniaPluginContext } from 'pinia'

/**
 * Buttons that save something show a spinner until the saving is done, and
 * take no second tap meanwhile. Dialogs hand their input to a parent that does
 * the work, so a button cannot see that work itself; instead every store action
 * is reported, and a tapped button waits for the actions that start right after
 * its tap. Actions that finish at once (lookups while the screen redraws) never
 * show a spinner.
 */

/** Actions that start this soon after a tap belong to that tap. */
const START_WINDOW_MS = 80
/** A spinner never outlives this, whatever happens. */
const MAX_BUSY_MS = 20_000

type ActionWatcher = (settled: Promise<void>) => void

const watchers = new Set<ActionWatcher>()

/** Pinia plugin: reports every store action, with a promise for when it is done. */
export function trackStoreActions({ store }: PiniaPluginContext): void {
  store.$onAction(({ after, onError }) => {
    if (!watchers.size) return
    const settled = new Promise<void>((resolve) => {
      after(() => resolve())
      onError(() => resolve())
    })
    for (const watcher of [...watchers]) watcher(settled)
  })
}

/** Buttons whose tap is still being handled, spinner or not. */
const handling = new WeakSet<Element>()

function isBusy(element: Element): boolean {
  return handling.has(element) || element.getAttribute('aria-busy') === 'true'
}

/** Marks the button busy while the actions started by its tap still run. */
function busyWhileActionsRun(button: HTMLElement): void {
  const pending: Promise<void>[] = []
  let finished = false
  // A second tap is refused at once, before any spinner shows.
  handling.add(button)
  const watcher: ActionWatcher = (settled) => {
    pending.push(settled)
    let done = false
    void settled.then(() => (done = true))
    // Only work that outlasts this moment is worth a spinner.
    setTimeout(() => {
      if (!done && !finished) button.setAttribute('aria-busy', 'true')
    })
  }
  watchers.add(watcher)
  const finish = (): void => {
    if (finished) return
    finished = true
    handling.delete(button)
    if (button.getAttribute('aria-busy') === 'true') button.removeAttribute('aria-busy')
  }
  const timeout = setTimeout(finish, MAX_BUSY_MS)
  setTimeout(() => {
    watchers.delete(watcher)
    void Promise.all(pending).then(() => {
      clearTimeout(timeout)
      finish()
    })
  }, START_WINDOW_MS)
}

/** Text buttons act on a tap; icon buttons, list rows and v-async-click buttons do their own. */
function actionButton(target: EventTarget | null): HTMLButtonElement | undefined {
  if (!(target instanceof Element)) return undefined
  const button = target.closest('button')
  if (!button || button.type === 'submit' || button.disabled) return undefined
  if (!button.classList.contains('button') || button.hasAttribute('data-async-click')) {
    return undefined
  }
  return button
}

/** Blocks a tap on a button that is still busy, before any handler sees it. */
function blockWhileBusy(event: Event, button: Element): boolean {
  if (!isBusy(button)) return false
  event.preventDefault()
  event.stopImmediatePropagation()
  return true
}

/** Listens on the whole document, so every form and button gets this without extra code. */
export function installBusyControls(root: Document = document): void {
  root.addEventListener(
    'submit',
    (event) => {
      const form = event.target
      if (!(form instanceof HTMLFormElement)) return
      const submitter =
        (event as SubmitEvent).submitter ?? form.querySelector('button[type="submit"]')
      if (!(submitter instanceof HTMLElement)) return
      if (!blockWhileBusy(event, submitter)) busyWhileActionsRun(submitter)
    },
    true,
  )
  root.addEventListener(
    'click',
    (event) => {
      const button = actionButton(event.target)
      if (button && !blockWhileBusy(event, button)) busyWhileActionsRun(button)
    },
    true,
  )
}
