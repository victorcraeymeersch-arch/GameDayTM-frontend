<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ROUND_CATEGORIES, getRoundCategoryConfig } from '@/config/gameModules'
import { getReadableApiError } from '@/services/apiClient'
import {
  createGameTemplate,
  deleteGameTemplate,
  updateGameTemplate,
} from '@/services/hostApi'
import type {
  ActivityItem,
  GameTemplate,
  HostPlayerRecord,
  Round,
  UpsertTemplatePayload,
} from '@/types/gameday'
import {
  formatDurationReadable,
  formatSignedPoints,
} from '@/utils/formatters'

const props = defineProps<{
  players: HostPlayerRecord[]
  rounds: Round[]
  templates: GameTemplate[]
  activities: ActivityItem[]
}>()

const emit = defineEmits<{
  updated: [message: string]
  error: [message: string]
  templatesChanged: []
  reuseInPart1: [
    payload: {
      title?: string
      category?: string
      description?: string
      rules?: string
      gameUrl?: string
      pointsDistribution?: string
      participantIds?: string[]
    },
  ]
}>()

const nonHostPlayers = computed(() => props.players.filter((p) => p.role !== 'HOST'))
const finishedRounds = computed(() =>
  [...props.rounds]
    .filter((r) => r.status === 'FINISHED')
    .sort((a, b) => {
      const tA = new Date(a.endedAt ?? a.updatedAt ?? a.createdAt ?? 0).getTime() || 0
      const tB = new Date(b.endedAt ?? b.updatedAt ?? b.createdAt ?? 0).getTime() || 0
      return tB - tA
    }),
)

/* ===== Game-Templates Studio ===== */
const editingTemplateId = ref<string | null>(null)
const savingTpl = ref(false)
const deletingTplId = ref<string | null>(null)

const tplForm = reactive({
  title: '',
  category: 'PARTY',
  customCategory: '',
  description: '',
  rules: '',
  gameUrl: '',
  pointsDistribution: '',
  suggestedPlayers: 4,
})

function resetTplForm() {
  editingTemplateId.value = null
  tplForm.title = ''
  tplForm.category = 'PARTY'
  tplForm.customCategory = ''
  tplForm.description = ''
  tplForm.rules = ''
  tplForm.gameUrl = ''
  tplForm.pointsDistribution = ''
  tplForm.suggestedPlayers = 4
}

function editTemplate(tpl: GameTemplate) {
  editingTemplateId.value = tpl.id
  tplForm.title = tpl.title
  const known = ROUND_CATEGORIES.some((c) => c.value === tpl.category)
  tplForm.category = known ? tpl.category : 'CUSTOM'
  tplForm.customCategory = known ? '' : tpl.category
  tplForm.description = tpl.description
  tplForm.rules = tpl.rules ?? ''
  tplForm.gameUrl = tpl.gameUrl ?? ''
  tplForm.pointsDistribution = tpl.pointsDistribution ?? ''
  tplForm.suggestedPlayers = tpl.suggestedPlayers ?? 4
}

async function handleSaveTemplate() {
  if (!tplForm.title.trim() || savingTpl.value) return
  savingTpl.value = true

  const category =
    tplForm.category === 'CUSTOM'
      ? tplForm.customCategory.trim().toUpperCase() || 'EXTERNAL'
      : tplForm.category

  const payload: UpsertTemplatePayload = {
    title: tplForm.title.trim(),
    category,
    description: tplForm.description.trim(),
    rules: tplForm.rules.trim() || null,
    gameUrl: tplForm.gameUrl.trim() || null,
    pointsDistribution: tplForm.pointsDistribution.trim() || null,
    suggestedPlayers: tplForm.suggestedPlayers || 4,
  }

  try {
    if (editingTemplateId.value) {
      await updateGameTemplate(editingTemplateId.value, payload)
      emit('templatesChanged')
      emit('updated', 'Template bijgewerkt!')
    } else {
      await createGameTemplate(payload)
      emit('templatesChanged')
      emit('updated', 'Nieuwe game-template toegevoegd aan database!')
    }
    resetTplForm()
  } catch (err) {
    emit('error', getReadableApiError(err, 'Opslaan van template mislukt.'))
  } finally {
    savingTpl.value = false
  }
}

