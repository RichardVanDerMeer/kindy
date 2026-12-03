import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import { vAsyncClick } from './directives/asyncClick'
import { vLongPress } from './directives/longPress'
import { vSwipeDismiss } from './directives/swipeDismiss'
import { i18n } from './locales'
import router from './router'
import { installBusyControls, trackStoreActions } from './ui/busyControls'
import './styles/tokens.css'
import './styles/global.css'

const app = createApp(App)

const pinia = createPinia()
pinia.use(trackStoreActions)
app.use(pinia)
app.use(router)
app.use(i18n)
app.directive('async-click', vAsyncClick)
app.directive('long-press', vLongPress)
app.directive('swipe-dismiss', vSwipeDismiss)

document.documentElement.lang = i18n.global.locale.value

installBusyControls()
app.mount('#app')
