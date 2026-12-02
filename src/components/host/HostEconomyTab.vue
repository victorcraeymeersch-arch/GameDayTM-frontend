<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import {
  POWERUP_PRESETS,
  QUICK_POINTS_DELTAS,
  RANKING_POINTS_PRESETS,
  type PowerupPresetConfig,
} from '@/config/gameModules'
import { getReadableApiError } from '@/services/apiClient'
import {
  adjustPlayerPoints,
  sendPowerupOrSabotage,
  undoHostActivity,
} from '@/services/hostApi'
import type { ActivityItem, HostPlayerRecord, Round } from '@/types/gameday'
import { formatRelativeTime, formatSignedPoints } from '@/utils/formatters'

const props = defineProps<{
  players: HostPlayerRecord[]
  rounds?: Round[]
  activities?: ActivityItem[]
}>()

const emit = defineEmits<{
  updated: [message: string]
  error: [message: string]
}>()

const selectedUserId = ref<string>('')

const selectablePlayers = computed(() =>
  props.players.filter((p) => p.role !== 'HOST'),
)

const activeRound = computed(
  () => props.rounds?.find((r) => r.status === 'ACTIVE') ?? null,
)

const recentUndoableActivities = computed(() =>
  (props.activities ?? [])
    .filter((item) => !item.undone && item.type !== 'UNDO' && item.type !== 'ROUND')
    .slice(0, 6),
)

watch(
  selectablePlayers,
  (list) => {
    if (list.length > 0 && !list.some((p) => p.id === selectedUserId.value)) {
      selectedUserId.value = list[0]?.id ?? ''
    }
  },
  { immediate: true },
)

const selectedPlayer = computed(
  () => selectablePlayers.value.find((p) => p.id === selectedUserId.value) ?? null,
)

// Punten state
const customPointsDelta = ref<number>(10)
const pointsReason = ref('')
const busyPoints = ref(false)

// Undo state
const busyUndoId = ref<string | null>(null)

// Snelle Ronde-Ranking Uitdeling (1e / 2e / 3e / 4e plaats)
const rankingSlots = reactive<string[]>(['', '', '', ''])
const rankingPoints = reactive<number[]>([...RANKING_POINTS_PRESETS])
const rankingReason = ref('')
const busyRanking = ref(false)

// Custom Powerup / Sabotage state
const isSabotage = ref(false)
const powerupName = ref('')
const powerupDescription = ref('')
const powerupPointsDelta = ref<number>(0)
const busyPowerup = ref(false)

// Generieke Snelle Actie (Vrije Twist voor 1 speler of alle spelers)
const quickActionTarget = ref<'SELECTED' | 'ALL'>('SELECTED')
const quickActionTitle = ref('')
const quickActionPoints = ref<number>(0)
const quickActionIsSabotage = ref(false)
const quickActionAttachBadge = ref(false)
const busyQuickAction = ref(false)

function applyPreset(preset: PowerupPresetConfig) {
  powerupName.value = preset.name
  isSabotage.value = preset.isSabotage
  powerupDescription.value = preset.description
  powerupPointsDelta.value = preset.pointsDelta
}

function applyQuickTwistTemplate(template: {
  title: string
  points: number
  target: 'SELECTED' | 'ALL'
  isSabotage: boolean
  attachBadge: boolean
}) {
  quickActionTitle.value = template.title
  quickActionPoints.value = template.points
  quickActionTarget.value = template.target
  quickActionIsSabotage.value = template.isSabotage
  quickActionAttachBadge.value = template.attachBadge
}

async function handleUndo(activityId?: string) {
  const key = activityId ?? '__LAST__'
  if (busyUndoId.value) return
  busyUndoId.value = key
  try {
    await undoHostActivity(activityId)
    emit(
      'updated',
      activityId
        ? 'Actie succesvol ongedaan gemaakt (rollback).'
        : 'Laatste host-actie succesvol ongedaan gemaakt!',
    )
  } catch (err) {
    emit('error', getReadableApiError(err, 'Ongedaan maken mislukt.'))
  } finally {
    busyUndoId.value = null
  }
}

