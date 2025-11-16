import React, { useEffect, useState } from 'react';
import { stateManager, UIState, Node, PromptNodeProperties, Clip } from '../../core/stateManager';
import { parseDurationToSeconds } from '../../core/utils';

const RightPanel: React.FC = () => {
  const [uiState, setUiState] = useState<UIState>(stateManager.getUIState());
  const [propertiesCollapsed, setPropertiesCollapsed] = useState(false);
  const [assetsCollapsed, setAssetsCollapsed] = useState(false);

  useEffect(() => {
    const unsubscribe = stateManager.subscribe((newUiState) => {
      setUiState(newUiState);
    });
    return () => unsubscribe();
  }, []);

  const selectedNode = uiState.nodes.find(node => node.id === uiState.selectedNodeIds[0]);
  const selectedClip = uiState.timelineTracks.flatMap(t => t.clips).find(c => c.id === uiState.selectedClipId);

  const handleNodePropertiesChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    if (selectedNode) {
      const newProperties = { ...selectedNode.properties, [e.target.name]: e.target.value };
      stateManager.actions.updateNode(selectedNode.id, { properties: newProperties });
    }
  };

  const handleClipPropertiesChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (selectedClip) {
      const { name, value } = e.target;
      let updatedValue: string | number = value;

      if (name === 'start' || name === 'duration' || name === 'speed') {
        updatedValue = parseFloat(value);
        if (isNaN(updatedValue)) return; // Prevent updating with invalid numbers
      }

      stateManager.actions.updateClip(selectedClip.trackId, selectedClip.id, { [name]: updatedValue });
    }
  };

  const renderNodeProperties = () => {
    if (!selectedNode) {
      return <p>No node selected</p>;
    }

    switch (selectedNode.type) {
      case 'Prompt':
        const properties = selectedNode.properties as PromptNodeProperties;
        return (
          <div className="node-properties-content">
            <label htmlFor="promptText">Prompt:</label>
            <textarea
              id="promptText"
              name="promptText"
              value={properties.promptText}
              onChange={handleNodePropertiesChange}
              rows={5}
            />
          </div>
        );
      case 'Generative':
        return <p>Generative nodes display AI-generated content. Configure input nodes to generate assets.</p>;
      default:
        return <p>Unknown node type.</p>;
    }
  };

  const renderClipProperties = () => {
    if (!selectedClip) {
      return <p>No clip selected</p>;
    }

    return (
      <div className="clip-properties-content">
        <div className="setting-group">
          <label htmlFor="clipId">Clip ID:</label>
          <input type="text" id="clipId" value={selectedClip.id} readOnly />
        </div>
        <div className="setting-group">
          <label htmlFor="assetId">Asset ID:</label>
          <input type="text" id="assetId" value={selectedClip.assetId} readOnly />
        </div>
        <div className="setting-group">
          <label htmlFor="clipStart">Start (s):</label>
          <input
            type="number"
            id="clipStart"
            name="start"
            value={selectedClip.start}
            onChange={handleClipPropertiesChange}
            step="0.25"
          />
        </div>
        <div className="setting-group">
          <label htmlFor="clipDuration">Duration (s):</label>
          <input
            type="number"
            id="clipDuration"
            name="duration"
            value={selectedClip.duration}
            onChange={handleClipPropertiesChange}
            step="0.25"
          />
        </div>
        <div className="setting-group">
          <label htmlFor="clipSpeed">Speed:</label>
          <input
            type="number"
            id="clipSpeed"
            name="speed"
            value={selectedClip.speed}
            onChange={handleClipPropertiesChange}
            step="0.1"
            min="0.1"
            max="10.0"
          />
        </div>
      </div>
    );
  };

  return (
    <aside className="right-panel">
      <div className="collapsible-section">
        <button className="collapsible-header" onClick={() => setPropertiesCollapsed(!propertiesCollapsed)}>
          <h3>{selectedClip ? 'Clip Properties' : 'Node Properties'}</h3>
          <span className={`chevron ${propertiesCollapsed ? 'collapsed' : ''}`}>▼</span>
        </button>
        {!propertiesCollapsed && (
          <div className="collapsible-content">
            {selectedClip ? renderClipProperties() : renderNodeProperties()}
          </div>
        )}
      </div>

      <div className="collapsible-section">
        <button className="collapsible-header" onClick={() => setAssetsCollapsed(!assetsCollapsed)}>
          <h3>Generated Assets</h3>
          <span className={`chevron ${assetsCollapsed ? 'collapsed' : ''}`}>▼</span>
        </button>
        {!assetsCollapsed && (
          <div className="collapsible-content asset-list">
            {uiState.assets && uiState.assets.length > 0 ? (
              uiState.assets.map(asset => (
                <div key={asset.id} className="asset-item">
                  <img src={asset.thumbnail} alt="Generated Asset" className="asset-thumbnail" />
                  <p>{asset.name}</p>
                  <button className="send-to-timeline-btn" onClick={() => {
                    // Example: Add to first video track
                    const firstVideoTrack = uiState.timelineTracks.find(t => t.type === 'video');
                    if (firstVideoTrack) {
                      stateManager.actions.addClip(firstVideoTrack.id, {
                        id: `clip-${Date.now()}`,
                        assetId: asset.id,
                        start: uiState.playheadPosition, // Add at playhead position
                        duration: 5, // Default duration
                        trackId: firstVideoTrack.id,
                        speed: 1,
                      });
                    } else {
                      // Avoid referencing nonexistent stateManager.UI; use actions.showToast if implemented, else fallback to console/alert
                      const actionShowToast = (stateManager.actions as any)?.showToast;
                      if (typeof actionShowToast === 'function') {
                        actionShowToast('No video track available to add clip.', 'error');
                      } else {
                        console.error('No video track available to add clip.');
                        alert('No video track available to add clip.');
                      }
                    }
                  }}>Add to Timeline</button>
                </div>
              ))
            ) : (
              <p>No assets generated yet.</p>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};

export default RightPanel;