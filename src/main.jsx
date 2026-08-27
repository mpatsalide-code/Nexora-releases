import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { AuthProvider } from './auth/AuthProvider.jsx';
import RendererErrorBoundary from './components/RendererErrorBoundary.jsx';
import './styles/tokens.css';
import './styles/index.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RendererErrorBoundary>
      <AuthProvider>
        <App />
      </AuthProvider>
    </RendererErrorBoundary>
  </StrictMode>,
);
