<script setup lang="ts">
import { computed } from 'vue'
import { useSpellingApp } from '../appContext'

const { t, locale, heatDays, activityLoading, dayStreak, bestDayStreak } = useSpellingApp()
const levels = [0, 1, 2, 3, 4]
const dateLabel = computed(() => new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }))
const monthLabel = computed(() => new Intl.DateTimeFormat(locale.value, { month: 'short' }))
const calendar = computed(() => {
  const first = heatDays.value[0]
  if (!first) return []
  const start = (new Date(`${first.date}T12:00:00`).getDay() + 6) % 7
  return heatDays.value.map((day, index) => {
    const date = new Date(`${day.date}T12:00:00`)
    const slot = start + index
    const row = slot % 7 + 1
    return {
      ...day,
      row,
      column: Math.floor(slot / 7) + 1,
      month: row === 1 && date.getDate() <= 7 ? monthLabel.value.format(date) : '',
      label: `${dateLabel.value.format(date)} · ${t('wordsTyped')}: ${day.total}`,
      level: day.total >= 10 ? 4 : day.total >= 5 ? 3 : day.total >= 2 ? 2 : day.total > 0 ? 1 : 0,
    }
  })
})
const activeDays = computed(() => calendar.value.filter(day => day.total > 0).reverse())
</script>

<template>
  <section class="panel activity-calendar" aria-labelledby="activity-title" :aria-busy="activityLoading && !calendar.length">
    <div class="activity-header">
      <div>
        <h2 id="activity-title">{{ t('activity') }}</h2>
        <p class="muted">{{ t('activityWindow') }}</p>
      </div>
      <dl class="activity-metrics">
        <div><dt>{{ t('currentDayStreak') }}</dt><dd>{{ dayStreak }}</dd></div>
        <div><dt>{{ t('bestDayStreak') }}</dt><dd>{{ bestDayStreak }}</dd></div>
      </dl>
    </div>
    <div class="calendar-grid" aria-hidden="true">
      <template v-for="day in calendar" :key="day.date">
        <span v-if="day.month" class="calendar-month" :style="{ gridColumn: day.column }">{{ day.month }}</span>
        <span class="calendar-cell" :class="['activity-level-' + day.level, { 'calendar-today': day === calendar.at(-1) }]"
          :style="{ gridColumn: day.column, gridRow: day.row + 1 }" :title="day.label"></span>
      </template>
    </div>
    <div class="activity-caption">
      <p class="muted" role="status">
        {{ calendar.length ? activeDays.length ? `${t('activeDays')}: ${activeDays.length}` : t('noActivity') : activityLoading ? t('loadingActivity') : t('activityUnavailable') }}
      </p>
      <div class="activity-legend" aria-hidden="true">
        {{ t('less') }} <span v-for="level in levels" :key="level" class="calendar-cell" :class="'activity-level-' + level"></span> {{ t('more') }}
      </div>
    </div>
    <details v-if="activeDays.length" class="activity-days">
      <summary>{{ t('activityDetails') }}</summary>
      <ul><li v-for="day in activeDays" :key="day.date">{{ day.label }}</li></ul>
    </details>
  </section>
</template>

<style scoped>
.activity-calendar {
  --cell-gap: clamp(2px, .34vw, 4px);
  display:grid; align-content:start; gap:14px; container-type:inline-size;
}
.activity-header { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:start; gap:12px; }
.activity-header h2 { margin-bottom:4px; }
.activity-metrics { display:flex; gap:14px; margin:0; font-size:12px; }
.activity-metrics div { display:grid; grid-template-areas:'value' 'label'; }
.activity-metrics dt { grid-area:label; }
.activity-metrics dd { grid-area:value; margin:0; color:var(--text-h); font-weight:700; font-size:1.55rem; font-variant-numeric:tabular-nums; line-height:1.1; }
.calendar-grid {
  --cell: min(20px, calc((100cqw - 26 * var(--cell-gap)) / 27));
  display:grid; gap:var(--cell-gap);
  grid-template-columns:repeat(27, var(--cell));
  grid-template-rows:1.25rem repeat(7, var(--cell));
}
.calendar-month { grid-row:1; font-size:11px; line-height:1.25rem; width:max-content; }
.calendar-cell { aspect-ratio:1; width:100%; align-self:start; border-radius:clamp(2px, .3vw, 4px); background:var(--fill); }
.calendar-today { box-shadow:inset 0 0 0 1px var(--ink-accent); }
.activity-level-1 { background:color-mix(in srgb, var(--accent) 25%, var(--bg)); }
.activity-level-2 { background:color-mix(in srgb, var(--accent) 48%, var(--bg)); }
.activity-level-3 { background:color-mix(in srgb, var(--accent) 74%, var(--bg)); }
.activity-level-4 { background:var(--accent); }
.activity-caption { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; }
.activity-legend { display:flex; align-items:center; gap:3px; font-size:11px; }
.activity-legend span { align-self:center; width:10px; }
.activity-days { border-top:1px solid var(--border); font-size:13px; }
.activity-days summary { min-height:44px; cursor:pointer; padding-block:10px; box-sizing:border-box; }
.activity-days ul { display:grid; grid-template-columns:repeat(auto-fit, minmax(min(100%, 12rem), 1fr)); gap:6px 12px; margin:0; padding-inline-start:1.25em; }
</style>
