import { reactive } from 'vue';

export interface ToastItem {
  id: number;
  kind: 'success' | 'error' | 'info';
  title: string;
  detail?: string;
}

export const toasts = reactive<ToastItem[]>([]);
let nextId = 1;

export function dismissToast(id: number): void {
  const i = toasts.findIndex((t) => t.id === id);
  if (i >= 0) toasts.splice(i, 1);
}

export function pushToast(kind: ToastItem['kind'], title: string, detail?: string): void {
  const id = nextId++;
  toasts.push({ id, kind, title, detail });
  window.setTimeout(() => dismissToast(id), kind === 'error' ? 8000 : 4800);
}

export const toastSuccess = (title: string, detail?: string) => pushToast('success', title, detail);
export const toastError = (title: string, detail?: string) => pushToast('error', title, detail);
export const toastInfo = (title: string, detail?: string) => pushToast('info', title, detail);
