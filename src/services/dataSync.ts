import { ref } from 'vue'

const SYNC_CHANNEL_NAME = 'gameday_data_sync_v1'
const SYNC_EVENT_NAME = 'gameday:data-updated'

const lastMutationAt = ref<number>(0)

let channel: BroadcastChannel | null = null
try {
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(SYNC_CHANNEL_NAME)
  }
} catch {
  channel = null
}

export function notifyDataUpdated(source = 'mutation'): void {
  const ts = Date.now()
  lastMutationAt.value = ts

  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(SYNC_EVENT_NAME, { detail: { source, ts } }))
    } catch {
      // ignore
    }
  }

  if (channel) {
    try {
      channel.postMessage({ source, ts })
    } catch {
      // ignore
    }
  }
}

export function subscribeDataUpdated(
  onUpdate: (info: { source: string; ts: number }) => void,
  options: { includeSameTab?: boolean } = {},
): () => void {
  const { includeSameTab = false } = options

  const onWindowEvent = (ev: Event) => {
    if (!includeSameTab) return
    const detail = (ev as CustomEvent<{ source?: string; ts?: number }>).detail
    onUpdate({ source: detail?.source ?? 'local', ts: detail?.ts ?? Date.now() })
  }

  const onChannelMessage = (ev: MessageEvent<{ source?: string; ts?: number }>) => {
    onUpdate({ source: ev.data?.source ?? 'tab', ts: ev.data?.ts ?? Date.now() })
  }

  if (typeof window !== 'undefined' && includeSameTab) {
    window.addEventListener(SYNC_EVENT_NAME, onWindowEvent)
  }
  if (channel) {
    channel.addEventListener('message', onChannelMessage)
  }

  return () => {
    if (typeof window !== 'undefined' && includeSameTab) {
      window.removeEventListener(SYNC_EVENT_NAME, onWindowEvent)
    }
    if (channel) {
      channel.removeEventListener('message', onChannelMessage)
    }
  }
}

export function useDataSyncState() {
  return {
    lastMutationAt,
  }
}
