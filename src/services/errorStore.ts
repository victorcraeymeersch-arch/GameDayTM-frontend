import { computed, reactive, ref } from 'vue'
import type { App } from 'vue'

export type ErrorCategory = 'API' | 'NETWORK' | 'RUNTIME' | 'EMBED' | 'UI'

export interface AppErrorEntry {
  id: string
  timestamp: string
  category: ErrorCategory
  context: string
  endpoint?: string
  status?: number
  message: string
  detail?: string
  count: number
}

export interface ReportErrorOptions {
  category?: ErrorCategory
  context?: string
  endpoint?: string
  status?: number
  detail?: string
  /**
   * Als true (standaard) wordt een niet-blokkerende foutbanner getoond.
   * Zet op false als de view zelf al een inline banner rendert of bij stille achtergrond-embeds.
   */
  showBanner?: boolean
}

const ERROR_STORAGE_KEY = 'gameday_error_log_v1'
const MAX_STORED_ERRORS = 30
const DEDUPE_WINDOW_MS = 60_000

const reportedErrorObjects = new WeakSet<object>()

function loadStoredErrors(): AppErrorEntry[] {
  try {
    const raw = sessionStorage.getItem(ERROR_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as AppErrorEntry[]
    return Array.isArray(parsed) ? parsed.slice(0, MAX_STORED_ERRORS) : []
  } catch {
    return []
  }
}

function saveStoredErrors(list: AppErrorEntry[]): void {
  try {
    sessionStorage.setItem(ERROR_STORAGE_KEY, JSON.stringify(list.slice(0, MAX_STORED_ERRORS)))
  } catch {
    // ignore storage quota / privacy mode
  }
}

const state = reactive<{
  entries: AppErrorEntry[]
  activeBannerId: string | null
}>({
  entries: loadStoredErrors(),
  activeBannerId: null,
})

const panelOpen = ref(false)

export function markErrorHandledInStore(error: unknown): void {
  if (error && typeof error === 'object') {
    reportedErrorObjects.add(error)
  }
}

export function isErrorHandledInStore(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && reportedErrorObjects.has(error))
}

function extractMessage(error: unknown): { message: string; detail?: string; status?: number } {
  if (error && typeof error === 'object') {
    const anyErr = error as {
      message?: unknown
      status?: unknown
      stack?: unknown
      details?: unknown
    }
    const msg =
      typeof anyErr.message === 'string' && anyErr.message.trim()
        ? anyErr.message.trim()
        : 'Er is een onbekende fout opgetreden.'
    const status = typeof anyErr.status === 'number' ? anyErr.status : undefined
    let detail: string | undefined
    if (typeof anyErr.stack === 'string' && anyErr.stack.trim()) {
      detail = anyErr.stack.split('\n').slice(0, 4).join('\n')
    } else if (anyErr.details !== undefined) {
      try {
        detail = JSON.stringify(anyErr.details)
      } catch {
        detail = String(anyErr.details)
      }
    }
    return { message: msg, detail, status }
  }
  if (typeof error === 'string' && error.trim()) {
    return { message: error.trim() }
  }
  return { message: 'Er is een onbekende fout opgetreden.' }
}

export function reportError(
  error: unknown,
  options: ReportErrorOptions = {},
): AppErrorEntry | null {
  if (error && typeof error === 'object') {
    const anyErr = error as { isSessionExpired?: boolean }
    if (anyErr.isSessionExpired) {
      return null
    }
  }

  const extracted = extractMessage(error)
  const category: ErrorCategory = options.category ?? 'RUNTIME'
  const context = options.context?.trim() || 'Applicatie'
  const endpoint = options.endpoint?.trim() || undefined
  const status = options.status ?? extracted.status
  const message = extracted.message
  const detail = options.detail ?? extracted.detail
  const showBanner = options.showBanner !== false

  markErrorHandledInStore(error)

  const now = Date.now()
  const existing = state.entries.find((item) => {
    const itemMs = new Date(item.timestamp).getTime() || 0
    return (
      now - itemMs < DEDUPE_WINDOW_MS &&
      item.category === category &&
      item.context === context &&
      item.endpoint === endpoint &&
      item.message === message
    )
  })

  if (existing) {
    existing.count += 1
    existing.timestamp = new Date(now).toISOString()
    saveStoredErrors(state.entries)

    if (showBanner) {
      state.activeBannerId = existing.id
    }

    // Voorkom eindeloze console-spam bij herhaalde polling-fouten
    if (existing.count === 2 || existing.count % 5 === 0) {
      console.warn(
        `[GameDay ErrorStore] (${existing.category}) ${existing.context}: ${existing.message} (herhaald ${existing.count}×)`,
      )
    }
    return existing
  }

  const entry: AppErrorEntry = {
    id: `err-${now}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date(now).toISOString(),
    category,
    context,
    endpoint,
    status,
    message,
    detail,
    count: 1,
  }

  state.entries.unshift(entry)
  if (state.entries.length > MAX_STORED_ERRORS) {
    state.entries.length = MAX_STORED_ERRORS
  }
  saveStoredErrors(state.entries)

  if (showBanner) {
    state.activeBannerId = entry.id
  }

  console.error(
    `[GameDay ErrorStore] [${entry.category}] ${entry.context}${entry.endpoint ? ` (${entry.endpoint})` : ''}: ${entry.message}`,
    detail ?? error,
  )

  return entry
}

export function dismissErrorBanner(): void {
  state.activeBannerId = null
}

export function clearErrorLog(): void {
  state.entries.splice(0, state.entries.length)
  state.activeBannerId = null
  saveStoredErrors([])
}

export function openErrorPanel(): void {
  panelOpen.value = true
}

export function closeErrorPanel(): void {
  panelOpen.value = false
}

export function toggleErrorPanel(): void {
  panelOpen.value = !panelOpen.value
}

let globalHandlersInstalled = false

export function installGlobalErrorHandlers(app: App): void {
  if (globalHandlersInstalled) return
  globalHandlersInstalled = true

  app.config.errorHandler = (err, instance, info) => {
    const compName =
      (instance?.$options as { name?: string; __name?: string } | undefined)?.name ||
      (instance?.$options as { __name?: string } | undefined)?.__name ||
      'Component'
    reportError(err, {
      category: 'RUNTIME',
      context: `${compName} (${info})`,
      showBanner: true,
    })
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('error', (event) => {
      if (isErrorHandledInStore(event.error)) return
      const errObj = event.error ?? event.message ?? 'Onverwachte scriptfout'
      reportError(errObj, {
        category: 'RUNTIME',
        context: event.filename ? `Runtime (${event.filename}:${event.lineno})` : 'Browser runtime',
        showBanner: true,
      })
    })

    window.addEventListener('unhandledrejection', (event) => {
      if (isErrorHandledInStore(event.reason)) return
      reportError(event.reason, {
        category: 'RUNTIME',
        context: 'Onverwerkte belofte (Promise)',
        showBanner: true,
      })
    })
  }
}

export function useErrorStore() {
  const entries = computed(() => state.entries)
  const errorCount = computed(() => state.entries.length)
  const latestBannerError = computed<AppErrorEntry | null>(() => {
    if (!state.activeBannerId) return null
    return state.entries.find((e) => e.id === state.activeBannerId) ?? null
  })

  return {
    entries,
    errorCount,
    latestBannerError,
    panelOpen,
    reportError,
    dismissErrorBanner,
    clearErrorLog,
    openErrorPanel,
    closeErrorPanel,
    toggleErrorPanel,
  }
}
