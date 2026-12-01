import { apiRequest } from '@/services/apiClient'
import { saveSession, updateStoredUser } from '@/services/session'
import type { AuthUser, LoginCredentials, LoginResponse, StoredSession } from '@/types/gameday'

export async function loginWithCredentials(
  credentials: LoginCredentials,
): Promise<StoredSession> {
  const response = await apiRequest<LoginResponse>('/api/auth/login', {
    method: 'POST',
    auth: false,
    timeoutMs: 25_000, // extra ruimte bij Render cold-start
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
