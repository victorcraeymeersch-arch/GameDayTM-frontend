<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import {
  QUICK_POINTS_DELTAS,
  ROUND_CATEGORIES,
  getRoundCategoryConfig,
} from '@/config/gameModules'
import { getReadableApiError } from '@/services/apiClient'
import {
  adjustPlayerPoints,
  awardRoundPointsBatch,
  createHostRound,
  createGameTemplate,
  finishHostRound,
  undoHostActivity,
  updateHostRound,
} from '@/services/hostApi'
import type {
  ActivityItem,
  GameTemplate,
  HostPlayerRecord,
  Round,
  UpsertRoundPayload,
} from '@/types/gameday'
import {
  formatDurationReadable,
  formatRelativeTime,
  formatSignedPoints,
} from '@/utils/formatters'
import { sanitizeSafeUrl } from '@/utils/urlSafety'

export interface PrefillNewGameData {
  title?: string
  category?: string
  description?: string
  rules?: string
  gameUrl?: string
  pointsDistribution?: string
  participantIds?: string[]
  nonce: number
}

const props = defineProps<{
  players: HostPlayerRecord[]
  rounds: Round[]
  templates: GameTemplate[]
  activities: ActivityItem[]
  prefill?: PrefillNewGameData | null
}>()

const emit = defineEmits<{
  updated: [message: string]
  error: [message: string]
  templatesChanged: []
}>()

const nonHostPlayers = computed(() => props.players.filter((p) => p.role !== 'HOST'))
const activeRounds = computed(() => props.rounds.filter((r) => r.status === 'ACTIVE'))
const upcomingRounds = computed(() => props.rounds.filter((r) => r.status === 'UPCOMING'))

const sidepanelOpen = ref(true)
const editingRoundId = ref<string | null>(null)
const scoringRoundId = ref<string | null>(null)
const savingGame = ref(false)
const savingTemplate = ref(false)
const finishingId = ref<string | null>(null)

// Formulier voor nieuwe of te bewerken game
const form = reactive({
  title: '',
  categorySelect: 'PARTY',
  customCategory: '',
  status: 'ACTIVE' as 'ACTIVE' | 'UPCOMING',
  description: '',
  rules: '',
  gameUrl: '',
  lobbyUrl: '',
  roomCode: '',
  pointsDistribution: '',
  pointsMultiplier: 1,
  participantIds: [] as string[],
})

watch(
  () => props.prefill?.nonce,
  () => {
    const p = props.prefill
    if (!p) return
    editingRoundId.value = null
    form.title = p.title ?? ''
    const isKnownCat = ROUND_CATEGORIES.some((c) => c.value === p.category)
    form.categorySelect = isKnownCat ? (p.category as string) : p.category ? 'CUSTOM' : 'PARTY'
    form.customCategory = isKnownCat ? '' : (p.category ?? '')
    form.description = p.description ?? ''
    form.rules = p.rules ?? ''
    form.gameUrl = p.gameUrl ?? ''
    form.pointsDistribution = p.pointsDistribution ?? ''
    form.lobbyUrl = ''
    form.roomCode = ''
    form.participantIds = Array.isArray(p.participantIds) ? [...p.participantIds] : []
  },
)

watch(
  activeRounds,
  (list) => {
    if (list.length > 0 && !scoringRoundId.value) {
      scoringRoundId.value = list[0]?.id ?? null
    }
  },
  { immediate: true },
)

function resetForm() {
  editingRoundId.value = null
  form.title = ''
  form.categorySelect = 'PARTY'
  form.customCategory = ''
  form.status = 'ACTIVE'
  form.description = ''
  form.rules = ''
  form.gameUrl = ''
  form.lobbyUrl = ''
  form.roomCode = ''
  form.pointsDistribution = ''
  form.pointsMultiplier = 1
  form.participantIds = []
}

function loadTemplateIntoForm(tpl: GameTemplate) {
  editingRoundId.value = null
  form.title = tpl.title
  const isKnownCat = ROUND_CATEGORIES.some((c) => c.value === tpl.category)
  form.categorySelect = isKnownCat ? tpl.category : 'CUSTOM'
  form.customCategory = isKnownCat ? '' : tpl.category
  form.description = tpl.description
  form.rules = tpl.rules ?? ''
  form.gameUrl = tpl.gameUrl ?? ''
  form.pointsDistribution = tpl.pointsDistribution ?? ''
  form.lobbyUrl = ''
  form.roomCode = ''
  form.participantIds = []
}

