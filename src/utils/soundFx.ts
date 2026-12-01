import { ref } from 'vue'

const MUTE_STORAGE_KEY = 'gd_sound_muted'

function readInitialMute(): boolean {
  try {
    return localStorage.getItem(MUTE_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

const isMuted = ref<boolean>(readInitialMute())
let audioCtx: AudioContext | null = null

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (Ctor) {
      audioCtx = new Ctor()
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => undefined)
  }
  return audioCtx
}

function playTone(freq: number, durationSec: number, type: OscillatorType, gainLevel: number, delaySec = 0) {
  if (isMuted.value) return
  const ctx = getAudioContext()
  if (!ctx) return

  try {
    const now = ctx.currentTime + delaySec
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    osc.type = type
    osc.frequency.setValueAtTime(freq, now)

    gain.gain.setValueAtTime(0.001, now)
    gain.gain.exponentialRampToValueAtTime(gainLevel, now + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec)

    osc.connect(gain)
    gain.connect(ctx.destination)

    osc.start(now)
    osc.stop(now + durationSec + 0.02)
  } catch {
    // ignore autoplay restriction errors
  }
}

export function playPointChime(): void {
  playTone(587.33, 0.14, 'triangle', 0.08, 0)
  playTone(880, 0.22, 'triangle', 0.09, 0.09)
}

export function playSabotageBuzz(): void {
  playTone(220, 0.18, 'sawtooth', 0.06, 0)
  playTone(164.81, 0.28, 'sawtooth', 0.06, 0.14)
}

export function useSoundEffects() {
  function toggleMute() {
    isMuted.value = !isMuted.value
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, String(isMuted.value))
    } catch {
      // ignore
    }
  }

  return {
    isMuted,
    toggleMute,
    playPointChime,
    playSabotageBuzz,
  }
}
