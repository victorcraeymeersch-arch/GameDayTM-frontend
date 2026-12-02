<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getReadableApiError } from '@/services/apiClient'
import { activateAccount, fetchActivationDetails } from '@/services/authApi'
import type { ActivationDetails } from '@/types/gameday'

const route = useRoute()
const router = useRouter()

const token = ref('')
const details = ref<ActivationDetails | null>(null)
const loadingDetails = ref(true)

const displayName = ref('')
const username = ref('')
const password = ref('')
const confirmPassword = ref('')
const age = ref<number | null>(null)
const acceptedTerms = ref(false)
const showTermsBox = ref(false)

const submitting = ref(false)
const errorMessage = ref<string | null>(null)

const resolvedToken = computed(() => {
  const paramToken = typeof route.params.token === 'string' ? route.params.token : ''
  const queryToken = typeof route.query.token === 'string' ? route.query.token : ''
  return (paramToken || queryToken || token.value).trim()
})

async function loadInviteDetails() {
  const t = resolvedToken.value
  if (!t) {
    loadingDetails.value = false
    return
  }

  token.value = t
  loadingDetails.value = true
  try {
    const info = await fetchActivationDetails(t)
    details.value = info
    if (info.suggestedDisplayName && !displayName.value) {
      displayName.value = info.suggestedDisplayName
    }
    if (info.username && !username.value) {
      username.value = info.username
    }
    if (!info.valid && info.message) {
      errorMessage.value = info.message
    }
  } catch (err) {
    errorMessage.value = getReadableApiError(err, 'Kon uitnodiging niet controleren.')
  } finally {
    loadingDetails.value = false
  }
}

async function handleActivate() {
  if (!resolvedToken.value) {
    errorMessage.value = 'Activatietoken ontbreekt.'
    return
  }
  if (!displayName.value.trim()) {
    errorMessage.value = 'Vul je verplichte naam in om mee te doen.'
    return
  }
  if (password.value !== confirmPassword.value) {
    errorMessage.value = 'De wachtwoorden komen niet overeen.'
    return
  }
  if (!acceptedTerms.value) {
    errorMessage.value = 'Je moet akkoord gaan met de voorwaarden (Terms) om door te gaan.'
    return
  }

  submitting.value = true
  errorMessage.value = null
  try {
    await activateAccount({
      token: resolvedToken.value,
      displayName: displayName.value.trim(),
      username: username.value.trim() || undefined,
      password: password.value,
      acceptedTerms: true,
      age: age.value ?? undefined,
    })

    await router.replace('/speler')
  } catch (err) {
    errorMessage.value = getReadableApiError(err, 'Account activeren mislukt.')
  } finally {
    submitting.value = false
  }
}

onMounted(() => {
  void loadInviteDetails()
})
</script>

