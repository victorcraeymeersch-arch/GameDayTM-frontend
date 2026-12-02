<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { getReadableApiError } from '@/services/apiClient'
import {
  deleteHostPlayer,
  inviteHostPlayer,
  resendPlayerInviteEmail,
  resetPlayerPassword,
  resolveNameChangeRequest,
  togglePlayerNameChangeAllowed,
  updatePlayerSecretMission,
} from '@/services/hostApi'
import type {
  HostPlayerRecord,
  InviteMailStatus,
  NameChangeRequest,
  SecretMissionStatus,
} from '@/types/gameday'
import { formatMissionStatus, formatRelativeTime } from '@/utils/formatters'

const props = defineProps<{
  players: HostPlayerRecord[]
  nameRequests: NameChangeRequest[]
}>()

const emit = defineEmits<{
  updated: [message: string]
  error: [message: string]
  refresh: []
}>()

const searchQuery = ref('')

const nonHostPlayers = computed(() => props.players.filter((p) => p.role !== 'HOST'))

const filteredPlayers = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return nonHostPlayers.value
  return nonHostPlayers.value.filter(
    (p) =>
      p.displayName.toLowerCase().includes(q) ||
      p.username.toLowerCase().includes(q) ||
      (p.email ?? '').toLowerCase().includes(q) ||
      (p.playerNumber ? `speler ${p.playerNumber}`.includes(q) : false),
  )
})

/* ===== Mailstatus helpers ===== */
function normalizeMailStatus(
  status: string | null | undefined,
  emailSent?: boolean | null,
  emailError?: string | null,
): InviteMailStatus | null {
  const upper = (status ?? '').toString().trim().toUpperCase()
  if (upper === 'SENT' || upper === 'DELIVERED' || upper === 'OK' || upper === 'SUCCESS') {
    return 'SENT'
  }
  if (
    upper === 'NOT_CONFIGURED' ||
    upper === 'UNCONFIGURED' ||
    upper === 'SKIPPED' ||
    upper === 'DISABLED'
  ) {
    return 'NOT_CONFIGURED'
  }
  if (upper === 'FAILED' || upper === 'ERROR' || upper === 'BOUNCED') {
    return 'FAILED'
  }
  if (emailSent === true) return 'SENT'
  if (emailError && emailError.trim()) {
    return /not configured|unconfigured|smtp|niet geconfigureerd|geen mail/i.test(emailError)
      ? 'NOT_CONFIGURED'
      : 'FAILED'
  }
  if (emailSent === false) return 'NOT_CONFIGURED'
  return null
}

function formatMailStatusLabel(status: InviteMailStatus | null): string {
  switch (status) {
    case 'SENT':
      return 'Verstuurd'
    case 'NOT_CONFIGURED':
      return 'Niet geconfigureerd'
    case 'FAILED':
      return 'Mislukt'
    default:
      return 'Onbekend'
  }
}

function getMailBadgeClass(status: InviteMailStatus | null): string {
  switch (status) {
    case 'SENT':
      return 'gd-badge-emerald'
    case 'NOT_CONFIGURED':
      return 'gd-badge-amber'
    case 'FAILED':
      return 'gd-badge-danger'
    default:
      return 'gd-badge-muted'
  }
}

function getMailAlertClass(status: InviteMailStatus | null): string {
  switch (status) {
    case 'SENT':
      return 'gd-alert-emerald'
    case 'FAILED':
      return 'gd-alert-danger'
    default:
      return 'gd-alert-amber'
  }
}

/* ===== Nieuwe speler uitnodigen via e-mail + activatielink ===== */
interface InviteBannerState {
  playerId: string
  displayName: string
  email: string
  points: number
  activationLink: string | null
  emailStatus: InviteMailStatus
  emailError: string | null
}

interface ResendFeedbackState {
  status: InviteMailStatus
  message: string
  error: string | null
}

const inviteForm = reactive({
  email: '',
  displayName: '',
  secretMission: '',
  points: 0,
})
const inviting = ref(false)
const lastInviteResult = ref<InviteBannerState | null>(null)
const copiedInvite = ref(false)
const copiedPlayerId = ref<string | null>(null)
const busyResendId = ref<string | null>(null)
const resendFeedbackByPlayer = reactive<Record<string, ResendFeedbackState>>({})

