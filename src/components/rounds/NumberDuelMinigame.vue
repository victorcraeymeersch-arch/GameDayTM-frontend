<script setup lang="ts">
import { ref } from 'vue'

const props = defineProps<{
  submitting: boolean
  initialGuess?: number | null
}>()

const emit = defineEmits<{
  submitEntry: [payload: { content: string; scoreMetric: number }]
}>()

const guess = ref<number>(props.initialGuess ?? 50)
const note = ref('')

function pickRandom() {
  guess.value = Math.floor(Math.random() * 100) + 1
}

function handleSubmit() {
  if (props.submitting) return
  const clamped = Math.max(1, Math.min(100, Math.round(Number(guess.value) || 50)))
  guess.value = clamped
  const extra = note.value.trim()
  const content = extra
    ? `[DUEL_GUESS: ${clamped}] ${extra}`
    : `[DUEL_GUESS: ${clamped}] Mijn geheime getal is ${clamped}`

  emit('submitEntry', {
    content,
    scoreMetric: clamped,
  })
}
</script>

<template>
  <form class="duel-form" @submit.prevent="handleSubmit">
    <div class="duel-picker">
      <div class="duel-display">
        <span class="gd-label">Jouw gekozen getal (1 – 100)</span>
        <strong class="duel-number mono">{{ guess }}</strong>
      </div>

      <input
        v-model.number="guess"
        type="range"
        min="1"
        max="100"
        step="1"
        class="duel-slider"
        aria-label="Kies een getal tussen 1 en 100"
      />

      <div class="duel-manual-row">
        <input
          v-model.number="guess"
          type="number"
          min="1"
          max="100"
          class="gd-input mono duel-num-input"
          required
        />
        <button type="button" class="gd-btn gd-btn-sm" @click="pickRandom">
          Willekeurig Getal
        </button>
      </div>
    </div>

    <div class="gd-field">
      <label class="gd-label" for="duel-note">Bluf / opmerking voor de host (optioneel)</label>
      <input
        id="duel-note"
        v-model="note"
        type="text"
        class="gd-input"
        placeholder="Bijv. Ik weet 100% zeker dat het rond de 42 ligt"
      />
    </div>

    <div class="duel-actions">
      <button type="submit" class="gd-btn gd-btn-primary" :disabled="submitting">
        {{ submitting ? 'Versturen...' : `Lock Getal ${guess}` }}
      </button>
    </div>
  </form>
</template>

<style scoped>
.duel-form {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.duel-picker {
  padding: 1rem 1.1rem;
  border-radius: var(--radius-md);
  background: #f4fcf7;
  border: 1px solid var(--border-mint);
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.duel-display {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.duel-number {
  font-size: 2rem;
  font-weight: 800;
  color: var(--accent-primary);
}

.duel-slider {
  width: 100%;
  accent-color: var(--accent-primary);
  cursor: pointer;
}

.duel-manual-row {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}

.duel-num-input {
  max-width: 110px;
}

.duel-actions {
  display: flex;
  justify-content: flex-end;
}
</style>
