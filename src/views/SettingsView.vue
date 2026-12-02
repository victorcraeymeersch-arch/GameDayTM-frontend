<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import BackendStatusBanner from '@/components/BackendStatusBanner.vue'
import { useTheme, type ThemePreference } from '@/composables/useTheme'
import { GAME_PREFERENCE_LEVELS, SOCIAL_PLATFORM_LABELS } from '@/config/gameModules'
import { getReadableApiError } from '@/services/apiClient'
import {
  changePlayerPassword,
  deleteOwnAccount,
  fetchPlayerDashboard,
  requestPlayerNameChange,
  updatePlayerProfile,
  wipePlayerPersonalData,
} from '@/services/playerApi'
import { useSession } from '@/services/session'
import type { GamePreferenceItem, SocialLinks } from '@/types/gameday'

const router = useRouter()
const { isAuthenticated, user } = useSession()
const { preference, setThemePreference } = useTheme()

const loading = ref(false)
const toastMessage = ref<string | null>(null)
const errorMessage = ref<string | null>(null)

// Profiel state
const allowNameChange = ref(false)
const pendingDisplayName = ref<string | null>(null)
const currentDisplayName = ref('')
const requestedNewName = ref('')
const requestingName = ref(false)

const profileForm = reactive({
  username: '',
  age: null as number | null,
  bio: '',
  socials: {} as SocialLinks,
  gamePreferences: [] as GamePreferenceItem[],
})

const newPrefGame = ref('')
const newPrefLevel = ref<string>('Gemiddeld')
const newPrefNote = ref('')
const savingProfile = ref(false)

// Wachtwoord state
const currentPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const savingPassword = ref(false)

// Gevaarlijke zone state
const confirmWipe = ref(false)
const wipingData = ref(false)
const confirmDelete = ref(false)
const deleteVerifyText = ref('')
const deletingAccount = ref(false)

async function loadLoggedInSettings() {
  if (!isAuthenticated.value) return
  loading.value = true
  try {
    const data = await fetchPlayerDashboard()
    const p = data.player
    currentDisplayName.value = p.displayName
    requestedNewName.value = p.displayName
    allowNameChange.value = Boolean(p.allowNameChange)
    pendingDisplayName.value = p.pendingDisplayName ?? null

    profileForm.username = p.username
    profileForm.age = p.age ?? null
    profileForm.bio = p.bio ?? ''
    profileForm.socials = { ...(p.socials ?? {}) }
    profileForm.gamePreferences = Array.isArray(p.gamePreferences)
      ? p.gamePreferences.map((g) => ({ ...g }))
      : []
    errorMessage.value = null
  } catch (err) {
    errorMessage.value = getReadableApiError(err, 'Kon je instellingen niet ophalen.')
  } finally {
    loading.value = false
  }
}

function addGamePreference() {
  const game = newPrefGame.value.trim()
  if (!game) return
  profileForm.gamePreferences.push({
    game,
    level: newPrefLevel.value,
    note: newPrefNote.value.trim() || undefined,
  })
  newPrefGame.value = ''
  newPrefNote.value = ''
}

function removeGamePreference(idx: number) {
  profileForm.gamePreferences.splice(idx, 1)
}

async function handleSaveProfile() {
  if (savingProfile.value) return
  savingProfile.value = true
  errorMessage.value = null
  toastMessage.value = null

  try {
    const cleanedSocials: SocialLinks = {}
    for (const [k, v] of Object.entries(profileForm.socials)) {
      if (typeof v === 'string' && v.trim()) {
        cleanedSocials[k as keyof SocialLinks] = v.trim()
      }
    }

    await updatePlayerProfile({
      username: profileForm.username.trim() || undefined,
      age: profileForm.age ? Number(profileForm.age) : null,
      bio: profileForm.bio.trim(),
      socials: cleanedSocials,
      gamePreferences: profileForm.gamePreferences,
    })

    toastMessage.value = 'Profiel, socials en game-voorkeuren opgeslagen!'
  } catch (err) {
    errorMessage.value = getReadableApiError(err, 'Profiel opslaan mislukt.')
  } finally {
    savingProfile.value = false
  }
}