async function handleDeleteTemplate(id: string) {
  if (deletingTplId.value) return
  deletingTplId.value = id
  try {
    await deleteGameTemplate(id)
    emit('templatesChanged')
    if (editingTemplateId.value === id) resetTplForm()
    emit('updated', 'Template verwijderd uit database.')
  } catch (err) {
    emit('error', getReadableApiError(err, 'Verwijderen van template mislukt.'))
  } finally {
    deletingTplId.value = null
  }
}

/* ===== Slimme Random Game- & Speler-Kiezer ===== */
interface PickedPlayerDetail {
  player: HostPlayerRecord
  recentCount: number
  playedLastRound: boolean
}

const themaModus = ref(false)
const pickPlayerCount = ref(4)
const pickedTemplate = ref<GameTemplate | null>(null)
const pickedPlayers = ref<HostPlayerRecord[]>([])
const pickedPlayerDetails = ref<PickedPlayerDetail[]>([])
const gamePickReason = ref<string | null>(null)
const playerPickSummary = ref<string | null>(null)

watch(
  nonHostPlayers,
  (list) => {
    if (list.length > 0 && pickPlayerCount.value > list.length) {
      pickPlayerCount.value = Math.min(4, list.length)
    }
  },
  { immediate: true },
)

function getSortedRoundsNewestFirst(): Round[] {
  return [...props.rounds].sort((a, b) => {
    const tA = new Date(a.startedAt ?? a.createdAt ?? 0).getTime() || 0
    const tB = new Date(b.startedAt ?? b.createdAt ?? 0).getTime() || 0
    return tB - tA
  })
}

function pickSmartRandomGame() {
  if (props.templates.length === 0) {
    gamePickReason.value = 'Geen game-templates beschikbaar om uit te kiezen.'
    return
  }

  const recentRounds = getSortedRoundsNewestFirst().slice(0, 3)
  const lastRound = recentRounds[0] ?? null
  const lastTitle = lastRound?.title.toLowerCase() ?? ''
  const lastCats = [...new Set(recentRounds.slice(0, 2).map((r) => r.category))]

  let pool = [...props.templates]
  let reason = ''

  if (themaModus.value) {
    const notSamePick = pool.filter((t) => t.id !== pickedTemplate.value?.id)
    if (notSamePick.length > 0) pool = notSamePick
    reason = `Thema-modus actief: willekeurig gekozen uit ${props.templates.length} templates (herhaling van recente categorieën toegestaan).`
  } else {
    const freshPool = pool.filter(
      (t) =>
        t.title.toLowerCase() !== lastTitle &&
        !lastCats.includes(t.category) &&
        t.id !== pickedTemplate.value?.id,
    )
    if (freshPool.length > 0) {
      pool = freshPool
      reason = lastRound
        ? `Gekozen om variatie te houden: niet gelijk aan "${lastRound.title}" en vermijdt recente categorie(ën) (${lastCats.join(', ')}).`
        : `Willekeurig gekozen uit ${freshPool.length} beschikbare templates.`
    } else {
      const notExactSame = pool.filter(
        (t) => t.title.toLowerCase() !== lastTitle && t.id !== pickedTemplate.value?.id,
      )
      if (notExactSame.length > 0) {
        pool = notExactSame
        reason = lastRound
          ? `Alle categorieën kwamen recent aan bod; gekozen zonder directe herhaling van "${lastRound.title}".`
          : 'Gekozen uit beschikbare templates.'
      } else {
        reason = 'Beperkt aantal templates: gekozen uit volledige lijst.'
      }
    }
  }

  const chosen = pool[Math.floor(Math.random() * pool.length)] ?? null
  pickedTemplate.value = chosen
  gamePickReason.value = chosen ? reason : null
}

