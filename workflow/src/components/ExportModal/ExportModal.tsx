import React, { useState, useEffect } from 'react';
import './ExportModal.css';
import { stateManager } from '../../core/stateManager';
import { eventBus } from '../../core/eventBus';

export interface ExportSettings {
  format: 'mp4' | 'webm' | 'gif';
  quality: '480p' | '720p' | '1080p' | '4k';
  fps: 24 | 30 | 60;
  codec?: string;
}

interface ExportProgress {
  stage: 'preparing' | 'rendering' | 'encoding' | 'complete' | 'error';
  progress: number; // 0-100
  currentFrame?: number;
  totalFrames?: number;
  message: string;
  estimatedTimeRemaining?: number; // seconds
}

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const ExportModal: React.FC<ExportModalProps> = ({ isOpen, onClose }) => {
  const [settings, setSettings] = useState<ExportSettings>({
    format: 'mp4',
    quality: '1080p',
    fps: 30,
  });

  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [canExport, setCanExport] = useState(true);

  useEffect(() => {
    // Check if timeline has clips
    const uiState = stateManager.getUIState();
    const hasClips = uiState.timelineTracks.some(track => track.clips.length > 0);
    setCanExport(hasClips);
  }, [isOpen]);

  useEffect(() => {
    // Listen for export progress events
    const handleExportProgress = (progress: ExportProgress) => {
      setExportProgress(progress);
      if (progress.stage === 'complete' || progress.stage === 'error') {
        setIsExporting(false);
      }
    };

    eventBus.on('exportProgress', handleExportProgress);
    return () => eventBus.off('exportProgress', handleExportProgress);
  }, []);

  const handleExport = async () => {
    if (!canExport) return;

    setIsExporting(true);
    setExportProgress({
      stage: 'preparing',
      progress: 0,
      message: 'Preparing export...',
    });

    try {
      // Import the video renderer dynamically
      const { VideoRenderer } = await import('../../core/videoRenderer');
      const renderer = new VideoRenderer();
      await renderer.exportTimeline(settings);
    } catch (error) {
      console.error('Export failed:', error);
      setExportProgress({
        stage: 'error',
        progress: 0,
        message: error instanceof Error ? error.message : 'Export failed',
      });
      setIsExporting(false);
    }
  };

  const handleCancel = () => {
    if (isExporting) {
      eventBus.emit('cancelExport');
      setIsExporting(false);
      setExportProgress(null);
    }
    onClose();
  };

  const getQualityResolution = (quality: string): string => {
    const resolutions: Record<string, string> = {
      '480p': '854 × 480',
      '720p': '1280 × 720',
      '1080p': '1920 × 1080',
      '4k': '3840 × 2160',
    };
    return resolutions[quality] || '';
  };

  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  if (!isOpen) return null;

  return (
    <div className="export-modal-overlay" onClick={handleCancel}>
      <div className="export-modal" onClick={(e) => e.stopPropagation()}>
        <div className="export-modal-header">
          <h2>Export Timeline</h2>
          <button 
            className="export-modal-close" 
            onClick={handleCancel}
            aria-label="Close export modal"
          >
            ×
          </button>
        </div>

        {!isExporting ? (
          <div className="export-modal-content">
            {!canExport && (
              <div className="export-warning">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                  <line x1="12" y1="9" x2="12" y2="13" />
                  <line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
                <span>Timeline is empty. Add clips before exporting.</span>
              </div>
            )}

            <div className="export-section">
              <label className="export-label">Format</label>
              <div className="export-format-grid">
                {(['mp4', 'webm', 'gif'] as const).map((format) => (
                  <button
                    key={format}
                    className={`export-format-btn ${settings.format === format ? 'active' : ''}`}
                    onClick={() => setSettings({ ...settings, format })}
                  >
                    <span className="format-icon">{format.toUpperCase()}</span>
                    <span className="format-desc">
                      {format === 'mp4' && 'Best compatibility'}
                      {format === 'webm' && 'Smaller file size'}
                      {format === 'gif' && 'Animated image'}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="export-section">
              <label className="export-label">Quality</label>
              <div className="export-quality-grid">
                {(['480p', '720p', '1080p', '4k'] as const).map((quality) => (
                  <button
                    key={quality}
                    className={`export-quality-btn ${settings.quality === quality ? 'active' : ''}`}
                    onClick={() => setSettings({ ...settings, quality })}
                  >
                    <span className="quality-label">{quality}</span>
                    <span className="quality-resolution">{getQualityResolution(quality)}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="export-section">
              <label className="export-label">Frame Rate</label>
              <div className="export-fps-grid">
                {([24, 30, 60] as const).map((fps) => (
                  <button
                    key={fps}
                    className={`export-fps-btn ${settings.fps === fps ? 'active' : ''}`}
                    onClick={() => setSettings({ ...settings, fps })}
                  >
                    {fps} FPS
                  </button>
                ))}
              </div>
            </div>

            <div className="export-info">
              <div className="export-info-item">
                <span className="info-label">Output Format:</span>
                <span className="info-value">{settings.format.toUpperCase()}</span>
              </div>
              <div className="export-info-item">
                <span className="info-label">Resolution:</span>
                <span className="info-value">{getQualityResolution(settings.quality)}</span>
              </div>
              <div className="export-info-item">
                <span className="info-label">Frame Rate:</span>
                <span className="info-value">{settings.fps} FPS</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="export-progress-container">
            <div className="export-stage-indicator">
              <div className={`stage-dot ${exportProgress?.stage === 'preparing' ? 'active' : exportProgress && ['rendering', 'encoding', 'complete'].includes(exportProgress.stage) ? 'complete' : ''}`} />
              <div className="stage-line" />
              <div className={`stage-dot ${exportProgress?.stage === 'rendering' ? 'active' : exportProgress?.stage === 'encoding' || exportProgress?.stage === 'complete' ? 'complete' : ''}`} />
              <div className="stage-line" />
              <div className={`stage-dot ${exportProgress?.stage === 'encoding' ? 'active' : exportProgress?.stage === 'complete' ? 'complete' : ''}`} />
              <div className="stage-line" />
              <div className={`stage-dot ${exportProgress?.stage === 'complete' ? 'complete' : ''}`} />
            </div>

            <div className="export-stage-labels">
              <span>Preparing</span>
              <span>Rendering</span>
              <span>Encoding</span>
              <span>Complete</span>
            </div>

            <div className="export-progress-bar">
              <div 
                className="export-progress-fill" 
                style={{ width: `${exportProgress?.progress || 0}%` }}
              />
            </div>

            <div className="export-progress-text">
              {exportProgress?.message}
            </div>

            {exportProgress?.currentFrame !== undefined && exportProgress?.totalFrames !== undefined && (
              <div className="export-frame-count">
                Frame {exportProgress.currentFrame} of {exportProgress.totalFrames}
              </div>
            )}

            {exportProgress?.estimatedTimeRemaining !== undefined && (
              <div className="export-time-remaining">
                Estimated time remaining: {formatTime(exportProgress.estimatedTimeRemaining)}
              </div>
            )}

            {exportProgress?.stage === 'error' && (
              <div className="export-error">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="15" y1="9" x2="9" y2="15" />
                  <line x1="9" y1="9" x2="15" y2="15" />
                </svg>
                <span>Export failed. Please try again.</span>
              </div>
            )}
          </div>
        )}

        <div className="export-modal-footer">
          {!isExporting ? (
            <>
              <button 
                className="export-btn-cancel" 
                onClick={handleCancel}
              >
                Cancel
              </button>
              <button 
                className="export-btn-primary" 
                onClick={handleExport}
                disabled={!canExport}
              >
                Start Export
              </button>
            </>
          ) : exportProgress?.stage !== 'complete' ? (
            <button 
              className="export-btn-cancel" 
              onClick={handleCancel}
            >
              Cancel Export
            </button>
          ) : (
            <button 
              className="export-btn-primary" 
              onClick={handleCancel}
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default ExportModal;
