import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import './kunfupay/kunfupay.css';
import { EN_KUNFUPAY } from './modo';

const guardado = localStorage.getItem('infocrm_tema');
if (guardado) document.documentElement.setAttribute('data-theme', guardado);

// Dentro de Kunfupay: tokens de Morfeo y la tipografía del panel (Plus Jakarta Sans).
if (EN_KUNFUPAY) {
  document.documentElement.classList.add('kfp');
  const fuente = document.createElement('link');
  fuente.rel = 'stylesheet';
  fuente.href = 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap';
  document.head.appendChild(fuente);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
