<script setup lang="ts">
import { ref } from 'vue'

const props = defineProps<{
  submitting: boolean
  initialSteps?: number | null
  initialRoute?: string
}>()

const emit = defineEmits<{
  submitEntry: [payload: { content: string; scoreMetric: number }]
}>()

const steps = ref<number>(props.initialSteps ?? 4)
const routeText = ref(props.initialRoute ?? '')

function handleSubmit() {
  if (props.submitting || !routeText.value.trim()) return
  const safeSteps = Math.max(1, Math.round(Number(steps.value) || 1))
  steps.value = safeSteps
  emit('submitEntry', {
    content: `[WIKI_STEPS: ${safeSteps}] ${routeText.value.trim()}`,
    scoreMetric: safeSteps,
  })
}
</script>

<template>
  <form class="wiki-form" @submit.prevent="handleSubmit">
    <div class="wiki-row">
      <div class="gd-field steps-field">
        <label class="gd-label" for="wiki-steps">Aantal kliks / stappen *</label>
        <input
          id="wiki-steps"
          v-model.number="steps"
          type="number"
          min="1"
          max="99"
          class="gd-input mono"
          required
        />
      </div>

      <div class="gd-field route-field">
        <label class="gd-label" for="wiki-route">Geklikte Wikipedia-route *</label>
        <input
          id="wiki-route"
          v-model="routeText"
          type="text"
          class="gd-input"
          placeholder="Bijv. Pannenkoek -> Bloem -> Graan -> Kwantummechanica"
          required
        />
      </div>
    </div>

    <div class="wiki-actions">
      <a
        href="https://nl.wikipedia.org/wiki/Hoofdpagina"
        target="_blank"
        rel="noopener noreferrer"
        class="gd-btn gd-btn-sm"
      >
        Open Wikipedia ↗
      </a>

      <button
        type="submit"
        class="gd-btn gd-btn-primary"
        :disabled="submitting || !routeText.trim()"
      >
        {{ submitting ? 'Versturen...' : `Stuur Route (${steps} stappen)` }}
      </button>
    </div>
  </form>
</template>

<style scoped>
.wiki-form {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.wiki-row {
  display: grid;
  grid-template-columns: 170px minmax(0, 1fr);
  gap: 0.75rem;
}

@media (max-width: 640px) {
  .wiki-row {
    grid-template-columns: 1fr;
  }
}

.wiki-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}
</style>