function getPlayerMailStatus(player: HostPlayerRecord): InviteMailStatus | null {
  const feedback = resendFeedbackByPlayer[player.id]
  if (feedback) return feedback.status
  return normalizeMailStatus(player.emailStatus, player.emailSent, player.emailError)
}

function getPlayerMailError(player: HostPlayerRecord): string | null {
  const feedback = resendFeedbackByPlayer[player.id]
  if (feedback) return feedback.error
  return player.emailError?.trim() || null
}

async function handleInvitePlayer() {
  if (!inviteForm.email.trim() || inviting.value) return
  inviting.value = true
  lastInviteResult.value = null
  const cleanEmail = inviteForm.email.trim()
  try {
    const startPoints = Number(inviteForm.points) || 0
    const res = await inviteHostPlayer({
      email: cleanEmail,
      displayName: inviteForm.displayName.trim() || undefined,
      secretMission: inviteForm.secretMission.trim() || undefined,
      points: startPoints,
    })

    const createdPoints = Number(res.player.points ?? startPoints) || 0
    const mailStatus =
      normalizeMailStatus(res.emailStatus, res.emailSent, res.emailError) ??
      (res.emailSent ? 'SENT' : 'NOT_CONFIGURED')

    lastInviteResult.value = {
      playerId: res.player.id,
      displayName: res.player.displayName,
      email: res.player.email || cleanEmail,
      points: createdPoints,
      activationLink: res.activationLink ?? res.player.activationLink ?? null,
      emailStatus: mailStatus,
      emailError: res.emailError ?? res.player.emailError ?? null,
    }

    inviteForm.email = ''
    inviteForm.displayName = ''
    inviteForm.secretMission = ''
    inviteForm.points = 0

    const ptsSuffix = createdPoints !== 0 ? ` (${createdPoints} startpunten)` : ''
    if (mailStatus === 'SENT') {
      emit(
        'updated',
        `Uitnodiging verstuurd naar ${res.player.email || res.player.displayName}${ptsSuffix}!`,
      )
    } else if (mailStatus === 'NOT_CONFIGURED') {
      emit(
        'updated',
        `Speler ${res.player.displayName}${ptsSuffix} aangemaakt — mail is niet geconfigureerd, deel de activatielink handmatig.`,
      )
    } else {
      emit('refresh')
      emit(
        'error',
        `Speler ${res.player.displayName}${ptsSuffix} aangemaakt, maar mail verzenden mislukt: ${res.emailError || 'Controleer mailconfiguratie.'}`,
      )
    }
  } catch (err) {
    emit('error', getReadableApiError(err, 'Uitnodigen van speler mislukt.'))
  } finally {
    inviting.value = false
  }
}

async function handleResendInvite(target: {
  id: string
  displayName: string
  email?: string | null
}) {
  if (!target.id || busyResendId.value) return
  busyResendId.value = target.id
  try {
    const res = await resendPlayerInviteEmail(target.id)
    const mailStatus =
      normalizeMailStatus(res.emailStatus, res.emailSent, res.emailError) ??
      (res.emailSent ? 'SENT' : 'NOT_CONFIGURED')
    const mailError = res.emailError ?? res.player.emailError ?? null
    const updatedLink = res.activationLink ?? res.player.activationLink ?? null
    const targetEmail = res.player.email || target.email || target.displayName

    if (lastInviteResult.value && lastInviteResult.value.playerId === target.id) {
      lastInviteResult.value = {
        ...lastInviteResult.value,
        emailStatus: mailStatus,
        emailError: mailError,
        activationLink: updatedLink ?? lastInviteResult.value.activationLink,
      }
    }

    if (mailStatus === 'SENT') {
      resendFeedbackByPlayer[target.id] = {
        status: 'SENT',
        message: `Mail verstuurd naar ${targetEmail}.`,
        error: null,
      }
      emit('updated', `Uitnodigingsmail opnieuw verstuurd naar ${targetEmail}!`)
    } else if (mailStatus === 'NOT_CONFIGURED') {
      resendFeedbackByPlayer[target.id] = {
        status: 'NOT_CONFIGURED',
        message: 'Mail is niet geconfigureerd op de server. Deel de activatielink handmatig.',
        error: mailError,
      }
      emit('refresh')
      emit(
        'error',
        mailError ||
          'Mail opnieuw versturen niet mogelijk: e-mail is niet geconfigureerd op de server.',
      )
    } else {
      resendFeedbackByPlayer[target.id] = {
        status: 'FAILED',
        message: 'Opnieuw versturen mislukt.',
        error: mailError || res.message || 'Onbekende mailfout uit de backend.',
      }
      emit('refresh')
      emit(
        'error',
        `Mail opnieuw versturen voor ${target.displayName} mislukt: ${mailError || res.message || 'Onbekende mailfout.'}`,
      )
    }
  } catch (err) {
    const msg = getReadableApiError(err, 'Mail opnieuw versturen mislukt.')
    resendFeedbackByPlayer[target.id] = {
      status: 'FAILED',
      message: 'Opnieuw versturen mislukt.',
      error: msg,
    }
    emit('error', msg)
  } finally {
    busyResendId.value = null
  }
}

