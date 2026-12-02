import { createRouter, createWebHistory } from 'vue-router'
import { setOnSessionExpire, useSession, verifySessionOrExpire } from '@/services/session'

const PublicStageView = () => import('@/views/PublicStageView.vue')
const LiveStreamView = () => import('@/views/LiveStreamView.vue')
const PlayerDashboardView = () => import('@/views/PlayerDashboardView.vue')
const HostPanelView = () => import('@/views/HostPanelView.vue')
const SettingsView = () => import('@/views/SettingsView.vue')
const ActivateAccountView = () => import('@/views/ActivateAccountView.vue')
const LoginView = () => import('@/views/LoginView.vue')

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'leaderboard',
      component: PublicStageView,
      meta: { title: 'Leaderboard — GameDay™' },
    },
    {
      path: '/livestream',
      name: 'livestream',
      component: LiveStreamView,
      meta: { title: 'LiveStream — GameDay™' },
    },
    {
      path: '/stream',
      redirect: '/livestream',
    },
    {
      path: '/speler',
      name: 'player-dashboard',
      component: PlayerDashboardView,
      meta: { requiresAuth: true, title: 'SpelersDashboard — GameDay™' },
    },
    {
      path: '/host',
      name: 'host-panel',
      component: HostPanelView,
      meta: { requiresAuth: true, requiresHost: true, title: 'Hostpanel — GameDay™' },
    },
    {
      path: '/settings',
      name: 'settings',
      component: SettingsView,
      meta: { title: 'Settings — GameDay™' },
    },
    {
      path: '/activate/:token?',
      name: 'activate-account',
      component: ActivateAccountView,
      meta: { title: 'Account Activeren — GameDay™' },
    },
    {
      path: '/login',
      name: 'login',
      component: LoginView,
      meta: { title: 'Inloggen — GameDay™' },
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/',
    },
  ],
})

router.beforeEach((to) => {
  const valid = verifySessionOrExpire()
  const { isHost } = useSession()

  if (to.meta.requiresAuth && !valid) {
    return {
      path: '/login',
      query: { redirect: to.fullPath },
    }
  }

  if (to.meta.requiresHost && !isHost.value) {
    return valid ? { path: '/speler' } : { path: '/login', query: { redirect: to.fullPath } }
  }

  return true
})

router.afterEach((to) => {
  const title = typeof to.meta.title === 'string' ? to.meta.title : 'GameDay™'
  document.title = title
})

setOnSessionExpire(() => {
  const current = router.currentRoute.value
  if (current.meta.requiresAuth) {
    void router.push({
      path: '/login',
      query: { redirect: current.fullPath },
    })
  }
})

export default router
