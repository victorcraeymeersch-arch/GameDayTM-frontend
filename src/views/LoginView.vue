<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { ApiError } from '@/services/apiClient'
import { loginWithCredentials } from '@/services/authApi'
import { useSession } from '@/services/session'

const route = useRoute()
const router = useRouter()
const { expiredNotice, clearExpiredNotice } = useSession()

const username = ref('')
const password = ref('')
const showPassword = ref(false)
const submitting = ref(false)
const errorMessage = ref<string | null>(null)
const isWarmingUp = ref(false)

const redirectTarget = computed(() => {
  const raw = route.query.redirect
  if (typeof raw === 'string' && raw.startsWith('/') && !raw.startsWith('//')) {
    return raw
  }
  return null
})

const redirectExplanation = computed(() => {
  const target = redirectTarget.value
  if (!target) return null
  if (target.startsWith('/host')) {
    return 'Je hebt een HOST-account nodig om het Hostpanel te openen. Log hieronder in.'
  }
  if (target.startsWith('/speler')) {
    return 'Log in met je persoonlijke GameDay™-account (speler of HOST) om je eigen SpelersDashboard, geheime opdracht en actieve lobby-info te bekijken.'
  }
  return 'Log in om deze pagina te bekijken.'
})

async function handleLogin() {
  if (!username.value.trim() || !password.value || submitting.value) return
  submitting.value = true
  errorMessage.value = null
  isWarmingUp.value = false
  clearExpiredNotice()

  try {
    const session = await loginWithCredentials({
      username: username.value,
      password: password.value,
    })

    if (redirectTarget.value) {
      if (redirectTarget.value.startsWith('/host') && session.user.role !== 'HOST') {
        await router.replace('/speler')
      } else {
        await router.replace(redirectTarget.value)
      }
      return
    }

    await router.replace(session.user.role === 'HOST' ? '/host' : '/speler')
  } catch (err) {
    if (err instanceof ApiError && (err.isColdStart || err.isNetworkError)) {
      isWarmingUp.value = true
      errorMessage.value =
        'De backend op Render wordt wakker gemaakt of is even niet bereikbaar. Probeer het over enkele seconden opnieuw.'
    } else if (err instanceof ApiError && err.status === 401) {
      errorMessage.value = 'Ongeldige gebruikersnaam of wachtwoord.'
    } else {
      errorMessage.value = err instanceof Error ? err.message : 'Inloggen mislukt.'
    }
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <main class="container login-page">
    <section class="gd-card gd-card-pad gd-card-glow login-card">
      <div class="login-head">
        <span class="gd-badge gd-badge-emerald">24-uurs GameDay™ Sessie</span>
        <h1>Inloggen bij GameDay™</h1>
        <p class="login-sub">
          Log in met het account dat je hebt geactiveerd (speler of HOST).
        </p>
      </div>

      <div v-if="redirectExplanation && !expiredNotice" class="gd-alert gd-alert-emerald" role="status">
        <div>{{ redirectExplanation }}</div>
      </div>

      <div v-if="expiredNotice" class="gd-alert gd-alert-amber" role="alert">
        <div>
          <strong>Sessie verlopen:</strong> {{ expiredNotice }}
        </div>
      </div>

      <div
        v-if="errorMessage"
        class="gd-alert"
        :class="isWarmingUp ? 'gd-alert-amber' : 'gd-alert-danger'"
        role="alert"
      >
        <div>{{ errorMessage }}</div>
      </div>

      <form class="login-form" @submit.prevent="handleLogin">
        <div class="gd-field">
          <label class="gd-label" for="login-username">Gebruikersnaam of E-mail</label>
          <input
            id="login-username"
            v-model="username"
            type="text"
            class="gd-input"
            autocomplete="username"
            placeholder="bijv. bram of host"
            required
          />
        </div>

        <div class="gd-field">
          <label class="gd-label" for="login-password">Wachtwoord</label>
          <div class="password-wrap">
            <input
              id="login-password"
              v-model="password"
              :type="showPassword ? 'text' : 'password'"
              class="gd-input"
              autocomplete="current-password"
              placeholder="Je GameDay™ wachtwoord"
              required
            />
            <button
              type="button"
              class="gd-btn gd-btn-sm gd-btn-ghost toggle-pw"
              @click="showPassword = !showPassword"
            >
              {{ showPassword ? 'Verberg' : 'Toon' }}
            </button>
          </div>
        </div>

        <button
          type="submit"
          class="gd-btn gd-btn-primary submit-btn"
          :disabled="submitting || !username.trim() || !password"
        >
          <span v-if="submitting" class="gd-spinner" aria-hidden="true" />
          {{ submitting ? 'Bezig met inloggen...' : 'Inloggen (24 uur geldig)' }}
        </button>
      </form>

      <div class="login-foot">
        <p>
          Uitnodigingsmail of activatielink ontvangen?
          <RouterLink to="/activate" class="foot-link">Activeer je account hier →</RouterLink>
        </p>
      </div>
    </section>
  </main>
</template>

<style scoped>
.login-page {
  min-height: calc(100vh - 80px);
  display: grid;
  place-items: center;
  padding-top: 2rem;
  padding-bottom: 3rem;
}

.login-card {
  width: 100%;
  max-width: 460px;
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
}

.login-head {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.5rem;
}

.login-head h1 {
  font-size: 1.65rem;
}

.login-sub {
  font-size: 0.92rem;
  color: var(--text-secondary);
}

.login-form {
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
}

.password-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.password-wrap .gd-input {
  padding-right: 4.5rem;
}

.toggle-pw {
  position: absolute;
  right: 0.35rem;
}

.submit-btn {
  width: 100%;
  padding: 0.8rem 1rem;
  font-size: 0.98rem;
  margin-top: 0.25rem;
}

.login-foot {
  padding-top: 0.85rem;
  border-top: 1px solid var(--border-subtle);
  font-size: 0.84rem;
  color: var(--text-secondary);
}

.foot-link {
  color: var(--accent-primary);
  font-weight: 700;
  text-decoration: underline;
}
</style>
