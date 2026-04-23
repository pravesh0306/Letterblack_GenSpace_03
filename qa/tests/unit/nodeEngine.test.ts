import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Mock } from 'vitest';
import { stateManager, UIState, AgentState, Node, Connection, GalleryAsset, VideoGenNodeProperties, GenerativeNodeProperties } from '../../../src/core/stateManager';
import { eventBus } from '../../../src/core/eventBus';
import { AICore } from '../../../src/core/apiHandler';

// Mock AICore
vi.mock('../../../src/core/apiHandler', () => ({
  AICore: {
    generateImage: vi.fn(() => Promise.resolve({
      assetId: 'mock-asset-123',
      thumbnail: '/mock/generated-image.png',
      duration: 0,
      status: 'success',
    })),
    generateVideo: vi.fn(() => Promise.resolve({
      assetId: 'mock-video-456',
      thumbnail: '/mock/generated-video.mp4',
      duration: 5,
      status: 'success',
    })),
    encryptKey: vi.fn(),
    decryptKey: vi.fn(),
  },
}));

// Mock localStorage
const localStorageMock = (() => {
  let store: { [key: string]: string } = {};
  return {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, value: string) => {
      store[key] = value.toString();
    },
    clear: () => {
      store = {};
    },
    removeItem: (key: string) => {
      delete store[key];
    }
  };
})();

Object.defineProperty(window, 'localStorage', { value: localStorageMock });