<template>
  <main class="container activate-page">
    <section class="gd-card gd-card-pad gd-card-glow activate-card">
      <div class="activate-head">
        <span class="gd-badge gd-badge-emerald">Account Activatie</span>
        <h1>Welkom bij GameDay™</h1>
        <p class="sub-text">
          Activeer je uitnodiging om deel te nemen aan het weekend-gameshowplatform.
        </p>
      </div>

      <div v-if="loadingDetails" class="loading-row">
        <span class="gd-spinner" />
        <span>Uitnodigingslink controleren...</span>
      </div>

      <div v-if="details?.email" class="gd-alert gd-alert-emerald">
        <span>Uitnodiging voor: <strong>{{ details.email }}</strong></span>
      </div>

      <div v-if="errorMessage" class="gd-alert gd-alert-danger" role="alert">
        <span>{{ errorMessage }}</span>
      </div>

      <form class="activate-form" @submit.prevent="handleActivate">
        <div v-if="!route.params.token && !route.query.token" class="gd-field">
          <label class="gd-label" for="act-token">Activatietoken *</label>
          <input
            id="act-token"
            v-model="token"
            type="text"
            class="gd-input mono"
            autocomplete="off"
            placeholder="Plak de token uit je e-mail"
            required
          />
        </div>

        <div class="gd-field">
          <label class="gd-label" for="act-name">Verplichte Naam (zichtbaar op leaderboard) *</label>
          <input
            id="act-name"
            v-model="displayName"
            type="text"
            class="gd-input"
            autocomplete="name"
            placeholder="Bijv. Bram"
            required
          />
        </div>

        <div class="row-2">
          <div class="gd-field">
            <label class="gd-label" for="act-username">Gebruikersnaam (voor inloggen)</label>
            <input
              id="act-username"
              v-model="username"
              type="text"
              class="gd-input"
              autocomplete="username"
              placeholder="bijv. bram"
            />
          </div>

          <div class="gd-field">
            <label class="gd-label" for="act-age">Leeftijd (optioneel)</label>
            <input
              id="act-age"
              v-model.number="age"
              type="number"
              min="10"
              max="120"
              class="gd-input mono"
            />
          </div>
        </div>

        <div class="row-2">
          <div class="gd-field">
            <label class="gd-label" for="act-pw">Kies Wachtwoord *</label>
            <input
              id="act-pw"
              v-model="password"
              type="password"
              class="gd-input"
              minlength="4"
              autocomplete="new-password"
              required
            />
          </div>

          <div class="gd-field">
            <label class="gd-label" for="act-pw2">Bevestig Wachtwoord *</label>
            <input
              id="act-pw2"
              v-model="confirmPassword"
              type="password"
              class="gd-input"
              minlength="4"
              autocomplete="new-password"
              required
            />
          </div>
        </div>

        <div class="terms-card">
          <label class="terms-check">
            <input v-model="acceptedTerms" type="checkbox" required />
            <span>
              Ik ga akkoord met de
              <button
                type="button"
                class="terms-link"
                @click.prevent="showTermsBox = !showTermsBox"
              >
                GameDay™ Terms &amp; Privacyvoorwaarden
              </button>
              *
            </span>
          </label>

          <div v-if="showTermsBox" class="terms-details">
            <p>
              1. Je gekozen naam, punten, game-statistieken en eventuele vrijwillig ingevulde socials/bio zijn zichtbaar voor de host, spelers en kijkers op het publieke leaderboard en de livestream.
            </p>
            <p>
              2. Deel geen gevoelige gegevens (zoals adres of wachtwoorden). Je kunt via Settings altijd al je persoonlijke gegevens wissen of je account zelf verwijderen.
            </p>
          </div>
        </div>

        <button
          type="submit"
          class="gd-btn gd-btn-primary submit-btn"
          :disabled="submitting || !displayName.trim() || !password || !acceptedTerms"
        >
          {{ submitting ? 'Account Activeren...' : 'Activeer Account & Ga naar SpelersDashboard →' }}
        </button>
      </form>
    </section>
  </main>
</template>

<style scoped>
.activate-page {
  min-height: calc(100vh - 80px);
  display: grid;
  place-items: center;
  padding-top: 1.5rem;
  padding-bottom: 3rem;
}

.activate-card {
  width: 100%;
  max-width: 540px;
  display: flex;
  flex-direction: column;
  gap: 1.05rem;
}

.activate-head {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.45rem;
}

.sub-text {
  font-size: 0.9rem;
  color: var(--text-secondary);
}

.loading-row {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  font-size: 0.9rem;
  color: var(--text-secondary);
}

.activate-form {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.row-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
}

@media (max-width: 580px) {
  .row-2 {
    grid-template-columns: 1fr;
  }
}

.terms-card {
  padding: 0.85rem;
  border-radius: var(--radius-md);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.terms-check {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  font-size: 0.88rem;
  cursor: pointer;
}

.terms-link {
  background: transparent;
  border: 0;
  padding: 0;
  color: var(--accent-primary);
  font-weight: 700;
  text-decoration: underline;
}

.terms-details {
  font-size: 0.8rem;
  color: var(--text-secondary);
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding-top: 0.45rem;
  border-top: 1px solid var(--border-subtle);
}

.submit-btn {
  width: 100%;
  padding: 0.85rem 1rem;
}
</style>
