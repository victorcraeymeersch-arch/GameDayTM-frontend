<script setup lang="ts">
import { onUnmounted, ref } from 'vue'

const props = defineProps<{
  submitting: boolean
  initialMs?: number | null
}>()

const emit = defineEmits<{
  submitEntry: [payload: { content: string; scoreMetric: number }]
}>()

type TestPhase = 'IDLE' | 'WAITING' | 'READY' | 'TOO_SOON' | 'RESULT'

const phase = ref<TestPhase>(props.initialMs ? 'RESULT' : 'IDLE')
const measuredMs = ref<number | null>(props.initialMs ?? null)
const bestMs = ref<number | null>(props.initialMs ?? null)
const attempts = ref(0)

let waitTimer: number | null = null
let readyAt = 0

function clearWaitTimer() {
  if (waitTimer !== null) {
    window.clearTimeout(waitTimer)
    waitTimer = null
  }
}

function startRound() {
  clearWaitTimer()
  phase.value = 'WAITING'
  const delayMs = 1500 + Math.floor(Math.random() * 2600)
  waitTimer = window.setTimeout(() => {
    readyAt = performance.now()
    phase.value = 'READY'
  }, delayMs)
}

function handlePadClick() {
  if (phase.value === 'IDLE' || phase.value === 'RESULT' || phase.value === 'TOO_SOON') {
    startRound()
    return
  }

  if (phase.value === 'WAITING') {
    clearWaitTimer()
    phase.value = 'TOO_SOON'
    return
  }

  if (phase.value === 'READY') {
    const elapsed = Math.max(1, Math.round(performance.now() - readyAt))
    measuredMs.value = elapsed
    attempts.value += 1
    if (bestMs.value === null || elapsed < bestMs.value) {
      bestMs.value = elapsed
    }
    phase.value = 'RESULT'
  }
}

function sendResult() {
  const score = bestMs.value ?? measuredMs.value
  if (!score || props.submitting) return
  emit('submitEntry', {
    content: `[REACTION_MS: ${score}] Reactietijd: ${score} ms (pogingen: ${Math.max(1, attempts.value)})`,
    scoreMetric: score,
  })
}

onUnmounted(() => {
  clearWaitTimer()
})
</script>

<template>
  <div class="reaction-box">
    <button
      type="button"
      class="reaction-pad"
      :class="`phase-${phase.toLowerCase()}`"
      @click="handlePadClick"
    >
      <template v-if="phase === 'IDLE'">
        <span class="pad-kicker mono">REACTION DUEL</span>
        <strong class="pad-title">Klik hier om te starten</strong>
        <span class="pad-sub">Wacht tot het vlak felgroen kleurt en klik zo snel mogelijk.</span>
      </template>

      <template v-else-if="phase === 'WAITING'">
        <span class="pad-kicker mono">WACHT...</span>
        <strong class="pad-title">Nog niet klikken!</strong>
        <span class="pad-sub">Zodra het scherm groen wordt: KLIKKEN!</span>
      </template>

      <template v-else-if="phase === 'READY'">
        <span class="pad-kicker mono">NU!</span>
        <strong class="pad-title">KLIK NU!</strong>
        <span class="pad-sub">Reageer zo snel als je kan!</span>
      </template>

      <template v-else-if="phase === 'TOO_SOON'">
        <span class="pad-kicker mono">VALSE START</span>
        <strong class="pad-title">Te vroeg geklikt!</strong>
        <span class="pad-sub">Klik opnieuw om het nog eens te proberen.</span>
      </template>

      <template v-else>
        <span class="pad-kicker mono">TIJD GEMETEN</span>
        <strong class="pad-title mono">{{ measuredMs }} ms</strong>
        <span class="pad-sub">
          Beste score: <strong class="mono">{{ bestMs }} ms</strong> • Klik hier om nog een poging te doen
        </span>
      </template>
    </button>

    <div class="reaction-actions">
      <div class="best-pill" v-if="bestMs !== null">
        Beste tijd klaar om in te sturen: <strong class="mono">{{ bestMs }} ms</strong>
      </div>
      <div class="btn-group">
        <button
          type="button"
          class="gd-btn gd-btn-sm"
          @click="startRound"
        >
          {{ phase === 'WAITING' ? 'Herstart' : 'Nieuwe Poging' }}
        </button>
        <button
          type="button"
          class="gd-btn gd-btn-primary"
          :disabled="bestMs === null || submitting"
          @click="sendResult"
        >
          {{ submitting ? 'Versturen...' : bestMs !== null ? `Stuur ${bestMs} ms In` : 'Speel eerst een poging' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.reaction-box {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.reaction-pad {
  width: 100%;
  min-height: 195px;
  border-radius: var(--radius-lg);
  border: 2px solid var(--border-subtle);
  padding: 1.5rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 0.45rem;
  transition: transform 0.08s ease, background-color 0.12s ease, border-color 0.12s ease;
  user-select: none;
}

.reaction-pad:active {
  transform: scale(0.99);
}

.phase-idle,
.phase-result {
  background: #ecfdf5;
  border-color: #6ee7b7;
  color: var(--text-primary);
}

.phase-waiting {
  background: #fef3c7;
  border-color: #f59e0b;
  color: #92400e;
}

.phase-ready {
  background: #16a34a;
  border-color: #15803d;
  color: #ffffff;
  box-shadow: 0 12px 30px rgba(22, 163, 74, 0.35);
}

.phase-too_soon {
  background: #fee2e2;
  border-color: #ef4444;
  color: #991b1b;
}

.pad-kicker {
  font-size: 0.74rem;
  font-weight: 800;
  letter-spacing: 0.12em;
}

.pad-title {
  font-family: var(--font-display);
  font-size: clamp(1.5rem, 4vw, 2.25rem);
  line-height: 1.1;
}

.pad-sub {
  font-size: 0.9rem;
  opacity: 0.9;
}

.reaction-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.best-pill {
  font-size: 0.9rem;
  color: var(--text-secondary);
}

.btn-group {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-left: auto;
}
</style>
