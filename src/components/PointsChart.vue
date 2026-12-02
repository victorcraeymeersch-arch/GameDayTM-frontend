<script setup lang="ts">
import { computed, ref } from 'vue'
import type { PointsHistoryPoint } from '@/types/gameday'
import { formatSignedPoints } from '@/utils/formatters'

const props = withDefaults(
  defineProps<{
    pointsHistory: PointsHistoryPoint[]
    title?: string
    subtitle?: string
    height?: number
  }>(),
  {
    title: 'Puntenverloop',
    subtitle: '',
    height: 230,
  },
)

const activeIndex = ref<number | null>(null)

interface NormalizedChartPoint {
  label: string
  fullTitle: string
  cumulative: number
  delta: number
  timestampLabel: string
  category: string | null
}

function formatPointTimestamp(ts?: string): string {
  if (!ts) return ''
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('nl-NL', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const normalizedData = computed<NormalizedChartPoint[]>(() =>
  props.pointsHistory.map((p, idx) => {
    const cumulative = Number(p.cumulativeScore ?? p.points ?? 0)
    const delta = Number(p.pointsDelta ?? p.delta ?? (idx === 0 ? cumulative : 0))
    return {
      label: p.label || p.roundTitle || `Stap ${idx + 1}`,
      fullTitle: p.roundTitle || p.label || `Onderdeel ${idx + 1}`,
      cumulative: Number.isFinite(cumulative) ? cumulative : 0,
      delta: Number.isFinite(delta) ? delta : 0,
      timestampLabel: formatPointTimestamp(p.timestamp),
      category: p.category ?? p.type ?? null,
    }
  }),
)

const isEmptyState = computed(() => {
  if (normalizedData.value.length === 0) return true
  if (normalizedData.value.length === 1) {
    const only = normalizedData.value[0]
    return Boolean(only && only.cumulative === 0 && only.delta === 0)
  }
  return false
})

const svgWidth = 640
const svgHeight = computed(() => props.height)
const padLeft = 48
const padRight = 24
const padTop = 28
const padBottom = 34

const valueRange = computed(() => {
  const vals = normalizedData.value.map((d) => d.cumulative)
  const rawMin = Math.min(0, ...vals)
  const rawMax = Math.max(10, ...vals)
  const span = Math.max(10, rawMax - rawMin)
  const pad = Math.ceil(span * 0.14)
  return {
    min: rawMin < 0 ? rawMin - pad : 0,
    max: rawMax + pad,
  }
})

interface ChartCoord {
  x: number
  y: number
  point: NormalizedChartPoint
  idx: number
}

const coords = computed<ChartCoord[]>(() => {
  const list = normalizedData.value
  if (list.length === 0) return []
  const plotW = svgWidth - padLeft - padRight
  const plotH = svgHeight.value - padTop - padBottom
  const { min, max } = valueRange.value
  const range = Math.max(1, max - min)

  return list.map((point, idx) => {
    const x =
      list.length === 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (list.length - 1)) * plotW
    const ratio = (point.cumulative - min) / range
    const y = padTop + plotH - ratio * plotH
    return { x, y, point, idx }
  })
})

const zeroBaselineY = computed(() => {
  const { min, max } = valueRange.value
  const plotH = svgHeight.value - padTop - padBottom
  const range = Math.max(1, max - min)
  const ratio = (0 - min) / range
  return padTop + plotH - ratio * plotH
})

const linePath = computed(() => {
  if (coords.value.length === 0) return ''
  return coords.value
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ')
})

const areaPath = computed(() => {
  if (coords.value.length === 0) return ''
  const bottomY = zeroBaselineY.value
  const first = coords.value[0]
  const last = coords.value[coords.value.length - 1]
  if (!first || !last) return ''
  return `${linePath.value} L ${last.x.toFixed(1)} ${bottomY.toFixed(1)} L ${first.x.toFixed(1)} ${bottomY.toFixed(1)} Z`
})

const yTicks = computed(() => {
  const { min, max } = valueRange.value
  const plotH = svgHeight.value - padTop - padBottom
  const steps = 3
  const ticks: Array<{ y: number; label: string }> = []
  for (let i = 0; i <= steps; i++) {
    const ratio = i / steps
    const value = Math.round(min + (max - min) * ratio)
    const y = padTop + plotH - ratio * plotH
    ticks.push({ y, label: String(value) })
  }
  return ticks
})

const selectedCoord = computed<ChartCoord | null>(() => {
  if (coords.value.length === 0) return null
  if (activeIndex.value !== null && coords.value[activeIndex.value]) {
    return coords.value[activeIndex.value] ?? null
  }
  return coords.value[coords.value.length - 1] ?? null
})

const maxAbsDelta = computed(() => {
  const maxVal = Math.max(1, ...normalizedData.value.map((d) => Math.abs(d.delta)))
  return maxVal
})
</script>

<template>
  <div class="chart-wrap">
    <div class="chart-head">
      <div>
        <h4>{{ title }}</h4>
        <p v-if="subtitle" class="chart-sub">{{ subtitle }}</p>
      </div>

      <div v-if="!isEmptyState && selectedCoord" class="chart-pill mono">
        <span class="pill-title">{{ selectedCoord.point.fullTitle }}:</span>
        <strong>{{ selectedCoord.point.cumulative }} pt</strong>
        <span
          class="chart-delta"
          :class="selectedCoord.point.delta >= 0 ? 'is-pos' : 'is-neg'"
        >
          ({{ formatSignedPoints(selectedCoord.point.delta) }})
        </span>
        <span v-if="selectedCoord.point.timestampLabel" class="pill-time">
          • {{ selectedCoord.point.timestampLabel }}
        </span>
      </div>
    </div>

    <div class="svg-frame">
      <div v-if="isEmptyState" class="chart-empty-state">
        <strong class="mono">0 pt — Nog geen puntenverloop</strong>
        <p>
          Zodra deze speler startpunten, ronde-punten of een bonus ontvangt verschijnt hier het cumulatieve verloop.
        </p>
      </div>

      <svg
        v-else
        :viewBox="`0 0 ${svgWidth} ${svgHeight}`"
        class="chart-svg"
        role="img"
        :aria-label="title"
      >
        <defs>
          <linearGradient id="gdChartFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#10b981" stop-opacity="0.34" />
            <stop offset="100%" stop-color="#10b981" stop-opacity="0.02" />
          </linearGradient>
        </defs>

        <!-- Horizontale gridlijnen -->
        <g v-for="tick in yTicks" :key="tick.label + tick.y">
          <line
            :x1="padLeft"
            :x2="svgWidth - padRight"
            :y1="tick.y"
            :y2="tick.y"
            class="grid-line"
          />
          <text :x="padLeft - 8" :y="tick.y + 4" text-anchor="end" class="axis-label mono">
            {{ tick.label }}
          </text>
        </g>

        <!-- 0-lijn indien er negatieve waarden zijn -->
        <line
          v-if="valueRange.min < 0"
          :x1="padLeft"
          :x2="svgWidth - padRight"
          :y1="zeroBaselineY"
          :y2="zeroBaselineY"
          class="zero-line"
        />

        <!-- Enkel datapunt: duidelijke referentielijn + vlak -->
        <template v-if="coords.length === 1 && coords[0]">
          <rect
            :x="padLeft"
            :y="Math.min(coords[0].y, zeroBaselineY)"
            :width="svgWidth - padLeft - padRight"
            :height="Math.max(2, Math.abs(zeroBaselineY - coords[0].y))"
            fill="url(#gdChartFill)"
            opacity="0.55"
          />
          <line
            :x1="padLeft"
            :x2="svgWidth - padRight"
            :y1="coords[0].y"
            :y2="coords[0].y"
            class="single-ref-line"
          />
        </template>

        <!-- 2+ datapunten: Area + lijn -->
        <template v-else-if="coords.length > 1">
          <path :d="areaPath" fill="url(#gdChartFill)" />
          <path :d="linePath" fill="none" class="chart-line" />
        </template>

        <!-- Markers + waarde-labels + X-as labels -->
        <g v-for="c in coords" :key="c.idx">
          <text
            v-if="coords.length <= 6 || selectedCoord?.idx === c.idx"
            :x="c.x"
            :y="Math.max(14, c.y - 12)"
            text-anchor="middle"
            class="point-value-label mono"
          >
            {{ c.point.cumulative }} pt
          </text>
          <circle
            :cx="c.x"
            :cy="c.y"
            :r="selectedCoord?.idx === c.idx ? 7.5 : 5"
            class="chart-dot"
            :class="{ 'is-active': selectedCoord?.idx === c.idx }"
          />
          <circle
            :cx="c.x"
            :cy="c.y"
            r="16"
            fill="transparent"
            class="chart-hit"
            @mouseenter="activeIndex = c.idx"
            @click="activeIndex = c.idx"
          />
          <text
            v-if="
              coords.length <= 7 ||
              c.idx === 0 ||
              c.idx === coords.length - 1 ||
              c.idx % Math.ceil(coords.length / 5) === 0
            "
            :x="c.x"
            :y="svgHeight - 10"
            text-anchor="middle"
            class="axis-label"
          >
            {{ c.point.label }}
          </text>
        </g>
      </svg>
    </div>

    <!-- Overzicht per ronde / onderdeel (pointsDelta) -->
    <div v-if="!isEmptyState && normalizedData.length > 0" class="breakdown-box">
      <div class="breakdown-head">
        <span class="gd-label">Punten per onderdeel / ronde ({{ normalizedData.length }})</span>
        <span class="breakdown-hint">Klik of zweef over een stap om op de grafiek te inspecteren</span>
      </div>

      <div class="breakdown-list">
        <button
          v-for="(item, idx) in normalizedData"
          :key="`${idx}-${item.fullTitle}`"
          type="button"
          class="breakdown-row"
          :class="{ 'is-selected': selectedCoord?.idx === idx }"
          @mouseenter="activeIndex = idx"
          @click="activeIndex = idx"
        >
          <div class="breakdown-main">
            <div class="breakdown-title-row">
              <strong>{{ item.fullTitle }}</strong>
              <span v-if="item.category" class="gd-badge gd-badge-muted">
                {{ item.category }}
              </span>
            </div>
            <span v-if="item.timestampLabel" class="breakdown-time mono">
              {{ item.timestampLabel }}
            </span>
          </div>

          <div class="breakdown-bar-wrap" aria-hidden="true">
            <div
              class="breakdown-bar"
              :class="item.delta >= 0 ? 'is-pos' : 'is-neg'"
              :style="{ width: `${Math.max(10, Math.round((Math.abs(item.delta) / maxAbsDelta) * 100))}%` }"
            />
          </div>

          <div class="breakdown-scores mono">
            <span class="breakdown-delta" :class="item.delta >= 0 ? 'is-pos' : 'is-neg'">
              {{ formatSignedPoints(item.delta) }} pt
            </span>
            <span class="breakdown-cum">→ {{ item.cumulative }} pt</span>
          </div>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.chart-wrap {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}

.chart-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.chart-sub {
  font-size: 0.84rem;
  color: var(--text-secondary);
  margin-top: 0.15rem;
}

.chart-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.34rem 0.75rem;
  border-radius: 999px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  font-size: 0.8rem;
  color: var(--text-primary);
  flex-wrap: wrap;
}