function startEditRound(round: Round) {
  editingRoundId.value = round.id
  form.title = round.title
  const isKnownCat = ROUND_CATEGORIES.some((c) => c.value === round.category)
  form.categorySelect = isKnownCat ? round.category : 'CUSTOM'
  form.customCategory = isKnownCat ? '' : round.category
  form.status = round.status === 'UPCOMING' ? 'UPCOMING' : 'ACTIVE'
  form.description = round.description ?? ''
  form.rules = round.rules ?? round.instructions ?? ''
  form.gameUrl = round.gameUrl ?? round.externalUrl ?? ''
  form.lobbyUrl = round.lobbyUrl ?? ''
  form.roomCode = round.roomCode ?? ''
  form.pointsDistribution = round.pointsDistribution ?? ''
  form.pointsMultiplier = Number(round.pointsMultiplier ?? round.multiplier ?? 1)
  form.participantIds = [...(round.participantIds ?? round.participants?.map((p) => p.id) ?? [])]
}

function togglePlayerSelection(userId: string) {
  const idx = form.participantIds.indexOf(userId)
  if (idx >= 0) {
    form.participantIds.splice(idx, 1)
  } else {
    form.participantIds.push(userId)
  }
}

function selectAllPlayers() {
  form.participantIds = nonHostPlayers.value.map((p) => p.id)
}

function clearSelectedPlayers() {
  form.participantIds = []
}

async function handleSubmitGame() {
  if (!form.title.trim() || savingGame.value) return
  savingGame.value = true

  const category =
    form.categorySelect === 'CUSTOM'
      ? form.customCategory.trim().toUpperCase() || 'EXTERNAL'
      : form.categorySelect

  const payload: UpsertRoundPayload = {
    title: form.title.trim(),
    category,
    description: form.description.trim(),
    status: form.status,
    gameUrl: form.gameUrl.trim() || null,
    externalUrl: form.gameUrl.trim() || null,
    lobbyUrl: form.lobbyUrl.trim() || null,
    roomCode: form.roomCode.trim() || null,
    rules: form.rules.trim() || null,
    pointsDistribution: form.pointsDistribution.trim() || null,
    participantIds: [...form.participantIds],
    pointsMultiplier: form.pointsMultiplier,
    multiplier: form.pointsMultiplier,
  }

  try {
    if (editingRoundId.value) {
      await updateHostRound(editingRoundId.value, payload)
      resetForm()
      emit('updated', 'Actieve game bijgewerkt!')
    } else {
      const created = await createHostRound(payload)
      scoringRoundId.value = created.id
      resetForm()
      emit('updated', `Game "${created.title}" aangemaakt en gestart!`)
    }
  } catch (err) {
    emit('error', getReadableApiError(err, 'Opslaan van game mislukt.'))
  } finally {
    savingGame.value = false
  }
}

async function handleSaveToSidepanelDatabase() {
  if (!form.title.trim() || savingTemplate.value) return
  savingTemplate.value = true
  const category =
    form.categorySelect === 'CUSTOM'
      ? form.customCategory.trim().toUpperCase() || 'EXTERNAL'
      : form.categorySelect

  try {
    // Slaat op ZONDER spelers en ZONDER roomcode/lobby-link
    await createGameTemplate({
      title: form.title.trim(),
      category,
      description: form.description.trim(),
      rules: form.rules.trim() || null,
      gameUrl: form.gameUrl.trim() || null,
      pointsDistribution: form.pointsDistribution.trim() || null,
      suggestedPlayers: form.participantIds.length > 0 ? form.participantIds.length : 4,
    })
    emit('templatesChanged')
    emit('updated', 'Game opgeslagen in de Sidepanel-Database (zonder spelers/roomcode)!')
  } catch (err) {
    emit('error', getReadableApiError(err, 'Opslaan in database mislukt.'))
  } finally {
    savingTemplate.value = false
  }
}

