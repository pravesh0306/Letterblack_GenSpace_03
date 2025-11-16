import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Mock } from 'vitest';
import { stateManager, UIState, AgentState, Node, Connection, GalleryAsset } from '../../../src/core/stateManager';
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
    generateVideo: vi.fn(),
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
});
