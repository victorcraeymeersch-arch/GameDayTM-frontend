import { onMounted, onUnmounted, ref } from 'vue'
import { subscribeDataUpdated } from '@/services/dataSync'
import { reportError } from '@/services/errorStore'

export interface SmartPollingOptions {
  intervalMs: number
  maxBackoffMs?: number
  immediate?: boolean
}

/**
 * Visibility-aware polling met automatische exponential backoff bij fouten
 * zodat een slapende backend of inactief tabblad nooit onnodig wordt bestookt.
 */
export function useSmartPolling(
  task: () => Promise<boolean>,
  options: SmartPollingOptions,
) {
  const { intervalMs, maxBackoffMs = 24_000, immediate = true } = options

  const isPaused = ref(false)
  const isRunning = ref(false)
  const consecutiveErrors = ref(0)

  let timerId: number | null = null
  let unmounted = false
  let unsubscribeSync: (() => void) | null = null

  function clearTimer() {
    if (timerId !== null) {
      window.clearTimeout(timerId)
      timerId = null
    }
  }

  function nextDelayMs(): number {
    if (consecutiveErrors.value <= 0) return intervalMs
    const factor = Math.min(2 ** consecutiveErrors.value, 8)
    return Math.min(intervalMs * factor, maxBackoffMs)
  }

  function scheduleNext() {
    clearTimer()
    if (unmounted || isPaused.value) return
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return

    timerId = window.setTimeout(() => {
      void execute(false)
    }, nextDelayMs())
  }

  async function execute(manual: boolean) {
    if (unmounted) return
    if (isRunning.value && !manual) return
    if (!manual && isPaused.value) return

    isRunning.value = true
    try {
      const ok = await task()
      consecutiveErrors.value = ok ? 0 : consecutiveErrors.value + 1
    } catch (err) {
      reportError(err, {
        category: 'RUNTIME',
        context: 'Achtergrond-polling',
        showBanner: false,
      })
      consecutiveErrors.value += 1
    } finally {
      isRunning.value = false
      scheduleNext()
    }
  }

  function handleVisibilityChange() {
    if (document.visibilityState === 'hidden') {
      clearTimer()
    } else if (!isPaused.value) {
      void execute(true)
    }
  }

  function togglePause() {
    isPaused.value = !isPaused.value
    if (isPaused.value) {
      clearTimer()
    } else {
      void execute(true)
    }
  }

  function triggerNow() {
    consecutiveErrors.value = 0
    void execute(true)
  }

  onMounted(() => {
    document.addEventListener('visibilitychange', handleVisibilityChange)
    unsubscribeSync = subscribeDataUpdated(
      () => {
        if (!unmounted && !isPaused.value && !isRunning.value) {
          consecutiveErrors.value = 0
          void execute(false)
        }
      },
      { includeSameTab: true },
    )
    if (immediate) {
      void execute(true)
    } else {
      scheduleNext()
    }
  })

  onUnmounted(() => {
    unmounted = true
    clearTimer()
    document.removeEventListener('visibilitychange', handleVisibilityChange)
    unsubscribeSync?.()
    unsubscribeSync = null
  })

  return {
    isPaused,
    isRunning,
    consecutiveErrors,
    togglePause,
    triggerNow,
  }
}
