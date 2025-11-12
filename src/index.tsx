import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import '../index.css'; // Import global styles

// Find the root element in index.html
const rootElement = document.getElementById('app-container');

if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
} else {
  console.error('Root element #app-container not found in the DOM.');
}
