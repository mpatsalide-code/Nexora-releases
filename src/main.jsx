import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { AuthProvider } from './auth/AuthProvider.jsx';
import RendererErrorBoundary from './components/RendererErrorBoundary.jsx';
import './styles/tokens.css';
import './styles/index.css';

// The macOS window uses Electron's `hiddenInset` titlebar, so the document
// content begins beneath the native traffic lights. Mark the platform once so
// the shell can reserve only the small titlebar-safe inset on macOS; other
// platforms retain their existing geometry.
if (typeof window !== 'undefined' && window.nexora?.platform === 'darwin') {
  document.documentElement.dataset.platform = 'darwin';
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RendererErrorBoundary>
      <AuthProvider>
        <App />
      </AuthProvider>
    </RendererErrorBoundary>
  </StrictMode>,
);
