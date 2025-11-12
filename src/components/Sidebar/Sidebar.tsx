import React, { useEffect, useState } from 'react';
import { stateManager, UIState } from '../../core/stateManager';

const Sidebar: React.FC = () => {
  const [uiState, setUiState] = useState<UIState>(stateManager.getUIState());

  useEffect(() => {
    const unsubscribe = stateManager.subscribe((newUiState) => {
      setUiState(newUiState);
    });
    return () => unsubscribe();
  }, []);

  const handleNavClick = (contentTitle: string) => {
    stateManager.actions.setCurrentWorkspaceContext(contentTitle);
  };

  const handleCollapseClick = () => {
    stateManager.actions.setSidebarOpen(!uiState.sidebarOpen);
  };

  return (
    <nav className={`sidebar ${uiState.sidebarOpen ? '' : 'collapsed'}`} id="main-sidebar" role="navigation" aria-label="Main">
      <div className="sidebar-top">
        <ul className="nav-list">
          <li><button className={`nav-item ${uiState.currentWorkspaceContext === 'Home' ? 'active' : ''}`} data-content="Home" aria-current={uiState.currentWorkspaceContext === 'Home' ? 'page' : undefined} onClick={() => handleNavClick('Home')}>
            <span className="icon">
              <svg viewBox="0 0 24 24"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>
            </span>
            <span className="nav-text">Home</span>
          </button></li>
          <li><button className={`nav-item ${uiState.currentWorkspaceContext === 'Live Agent' ? 'active' : ''}`} data-content="Live Agent" aria-current={uiState.currentWorkspaceContext === 'Live Agent' ? 'page' : undefined} onClick={() => handleNavClick('Live Agent')}>
            <span className="icon">
              <svg viewBox="0 0 24 24"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" x2="12" y1="19" y2="22"></line></svg>
            </span>
            <span className="nav-text">Live Agent</span>
          </button></li>
          <li><button className={`nav-item ${uiState.currentWorkspaceContext === 'Gallery' ? 'active' : ''}`} data-content="Gallery" aria-current={uiState.currentWorkspaceContext === 'Gallery' ? 'page' : undefined} onClick={() => handleNavClick('Gallery')}>
            <span className="icon">
              <svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
            </span>
            <span className="nav-text">Gallery</span>
          </button></li>
          <li><button className={`nav-item ${uiState.currentWorkspaceContext === 'Generative Space' ? 'active' : ''}`} data-content="Generative Space" aria-current={uiState.currentWorkspaceContext === 'Generative Space' ? 'page' : undefined} onClick={() => handleNavClick('Generative Space')}>
            <span className="icon">
              <svg viewBox="0 0 24 24"><path d="M10.29 8.29 14 12l-3.71 3.71M12 2A10 10 0 1 0 12 22a10 10 0 1 0 0-20z"></path></svg>
            </span>
            <span className="nav-text">Generative Space</span>
          </button></li>
          <li><button className={`nav-item ${uiState.currentWorkspaceContext === 'Setup APIs' ? 'active' : ''}`} data-content="Setup APIs" aria-current={uiState.currentWorkspaceContext === 'Setup APIs' ? 'page' : undefined} onClick={() => handleNavClick('Setup APIs')}>
            <span className="icon">
              <svg viewBox="0 0 24 24"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"></path></svg>
            </span>
            <span className="nav-text">Setup APIs</span>
          </button></li>
        </ul>
        {uiState.currentWorkspaceContext === 'Generative Space' && uiState.sidebarOpen && (
          <div className="nodes-container">
            <h3 className="nodes-title">Nodes</h3>
            <ul className="node-list">
              <li>
                <button className="node-item" data-node-type="prompt" onClick={() => stateManager.actions.addNode({ id: `node-${Date.now()}`, type: 'Prompt', x: 100, y: 100, properties: { promptText: 'New Prompt' } })}>
                  <span className="nav-text">Prompt Node</span>
                </button>
              </li>
              <li>
                <button className="node-item" data-node-type="output" onClick={() => stateManager.actions.addNode({ id: `node-${Date.now()}`, type: 'Output', x: 100, y: 100, properties: {} })}>
                  <span className="nav-text">Output Node</span>
                </button>
              </li>
            </ul>
          </div>
        )}
      </div>
      <button className="nav-item collapse-btn" aria-label="Collapse sidebar" aria-controls="main-sidebar" aria-expanded={uiState.sidebarOpen} onClick={handleCollapseClick}>
        <span className="icon">
          <svg viewBox="0 0 24 24"><path d="m11 17-5-5 5-5m7 10-5-5 5-5"></path></svg>
        </span>
        <span className="nav-text collapse-text">Collapse</span>
      </button>
    </nav>
  );
};

export default Sidebar;