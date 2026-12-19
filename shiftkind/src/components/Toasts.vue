<script setup lang="ts">
import { dismissToast, toasts } from '../lib/toast';
import Icon from './Icon.vue';
</script>

<template>
  <div class="toast-host" aria-live="polite" aria-atomic="false">
    <div v-for="t in toasts" :key="t.id" class="toast" :class="t.kind" role="status" data-testid="toast">
      <span class="toast-icon">
        <Icon :name="t.kind === 'success' ? 'check' : t.kind === 'error' ? 'warning' : 'info'" :size="17" />
      </span>
      <div>
        <div class="toast-title">{{ t.title }}</div>
        <div v-if="t.detail" class="toast-detail">{{ t.detail }}</div>
      </div>
      <button type="button" aria-label="Dismiss notification" @click="dismissToast(t.id)">
        <Icon name="x" :size="14" />
      </button>
    </div>
  </div>
</template>