describe('Node Engine Logic', () => {
  let mockCallback: Mock;

  beforeEach(() => {
    localStorageMock.clear();
    vi.clearAllMocks();

    // Reset stateManager to a clean default state
    stateManager.setUIState(() => ({
      sidebarOpen: true,
      agentPanelOpen: false,
      agentPanelWidth: 400,
      agentPanelMode: 'docked',
      agentPanelPinned: false,
      unreadAgentMessagesCount: 0,
      currentWorkspaceContext: 'Home',
      workspaceSettings: {
        resolution: '1920x1080',
        fps: 30,
        duration: '00:00:10:00',
        aspectRatio: '16:9',
        backgroundColor: '#1a1a1a',
        gridVisible: true,
        safeZoneVisible: false,
      },
      apiKeys: {
        nanoBanana: '',
        veo3: '',
        custom: '',
      },
      useEncryptedStorage: false,
      nodes: [],
      selectedNodeIds: [],
      canvasOffset: { x: 0, y: 0 },
      canvasScale: 1,
      timelineTracks: [],
      playheadPosition: 0,
      isPlaying: false,
      storyboardClips: [],
      connections: [],
      selectedClipId: null,
      selectedAssetId: null,
      timelineOpen: true,
      draggingClip: null,
      errors: [],
      assets: [],
    }));
    stateManager.setAgentState(() => ({
      chatHistory: [],
      logs: ['System ready.'],
      activeSubTab: "chat",
      typing: false,
      logsCollapsed: false,
    }));

    mockCallback = vi.fn();
    stateManager.subscribe(mockCallback);
  });

  it('should add a new node', () => {
    const newNode: Node = {
      id: 'test-node-1',
      type: 'Prompt',
      x: 0, y: 0,
      properties: { promptText: 'initial prompt' }
    };
    stateManager.actions.addNode(newNode);
    expect(stateManager.getUIState().nodes).toHaveLength(1);
    expect(stateManager.getUIState().nodes[0]).toEqual(newNode);
    expect(mockCallback).toHaveBeenCalledTimes(1);
  });

  it('should update an existing node', () => {
    const node: Node = { id: 'n1', type: 'Prompt', x: 0, y: 0, properties: { promptText: 'old' } };
    stateManager.actions.addNode(node);
    stateManager.actions.updateNode('n1', { properties: { promptText: 'new' } });
    expect(stateManager.getUIState().nodes[0].properties).toEqual({ promptText: 'new' });
    expect(mockCallback).toHaveBeenCalledTimes(2); // addNode + updateNode
  });

  it('should delete a node', () => {
    const node: Node = { id: 'n1', type: 'Prompt', x: 0, y: 0, properties: { promptText: 'test' } };
    stateManager.actions.addNode(node);
    stateManager.actions.deleteNode('n1');
    expect(stateManager.getUIState().nodes).toHaveLength(0);
    expect(mockCallback).toHaveBeenCalledTimes(2); // addNode + deleteNode
  });

  it('should add a connection between nodes', () => {
    const node1: Node = { id: 'n1', type: 'Prompt', x: 0, y: 0, properties: { promptText: 'p' } };
    const node2: Node = { id: 'n2', type: 'Generative', x: 0, y: 0, properties: {} };
    stateManager.actions.addNode(node1);
    stateManager.actions.addNode(node2);

    const connection: Connection = {
      id: 'c1', fromNodeId: 'n1', fromOutput: 'output', toNodeId: 'n2', toInput: 'input'
    };
    stateManager.actions.addConnection(connection);
    expect(stateManager.getUIState().connections).toHaveLength(1);
    expect(stateManager.getUIState().connections[0]).toEqual(connection);
  });

  it('should generate an asset from a prompt node and propagate to generative node', async () => {
    const promptNode: Node = { id: 'p1', type: 'Prompt', x: 0, y: 0, properties: { promptText: 'a test prompt' } };
    const outputNode: Node = { id: 'o1', type: 'Generative', x: 0, y: 0, properties: {} };
    stateManager.actions.addNode(promptNode);
    stateManager.actions.addNode(outputNode);

    const connection: Connection = {
      id: 'c1', fromNodeId: 'p1', fromOutput: 'output', toNodeId: 'o1', toInput: 'input'
    };
    stateManager.actions.addConnection(connection);

    await stateManager.actions.generateAssetFromPrompt('p1');

    expect(AICore.generateImage).toHaveBeenCalledWith('a test prompt', {});

    const updatedUIState = stateManager.getUIState();
    expect(updatedUIState.assets).toHaveLength(1);
    expect(updatedUIState.assets[0].id).toBe('mock-asset-123');

    const updatedPromptNode = updatedUIState.nodes.find(n => n.id === 'p1');
    expect(updatedPromptNode?.assets).toHaveLength(1);
    expect(updatedPromptNode?.assets?.[0].id).toBe('mock-asset-123');

    const updatedOutputNode = updatedUIState.nodes.find(n => n.id === 'o1');
    expect(updatedOutputNode?.properties).toHaveProperty('generatedAssetId', 'mock-asset-123');
    expect(updatedOutputNode?.properties).toHaveProperty('thumbnail', '/mock/generated-image.png');

    expect(stateManager.getAgentState().logs).toContainEqual(expect.stringContaining('Asset mock-asset-123 generated successfully for node p1.'));
    expect(stateManager.getAgentState().logs).toContainEqual(expect.stringContaining('Asset mock-asset-123 propagated to Generative node o1.'));
  });

  it('should handle generation errors gracefully', async () => {
    (AICore.generateImage as Mock).mockRejectedValueOnce(new Error('API Error'));

    const promptNode: Node = { id: 'p1', type: 'Prompt', x: 0, y: 0, properties: { promptText: 'error prompt' } };
    stateManager.actions.addNode(promptNode);

    await stateManager.actions.generateAssetFromPrompt('p1');

    expect(stateManager.getUIState().assets).toHaveLength(0);
    expect(stateManager.getUIState().errors).toHaveLength(1);
    expect(stateManager.getUIState().errors[0].message).toContain('API Error');
    expect(stateManager.getAgentState().logs).toContainEqual(expect.stringContaining('Asset generation failed for node p1: API Error'));
  });

  // ─── VideoGen Node Tests ───

  it('should add a VideoGen node with idle status', () => {
    const videoNode: Node = {
      id: 'vg1',
      type: 'VideoGen',
      x: 0, y: 0,
      properties: { generationStatus: 'idle' } as VideoGenNodeProperties,
    };
    stateManager.actions.addNode(videoNode);
    expect(stateManager.getUIState().nodes).toHaveLength(1);
    expect(stateManager.getUIState().nodes[0].type).toBe('VideoGen');
  });

  it('should generate a video from a connected Generative node using image-to-video workflow', async () => {
    // 1. Set up: Prompt → Generative (with image) → VideoGen
    const promptNode: Node = { id: 'p1', type: 'Prompt', x: 0, y: 0, properties: { promptText: 'a test scene' } };
    const genNode: Node = {
      id: 'g1',
      type: 'Generative',
      x: 300, y: 0,
      properties: { generatedAssetId: 'mock-asset-123', thumbnail: '/mock/generated-image.png', generationStatus: 'complete' } as GenerativeNodeProperties,
    };
    const videoNode: Node = {
      id: 'vg1',
      type: 'VideoGen',
      x: 600, y: 0,
      properties: { generationStatus: 'idle' } as VideoGenNodeProperties,
    };

    stateManager.actions.addNode(promptNode);
    stateManager.actions.addNode(genNode);
    stateManager.actions.addNode(videoNode);

    // Connect Generative → VideoGen
    const conn: Connection = { id: 'c1', fromNodeId: 'g1', fromOutput: 'output', toNodeId: 'vg1', toInput: 'input' };
    stateManager.actions.addConnection(conn);

    // 2. Trigger video generation
    await stateManager.actions.generateVideoFromImageNode('vg1');

    // 3. AICore.generateVideo should be called with the image asset ID
    expect(AICore.generateVideo).toHaveBeenCalledWith(expect.objectContaining({
      imageAssetId: 'mock-asset-123',
      nodeId: 'vg1',
    }));

    // 4. A new video asset should be added to global assets
    const assets = stateManager.getUIState().assets;
    expect(assets.length).toBeGreaterThanOrEqual(1);
    const videoAsset = assets.find(a => a.id === 'mock-video-456');
    expect(videoAsset).toBeDefined();
    expect(videoAsset?.type).toBe('video');

    // 5. VideoGen node should be updated with the result
    const updatedVideoNode = stateManager.getUIState().nodes.find(n => n.id === 'vg1');
    const props = updatedVideoNode?.properties as VideoGenNodeProperties;
    expect(props.generatedAssetId).toBe('mock-video-456');
    expect(props.generationStatus).toBe('complete');
    expect(props.inputImageAssetId).toBe('mock-asset-123');

    // 6. Logs should reflect success
    expect(stateManager.getAgentState().logs).toContainEqual(
      expect.stringContaining('Video asset mock-video-456 generated successfully for node vg1.')
    );
  });

  it('should generate a video when inputImageAssetId is set directly on VideoGen node', async () => {
    const videoNode: Node = {
      id: 'vg2',
      type: 'VideoGen',
      x: 0, y: 0,
      properties: {
        generationStatus: 'idle',
        inputImageAssetId: 'preset-image-id',
        generationPrompt: 'cinematic zoom',
      } as VideoGenNodeProperties,
    };
    stateManager.actions.addNode(videoNode);

    await stateManager.actions.generateVideoFromImageNode('vg2');

    expect(AICore.generateVideo).toHaveBeenCalledWith(expect.objectContaining({
      imageAssetId: 'preset-image-id',
      prompt: 'cinematic zoom',
    }));

    const updatedNode = stateManager.getUIState().nodes.find(n => n.id === 'vg2');
    const props = updatedNode?.properties as VideoGenNodeProperties;
    expect(props.generationStatus).toBe('complete');
  });

  it('should fail gracefully when VideoGen node has no source image', async () => {
    const videoNode: Node = {
      id: 'vg3',
      type: 'VideoGen',
      x: 0, y: 0,
      properties: { generationStatus: 'idle' } as VideoGenNodeProperties,
    };
    stateManager.actions.addNode(videoNode);

    await stateManager.actions.generateVideoFromImageNode('vg3');

    // No video should be generated
    expect(AICore.generateVideo).not.toHaveBeenCalled();
    // Node status should remain idle (no error state since it was a validation error handled before API call)
    const updatedNode = stateManager.getUIState().nodes.find(n => n.id === 'vg3');
    const props = updatedNode?.properties as VideoGenNodeProperties;
    expect(props.generationStatus).toBe('idle');
  });

  it('should handle video generation API errors gracefully', async () => {
    (AICore.generateVideo as Mock).mockRejectedValueOnce(new Error('Veo3 API Error'));

    const videoNode: Node = {
      id: 'vg4',
      type: 'VideoGen',
      x: 0, y: 0,
      properties: { generationStatus: 'idle', inputImageAssetId: 'some-image-id' } as VideoGenNodeProperties,
    };
    stateManager.actions.addNode(videoNode);

    await stateManager.actions.generateVideoFromImageNode('vg4');

    const updatedNode = stateManager.getUIState().nodes.find(n => n.id === 'vg4');
    const props = updatedNode?.properties as VideoGenNodeProperties;
    expect(props.generationStatus).toBe('error');
    expect(stateManager.getUIState().errors.length).toBeGreaterThanOrEqual(1);
    const err = stateManager.getUIState().errors.find(e => e.message.includes('Veo3 API Error'));
    expect(err).toBeDefined();
    expect(stateManager.getAgentState().logs).toContainEqual(
      expect.stringContaining('Video generation failed for node vg4: Veo3 API Error')
    );
  });
});
