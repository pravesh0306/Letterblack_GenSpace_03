import React, { useEffect, useState } from 'react';
import { stateManager, UIState } from '../../core/stateManager';

const Storyboard: React.FC = () => {
  const [uiState, setUiState] = useState<UIState>(stateManager.getUIState());

  useEffect(() => {
    const unsubscribe = stateManager.subscribe((newUiState) => {
      setUiState(newUiState);
    });
    return () => unsubscribe();
  }, []);

  const allClips = uiState.timelineTracks.flatMap(track => track.clips);

  return (
    <div id="storyboard-strip">
      {allClips.map(clip => (
        <img
          key={clip.id}
          src={clip.assetId} // Assuming assetId is the URL to the thumbnail
          alt={`Clip ${clip.id}`}
          className={`storyboard-thumb ${uiState.selectedClip === clip.id ? 'active' : ''}`}
          onClick={() => stateManager.actions.setSelectedClip(clip.id)}
        />
      ))}
    </div>
  );
};

export default Storyboard;