async function handleFinishRound(round: Round) {
  if (finishingId.value) return
  finishingId.value = round.id
  try {
    const finished = await finishHostRound(round.id)
    const mvpText = finished.mvpDisplayName
      ? ` • MVP: ${finished.mvpDisplayName}`
      : ''
    const durText = finished.durationSeconds
      ? ` • Duur: ${formatDurationReadable(finished.durationSeconds)}`
      : ''
    if (scoringRoundId.value === round.id) {
      scoringRoundId.value = null
    }
    emit('updated', `Game "${round.title}" afgerond${durText}${mvpText}`)
  } catch (err) {
    emit('error', getReadableApiError(err, 'Game afronden mislukt.'))
  } finally {
    finishingId.value = null
  }
}

/* ===== Punten toekennen binnen geselecteerde game ===== */
const selectedGameForScoring = computed(
  () => props.rounds.find((r) => r.id === scoringRoundId.value) ?? null,
)

const roundPointInputs = reactive<Record<string, number>>({})
const roundPointReasons = reactive<Record<string, string>>({})
const savingBatchPoints = ref(false)

const scoringTargetPlayers = computed(() => {
  const g = selectedGameForScoring.value
  if (!g) return []
  const ids = g.participantIds ?? g.participants?.map((p) => p.id) ?? []
  if (ids.length === 0) return nonHostPlayers.value
  return nonHostPlayers.value.filter((p) => ids.includes(p.id))
})

function setQuickGamePoints(userId: string, delta: number) {
  roundPointInputs[userId] = (roundPointInputs[userId] ?? 0) + delta
}

async function submitBatchGamePoints() {
  const g = selectedGameForScoring.value
  if (!g || savingBatchPoints.value) return
  const entries = scoringTargetPlayers.value
    .map((p) => ({
      userId: p.id,
      delta: Number(roundPointInputs[p.id] ?? 0),
      reason: roundPointReasons[p.id]?.trim() || `Punten voor ${g.title}`,
    }))
    .filter((e) => e.delta !== 0)

  if (entries.length === 0) return
  savingBatchPoints.value = true
  try {
    await awardRoundPointsBatch(g.id, entries)
    for (const e of entries) {
      roundPointInputs[e.userId] = 0
      roundPointReasons[e.userId] = ''
    }
    emit('updated', `${entries.length} score(s) geüpload voor "${g.title}"!`)
  } catch (err) {
    emit('error', getReadableApiError(err, 'Punten uploaden voor deze game mislukt.'))
  } finally {
    savingBatchPoints.value = false
  }
}

/* ===== Snelle Extra Punten & Undo ===== */
const extraPlayerId = ref('')
const extraDelta = ref(10)
const extraReason = ref('')
const busyExtra = ref(false)
const busyUndo = ref(false)

watch(
  nonHostPlayers,
  (list) => {
    if (list.length > 0 && !list.some((p) => p.id === extraPlayerId.value)) {
      extraPlayerId.value = list[0]?.id ?? ''
    }
  },
  { immediate: true },
)

async function submitExtraPoints(deltaValue: number) {
  if (!extraPlayerId.value || deltaValue === 0 || busyExtra.value) return
  busyExtra.value = true
  try {
    const player = nonHostPlayers.value.find((p) => p.id === extraPlayerId.value)
    await adjustPlayerPoints({
      userId: extraPlayerId.value,
      delta: deltaValue,
      reason:
        extraReason.value.trim() ||
        (deltaValue > 0 ? `Extra bonus (+${deltaValue})` : `Extra aftrek (${deltaValue})`),
      roundId: activeRounds.value[0]?.id,
    })
    extraReason.value = ''
    emit(
      'updated',
      `${formatSignedPoints(deltaValue)} punten toegekend aan ${player?.displayName ?? 'speler'}.`,
    )
  } catch (err) {
    emit('error', getReadableApiError(err, 'Extra punten toekennen mislukt.'))
  } finally {
    busyExtra.value = false
  }
}

async function handleUndoLast(activityId?: string) {
  if (busyUndo.value) return
  busyUndo.value = true
  try {
    await undoHostActivity(activityId)
    emit('updated', 'Actie succesvol ongedaan gemaakt!')
  } catch (err) {
    emit('error', getReadableApiError(err, 'Ongedaan maken mislukt.'))
  } finally {
    busyUndo.value = false
  }
}

