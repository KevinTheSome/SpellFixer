import { createApp } from 'vue'
import './style.css'

const page = new URLSearchParams(location.search).get('legal')
if (page === 'privacy' || page === 'terms') {
  void import('./pages/LegalPage.vue').then(({ default: LegalPage }) => createApp(LegalPage, { page }).mount('#app'))
} else {
  void import('./App.vue').then(({ default: App }) => createApp(App).mount('#app'))
}
