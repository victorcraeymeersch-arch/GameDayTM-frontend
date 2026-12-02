import { computed, ref } from 'vue'

export type ThemePreference = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

const THEME_STORAGE_KEY = 'gameday_theme'

function readStoredTheme(): ThemePreference {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY)
    if (raw === 'light' || raw === 'dark' || raw === 'system') {
      return raw
    }
  } catch {
    // ignore storage errors
  }
  return 'light'
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

const preference = ref<ThemePreference>(readStoredTheme())
const systemTheme = ref<ResolvedTheme>(getSystemTheme())

const effectiveTheme = computed<ResolvedTheme>(() =>
  preference.value === 'system' ? systemTheme.value : preference.value,
)

function applyThemeToDocument(theme: ResolvedTheme): void {
  if (typeof document === 'undefined') return
  document.documentElement.setAttribute('data-theme', theme)
  document.documentElement.style.colorScheme = theme

  const metaTheme = document.querySelector('meta[name="theme-color"]')
  if (metaTheme) {
    metaTheme.setAttribute('content', theme === 'dark' ? '#07130E' : '#F3FBF6')
  }
}

let mediaQueryListenerBound = false

function bindSystemListener(): void {
  if (mediaQueryListenerBound || typeof window === 'undefined' || !window.matchMedia) return
  mediaQueryListenerBound = true
  const mq = window.matchMedia('(prefers-color-scheme: dark)')
  const update = (e: MediaQueryListEvent | MediaQueryList) => {
    systemTheme.value = e.matches ? 'dark' : 'light'
    applyThemeToDocument(effectiveTheme.value)
  }
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', update)
  }
}

export function initTheme(): void {
  bindSystemListener()
  applyThemeToDocument(effectiveTheme.value)
}

export function setThemePreference(next: ThemePreference): void {
  preference.value = next
  try {
    localStorage.setItem(THEME_STORAGE_KEY, next)
  } catch {
    // ignore
  }
  applyThemeToDocument(effectiveTheme.value)
}

export function toggleLightDark(): void {
  const next: ThemePreference = effectiveTheme.value === 'dark' ? 'light' : 'dark'
  setThemePreference(next)
}

// Direct initialiseren bij module-load zodat er geen witte flits optreedt
initTheme()

export function useTheme() {
  return {
    preference,
    effectiveTheme,
    isDark: computed(() => effectiveTheme.value === 'dark'),
    setThemePreference,
    toggleLightDark,
  }
}
