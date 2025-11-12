import React, { useState, useRef, useEffect } from 'react';
import { stateManager, UIState } from '../../../core/stateManager';

const EditBar: React.FC = () => {
  const [uiState, setUiState] = useState<UIState>(stateManager.getUIState());
  const [showSpeedControl, setShowSpeedControl] = useState(false);
  const [speedValue, setSpeedValue] = useState(1.0); // Default speed
  const speedInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const unsubscribe = stateManager.subscribe((newUiState) => {
      setUiState(newUiState);
      if (newUiState.selectedClipId) {
        const selectedClip = newUiState.timelineTracks.flatMap(t => t.clips).find(c => c.id === newUiState.selectedClipId);
        if (selectedClip) {
          setSpeedValue(selectedClip.speed);
        }
      } else {
        setSpeedValue(1.0); // Reset speed if no clip is selected
      }
    });
    return () => unsubscribe();
  }, []);

  const handleSpeedChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSpeedValue(parseFloat(e.target.value));
  };

  const applySpeedChange = () => {
    if (uiState.selectedClipId) {
      const track = uiState.timelineTracks.find(t => t.clips.some(c => c.id === uiState.selectedClipId));
      if (track) {
        stateManager.actions.setClipSpeed(track.id, uiState.selectedClipId, speedValue);
        setShowSpeedControl(false);
      }
    }
  };

  const handleCut = () => {
    if (uiState.selectedClipId) {
      const track = uiState.timelineTracks.find(t => t.clips.some(c => c.id === uiState.selectedClipId));
      if (track) {
        stateManager.actions.cutClip(uiState.selectedClipId, track.id, uiState.playheadPosition);
      }
    } else {
      stateManager.UI.Feedback.showToast('Please select a clip to cut.', 'info');
    }
  };

  const handleDelete = () => {
    if (uiState.selectedClipId) {
      const track = uiState.timelineTracks.find(t => t.clips.some(c => c.id === uiState.selectedClipId));
      if (track) {
        stateManager.actions.deleteClip(uiState.selectedClipId, track.id);
      }
    } else {
      stateManager.UI.Feedback.showToast('Please select a clip to delete.', 'info');
    }
  };

  const handleCrossfade = () => {
    if (uiState.selectedClipId) {
      // For now, crossfade is a visual overlay.
      // In a real scenario, you'd need to select two overlapping clips or clips next to each other.
      // This is a placeholder for the UI interaction.
      stateManager.actions.addCrossfade(uiState.selectedClipId, 'another-clip-id', 0.5); // Example
    } else {
      stateManager.UI.Feedback.showToast('Please select a clip to add crossfade.', 'info');
    }
  };

  return (
    <div className="timeline-editbar">
      <div className="tool-group">
        <button className="editbar-btn" data-tooltip="Play" onClick={() => stateManager.actions.togglePlay()}>▶️</button>
        <button className="editbar-btn" data-tooltip="Undo">↩️</button>
        <button className="editbar-btn" data-tooltip="Redo">↪️</button>
        <button className="editbar-btn" data-tooltip="Cut" onClick={handleCut}>✂️</button>
        <button className="editbar-btn" data-tooltip="Delete" onClick={handleDelete}>🗑</button>
        <button className="editbar-btn" data-tooltip="Speed" onClick={() => setShowSpeedControl(!showSpeedControl)}>⚡</button>
        {showSpeedControl && (
          <div className="speed-control-popup">
            <input
              type="number"
              step="0.1"
              min="0.1"
              max="10.0"
              value={speedValue}
              onChange={handleSpeedChange}
              onBlur={applySpeedChange}
              ref={speedInputRef}
            />
            <button onClick={applySpeedChange}>Apply</button>
          </div>
        )}
        <button className="editbar-btn" data-tooltip="Crossfade" onClick={handleCrossfade}>⧉</button>
      </div>
      <div className="tool-group">
        <button className="editbar-btn active" data-tooltip="Select">↖️</button>
        <button className="editbar-btn" data-tooltip="Trim">✂️</button>
        <button className="editbar-btn" data-tooltip="Split">🔪</button>
      </div>
      <div className="tool-group utility-export-tools">
        <button className="editbar-btn primary-btn" data-tooltip="Export" onClick={() => stateManager.actions.exportTimeline()}>Export</button>
      </div>
    </div>
  );
};

export default EditBar;