async function copyLink(url: string | null | undefined, playerId?: string) {
  if (!url) return
  try {
    await navigator.clipboard.writeText(url)
    if (playerId) {
      copiedPlayerId.value = playerId
      window.setTimeout(() => {
        if (copiedPlayerId.value === playerId) {
          copiedPlayerId.value = null
        }
      }, 2000)
    } else {
      copiedInvite.value = true
      window.setTimeout(() => {
        copiedInvite.value = false
      }, 2000)
    }
  } catch (err) {
    emit('error', 'Kon activatielink niet kopiëren.')
    console.warn('[GameDay] Kon activatielink niet kopiëren:', err)
  }
}

/* ===== Per-speler beheer: allowNameChange, geheime opdracht, wachtwoord & verwijderen ===== */
const MISSION_BONUS_PRESETS = [5, 10, 15, 25] as const

const missionDrafts = reactive<Record<string, string>>({})
const statusDrafts = reactive<Record<string, SecretMissionStatus>>({})
const bonusDrafts = reactive<Record<string, number>>({})
const busyMissionId = ref<string | null>(null)
const busySwitchId = ref<string | null>(null)
const busyRequestId = ref<string | null>(null)

const resetPwUserId = ref<string | null>(null)
const resetPwValue = ref('')
const busyResetPw = ref(false)

const confirmDeleteId = ref<string | null>(null)
const busyDeleteId = ref<string | null>(null)

watch(
  () => props.players,
  (list) => {
    for (const p of list) {
      if (!(p.id in missionDrafts)) {
        missionDrafts[p.id] = p.secretMission ?? ''
      }
      if (!(p.id in statusDrafts)) {
        statusDrafts[p.id] = p.secretMissionStatus ?? 'ACTIVE'
      }
      if (!(p.id in bonusDrafts)) {
        bonusDrafts[p.id] = 10
      }
    }
  },
  { immediate: true, deep: true },
)

async function handleToggleNameChange(player: HostPlayerRecord) {
  if (busySwitchId.value) return
  busySwitchId.value = player.id
  const nextVal = !player.allowNameChange
  try {
    await togglePlayerNameChangeAllowed(player.id, nextVal)
    emit(
      'updated',
      nextVal
        ? `${player.displayName} mag nu een naamwijziging aanvragen.`
        : `Naamwijziging voor ${player.displayName} uitgeschakeld.`,
    )
  } catch (err) {
    emit('error', getReadableApiError(err, 'Kon schakelaar voor naamwijziging niet bijwerken.'))
  } finally {
    busySwitchId.value = null
  }
}

async function handleResolveRequest(req: NameChangeRequest, approve: boolean) {
  if (busyRequestId.value) return
  busyRequestId.value = req.id
  try {
    await resolveNameChangeRequest(req, approve)
    emit(
      'updated',
      approve
        ? `Naamwijziging goedgekeurd: "${req.currentDisplayName}" → "${req.requestedDisplayName}".`
        : `Naamwijziging van ${req.currentDisplayName} geweigerd.`,
    )
  } catch (err) {
    emit('error', getReadableApiError(err, 'Kon naamwijziging niet verwerken.'))
  } finally {
    busyRequestId.value = null
  }
}

