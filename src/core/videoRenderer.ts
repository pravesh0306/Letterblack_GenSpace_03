/**
 * Video Renderer - Handles timeline export to video formats
 * Implements canvas-based frame-by-frame rendering with MediaRecorder API
 */

import { stateManager, TimelineClip, TimelineTrack, GalleryAsset } from './stateManager';
import { eventBus } from './eventBus';
import type { ExportSettings } from '../components/ExportModal/ExportModal';

interface QualitySettings {
  width: number;
  height: number;
  videoBitsPerSecond: number;
}

export class VideoRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private mediaRecorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private isCancelled = false;
  private startTime = 0;
  private audioContext: AudioContext | null = null;
  private audioDestination: MediaStreamAudioDestinationNode | null = null;
  private audioSources: Map<string, AudioBufferSourceNode> = new Map();

  constructor() {
    this.canvas = document.createElement('canvas');
    const context = this.canvas.getContext('2d');
    if (!context) {
      throw new Error('Failed to get 2D context from canvas');
    }
    this.ctx = context;
  }

  /**
   * Main export function
   */
  async exportTimeline(settings: ExportSettings): Promise<void> {
    this.isCancelled = false;
    this.startTime = Date.now();
    this.chunks = [];

    try {
      // Setup canvas dimensions based on quality
      const qualitySettings = this.getQualitySettings(settings.quality);
      this.canvas.width = qualitySettings.width;
      this.canvas.height = qualitySettings.height;

      // Get timeline data
      const uiState = stateManager.getUIState();
      const tracks = uiState.timelineTracks;

      if (tracks.every(track => track.clips.length === 0)) {
        throw new Error('Timeline is empty');
      }

      // Calculate total duration and frames
      const duration = this.calculateTimelineDuration(tracks);
      const totalFrames = Math.ceil(duration * settings.fps);

      eventBus.emit('exportProgress', {
        stage: 'preparing',
        progress: 10,
        message: 'Analyzing timeline...',
        totalFrames,
      });

      // Setup audio context and load audio clips
      await this.setupAudioMixing(tracks, duration);

      // Setup MediaRecorder
      await this.setupMediaRecorder(settings, qualitySettings);

      eventBus.emit('exportProgress', {
        stage: 'rendering',
        progress: 20,
        message: 'Rendering frames...',
        currentFrame: 0,
        totalFrames,
      });

      // Start audio playback if available
      if (this.audioContext && this.audioSources.size > 0) {
        this.startAudioPlayback(tracks);
      }

      // Render frames
      await this.renderFrames(tracks, settings.fps, totalFrames);

      if (this.isCancelled) {
        throw new Error('Export cancelled by user');
      }

      eventBus.emit('exportProgress', {
        stage: 'encoding',
        progress: 80,
        message: 'Encoding video...',
      });

      // Finalize recording
      await this.finalizeRecording();

      eventBus.emit('exportProgress', {
        stage: 'complete',
        progress: 100,
        message: 'Export complete!',
      });

      // Download the file
      this.downloadVideo(settings.format);

    } catch (error) {
      console.error('Export error:', error);
      eventBus.emit('exportProgress', {
        stage: 'error',
        progress: 0,
        message: error instanceof Error ? error.message : 'Export failed',
      });
      throw error;
    } finally {
      this.cleanupAudio();
    }
  }

  /**
   * Get quality settings based on preset
   */
  private getQualitySettings(quality: string): QualitySettings {
    const settings: Record<string, QualitySettings> = {
      '480p': { width: 854, height: 480, videoBitsPerSecond: 2500000 },
      '720p': { width: 1280, height: 720, videoBitsPerSecond: 5000000 },
      '1080p': { width: 1920, height: 1080, videoBitsPerSecond: 8000000 },
      '4k': { width: 3840, height: 2160, videoBitsPerSecond: 20000000 },
    };
    return settings[quality] || settings['1080p'];
  }

  /**
   * Setup audio mixing with Web Audio API
   */
  private async setupAudioMixing(tracks: TimelineTrack[], duration: number): Promise<void> {
    // Initialize audio context
    this.audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    this.audioDestination = this.audioContext.createMediaStreamDestination();

    // Find all audio clips
    const audioClips: TimelineClip[] = [];
    const uiState = stateManager.getUIState();
    for (const track of tracks) {
      for (const clip of track.clips) {
        const asset = uiState.assets?.find((a: GalleryAsset) => a.id === clip.assetId);
        if (asset && asset.thumbnail.startsWith('data:audio')) {
          audioClips.push(clip);
        }
      }
    }

    // Load and decode audio buffers
    for (const clip of audioClips) {
      try {
        const asset = uiState.assets?.find((a: GalleryAsset) => a.id === clip.assetId);
        if (!asset) continue;

        const response = await fetch(asset.thumbnail);
        const arrayBuffer = await response.arrayBuffer();
        const audioBuffer = await this.audioContext.decodeAudioData(arrayBuffer);

        // Create audio source for this clip
        const source = this.audioContext.createBufferSource();
        source.buffer = audioBuffer;
        
        // Create gain node for volume control
        const gainNode = this.audioContext.createGain();
        gainNode.gain.value = 1.0; // Full volume, could be configurable
        
        // Connect: source -> gain -> destination
        source.connect(gainNode);
        gainNode.connect(this.audioDestination);

        this.audioSources.set(clip.id, source);
      } catch (error) {
        console.warn(`Failed to load audio for clip ${clip.id}:`, error);
      }
    }
  }

  /**
   * Start audio playback synchronized with video rendering
   */
  private startAudioPlayback(tracks: TimelineTrack[]): void {
    if (!this.audioContext) return;

    const currentTime = this.audioContext.currentTime;

    for (const track of tracks) {
      for (const clip of track.clips) {
        const source = this.audioSources.get(clip.id);
        if (source) {
          const clipStartTime = clip.start / 10; // Convert pixels to seconds
          const clipDuration = clip.duration / 10;
          
          try {
            source.start(currentTime + clipStartTime, 0, clipDuration);
          } catch (error) {
            console.warn(`Failed to start audio for clip ${clip.id}:`, error);
          }
        }
      }
    }
  }

  /**
   * Setup MediaRecorder with appropriate codec and audio mixing
   */
  private async setupMediaRecorder(
    settings: ExportSettings,
    qualitySettings: QualitySettings
  ): Promise<void> {
    const videoStream = this.canvas.captureStream(settings.fps);
    
    // Combine video and audio streams if audio is available
    let combinedStream: MediaStream;
    if (this.audioDestination && this.audioSources.size > 0) {
      combinedStream = new MediaStream([
        ...videoStream.getVideoTracks(),
        ...this.audioDestination.stream.getAudioTracks()
      ]);
    } else {
      combinedStream = videoStream;
    }

    const mimeTypes = {
      mp4: 'video/mp4',
      webm: 'video/webm;codecs=vp9',
      gif: 'image/gif', // Will be handled differently
    };

    let mimeType = mimeTypes[settings.format];

    // Fallback if codec not supported
    if (!MediaRecorder.isTypeSupported(mimeType)) {
      console.warn(`${mimeType} not supported, falling back to webm`);
      mimeType = 'video/webm';
    }

    this.mediaRecorder = new MediaRecorder(combinedStream, {
      mimeType,
      videoBitsPerSecond: qualitySettings.videoBitsPerSecond,
    });

    this.mediaRecorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        this.chunks.push(event.data);
      }
    };

    // Listen for cancel events
    const cancelHandler = () => {
      this.isCancelled = true;
      this.mediaRecorder?.stop();
      this.cleanupAudio();
    };
    eventBus.on('cancelExport', cancelHandler);

    this.mediaRecorder.start();
  }

  /**
   * Calculate total timeline duration in seconds
   */
  private calculateTimelineDuration(tracks: TimelineTrack[]): number {
    let maxDuration = 0;

    for (const track of tracks) {
      for (const clip of track.clips) {
        const clipEnd = clip.start + clip.duration;
        if (clipEnd > maxDuration) {
          maxDuration = clipEnd;
        }
      }
    }

    // Convert pixels to seconds (assuming 10 pixels = 1 second as default)
    return maxDuration / 10;
  }

  /**
   * Render all frames for the timeline
   */
  private async renderFrames(
    tracks: TimelineTrack[],
    fps: number,
    totalFrames: number
  ): Promise<void> {
    const frameDuration = 1000 / fps; // milliseconds per frame
    const uiState = stateManager.getUIState();

    for (let frameIndex = 0; frameIndex < totalFrames; frameIndex++) {
      if (this.isCancelled) break;

      const currentTime = frameIndex / fps; // current time in seconds

      // Clear canvas
      this.ctx.fillStyle = '#000000';
      this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

      // Render all active clips at current time
      for (const track of tracks) {
        for (const clip of track.clips) {
          const clipStartTime = clip.start / 10; // Convert pixels to seconds
          const clipDuration = clip.duration / 10;
          const clipEndTime = clipStartTime + clipDuration;

          if (currentTime >= clipStartTime && currentTime < clipEndTime) {
            await this.renderClip(clip, currentTime - clipStartTime, uiState.assets || []);
          }
        }
      }

      // Update progress
      const progress = 20 + ((frameIndex / totalFrames) * 60);
      const elapsed = Date.now() - this.startTime;
      const estimatedTotal = (elapsed / frameIndex) * totalFrames;
      const estimatedRemaining = Math.ceil((estimatedTotal - elapsed) / 1000);

      if (frameIndex % 10 === 0) { // Update every 10 frames to avoid too many events
        eventBus.emit('exportProgress', {
          stage: 'rendering',
          progress,
          message: 'Rendering frames...',
          currentFrame: frameIndex + 1,
          totalFrames,
          estimatedTimeRemaining: estimatedRemaining,
        });
      }

      // Wait for frame duration
      await new Promise(resolve => setTimeout(resolve, frameDuration));
    }
  }

  /**
   * Render a single clip onto the canvas
   */
  private async renderClip(
    clip: TimelineClip,
    relativeTime: number,
    gallery: GalleryAsset[]
  ): Promise<void> {
    // Find the asset for this clip
    const asset = gallery.find(a => a.id === clip.assetId);
    if (!asset) return;

    try {
      if (asset.thumbnail.startsWith('data:image') || asset.thumbnail.startsWith('blob:')) {
        await this.renderImage(asset.thumbnail);
      } else if (asset.thumbnail.startsWith('data:video') || asset.thumbnail.startsWith('blob:')) {
        await this.renderVideo(asset.thumbnail, relativeTime);
      } else if (asset.thumbnail.startsWith('data:audio')) {
        // Audio clips - show waveform or placeholder
        this.renderAudioPlaceholder(clip);
      }
    } catch (error) {
      console.error('Error rendering clip:', error);
      // Render error placeholder
      this.renderErrorPlaceholder();
    }
  }

  /**
   * Render an image asset
   */
  private renderImage(src: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        // Calculate scaling to fit canvas while maintaining aspect ratio
        const scale = Math.min(
          this.canvas.width / img.width,
          this.canvas.height / img.height
        );
        const x = (this.canvas.width - img.width * scale) / 2;
        const y = (this.canvas.height - img.height * scale) / 2;

        this.ctx.drawImage(img, x, y, img.width * scale, img.height * scale);
        resolve();
      };
      img.onerror = reject;
      img.src = src;
    });
  }

  /**
   * Render a video asset at specific time
   */
  private renderVideo(src: string, time: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const video = document.createElement('video');
      video.onloadeddata = () => {
        video.currentTime = time;
      };
      video.onseeked = () => {
        const scale = Math.min(
          this.canvas.width / video.videoWidth,
          this.canvas.height / video.videoHeight
        );
        const x = (this.canvas.width - video.videoWidth * scale) / 2;
        const y = (this.canvas.height - video.videoHeight * scale) / 2;

        this.ctx.drawImage(video, x, y, video.videoWidth * scale, video.videoHeight * scale);
        resolve();
      };
      video.onerror = reject;
      video.src = src;
    });
  }

  /**
   * Render audio placeholder (waveform or icon)
   */
  private renderAudioPlaceholder(clip: TimelineClip): void {
    this.ctx.fillStyle = '#1f1f1f';
    this.ctx.fillRect(0, this.canvas.height - 100, this.canvas.width, 100);

    this.ctx.fillStyle = '#3b82f6';
    this.ctx.font = '20px Inter, sans-serif';
    this.ctx.textAlign = 'center';
    this.ctx.fillText('🎵 Audio Track', this.canvas.width / 2, this.canvas.height - 50);
  }

  /**
   * Render error placeholder
   */
  private renderErrorPlaceholder(): void {
    this.ctx.fillStyle = '#1a1a1a';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    this.ctx.fillStyle = '#ef4444';
    this.ctx.font = '24px Inter, sans-serif';
    this.ctx.textAlign = 'center';
    this.ctx.fillText('⚠️ Asset Not Found', this.canvas.width / 2, this.canvas.height / 2);
  }

  /**
   * Finalize recording and create blob
   */
  private finalizeRecording(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.mediaRecorder) {
        resolve();
        return;
      }

      this.mediaRecorder.onstop = () => {
        resolve();
      };

      this.mediaRecorder.stop();
    });
  }

  /**
   * Download the rendered video
   */
  private downloadVideo(format: string): void {
    const blob = new Blob(this.chunks, { type: `video/${format}` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LETTERBLACK_Export_${Date.now()}.${format}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  /**
   * Cleanup audio resources
   */
  private cleanupAudio(): void {
    // Stop all audio sources
    for (const [, source] of this.audioSources) {
      try {
        source.stop();
        source.disconnect();
      } catch (error) {
        // Source may already be stopped
      }
    }
    this.audioSources.clear();

    // Close audio context
    if (this.audioContext && this.audioContext.state !== 'closed') {
      this.audioContext.close();
    }
    this.audioContext = null;
    this.audioDestination = null;
  }

  /**
   * Cleanup resources
   */
  cleanup(): void {
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      this.mediaRecorder.stop();
    }
    this.mediaRecorder = null;
    this.chunks = [];
    this.cleanupAudio();
  }
}
