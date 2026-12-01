<script setup lang="ts">
import { useApiStatus } from '@/services/apiClient'

defineProps<{
  retrying?: boolean
  errorMessage?: string | null
}>()

const emit = defineEmits<{
  retry: []
}>()

const { isBackendWaking, lastErrorMessage } = useApiStatus()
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

    <button
      type="button"
      class="gd-btn gd-btn-sm gd-btn-amber"
      :disabled="retrying"
      @click="emit('retry')"
    >
      {{ retrying ? 'Verbinden...' : 'Opnieuw proberen' }}
    </button>
  </div>

  <div
    v-else-if="errorMessage"
    class="gd-alert gd-alert-danger coldstart-banner"
    role="alert"
  >
    <span>{{ errorMessage }}</span>
    <button
      type="button"
      class="gd-btn gd-btn-sm"
      :disabled="retrying"
      @click="emit('retry')"
    >
      {{ retrying ? 'Laden...' : 'Opnieuw proberen' }}
    </button>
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
</style>
