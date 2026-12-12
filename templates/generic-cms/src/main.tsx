import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { linkedRoute } from './lib/routes.js';
import './styles/index.css';

// A link from another app to a site with its own identifier (buildSiteUrl).
const linked = linkedRoute(window.location.search, window.location.hash);
if (linked) window.location.replace(linked);

const root = document.getElementById('root');
if (!root) throw new Error('The root element is missing.');
createRoot(root).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
