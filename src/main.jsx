import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './style.css';

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <App />
);

// Update the app shell without clearing IndexedDB or interrupting a running quiz.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" })
    .then(registration => { if (navigator.onLine) return registration.update(); })
    .catch(error => console.warn("Service worker update failed:", error));
}