.pill-title {
  color: var(--text-secondary);
}

.pill-time {
  font-size: 0.74rem;
  color: var(--text-secondary);
}

.chart-delta.is-pos {
  color: var(--accent-primary);
  font-weight: 700;
}

.chart-delta.is-neg {
  color: var(--accent-amber);
  font-weight: 700;
}

.svg-frame {
  width: 100%;
  border-radius: var(--radius-md);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  padding: 0.55rem;
}

.chart-empty-state {
  min-height: 140px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 0.4rem;
  padding: 1.25rem;
  color: var(--text-secondary);
}

.chart-empty-state strong {
  color: var(--text-primary);
  font-size: 0.98rem;
}

.chart-empty-state p {
  font-size: 0.86rem;
  max-width: 440px;
}

.chart-svg {
  width: 100%;
  height: auto;
  display: block;
}

.grid-line {
  stroke: var(--border-subtle);
  stroke-dasharray: 4 4;
  stroke-width: 1;
}

.zero-line {
  stroke: var(--border-strong);
  stroke-width: 1.25;
}

.single-ref-line {
  stroke: var(--accent-primary);
  stroke-width: 2.2;
  stroke-dasharray: 6 5;
}

.axis-label {
  fill: var(--text-secondary);
  font-size: 11px;
}

