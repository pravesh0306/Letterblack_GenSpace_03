import React, { useEffect, useState, useCallback } from 'react';
import { stateManager, UIState } from '../../core/stateManager';

const WorkspaceSettings: React.FC = () => {
  const [uiState, setUiState] = useState<UIState>(stateManager.getUIState());

  // Memoize handlers to prevent unnecessary re-renders
  const handleResolutionChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
    stateManager.actions.setWorkspaceSettings({ ...uiState.workspaceSettings, resolution: e.target.value });
  }, [uiState.workspaceSettings]);

  const handleFpsChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
    stateManager.actions.setWorkspaceSettings({ ...uiState.workspaceSettings, fps: parseInt(e.target.value, 10) });
  }, [uiState.workspaceSettings]);

  const handleDurationChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    stateManager.actions.setWorkspaceSettings({ ...uiState.workspaceSettings, duration: e.target.value });
  }, [uiState.workspaceSettings]);

  useEffect(() => {
    const unsubscribe = stateManager.subscribe((newUiState: UIState) => {
      setUiState(newUiState);
    });
    return () => unsubscribe();
  }, []);

  return (
    <div id="workspace-settings">
      <div className="setting-group">
        <label htmlFor="resolution">Resolution:</label>
        <select id="resolution" value={uiState.workspaceSettings.resolution} onChange={handleResolutionChange}>
          <option value="1920x1080">1920x1080 (16:9)</option>
          <option value="1280x720">1280x720 (16:9)</option>
          <option value="3840x2160">3840x2160 (4K)</option>
        </select>
      </div>

      <div className="setting-group">
        <label htmlFor="fps">FPS:</label>
        <select id="fps" value={String(uiState.workspaceSettings.fps)} onChange={handleFpsChange}>
          <option value="24">24</option>
          <option value="30">30</option>
          <option value="60">60</option>
        </select>
      </div>

      <div className="setting-group">
        <label htmlFor="duration">Duration:</label>
        <input
          type="text"
          id="duration"
          value={uiState.workspaceSettings.duration}
          onChange={handleDurationChange}
          placeholder="e.g., 00:00:10:00"
        />
      </div>

      <div className="setting-group">
        <button
          className="toggle-timeline-btn"
          onClick={() => stateManager.actions.toggleTimelineOpen()}
          title={uiState.timelineOpen ? 'Hide Timeline' : 'Show Timeline'}
        >
          {uiState.timelineOpen ? '▼ Hide Timeline' : '▲ Show Timeline'}
        </button>
      </div>
    </div>
  );
};

export default WorkspaceSettings;