async function handlePoints(delta: number) {
  if (!selectedPlayer.value || delta === 0 || busyPoints.value) return
  busyPoints.value = true
  try {
    const reason =
      pointsReason.value.trim() ||
      (delta > 0 ? `Host bonus (+${delta})` : `Host aftrek (${delta})`)

    await adjustPlayerPoints({
      userId: selectedPlayer.value.id,
      delta,
      reason,
      roundId: activeRound.value?.id,
    })
    pointsReason.value = ''
    emit(
      'updated',
      `${selectedPlayer.value.displayName}: ${delta > 0 ? '+' : ''}${delta} punten (${reason})`,
    )
  } catch (err) {
    emit('error', getReadableApiError(err, 'Punten aanpassen mislukt.'))
  } finally {
    busyPoints.value = false
  }
}

async function handleAwardRanking() {
  if (busyRanking.value) return
  const awards: Array<{ userId: string; place: number; pts: number }> = []
  const usedIds = new Set<string>()

  for (let i = 0; i < 4; i++) {
    const userId = rankingSlots[i]
    const pts = Number(rankingPoints[i] ?? 0)
    if (userId && pts !== 0 && !usedIds.has(userId)) {
      usedIds.add(userId)
      awards.push({ userId, place: i + 1, pts })
    }
  }

  if (awards.length === 0) {
    emit('error', 'Kies minstens één speler voor een ranking-plaats.')
    return
  }

  busyRanking.value = true
  const baseLabel = rankingReason.value.trim() || activeRound.value?.title || 'Ronde Uitslag'

  try {
    await Promise.all(
      awards.map((award) =>
        adjustPlayerPoints({
          userId: award.userId,
          delta: award.pts,
          reason: `${baseLabel} (${award.place}e plaats)`,
          roundId: activeRound.value?.id,
        }),
      ),
    )

    for (let i = 0; i < 4; i++) {
      rankingSlots[i] = ''
    }
    rankingReason.value = ''
    emit('updated', `Ronde-ranking uitgedeeld voor ${awards.length} spelers (${baseLabel})!`)
  } catch (err) {
    emit('error', getReadableApiError(err, 'Ranking uitdelen mislukt.'))
  } finally {
    busyRanking.value = false
  }
}

async function handleSendPowerup() {
  if (!selectedPlayer.value || !powerupName.value.trim() || busyPowerup.value) return
  busyPowerup.value = true
  try {
    await sendPowerupOrSabotage({
      userId: selectedPlayer.value.id,
      name: powerupName.value.trim(),
      description: powerupDescription.value.trim() || powerupName.value.trim(),
      isSabotage: isSabotage.value,
      pointsDelta: Number(powerupPointsDelta.value) || 0,
    })

    const sentName = powerupName.value.trim()
    const kind = isSabotage.value ? 'Sabotage' : 'Powerup'
    powerupName.value = ''
    powerupDescription.value = ''
    powerupPointsDelta.value = 0

    emit('updated', `${kind} "${sentName}" verstuurd naar ${selectedPlayer.value.displayName}!`)
  } catch (err) {
    emit('error', getReadableApiError(err, 'Powerup/sabotage versturen mislukt.'))
  } finally {
    busyPowerup.value = false
  }
}

async function handleRunQuickAction() {
  const title = quickActionTitle.value.trim()
  const pts = Number(quickActionPoints.value) || 0

  if (!title || busyQuickAction.value) return
  if (pts === 0 && !quickActionAttachBadge.value) {
    emit('error', 'Geef minstens een punten-delta of badge mee voor deze snelle actie.')
    return
  }

  const targets =
    quickActionTarget.value === 'ALL'
      ? selectablePlayers.value
      : selectedPlayer.value
        ? [selectedPlayer.value]
        : []

  if (targets.length === 0) {
    emit('error', 'Geen doelspeler(s) beschikbaar.')
    return
  }

  busyQuickAction.value = true
  try {
    await Promise.all(
      targets.map(async (player) => {
        if (quickActionAttachBadge.value) {
          await sendPowerupOrSabotage({
            userId: player.id,
            name: title,
            description: title,
            isSabotage: quickActionIsSabotage.value,
            pointsDelta: pts,
          })
          return
        }

        if (pts !== 0) {
          await adjustPlayerPoints({
            userId: player.id,
            delta: pts,
            reason: title,
            roundId: activeRound.value?.id,
          })
        }
      }),
    )

    const targetLabel =
      quickActionTarget.value === 'ALL'
        ? `alle ${targets.length} spelers`
        : targets[0]?.displayName || 'speler'

    quickActionTitle.value = ''
    quickActionPoints.value = 0

    emit('updated', `Snelle actie "${title}" uitgevoerd voor ${targetLabel}!`)
  } catch (err) {
    emit('error', getReadableApiError(err, 'Snelle actie uitvoeren mislukt.'))
  } finally {
    busyQuickAction.value = false
  }
}
</script>

