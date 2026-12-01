<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import {
  BUILT_IN_MODULES,
  ROUND_CATEGORIES,
  ROUND_TEMPLATES,
  type RoundTemplateConfig,
} from '@/config/gameModules'
import { getReadableApiError } from '@/services/apiClient'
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

const builtInOptions = computed(() => Object.values(BUILT_IN_MODULES))
const knownCategoryValues = new Set(ROUND_CATEGORIES.map((c) => c.value))
const knownBuiltInValues = new Set(['NONE', ...Object.keys(BUILT_IN_MODULES)])

const form = reactive<{
  title: string
  categorySelect: string
  customCategory: string
  description: string
  status: RoundStatus
  externalUrl: string
  builtInSelect: string
  customBuiltInType: string
  scenarioPrompt: string
}>({
  title: '',
  categorySelect: 'PARTY',
  customCategory: '',
  description: '',
  status: 'UPCOMING',
  externalUrl: '',
  builtInSelect: 'NONE',
  customBuiltInType: '',
  scenarioPrompt: '',
})

const resolvedCategory = computed<RoundCategory>(() => {
  if (form.categorySelect === 'CUSTOM') {
    return (form.customCategory.trim() || 'OTHER').toUpperCase()
  }
  return form.categorySelect
})

const resolvedBuiltInType = computed<BuiltInRoundType>(() => {
  if (form.builtInSelect === 'CUSTOM') {
    return (form.customBuiltInType.trim() || 'CUSTOM_TWIST').toUpperCase().replace(/\s+/g, '_')
  }
  return form.builtInSelect
})

function resetForm() {
  editingRoundId.value = null
  form.title = ''
  form.categorySelect = 'PARTY'
  form.customCategory = ''
  form.description = ''
  form.status = 'UPCOMING'
  form.externalUrl = ''
  form.builtInSelect = 'NONE'
  form.customBuiltInType = ''
  form.scenarioPrompt = ''
}

function applyTemplate(tpl: RoundTemplateConfig) {
  editingRoundId.value = null
  form.title = tpl.title
  if (knownCategoryValues.has(tpl.category)) {
    form.categorySelect = tpl.category
    form.customCategory = ''
  } else {
    form.categorySelect = 'CUSTOM'
    form.customCategory = tpl.category
  }

  const builtIn = tpl.builtInType || 'NONE'
  if (knownBuiltInValues.has(builtIn)) {
    form.builtInSelect = builtIn
    form.customBuiltInType = ''
  } else {
    form.builtInSelect = 'CUSTOM'
    form.customBuiltInType = builtIn
  }

  form.description = tpl.description
  form.scenarioPrompt = tpl.scenarioPrompt
  form.status = 'ACTIVE'
}

function startEdit(round: Round) {
  editingRoundId.value = round.id
  form.title = round.title

  if (knownCategoryValues.has(round.category)) {
    form.categorySelect = round.category
    form.customCategory = ''
  } else {
    form.categorySelect = 'CUSTOM'
    form.customCategory = round.category
  }

  const builtIn = round.builtInType || 'NONE'
  if (knownBuiltInValues.has(builtIn)) {
    form.builtInSelect = builtIn
    form.customBuiltInType = ''
  } else {
    form.builtInSelect = 'CUSTOM'
    form.customBuiltInType = builtIn
  }

  form.description = round.description ?? ''
  form.status = round.status
  form.externalUrl = round.externalUrl ?? ''
  form.scenarioPrompt = round.scenarioPrompt ?? ''
}

async function handleSubmit() {
  if (!form.title.trim() || saving.value) return
  saving.value = true
  try {
    const payload = {
      title: form.title.trim(),
      category: resolvedCategory.value,
      description: form.description.trim(),
      status: form.status,
      externalUrl: form.externalUrl.trim() || null,
      builtInType: resolvedBuiltInType.value || 'NONE',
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
    emit('error', getReadableApiError(err, 'Ronde opslaan mislukt.'))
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
    emit('error', getReadableApiError(err, 'Rondestatus wijzigen mislukt.'))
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
          <h3>{{ editingRoundId ? 'Ronde Bewerken' : 'Nieuwe / Custom Ronde Aanmaken' }}</h3>
          <p class="panel-sub">
            Configureer externe browsergames, boardgames, Death by AI of verzin ter plekke een custom ronde-categorie/type.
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

      <div class="template-row">
        <span class="gd-label">Snelle start-templates:</span>
        <button
          v-for="tpl in ROUND_TEMPLATES"
          :key="tpl.label"
          type="button"
          class="gd-btn gd-btn-sm"
          @click="applyTemplate(tpl)"
        >
          {{ tpl.label }}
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
            <select id="round-category" v-model="form.categorySelect" class="gd-select">
              <option v-for="cat in ROUND_CATEGORIES" :key="cat.value" :value="cat.value">
                {{ cat.label }}
              </option>
              <option value="CUSTOM">+ Custom Categorie...</option>
            </select>
          </div>
        </div>

        <div v-if="form.categorySelect === 'CUSTOM'" class="gd-field">
          <label class="gd-label" for="round-custom-cat">Custom Categorie Naam</label>
          <input
            id="round-custom-cat"
            v-model="form.customCategory"
            type="text"
            class="gd-input"
            placeholder="Bijv. JACKBOX of FINALE_TWIST"
          />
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
            <select id="round-builtin" v-model="form.builtInSelect" class="gd-select">
              <option value="NONE">Geen (externe game / live)</option>
              <option v-for="mod in builtInOptions" :key="mod.type" :value="mod.type">
                {{ mod.type }}
              </option>
              <option value="CUSTOM">+ Custom Ingebouwd Type...</option>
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

        <div v-if="form.builtInSelect === 'CUSTOM'" class="gd-field">
          <label class="gd-label" for="round-custom-builtin">Custom Ingebouwd Type (activeert automatisch inzendingen op /speler)</label>
          <input
            id="round-custom-builtin"
            v-model="form.customBuiltInType"
            type="text"
            class="gd-input"
            placeholder="Bijv. DRAWING_PITCH of RAP_BATTLE"
          />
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

.template-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-bottom: 1rem;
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
