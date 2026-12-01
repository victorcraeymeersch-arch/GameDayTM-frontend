import { apiRequest } from '@/services/apiClient'
import { saveSession } from '@/services/session'
import type { LoginCredentials, LoginResponse, StoredSession } from '@/types/gameday'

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