async function handleRequestNameChange() {
  if (!requestedNewName.value.trim() || requestingName.value) return
  requestingName.value = true
  errorMessage.value = null
  toastMessage.value = null
  try {
    await requestPlayerNameChange(requestedNewName.value)
    pendingDisplayName.value = requestedNewName.value.trim()
    toastMessage.value =
      'Naamwijziging ingediend! De host krijgt een melding om dit goed te keuren.'
  } catch (err) {
    errorMessage.value = getReadableApiError(err, 'Naamwijziging aanvragen mislukt.')
  } finally {
    requestingName.value = false
  }
}

async function handleChangePassword() {
  if (!newPassword.value || newPassword.value !== confirmPassword.value || savingPassword.value) {
    if (newPassword.value !== confirmPassword.value) {
      errorMessage.value = 'De nieuwe wachtwoorden komen niet overeen.'
    }
    return
  }
  savingPassword.value = true
  errorMessage.value = null
  toastMessage.value = null
  try {
    await changePlayerPassword({
      currentPassword: currentPassword.value || undefined,
      newPassword: newPassword.value,
    })
    currentPassword.value = ''
    newPassword.value = ''
    confirmPassword.value = ''
    toastMessage.value = 'Wachtwoord succesvol gewijzigd!'
  } catch (err) {
    errorMessage.value = getReadableApiError(err, 'Wachtwoord wijzigen mislukt.')
  } finally {
    savingPassword.value = false
  }
}

async function handleWipePersonalData() {
  if (wipingData.value) return
  wipingData.value = true
  errorMessage.value = null
  toastMessage.value = null
  try {
    const res = await wipePlayerPersonalData()
    profileForm.age = null
    profileForm.bio = ''
    profileForm.socials = {}
    profileForm.gamePreferences = []
    currentDisplayName.value = res.nickname
    confirmWipe.value = false
    toastMessage.value = `Alle persoonlijke data gewist. Je nieuwe willekeurige nickname is ${res.nickname}.`
  } catch (err) {
    errorMessage.value = getReadableApiError(err, 'Persoonlijke data wissen mislukt.')
  } finally {
    wipingData.value = false
  }
}

async function handleDeleteOwnAccount() {
  if (deleteVerifyText.value.trim().toUpperCase() !== 'VERWIJDER' || deletingAccount.value) return
  deletingAccount.value = true
  errorMessage.value = null
  try {
    await deleteOwnAccount()
    await router.replace('/')
  } catch (err) {
    errorMessage.value = getReadableApiError(err, 'Account verwijderen mislukt.')
  } finally {
    deletingAccount.value = false
  }
}

const themeOptions: Array<{ value: ThemePreference; label: string; hint: string }> = [
  { value: 'light', label: 'Licht (Mint Groen)', hint: 'Frisse lichte achtergrond met witte kaarten' },
  { value: 'dark', label: 'Donker (Deep Emerald)', hint: 'Diep donkergroen thema voor avond / stream' },
  { value: 'system', label: 'Systeemvoorkeur', hint: 'Volgt automatisch je apparaatinstelling' },
]

onMounted(() => {
  if (isAuthenticated.value) {
    void loadLoggedInSettings()
  }
})
</script>

