import React, { useEffect, useState, useRef } from 'react';
import { stateManager, UIState, Track as TimelineTrack, Clip } from '../../core/stateManager';
import EditBar from './EditBar/EditBar';
import { parseDurationToSeconds } from '../../core/utils';

const PIXELS_PER_SECOND = 100;
const SNAP_INTERVAL = 0.25; // seconds

const Ruler: React.FC<{ duration: number }> = ({ duration }) => {
  const markers = Array.from({ length: Math.ceil(duration) + 1 }, (_, i) => i); // Markers every second
  return (
    <div className="ruler">
      {markers.map(marker => (
        <div key={marker} className="ruler-marker" style={{ left: `${marker * PIXELS_PER_SECOND}px` }}>
          <span className="time-label">{marker}s</span>
        </div>
      ))}
    </div>
  );
};

const Track: React.FC<{ track: TimelineTrack; activeClipId: string | null }> = ({ track, activeClipId: globalActiveClipId }) => {
  const [localActiveClipId, setLocalActiveClipId] = useState<string | null>(null);
  const [interactionType, setInteractionType] = useState<'drag' | 'resize-left' | 'resize-right' | null>(null);
  const [initialMouseX, setInitialMouseX] = useState(0);
  const [initialClipStart, setInitialClipStart] = useState(0);
  const [initialClipDuration, setInitialClipDuration] = useState(0);
  const [currentClipStart, setCurrentClipStart] = useState(0);
  const [currentClipDuration, setCurrentClipDuration] = useState(0);
  const [tooltip, setTooltip] = useState<{ message: string; x: number; y: number } | null>(null);
  const [hoverTooltip, setHoverTooltip] = useState<{ message: string; x: number; y: number } | null>(null);

  const formatTime = (seconds: number) => {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    const s = Math.floor(remainingSeconds);
    const ms = Math.floor((remainingSeconds - s) * 100);
    return `${minutes.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms.toString().padStart(2, '0')}`;
  };

  const handleMouseDown = (e: React.MouseEvent, clipId: string, type: 'drag' | 'resize-left' | 'resize-right') => {
    e.preventDefault();
    e.stopPropagation(); // Prevent timeline-container's mouseup from firing immediately

    const clip = track.clips.find(c => c.id === clipId);
    if (!clip) return;

    setLocalActiveClipId(clipId);
    setInteractionType(type);
    setInitialMouseX(e.clientX);
    setInitialClipStart(clip.start);
    setInitialClipDuration(clip.duration);
    setCurrentClipStart(clip.start);
    setCurrentClipDuration(clip.duration);
    setHoverTooltip(null); // Hide hover tooltip when interaction starts

    // Add global listeners
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (!localActiveClipId || !interactionType) return;

    const dx = (e.clientX - initialMouseX) / PIXELS_PER_SECOND;
    let newStart = initialClipStart;
    let newDuration = initialClipDuration;

    if (interactionType === 'drag') {
      newStart = initialClipStart + dx;
    } else if (interactionType === 'resize-right') {
      newDuration = initialClipDuration + dx;
    } else if (interactionType === 'resize-left') {
      newStart = initialClipStart + dx;
      newDuration = initialClipDuration - dx;
    }

    // Apply snapping
    newStart = Math.round(newStart / SNAP_INTERVAL) * SNAP_INTERVAL;
    newDuration = Math.round(newDuration / SNAP_INTERVAL) * SNAP_INTERVAL;

    // Clamp boundaries
    newStart = Math.max(0, newStart);
    newDuration = Math.max(SNAP_INTERVAL, newDuration); // Minimum duration

    // If resizing left, ensure newStart + newDuration doesn't exceed original end
    if (interactionType === 'resize-left') {
      const originalEnd = initialClipStart + initialClipDuration;
      if (newStart + newDuration > originalEnd) {
        newDuration = originalEnd - newStart;
        if (newDuration < SNAP_INTERVAL) { // Prevent duration from going too small
          newDuration = SNAP_INTERVAL;
          newStart = originalEnd - newDuration;
        }
      }
    }

    // Prevent clip from going past other clips on the same track (robust overlap prevention)
    if (interactionType === 'drag') {
      const otherClips = track.clips.filter(c => c.id !== localActiveClipId);

      // Sort other clips by start time to easily find preceding/succeeding clips
      otherClips.sort((a, b) => a.start - b.start);

      let minStart = 0; // Clamp to beginning of track
      let maxStart = Infinity; // Clamp to end of track (or next clip)

      for (const otherClip of otherClips) {
        // If the dragging clip is before the other clip
        if (newStart + newDuration > otherClip.start && newStart < otherClip.start) {
          // Dragging clip is trying to overlap from the left
          maxStart = Math.min(maxStart, otherClip.start - newDuration);
        }
        // If the dragging clip is after the other clip
        else if (newStart < otherClip.start + otherClip.duration && newStart + newDuration > otherClip.start + otherClip.duration) {
          // Dragging clip is trying to overlap from the right
          minStart = Math.max(minStart, otherClip.start + otherClip.duration);
        }
      }

      newStart = Math.max(minStart, Math.min(newStart, maxStart));
    }

    setCurrentClipStart(newStart);
    setCurrentClipDuration(newDuration);

    // Update tooltip
    const end = newStart + newDuration;
    setTooltip({
      message: `Start: ${formatTime(newStart)} | End: ${formatTime(end)}`,
      x: e.clientX + 10,
      y: e.clientY + 10,
    });
  };

  const handleMouseUp = () => {
    if (localActiveClipId && interactionType) {
      stateManager.actions.updateClip(track.id, localActiveClipId, {
        start: currentClipStart,
        duration: currentClipDuration,
      });

      // After updating the clip, check if timeline duration needs to be extended
      const { timelineTracks, workspaceSettings } = stateManager.getUIState();
      const currentMaxDuration = parseDurationToSeconds(workspaceSettings.duration, workspaceSettings.fps);
      let newMaxDuration = currentMaxDuration;

      timelineTracks.forEach(t => {
        t.clips.forEach(clip => {
          newMaxDuration = Math.max(newMaxDuration, clip.start + clip.duration);
        });
      });
      // Round up to the nearest second for display purposes
      newMaxDuration = Math.ceil(newMaxDuration);

      // Only update if it actually changed
      if (newMaxDuration !== currentMaxDuration) {
        // Convert back to HH:MM:SS:FF format for stateManager
        const hours = Math.floor(newMaxDuration / 3600);
        const minutes = Math.floor((newMaxDuration % 3600) / 60);
        const seconds = Math.floor(newMaxDuration % 60);
        const frames = 0; // For simplicity, not calculating frames for total duration

        const newDurationString = `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}:${frames.toString().padStart(2, '0')}`;
        stateManager.actions.setWorkspaceSettings({ duration: newDurationString });
      }
    }

    setLocalActiveClipId(null);
    setInteractionType(null);
    setTooltip(null);
    window.removeEventListener('mousemove', handleMouseMove);
    window.removeEventListener('mouseup', handleMouseUp);
  };

  const handleClipMouseEnter = (e: React.MouseEvent, clip: Clip) => {
    if (!localActiveClipId) { // Only show hover tooltip if not dragging/resizing
      const end = clip.start + clip.duration;
      setHoverTooltip({
        message: `Start: ${formatTime(clip.start)} | End: ${formatTime(end)}`,
        x: e.clientX + 10,
        y: e.clientY + 10,
      });
    }
  };

  const handleClipMouseLeave = () => {
    setHoverTooltip(null);
  };

  return (
    <div className={`track ${track.type}`}>
      <div className="track-header">{track.type.toUpperCase()}</div>
      <div className="clips-area">
        {track.clips.map(clip => {
          const isInteracting = localActiveClipId === clip.id;
          const displayStart = isInteracting ? currentClipStart : clip.start;
          const displayDuration = isInteracting ? currentClipDuration : clip.duration;

          return (
            <div
              key={clip.id}
              className={`clip ${isInteracting ? 'dragging' : ''} ${globalActiveClipId === clip.id ? 'active' : ''}`}
              style={{ left: `${displayStart * PIXELS_PER_SECOND}px`, width: `${displayDuration * PIXELS_PER_SECOND}px` }}
              onMouseDown={(e) => handleMouseDown(e, clip.id, 'drag')}
              onMouseEnter={(e) => handleClipMouseEnter(e, clip)}
              onMouseLeave={handleClipMouseLeave}
            >
              <div
                className="clip-handle left"
                onMouseDown={(e) => handleMouseDown(e, clip.id, 'resize-left')}
              ></div>
              {clip.assetId}
              <div
                className="clip-handle right"
                onMouseDown={(e) => handleMouseDown(e, clip.id, 'resize-right')}
              ></div>
            </div>
          );
        })}
      </div>
      {tooltip && (
        <div className="timeline-tooltip" style={{ left: tooltip.x, top: tooltip.y }}>
          {tooltip.message}
        </div>
      )}
      {hoverTooltip && !localActiveClipId && ( // Show hover tooltip only if not interacting
        <div className="timeline-tooltip" style={{ left: hoverTooltip.x, top: hoverTooltip.y }}>
          {hoverTooltip.message}
        </div>
      )}
    </div>
  );
};