function applySuggestedCount() {
  if (!pickedTemplate.value?.suggestedPlayers || nonHostPlayers.value.length === 0) return
  pickPlayerCount.value = Math.max(
    1,
    Math.min(pickedTemplate.value.suggestedPlayers, nonHostPlayers.value.length),
  )
}

function pickSmartRandomPlayers() {
  const pool = [...nonHostPlayers.value]
  if (pool.length === 0) {
    pickedPlayers.value = []
    pickedPlayerDetails.value = []
    playerPickSummary.value = 'Geen spelers (exclusief host) beschikbaar in Deel 3.'
    return
  }

  const requested = Number(pickPlayerCount.value) || 1
  const targetCount = Math.max(1, Math.min(requested, pool.length))
  pickPlayerCount.value = targetCount

  const recentRounds = getSortedRoundsNewestFirst().slice(0, 6)
  const latestRound = recentRounds[0] ?? null
  const lastRoundIds = new Set<string>(
    latestRound?.participantIds ?? latestRound?.participants?.map((p) => p.id) ?? [],
  )

  const playCounts = new Map<string, number>()
  for (const r of recentRounds) {
    const ids = r.participantIds ?? r.participants?.map((p) => p.id) ?? []
    for (const id of ids) {
      playCounts.set(id, (playCounts.get(id) ?? 0) + 1)
    }
  }

  // Sorteer op minste recente beurten + niet in vorige ronde + lichte jitter voor eerlijke variatie
  const scored = pool.map((p) => {
    const baseCount = playCounts.get(p.id) ?? 0
    const playedLast = lastRoundIds.has(p.id)
    const playedLastPenalty = playedLast ? 0.85 : 0
    const jitter = Math.random() * 0.75
    return {
      player: p,
      recentCount: baseCount,
      playedLastRound: playedLast,
      weight: baseCount + playedLastPenalty + jitter,
    }
  })

  scored.sort((a, b) => a.weight - b.weight)
  const chosen = scored.slice(0, targetCount)

  pickedPlayers.value = chosen.map((s) => s.player)
  pickedPlayerDetails.value = chosen.map((s) => ({
    player: s.player,
    recentCount: s.recentCount,
    playedLastRound: s.playedLastRound,
  }))

  const skippedLastRound = chosen.filter((c) => !c.playedLastRound).length
  if (recentRounds.length === 0) {
    playerPickSummary.value = `${chosen.length} van ${pool.length} spelers eerlijk willekeurig gekozen (host uitgesloten).`
  } else {
    playerPickSummary.value =
      `${chosen.length} van ${pool.length} spelers gekozen op basis van minste beurten in de laatste ${recentRounds.length} ronde(s) ` +
      `(${skippedLastRound} niet actief in de vorige ronde "${latestRound?.title ?? 'vorige'}", host uitgesloten).`
  }
}

function runBothRandomizers() {
  pickSmartRandomGame()
  pickSmartRandomPlayers()
}

function applyRandomSelectionToPart1() {
  emit('reuseInPart1', {
    title: pickedTemplate.value?.title,
    category: pickedTemplate.value?.category,
    description: pickedTemplate.value?.description,
    rules: pickedTemplate.value?.rules ?? undefined,
    gameUrl: pickedTemplate.value?.gameUrl ?? undefined,
    pointsDistribution: pickedTemplate.value?.pointsDistribution ?? undefined,
    participantIds: pickedPlayers.value.map((p) => p.id),
  })
}

/* ===== Voorbije Games Overzicht & Details ===== */
const selectedPastRoundId = ref<string | null>(null)

watch(
  finishedRounds,
  (list) => {
    if (list.length > 0 && !selectedPastRoundId.value) {
      selectedPastRoundId.value = list[0]?.id ?? null
    }
  },
  { immediate: true },
)

const selectedPastRound = computed(
  () => finishedRounds.value.find((r) => r.id === selectedPastRoundId.value) ?? null,
)

interface PastRoundPlayerStat {
  userId: string
  displayName: string
  points: number
  isMvp: boolean
}

