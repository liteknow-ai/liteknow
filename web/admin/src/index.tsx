import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ErrorBoundary } from 'react-error-boundary';

import App from './app/App';
import './index.css';
import { createPortal } from 'react-dom';
import { Toaster } from '@/components/ui/sonner';
import { TranslationProvider } from '@/hooks/use-translation';

const MainApp = () => {
  return (
    <BrowserRouter>
      <TranslationProvider>
        <ErrorBoundary
          fallbackRender={({ error }) => (
            <div className="min-h-screen flex items-center justify-center bg-slate-50">
              <div className="text-center p-8">
                <h2 className="text-xl font-semibold text-red-600 mb-2">出现错误</h2>
                <p className="text-muted-foreground text-sm">{(error as Error)?.message || '未知错误'}</p>
                <button
                  onClick={() => window.location.reload()}
                  className="mt-4 px-4 py-2 text-sm bg-primary text-white rounded-lg hover:bg-primary/90"
                >
                  刷新页面
                </button>
              </div>
            </div>
          )}
        >
          <App />
          {createPortal(<Toaster />, document.body)}
        </ErrorBoundary>
      </TranslationProvider>
    </BrowserRouter>
  );
};

createRoot(document.getElementById('root')!).render(<MainApp />);