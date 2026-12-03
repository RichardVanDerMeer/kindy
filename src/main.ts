import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import { vAsyncClick } from './directives/asyncClick'
import { vLongPress } from './directives/longPress'
import { vSwipeDismiss } from './directives/swipeDismiss'
import { i18n } from './locales'
import router from './router'
import './styles/tokens.css'
import './styles/global.css'

const app = createApp(App)

app.use(createPinia())
app.use(router)
app.use(i18n)
app.directive('async-click', vAsyncClick)
app.directive('long-press', vLongPress)
app.directive('swipe-dismiss', vSwipeDismiss)

document.documentElement.lang = i18n.global.locale.value

app.mount('#app')
