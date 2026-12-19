<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{
    confirmed?: number;
    attended?: number;
    filled?: number;
    capacity: number;
    showLabel?: boolean;
    compact?: boolean;
  }>(),
  { confirmed: 0, attended: 0, showLabel: false, compact: false },
);

const filled = computed(() => props.filled ?? props.confirmed + props.attended);
const capacity = computed(() => Math.max(0, props.capacity ?? 0));
const pct = computed(() => (capacity.value > 0 ? Math.min(100, Math.round((filled.value / capacity.value) * 100)) : 0));
const tone = computed(() => {
  if (capacity.value > 0 && filled.value >= capacity.value) return 'full';
  if (pct.value >= 60) return 'good';
  if (pct.value >= 30) return 'mid';
  return 'low';
});
const attendedPct = computed(() => (capacity.value > 0 ? Math.min(100, (props.attended / capacity.value) * 100) : 0));
const confirmedPct = computed(() => (capacity.value > 0 ? Math.min(100 - attendedPct.value, (props.confirmed / capacity.value) * 100) : 0));
const single = computed(() => props.attended === 0 && props.confirmed === 0);
</script>

<template>
  <div class="fill" :class="[`tone-${tone}`, { compact }]">
    <div
      class="fill-track"
      role="progressbar"
      :aria-valuemin="0"
      :aria-valuemax="capacity"
      :aria-valuenow="filled"
      :aria-label="`${filled} of ${capacity} seats filled`"
    >
      <template v-if="single">
        <span v-if="filled > 0" class="fill-seg single" :style="{ width: pct + '%' }"></span>
      </template>
      <template v-else>
        <span v-if="attended > 0" class="fill-seg attended" :style="{ width: attendedPct + '%' }"></span>
        <span v-if="confirmed > 0" class="fill-seg confirmed" :style="{ width: confirmedPct + '%' }"></span>
      </template>
    </div>
    <span v-if="showLabel" class="fill-label">
      <strong>{{ filled }}</strong> / {{ capacity }} filled<span v-if="single && capacity > 0 && filled >= capacity"> · full</span>
    </span>
  </div>
</template>

<style scoped>
.fill { display: flex; align-items: center; gap: 10px; min-width: 0; }
.fill-track {
  flex: 1; height: 9px; border-radius: 999px; background: var(--paper-2); overflow: hidden; display: flex;
  box-shadow: inset 0 0 0 1px rgba(28, 42, 33, 0.05);
}
.compact .fill-track { height: 6px; }
.fill-seg { height: 100%; display: block; transition: width 0.35s ease; }
.fill-seg.attended, .fill-seg.single { background: var(--forest); }
.fill-seg.confirmed { background: var(--gold); }
.tone-full .fill-seg.single { background: var(--forest); }
.fill-label { font-size: 12px; color: var(--muted); white-space: nowrap; }
.fill-label strong { color: var(--ink); font-weight: 650; }
</style>
