import { computed, reactive } from 'vue'
import type { AuthUser, LoginResponse, StoredSession } from '@/types/gameday'

const STORAGE_KEYS = {
  token: 'token',
  expiresAt: 'expiresAt',
  user: 'user',
} as const

const SESSION_DURATION_MS = 24 * 60 * 60 * 1000 // 24 uur (1 dag)

export const SESSION_EXPIRED_MESSAGE =
  'Je 24-uurs GameDay™-sessie is verlopen — log opnieuw in met je account.'

interface SessionState {
  token: string | null
  expiresAt: string | null
  user: AuthUser | null
  nowMs: number
  expiredNotice: string | null
}

function safeGetItem(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function safeSetItem(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

function safeRemoveItem(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    // ignore
  }
}

function readStoredUser(): AuthUser | null {
  try {
    const raw = safeGetItem(STORAGE_KEYS.user)
    if (!raw) return null
    return JSON.parse(raw) as AuthUser
  } catch {
    return null
  }
}

function clearStorage(): void {
  safeRemoveItem(STORAGE_KEYS.token)
  safeRemoveItem(STORAGE_KEYS.expiresAt)
  safeRemoveItem(STORAGE_KEYS.user)
}

export function isTimestampValid(expiresAt: string | null, referenceNow = Date.now()): boolean {
  if (!expiresAt) return false
  const expiryMs = new Date(expiresAt).getTime()
  if (Number.isNaN(expiryMs)) return false
  return referenceNow < expiryMs
}

const state = reactive<SessionState>({
  token: safeGetItem(STORAGE_KEYS.token),
  expiresAt: safeGetItem(STORAGE_KEYS.expiresAt),
  user: readStoredUser(),
  nowMs: Date.now(),
  expiredNotice: null,
})

let onExpireHandler: ((message: string) => void) | null = null
let intervalId: number | null = null

export function setOnSessionExpire(handler: (message: string) => void): void {
  onExpireHandler = handler
}

export function expireSession(message = SESSION_EXPIRED_MESSAGE): void {
  const hadSession = Boolean(state.token || state.expiresAt || state.user)
  clearStorage()
  state.token = null
  state.expiresAt = null
  state.user = null
  state.expiredNotice = message
  if (hadSession && onExpireHandler) {
    onExpireHandler(message)
  }
}

export function clearExpiredNotice(): void {
  state.expiredNotice = null
}

export function updateStoredUser(user: AuthUser): void {
  if (!user) return
  const merged = { ...(state.user ?? {}), ...user } as AuthUser
  safeSetItem(STORAGE_KEYS.user, JSON.stringify(merged))
  state.user = merged
}

export function saveSession(loginData: LoginResponse): StoredSession {
  const computedExpiresAt = new Date(Date.now() + SESSION_DURATION_MS).toISOString()
  const expiresAt =
    loginData.expiresAt && isTimestampValid(loginData.expiresAt)
      ? loginData.expiresAt
      : computedExpiresAt

  safeSetItem(STORAGE_KEYS.token, loginData.token)
  safeSetItem(STORAGE_KEYS.expiresAt, expiresAt)
  safeSetItem(STORAGE_KEYS.user, JSON.stringify(loginData.user))

  state.token = loginData.token
  state.expiresAt = expiresAt
  state.user = loginData.user
  state.nowMs = Date.now()
  state.expiredNotice = null

  return {
    token: loginData.token,
    expiresAt,
    user: loginData.user,
  }
}

export function logout(): void {
  clearStorage()
  state.token = null
  state.expiresAt = null
  state.user = null
  state.expiredNotice = null
}

/**
 * Controleert of de huidige sessie nog binnen de 24 uur valt.
 * Logt automatisch uit en toont een melding zodra de sessie verlopen is.
 */
export function verifySessionOrExpire(): boolean {
  state.nowMs = Date.now()

  if (!state.token || !state.expiresAt || !state.user) {
    if (state.token || state.expiresAt || state.user) {
      clearStorage()
      state.token = null
      state.expiresAt = null
      state.user = null
    }
    return false
  }

  if (!isTimestampValid(state.expiresAt, state.nowMs)) {
    expireSession(SESSION_EXPIRED_MESSAGE)
    return false
  }

  return true
}

export function getValidToken(): string | null {
  if (!verifySessionOrExpire()) return null
  return state.token
}

export function formatRemainingSession(expiresAt: string | null, nowMs: number): string {
  if (!expiresAt) return ''
  const diffMs = new Date(expiresAt).getTime() - nowMs
  if (Number.isNaN(diffMs) || diffMs <= 0) return 'Sessie verlopen'

  const totalMinutes = Math.floor(diffMs / 60_000)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60

  if (hours <= 0 && minutes <= 0) {
    return 'Sessie nog < 1m geldig'
  }
  if (hours <= 0) {
    return `Sessie nog ${minutes}m geldig`
  }
  return `Sessie nog ${hours}u ${minutes}m geldig`
}

export function startSessionMonitor(): void {
  if (intervalId !== null) return
  verifySessionOrExpire()
  intervalId = window.setInterval(() => {
    verifySessionOrExpire()
  }, 15_000)
}

export function stopSessionMonitor(): void {
  if (intervalId !== null) {
    window.clearInterval(intervalId)
    intervalId = null
  }
}

// Direct initialisatiecheck bij laden van module (voor het geval een oude sessie is verlopen)
verifySessionOrExpire()

export function useSession() {
  const isAuthenticated = computed(() =>
    Boolean(state.token && state.user && isTimestampValid(state.expiresAt, state.nowMs)),
  )
  const isHost = computed(() => isAuthenticated.value && state.user?.role === 'HOST')
  const remainingLabel = computed(() =>
    isAuthenticated.value ? formatRemainingSession(state.expiresAt, state.nowMs) : '',
  )

  return {
    state,
    isAuthenticated,
    isHost,
    remainingLabel,
    user: computed(() => state.user),
    expiredNotice: computed(() => state.expiredNotice),
    saveSession,
    logout,
    expireSession,
    clearExpiredNotice,
    verifySessionOrExpire,
  }
}
