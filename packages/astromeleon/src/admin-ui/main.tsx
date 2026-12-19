import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App.js';
import { applyTheme, look } from './lib/theme.js';
import { ErrorBoundary } from './ui/ErrorBoundary.js';

applyTheme(look);

createRoot(document.getElementById('astromeleon-admin-root') as HTMLElement).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
