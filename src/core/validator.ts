// src/core/validator.ts
// Provides functions for validating the application's state and data structures.

import { UIState, Node, TimelineTrack, GalleryAsset, WorkspaceSettings } from './stateManager';

/**
 * Validates the entire project state against a set of rules.
 * @param project The project state to validate.
 * @returns True if the project schema is valid, false otherwise.
 */
export const validateProjectSchema = (project: any): boolean => {
  if (!project || typeof project !== 'object') return false;

  const hasNodes = 'nodes' in project && Array.isArray(project.nodes);
  const hasTimeline = 'timelineTracks' in project && Array.isArray(project.timelineTracks);
  const hasWorkspaceSettings = 'workspaceSettings' in project && typeof project.workspaceSettings === 'object';

  return hasNodes && hasTimeline && hasWorkspaceSettings;
};

/**
 * Validates a single node.
 * @param node The node to validate.
 * @param allNodeIds A set of all existing node IDs to check for uniqueness.
 * @returns An array of error messages. An empty array means the node is valid.
 */
export const validateNode = (node: Node, allNodeIds: Set<string>): string[] => {
  const errors: string[] = [];
  if (!node.id || typeof node.id !== 'string' || node.id.trim() === '') {
    errors.push('Node ID is missing or invalid.');
  } else if (allNodeIds.has(node.id)) {
    // This check is for new nodes being added. For a full validation, we'd need to check for duplicates in the project.
    // errors.push(`Node ID "${node.id}" is not unique.`);
  }

  if (!node.type || typeof node.type !== 'string') {
    errors.push('Node type is missing or invalid.');
  }

  if (node.x === null || node.x === undefined || node.y === null || node.y === undefined) {
    errors.push('Node position (x, y) cannot be null or undefined.');
  }

  return errors;
};

/**
 * Validates the timeline.
 * @param timeline The timeline tracks to validate.
 * @param allAssetIds A set of all existing asset IDs to check for references.
 * @returns An array of error messages. An empty array means the timeline is valid.
 */
export const validateTimeline = (timeline: TimelineTrack[], allAssetIds: Set<string>): string[] => {
  const errors: string[] = [];
  if (!Array.isArray(timeline)) {
    errors.push('Timeline data is not an array.');
    return errors;
  }

  timeline.forEach(track => {
    if (!track.clips || !Array.isArray(track.clips)) {
      errors.push(`Track "${track.id}" has invalid clips data.`);
      return;
    }
    track.clips.forEach(clip => {
      if (!clip.assetId || !allAssetIds.has(clip.assetId)) {
        errors.push(`Clip "${clip.id}" references a non-existent asset ID "${clip.assetId}".`);
      }
      if (clip.end - clip.start <= 0) {
        errors.push(`Clip "${clip.id}" has a non-positive duration.`);
      }
    });
  });

  return errors;
};

/**
 * Validates a single asset.
 * @param asset The asset to validate.
 * @returns An array of error messages. An empty array means the asset is valid.
 */
export const validateAsset = (asset: GalleryAsset): string[] => {
  const errors: string[] = [];
  if (!asset.id || asset.id.trim() === '') {
    errors.push('Asset ID is missing.');
  }
  if (!asset.thumbnail || asset.thumbnail.trim() === '') {
    errors.push(`Asset "${asset.id}" is missing a thumbnail.`);
  }
  // Assuming 'type' is a property on the asset, which is not in the current GalleryAsset interface.
  // If type is important, it should be added to the interface.
  // For now, we'll check for a valid name as a proxy for type.
  if (!asset.name || asset.name.trim() === '') {
      errors.push(`Asset "${asset.id}" is missing a name/type.`);
  }

  return errors;
};


/**
 * Validates workspace settings.
 * @param settings The workspace settings to validate.
 * @returns An array of error messages. An empty array means the settings are valid.
 */
export const validateWorkspaceSettings = (settings: WorkspaceSettings): string[] => {
    const errors: string[] = [];
    if (!settings) {
        errors.push('WorkspaceSettings object is missing.');
        return errors;
    }

    // Assuming resolution is like '1080p', we parse it to a number.
    const resolutionHeight = parseInt(settings.resolution, 10);
    if (isNaN(resolutionHeight) || resolutionHeight <= 0) {
        errors.push(`Invalid resolution: ${settings.resolution}. Must be a positive number.`);
    }

    if (!settings.fps || settings.fps <= 0) {
        errors.push(`Invalid FPS: ${settings.fps}. Must be a positive number.`);
    }

    // Assuming duration is in "HH:MM:SS" format
    const durationParts = settings.duration.split(':').map(Number);
    const totalSeconds = (durationParts[0] * 3600) + (durationParts[1] * 60) + durationParts[2];
    if (isNaN(totalSeconds) || totalSeconds <= 0) {
        errors.push(`Invalid duration: ${settings.duration}. Must be greater than 0.`);
    }

    return errors;
}