function getPastRoundStats(round: Round): PastRoundPlayerStat[] {
  if (Array.isArray(round.playerScores) && round.playerScores.length > 0) {
    const sorted = [...round.playerScores].sort((a, b) => b.points - a.points)
    const topPts = sorted[0]?.points ?? 0
    return sorted.map((s) => ({
      userId: s.userId,
      displayName: s.displayName,
      points: s.points,
      isMvp:
        round.mvpUserId === s.userId || (topPts > 0 && s.points === topPts),
    }))
  }

  // Fallback uit activities + participants
  const map = new Map<string, PastRoundPlayerStat>()
  for (const p of round.participants ?? []) {
    map.set(p.id, {
      userId: p.id,
      displayName: p.displayName,
      points: Number(p.pointsAwarded ?? 0),
      isMvp: false,
    })
  }
  for (const act of props.activities) {
    if (
      act.playerId &&
      !act.undone &&
      typeof act.deltaPoints === 'number' &&
      (act.roundId === round.id || act.roundTitle === round.title)
    ) {
      const existing = map.get(act.playerId) ?? {
        userId: act.playerId,
        displayName: act.playerName || 'Speler',
        points: 0,
        isMvp: false,
      }
      existing.points += act.deltaPoints
      map.set(act.playerId, existing)
    }
  }

  const list = Array.from(map.values()).sort((a, b) => b.points - a.points)
  const top = list[0]?.points ?? 0
  return list.map((item) => ({
    ...item,
    isMvp: round.mvpUserId === item.userId || (top > 0 && item.points === top),
  }))
}

function reusePastRound(round: Round) {
  emit('reuseInPart1', {
    title: round.title,
    category: round.category,
    description: round.description,
    rules: round.rules ?? round.instructions ?? undefined,
    gameUrl: round.gameUrl ?? round.externalUrl ?? undefined,
    pointsDistribution: round.pointsDistribution ?? undefined,
    participantIds: [], // Altijd met verse nieuwe spelers & zonder oude roomcode!
  })
}
</script>

