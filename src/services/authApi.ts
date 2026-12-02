import { ApiError, apiRequest } from '@/services/apiClient'
import { reportError } from '@/services/errorStore'
import { saveSession, updateStoredUser } from '@/services/session'
import type {
  ActivateAccountPayload,
  ActivationDetails,
  AuthUser,
  LoginCredentials,
  LoginResponse,
  StoredSession,
} from '@/types/gameday'

export async function loginWithCredentials(
  credentials: LoginCredentials,
): Promise<StoredSession> {
  const response = await apiRequest<LoginResponse>('/api/auth/login', {
    method: 'POST',
    auth: false,
    timeoutMs: 25_000,
    body: {
      username: credentials.username.trim(),
      password: credentials.password,
    },
  })

  return saveSession(response)
}

export async function fetchCurrentAuthUser(): Promise<AuthUser> {
  const response = await apiRequest<AuthUser | { user: AuthUser }>('/api/auth/me', {
    method: 'GET',
    auth: true,
    timeoutMs: 12_000,
    trackHealth: false,
  })

  const user = 'user' in response && response.user ? response.user : (response as AuthUser)
  updateStoredUser(user)
  return user
}

export async function fetchActivationDetails(token: string): Promise<ActivationDetails> {
  const cleanToken = token.trim()
  if (!cleanToken) {
    return { token: '', valid: false, message: 'Geen activatietoken opgegeven.' }
  }

  const encoded = encodeURIComponent(cleanToken)
  const candidates = [
    `/api/auth/activate/${encoded}`,
    `/api/auth/activate?token=${encoded}`,
    `/api/auth/invites/${encoded}`,
  ]

  for (const path of candidates) {
    try {
      const res = await apiRequest<Partial<ActivationDetails> | null>(path, {
        method: 'GET',
        auth: false,
        timeoutMs: 12_000,
        trackHealth: false,
        logError: false,
      })
      if (res) {
        return {
          token: cleanToken,
          email: res.email ?? null,
          username: res.username ?? null,
          suggestedDisplayName: res.suggestedDisplayName ?? null,
          valid: res.valid !== false,
          alreadyActivated: Boolean(res.alreadyActivated),
          expiresAt: res.expiresAt ?? null,
          message: res.message ?? null,
        }
      }
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        continue
      }
      if (err instanceof ApiError && (err.status === 400 || err.status === 410)) {
        return {
          token: cleanToken,
          valid: false,
          message: err.message || 'Deze activatielink is ongeldig of verlopen.',
        }
      }
      reportError(err, {
        category: err instanceof ApiError && err.isNetworkError ? 'NETWORK' : 'API',
        context: 'Uitnodigingsgegevens ophalen',
        endpoint: path,
        showBanner: false,
      })
      throw err
    }
  }

  // Als GET-preview endpoint nog niet apart bestaat op de backend, laat het formulier toe
  return {
    token: cleanToken,
    valid: true,
    message: null,
  }
}

export async function activateAccount(
  payload: ActivateAccountPayload,
): Promise<StoredSession | null> {
  const cleanToken = payload.token.trim()
  const body = {
    token: cleanToken,
    displayName: payload.displayName.trim(),
    name: payload.displayName.trim(),
    username: payload.username?.trim() || undefined,
    password: payload.password,
    acceptedTerms: payload.acceptedTerms,
    termsAccepted: payload.acceptedTerms,
    age: payload.age ?? undefined,
    bio: payload.bio?.trim() || undefined,
  }

  const candidates = [
    '/api/auth/activate',
    `/api/auth/activate/${encodeURIComponent(cleanToken)}`,
    '/api/auth/accept-invite',
  ]

  let lastError: unknown
  for (const path of candidates) {
    try {
      const res = await apiRequest<Partial<LoginResponse> | null>(path, {
        method: 'POST',
        auth: false,
        timeoutMs: 25_000,
        logError: false,
        body,
      })
      if (res?.token && res?.user) {
        return saveSession(res as LoginResponse)
      }
      // Fallback: als backend activeerde zonder token terug te sturen, log in als username opgegeven is
      if (payload.username?.trim()) {
        return await loginWithCredentials({
          username: payload.username.trim(),
          password: payload.password,
        })
      }
      return null
    } catch (err) {
      lastError = err
      if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
        continue
      }
      reportError(err, {
        category: err instanceof ApiError && err.isNetworkError ? 'NETWORK' : 'API',
        context: 'Account activeren',
        endpoint: path,
        showBanner: false,
      })
      throw err
    }
  }

  const finalErr =
    lastError instanceof Error
      ? lastError
      : new Error('Account activatie mislukt. Controleer je activatielink.')
  reportError(finalErr, {
    category: 'API',
    context: 'Account activeren',
    endpoint: '/api/auth/activate',
    showBanner: false,
  })
  throw finalErr
}