const Timeline: React.FC = () => {
  const [uiState, setUiState] = useState<UIState>(stateManager.getUIState());
  const lastTimeRef = useRef(0);
  const animationFrameIdRef = useRef<number | null>(null);
  const prevSelectedClipIdRef = useRef<string | null>(null); // To track changes in selectedClipId

  const timelineDurationSeconds = parseDurationToSeconds(uiState.workspaceSettings.duration, uiState.workspaceSettings.fps);

  const updatePlayhead = (timestamp: number) => {
    if (!stateManager.getUIState().isPlaying) {
      animationFrameIdRef.current = null;
      return;
    }

    if (lastTimeRef.current === 0) {
      lastTimeRef.current = timestamp;
    }

    const delta = (timestamp - lastTimeRef.current) / 1000;
    lastTimeRef.current = timestamp;

    let newPlayheadPosition = uiState.playheadPosition + delta;

    if (newPlayheadPosition >= timelineDurationSeconds) {
      newPlayheadPosition = 0; // Loop or stop
      stateManager.actions.togglePlay(); // Stop playing
    }

    // Determine active clip and update selectedAssetId
    let currentActiveClip: Clip | null = null;
    for (const track of uiState.timelineTracks) {
      currentActiveClip = track.clips.find(clip =>
        newPlayheadPosition >= clip.start && newPlayheadPosition < (clip.start + clip.duration)
      );
      if (currentActiveClip) break;
    }

    stateManager.actions.movePlayhead(newPlayheadPosition);
    stateManager.actions.selectClip(currentActiveClip ? currentActiveClip.id : null); // Update selected clip based on playhead

    // Log when a new clip becomes active or leaves a clip
    if (currentActiveClip && currentActiveClip.id !== prevSelectedClipIdRef.current) {
      stateManager.actions.addAgentLog(`Playhead entered clip: ${currentActiveClip.id} (Asset: ${currentActiveClip.assetId})`);
    } else if (!currentActiveClip && prevSelectedClipIdRef.current) {
      stateManager.actions.addAgentLog(`Playhead left clip: ${prevSelectedClipIdRef.current}`);
    }
    prevSelectedClipIdRef.current = currentActiveClip ? currentActiveClip.id : null;

    animationFrameIdRef.current = requestAnimationFrame(updatePlayhead);
  };

  useEffect(() => {
    const unsubscribe = stateManager.subscribe((newUiState) => {
      setUiState(newUiState);
    });

    return () => {
      unsubscribe();
      if (animationFrameIdRef.current) {
        cancelAnimationFrame(animationFrameIdRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (uiState.isPlaying && animationFrameIdRef.current === null) {
      lastTimeRef.current = performance.now(); // Reset lastTime when playback starts
      animationFrameIdRef.current = requestAnimationFrame(updatePlayhead);
      stateManager.actions.addAgentLog('Playback started.');
    } else if (!uiState.isPlaying && animationFrameIdRef.current !== null) {
      cancelAnimationFrame(animationFrameIdRef.current);
      animationFrameIdRef.current = null;
      lastTimeRef.current = 0; // Reset lastTime when playback stops
      stateManager.actions.addAgentLog('Playback stopped.');
    }
  }, [uiState.isPlaying, uiState.playheadPosition, timelineDurationSeconds]); // Add playheadPosition and timelineDurationSeconds to dependencies

  return (
    <div id="timeline-panel">
      <EditBar />
      <div className="timeline-container">
        <Ruler duration={timelineDurationSeconds} />
        <div className="tracks-container" style={{ width: `${timelineDurationSeconds * PIXELS_PER_SECOND}px` }}>
          {uiState.timelineTracks.map(track => (
            <Track key={track.id} track={track} activeClipId={uiState.selectedClipId} />
          ))}
        </div>
        <div className="playhead" style={{ left: `${uiState.playheadPosition * PIXELS_PER_SECOND}px` }}></div>
      </div>
    </div>
  );
};

export default Timeline;