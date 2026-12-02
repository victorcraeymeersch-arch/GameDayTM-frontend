<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import ErrorLogModal from '@/components/ErrorLogModal.vue'
import { ApiError } from '@/services/apiClient'
import { fetchCurrentAuthUser } from '@/services/authApi'
import { useErrorStore } from '@/services/errorStore'
import { startSessionMonitor, stopSessionMonitor, verifySessionOrExpire } from '@/services/session'

const route = useRoute()
const {
  latestBannerError,
  errorCount,
  reportError,
  dismissErrorBanner,
  openErrorPanel,
} = useErrorStore()

onMounted(() => {
  startSessionMonitor()
  if (verifySessionOrExpire()) {
    void fetchCurrentAuthUser().catch((err) => {
      if (err instanceof ApiError && err.isSessionExpired) return
      reportError(err, {
        category: 'API',
        context: 'Sessie controleren',
        endpoint: '/api/auth/me',
        showBanner: false,
      })
    })
  }
})

onUnmounted(() => {
  stopSessionMonitor()
})
</script>

<template>
  <div class="app-shell">
    <AppHeader v-if="!route.meta.hideHeader" />

    <div v-if="latestBannerError" class="container global-error-wrap">
      <div class="gd-alert gd-alert-danger global-error-banner" role="alert">
        <div class="global-error-copy">
          <strong>{{ latestBannerError.context }}:</strong>
          <span>{{ latestBannerError.message }}</span>
        </div>
        <div class="global-error-actions">
          <button type="button" class="gd-btn gd-btn-sm" @click="openErrorPanel">
            Bekijk foutlog ({{ errorCount }})
          </button>
          <button type="button" class="gd-btn gd-btn-sm gd-btn-ghost" @click="dismissErrorBanner">
            Sluiten
          </button>
        </div>
      </div>
    </div>

    <RouterView />
    <ErrorLogModal />
  </div>
</template>

<style scoped>
.app-shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.global-error-wrap {
  padding-top: 0.75rem;
}

.global-error-banner {
  align-items: center;
  flex-wrap: wrap;
}

.global-error-copy {
  display: flex;
  align-items: baseline;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.global-error-actions {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}
</style>