const recentPointActivities = computed(() =>
  props.activities
    .filter((a) => !a.undone && a.type !== 'UNDO' && a.type !== 'ROUND')
    .slice(0, 5),
)
</script>

<template>
  <div class="live-games-layout">
    <!-- Bovenste rij: Nieuwe Game Starten + Uitklapbare Sidepanel Database -->
    <div class="top-workspace" :class="{ 'has-sidepanel': sidepanelOpen }">
      <section class="gd-card gd-card-pad game-form-card">
        <div class="panel-head">
          <div>
            <h3>{{ editingRoundId ? 'Lopende Game Bewerken' : 'Direct Nieuwe Game Starten' }}</h3>
            <p class="panel-sub">
              Vul titel, uitleg, spelers, game-link en lobby-link/roomcode in om direct te starten, of sla op in de database.
            </p>
          </div>

          <div class="head-actions">
            <button
              type="button"
              class="gd-btn gd-btn-sm"
              @click="sidepanelOpen = !sidepanelOpen"
            >
              {{ sidepanelOpen ? '📂 Sidepanel Verbergen' : '📂 Sidepanel Database' }}
            </button>
            <button v-if="editingRoundId" type="button" class="gd-btn gd-btn-sm" @click="resetForm">
              Annuleer Bewerken
            </button>
          </div>
        </div>

        <form class="game-form" @submit.prevent="handleSubmitGame">
          <div class="form-row-2">
            <div class="gd-field">
              <label class="gd-label" for="g-title">Titel van de game *</label>
              <input
                id="g-title"
                v-model="form.title"
                type="text"
                class="gd-input"
                placeholder="Bijv. Gartic Phone — Ronde 2"
                required
              />
            </div>

            <div class="gd-field">
              <label class="gd-label" for="g-cat">Categorie</label>
              <select id="g-cat" v-model="form.categorySelect" class="gd-select">
                <option v-for="c in ROUND_CATEGORIES" :key="c.value" :value="c.value">
                  {{ c.label }}
                </option>
                <option value="CUSTOM">+ Custom Categorie...</option>
              </select>
            </div>
          </div>

          <div v-if="form.categorySelect === 'CUSTOM'" class="gd-field">
            <label class="gd-label" for="g-custom-cat">Custom Categorie</label>
            <input
              id="g-custom-cat"
              v-model="form.customCategory"
              type="text"
              class="gd-input"
              placeholder="Bijv. BOARDGAME"
            />
          </div>

          <div class="form-row-3">
            <div class="gd-field">
              <label class="gd-label" for="g-url">Game-link (optioneel)</label>
              <input
                id="g-url"
                v-model="form.gameUrl"
                type="url"
                class="gd-input"
                placeholder="https://garticphone.com/"
              />
            </div>

            <div class="gd-field">
              <label class="gd-label" for="g-lobby">Lobby-link (optioneel)</label>
              <input
                id="g-lobby"
                v-model="form.lobbyUrl"
                type="url"
                class="gd-input"
                placeholder="https://garticphone.com/nl/?c=..."
              />
            </div>

            <div class="gd-field">
              <label class="gd-label" for="g-code">Roomcode (optioneel)</label>
              <input
                id="g-code"
                v-model="form.roomCode"
                type="text"
                class="gd-input mono"
                placeholder="Bijv. X7K9P"
              />
            </div>
          </div>

          <div class="form-row-2">
            <div class="gd-field">
              <label class="gd-label" for="g-desc">Korte uitleg voor spelers *</label>
              <textarea
                id="g-desc"
                v-model="form.description"
                class="gd-textarea"
                rows="2"
                placeholder="Wat moeten de spelers doen?"
              />
            </div>

            <div class="gd-field">
              <label class="gd-label" for="g-points-dist">Puntenverdeling &amp; regels</label>
              <textarea
                id="g-points-dist"
                v-model="form.pointsDistribution"
                class="gd-textarea"
                rows="2"
                placeholder="Bijv. 1e: 25 pt, 2e: 15 pt, 3e: 10 pt"
              />
            </div>
          </div>

          <div class="form-row-2-compact">
            <div class="gd-field">
              <label class="gd-label" for="g-rules">Extra spelregels</label>
              <input
                id="g-rules"
                v-model="form.rules"
                type="text"
                class="gd-input"
                placeholder="Bijv. Geen zoekmachine gebruiken"
              />
            </div>

            <div class="gd-field">
              <label class="gd-label" for="g-mult">Multiplier</label>
              <select id="g-mult" v-model.number="form.pointsMultiplier" class="gd-select">
                <option :value="1">1x (Normaal)</option>
                <option :value="2">2x (Dubbele Punten)</option>
                <option :value="3">3x (Triple)</option>
              </select>
            </div>
          </div>

          <!-- Deelnemende Spelers -->
          <div class="players-select-box">
            <div class="players-select-head">
              <span class="gd-label">
                Deelnemende Spelers ({{ form.participantIds.length }} geselecteerd — leeg = iedereen)
              </span>
              <div class="select-btns">
                <button type="button" class="gd-btn gd-btn-sm" @click="selectAllPlayers">
                  Iedereen
                </button>
                <button type="button" class="gd-btn gd-btn-sm" @click="clearSelectedPlayers">
                  Wissen
                </button>
              </div>
            </div>

            <div v-if="nonHostPlayers.length === 0" class="muted-note">
              Nog geen spelers beschikbaar. Voeg vrienden toe in Deel 3.
            </div>
            <div v-else class="player-checks">
              <label
                v-for="p in nonHostPlayers"
                :key="p.id"
                class="player-check-chip"
                :class="{ 'is-checked': form.participantIds.includes(p.id) }"
              >
                <input
                  type="checkbox"
                  :checked="form.participantIds.includes(p.id)"
                  @change="togglePlayerSelection(p.id)"
                />
                <span>{{ p.displayName }}</span>
              </label>
            </div>
          </div>

          <div class="form-footer">
            <button
              type="button"
              class="gd-btn"
              :disabled="savingTemplate || !form.title.trim()"
              @click="handleSaveToSidepanelDatabase"
            >
              {{ savingTemplate ? 'Opslaan...' : '💾 Opslaan in Sidepanel-Database' }}
            </button>

            <button
              type="submit"
              class="gd-btn gd-btn-primary"
              :disabled="savingGame || !form.title.trim()"
            >
              {{
                savingGame
                  ? 'Bezig...'
                  : editingRoundId
                    ? 'Wijzigingen Opslaan'
                    : '🚀 Direct Starten'
              }}
            </button>
          </div>
        </form>
      </section>

      <!-- Uitklapbare Sidepanel Database -->
      <aside v-if="sidepanelOpen" class="gd-card gd-card-pad sidepanel-card">
        <div class="panel-head">
          <div>
            <span class="gd-badge gd-badge-lime">Database</span>
            <h4>Voorgemaakte Games ({{ templates.length }})</h4>
          </div>
          <button type="button" class="gd-btn gd-btn-sm gd-btn-ghost" @click="sidepanelOpen = false">
            ✕
          </button>
        </div>
        <p class="panel-sub">
          Klik op "Overnemen" om titel, uitleg en game-link direct in te vullen; kies daarna spelers en roomcode.
        </p>

        <div v-if="templates.length === 0" class="empty-inline">
          Nog geen game-templates in de database.
        </div>

        <div v-else class="sidepanel-list">
          <article v-for="tpl in templates" :key="tpl.id" class="sidepanel-item">
            <div class="sidepanel-item-head">
              <span class="gd-badge" :class="getRoundCategoryConfig(tpl.category).badgeClass">
                {{ tpl.category }}
              </span>
              <span v-if="tpl.suggestedPlayers" class="gd-badge gd-badge-muted mono">
                ~{{ tpl.suggestedPlayers }} sp.
              </span>
            </div>
            <strong>{{ tpl.title }}</strong>
            <p class="tpl-desc">{{ tpl.description }}</p>
            <button
              type="button"
              class="gd-btn gd-btn-sm gd-btn-lime"
              @click="loadTemplateIntoForm(tpl)"
            >
              ← Overnemen in formulier
            </button>
          </article>
        </div>
      </aside>
    </div>

    <!-- Lopende & Geplande Games -->
    <section class="gd-card gd-card-pad">
      <div class="panel-head">
        <div>
          <h3>Lopende Games ({{ activeRounds.length }})</h3>
          <p class="panel-sub">
            Klik op een game om direct punten aan spelers toe te kennen, pas gegevens aan of rond af.
          </p>
        </div>
      </div>

      <div v-if="activeRounds.length === 0 && upcomingRounds.length === 0" class="empty-inline">
        Er loopt momenteel geen game. Start er hierboven een of kies een template uit de sidepanel!
      </div>

      <div v-else class="active-rounds-list">
        <article
          v-for="round in [...activeRounds, ...upcomingRounds]"
          :key="round.id"
          class="active-round-card"
          :class="{
            'is-selected': scoringRoundId === round.id,
            'is-active': round.status === 'ACTIVE',
          }"
          @click="scoringRoundId = round.id"
        >
          <div class="round-main">
            <div class="round-badges">
              <span
                class="gd-badge"
                :class="round.status === 'ACTIVE' ? 'gd-badge-emerald' : 'gd-badge-muted'"
              >
                {{ round.status === 'ACTIVE' ? 'NU ACTIEF' : 'GEPLAND' }}
              </span>
              <span class="gd-badge" :class="getRoundCategoryConfig(round.category).badgeClass">
                {{ round.category }}
              </span>
              <span
                v-if="(round.pointsMultiplier ?? round.multiplier ?? 1) > 1"
                class="gd-badge gd-badge-amber"
              >
                {{ round.pointsMultiplier ?? round.multiplier }}x Punten
              </span>
              <span v-if="round.roomCode" class="gd-badge gd-badge-lime mono">
                Code: {{ round.roomCode }}
              </span>
            </div>

            <h4>{{ round.title }}</h4>
            <p v-if="round.description" class="round-desc">{{ round.description }}</p>
            <div class="round-links-meta">
              <a
                v-if="sanitizeSafeUrl(round.gameUrl ?? round.externalUrl)"
                :href="sanitizeSafeUrl(round.gameUrl ?? round.externalUrl)!"
                target="_blank"
                rel="noopener noreferrer"
                class="text-link"
                @click.stop
              >
                Game-link ↗
              </a>
              <a
                v-if="sanitizeSafeUrl(round.lobbyUrl)"
                :href="sanitizeSafeUrl(round.lobbyUrl)!"
                target="_blank"
                rel="noopener noreferrer"
                class="text-link"
                @click.stop
              >
                Lobby-link ↗
              </a>
              <span v-if="round.participants && round.participants.length > 0" class="muted-note">
                Spelers: {{ round.participants.map((p) => p.displayName).join(', ') }}
              </span>
            </div>
          </div>

          <div class="round-btns" @click.stop>
            <button type="button" class="gd-btn gd-btn-sm gd-btn-lime" @click="scoringRoundId = round.id">
              Punten Toekennen
            </button>
            <button type="button" class="gd-btn gd-btn-sm" @click="startEditRound(round)">
              Bewerk
            </button>
            <button
              v-if="round.status === 'ACTIVE'"
              type="button"
              class="gd-btn gd-btn-sm gd-btn-amber"
              :disabled="finishingId === round.id"
              @click="handleFinishRound(round)"
            >
              {{ finishingId === round.id ? 'Afronden...' : '🏁 Afronden' }}
            </button>
          </div>
        </article>
      </div>
    </section>

    <!-- Punten Toekennen binnen Geselecteerde Game + Snelle Extra Punten -->
    <div class="bottom-panels">
      <section class="gd-card gd-card-pad">
        <div class="panel-head">
          <div>
            <h3>Punten Uploaden in Game</h3>
            <p class="panel-sub">
              {{
                selectedGameForScoring
                  ? `Geselecteerde game: ${selectedGameForScoring.title}`
                  : 'Selecteer hierboven (of via het dropdownmenu) een game om punten te uploaden.'
              }}
            </p>
          </div>

          <select v-model="scoringRoundId" class="gd-select game-select-inline">
            <option :value="null" disabled>Kies game...</option>
            <option v-for="r in rounds" :key="r.id" :value="r.id">
              {{ r.status === 'ACTIVE' ? '🟢' : '⚪' }} {{ r.title }}
            </option>
          </select>
        </div>

        <div v-if="!selectedGameForScoring" class="empty-inline">
          Geen game geselecteerd.
        </div>

        <div v-else-if="scoringTargetPlayers.length === 0" class="empty-inline">
          Geen spelers gevonden voor deze game.
        </div>

        <div v-else class="batch-points-list">
          <div v-for="p in scoringTargetPlayers" :key="p.id" class="batch-row">
            <div class="batch-player">
              <strong>{{ p.displayName }}</strong>
              <span class="muted-note mono">{{ p.points }} pt totaal</span>
            </div>

            <div class="batch-controls">
              <div class="quick-deltas">
                <button
                  v-for="d in [5, 10, 15, 25]"
                  :key="d"
                  type="button"
                  class="gd-btn gd-btn-sm"
                  @click="setQuickGamePoints(p.id, d)"
                >
                  +{{ d }}
                </button>
              </div>
              <input
                v-model.number="roundPointInputs[p.id]"
                type="number"
                class="gd-input mono pts-box"
                placeholder="0"
              />
              <input
                v-model="roundPointReasons[p.id]"
                type="text"
                class="gd-input note-box"
                placeholder="Uitleg (optioneel)"
              />
            </div>
          </div>

          <div class="form-footer">
            <button
              type="button"
              class="gd-btn gd-btn-primary"
              :disabled="savingBatchPoints"
              @click="submitBatchGamePoints"
            >
              {{ savingBatchPoints ? 'Uploaden...' : '⬆️ Game-punten Uploaden & Opslaan' }}
            </button>
          </div>
        </div>
      </section>

      <!-- Snelle Extra Punten & Undo -->
      <section class="gd-card gd-card-pad">
        <div class="panel-head">
          <div>
            <h3>Snelle Extra Punten &amp; Undo</h3>
            <p class="panel-sub">
              Geef los van een game direct bonus- of strafpunten met optionele uitleg.
            </p>
          </div>

          <button
            type="button"
            class="gd-btn gd-btn-sm gd-btn-amber"
            :disabled="busyUndo"
            @click="handleUndoLast()"
          >
            {{ busyUndo ? 'Bezig...' : '↩️ Undo Laatste' }}
          </button>
        </div>

        <div class="extra-points-form">
          <div class="gd-field">
            <label class="gd-label" for="extra-player">Speler</label>
            <select id="extra-player" v-model="extraPlayerId" class="gd-select">
              <option v-for="p in nonHostPlayers" :key="p.id" :value="p.id">
                {{ p.displayName }} ({{ p.points }} pt)
              </option>
            </select>
          </div>

          <div class="gd-field">
            <label class="gd-label" for="extra-reason">Optionele uitleg</label>
            <input
              id="extra-reason"
              v-model="extraReason"
              type="text"
              class="gd-input"
              placeholder="Bijv. Beste mop in Discord"
            />
          </div>

          <div class="quick-deltas">
            <button
              v-for="d in QUICK_POINTS_DELTAS"
              :key="d"
              type="button"
              class="gd-btn gd-btn-sm"
              :class="d > 0 ? 'gd-btn-lime' : 'gd-btn-amber'"
              :disabled="!extraPlayerId || busyExtra"
              @click="submitExtraPoints(d)"
            >
              {{ formatSignedPoints(d) }}
            </button>
          </div>

          <div class="custom-extra-row">
            <input
              v-model.number="extraDelta"
              type="number"
              class="gd-input mono"
              aria-label="Aantal extra punten"
            />
            <button
              type="button"
              class="gd-btn gd-btn-primary"
              :disabled="!extraPlayerId || extraDelta === 0 || busyExtra"
              @click="submitExtraPoints(extraDelta)"
            >
              Geef Punten
            </button>
          </div>
        </div>

        <div v-if="recentPointActivities.length > 0" class="recent-undo-list">
          <span class="gd-label">Recente boekingen</span>
          <div v-for="act in recentPointActivities" :key="act.id" class="undo-row">
            <div class="undo-copy">
              <strong>{{ act.playerName }}</strong>
              <span class="mono">{{ formatSignedPoints(act.deltaPoints) }} pt</span>
              <span class="muted-note">{{ act.message }} • {{ formatRelativeTime(act.createdAt) }}</span>
            </div>
            <button
              type="button"
              class="gd-btn gd-btn-sm"
              :disabled="busyUndo"
              @click="handleUndoLast(act.id)"
            >
              Undo
            </button>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.live-games-layout {
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

.top-workspace {
  display: grid;
  grid-template-columns: 1fr;
  gap: 1.15rem;
  align-items: start;
}

.top-workspace.has-sidepanel {
  grid-template-columns: minmax(0, 1.55fr) 360px;
}

@media (max-width: 1080px) {
  .top-workspace.has-sidepanel {
    grid-template-columns: 1fr;
  }
}

.panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-bottom: 0.85rem;
}

