import { onBeforeUnmount, onMounted, ref, shallowRef, type Ref, type ShallowRef } from 'vue';
import { handleAuthLoss } from './session';
import { friendlyError } from './errors';

export interface LoaderState<T> {
  data: ShallowRef<T | null>;
  loading: Ref<boolean>;
  error: Ref<string | null>;
  reload: () => Promise<void>;
}

/** Minimal data-loading composable: loading / error / retry, with auth-loss handling. */
export function useLoader<T>(loader: () => Promise<T>): LoaderState<T> {
  const data = shallowRef<T | null>(null);
  const loading = ref(true);
  const error = ref<string | null>(null);
  let seq = 0;
  let alive = true;

  async function run(): Promise<void> {
    const mine = ++seq;
    loading.value = true;
    error.value = null;
    try {
      const result = await loader();
      if (alive && mine === seq) data.value = result;
    } catch (e) {
      if (alive && mine === seq) {
        if (!handleAuthLoss(e)) error.value = friendlyError(e, 'Could not load this view.');
      }
    } finally {
      if (alive && mine === seq) loading.value = false;
    }
  }

  onMounted(() => {
    void run();
  });
  onBeforeUnmount(() => {
    alive = false;
    seq++;
  });

  return { data, loading, error, reload: run };
}