<template>
  <div class="archive-layout">
    <!-- Slimme Randomizer (Game + Spelers) -->
    <section class="gd-card gd-card-pad gd-card-glow">
      <div class="panel-head">
        <div>
          <span class="gd-badge gd-badge-lime">Slimme Kiezer</span>
          <h3>Random Game &amp; Speler Selectie</h3>
          <p class="panel-sub">
            Voorkomt herhaling (geen 3x dezelfde game/categorie na elkaar) en kiest vrienden eerlijk en zonder de host.
          </p>
        </div>

        <label class="thema-toggle">
          <input v-model="themaModus" type="checkbox" />
          <span>Thema-modus (herhaling toestaan)</span>
        </label>
      </div>

      <div class="randomizer-grid">
        <!-- Game Kiezer -->
        <div class="random-box">
          <div class="random-head">
            <h4>1. Slimme Game-Kiezer</h4>
            <button type="button" class="gd-btn gd-btn-sm gd-btn-primary" @click="pickSmartRandomGame">
              🎲 Kies Game
            </button>
          </div>

          <div v-if="pickedTemplate" class="picked-card">
            <div class="picked-top-row">
              <span class="gd-badge" :class="getRoundCategoryConfig(pickedTemplate.category).badgeClass">
                {{ pickedTemplate.category }}
              </span>
              <button
                v-if="pickedTemplate.suggestedPlayers && pickedTemplate.suggestedPlayers !== pickPlayerCount"
                type="button"
                class="gd-btn gd-btn-sm gd-btn-ghost"
                @click="applySuggestedCount"
              >
                Aanbevolen: {{ pickedTemplate.suggestedPlayers }} spelers (overzetten)
              </button>
            </div>
            <strong>{{ pickedTemplate.title }}</strong>
            <p class="muted-note">{{ pickedTemplate.description }}</p>
            <p v-if="gamePickReason" class="pick-reason">{{ gamePickReason }}</p>
          </div>
          <div v-else class="empty-inline">
            {{ gamePickReason || 'Klik op "Kies Game" om slim een game uit de templates te trekken.' }}
          </div>
        </div>

        <!-- Speler Kiezer -->
        <div class="random-box">
          <div class="random-head">
            <h4>2. Slimme Speler-Kiezer (Host telt niet mee)</h4>
            <div class="count-controls">
              <label class="gd-label" for="rand-count">Aantal vrienden:</label>
              <input
                id="rand-count"
                v-model.number="pickPlayerCount"
                type="number"
                min="1"
                :max="Math.max(1, nonHostPlayers.length)"
                class="gd-input mono count-input"
              />
              <button
                type="button"
                class="gd-btn gd-btn-sm gd-btn-lime"
                :disabled="nonHostPlayers.length === 0"
                @click="pickSmartRandomPlayers"
              >
                👥 Kies Spelers
              </button>
            </div>
          </div>

          <div v-if="pickedPlayerDetails.length > 0" class="picked-players-wrap">
            <div class="picked-players">
              <span
                v-for="item in pickedPlayerDetails"
                :key="item.player.id"
                class="gd-badge gd-badge-emerald"
              >
                {{ item.player.displayName }}
                <small class="pick-meta">
                  ({{ item.recentCount }}× recent{{ item.playedLastRound ? ' • ook vorige' : '' }})
                </small>
              </span>
            </div>
            <p v-if="playerPickSummary" class="pick-reason">{{ playerPickSummary }}</p>
          </div>
          <div v-else class="empty-inline">
            {{ playerPickSummary || 'Kies het aantal spelers en klik op "Kies Spelers".' }}
          </div>
        </div>
      </div>

      <div class="randomizer-footer">
        <button type="button" class="gd-btn" @click="runBothRandomizers">
          🎲 Kies Beiden Tegelijk
        </button>
        <button
          type="button"
          class="gd-btn gd-btn-primary"
          :disabled="!pickedTemplate && pickedPlayers.length === 0"
          @click="applyRandomSelectionToPart1"
        >
          🚀 Zet in "Nieuwe Game Starten" (Deel 1)
        </button>
      </div>
    </section>

    <!-- Templates Studio + Voorbije Games -->
    <div class="studio-archive-grid">
      <!-- Game Templates Studio -->
      <section class="gd-card gd-card-pad">
        <div class="panel-head">
          <div>
            <h3>Game-Templates Studio ({{ templates.length }})</h3>
            <p class="panel-sub">
              Beheer de voorgemaakte games voor de sidepanel-database in Deel 1.
            </p>
          </div>
          <button v-if="editingTemplateId" type="button" class="gd-btn gd-btn-sm" @click="resetTplForm">
            Nieuwe Template
          </button>
        </div>

        <form class="tpl-form" @submit.prevent="handleSaveTemplate">
          <div class="tpl-row-2">
            <div class="gd-field">
              <label class="gd-label" for="tpl-title">Titel *</label>
              <input
                id="tpl-title"
                v-model="tplForm.title"
                type="text"
                class="gd-input"
                autocomplete="off"
                placeholder="Bijv. Mario Kart Toernooi"
                required
              />
            </div>

            <div class="gd-field">
              <label class="gd-label" for="tpl-cat">Categorie</label>
              <select id="tpl-cat" v-model="tplForm.category" class="gd-select">
                <option v-for="c in ROUND_CATEGORIES" :key="c.value" :value="c.value">
                  {{ c.label }}
                </option>
                <option value="CUSTOM">+ Custom...</option>
              </select>
            </div>
          </div>

          <div v-if="tplForm.category === 'CUSTOM'" class="gd-field">
            <label class="gd-label" for="tpl-custom-cat">Custom Categorie</label>
            <input
              id="tpl-custom-cat"
              v-model="tplForm.customCategory"
              type="text"
              class="gd-input"
              autocomplete="off"
            />
          </div>

          <div class="tpl-row-2">
            <div class="gd-field">
              <label class="gd-label" for="tpl-url">Standaard Game-link</label>
              <input
                id="tpl-url"
                v-model="tplForm.gameUrl"
                type="url"
                class="gd-input"
                autocomplete="url"
                placeholder="https://..."
              />
            </div>
            <div class="gd-field">
              <label class="gd-label" for="tpl-players">Aanbevolen spelers</label>
              <input
                id="tpl-players"
                v-model.number="tplForm.suggestedPlayers"
                type="number"
                min="1"
                class="gd-input mono"
              />
            </div>
          </div>

          <div class="gd-field">
            <label class="gd-label" for="tpl-desc">Uitleg</label>
            <textarea id="tpl-desc" v-model="tplForm.description" class="gd-textarea" rows="2" />
          </div>

          <div class="gd-field">
            <label class="gd-label" for="tpl-rules">Spelregels &amp; Puntenverdeling</label>
            <input
              id="tpl-rules"
              v-model="tplForm.rules"
              type="text"
              class="gd-input"
              autocomplete="off"
              placeholder="Korte regels of puntentip"
            />
          </div>

          <div class="form-footer">
            <button type="submit" class="gd-btn gd-btn-primary" :disabled="savingTpl || !tplForm.title.trim()">
              {{ savingTpl ? 'Opslaan...' : editingTemplateId ? 'Template Opslaan' : 'Template Toevoegen' }}
            </button>
          </div>
        </form>

        <div class="tpl-list">
          <div v-for="tpl in templates" :key="tpl.id" class="tpl-list-item">
            <div class="tpl-info">
              <span class="gd-badge" :class="getRoundCategoryConfig(tpl.category).badgeClass">
                {{ tpl.category }}
              </span>
              <strong>{{ tpl.title }}</strong>
            </div>
            <div class="tpl-actions">
              <button type="button" class="gd-btn gd-btn-sm" @click="editTemplate(tpl)">Bewerk</button>
              <button
                type="button"
                class="gd-btn gd-btn-sm gd-btn-danger"
                :disabled="deletingTplId === tpl.id"
                @click="handleDeleteTemplate(tpl.id)"
              >
                ✕
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- Voorbije Games Archief -->
      <section class="gd-card gd-card-pad">
        <div class="panel-head">
          <div>
            <h3>Voorbije Games ({{ finishedRounds.length }})</h3>
            <p class="panel-sub">
              Klik op een afgeronde game voor duur, spelersstatistieken en om hem te hergebruiken.
            </p>
          </div>
        </div>

        <div v-if="finishedRounds.length === 0" class="empty-inline">
          Nog geen afgeronde games. Rond een lopende game af in Deel 1 om hem hier te bekijken.
        </div>

        <div v-else class="past-rounds-wrap">
          <div class="past-list">
            <button
              v-for="r in finishedRounds"
              :key="r.id"
              type="button"
              class="past-item"
              :class="{ 'is-selected': selectedPastRoundId === r.id }"
              @click="selectedPastRoundId = r.id"
            >
              <div class="past-item-top">
                <span class="gd-badge" :class="getRoundCategoryConfig(r.category).badgeClass">
                  {{ r.category }}
                </span>
                <span class="mono muted-note">{{ formatDurationReadable(r.durationSeconds) }}</span>
              </div>
              <strong>{{ r.title }}</strong>
            </button>
          </div>

          <div v-if="selectedPastRound" class="past-detail-box">
            <div class="past-detail-head">
              <div>
                <h4>{{ selectedPastRound.title }}</h4>
                <span class="muted-note">
                  Duur: {{ formatDurationReadable(selectedPastRound.durationSeconds) }}
                  <template v-if="selectedPastRound.mvpDisplayName">
                    • 🏆 MVP: {{ selectedPastRound.mvpDisplayName }}
                  </template>
                </span>
              </div>
              <button
                type="button"
                class="gd-btn gd-btn-sm gd-btn-primary"
                @click="reusePastRound(selectedPastRound)"
              >
                ♻️ Hergebruik voor Nieuwe Ronde
              </button>
            </div>

            <p v-if="selectedPastRound.description" class="muted-note">
              {{ selectedPastRound.description }}
            </p>

            <div class="stats-list">
              <div
                v-for="stat in getPastRoundStats(selectedPastRound)"
                :key="stat.userId"
                class="stat-row"
              >
                <div class="stat-left">
                  <strong>{{ stat.displayName }}</strong>
                  <span v-if="stat.isMvp" class="gd-badge gd-badge-amber">MVP</span>
                </div>
                <span class="mono stat-pts">{{ formatSignedPoints(stat.points) }} pt</span>
              </div>

              <div v-if="getPastRoundStats(selectedPastRound).length === 0" class="muted-note">
                Geen individuele spelerstatistieken vastgelegd voor deze ronde.
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.archive-layout {
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

.panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-bottom: 0.9rem;
}

