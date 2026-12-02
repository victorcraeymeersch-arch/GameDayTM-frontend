<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { Round } from '@/types/gameday'
import { formatDurationSeconds } from '@/utils/formatters'

const props = defineProps<{
  round: Round | null
}>()

const nowMs = ref(Date.now())
const snapshotAtMs = ref(Date.now())
let timerId: number | null = null

watch(
  () => [props.round?.id, props.round?.remainingSeconds, props.round?.endsAt],
  () => {
    snapshotAtMs.value = Date.now()
    nowMs.value = Date.now()
  },
)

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

  if (r.endsAt) {
    const endMs = new Date(r.endsAt).getTime()
    if (!Number.isNaN(endMs)) {
      const remainingSec = Math.max(0, Math.ceil((endMs - nowMs.value) / 1000))
      return {
        label: remainingSec > 0 ? `Tijd over: ${formatDurationSeconds(remainingSec)}` : 'Tijd om!',
        isUrgent: remainingSec <= 15,
      }
    }
  }

  if (r.remainingSeconds !== null && r.remainingSeconds !== undefined) {
    const elapsedSinceSnapshot = Math.max(0, Math.floor((nowMs.value - snapshotAtMs.value) / 1000))
    const remainingSec = Math.max(0, Math.round(r.remainingSeconds) - elapsedSinceSnapshot)
    return {
      label: remainingSec > 0 ? `Tijd over: ${formatDurationSeconds(remainingSec)}` : 'Tijd om!',
      isUrgent: remainingSec <= 15,
    }
  }

  if (r.startedAt && r.durationSeconds && r.durationSeconds > 0) {
    const startMs = new Date(r.startedAt).getTime()
    if (!Number.isNaN(startMs)) {
      const endMs = startMs + r.durationSeconds * 1000
      const remainingSec = Math.max(0, Math.ceil((endMs - nowMs.value) / 1000))
      return {
        label: remainingSec > 0 ? `Tijd over: ${formatDurationSeconds(remainingSec)}` : 'Tijd om!',
        isUrgent: remainingSec <= 15,
      }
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
