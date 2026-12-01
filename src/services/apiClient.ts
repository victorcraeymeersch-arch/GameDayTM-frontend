import {
  SESSION_EXPIRED_MESSAGE,
  expireSession,
  getValidToken,
  verifySessionOrExpire,
} from '@/services/session'

const RAW_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').trim()
export const API_BASE_URL = RAW_BASE_URL.replace(/\/+$/, '')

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
}

function buildUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  return `${API_BASE_URL}${normalizedPath}`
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
  const { method = 'GET', body, auth = true, timeoutMs = 15_000 } = options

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

  try {
    const response = await fetch(buildUrl(path), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })

    if (!response.ok) {
      const errorData = await parseErrorBody(response)
      const isWarmupStatus = response.status === 502 || response.status === 503 || response.status === 504

      if (response.status === 401 && auth) {
        expireSession(SESSION_EXPIRED_MESSAGE)
        throw new ApiError(SESSION_EXPIRED_MESSAGE, {
          status: 401,
          isSessionExpired: true,
          details: errorData.details,
        })
      }

      throw new ApiError(
        errorData.message ??
          (isWarmupStatus
            ? 'De server wordt opgestart op Render. Probeer het zo opnieuw.'
            : `API-fout (${response.status})`),
        {
          status: response.status,
          isColdStart: isWarmupStatus,
          details: errorData.details,
        },
      )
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
    throw new ApiError(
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
  } finally {
    window.clearTimeout(timerId)
  }
}
