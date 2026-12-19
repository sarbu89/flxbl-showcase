<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{ status: string; label?: string }>();

const LABELS: Record<string, string> = {
  active: 'Active',
  upcoming: 'Upcoming',
  archived: 'Archived',
  open: 'Open',
  full: 'Full',
  cancelled: 'Cancelled',
  confirmed: 'Confirmed',
  attended: 'Attended',
  no_show: 'No-show',
  inactive: 'Inactive',
};

const text = computed(() => props.label ?? LABELS[props.status] ?? props.status);
</script>

<template>
  <span class="badge" :class="`badge-${props.status}`">
    <span class="dot" aria-hidden="true"></span>{{ text }}
  </span>
</template>
