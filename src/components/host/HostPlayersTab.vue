<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import {
  createHostPlayer,
  resetPlayerPassword,
  updatePlayerSecretMission,
} from '@/services/hostApi'
import type { HostPlayerRecord, SecretMissionStatus } from '@/types/gameday'
import { formatMissionStatus, formatMonopolyCash } from '@/utils/formatters'

const props = defineProps<{
  players: HostPlayerRecord[]
}>()

const emit = defineEmits<{
  updated: [message: string]
  error: [message: string]
}>()

// Nieuw account
const newPlayer = reactive({
  username: '',
  displayName: '',
  password: '',
  secretMission: '',
  points: 0,
  monopolyCash: 1500,
})
const creating = ref(false)

interface MissionDraft {
  secretMission: string
  secretMissionStatus: SecretMissionStatus
  bonusPoints: number
  newPassword: string
}

const drafts = reactive<Record<string, MissionDraft>>({})
const savingMissionId = ref<string | null>(null)
const resettingPasswordId = ref<string | null>(null)

function getDraft(player: HostPlayerRecord): MissionDraft {
  const existing = drafts[player.id]
  if (existing) return existing
  const created: MissionDraft = {
    secretMission: player.secretMission ?? '',
    secretMissionStatus: player.secretMissionStatus ?? 'ACTIVE',
    bonusPoints: 0,
    newPassword: '',
  }
  drafts[player.id] = created
  return created
}

watch(
  () => props.players,
  (list) => {
    for (const player of list) {
      const current = drafts[player.id]
      if (!current) {
        drafts[player.id] = {
          secretMission: player.secretMission ?? '',
          secretMissionStatus: player.secretMissionStatus ?? 'ACTIVE',
          bonusPoints: 0,
          newPassword: '',
        }
      } else {
        current.secretMission = player.secretMission ?? ''
        current.secretMissionStatus = player.secretMissionStatus ?? 'ACTIVE'
      }
    }
  },
  { immediate: true, deep: true },
)

async function handleCreatePlayer() {
  if (!newPlayer.username.trim() || !newPlayer.password || creating.value) return
  creating.value = true
  try {
    await createHostPlayer({
      username: newPlayer.username.trim(),
      displayName: newPlayer.displayName.trim() || newPlayer.username.trim(),
      password: newPlayer.password,
      secretMission: newPlayer.secretMission.trim(),
      points: Number(newPlayer.points) || 0,
      monopolyCash: Number(newPlayer.monopolyCash) || 0,
    })
    const createdName = newPlayer.displayName.trim() || newPlayer.username.trim()
    newPlayer.username = ''
    newPlayer.displayName = ''
    newPlayer.password = ''
    newPlayer.secretMission = ''
    newPlayer.points = 0
    newPlayer.monopolyCash = 1500
    emit('updated', `Spelersaccount "${createdName}" aangemaakt!`)
  } catch (err) {
    emit('error', err instanceof Error ? err.message : 'Account aanmaken mislukt.')
  } finally {
    creating.value = false
  }
}

async function handleSaveMission(
  player: HostPlayerRecord,
  overrideStatus?: SecretMissionStatus,
) {
  const draft = getDraft(player)
  if (overrideStatus) {
    draft.secretMissionStatus = overrideStatus
  }
  savingMissionId.value = player.id
  try {
    await updatePlayerSecretMission({
      userId: player.id,
      secretMission: draft.secretMission,
      secretMissionStatus: draft.secretMissionStatus,
      bonusPoints: Number(draft.bonusPoints) || 0,
    })
    draft.bonusPoints = 0
    emit(
      'updated',
      `Geheime opdracht van ${player.displayName || player.username} bijgewerkt (${formatMissionStatus(draft.secretMissionStatus)}).`,
    )
  } catch (err) {
    emit('error', err instanceof Error ? err.message : 'Geheime opdracht opslaan mislukt.')
  } finally {
    savingMissionId.value = null
  }
}

