import React from 'react';
import Sidebar from '../components/Sidebar/Sidebar';
import Header from '../components/Header/Header';

interface AppLayoutProps {
  children: React.ReactNode;
  isSaved: boolean;
}

export const AppLayout: React.FC<AppLayoutProps> = ({ children, isSaved }) => (
  <div id="app-container">
    <Header isSaved={isSaved} />
    <div className="main-layout">
      <Sidebar />
      <main id="main-content" role="main" aria-live="polite">
        {children}
      </main>
    </div>
  </div>
);
