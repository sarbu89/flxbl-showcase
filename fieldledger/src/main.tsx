import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FlxblApiError, FlxblAuthError } from '@flxbl-dev/client';
import '@fontsource-variable/archivo';
import '@fontsource-variable/manrope';
import '@fontsource-variable/jetbrains-mono';
import './styles.css';
import { App } from './App';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      staleTime: 5_000,
      retry: (failureCount, error) => {
        // Auth failures and not-found are terminal. The local stack enforces a
        // tenant request budget, so back off and retry 429s a few times.
        if (error instanceof FlxblAuthError) return false;
        if (error instanceof FlxblApiError) {
          if (error.statusCode === 429) return failureCount < 4;
          if ([401, 403, 404].includes(error.statusCode)) return false;
        }
        return failureCount < 1;
      },
      retryDelay: (attempt, error) => {
        if (error instanceof FlxblApiError && error.statusCode === 429) return Math.min(15_000, 2_000 * 2 ** attempt);
        return Math.min(4_000, 800 * 2 ** attempt);
      },
    },
  },
  queryCache: new QueryCache({
    onError: (error) => {
      if (error instanceof FlxblAuthError) {
        // Any 401 from a data-plane call sends the user back to sign-in.
        window.dispatchEvent(new Event('fieldledger:unauthorized'));
      }
    },
  }),
});

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
