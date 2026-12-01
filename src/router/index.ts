import { createRouter, createWebHistory } from 'vue-router'
import { setOnSessionExpire, useSession, verifySessionOrExpire } from '@/services/session'

const PublicStageView = () => import('@/views/PublicStageView.vue')
const LoginView = () => import('@/views/LoginView.vue')
const PlayerDashboardView = () => import('@/views/PlayerDashboardView.vue')
const HostPanelView = () => import('@/views/HostPanelView.vue')

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'public-stage',
      component: PublicStageView,
      meta: { title: 'Live Stage — GameDay™' },
    },
    {
      path: '/login',
      name: 'login',
      component: LoginView,
      meta: { title: 'Inloggen — GameDay™' },
    },
    {
      path: '/speler',
      name: 'player-dashboard',
      component: PlayerDashboardView,
      meta: { requiresAuth: true, title: 'Mijn Dashboard — GameDay™' },
    },
    {
      path: '/host',
      name: 'host-panel',
      component: HostPanelView,
      meta: { requiresAuth: true, requiresHost: true, title: 'Host God Mode — GameDay™' },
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
