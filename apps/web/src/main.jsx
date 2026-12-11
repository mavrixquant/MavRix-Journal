import React from 'react';
import ReactDOM from 'react-dom/client';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';

import App from '@/app/App';
import ErrorBoundary from '@/app/ErrorBoundary';
import { RootProviders } from '@/app/providers/RootProviders';
import { Toaster } from '@/shared/ui/sonner';

import '@/styles/global.css';
import '@/shared/charts/register';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <RootProviders>
        <App />
        <Toaster
          theme="dark"
          position="bottom-right"
          toastOptions={{
            style: {
              background: '#101217',
              border: '1px solid rgba(255,255,255,0.10)',
              color: '#F2F4F8',
              fontFamily: "'JetBrains Mono', ui-monospace, monospace",
              fontSize: 'calc(12.5px * var(--font-scale, 1))',
              boxShadow: '0 20px 44px -12px rgba(0,0,0,0.75)',
            },
          }}
        />
        {import.meta.env.DEV && (
          <ReactQueryDevtools initialIsOpen={false} buttonPosition="bottom-left" />
        )}
      </RootProviders>
    </ErrorBoundary>
  </React.StrictMode>
);