.point-value-label {
  fill: var(--text-primary);
  font-size: 11px;
  font-weight: 700;
}

.chart-line {
  stroke: var(--accent-primary);
  stroke-width: 3;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.chart-dot {
  fill: var(--bg-card);
  stroke: var(--accent-primary);
  stroke-width: 2.5;
  transition: r 0.15s ease;
}

.chart-dot.is-active {
  fill: var(--accent-lime);
  stroke: var(--accent-primary);
  stroke-width: 3;
}

.chart-hit {
  cursor: pointer;
}

/* Breakdown per onderdeel */
.breakdown-box {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.breakdown-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.breakdown-hint {
  font-size: 0.76rem;
  color: var(--text-secondary);
}

.breakdown-list {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.breakdown-row {
  width: 100%;
  text-align: left;
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(70px, 0.8fr) auto;
  align-items: center;
  gap: 0.75rem;
  padding: 0.55rem 0.75rem;
  border-radius: var(--radius-sm);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  transition: border-color 0.14s ease, background-color 0.14s ease;
}

.breakdown-row:hover,
.breakdown-row.is-selected {
  border-color: var(--accent-primary);
  background: var(--bg-elevated);
}

@media (max-width: 600px) {
  .breakdown-row {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .breakdown-bar-wrap {
    display: none;
  }
}

.breakdown-main {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
}

.breakdown-title-row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  font-size: 0.88rem;
}

.breakdown-title-row strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}

.breakdown-time {
  font-size: 0.74rem;
  color: var(--text-secondary);
}

.breakdown-bar-wrap {
  height: 8px;
  border-radius: 999px;
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
  overflow: hidden;
}

.breakdown-bar {
  height: 100%;
  border-radius: 999px;
}

.breakdown-bar.is-pos {
  background: var(--accent-primary);
}

.breakdown-bar.is-neg {
  background: var(--accent-amber);
}

.breakdown-scores {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.05rem;
  flex-shrink: 0;
}

.breakdown-delta {
  font-weight: 800;
  font-size: 0.9rem;
}

.breakdown-delta.is-pos {
  color: var(--accent-primary);
}

.breakdown-delta.is-neg {
  color: var(--accent-amber);
}

.breakdown-cum {
  font-size: 0.74rem;
  color: var(--text-secondary);
}
</style>