.panel-sub {
  font-size: 0.85rem;
  color: var(--text-secondary);
  margin-top: 0.2rem;
}

.head-actions {
  display: flex;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.game-form {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.form-row-2 {
  display: grid;
  grid-template-columns: 1.6fr 1fr;
  gap: 0.75rem;
}

.form-row-2-compact {
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: 0.75rem;
}

.form-row-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.75rem;
}

@media (max-width: 760px) {
  .form-row-2,
  .form-row-2-compact,
  .form-row-3 {
    grid-template-columns: 1fr;
  }
}

.players-select-box {
  padding: 0.85rem;
  border-radius: var(--radius-md);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.players-select-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.select-btns {
  display: flex;
  gap: 0.35rem;
}

.player-checks {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.player-check-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.38rem 0.72rem;
  border-radius: 999px;
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
}

.player-check-chip.is-checked {
  background: var(--badge-emerald-bg);
  border-color: var(--accent-primary);
  color: var(--badge-emerald-text);
}

.form-footer {
  display: flex;
  justify-content: flex-end;
  gap: 0.6rem;
  flex-wrap: wrap;
}

/* Sidepanel */
.sidepanel-card {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  max-height: 760px;
  overflow-y: auto;
}

.sidepanel-list {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  margin-top: 0.4rem;
}

.sidepanel-item {
  padding: 0.8rem;
  border-radius: var(--radius-md);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.sidepanel-item-head {
  display: flex;
  justify-content: space-between;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.tpl-desc {
  font-size: 0.82rem;
  color: var(--text-secondary);
}

.empty-inline {
  padding: 1rem;
  border-radius: var(--radius-md);
  border: 1px dashed var(--border-subtle);
  color: var(--text-secondary);
  font-size: 0.9rem;
}

.active-rounds-list {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.active-round-card {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.95rem 1.05rem;
  border-radius: var(--radius-md);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  cursor: pointer;
  flex-wrap: wrap;
}

.active-round-card.is-active {
  border-color: var(--border-mint);
}

.active-round-card.is-selected {
  background: var(--bg-elevated);
  border-color: var(--accent-primary);
  box-shadow: 0 0 0 2px rgba(16, 185, 129, 0.22);
}

.round-main {
  flex: 1 1 320px;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.round-badges {
  display: flex;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.round-desc {
  font-size: 0.88rem;
  color: var(--text-secondary);
}

.round-links-meta {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
  font-size: 0.83rem;
}

.text-link {
  color: var(--accent-primary);
  font-weight: 700;
  text-decoration: underline;
}

.muted-note {
  font-size: 0.8rem;
  color: var(--text-secondary);
}

.round-btns {
  display: flex;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.bottom-panels {
  display: grid;
  grid-template-columns: 1.3fr 1fr;
  gap: 1.15rem;
  align-items: start;
}

@media (max-width: 980px) {
  .bottom-panels {
    grid-template-columns: 1fr;
  }
}

.game-select-inline {
  max-width: 260px;
}

.batch-points-list {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.batch-row {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.7rem 0.85rem;
  border-radius: var(--radius-md);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
}

.batch-player {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.batch-controls {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.quick-deltas {
  display: flex;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.pts-box {
  width: 84px;
}

.note-box {
  flex: 1 1 160px;
}

.extra-points-form {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.custom-extra-row {
  display: flex;
  gap: 0.55rem;
}

.custom-extra-row .gd-input {
  max-width: 130px;
}

.recent-undo-list {
  margin-top: 1rem;
  padding-top: 0.85rem;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.undo-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.5rem 0.7rem;
  border-radius: var(--radius-sm);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
}

.undo-copy {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  font-size: 0.84rem;
}
</style>
