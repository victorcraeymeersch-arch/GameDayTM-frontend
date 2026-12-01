<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { RouterView } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import { startSessionMonitor, stopSessionMonitor } from '@/services/session'

onMounted(() => {
  startSessionMonitor()
})

onUnmounted(() => {
  stopSessionMonitor()
})
</script>

<template>
  <div class="app-shell">
    <AppHeader />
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
