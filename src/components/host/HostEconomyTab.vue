<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  POWERUP_PRESETS,
  QUICK_MONOPOLY_DELTAS,
  QUICK_POINTS_DELTAS,
  type PowerupPresetConfig,
} from '@/config/gameModules'
import { getReadableApiError } from '@/services/apiClient'
import {
  adjustMonopolyCash,
  adjustPlayerPoints,
  sendPowerupOrSabotage,
} from '@/services/hostApi'
import type { HostPlayerRecord } from '@/types/gameday'
import { formatMonopolyCash } from '@/utils/formatters'

const props = defineProps<{
  players: HostPlayerRecord[]
}>()

const emit = defineEmits<{
  updated: [message: string]
  error: [message: string]
}>()

const selectedUserId = ref<string>('')

const selectablePlayers = computed(() =>
  props.players.filter((p) => p.role !== 'HOST'),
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

// Monopoly state
const customMonopolyDelta = ref<number>(100)
const monopolyReason = ref('')
const busyMonopoly = ref(false)

// Custom Powerup / Sabotage state
const isSabotage = ref(false)
const powerupName = ref('')
const powerupDescription = ref('')
const powerupPointsDelta = ref<number>(0)
const powerupMonopolyDelta = ref<number>(0)
const busyPowerup = ref(false)

// Generieke Snelle Actie (Vrije Twist voor 1 speler of alle spelers)
const quickActionTarget = ref<'SELECTED' | 'ALL'>('SELECTED')
const quickActionTitle = ref('')
const quickActionPoints = ref<number>(0)
const quickActionMonopoly = ref<number>(0)
const quickActionIsSabotage = ref(false)
const quickActionAttachBadge = ref(false)
const busyQuickAction = ref(false)

function applyPreset(preset: PowerupPresetConfig) {
  powerupName.value = preset.name
  isSabotage.value = preset.isSabotage
  powerupDescription.value = preset.description
  powerupPointsDelta.value = preset.pointsDelta
  powerupMonopolyDelta.value = preset.monopolyDelta
}

function applyQuickTwistTemplate(template: {
  title: string
  points: number
  monopoly: number
  target: 'SELECTED' | 'ALL'
  isSabotage: boolean
  attachBadge: boolean
}) {
  quickActionTitle.value = template.title
  quickActionPoints.value = template.points
  quickActionMonopoly.value = template.monopoly
  quickActionTarget.value = template.target
  quickActionIsSabotage.value = template.isSabotage
  quickActionAttachBadge.value = template.attachBadge
}

async function handlePoints(delta: number) {
  if (!selectedPlayer.value || delta === 0 || busyPoints.value) return
  busyPoints.value = true
  try {
    const reason =
      pointsReason.value.trim() ||
      (delta > 0 ? `Host bonus (${delta > 0 ? '+' : ''}${delta})` : `Host aftrek (${delta})`)

    await adjustPlayerPoints({
      userId: selectedPlayer.value.id,
      delta,
      reason,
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

async function handleMonopoly(delta: number) {
  if (!selectedPlayer.value || delta === 0 || busyMonopoly.value) return
  busyMonopoly.value = true
  try {
    const reason =
      monopolyReason.value.trim() ||
      (delta > 0 ? `Monopoly kas +€${delta}` : `Monopoly uitgave -€${Math.abs(delta)}`)

    await adjustMonopolyCash({
      userId: selectedPlayer.value.id,
      delta,
      reason,
    })
    monopolyReason.value = ''
    emit(
      'updated',
      `${selectedPlayer.value.displayName}: ${delta > 0 ? '+' : ''}${formatMonopolyCash(delta)} Monopoly cash`,
    )
  } catch (err) {
    emit('error', getReadableApiError(err, 'Monopoly cash aanpassen mislukt.'))
  } finally {
    busyMonopoly.value = false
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
      monopolyDelta: Number(powerupMonopolyDelta.value) || 0,
    })

    const sentName = powerupName.value.trim()
    const kind = isSabotage.value ? 'Sabotage' : 'Powerup'
    powerupName.value = ''
    powerupDescription.value = ''
    powerupPointsDelta.value = 0
    powerupMonopolyDelta.value = 0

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
  const cash = Number(quickActionMonopoly.value) || 0

  if (!title || busyQuickAction.value) return
  if (pts === 0 && cash === 0 && !quickActionAttachBadge.value) {
    emit('error', 'Geef minstens een punten-delta, Monopoly-delta of badge mee voor deze snelle actie.')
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
            monopolyDelta: cash,
          })
          return
        }

        const tasks: Promise<unknown>[] = []
        if (pts !== 0) {
          tasks.push(adjustPlayerPoints({ userId: player.id, delta: pts, reason: title }))
        }
        if (cash !== 0) {
          tasks.push(adjustMonopolyCash({ userId: player.id, delta: cash, reason: title }))
        }
        await Promise.all(tasks)
      }),
    )

    const targetLabel =
      quickActionTarget.value === 'ALL'
        ? `alle ${targets.length} spelers`
        : targets[0]?.displayName || 'speler'

    quickActionTitle.value = ''
    quickActionPoints.value = 0
    quickActionMonopoly.value = 0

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
          <p class="panel-sub">Klik op een speler om razendsnel punten, cash of powerups te sturen.</p>
        </div>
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
            <span class="stat-cash">{{ formatMonopolyCash(player.monopolyCash) }}</span>
          </span>
        </button>
      </div>
    </section>

    <div class="actions-grid">
      <!-- Punten -->
      <section class="gd-card gd-card-pad action-card">
        <div class="action-head">
          <h3>Punten Toekennen</h3>
          <span v-if="selectedPlayer" class="gd-badge gd-badge-lime">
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
            placeholder="Bijv. Winnaar mini-game of snelle bonus"
          />
        </div>

        <div class="custom-row">
          <div class="gd-field custom-input">
            <label class="gd-label" for="custom-points">Custom delta</label>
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

      <!-- Monopoly -->
      <section class="gd-card gd-card-pad action-card">
        <div class="action-head">
          <h3>Monopoly Cash</h3>
          <span v-if="selectedPlayer" class="gd-badge gd-badge-amber mono">
            {{ formatMonopolyCash(selectedPlayer.monopolyCash) }}
          </span>
        </div>

        <div class="quick-row">
          <button
            v-for="delta in QUICK_MONOPOLY_DELTAS"
            :key="delta"
            type="button"
            class="gd-btn mono"
            :class="delta > 0 ? 'gd-btn-amber' : 'gd-btn-danger'"
            :disabled="!selectedPlayer || busyMonopoly"
            @click="handleMonopoly(delta)"
          >
            {{ delta > 0 ? `+€${delta}` : `-€${Math.abs(delta)}` }}
          </button>
        </div>

        <div class="gd-field">
          <label class="gd-label" for="monopoly-reason">Reden (optioneel)</label>
          <input
            id="monopoly-reason"
            v-model="monopolyReason"
            type="text"
            class="gd-input"
            placeholder="Bijv. Start gepasseerd / Huur Kalverstraat"
          />
        </div>

        <div class="custom-row">
          <div class="gd-field custom-input">
            <label class="gd-label" for="custom-monopoly">Custom bedrag (€)</label>
            <input
              id="custom-monopoly"
              v-model.number="customMonopolyDelta"
              type="number"
              step="50"
              class="gd-input mono"
            />
          </div>
          <button
            type="button"
            class="gd-btn gd-btn-amber"
            :disabled="!selectedPlayer || !customMonopolyDelta || busyMonopoly"
            @click="handleMonopoly(Number(customMonopolyDelta))"
          >
            {{ busyMonopoly ? 'Bezig...' : 'Pas Cash Aan' }}
          </button>
        </div>
      </section>
    </div>

    <!-- Generieke Snelle Actie / Vrije Twist -->
    <section class="gd-card gd-card-pad gd-card-glow">
      <div class="action-head">
        <div>
          <h3>Snelle Actie (Ter Plekke Twist Verzinnen)</h3>
          <p class="panel-sub">
            Voer direct een custom weekend-twist uit voor één speler of alle spelers tegelijk zonder code te deployen.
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
          class="gd-btn gd-btn-sm gd-btn-amber"
          @click="
            applyQuickTwistTemplate({
              title: 'Iedereen langs Start (+€200)',
              points: 0,
              monopoly: 200,
              target: 'ALL',
              isSabotage: false,
              attachBadge: false,
            })
          "
        >
          Iedereen +€200
        </button>
        <button
          type="button"
          class="gd-btn gd-btn-sm gd-btn-lime"
          @click="
            applyQuickTwistTemplate({
              title: 'Overlevingsbonus Ronde',
              points: 10,
              monopoly: 100,
              target: 'ALL',
              isSabotage: false,
              attachBadge: false,
            })
          "
        >
          Alle Spelers +10 ptn & +€100
        </button>
        <button
          type="button"
          class="gd-btn gd-btn-sm gd-btn-danger"
          @click="
            applyQuickTwistTemplate({
              title: 'Chaos Belasting',
              points: -5,
              monopoly: -150,
              target: 'SELECTED',
              isSabotage: true,
              attachBadge: true,
            })
          "
        >
          Chaos Belasting Twist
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

          <div class="gd-field">
            <label class="gd-label" for="qa-cash">Monopoly delta (€)</label>
            <input
              id="qa-cash"
              v-model.number="quickActionMonopoly"
              type="number"
              step="50"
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
    <section
      class="gd-card gd-card-pad"
      :class="isSabotage ? 'gd-card-amber' : ''"
    >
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
              placeholder='Bijv. "Dubbele Belasting" of "Custom Twist"'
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

          <div class="gd-field">
            <label class="gd-label" for="powerup-cash">Optionele Monopoly-delta (€)</label>
            <input
              id="powerup-cash"
              v-model.number="powerupMonopolyDelta"
              type="number"
              step="50"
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
  grid-template-columns: repeat(auto-fill, minmax(185px, 1fr));
  gap: 0.65rem;
}

