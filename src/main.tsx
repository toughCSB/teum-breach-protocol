import React from 'react';
import { createRoot } from 'react-dom/client';
import { TeumApp } from './app/TeumApp';
import './styles.css';

const container = document.getElementById('root');
if (container) {
  createRoot(container).render(
    <React.StrictMode>
      <TeumApp />
    </React.StrictMode>,
  );
}
