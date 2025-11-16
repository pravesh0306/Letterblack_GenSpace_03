/**
 * ValidatorService - Comprehensive validation system
 * 
 * Handles:
 * - Schema validation
 * - Node graph validation
 * - Timeline validation
 * - AI response validation
 * - State mutation validation
 */

import { AgentResponse, AgentActionType } from '../core/AgentCore';
import { UIState } from '../core/stateManager';

export interface ValidationError {
  field: string;
  message: string;
  value?: any;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
}

/**
 * Production Validator Service
 */
export class ValidatorService {
  /**
   * Validate node structure
   */
  validateNode(node: any): ValidationResult {
    const errors: ValidationError[] = [];

    if (!node) {
      errors.push({ field: 'node', message: 'Node cannot be null or undefined' });
      return { valid: false, errors };
    }

    if (!node.id || typeof node.id !== 'string') {
      errors.push({ field: 'id', message: 'Node must have a valid string ID' });
    }

    if (!node.type || typeof node.type !== 'string') {
      errors.push({ field: 'type', message: 'Node must have a valid type' });
    }

    if (!['Prompt', 'Generative', 'Timeline', 'Merge'].includes(node.type)) {
      errors.push({
        field: 'type',
        message: `Invalid node type: ${node.type}. Must be one of: Prompt, Generative, Timeline, Merge`,
      });
    }

    if (typeof node.x !== 'number' || typeof node.y !== 'number') {
      errors.push({ field: 'position', message: 'Node must have valid x, y coordinates' });
    }

    if (node.type === 'Prompt' && (!node.properties || !node.properties.promptText)) {
      errors.push({
        field: 'properties.promptText',
        message: 'Prompt node must have promptText property',
      });
    }

    return { valid: errors.length === 0, errors };
  }

  /**
   * Validate timeline track
   */
  validateTimelineTrack(track: any): ValidationResult {
    const errors: ValidationError[] = [];

    if (!track) {
      errors.push({ field: 'track', message: 'Track cannot be null or undefined' });
      return { valid: false, errors };
    }

    if (!track.id || typeof track.id !== 'string') {
      errors.push({ field: 'id', message: 'Track must have a valid string ID' });
    }

    if (!['video', 'audio'].includes(track.type)) {
      errors.push({
        field: 'type',
        message: `Invalid track type: ${track.type}. Must be 'video' or 'audio'`,
      });
    }

    if (!Array.isArray(track.clips)) {
      errors.push({ field: 'clips', message: 'Track must have clips array' });
    } else {
      track.clips.forEach((clip: any, index: number) => {
        const clipErrors = this.validateClip(clip);
        if (!clipErrors.valid) {
          clipErrors.errors.forEach((error) => {
            errors.push({
              field: `clips[${index}].${error.field}`,
              message: error.message,
            });
          });
        }
      });
    }

    return { valid: errors.length === 0, errors };
  }

  /**
   * Validate timeline clip
   */
  validateClip(clip: any): ValidationResult {
    const errors: ValidationError[] = [];

    if (!clip) {
      errors.push({ field: 'clip', message: 'Clip cannot be null or undefined' });
      return { valid: false, errors };
    }

    if (!clip.id || typeof clip.id !== 'string') {
      errors.push({ field: 'id', message: 'Clip must have a valid string ID' });
    }

    if (typeof clip.start !== 'number' || clip.start < 0) {
      errors.push({ field: 'start', message: 'Clip start time must be a positive number' });
    }

    if (typeof clip.duration !== 'number' || clip.duration <= 0) {
      errors.push({
        field: 'duration',
        message: 'Clip duration must be a positive number',
      });
    }

    if (!clip.assetId || typeof clip.assetId !== 'string') {
      errors.push({ field: 'assetId', message: 'Clip must reference a valid asset' });
    }

    return { valid: errors.length === 0, errors };
  }

  /**
   * Validate entire project
   */
  validateProject(project: Partial<UIState>): ValidationResult {
    const errors: ValidationError[] = [];

    if (!Array.isArray(project.nodes)) {
      errors.push({ field: 'nodes', message: 'Project must have nodes array' });
    } else {
      project.nodes.forEach((node, index) => {
        const nodeErrors = this.validateNode(node);
        if (!nodeErrors.valid) {
          nodeErrors.errors.forEach((error) => {
            errors.push({
              field: `nodes[${index}].${error.field}`,
              message: error.message,
            });
          });
        }
      });
    }

    if (!Array.isArray(project.timelineTracks)) {
      errors.push({ field: 'timelineTracks', message: 'Project must have timelineTracks array' });
    } else {
      project.timelineTracks.forEach((track, index) => {
        const trackErrors = this.validateTimelineTrack(track);
        if (!trackErrors.valid) {
          trackErrors.errors.forEach((error) => {
            errors.push({
              field: `timelineTracks[${index}].${error.field}`,
              message: error.message,
            });
          });
        }
      });
    }

    return { valid: errors.length === 0, errors };
  }