<template>
  <main class="container settings-page">
    <BackendStatusBanner
      :retrying="loading"
      :error-message="errorMessage"
      @retry="loadLoggedInSettings"
    />

    <section class="gd-card gd-card-pad settings-head">
      <div>
        <span class="gd-badge gd-badge-emerald">Instellingen</span>
        <h1>Settings</h1>
        <p class="sub-text">
          {{
            isAuthenticated
              ? `Beheer je thema, profielgegevens, socials, wachtwoord en privacy voor @${user?.username}.`
              : 'Kies je weergavethema (Licht, Donker of Systeem). Log in voor profiel- en privacy-instellingen.'
          }}
        </p>
      </div>

      <RouterLink v-if="!isAuthenticated" to="/login" class="gd-btn gd-btn-primary">
        Inloggen
      </RouterLink>
    </section>

    <div v-if="toastMessage" class="gd-alert gd-alert-emerald" role="status">
      <span>{{ toastMessage }}</span>
      <button type="button" class="gd-btn gd-btn-sm gd-btn-ghost" @click="toastMessage = null">
        Sluiten
      </button>
    </div>

    <!-- BASIS WEERGAVE-INSTELLING (voor iedereen, ook niet-ingelogd) -->
    <section class="gd-card gd-card-pad">
      <h2>Weergave &amp; Thema</h2>
      <p class="sub-text">
        Kies tussen het frisse lichte groenthema en het donkere emerald-thema (ook snel te wisselen via de navigatiebalk).
      </p>

      <div class="theme-options-grid">
        <button
          v-for="opt in themeOptions"
          :key="opt.value"
          type="button"
          class="theme-card"
          :class="{ 'is-active': preference === opt.value }"
          @click="setThemePreference(opt.value)"
        >
          <strong>{{ opt.label }}</strong>
          <span class="sub-text">{{ opt.hint }}</span>
        </button>
      </div>
    </section>

    <!-- ENKEL INGELOGDE SPELERS / HOST -->
    <template v-if="isAuthenticated">
      <!-- Duidelijke Privacy Waarschuwing -->
      <div class="gd-alert gd-alert-amber" role="note">
        <div>
          <strong>Let op met persoonlijke data online:</strong>
          Gegevens die je hier invult (zoals leeftijd, bio, social media-links en game-voorkeuren) kunnen door alle kijkers en deelnemers worden gelezen op het publieke leaderboard en tijdens de livestream. Deel geen privé-adres, telefoonnummer of gevoelige informatie!
        </div>
      </div>

      <div class="settings-grid">
        <!-- Naamwijziging & Wachtwoord -->
        <section class="gd-card gd-card-pad">
          <h3>Naam &amp; Beveiliging</h3>

          <div class="block-stack">
            <div class="name-change-box">
              <div class="box-head">
                <strong>Weergavenaam wijzigen</strong>
                <span
                  class="gd-badge"
                  :class="allowNameChange ? 'gd-badge-emerald' : 'gd-badge-muted'"
                >
                  {{ allowNameChange ? 'Toegestaan door host' : 'Vergrendeld door host' }}
                </span>
              </div>

              <p v-if="pendingDisplayName" class="gd-alert gd-alert-emerald">
                <span>
                  Aangevraagde naam <strong>"{{ pendingDisplayName }}"</strong> wacht op goedkeuring van de host.
                </span>
              </p>

              <p v-else-if="!allowNameChange" class="sub-text">
                Huidige naam: <strong>{{ currentDisplayName }}</strong>. Vraag de host om de schakelaar "Naam wijzigen toestaan" aan te zetten als je je naam wilt veranderen.
              </p>

              <form v-if="allowNameChange" class="inline-form" @submit.prevent="handleRequestNameChange">
                <input
                  v-model="requestedNewName"
                  type="text"
                  class="gd-input"
                  autocomplete="off"
                  placeholder="Nieuwe naam"
                  required
                />
                <button
                  type="submit"
                  class="gd-btn gd-btn-primary"
                  :disabled="requestingName || !requestedNewName.trim()"
                >
                  {{ requestingName ? 'Aanvragen...' : 'Aanvragen' }}
                </button>
              </form>
            </div>

            <form class="pw-form" @submit.prevent="handleChangePassword">
              <h4>Wachtwoord wijzigen</h4>
              <input
                type="text"
                :value="user?.username || profileForm.username"
                autocomplete="username"
                readonly
                tabindex="-1"
                aria-hidden="true"
                class="sr-only-field"
              />
              <div class="gd-field">
                <label class="gd-label" for="pw-cur">Huidig wachtwoord (indien vereist)</label>
                <input
                  id="pw-cur"
                  v-model="currentPassword"
                  type="password"
                  class="gd-input"
                  autocomplete="current-password"
                />
              </div>

              <div class="gd-field">
                <label class="gd-label" for="pw-new">Nieuw wachtwoord *</label>
                <input
                  id="pw-new"
                  v-model="newPassword"
                  type="password"
                  class="gd-input"
                  minlength="4"
                  autocomplete="new-password"
                  required
                />
              </div>

              <div class="gd-field">
                <label class="gd-label" for="pw-confirm">Bevestig nieuw wachtwoord *</label>
                <input
                  id="pw-confirm"
                  v-model="confirmPassword"
                  type="password"
                  class="gd-input"
                  minlength="4"
                  autocomplete="new-password"
                  required
                />
              </div>

              <button
                type="submit"
                class="gd-btn gd-btn-primary"
                :disabled="savingPassword || !newPassword || newPassword !== confirmPassword"
              >
                {{ savingPassword ? 'Wijzigen...' : 'Wachtwoord Opslaan' }}
              </button>
            </form>
          </div>
        </section>

        <!-- Profiel, Leeftijd, Bio, Socials & Game-voorkeuren -->
        <section class="gd-card gd-card-pad">
          <h3>Publiek Profiel, Socials &amp; Game-voorkeuren</h3>

          <form class="profile-form" @submit.prevent="handleSaveProfile">
            <div class="profile-row-2">
              <div class="gd-field">
                <label class="gd-label" for="prof-username">Gebruikersnaam</label>
                <input
                  id="prof-username"
                  v-model="profileForm.username"
                  type="text"
                  class="gd-input"
                  autocomplete="username"
                />
              </div>

              <div class="gd-field">
                <label class="gd-label" for="prof-age">Leeftijd (optioneel)</label>
                <input
                  id="prof-age"
                  v-model.number="profileForm.age"
                  type="number"
                  min="10"
                  max="120"
                  class="gd-input mono"
                  placeholder="Bijv. 21"
                />
              </div>
            </div>

            <div class="gd-field">
              <label class="gd-label" for="prof-bio">Bio / Beschrijving</label>
              <textarea
                id="prof-bio"
                v-model="profileForm.bio"
                class="gd-textarea"
                rows="2"
                placeholder="Korte bio voor kijkers..."
              />
            </div>

            <div class="socials-fieldset">
              <span class="gd-label">Social Media Links / Codes</span>
              <div class="socials-grid">
                <div v-for="plat in SOCIAL_PLATFORM_LABELS" :key="plat.key" class="gd-field">
                  <label class="gd-label" :for="`soc-${plat.key}`">{{ plat.label }}</label>
                  <input
                    :id="`soc-${plat.key}`"
                    v-model="profileForm.socials[plat.key]"
                    type="text"
                    class="gd-input"
                    :placeholder="plat.placeholder"
                  />
                </div>
              </div>
            </div>

            <!-- Game voorkeuren & ervaring -->
            <div class="prefs-fieldset">
              <span class="gd-label">Game-voorkeuren &amp; Ervaring per Game</span>

              <div class="add-pref-row">
                <input
                  v-model="newPrefGame"
                  type="text"
                  class="gd-input"
                  placeholder="Game (bijv. Minecraft, CS2, Gartic)"
                />
                <select v-model="newPrefLevel" class="gd-select pref-level-select">
                  <option v-for="lvl in GAME_PREFERENCE_LEVELS" :key="lvl" :value="lvl">
                    {{ lvl }}
                  </option>
                </select>
                <button type="button" class="gd-btn gd-btn-sm gd-btn-lime" @click="addGamePreference">
                  + Toevoegen
                </button>
              </div>

              <div v-if="profileForm.gamePreferences.length > 0" class="prefs-list">
                <div
                  v-for="(pref, idx) in profileForm.gamePreferences"
                  :key="idx"
                  class="pref-chip"
                >
                  <span>
                    <strong>{{ pref.game }}</strong>
                    <template v-if="pref.level"> — {{ pref.level }}</template>
                  </span>
                  <button
                    type="button"
                    class="gd-btn gd-btn-sm gd-btn-ghost"
                    @click="removeGamePreference(idx)"
                  >
                    ✕
                  </button>
                </div>
              </div>
            </div>

            <div class="form-footer">
              <button type="submit" class="gd-btn gd-btn-primary" :disabled="savingProfile">
                {{ savingProfile ? 'Opslaan...' : 'Alle Profielgegevens Opslaan' }}
              </button>
            </div>
          </form>
        </section>
      </div>

      <!-- Privacy & Account Verwijderen -->
      <section class="gd-card gd-card-pad danger-zone">
        <h3>Privacy &amp; Accountbeheer</h3>
        <div class="danger-actions">
          <div class="danger-box">
            <div>
              <strong>Alle persoonlijke data wissen</strong>
              <p class="sub-text">
                Wist direct je leeftijd, bio, social media-links en game-voorkeuren en verandert je naam in een willekeurige nickname.
              </p>
            </div>

            <div v-if="!confirmWipe">
              <button type="button" class="gd-btn gd-btn-amber" @click="confirmWipe = true">
                Wis Alle Persoonlijke Data
              </button>
            </div>
            <div v-else class="confirm-row">
              <button
                type="button"
                class="gd-btn gd-btn-amber"
                :disabled="wipingData"
                @click="handleWipePersonalData"
              >
                {{ wipingData ? 'Wissen...' : 'Bevestig Data Wissen' }}
              </button>
              <button type="button" class="gd-btn" @click="confirmWipe = false">Annuleer</button>
            </div>
          </div>

          <div class="danger-box">
            <div>
              <strong>Eigen account verwijderen</strong>
              <p class="sub-text">
                Verwijdert je volledige GameDay™-account permanent en logt je direct uit.
              </p>
            </div>

            <div v-if="!confirmDelete">
              <button type="button" class="gd-btn gd-btn-danger" @click="confirmDelete = true">
                Eigen Account Verwijderen
              </button>
            </div>
            <div v-else class="confirm-row">
              <input
                v-model="deleteVerifyText"
                type="text"
                class="gd-input verify-input"
                placeholder='Typ "VERWIJDER"'
              />
              <button
                type="button"
                class="gd-btn gd-btn-danger"
                :disabled="deletingAccount || deleteVerifyText.trim().toUpperCase() !== 'VERWIJDER'"
                @click="handleDeleteOwnAccount"
              >
                {{ deletingAccount ? 'Verwijderen...' : 'Definitief Verwijderen' }}
              </button>
              <button type="button" class="gd-btn" @click="confirmDelete = false; deleteVerifyText = ''">
                Annuleer
              </button>
            </div>
          </div>
        </div>
      </section>
    </template>
  </main>