.player-chip {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.35rem;
  padding: 0.78rem 0.9rem;
  border-radius: var(--radius-md);
  background: rgba(11, 19, 16, 0.65);
  border: 1px solid var(--border-subtle);
  text-align: left;
  transition: all 0.15s ease;
}

.player-chip:hover {
  border-color: var(--border-strong);
  background: var(--bg-card-hover);
}

.player-chip.is-selected {
  border-color: var(--accent-primary);
  background: rgba(16, 185, 129, 0.14);
  box-shadow: 0 0 0 1px rgba(16, 185, 129, 0.35);
}

.chip-name {
  font-weight: 700;
  font-size: 0.95rem;
}

.chip-stats {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  font-size: 0.8rem;
}

.stat-pts {
  color: var(--accent-lime);
}

.stat-cash {
  color: #fbbf24;
}

.actions-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.25rem;
}

@media (max-width: 860px) {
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
  background: rgba(245, 158, 11, 0.2);
  color: #fbbf24;
  border: 1px solid rgba(245, 158, 11, 0.5);
}

.toggle-pill.is-boost {
  background: rgba(163, 230, 53, 0.16);
  color: var(--accent-lime);
  border: 1px solid rgba(163, 230, 53, 0.4);
}

.preset-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin: 0.95rem 0;
}

.powerup-form {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.powerup-grid {
  display: grid;
  grid-template-columns: 2fr 1fr 1fr;
  gap: 0.85rem;
}

@media (max-width: 720px) {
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
  font-size: 0.86rem;
  color: var(--text-secondary);
  cursor: pointer;
}

.inline-check input {
  width: 16px;
  height: 16px;
  accent-color: var(--accent-primary);
}

.form-footer {
  display: flex;
  justify-content: flex-end;
}
</style>
