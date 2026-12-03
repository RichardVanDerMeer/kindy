import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from 'vue'
import { createPinia, defineStore, setActivePinia } from 'pinia'

import { installBusyControls, trackStoreActions } from '@/ui/busyControls'

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const useDemoStore = defineStore('busy-demo', () => {
  let release: () => void = () => undefined
  function save(): Promise<void> {
    return new Promise((resolve) => (release = resolve))
  }
  function finish(): void {
    release()
  }
  function lookup(): number {
    return 1
  }
  return { save, finish, lookup }
})

describe('busy controls', () => {
  beforeAll(() => {
    const pinia = createPinia()
    pinia.use(trackStoreActions)
    // Pinia applies plugins once it is installed in an app.
    createApp({}).use(pinia)
    setActivePinia(pinia)
    installBusyControls(document)
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function form(onSubmit: () => void): HTMLButtonElement {
    document.body.innerHTML = '<form><input /><button type="submit">Save</button></form>'
    const element = document.querySelector('form') as HTMLFormElement
    element.addEventListener('submit', (event) => {
      event.preventDefault()
      onSubmit()
    })
    return element.querySelector('button') as HTMLButtonElement
  }

  it('shows a spinner on a submit button while its save runs, and ignores a second submit', async () => {
    const store = useDemoStore()
    let saves = 0
    const button = form(() => {
      saves += 1
      void store.save()
    })
    button.click()
    await wait(10)
    expect(button.getAttribute('aria-busy')).toBe('true')

    button.closest('form')?.requestSubmit(button)
    expect(saves).toBe(1)

    store.finish()
    await wait(120)
    expect(button.hasAttribute('aria-busy')).toBe(false)
  })

  it('refuses a second tap straight away, before the spinner shows', async () => {
    const store = useDemoStore()
    let saves = 0
    const button = form(() => {
      saves += 1
      void store.save()
    })
    button.click()
    button.click()
    expect(saves).toBe(1)
    store.finish()
    await wait(120)
    button.click()
    expect(saves).toBe(2)
    store.finish()
    await wait(120)
  })

  it('shows nothing for work that finishes at once', async () => {
    const store = useDemoStore()
    const button = form(() => store.lookup())
    button.click()
    await wait(10)
    expect(button.hasAttribute('aria-busy')).toBe(false)
  })

  it('covers text buttons, but not icon buttons', async () => {
    const store = useDemoStore()
    document.body.innerHTML =
      '<button type="button" class="button">Remove</button><button type="button" class="icon-button">x</button>'
    const [text, icon] = Array.from(document.querySelectorAll('button'))
    text?.addEventListener('click', () => void store.save())
    icon?.addEventListener('click', () => void store.save())
    text?.click()
    icon?.click()
    await wait(10)
    expect(text?.getAttribute('aria-busy')).toBe('true')
    expect(icon?.hasAttribute('aria-busy')).toBe(false)
    store.finish()
    await wait(120)
  })
})