.panel-sub {
  font-size: 0.85rem;
  color: var(--text-secondary);
  margin-top: 0.2rem;
}

.thema-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.45rem 0.8rem;
  border-radius: 999px;
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
}

.randomizer-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1rem;
}

@media (max-width: 820px) {
  .randomizer-grid {
    grid-template-columns: 1fr;
  }
}

.random-box {
  padding: 0.9rem;
  border-radius: var(--radius-md);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.random-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.count-controls {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.count-input {
  width: 68px;
}

.picked-card {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  align-items: flex-start;
}

.picked-top-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
  width: 100%;
  flex-wrap: wrap;
}

.picked-players-wrap {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.picked-players {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.pick-meta {
  font-weight: 500;
  opacity: 0.85;
  text-transform: none;
  letter-spacing: 0;
}

.pick-reason {
  font-size: 0.8rem;
  color: var(--text-secondary);
  padding: 0.4rem 0.6rem;
  border-radius: var(--radius-sm);
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
  width: 100%;
}

.randomizer-footer {
  display: flex;
  justify-content: flex-end;
  gap: 0.6rem;
  flex-wrap: wrap;
  margin-top: 0.9rem;
}

.studio-archive-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1.15rem;
  align-items: start;
}

@media (max-width: 980px) {
  .studio-archive-grid {
    grid-template-columns: 1fr;
  }
}

.tpl-form {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.tpl-row-2 {
  display: grid;
  grid-template-columns: 1.5fr 1fr;
  gap: 0.65rem;
}

@media (max-width: 640px) {
  .tpl-row-2 {
    grid-template-columns: 1fr;
  }
}

.form-footer {
  display: flex;
  justify-content: flex-end;
}

.tpl-list {
  margin-top: 1rem;
  padding-top: 0.85rem;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  max-height: 300px;
  overflow-y: auto;
}

.tpl-list-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.55rem 0.7rem;
  border-radius: var(--radius-sm);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
}

.tpl-info {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.tpl-actions {
  display: flex;
  gap: 0.35rem;
}

.empty-inline {
  padding: 1rem;
  border-radius: var(--radius-md);
  border: 1px dashed var(--border-subtle);
  color: var(--text-secondary);
  font-size: 0.88rem;
}

.muted-note {
  font-size: 0.82rem;
  color: var(--text-secondary);
}

.past-rounds-wrap {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.past-list {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  max-height: 260px;
  overflow-y: auto;
}

.past-item {
  padding: 0.68rem 0.85rem;
  border-radius: var(--radius-sm);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.past-item.is-selected {
  background: var(--bg-elevated);
  border-color: var(--accent-primary);
}

.past-item-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
}

.past-detail-box {
  padding: 0.9rem;
  border-radius: var(--radius-md);
  background: var(--bg-elevated);
  border: 1px solid var(--border-mint);
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.past-detail-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.stats-list {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.stat-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.45rem 0.65rem;
  border-radius: var(--radius-sm);
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
}

.stat-left {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.stat-pts {
  font-weight: 800;
  color: var(--accent-primary);
}
</style>
