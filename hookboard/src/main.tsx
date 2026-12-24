import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter-tight';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import './styles.css';
import App from './App';

const root = document.getElementById('root');
if (!root) throw new Error('Hookboard root element is missing');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
