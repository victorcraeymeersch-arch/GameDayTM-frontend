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
    height: 220,
  },
)

const activeIndex = ref<number | null>(null)

const safeData = computed<PointsHistoryPoint[]>(() =>
  props.pointsHistory.length > 0
    ? props.pointsHistory
    : [{ label: 'Start', points: 0, delta: 0, roundTitle: 'Start van GameDay™' }],
)

const svgWidth = 640
const svgHeight = computed(() => props.height)
const padLeft = 48
const padRight = 22
const padTop = 22
const padBottom = 34

const valueRange = computed(() => {
  const vals = safeData.value.map((d) => d.points)
  const rawMin = Math.min(0, ...vals)
  const rawMax = Math.max(10, ...vals)
  const span = Math.max(10, rawMax - rawMin)
  const pad = Math.ceil(span * 0.12)
  return {
    min: rawMin < 0 ? rawMin - pad : 0,
    max: rawMax + pad,
  }
})

interface ChartCoord {
  x: number
  y: number
  point: PointsHistoryPoint
  idx: number
}

const coords = computed<ChartCoord[]>(() => {
  const list = safeData.value
  const plotW = svgWidth - padLeft - padRight
  const plotH = svgHeight.value - padTop - padBottom
  const { min, max } = valueRange.value
  const range = Math.max(1, max - min)

  return list.map((point, idx) => {
    const x =
      list.length === 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (list.length - 1)) * plotW
    const ratio = (point.points - min) / range
    const y = padTop + plotH - ratio * plotH
    return { x, y, point, idx }
  })
})

const linePath = computed(() => {
  if (coords.value.length === 0) return ''
  return coords.value
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ')
})

const areaPath = computed(() => {
  if (coords.value.length === 0) return ''
  const bottomY = svgHeight.value - padBottom
  const first = coords.value[0]
  const last = coords.value[coords.value.length - 1]
  if (!first || !last) return ''
  return `${linePath.value} L ${last.x.toFixed(1)} ${bottomY} L ${first.x.toFixed(1)} ${bottomY} Z`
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
</script>

<template>
  <div class="chart-wrap">
    <div class="chart-head">
      <div>
        <h4>{{ title }}</h4>
        <p v-if="subtitle" class="chart-sub">{{ subtitle }}</p>
      </div>

      <div v-if="selectedCoord" class="chart-pill mono">
        <span>{{ selectedCoord.point.roundTitle || selectedCoord.point.label }}:</span>
        <strong>{{ selectedCoord.point.points }} pt</strong>
        <span
          v-if="typeof selectedCoord.point.delta === 'number'"
          class="chart-delta"
          :class="selectedCoord.point.delta >= 0 ? 'is-pos' : 'is-neg'"
        >
          ({{ formatSignedPoints(selectedCoord.point.delta) }})
        </span>
      </div>
    </div>

    <div class="svg-frame">
      <svg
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

        <!-- Area + lijn -->
        <path v-if="coords.length > 1" :d="areaPath" fill="url(#gdChartFill)" />
        <path v-if="coords.length > 1" :d="linePath" fill="none" class="chart-line" />

        <!-- Punten + X labels -->
        <g v-for="c in coords" :key="c.idx">
          <circle
            :cx="c.x"
            :cy="c.y"
            :r="selectedCoord?.idx === c.idx ? 7 : 4.5"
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
  </div>
</template>

<style scoped>
.chart-wrap {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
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
  padding: 0.32rem 0.7rem;
  border-radius: 999px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  font-size: 0.8rem;
  color: var(--text-primary);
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
  padding: 0.5rem;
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

.axis-label {
  fill: var(--text-secondary);
  font-size: 11px;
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
</style>
