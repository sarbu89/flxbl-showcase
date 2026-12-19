<script lang="ts">
  import { toasts, dismissToast } from '../lib/toast.svelte';
  import Icon from './Icon.svelte';
</script>

<div class="toast-host" aria-live="polite" aria-atomic="false">
  {#each toasts.items as t (t.id)}
    <div class="toast toast-{t.tone}" role="status">
      <span class="toast-dot" aria-hidden="true"></span>
      <span class="toast-msg">{t.message}</span>
      <button class="toast-x" type="button" aria-label="Dismiss notification" onclick={() => dismissToast(t.id)}>
        <Icon name="close" size={14} />
      </button>
    </div>
  {/each}
</div>

<style>
  .toast-host {
    position: fixed;
    right: 20px;
    bottom: 20px;
    z-index: 120;
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-width: min(380px, calc(100vw - 32px));
    pointer-events: none;
  }
  .toast {
    pointer-events: auto;
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 11px 12px 11px 14px;
    border-radius: 10px;
    background: #14352b;
    color: #f7f3e9;
    font-size: 13px;
    line-height: 1.45;
    box-shadow: 0 10px 30px rgba(16, 30, 25, 0.28);
    border: 1px solid rgba(255, 255, 255, 0.12);
    animation: toast-in 0.22s ease-out;
  }
  .toast-error {
    background: #6d2318;
  }
  .toast-info {
    background: #243b53;
  }
  .toast-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #f0b35e;
    margin-top: 6px;
    flex: none;
  }
  .toast-error .toast-dot {
    background: #ffb4a2;
  }
  .toast-msg {
    flex: 1;
  }
  .toast-x {
    background: transparent;
    border: 0;
    color: inherit;
    opacity: 0.7;
    cursor: pointer;
    padding: 2px;
    border-radius: 4px;
  }
  .toast-x:hover {
    opacity: 1;
  }
  @keyframes toast-in {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }
</style>
