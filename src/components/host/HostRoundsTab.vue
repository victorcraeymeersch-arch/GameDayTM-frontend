<script setup lang="ts">
import { reactive, ref } from 'vue'
import { createHostRound, updateHostRound } from '@/services/hostApi'
import type { BuiltInRoundType, Round, RoundCategory, RoundStatus } from '@/types/gameday'
import { formatBuiltInType } from '@/utils/formatters'

defineProps<{
  rounds: Round[]
}>()

const emit = defineEmits<{
  updated: [message: string]
  error: [message: string]
}>()

const editingRoundId = ref<string | null>(null)
const saving = ref(false)
const quickUpdatingId = ref<string | null>(null)

const form = reactive<{
  title: string
  category: RoundCategory
  description: string
  status: RoundStatus
  externalUrl: string
  builtInType: BuiltInRoundType
  scenarioPrompt: string
}>({
  title: '',
  category: 'PARTY',
  description: '',
  status: 'UPCOMING',
  externalUrl: '',
  builtInType: 'NONE',
  scenarioPrompt: '',
})

function resetForm() {
  editingRoundId.value = null
  form.title = ''
  form.category = 'PARTY'
  form.description = ''
  form.status = 'UPCOMING'
  form.externalUrl = ''
  form.builtInType = 'NONE'
  form.scenarioPrompt = ''
}

function startEdit(round: Round) {
  editingRoundId.value = round.id
  form.title = round.title
  form.category = round.category
  form.description = round.description ?? ''
  form.status = round.status
  form.externalUrl = round.externalUrl ?? ''
  form.builtInType = (round.builtInType as BuiltInRoundType) || 'NONE'
  form.scenarioPrompt = round.scenarioPrompt ?? ''
}

async function handleSubmit() {
  if (!form.title.trim() || saving.value) return
  saving.value = true
  try {
    const payload = {
      title: form.title.trim(),
      category: form.category,
      description: form.description.trim(),
      status: form.status,
      externalUrl: form.externalUrl.trim() || null,
      builtInType: form.builtInType || 'NONE',
      scenarioPrompt: form.scenarioPrompt.trim() || null,
    }

    if (editingRoundId.value) {
      await updateHostRound(editingRoundId.value, payload)
      emit('updated', `Ronde "${payload.title}" bijgewerkt.`)
    } else {
      await createHostRound(payload)
      emit('updated', `Nieuwe ronde "${payload.title}" aangemaakt.`)
    }
    resetForm()
  } catch (err) {
    emit('error', err instanceof Error ? err.message : 'Ronde opslaan mislukt.')
  } finally {
    saving.value = false
  }
}

async function quickSetStatus(round: Round, status: RoundStatus) {
  quickUpdatingId.value = round.id
  try {
    await updateHostRound(round.id, { status })
    emit('updated', `Ronde "${round.title}" staat nu op ${status}.`)
  } catch (err) {
    emit('error', err instanceof Error ? err.message : 'Rondestatus wijzigen mislukt.')
  } finally {
    quickUpdatingId.value = null
  }
}

function statusBadgeClass(status: RoundStatus): string {
  if (status === 'ACTIVE') return 'gd-badge-emerald'
  if (status === 'FINISHED') return 'gd-badge-muted'
  return 'gd-badge-amber'
}
</script>

