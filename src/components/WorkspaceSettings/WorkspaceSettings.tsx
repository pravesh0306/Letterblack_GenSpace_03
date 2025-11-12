import React, { useEffect, useState } from 'react';
import { stateManager, UIState } from '../../core/stateManager';
import ApiManager from './ApiManager'; // Import the new ApiManager component

const WorkspaceSettings: React.FC = () => {
  const [uiState, setUiState] = useState<UIState>(stateManager.getUIState());

  useEffect(() => {
    const unsubscribe = stateManager.subscribe((newUiState) => {
      setUiState(newUiState);
    });
    return () => unsubscribe();
  }, []);

  const handleResolutionChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    stateManager.actions.setWorkspaceSettings({ ...uiState.workspaceSettings, resolution: e.target.value });
  };

  const handleFpsChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    stateManager.actions.setWorkspaceSettings({ ...uiState.workspaceSettings, fps: parseInt(e.target.value) });
  };

  const handleDurationChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    stateManager.actions.setWorkspaceSettings({ ...uiState.workspaceSettings, duration: e.target.value });
  };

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
        <select id="fps" value={uiState.workspaceSettings.fps} onChange={handleFpsChange}>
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

      {/* Integrate the new ApiManager component */}
      <ApiManager />
    </div>
  );
};

export default WorkspaceSettings;
