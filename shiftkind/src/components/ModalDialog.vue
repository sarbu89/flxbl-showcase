<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import Icon from './Icon.vue';

const props = withDefaults(defineProps<{ title: string; subtitle?: string; size?: 'sm' | 'md' | 'lg' }>(), { size: 'md' });
const emit = defineEmits<{ (e: 'close'): void }>();

const panel = ref<HTMLElement | null>(null);
let previousFocus: HTMLElement | null = null;

function focusable(): HTMLElement[] {
  if (!panel.value) return [];
  return Array.from(
    panel.value.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((el) => el.offsetParent !== null || el === document.activeElement);
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    emit('close');
    return;
  }
  if (e.key === 'Tab') {
    const items = focusable();
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (e.shiftKey && (active === first || !panel.value?.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }
}

onMounted(async () => {
  previousFocus = document.activeElement as HTMLElement | null;
  document.addEventListener('keydown', onKeydown, true);
  document.body.style.overflow = 'hidden';
  await nextTick();
  const preferred = panel.value?.querySelector<HTMLElement>('[data-autofocus]');
  (preferred ?? focusable()[0] ?? panel.value)?.focus();
});

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown, true);
  document.body.style.overflow = '';
  previousFocus?.focus?.();
});
</script>

<template>
  <Teleport to="body">
    <div class="modal-layer" @mousedown.self="emit('close')">
      <div ref="panel" class="modal-panel" :class="`modal-${props.size}`" role="dialog" aria-modal="true" :aria-label="props.title" tabindex="-1">
        <header class="modal-head">
          <div class="modal-heading">
            <h2 class="modal-title">{{ props.title }}</h2>
            <p v-if="props.subtitle" class="modal-sub">{{ props.subtitle }}</p>
          </div>
          <button type="button" class="icon-btn modal-x" aria-label="Close dialog" @click="emit('close')">
            <Icon name="x" :size="16" />
          </button>
        </header>
        <div class="modal-body"><slot /></div>
        <footer v-if="$slots.footer" class="modal-foot"><slot name="footer" /></footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.modal-layer {
  position: fixed; inset: 0; z-index: 80; display: flex; align-items: flex-start; justify-content: center;
  padding: 6vh 20px 30px; background: rgba(20, 31, 24, 0.5); backdrop-filter: blur(3px); overflow-y: auto;
  animation: fade 0.15s ease-out;
}
@keyframes fade { from { opacity: 0; } to { opacity: 1; } }
.modal-panel {
  width: 100%; background: var(--surface); border-radius: 20px; box-shadow: 0 30px 70px rgba(12, 22, 16, 0.35);
  border: 1px solid var(--line); outline: none; display: flex; flex-direction: column;
  animation: rise 0.18s ease-out;
}
@keyframes rise { from { opacity: 0; transform: translateY(10px) scale(0.99); } to { opacity: 1; transform: none; } }
.modal-sm { max-width: 440px; }
.modal-md { max-width: 580px; }
.modal-lg { max-width: 760px; }
.modal-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 22px 24px 0; }
.modal-heading { min-width: 0; }
.modal-title { font-size: 24px; letter-spacing: -0.015em; }
.modal-sub { margin-top: 5px; color: var(--muted); font-size: 13px; }
.modal-x { flex: none; margin-top: -4px; }
.modal-body { padding: 18px 24px 22px; }
.modal-foot {
  display: flex; align-items: center; justify-content: flex-end; gap: 9px; padding: 16px 24px;
  border-top: 1px solid var(--line); background: var(--surface-2); border-radius: 0 0 20px 20px;
}
</style>