async function handleSaveMission(player: HostPlayerRecord) {
  if (busyMissionId.value) return
  busyMissionId.value = player.id
  try {
    const status = statusDrafts[player.id] ?? 'ACTIVE'
    const bonus = status === 'COMPLETED' ? Number(bonusDrafts[player.id] ?? 0) || 0 : 0
    await updatePlayerSecretMission({
      userId: player.id,
      secretMission: missionDrafts[player.id] ?? '',
      secretMissionStatus: status,
      bonusPoints: bonus,
      previousPoints: player.points,
    })
    emit(
      'updated',
      status === 'COMPLETED' && bonus !== 0
        ? `Geheime opdracht van ${player.displayName} opgeslagen als VOLTOOID (+${bonus} pt).`
        : `Geheime opdracht voor ${player.displayName} bijgewerkt.`,
    )
  } catch (err) {
    emit('error', getReadableApiError(err, 'Opslaan van geheime opdracht mislukt.'))
  } finally {
    busyMissionId.value = null
  }
}

async function handleCompleteMissionWithPoints(player: HostPlayerRecord) {
  if (busyMissionId.value) return
  busyMissionId.value = player.id
  statusDrafts[player.id] = 'COMPLETED'
  const bonus = Number(bonusDrafts[player.id] ?? 10) || 0
  try {
    await updatePlayerSecretMission({
      userId: player.id,
      secretMission: missionDrafts[player.id] ?? '',
      secretMissionStatus: 'COMPLETED',
      bonusPoints: bonus,
      previousPoints: player.points,
    })
    emit(
      'updated',
      bonus !== 0
        ? `Geheime opdracht van ${player.displayName} afgevinkt (+${bonus} pt toegekend)!`
        : `Geheime opdracht van ${player.displayName} afgevinkt!`,
    )
  } catch (err) {
    emit('error', getReadableApiError(err, 'Afvinken van geheime opdracht mislukt.'))
  } finally {
    busyMissionId.value = null
  }
}

async function handleResetPassword(player: HostPlayerRecord) {
  if (!resetPwValue.value || busyResetPw.value) return
  busyResetPw.value = true
  try {
    await resetPlayerPassword({ userId: player.id, password: resetPwValue.value })
    resetPwUserId.value = null
    resetPwValue.value = ''
    emit('updated', `Nieuw wachtwoord ingesteld voor ${player.displayName}.`)
  } catch (err) {
    emit('error', getReadableApiError(err, 'Wachtwoord resetten mislukt.'))
  } finally {
    busyResetPw.value = false
  }
}

async function handleDeletePlayer(player: HostPlayerRecord) {
  if (busyDeleteId.value) return
  busyDeleteId.value = player.id
  try {
    await deleteHostPlayer(player.id)
    confirmDeleteId.value = null
    emit('updated', `Speler ${player.displayName} verwijderd.`)
  } catch (err) {
    emit('error', getReadableApiError(err, 'Speler verwijderen mislukt.'))
  } finally {
    busyDeleteId.value = null
  }
}
</script>