async function handleResetPassword(player: HostPlayerRecord) {
  const draft = getDraft(player)
  if (!draft.newPassword.trim()) return
  resettingPasswordId.value = player.id
  try {
    await resetPlayerPassword({
      userId: player.id,
      password: draft.newPassword,
    })
    draft.newPassword = ''
    emit('updated', `Wachtwoord gereset voor ${player.displayName || player.username}.`)
  } catch (err) {
    emit('error', err instanceof Error ? err.message : 'Wachtwoord resetten mislukt.')
  } finally {
    resettingPasswordId.value = null
  }
}

function missionBadgeClass(status: SecretMissionStatus): string {
  if (status === 'COMPLETED') return 'gd-badge-lime'
  if (status === 'FAILED') return 'gd-badge-danger'
  return 'gd-badge-emerald'
}
</script>

<template>
  <div class="players-layout">
    <!-- Nieuwe vriend aanmaken -->
    <section class="gd-card gd-card-pad">
      <div class="section-head">
        <div>
          <h3>Nieuwe Vriend-Account Aanmaken</h3>
          <p class="panel-sub">
            Er is geen publieke registratie — deel hier zelf de vooraf aangemaakte accounts uit.
          </p>
        </div>
      </div>

      <form class="create-form" @submit.prevent="handleCreatePlayer">
        <div class="form-grid-3">
          <div class="gd-field">
            <label class="gd-label" for="new-username">Username *</label>
            <input
              id="new-username"
              v-model="newPlayer.username"
              type="text"
              class="gd-input"
              placeholder="bijv. bram"
              required
            />
          </div>

          <div class="gd-field">
            <label class="gd-label" for="new-displayname">Weergavenaam</label>
            <input
              id="new-displayname"
              v-model="newPlayer.displayName"
              type="text"
              class="gd-input"
              placeholder="bijv. Bram"
            />
          </div>

          <div class="gd-field">
            <label class="gd-label" for="new-password">Wachtwoord *</label>
            <input
              id="new-password"
              v-model="newPlayer.password"
              type="text"
              class="gd-input"
              placeholder="Tijdelijk wachtwoord"
              required
            />
          </div>
        </div>

        <div class="form-grid-3">
          <div class="gd-field span-2">
            <label class="gd-label" for="new-mission">Geheime Weekend-Opdracht</label>
            <input
              id="new-mission"
              v-model="newPlayer.secretMission"
              type="text"
              class="gd-input"
              placeholder="Bijv. Zorg dat minstens 2 mensen het woord 'kaas' zeggen tijdens Uno"
            />
          </div>

          <div class="start-stats-grid">
            <div class="gd-field">
              <label class="gd-label" for="new-points">Startpunten</label>
              <input
                id="new-points"
                v-model.number="newPlayer.points"
                type="number"
                class="gd-input mono"
              />
            </div>

            <div class="gd-field">
              <label class="gd-label" for="new-cash">Start Cash (€)</label>
              <input
                id="new-cash"
                v-model.number="newPlayer.monopolyCash"
                type="number"
                step="50"
                class="gd-input mono"
              />
            </div>
          </div>
        </div>

        <div class="form-footer">
          <button
            type="submit"
            class="gd-btn gd-btn-primary"
            :disabled="creating || !newPlayer.username.trim() || !newPlayer.password"
          >
            {{ creating ? 'Aanmaken...' : 'Speler Aanmaken' }}
          </button>
        </div>
      </form>
    </section>

    <!-- Bestaande spelers -->
    <section class="players-grid">
      <article
        v-for="player in players"
        :key="player.id"
        class="gd-card gd-card-pad player-card"
      >
        <div class="player-card-head">
          <div>
            <h4>{{ player.displayName || player.username }}</h4>
            <span class="player-sub mono">
              @{{ player.username }} • {{ player.points }} ptn • {{ formatMonopolyCash(player.monopolyCash) }}
            </span>
          </div>
          <div class="head-badges">
            <span
              class="gd-badge"
              :class="player.role === 'HOST' ? 'gd-badge-amber' : 'gd-badge-muted'"
            >
              {{ player.role }}
            </span>
            <span class="gd-badge" :class="missionBadgeClass(player.secretMissionStatus)">
              {{ formatMissionStatus(player.secretMissionStatus) }}
            </span>
          </div>
        </div>

        <div class="gd-field">
          <label class="gd-label" :for="`mission-${player.id}`">Geheime Opdracht</label>
          <textarea
            :id="`mission-${player.id}`"
            v-model="getDraft(player).secretMission"
            class="gd-textarea"
            rows="2"
            placeholder="Nog geen geheime opdracht toegewezen..."
          />
        </div>

        <div class="mission-controls">
          <div class="gd-field">
            <label class="gd-label" :for="`status-${player.id}`">Status</label>
            <select
              :id="`status-${player.id}`"
              v-model="getDraft(player).secretMissionStatus"
              class="gd-select"
            >
              <option value="ACTIVE">ACTIVE</option>
              <option value="COMPLETED">COMPLETED</option>
              <option value="FAILED">FAILED</option>
            </select>
          </div>

          <div class="gd-field">
            <label class="gd-label" :for="`bonus-${player.id}`">Bonuspunten</label>
            <input
              :id="`bonus-${player.id}`"
              v-model.number="getDraft(player).bonusPoints"
              type="number"
              class="gd-input mono"
            />
          </div>
        </div>

        <div class="mission-btn-row">
          <button
            type="button"
            class="gd-btn gd-btn-sm gd-btn-lime"
            :disabled="savingMissionId === player.id"
            @click="handleSaveMission(player, 'COMPLETED')"
          >
            Markeer Completed
          </button>
          <button
            type="button"
            class="gd-btn gd-btn-sm gd-btn-danger"
            :disabled="savingMissionId === player.id"
            @click="handleSaveMission(player, 'FAILED')"
          >
            Markeer Failed
          </button>
          <button
            type="button"
            class="gd-btn gd-btn-sm gd-btn-primary"
            :disabled="savingMissionId === player.id"
            @click="handleSaveMission(player)"
          >
            {{ savingMissionId === player.id ? 'Opslaan...' : 'Opdracht Opslaan' }}
          </button>
        </div>

        <div class="password-reset-row">
          <input
            v-model="getDraft(player).newPassword"
            type="text"
            class="gd-input"
            placeholder="Nieuw wachtwoord..."
            :aria-label="`Nieuw wachtwoord voor ${player.displayName}`"
          />
          <button
            type="button"
            class="gd-btn gd-btn-sm"
            :disabled="!getDraft(player).newPassword.trim() || resettingPasswordId === player.id"
            @click="handleResetPassword(player)"
          >
            {{ resettingPasswordId === player.id ? 'Resetten...' : 'Reset Wachtwoord' }}
          </button>
        </div>
      </article>
    </section>
  </div>
</template>

<style scoped>
.players-layout {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.section-head {
  margin-bottom: 1rem;
}

.panel-sub {
  font-size: 0.85rem;
  color: var(--text-secondary);
  margin-top: 0.2rem;
}

.create-form {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.form-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.85rem;
}

.span-2 {
  grid-column: span 2;
}

.start-stats-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.65rem;
}

@media (max-width: 820px) {
  .form-grid-3 {
    grid-template-columns: 1fr;
  }

  .span-2 {
    grid-column: span 1;
  }
}

.form-footer {
  display: flex;
  justify-content: flex-end;
}

.players-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(350px, 1fr));
  gap: 1rem;
}

.player-card {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.player-card-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.75rem;
}

.player-sub {
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.head-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  justify-content: flex-end;
}

.mission-controls {
  display: grid;
  grid-template-columns: 1fr 120px;
  gap: 0.65rem;
}

.mission-btn-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.password-reset-row {
  display: flex;
  gap: 0.5rem;
  padding-top: 0.75rem;
  border-top: 1px solid var(--border-subtle);
}
</style>
