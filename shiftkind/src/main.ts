import { createApp } from 'vue';
import App from './App.vue';
import { router } from './router';
import { restoreSession } from './lib/session';
import './styles.css';

const app = createApp(App);

async function boot(): Promise<void> {
  // Validate any stored JWT through /api/v1/auth/me before the first route resolves.
  await restoreSession();
  app.use(router);
  await router.isReady();
  app.mount('#app');
}

void boot();