<template>
  <div class="players-manage-layout">
    <!-- Openstaande Naamwijzigingen Overzicht -->
    <section v-if="nameRequests.length > 0" class="gd-card gd-card-pad gd-card-amber">
      <div class="panel-head">
        <div>
          <span class="gd-badge gd-badge-amber">Actie vereist</span>
          <h3>Openstaande Naamwijzigingen ({{ nameRequests.length }})</h3>
        </div>
      </div>

      <div class="requests-list">
        <div v-for="req in nameRequests" :key="req.id" class="request-row">
          <div>
            <strong>{{ req.currentDisplayName }}</strong> →
            <strong class="new-name">{{ req.requestedDisplayName }}</strong>
            <span class="muted-note"> (@{{ req.username }})</span>
          </div>
          <div class="request-actions">
            <button
              type="button"
              class="gd-btn gd-btn-sm gd-btn-primary"
              :disabled="busyRequestId !== null"
              @click="handleResolveRequest(req, true)"
            >
              ✓ Goedkeuren
            </button>
            <button
              type="button"
              class="gd-btn gd-btn-sm gd-btn-danger"
              :disabled="busyRequestId !== null"
              @click="handleResolveRequest(req, false)"
            >
              ✕ Weigeren
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- Nieuwe Speler Uitnodigen via E-mail -->
    <section class="gd-card gd-card-pad">
      <div class="panel-head">
        <div>
          <h3>Nieuwe Speler Uitnodigen (E-mail &amp; Activatielink)</h3>
          <p class="panel-sub">
            Vul het e-mailadres in. De speler ontvangt een uitnodiging (en jij krijgt direct de activatielink te zien) om zelf zijn naam + akkoord met de terms te bevestigen.
          </p>
        </div>
      </div>

      <form class="invite-form" @submit.prevent="handleInvitePlayer">
        <div class="invite-grid">
          <div class="gd-field">
            <label class="gd-label" for="inv-email">E-mailadres *</label>
            <input
              id="inv-email"
              v-model="inviteForm.email"
              type="email"
              class="gd-input"
              autocomplete="email"
              placeholder="vriend@voorbeeld.nl"
              required
            />
          </div>

          <div class="gd-field">
            <label class="gd-label" for="inv-name">Voorgestelde naam (optioneel)</label>
            <input
              id="inv-name"
              v-model="inviteForm.displayName"
              type="text"
              class="gd-input"
              autocomplete="name"
              placeholder="Bijv. Bram"
            />
          </div>

          <div class="gd-field">
            <label class="gd-label" for="inv-pts">Startpunten</label>
            <input
              id="inv-pts"
              v-model.number="inviteForm.points"
              type="number"
              step="1"
              class="gd-input mono"
              placeholder="0"
            />
          </div>
        </div>

        <div class="gd-field">
          <label class="gd-label" for="inv-mission">Initiële Geheime Opdracht (optioneel)</label>
          <input
            id="inv-mission"
            v-model="inviteForm.secretMission"
            type="text"
            class="gd-input"
            autocomplete="off"
            placeholder="Bijv. Krijg iemand zover dat hij 'banaan' zegt..."
          />
        </div>

        <div class="form-footer">
          <button
            type="submit"
            class="gd-btn gd-btn-primary"
            :disabled="inviting || !inviteForm.email.trim()"
          >
            {{ inviting ? 'Uitnodigen...' : '✉️ Uitnodiging & Activatielink Aanmaken' }}
          </button>
        </div>
      </form>

      <div
        v-if="lastInviteResult"
        class="gd-alert activation-box"
        :class="getMailAlertClass(lastInviteResult.emailStatus)"
      >
        <div class="activation-copy">
          <div class="activation-head">
            <strong>
              Uitnodiging voor {{ lastInviteResult.displayName }}
              <template v-if="lastInviteResult.points !== 0">
                ({{ lastInviteResult.points }} startpunten)
              </template>
            </strong>
            <span class="gd-badge" :class="getMailBadgeClass(lastInviteResult.emailStatus)">
              Mail: {{ formatMailStatusLabel(lastInviteResult.emailStatus) }}
            </span>
          </div>
          <p v-if="lastInviteResult.emailError" class="mail-error-line">
            Mailmelding: {{ lastInviteResult.emailError }}
          </p>
          <p
            v-else-if="lastInviteResult.emailStatus === 'NOT_CONFIGURED'"
            class="mail-note-line"
          >
            E-mailverzending is niet geconfigureerd op de server — deel de activatielink handmatig.
          </p>
          <code v-if="lastInviteResult.activationLink" class="mono link-code">
            {{ lastInviteResult.activationLink }}
          </code>
        </div>
        <div class="activation-actions">
          <button
            v-if="lastInviteResult.activationLink"
            type="button"
            class="gd-btn gd-btn-sm gd-btn-primary"
            @click="copyLink(lastInviteResult.activationLink)"
          >
            {{ copiedInvite ? 'Gekopieerd!' : 'Kopieer Activatielink' }}
          </button>
          <button
            v-if="lastInviteResult.playerId"
            type="button"
            class="gd-btn gd-btn-sm"
            :disabled="busyResendId === lastInviteResult.playerId || !lastInviteResult.email"
            @click="
              handleResendInvite({
                id: lastInviteResult.playerId,
                displayName: lastInviteResult.displayName,
                email: lastInviteResult.email,
              })
            "
          >
            {{
              busyResendId === lastInviteResult.playerId
                ? 'Versturen...'
                : '✉️ Stuur mail opnieuw'
            }}
          </button>
        </div>
      </div>
    </section>

    <!-- Spelerslijst met Searchbar -->
    <section class="gd-card gd-card-pad">
      <div class="panel-head">
        <div>
          <h3>Spelersconfiguratie ({{ nonHostPlayers.length }})</h3>
          <p class="panel-sub">
            Zoek snel tussen vrienden, stel geheime opdrachten in en beheer of spelers hun naam mogen wijzigen.
          </p>
        </div>

        <div class="search-wrap">
          <input
            v-model="searchQuery"
            type="search"
            class="gd-input"
            autocomplete="off"
            placeholder="Zoek op naam, e-mail of Speler #..."
            aria-label="Zoek speler"
          />
        </div>
      </div>

      <div v-if="filteredPlayers.length === 0" class="empty-inline">
        Geen spelers gevonden.
      </div>

      <div v-else class="players-cards">
        <article v-for="player in filteredPlayers" :key="player.id" class="player-manage-card">
          <div class="card-top">
            <div>
              <div class="top-badges">
                <span v-if="player.playerNumber" class="gd-badge gd-badge-muted mono">
                  Speler {{ player.playerNumber }}
                </span>
                <span class="gd-badge gd-badge-emerald mono">{{ player.points }} pt</span>
                <span
                  v-if="player.activated === false"
                  class="gd-badge gd-badge-amber"
                >
                  Wacht op activatie
                </span>
                <span
                  v-if="
                    getPlayerMailStatus(player) &&
                    (player.activated === false ||
                      Boolean(resendFeedbackByPlayer[player.id]) ||
                      getPlayerMailStatus(player) === 'FAILED' ||
                      getPlayerMailStatus(player) === 'NOT_CONFIGURED')
                  "
                  class="gd-badge"
                  :class="getMailBadgeClass(getPlayerMailStatus(player))"
                >
                  Mail: {{ formatMailStatusLabel(getPlayerMailStatus(player)) }}
                </span>
              </div>
              <h4>{{ player.displayName }}</h4>
              <span class="muted-note">
                @{{ player.username }}
                <template v-if="player.email"> • {{ player.email }}</template>
              </span>
            </div>

            <!-- allowNameChange Switch -->
            <label class="switch-label">
              <input
                type="checkbox"
                :checked="player.allowNameChange"
                :disabled="busySwitchId === player.id"
                @change="handleToggleNameChange(player)"
              />
              <span>Naam wijzigen toestaan</span>
            </label>
          </div>

          <div
            v-if="
              player.activated === false ||
              Boolean(player.activationLink) ||
              Boolean(getPlayerMailError(player)) ||
              Boolean(resendFeedbackByPlayer[player.id])
            "
            class="invite-inline-box"
          >
            <div class="invite-inline">
              <span class="muted-note">
                Uitnodiging
                <template v-if="player.emailSentAt">
                  ({{ formatRelativeTime(player.emailSentAt) }})
                </template>:
              </span>
              <span
                v-if="getPlayerMailStatus(player)"
                class="gd-badge"
                :class="getMailBadgeClass(getPlayerMailStatus(player))"
              >
                Mail: {{ formatMailStatusLabel(getPlayerMailStatus(player)) }}
              </span>
              <div class="invite-inline-actions">
                <button
                  v-if="player.activationLink"
                  type="button"
                  class="gd-btn gd-btn-sm"
                  @click="copyLink(player.activationLink, player.id)"
                >
                  {{ copiedPlayerId === player.id ? 'Gekopieerd!' : 'Kopieer Activatielink' }}
                </button>
                <button
                  type="button"
                  class="gd-btn gd-btn-sm"
                  :disabled="busyResendId === player.id || !player.email"
                  :title="
                    !player.email
                      ? 'Geen e-mailadres bekend voor deze speler'
                      : 'Stuur uitnodigingsmail opnieuw'
                  "
                  @click="handleResendInvite(player)"
                >
                  {{ busyResendId === player.id ? 'Versturen...' : '✉️ Stuur mail opnieuw' }}
                </button>
              </div>
            </div>

            <p v-if="getPlayerMailError(player)" class="mail-status-msg is-error">
              {{ getPlayerMailError(player) }}
            </p>
            <p
              v-else-if="resendFeedbackByPlayer[player.id]"
              class="mail-status-msg"
              :class="
                resendFeedbackByPlayer[player.id]?.status === 'SENT'
                  ? 'is-success'
                  : resendFeedbackByPlayer[player.id]?.status === 'NOT_CONFIGURED'
                    ? 'is-warn'
                    : 'is-error'
              "
            >
              {{ resendFeedbackByPlayer[player.id]?.message }}
            </p>
          </div>

          <!-- Geheime opdracht editor -->
          <div class="mission-editor">
            <div class="gd-field">
              <label class="gd-label" :for="`m-${player.id}`">
                Geheime Opdracht ({{ formatMissionStatus(statusDrafts[player.id]) }})
              </label>
              <input
                :id="`m-${player.id}`"
                v-model="missionDrafts[player.id]"
                type="text"
                class="gd-input"
                autocomplete="off"
                placeholder="Typ een geheime opdracht voor deze speler..."
              />
            </div>

            <div class="mission-controls">
              <select
                v-model="statusDrafts[player.id]"
                class="gd-select status-select"
                :aria-label="`Status geheime opdracht voor ${player.displayName}`"
              >
                <option value="ACTIVE">ACTIEF</option>
                <option value="COMPLETED">VOLTOOID</option>
                <option value="FAILED">MISLUKT</option>
              </select>

              <div class="bonus-picker">
                <span class="muted-note">Bonus:</span>
                <input
                  v-model.number="bonusDrafts[player.id]"
                  type="number"
                  step="1"
                  class="gd-input mono bonus-input"
                  title="Punten bij voltooien geheime opdracht"
                  :aria-label="`Bonus punten geheime opdracht voor ${player.displayName}`"
                />
                <div class="bonus-presets">
                  <button
                    v-for="preset in MISSION_BONUS_PRESETS"
                    :key="preset"
                    type="button"
                    class="gd-btn gd-btn-sm preset-btn"
                    :class="{ 'is-picked': bonusDrafts[player.id] === preset }"
                    @click="bonusDrafts[player.id] = preset"
                  >
                    +{{ preset }}
                  </button>
                </div>
              </div>
            </div>

            <div class="mission-actions-row">
              <button
                type="button"
                class="gd-btn gd-btn-sm gd-btn-lime"
                :disabled="busyMissionId === player.id"
                @click="handleCompleteMissionWithPoints(player)"
              >
                {{
                  busyMissionId === player.id
                    ? 'Verwerken...'
                    : `✓ Afvinken & ${Number(bonusDrafts[player.id] ?? 10) >= 0 ? '+' : ''}${Number(bonusDrafts[player.id] ?? 10)} pt`
                }}
              </button>

              <button
                type="button"
                class="gd-btn gd-btn-sm gd-btn-primary"
                :disabled="busyMissionId === player.id"
                @click="handleSaveMission(player)"
              >
                {{ busyMissionId === player.id ? 'Opslaan...' : 'Alleen Opslaan' }}
              </button>
            </div>
          </div>

          <!-- Wachtwoord reset / Verwijderen -->
          <div class="card-footer-actions">
            <form
              v-if="resetPwUserId === player.id"
              class="pw-reset-form"
              @submit.prevent="handleResetPassword(player)"
            >
              <input
                type="text"
                :value="player.username"
                autocomplete="username"
                readonly
                tabindex="-1"
                aria-hidden="true"
                class="sr-only-field"
              />
              <input
                v-model="resetPwValue"
                type="password"
                class="gd-input pw-input"
                autocomplete="new-password"
                placeholder="Nieuw wachtwoord"
                required
              />
              <button
                type="submit"
                class="gd-btn gd-btn-sm gd-btn-primary"
                :disabled="busyResetPw || !resetPwValue"
              >
                Opslaan
              </button>
              <button type="button" class="gd-btn gd-btn-sm" @click="resetPwUserId = null">
                Annuleer
              </button>
            </form>

            <template v-else>
              <button
                type="button"
                class="gd-btn gd-btn-sm"
                @click="resetPwUserId = player.id; resetPwValue = ''"
              >
                Wachtwoord Reset
              </button>
            </template>

            <template v-if="confirmDeleteId === player.id">
              <button
                type="button"
                class="gd-btn gd-btn-sm gd-btn-danger"
                :disabled="busyDeleteId === player.id"
                @click="handleDeletePlayer(player)"
              >
                {{ busyDeleteId === player.id ? 'Verwijderen...' : 'Bevestig Verwijderen' }}
              </button>
              <button type="button" class="gd-btn gd-btn-sm" @click="confirmDeleteId = null">
                Nee
              </button>
            </template>

            <button
              v-else
              type="button"
              class="gd-btn gd-btn-sm gd-btn-danger"
              @click="confirmDeleteId = player.id"
            >
              Verwijderen
            </button>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped>
