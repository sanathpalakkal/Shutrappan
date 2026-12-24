import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import './birthday/opening.css';
import './birthday/garden.css';
createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
