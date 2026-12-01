<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import type { Round } from '@/types/gameday'
import { formatDurationSeconds } from '@/utils/formatters'

const props = defineProps<{
  round: Round | null
}>()

const nowMs = ref(Date.now())
let timerId: number | null = null

onMounted(() => {
  timerId = window.setInterval(() => {
    nowMs.value = Date.now()
  }, 1000)
})

onUnmounted(() => {
  if (timerId !== null) window.clearInterval(timerId)
})

const timerInfo = computed<{ label: string; isUrgent: boolean } | null>(() => {
  const r = props.round
  if (!r || r.status !== 'ACTIVE') return null

  let endMs: number | null = null
  if (r.endsAt) {
    const parsed = new Date(r.endsAt).getTime()
    if (!Number.isNaN(parsed)) endMs = parsed
  } else if (r.startedAt && r.durationSeconds && r.durationSeconds > 0) {
    const startMs = new Date(r.startedAt).getTime()
    if (!Number.isNaN(startMs)) endMs = startMs + r.durationSeconds * 1000
  }

  if (endMs !== null) {
    const remainingSec = Math.max(0, Math.ceil((endMs - nowMs.value) / 1000))
    return {
      label: remainingSec > 0 ? `Tijd over: ${formatDurationSeconds(remainingSec)}` : 'Tijd om!',
      isUrgent: remainingSec <= 15,
    }
  }

  if (r.durationSeconds && r.durationSeconds > 0) {
    return {
      label: `Rondeduur: ${formatDurationSeconds(r.durationSeconds)}`,
      isUrgent: false,
    }
  }

  if (r.startedAt || r.createdAt) {
    const baseMs = new Date(r.startedAt || r.createdAt || '').getTime()
    if (!Number.isNaN(baseMs)) {
      const elapsedSec = Math.max(0, Math.floor((nowMs.value - baseMs) / 1000))
      return {
        label: `Looptijd: ${formatDurationSeconds(elapsedSec)}`,
        isUrgent: false,
      }
    }
  }

  return null
})
</script>

<template>
  <span
    v-if="timerInfo"
    class="gd-badge mono"
    :class="timerInfo.isUrgent ? 'gd-badge-amber' : 'gd-badge-emerald'"
  >
    {{ timerInfo.label }}
  </span>
</template>
