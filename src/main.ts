import './assets/main.css'

import { createApp } from 'vue'
import { initTheme } from '@/composables/useTheme'
import { installGlobalErrorHandlers } from '@/services/errorStore'
import App from './App.vue'
import router from './router'

initTheme()

const app = createApp(App)
installGlobalErrorHandlers(app)
app.use(router)
app.mount('#app')