<template>
  <div class="economy-layout">
    <!-- Speler selector -->
    <section class="gd-card gd-card-pad">
      <div class="panel-head">
        <div>
          <h3>1. Kies Speler</h3>
          <p class="panel-sub">
            Klik op een speler om razendsnel punten of powerups/sabotages te sturen.
          </p>
        </div>
        <span v-if="activeRound" class="gd-badge gd-badge-emerald">
          Actieve ronde: {{ activeRound.title }}
        </span>
      </div>

      <div v-if="selectablePlayers.length === 0" class="empty-inline">
        Geen spelers gevonden. Maak eerst spelers aan in het tabblad "Spelers & Geheime Opdrachten".
      </div>

      <div v-else class="player-picker-grid">
        <button
          v-for="player in selectablePlayers"
          :key="player.id"
          type="button"
          class="player-chip"
          :class="{ 'is-selected': player.id === selectedUserId }"
          @click="selectedUserId = player.id"
        >
          <span class="chip-name">{{ player.displayName || player.username }}</span>
          <span class="chip-stats mono">
            <span class="stat-pts">{{ player.points }} ptn</span>
          </span>
        </button>
      </div>
    </section>

    <div class="actions-grid">
      <!-- Punten -->
      <section class="gd-card gd-card-pad action-card">
        <div class="action-head">
          <h3>Punten Toekennen</h3>
          <span v-if="selectedPlayer" class="gd-badge gd-badge-lime mono">
            {{ selectedPlayer.displayName }} ({{ selectedPlayer.points }} ptn)
          </span>
        </div>

        <div class="quick-row">
          <button
            v-for="delta in QUICK_POINTS_DELTAS"
            :key="delta"
            type="button"
            class="gd-btn mono"
            :class="delta > 0 ? 'gd-btn-lime' : 'gd-btn-danger'"
            :disabled="!selectedPlayer || busyPoints"
            @click="handlePoints(delta)"
          >
            {{ delta > 0 ? `+${delta}` : delta }}
          </button>
        </div>

        <div class="gd-field">
          <label class="gd-label" for="points-reason">Reden (optioneel)</label>
          <input
            id="points-reason"
            v-model="pointsReason"
            type="text"
            class="gd-input"
            placeholder="Bijv. Winnaar mini-game of bonuspunt"
          />
        </div>

        <div class="custom-row">
          <div class="gd-field custom-input">
            <label class="gd-label" for="custom-points">Custom punten-delta</label>
            <input
              id="custom-points"
              v-model.number="customPointsDelta"
              type="number"
              class="gd-input mono"
            />
          </div>
          <button
            type="button"
            class="gd-btn gd-btn-primary"
            :disabled="!selectedPlayer || !customPointsDelta || busyPoints"
            @click="handlePoints(Number(customPointsDelta))"
          >
            {{ busyPoints ? 'Bezig...' : 'Pas Punten Aan' }}
          </button>
        </div>
      </section>

      <!-- Snelle Ronde-Ranking Uitdeling (1e / 2e / 3e / 4e) -->
      <section class="gd-card gd-card-pad action-card">
        <div class="action-head">
          <div>
            <h3>Snelle Ronde-Ranking (1e t/m 4e)</h3>
            <p class="panel-sub">Ideaal voor externe games zoals Minecraft, Chess of Gartic Phone.</p>
          </div>
        </div>

        <div class="gd-field">
          <label class="gd-label" for="ranking-reason">Game / Ronde Label</label>
          <input
            id="ranking-reason"
            v-model="rankingReason"
            type="text"
            class="gd-input"
            :placeholder="activeRound ? activeRound.title : 'Bijv. Minecraft Parkour'"
          />
        </div>

        <div class="ranking-slots">
          <div v-for="idx in 4" :key="idx" class="ranking-slot-row">
            <span class="place-badge mono">{{ idx }}e</span>
            <select
              v-model="rankingSlots[idx - 1]"
              class="gd-select"
              :aria-label="`${idx}e plaats speler`"
            >
              <option value="">— Kies speler —</option>
              <option v-for="p in selectablePlayers" :key="p.id" :value="p.id">
                {{ p.displayName || p.username }}
              </option>
            </select>
            <input
              v-model.number="rankingPoints[idx - 1]"
              type="number"
              class="gd-input mono ranking-pts-input"
              :aria-label="`Punten voor ${idx}e plaats`"
            />
          </div>
        </div>

        <button
          type="button"
          class="gd-btn gd-btn-primary"
          :disabled="busyRanking || selectablePlayers.length === 0"
          @click="handleAwardRanking"
        >
          {{ busyRanking ? 'Uitdelen...' : 'Deel Ranking-Punten in 1 Klik Uit' }}
        </button>
      </section>
    </div>

    <!-- Generieke Snelle Actie / Vrije Twist -->
    <section class="gd-card gd-card-pad gd-card-glow">
      <div class="action-head">
        <div>
          <h3>Snelle Actie (Ter Plekke Twist Verzinnen)</h3>
          <p class="panel-sub">
            Voer direct een custom weekend-twist uit voor één speler of alle spelers tegelijk.
          </p>
        </div>

        <div class="target-switch">
          <button
            type="button"
            class="gd-btn gd-btn-sm"
            :class="quickActionTarget === 'SELECTED' ? 'gd-btn-primary' : ''"
            @click="quickActionTarget = 'SELECTED'"
          >
            Alleen {{ selectedPlayer?.displayName || 'Geselecteerde' }}
          </button>
          <button
            type="button"
            class="gd-btn gd-btn-sm"
            :class="quickActionTarget === 'ALL' ? 'gd-btn-lime' : ''"
            @click="quickActionTarget = 'ALL'"
          >
            Alle Spelers ({{ selectablePlayers.length }})
          </button>
        </div>
      </div>

      <div class="preset-row">
        <span class="gd-label">Snelle ideeën:</span>
        <button
          type="button"
          class="gd-btn gd-btn-sm gd-btn-lime"
          @click="
            applyQuickTwistTemplate({
              title: 'Overlevingsbonus Ronde (+10)',
              points: 10,
              target: 'ALL',
              isSabotage: false,
              attachBadge: false,
            })
          "
        >
          Iedereen +10 ptn
        </button>
        <button
          type="button"
          class="gd-btn gd-btn-sm gd-btn-lime"
          @click="
            applyQuickTwistTemplate({
              title: 'MVP Bonus (+20)',
              points: 20,
              target: 'SELECTED',
              isSabotage: false,
              attachBadge: true,
            })
          "
        >
          MVP +20 ptn
        </button>
        <button
          type="button"
          class="gd-btn gd-btn-sm gd-btn-danger"
          @click="
            applyQuickTwistTemplate({
              title: 'Chaos Strafpunten (-10)',
              points: -10,
              target: 'SELECTED',
              isSabotage: true,
              attachBadge: true,
            })
          "
        >
          Chaos Straf -10 ptn
        </button>
      </div>

      <form class="powerup-form" @submit.prevent="handleRunQuickAction">
        <div class="powerup-grid">
          <div class="gd-field">
            <label class="gd-label" for="qa-title">Actienaam / Feed-reden *</label>
            <input
              id="qa-title"
              v-model="quickActionTitle"
              type="text"
              class="gd-input"
              placeholder='Bijv. "Plot Twist: Banaan op het spoor"'
              required
            />
          </div>

          <div class="gd-field">
            <label class="gd-label" for="qa-pts">Punten delta</label>
            <input
              id="qa-pts"
              v-model.number="quickActionPoints"
              type="number"
              class="gd-input mono"
            />
          </div>
        </div>

        <div class="qa-options">
          <label class="inline-check">
            <input v-model="quickActionAttachBadge" type="checkbox" />
            <span>Ook tonen als Powerup/Sabotage badge</span>
          </label>

          <label v-if="quickActionAttachBadge" class="inline-check">
            <input v-model="quickActionIsSabotage" type="checkbox" />
            <span>Markeer als Sabotage (amber highlight)</span>
          </label>
        </div>

        <div class="form-footer">
          <button
            type="submit"
            class="gd-btn gd-btn-primary"
            :disabled="selectablePlayers.length === 0 || !quickActionTitle.trim() || busyQuickAction"
          >
            {{
              busyQuickAction
                ? 'Uitvoeren...'
                : quickActionTarget === 'ALL'
                  ? `Voer uit voor alle ${selectablePlayers.length} spelers`
                  : `Voer uit voor ${selectedPlayer?.displayName ?? 'speler'}`
            }}
          </button>
        </div>
      </form>
    </section>

    <!-- Custom Powerup / Sabotage -->
    <section class="gd-card gd-card-pad" :class="isSabotage ? 'gd-card-amber' : ''">
      <div class="action-head">
        <div>
          <h3>Custom Powerup / Sabotage Versturen</h3>
          <p class="panel-sub">
            Kies een preset of typ ter plekke je eigen custom powerup/sabotage.
          </p>
        </div>

        <label class="sabotage-toggle">
          <input v-model="isSabotage" type="checkbox" />
          <span class="toggle-pill" :class="isSabotage ? 'is-sabotage' : 'is-boost'">
            {{ isSabotage ? 'SABOTAGE AAN' : 'POWERUP BOOST' }}
          </span>
        </label>
      </div>

      <div class="preset-row">
        <span class="gd-label">Snelle presets:</span>
        <button
          v-for="preset in POWERUP_PRESETS"
          :key="preset.name"
          type="button"
          class="gd-btn gd-btn-sm"
          :class="preset.isSabotage ? 'gd-btn-amber' : 'gd-btn-lime'"
          @click="applyPreset(preset)"
        >
          {{ preset.name }}
        </button>
      </div>

      <form class="powerup-form" @submit.prevent="handleSendPowerup">
        <div class="powerup-grid">
          <div class="gd-field">
            <label class="gd-label" for="powerup-name">Naam powerup / sabotage *</label>
            <input
              id="powerup-name"
              v-model="powerupName"
              type="text"
              class="gd-input"
              placeholder='Bijv. "Dubbele Puntenkaart" of "Blindfold"'
              required
            />
          </div>

          <div class="gd-field">
            <label class="gd-label" for="powerup-pts">Optionele punten-delta</label>
            <input
              id="powerup-pts"
              v-model.number="powerupPointsDelta"
              type="number"
              class="gd-input mono"
            />
          </div>
        </div>

        <div class="gd-field">
          <label class="gd-label" for="powerup-desc">Omschrijving</label>
          <input
            id="powerup-desc"
            v-model="powerupDescription"
            type="text"
            class="gd-input"
            placeholder="Korte uitleg wat er met de speler gebeurt..."
          />
        </div>

        <div class="form-footer">
          <button
            type="submit"
            class="gd-btn"
            :class="isSabotage ? 'gd-btn-amber' : 'gd-btn-primary'"
            :disabled="!selectedPlayer || !powerupName.trim() || busyPowerup"
          >
            {{
              busyPowerup
                ? 'Versturen...'
                : `${isSabotage ? 'Stuur Sabotage' : 'Stuur Powerup'} naar ${selectedPlayer?.displayName ?? 'speler'}`
            }}
          </button>
        </div>
      </form>
    </section>

    <!-- Undo / Rollback -->
    <section class="gd-card gd-card-pad undo-card">
      <div class="action-head">
        <div>
          <h3>Laatste Acties &amp; Undo / Rollback</h3>
          <p class="panel-sub">
            Foutje gemaakt bij punten of een powerup? Draai de laatste actie of een recente boeking direct terug.
          </p>
        </div>

        <button
          type="button"
          class="gd-btn gd-btn-sm gd-btn-amber"
          :disabled="busyUndoId !== null"
          @click="handleUndo()"
        >
          {{ busyUndoId === '__LAST__' ? 'Terugdraaien...' : 'Laatste Actie Ongedaan Maken' }}
        </button>
      </div>

      <div v-if="recentUndoableActivities.length === 0" class="empty-inline">
        Nog geen recente punten- of powerup-acties om terug te draaien.
      </div>

      <div v-else class="undo-list">
        <div v-for="item in recentUndoableActivities" :key="item.id" class="undo-row">
          <div class="undo-main">
            <div class="undo-top">
              <span class="gd-badge gd-badge-muted">{{ item.type }}</span>
              <strong v-if="item.playerName" class="undo-player">{{ item.playerName }}</strong>
              <span
                v-if="typeof item.deltaPoints === 'number' && item.deltaPoints !== 0"
                class="mono undo-delta"
                :class="item.deltaPoints > 0 ? 'is-pos' : 'is-neg'"
              >
                {{ formatSignedPoints(item.deltaPoints) }} pt
              </span>
              <span class="undo-time">{{ formatRelativeTime(item.createdAt) }}</span>
            </div>
            <p class="undo-msg">{{ item.message }}</p>
          </div>

          <button
            type="button"
            class="gd-btn gd-btn-sm"
            :disabled="busyUndoId !== null"
            @click="handleUndo(item.id)"
          >
            {{ busyUndoId === item.id ? 'Bezig...' : 'Undo' }}
          </button>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.economy-layout {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.panel-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-bottom: 0.9rem;
}

