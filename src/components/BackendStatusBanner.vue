<script setup lang="ts">
import { ref, watch } from 'vue'
import { useApiStatus } from '@/services/apiClient'
import { useErrorStore } from '@/services/errorStore'

const props = defineProps<{
  retrying?: boolean
  errorMessage?: string | null
}>()

const emit = defineEmits<{
  retry: []
  dismiss: []
}>()

const { isBackendWaking, lastErrorMessage } = useApiStatus()
const { errorCount, openErrorPanel } = useErrorStore()
const dismissedLocally = ref(false)

watch(
  () => props.errorMessage,
  () => {
    dismissedLocally.value = false
  },
)

function handleDismiss() {
  dismissedLocally.value = true
  emit('dismiss')
}
</script>

<template>
  <div
    v-if="isBackendWaking"
    class="gd-alert gd-alert-amber coldstart-banner"
    role="status"
  >
    <div class="coldstart-copy">
      <span class="gd-spinner" aria-hidden="true" />
      <div>
        <strong>Backend wordt wakker gemaakt op Render...</strong>
        <p class="coldstart-sub">
          {{
            lastErrorMessage ||
            'Dit duurt meestal 10–30 seconden bij de eerste aanvraag. Je pagina blijft gewoon bruikbaar.'
          }}
        </p>
      </div>
    </div>

    <div class="banner-actions">
      <button
        v-if="errorCount > 0"
        type="button"
        class="gd-btn gd-btn-sm"
        @click="openErrorPanel"
      >
        Foutlog ({{ errorCount }})
      </button>
      <button
        type="button"
        class="gd-btn gd-btn-sm gd-btn-amber"
        :disabled="retrying"
        @click="emit('retry')"
      >
        {{ retrying ? 'Verbinden...' : 'Opnieuw proberen' }}
      </button>
    </div>
  </div>

  <div
    v-else-if="errorMessage && !dismissedLocally"
    class="gd-alert gd-alert-danger coldstart-banner"
    role="alert"
  >
    <span>{{ errorMessage }}</span>
    <div class="banner-actions">
      <button
        v-if="errorCount > 0"
        type="button"
        class="gd-btn gd-btn-sm"
        @click="openErrorPanel"
      >
        Foutlog ({{ errorCount }})
      </button>
      <button
        type="button"
        class="gd-btn gd-btn-sm"
        :disabled="retrying"
        @click="emit('retry')"
      >
        {{ retrying ? 'Laden...' : 'Opnieuw proberen' }}
      </button>
      <button
        type="button"
        class="gd-btn gd-btn-sm gd-btn-ghost"
        aria-label="Melding sluiten"
        @click="handleDismiss"
      >
        Sluiten
      </button>
    </div>
  </div>
</template>

<style scoped>
.coldstart-banner {
  align-items: center;
  flex-wrap: wrap;
}

.coldstart-copy {
  display: flex;
  align-items: center;
  gap: 0.85rem;
}

.coldstart-sub {
  font-size: 0.84rem;
  opacity: 0.9;
  margin-top: 0.15rem;
}

.banner-actions {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}
</style>
