<script setup lang="ts">
import { ref } from 'vue'

type Stance = 'EENS' | 'ONEENS' | 'CHAOS'

const props = defineProps<{
  submitting: boolean
  initialStance?: Stance
  initialReason?: string
}>()

const emit = defineEmits<{
  submitEntry: [payload: { content: string; scoreMetric: null }]
}>()

const stance = ref<Stance>(props.initialStance ?? 'EENS')
const reason = ref(props.initialReason ?? '')

const options: Array<{ value: Stance; label: string; hint: string }> = [
  { value: 'EENS', label: 'Eens', hint: 'Volledig achter de stelling' },
  { value: 'ONEENS', label: 'Oneens', hint: 'Absolute onzin' },
  { value: 'CHAOS', label: 'Chaos / Joker', hint: 'Ongefilterde plot-twist' },
]

function handleSubmit() {
  if (props.submitting) return
  const pitch = reason.value.trim() || `Ik kies ${stance.value}!`
  emit('submitEntry', {
    content: `[HOT_TAKE: ${stance.value}] ${pitch}`,
    scoreMetric: null,
  })
}
</script>

<template>
  <form class="vote-form" @submit.prevent="handleSubmit">
    <div class="stance-grid" role="radiogroup" aria-label="Kies jouw stem">
      <button
        v-for="opt in options"
        :key="opt.value"
        type="button"
        class="stance-card"
        :class="[
          `stance-${opt.value.toLowerCase()}`,
          { 'is-selected': stance === opt.value },
        ]"
        @click="stance = opt.value"
      >
        <strong class="stance-title">{{ opt.label }}</strong>
        <span class="stance-hint">{{ opt.hint }}</span>
      </button>
    </div>

    <div class="gd-field">
      <label class="gd-label" for="hot-take-pitch">Jouw onderbouwing / pitch</label>
      <textarea
        id="hot-take-pitch"
        v-model="reason"
        class="gd-textarea"
        rows="3"
        placeholder="Leg in 1-2 zinnen uit waarom jij gelijk hebt..."
      />
    </div>

    <div class="vote-actions">
      <button type="submit" class="gd-btn gd-btn-primary" :disabled="submitting">
        {{ submitting ? 'Versturen...' : `Verstuur Stem (${stance})` }}
      </button>
    </div>
  </form>
</template>

<style scoped>
.vote-form {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.stance-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.65rem;
}

@media (max-width: 640px) {
  .stance-grid {
    grid-template-columns: 1fr;
  }
}

.stance-card {
  padding: 0.85rem;
  border-radius: var(--radius-md);
  border: 2px solid var(--border-subtle);
  background: #fafdfb;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.2rem;
  text-align: left;
  transition: all 0.14s ease;
}

.stance-card:hover {
  border-color: var(--accent-emerald);
}

.stance-card.is-selected.stance-eens {
  background: #dcfce7;
  border-color: #059669;
}

.stance-card.is-selected.stance-oneens {
  background: #fee2e2;
  border-color: #dc2626;
}

.stance-card.is-selected.stance-chaos {
  background: #fef3c7;
  border-color: #d97706;
}

.stance-title {
  font-size: 1rem;
  color: var(--text-primary);
}

.stance-hint {
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.vote-actions {
  display: flex;
  justify-content: flex-end;
}
</style>
