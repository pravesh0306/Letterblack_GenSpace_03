import React, { useEffect, useState } from 'react';
import { stateManager, UIState, TimelineTrack } from '../../core/stateManager';
import EditBar from './EditBar/EditBar';

const Ruler: React.FC = () => {
  const markers = Array.from({ length: 100 }, (_, i) => i * 100); // Example markers
  return (
    <div className="ruler">
      {markers.map(marker => (
        <div key={marker} className="ruler-marker" style={{ left: `${marker}px` }}>
          <span className="time-label">{marker / 100}s</span>
        </div>
      ))}
    </div>
  );
};

const Track: React.FC<{ track: TimelineTrack }> = ({ track }) => (
  <div className={`track ${track.type}`}>
    <div className="track-header">{track.type.toUpperCase()}</div>
    <div className="clips-area">
      {track.clips.map(clip => (
        <div
          key={clip.id}
          className="clip"
          style={{ left: `${clip.start * 100}px`, width: `${clip.duration * 100}px` }}
        >
          {clip.assetId}
        </div>
      ))}
    </div>
  </div>
);

const Timeline: React.FC = () => {
  const [uiState, setUiState] = useState<UIState>(stateManager.getUIState());

  useEffect(() => {
    const unsubscribe = stateManager.subscribe((newUiState) => {
      setUiState(newUiState);
    });
    return () => unsubscribe();
  }, []);

  return (
    <div id="timeline-panel">
      <EditBar />
      <div className="timeline-container">
        <Ruler />
        <div className="tracks-container">
          {uiState.timelineTracks.map(track => (
            <Track key={track.id} track={track} />
          ))}
        </div>
        <div className="playhead" style={{ left: `${uiState.playheadPosition * 100}px` }}></div>
      </div>
    </div>
  );
};

export default Timeline;