.panel-sub {
  font-size: 0.85rem;
  color: var(--text-secondary);
  margin-top: 0.2rem;
}

.empty-inline {
  padding: 1rem;
  border-radius: var(--radius-md);
  border: 1px dashed var(--border-subtle);
  color: var(--text-secondary);
  font-size: 0.9rem;
}

.player-picker-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
  gap: 0.65rem;
}

.player-chip {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.3rem;
  padding: 0.78rem 0.9rem;
  border-radius: var(--radius-md);
  background: #f5fcf8;
  border: 1px solid var(--border-subtle);
  text-align: left;
  transition: all 0.15s ease;
}

.player-chip:hover {
  border-color: var(--accent-emerald);
  background: #ecfdf5;
}

.player-chip.is-selected {
  border-color: var(--accent-primary);
  background: #dcfce7;
  box-shadow: 0 0 0 2px rgba(5, 150, 105, 0.22);
}

.chip-name {
  font-weight: 700;
  font-size: 0.95rem;
}

.chip-stats {
  font-size: 0.82rem;
}

.stat-pts {
  color: var(--accent-primary);
  font-weight: 700;
}

.actions-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.25rem;
}

@media (max-width: 900px) {
  .actions-grid {
    grid-template-columns: 1fr;
  }
}

.action-card {
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
}

