import { computed, reactive } from 'vue'
import { reportError } from '@/services/errorStore'
import {
  SESSION_EXPIRED_MESSAGE,
  expireSession,
  getValidToken,
  verifySessionOrExpire,
} from '@/services/session'

export const DEFAULT_API_BASE_URL = 'https://gamedaytm-backend.onrender.com'

function normalizeBaseUrl(rawUrl: string | undefined): string {
  const trimmed = (rawUrl ?? '').trim()
  if (!trimmed) return DEFAULT_API_BASE_URL
  return trimmed.replace(/\/+$/, '').replace(/\/api$/i, '')
}

export const API_BASE_URL = normalizeBaseUrl(import.meta.env.VITE_API_BASE_URL)

export class ApiError extends Error {
  readonly status: number
  readonly isNetworkError: boolean
  readonly isColdStart: boolean
  readonly isSessionExpired: boolean
  readonly details?: unknown

  constructor(
    message: string,
    options: {
      status?: number
      isNetworkError?: boolean
      isColdStart?: boolean
      isSessionExpired?: boolean
      details?: unknown
    } = {},
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = options.status ?? 0
    this.isNetworkError = Boolean(options.isNetworkError)
    this.isColdStart = Boolean(options.isColdStart)
    this.isSessionExpired = Boolean(options.isSessionExpired)
    this.details = options.details
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  auth?: boolean
  timeoutMs?: number
  hostKey?: string
  /**
   * Indien false wordt een fout op deze request niet als globale backend-storing gemarkeerd.
   */
  trackHealth?: boolean
  /**
   * Indien false wordt een 404/405-probe niet direct in ErrorStore gelogd (bijv. bij fallback-routes).
   */
  logError?: boolean
}

interface ApiHealthState {
  isBackendWaking: boolean
  lastErrorMessage: string | null
  lastErrorStatus: number | null
  lastSuccessAt: string | null
  consecutiveFailures: number
}

const apiHealth = reactive<ApiHealthState>({
  isBackendWaking: false,
  lastErrorMessage: null,
  lastErrorStatus: null,
  lastSuccessAt: null,
  consecutiveFailures: 0,
})

function markBackendHealthy(): void {
  apiHealth.isBackendWaking = false
  apiHealth.lastErrorMessage = null
  apiHealth.lastErrorStatus = null
  apiHealth.lastSuccessAt = new Date().toISOString()
  apiHealth.consecutiveFailures = 0
}

function recordBackendFailure(error: ApiError): void {
  if (error.isSessionExpired) return
  if (error.isColdStart || error.isNetworkError || error.status >= 500) {
    apiHealth.isBackendWaking = true
    apiHealth.lastErrorMessage = error.message
    apiHealth.lastErrorStatus = error.status
    apiHealth.consecutiveFailures += 1
  }
}

export function clearApiHealthError(): void {
  apiHealth.isBackendWaking = false
  apiHealth.lastErrorMessage = null
  apiHealth.lastErrorStatus = null
}

export function getReadableApiError(
  error: unknown,
  fallback = 'Er ging iets mis bij het communiceren met de GameDay™ API.',
): string {
  if (error instanceof ApiError) {
    return error.message
  }
  if (error instanceof Error && error.message) {
    return error.message
  }
  return fallback
}

export function useApiStatus() {
  return {
    isBackendWaking: computed(() => apiHealth.isBackendWaking),
    lastErrorMessage: computed(() => apiHealth.lastErrorMessage),
    lastErrorStatus: computed(() => apiHealth.lastErrorStatus),
    lastSuccessAt: computed(() => apiHealth.lastSuccessAt),
    consecutiveFailures: computed(() => apiHealth.consecutiveFailures),
    clearApiHealthError,
  }
}

export function buildApiUrl(path: string): string {
  const collapsedSlashes = path.trim().replace(/\/{2,}/g, '/')
  const withLeadingSlash = collapsedSlashes.startsWith('/')
    ? collapsedSlashes
    : `/${collapsedSlashes}`
  const normalizedPath = withLeadingSlash.replace(/^\/api\/api(\/|$)/i, '/api$1')
  return `${API_BASE_URL}${normalizedPath}`
}

function resolveHostKey(explicitHostKey?: string): string | null {
  if (explicitHostKey?.trim()) return explicitHostKey.trim()
  const envKey = import.meta.env.VITE_HOST_KEY?.trim()
  if (envKey) return envKey
  try {
    const storedKey = localStorage.getItem('hostKey')?.trim()
    return storedKey || null
  } catch {
    return null
  }
}

async function parseErrorBody(response: Response): Promise<{ message?: string; details?: unknown }> {
  try {
    const text = await response.text()
    if (!text) return {}
    const parsed = JSON.parse(text) as { message?: string; error?: string; details?: unknown }
    return {
      message: parsed.message ?? parsed.error,
      details: parsed,
    }
  } catch {
    return {}
  }
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const {
    method = 'GET',
    body,
    auth = true,
    timeoutMs = 15_000,
    hostKey,
    trackHealth = true,
    logError = true,
  } = options

  let token: string | null = null
  if (auth) {
    const valid = verifySessionOrExpire()
    token = getValidToken()
    if (!valid || !token) {
      throw new ApiError(SESSION_EXPIRED_MESSAGE, {
        status: 401,
        isSessionExpired: true,
      })
    }
  }

  const controller = new AbortController()
  const timerId = window.setTimeout(() => controller.abort(), timeoutMs)

  const headers: Record<string, string> = {
    Accept: 'application/json',
  }

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  const resolvedUrl = buildApiUrl(path)
  const effectiveHostKey = resolveHostKey(hostKey)
  if (effectiveHostKey && (hostKey || resolvedUrl.includes('/api/host'))) {
    headers['X-Host-Key'] = effectiveHostKey
  }

  try {
    const response = await fetch(resolvedUrl, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })

    if (!response.ok) {
      const errorData = await parseErrorBody(response)
      const isWarmupStatus = response.status === 502 || response.status === 503 || response.status === 504
      const isServerError = response.status >= 500

      if (response.status === 401 && auth) {
        expireSession(SESSION_EXPIRED_MESSAGE)
        throw new ApiError(SESSION_EXPIRED_MESSAGE, {
          status: 401,
          isSessionExpired: true,
          details: errorData.details,
        })
      }

      const apiError = new ApiError(
        errorData.message ??
          (isWarmupStatus
            ? 'De server wordt opgestart op Render. Probeer het zo opnieuw.'
            : isServerError
              ? `Tijdelijke serverfout (${response.status}). Polling vertraagt automatisch.`
              : `API-fout (${response.status})`),
        {
          status: response.status,
          isColdStart: isWarmupStatus,
          details: errorData.details,
        },
      )

      if (trackHealth) {
        recordBackendFailure(apiError)
      }
      if (logError) {
        reportError(apiError, {
          category: 'API',
          context: `${method} ${path}`,
          endpoint: resolvedUrl,
          status: response.status,
          showBanner: false,
        })
      }
      throw apiError
    }

    if (trackHealth) {
      markBackendHealthy()
    }

    if (response.status === 204) {
      return undefined as T
    }

    const contentType = response.headers.get('content-type') ?? ''
    if (!contentType.includes('application/json')) {
      const text = await response.text()
      return (text ? JSON.parse(text) : undefined) as T
    }

    return (await response.json()) as T
  } catch (error) {
    if (error instanceof ApiError) {
      throw error
    }

    const isAbort = error instanceof DOMException && error.name === 'AbortError'
    const networkError = new ApiError(
      isAbort
        ? 'Backend reageert traag (mogelijk Render cold-start).'
        : 'Kan geen verbinding maken met de GameDay™ backend.',
      {
        status: 0,
        isNetworkError: true,
        isColdStart: true,
        details: error,
      },
    )

    if (trackHealth) {
      recordBackendFailure(networkError)
    }
    if (logError) {
      reportError(networkError, {
        category: 'NETWORK',
        context: `${method} ${path}`,
        endpoint: resolvedUrl,
        status: 0,
        showBanner: false,
      })
    }
    throw networkError
  } finally {
    window.clearTimeout(timerId)
  }
}