</template>

<style scoped>
.settings-page {
  padding-top: 1.15rem;
  padding-bottom: 3rem;
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

.settings-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}

.settings-head h1 {
  margin-top: 0.3rem;
}

.sub-text {
  font-size: 0.88rem;
  color: var(--text-secondary);
  margin-top: 0.2rem;
}

.theme-options-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.75rem;
  margin-top: 0.9rem;
}

@media (max-width: 720px) {
  .theme-options-grid {
    grid-template-columns: 1fr;
  }
}

.theme-card {
  padding: 0.95rem 1rem;
  border-radius: var(--radius-md);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.theme-card.is-active {
  background: var(--badge-emerald-bg);
  border-color: var(--accent-primary);
  box-shadow: 0 0 0 2px rgba(16, 185, 129, 0.22);
}

.settings-grid {
  display: grid;
  grid-template-columns: 0.9fr 1.3fr;
  gap: 1.15rem;
  align-items: start;
}

@media (max-width: 960px) {
  .settings-grid {
    grid-template-columns: 1fr;
  }
}

.block-stack {
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
  margin-top: 0.85rem;
}

.name-change-box {
  padding: 0.9rem;
  border-radius: var(--radius-md);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.box-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.inline-form {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.inline-form .gd-input {
  flex: 1 1 180px;
}

.pw-form,
.profile-form {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
  margin-top: 0.8rem;
}

.profile-row-2,
.socials-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
}

@media (max-width: 640px) {
  .profile-row-2,
  .socials-grid {
    grid-template-columns: 1fr;
  }
}

.socials-fieldset,
.prefs-fieldset {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--border-subtle);
}

.add-pref-row {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.add-pref-row .gd-input {
  flex: 1 1 180px;
}

.pref-level-select {
  max-width: 170px;
}

.prefs-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.pref-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.25rem 0.45rem 0.25rem 0.7rem;
  border-radius: 999px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  font-size: 0.84rem;
}

.form-footer {
  display: flex;
  justify-content: flex-end;
}

.danger-zone h3 {
  margin-bottom: 0.85rem;
}

.danger-actions {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.danger-box {
  padding: 0.95rem;
  border-radius: var(--radius-md);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem;
  flex-wrap: wrap;
}

.confirm-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.verify-input {
  max-width: 175px;
}
</style>