.players-manage-layout {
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

.requests-list {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.request-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.75rem 0.9rem;
  border-radius: var(--radius-md);
  background: var(--bg-card);
  border: 1px solid var(--badge-amber-border);
  flex-wrap: wrap;
}

.new-name {
  color: var(--accent-primary);
}

.request-actions {
  display: flex;
  gap: 0.45rem;
}

.invite-form {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}

.invite-grid {
  display: grid;
  grid-template-columns: 1.4fr 1fr 0.7fr;
  gap: 0.75rem;
}

@media (max-width: 760px) {
  .invite-grid {
    grid-template-columns: 1fr;
  }
}

.form-footer {
  display: flex;
  justify-content: flex-end;
}

.activation-box {
  margin-top: 0.85rem;
  align-items: center;
  flex-wrap: wrap;
}

.activation-copy {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  min-width: 0;
  flex: 1 1 260px;
}

.activation-head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.activation-actions {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.mail-error-line,
.mail-note-line {
  font-size: 0.82rem;
  margin: 0;
  line-height: 1.4;
}

.mail-error-line {
  font-weight: 600;
}

.link-code {
  font-size: 0.82rem;
  word-break: break-all;
}

.search-wrap {
  width: 280px;
  max-width: 100%;
}

.empty-inline {
  padding: 1rem;
  border-radius: var(--radius-md);
  border: 1px dashed var(--border-subtle);
  color: var(--text-secondary);
  font-size: 0.9rem;
}

.players-cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.9rem;
}

@media (max-width: 900px) {
  .players-cards {
    grid-template-columns: 1fr;
  }
}

.player-manage-card {
  padding: 1rem;
  border-radius: var(--radius-md);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.top-badges {
  display: flex;
  gap: 0.35rem;
  flex-wrap: wrap;
  margin-bottom: 0.3rem;
}

.muted-note {
  font-size: 0.8rem;
  color: var(--text-secondary);
}

.switch-label {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.35rem 0.65rem;
  border-radius: 999px;
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

.invite-inline-box {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.55rem 0.7rem;
  border-radius: var(--radius-sm);
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
}

.invite-inline {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.invite-inline-actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.mail-status-msg {
  font-size: 0.79rem;
  line-height: 1.35;
  margin: 0;
  word-break: break-word;
}

.mail-status-msg.is-success {
  color: var(--badge-emerald-text);
}

.mail-status-msg.is-warn {
  color: var(--badge-amber-text);
}

.mail-status-msg.is-error {
  color: var(--badge-danger-text);
  font-weight: 600;
}

.mission-editor {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--border-subtle);
}

.mission-controls {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.status-select {
  max-width: 135px;
}

.bonus-picker {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.bonus-input {
  width: 72px;
  padding: 0.38rem 0.5rem;
}

.bonus-presets {
  display: flex;
  gap: 0.25rem;
}

.preset-btn {
  min-height: 30px;
  padding: 0.2rem 0.48rem;
  font-size: 0.76rem;
}

.preset-btn.is-picked {
  background: var(--badge-emerald-bg);
  border-color: var(--accent-primary);
  color: var(--badge-emerald-text);
}

.mission-actions-row {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.card-footer-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.45rem;
  flex-wrap: wrap;
  padding-top: 0.5rem;
  border-top: 1px solid var(--border-subtle);
}

.pw-reset-form {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.pw-input {
  max-width: 180px;
}
</style>
