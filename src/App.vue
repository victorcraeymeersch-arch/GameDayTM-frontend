<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import { fetchCurrentAuthUser } from '@/services/authApi'
import { startSessionMonitor, stopSessionMonitor, verifySessionOrExpire } from '@/services/session'

const route = useRoute()

onMounted(() => {
  startSessionMonitor()
  if (verifySessionOrExpire()) {
    void fetchCurrentAuthUser().catch(() => {
      // 401 wordt al centraal afgehandeld door apiClient; netwerk/cold-start blokkeert render niet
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
    <RouterView />
  </div>
</template>

<style scoped>
.app-shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}
</style>