.action-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.target-switch {
  display: flex;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.quick-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.custom-row {
  display: flex;
  align-items: flex-end;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.custom-input {
  flex: 1 1 140px;
}

.ranking-slots {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.ranking-slot-row {
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr) 84px;
  gap: 0.5rem;
  align-items: center;
}

.place-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 36px;
  border-radius: 8px;
  background: #ecfdf5;
  border: 1px solid var(--border-mint);
  font-weight: 800;
  color: var(--accent-primary);
}

.ranking-pts-input {
  text-align: right;
}

.sabotage-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  cursor: pointer;
}

.sabotage-toggle input {
  width: 18px;
  height: 18px;
  accent-color: var(--accent-amber);
}

.toggle-pill {
  padding: 0.32rem 0.75rem;
  border-radius: 999px;
  font-size: 0.76rem;
  font-weight: 800;
  letter-spacing: 0.05em;
}

.toggle-pill.is-sabotage {
  background: #fef3c7;
  color: #b45309;
  border: 1px solid #f59e0b;
}

.toggle-pill.is-boost {
  background: #ecfccb;
  color: #4d7c0f;
  border: 1px solid #84cc16;
}

.preset-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
  margin-top: 0.75rem;
}

.powerup-form {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  margin-top: 0.9rem;
}

.powerup-grid {
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: 0.75rem;
}

@media (max-width: 680px) {
  .powerup-grid {
    grid-template-columns: 1fr;
  }
}

.qa-options {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
}

.inline-check {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.88rem;
  color: var(--text-secondary);
  cursor: pointer;
}

.form-footer {
  display: flex;
  justify-content: flex-end;
}

.undo-card {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.undo-list {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.undo-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem;
  padding: 0.7rem 0.85rem;
  border-radius: var(--radius-md);
  background: #f5fcf8;
  border: 1px solid var(--border-subtle);
  flex-wrap: wrap;
}

.undo-main {
  flex: 1 1 260px;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.undo-top {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.undo-player {
  font-size: 0.88rem;
  color: var(--text-primary);
}

.undo-delta {
  font-size: 0.82rem;
  font-weight: 800;
}

.undo-delta.is-pos {
  color: var(--accent-primary);
}

.undo-delta.is-neg {
  color: var(--accent-amber);
}

.undo-time {
  font-size: 0.76rem;
  color: var(--text-secondary);
}

.undo-msg {
  font-size: 0.86rem;
  color: var(--text-secondary);
}
</style>
