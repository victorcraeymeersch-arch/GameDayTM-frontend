<script setup lang="ts">
import { ref } from 'vue'
import { useErrorStore, type ErrorCategory } from '@/services/errorStore'

const { entries, errorCount, panelOpen, closeErrorPanel, clearErrorLog } = useErrorStore()
const copiedAll = ref(false)

function formatTimestamp(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleTimeString('nl-NL', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function categoryBadgeClass(cat: ErrorCategory): string {
  switch (cat) {
    case 'API':
    case 'RUNTIME':
      return 'gd-badge-danger'
    case 'NETWORK':
    case 'EMBED':
      return 'gd-badge-amber'
    default:
      return 'gd-badge-muted'
  }
}

async function copyAllErrors() {
  if (entries.value.length === 0) return
  const text = entries.value
    .map((e) => {
      const statusPart = e.status ? ` [HTTP ${e.status}]` : ''
      const endpointPart = e.endpoint ? ` (${e.endpoint})` : ''
      const countPart = e.count > 1 ? ` [${e.count}x]` : ''
      const detailPart = e.detail ? `\n  Detail: ${e.detail}` : ''
      return `[${e.timestamp}] [${e.category}]${statusPart} ${e.context}${endpointPart}${countPart}: ${e.message}${detailPart}`
    })
    .join('\n\n')

  try {
    await navigator.clipboard.writeText(text)
    copiedAll.value = true
    window.setTimeout(() => {
      copiedAll.value = false
    }, 2200)
  } catch {
    // Fallback: kopieer naar console als clipboard API geblokkeerd is
    console.info('[GameDay Foutlog Export]\n' + text)
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="panelOpen"
      class="error-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Foutlog en problemen"
      @click.self="closeErrorPanel"
    >
      <div class="gd-card gd-card-pad error-modal-card">
        <div class="error-modal-head">
          <div>
            <span class="gd-badge gd-badge-danger">Diagnose &amp; Foutlog</span>
            <h2>Recente Problemen ({{ errorCount }})</h2>
            <p class="error-modal-sub">
              Overzicht van API-, netwerk-, embed- en runtimefouten in deze sessie.
            </p>
          </div>

          <div class="error-modal-actions">
            <button
              v-if="errorCount > 0"
              type="button"
              class="gd-btn gd-btn-sm"
              @click="copyAllErrors"
            >
              {{ copiedAll ? 'Gekopieerd!' : 'Kopieer Log' }}
            </button>
            <button
              v-if="errorCount > 0"
              type="button"
              class="gd-btn gd-btn-sm gd-btn-danger"
              @click="clearErrorLog"
            >
              Wis Foutlog
            </button>
            <button
              type="button"
              class="gd-btn gd-btn-sm gd-btn-primary"
              @click="closeErrorPanel"
            >
              Sluiten
            </button>
          </div>
        </div>

        <div v-if="entries.length === 0" class="error-empty">
          Geen fouten geregistreerd in deze sessie. Alles draait soepel!
        </div>

        <div v-else class="error-list">
          <article v-for="entry in entries" :key="entry.id" class="error-item">
            <div class="error-item-top">
              <div class="error-badges">
                <span class="gd-badge" :class="categoryBadgeClass(entry.category)">
                  {{ entry.category }}
                </span>
                <span v-if="entry.status" class="gd-badge gd-badge-muted mono">
                  HTTP {{ entry.status }}
                </span>
                <span v-if="entry.count > 1" class="gd-badge gd-badge-amber mono">
                  {{ entry.count }}× herhaald
                </span>
              </div>
              <span class="error-time mono">{{ formatTimestamp(entry.timestamp) }}</span>
            </div>

            <div class="error-context-row">
              <strong>{{ entry.context }}</strong>
              <code v-if="entry.endpoint" class="error-endpoint mono">{{ entry.endpoint }}</code>
            </div>

            <p class="error-msg">{{ entry.message }}</p>

            <details v-if="entry.detail" class="error-detail-box">
              <summary>Technische details</summary>
              <pre class="error-detail-pre mono">{{ entry.detail }}</pre>
            </details>
          </article>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.error-modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 120;
  background: rgba(3, 14, 9, 0.72);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
}

.error-modal-card {
  width: min(780px, 100%);
  max-height: 85vh;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  border-color: var(--badge-danger-border);
}

.error-modal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.85rem;
  flex-wrap: wrap;
}

.error-modal-head h2 {
  margin-top: 0.35rem;
  font-size: 1.35rem;
}

.error-modal-sub {
  font-size: 0.86rem;
  color: var(--text-secondary);
  margin-top: 0.2rem;
}

.error-modal-actions {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.error-empty {
  padding: 1.4rem;
  border-radius: var(--radius-md);
  border: 1px dashed var(--border-subtle);
  text-align: center;
  color: var(--text-secondary);
  font-size: 0.92rem;
}

.error-list {
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  padding-right: 0.2rem;
}

.error-item {
  padding: 0.85rem 0.95rem;
  border-radius: var(--radius-md);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.error-item-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.error-badges {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.error-time {
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.error-context-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  font-size: 0.92rem;
}

.error-endpoint {
  font-size: 0.76rem;
  padding: 0.14rem 0.45rem;
  border-radius: 6px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  color: var(--text-secondary);
  word-break: break-all;
}

.error-msg {
  font-size: 0.9rem;
  color: var(--text-primary);
  line-height: 1.45;
}

.error-detail-box summary {
  cursor: pointer;
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--text-secondary);
}

.error-detail-pre {
  margin: 0.4rem 0 0;
  padding: 0.6rem;
  border-radius: var(--radius-sm);
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
  font-size: 0.74rem;
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--text-secondary);
  max-height: 140px;
  overflow-y: auto;
}
</style>
