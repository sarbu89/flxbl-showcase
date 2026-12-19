export interface ToastItem {
  id: number;
  message: string;
  tone: 'success' | 'error' | 'info';
}

export const toasts = $state<{ items: ToastItem[] }>({ items: [] });
let nextId = 0;
const timers = new Map<number, ReturnType<typeof setTimeout>>();

export function dismissToast(id: number): void {
  const t = timers.get(id);
  if (t) clearTimeout(t);
  timers.delete(id);
  toasts.items = toasts.items.filter((x) => x.id !== id);
}

export function toast(message: string, tone: ToastItem['tone'] = 'success'): void {
  const id = ++nextId;
  // Cap the stack so rapid actions never bury the page (oldest drop off).
  toasts.items = [...toasts.items, { id, message, tone }].slice(-3);
  timers.set(
    id,
    setTimeout(() => dismissToast(id), tone === 'error' ? 6500 : 4000),
  );
}
