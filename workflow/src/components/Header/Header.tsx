import React, { useEffect, useState } from 'react';
import { stateManager, UIState, UI } from '../../core/stateManager';
import { eventBus } from '../../core/eventBus';

interface HeaderProps {
  isSaved: boolean;
}

const Header: React.FC<HeaderProps> = ({ isSaved }) => {
  const [uiState, setUiState] = useState<UIState>(stateManager.getUIState());
  const [focusMode, setFocusMode] = useState(false);

  useEffect(() => {
    const unsubscribe = stateManager.subscribe((newUiState) => {
      setUiState(newUiState);
    });
    return () => unsubscribe();
  }, []);

  const toggleFocusMode = () => {
    const appContainer = document.getElementById('app-container');
    if (!appContainer) return;

    const isFocus = appContainer.classList.toggle('focus-mode');
    setFocusMode(isFocus);
  };

  return (
    <header>
      <div className="title">LETTERBLACK_GenEdit</div>
      <div className="header-center" aria-live="polite">
        <span id="header-workspace-info" className="header-info">
          {uiState.currentWorkspaceContext} | {uiState.workspaceSettings.resolution} | {uiState.workspaceSettings.fps} FPS | {uiState.workspaceSettings.duration}
        </span>
        {isSaved && <span className="save-status">● Saved</span>}
      </div>
      <div className="window-controls">
        {/* Quick actions */}
        <button className="control-btn" title="New Project" onClick={() => stateManager.actions.newProject()}>
          <svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="12" y1="18" x2="12" y2="12"></line><line x1="9" y1="15" x2="15" y2="15"></line></svg>
        </button>
        <button className="control-btn" title="Save Project" onClick={() => {
          const currentProject = localStorage.getItem('LB_Project');
          if (currentProject) {
            localStorage.setItem('LB_Project_backup', currentProject);
          }
          localStorage.setItem('LB_Project', JSON.stringify(uiState));
          UI.Feedback.showToast('Project saved successfully!', 'success');
        }}>
          <svg viewBox="0 0 24 24"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg>
        </button>
        <button className="control-btn" title="Import Project" onClick={() => {
          const input = document.createElement('input');
          input.type = 'file';
          input.accept = '.json';
          input.onchange = (e) => {
            const file = (e.target as HTMLInputElement).files?.[0];
            if (file) {
              const reader = new FileReader();
              reader.onload = (event) => {
                const content = event.target?.result as string;
                stateManager.actions.importProject(content);
              };
              reader.readAsText(file);
            }
          };
          input.click();
        }}>
          <svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
        </button>
        <button className="control-btn" title="Export Project" onClick={() => stateManager.actions.exportTimeline()} disabled={uiState.timelineTracks.every(track => track.clips.length === 0)}>
          <svg viewBox="0 0 24 24"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"></path><polyline points="16 6 12 2 8 6"></polyline><line x1="12" y1="2" x2="12" y2="15"></line></svg>
        </button>
        <button className={`control-btn ${uiState.timelineOpen ? 'active' : ''}`} title="Toggle Timeline" onClick={stateManager.actions.toggleTimelineOpen}>
          <svg viewBox="0 0 24 24"><path d="M17 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2z"></path><path d="M10 9H8V7h2m4 2h-2V7h2m4 2h-2V7h2"></path></svg>
        </button>
        <button className={`control-btn ${uiState.agentPanelOpen ? 'active' : ''}`} title="Open Live Agent" onClick={stateManager.actions.toggleAgentPanelOpen}>
          <svg viewBox="0 0 24 24"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" x2="12" y1="19" y2="22"></line></svg>
        </button>
        <button className="control-btn" title="System Logs" onClick={() => eventBus.emit('toggleSystemLogsModal')}>
          <svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><line x1="10" y1="9" x2="10" y2="9"></line></svg>
        </button>
        <button 
          className={`control-btn ${focusMode ? 'active' : ''}`}
          title={focusMode ? "Exit Focus Mode" : "Enter Focus Mode"}
          onClick={toggleFocusMode}
        >
          <svg viewBox="0 0 24 24">
            {focusMode ? (
              <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"></path>
            ) : (
              <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"></path>
            )}
          </svg>
        </button>
        {/* Window controls (minimize, maximize, close) - these are typically handled by the OS or a custom window manager */}
        <button className="control-btn close" aria-label="Close"></button>
        <button className="control-btn minimize" aria-label="Minimize"></button>
        <button className="control-btn maximize" aria-label="Maximize"></button>
      </div>
    </header>
  );
};

export default Header;