<template>
  <div class="rounds-layout">
    <!-- Formulier -->
    <section class="gd-card gd-card-pad">
      <div class="section-head">
        <div>
          <h3>{{ editingRoundId ? 'Ronde Bewerken' : 'Nieuwe Ronde Aanmaken' }}</h3>
          <p class="panel-sub">
            Configureer externe browsergames, boardgames of ingebouwde interacties zoals Death by AI.
          </p>
        </div>

        <button
          v-if="editingRoundId"
          type="button"
          class="gd-btn gd-btn-sm gd-btn-ghost"
          @click="resetForm"
        >
          Annuleer bewerken
        </button>
      </div>

      <form class="round-form" @submit.prevent="handleSubmit">
        <div class="form-grid-2">
          <div class="gd-field">
            <label class="gd-label" for="round-title">Titel *</label>
            <input
              id="round-title"
              v-model="form.title"
              type="text"
              class="gd-input"
              placeholder="Bijv. Death by AI: Vulkaanuitbarsting"
              required
            />
          </div>

          <div class="gd-field">
            <label class="gd-label" for="round-category">Categorie</label>
            <select id="round-category" v-model="form.category" class="gd-select">
              <option value="PARTY">PARTY</option>
              <option value="BOARDGAME">BOARDGAME (Monopoly Focus)</option>
              <option value="AI_SURVIVAL">AI_SURVIVAL</option>
              <option value="WIKIPEDIA">WIKIPEDIA</option>
              <option value="TRIVIA">TRIVIA</option>
              <option value="SPEEDRUN">SPEEDRUN</option>
              <option value="OTHER">OTHER</option>
            </select>
          </div>
        </div>

        <div class="form-grid-3">
          <div class="gd-field">
            <label class="gd-label" for="round-status">Status</label>
            <select id="round-status" v-model="form.status" class="gd-select">
              <option value="UPCOMING">UPCOMING</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="FINISHED">FINISHED</option>
            </select>
          </div>

          <div class="gd-field">
            <label class="gd-label" for="round-builtin">Ingebouwd type</label>
            <select id="round-builtin" v-model="form.builtInType" class="gd-select">
              <option value="NONE">Geen (externe game / live)</option>
              <option value="DEATH_BY_AI">DEATH_BY_AI</option>
              <option value="WIKIPEDIA_RACE">WIKIPEDIA_RACE</option>
              <option value="HOT_TAKE_VOTE">HOT_TAKE_VOTE</option>
            </select>
          </div>

          <div class="gd-field">
            <label class="gd-label" for="round-url">Externe URL (optioneel)</label>
            <input
              id="round-url"
              v-model="form.externalUrl"
              type="url"
              class="gd-input"
              placeholder="https://garticphone.com/..."
            />
          </div>
        </div>

        <div class="gd-field">
          <label class="gd-label" for="round-desc">Beschrijving</label>
          <textarea
            id="round-desc"
            v-model="form.description"
            class="gd-textarea"
            rows="2"
            placeholder="Korte uitleg voor op het publieke scherm..."
          />
        </div>

        <div class="gd-field">
          <label class="gd-label" for="round-prompt">Scenario Prompt (voor Death by AI / opdracht)</label>
          <textarea
            id="round-prompt"
            v-model="form.scenarioPrompt"
            class="gd-textarea"
            rows="3"
            placeholder="Bijv. Je staat in een skilift die plotseling stilvalt terwijl een boze beer onder je wacht. Hoe overleef je?"
          />
        </div>

        <div class="form-footer">
          <button type="submit" class="gd-btn gd-btn-primary" :disabled="saving || !form.title.trim()">
            {{ saving ? 'Opslaan...' : editingRoundId ? 'Wijzigingen Opslaan' : 'Ronde Aanmaken' }}
          </button>
        </div>
      </form>
    </section>

    <!-- Bestaande rondes -->
    <section class="gd-card gd-card-pad">
      <div class="section-head">
        <h3>Alle Rondes ({{ rounds.length }})</h3>
      </div>

      <div v-if="rounds.length === 0" class="empty-inline">
        Nog geen rondes aangemaakt.
      </div>

      <div v-else class="rounds-list">
        <article
          v-for="round in rounds"
          :key="round.id"
          class="round-row"
          :class="{ 'is-active-round': round.status === 'ACTIVE' }"
        >
          <div class="round-main">
            <div class="round-badges">
              <span class="gd-badge" :class="statusBadgeClass(round.status)">
                {{ round.status }}
              </span>
              <span class="gd-badge gd-badge-muted">{{ round.category }}</span>
              <span
                v-if="round.builtInType && round.builtInType !== 'NONE'"
                class="gd-badge gd-badge-lime"
              >
                {{ formatBuiltInType(round.builtInType) }}
              </span>
            </div>

            <h4 class="round-title">{{ round.title }}</h4>
            <p v-if="round.description" class="round-desc">{{ round.description }}</p>
            <p v-if="round.scenarioPrompt" class="round-prompt">
              Prompt: "{{ round.scenarioPrompt }}"
            </p>
          </div>

          <div class="round-actions">
            <button
              v-if="round.status !== 'ACTIVE'"
              type="button"
              class="gd-btn gd-btn-sm gd-btn-primary"
              :disabled="quickUpdatingId === round.id"
              @click="quickSetStatus(round, 'ACTIVE')"
            >
              Activeer
            </button>
            <button
              v-if="round.status === 'ACTIVE'"
              type="button"
              class="gd-btn gd-btn-sm gd-btn-amber"
              :disabled="quickUpdatingId === round.id"
              @click="quickSetStatus(round, 'FINISHED')"
            >
              Afronden
            </button>
            <button
              type="button"
              class="gd-btn gd-btn-sm"
              @click="startEdit(round)"
            >
              Bewerk
            </button>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped>
.rounds-layout {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 1rem;
  flex-wrap: wrap;
}

.panel-sub {
  font-size: 0.85rem;
  color: var(--text-secondary);
  margin-top: 0.2rem;
}

.round-form {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.form-grid-2 {
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: 0.85rem;
}

.form-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.85rem;
}

@media (max-width: 780px) {
  .form-grid-2,
  .form-grid-3 {
    grid-template-columns: 1fr;
  }
}

.form-footer {
  display: flex;
  justify-content: flex-end;
}

.empty-inline {
  padding: 1rem;
  border: 1px dashed var(--border-subtle);
  border-radius: var(--radius-md);
  color: var(--text-secondary);
}

.rounds-list {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.round-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  padding: 1rem;
  border-radius: var(--radius-md);
  background: rgba(11, 19, 16, 0.55);
  border: 1px solid var(--border-subtle);
  flex-wrap: wrap;
}

.round-row.is-active-round {
  border-color: rgba(16, 185, 129, 0.5);
  background: rgba(16, 185, 129, 0.08);
}

.round-main {
  flex: 1 1 380px;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.round-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.round-title {
  font-size: 1.05rem;
}

.round-desc {
  font-size: 0.88rem;
  color: var(--text-secondary);
}

.round-prompt {
  font-size: 0.84rem;
  color: var(--accent-lime);
}

.round-actions {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  flex-wrap: wrap;
}
</style>