  /**
   * Validate AI response structure
   */
  validateAIResponse(response: any): ValidationResult {
    const errors: ValidationError[] = [];

    if (!response) {
      errors.push({ field: 'response', message: 'Response cannot be null or undefined' });
      return { valid: false, errors };
    }

    if (!response.type || !['action', 'advice', 'reference'].includes(response.type)) {
      errors.push({
        field: 'type',
        message: "Response type must be 'action', 'advice', or 'reference'",
      });
    }

    if (!response.message || typeof response.message !== 'string') {
      errors.push({ field: 'message', message: 'Response must have a string message' });
    }

    if (response.action) {
      const actionErrors = this.validateAction(response.action);
      if (!actionErrors.valid) {
        actionErrors.errors.forEach((error) => {
          errors.push({
            field: `action.${error.field}`,
            message: error.message,
          });
        });
      }
    }

    return { valid: errors.length === 0, errors };
  }

  /**
   * Validate agent action
   */
  validateAction(action: any): ValidationResult {
    const errors: ValidationError[] = [];

    if (!action) {
      errors.push({ field: 'action', message: 'Action cannot be null or undefined' });
      return { valid: false, errors };
    }

    const validActionTypes: AgentActionType[] = [
      'autoArrangeNodes',
      'summarizeProject',
      'reRenderNode',
      'purgeUnusedAssets',
      'openPanel',
      'addNode',
      'workflowTips',
    ];

    if (!action.type || !validActionTypes.includes(action.type)) {
      errors.push({
        field: 'type',
        message: `Invalid action type. Must be one of: ${validActionTypes.join(', ')}`,
      });
    }

    // Validate action-specific payloads
    if (action.type === 'reRenderNode' && action.payload) {
      if (!action.payload.nodeId || typeof action.payload.nodeId !== 'string') {
        errors.push({
          field: 'payload.nodeId',
          message: 'reRenderNode action requires valid nodeId in payload',
        });
      }
    }

    if (action.type === 'addNode' && action.payload) {
      if (!action.payload.nodeType || typeof action.payload.nodeType !== 'string') {
        errors.push({
          field: 'payload.nodeType',
          message: 'addNode action requires valid nodeType in payload',
        });
      }
    }

    if (action.type === 'openPanel' && action.payload) {
      if (!action.payload.panelName || typeof action.payload.panelName !== 'string') {
        errors.push({
          field: 'payload.panelName',
          message: 'openPanel action requires valid panelName in payload',
        });
      }
    }

    return { valid: errors.length === 0, errors };
  }

  /**
   * Validate API request
   */
  validateAPIRequest(request: any): ValidationResult {
    const errors: ValidationError[] = [];

    if (!request) {
      errors.push({ field: 'request', message: 'Request cannot be null' });
      return { valid: false, errors };
    }

    if (!request.method || !['GET', 'POST', 'PUT', 'DELETE', 'PATCH'].includes(request.method)) {
      errors.push({ field: 'method', message: 'Invalid HTTP method' });
    }

    if (!request.url || typeof request.url !== 'string') {
      errors.push({ field: 'url', message: 'Request must have a valid URL' });
    }

    return { valid: errors.length === 0, errors };
  }

  /**
   * Validate state mutation
   */
  validateStateMutation(oldState: any, newState: any): ValidationResult {
    const errors: ValidationError[] = [];

    if (!oldState) {
      errors.push({ field: 'oldState', message: 'Old state is required' });
    }

    if (!newState) {
      errors.push({ field: 'newState', message: 'New state is required' });
    }

    // Check if state is immutable (new reference for objects)
    if (typeof oldState === 'object' && oldState === newState) {
      errors.push({
        field: 'mutation',
        message: 'State mutation must create new object reference (not mutate in place)',
      });
    }

    return { valid: errors.length === 0, errors };
  }

  /**
   * Format validation errors for display
   */
  formatErrors(result: ValidationResult): string {
    if (result.valid) {
      return '';
    }

    return result.errors.map((error) => `${error.field}: ${error.message}`).join('\n');
  }
}

// Export singleton
export const validator = new ValidatorService();
