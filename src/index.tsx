import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary/ErrorBoundary';
import '../index.css'; // Import global styles
// import './index-original'; // Load the original non-modular version - DISABLED due to encoding issues

const root = ReactDOM.createRoot(
  document.getElementById('app-container') as HTMLElement
);

root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
