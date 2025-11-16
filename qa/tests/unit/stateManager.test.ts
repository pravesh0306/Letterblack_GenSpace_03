import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Mock } from 'vitest';
import { stateManager, UIState, AgentState } from '../../../src/core/stateManager';
import type { ErrorEvent as CustomErrorEvent } from '../../../src/core/eventBus';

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

describe('stateManager', () => {
  let mockCallback: Mock;

  beforeEach(() => {
    localStorageMock.clear();
    // Reset stateManager to its initial state before each test
    // This is a bit tricky with a singleton, usually you'd export a reset function
    // For now, we'll re-import or manually reset if possible.
    // A more robust solution would be to make stateManager a class or provide a reset method.
    // For this test, we'll rely on the fact that `loadInitialState` is called on module import
    // and that `beforeEach` re-imports the module in some test runners, but Vitest might not.
    // So, we'll manually set a default state.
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

  it('should subscribe and emit state changes', () => {
    stateManager.setUIState({ sidebarOpen: false });
    expect(mockCallback).toHaveBeenCalledTimes(1);
    expect(mockCallback).toHaveBeenCalledWith(expect.any(Object), expect.any(Object));
    expect(stateManager.getUIState().sidebarOpen).toBe(false);
  });

  it('should update agent state and emit changes', () => {
    stateManager.actions.addAgentMessage('agent', 'Hello from agent');
    // Called twice: setAgentState -> and setUIState for unread counter when agent is not visible
    expect(mockCallback).toHaveBeenCalledTimes(2);
    expect(stateManager.getAgentState().chatHistory).toHaveLength(1);
    expect(stateManager.getAgentState().chatHistory[0].message).toBe('Hello from agent');
  });

  it('should update API keys', () => {
    stateManager.actions.setApiKey('nanoBanana', 'test-nanobanana-key');
    expect(stateManager.getUIState().apiKeys.nanoBanana).toBe('test-nanobanana-key');
    expect(mockCallback).toHaveBeenCalledTimes(1);
  });

  it('should toggle encrypted storage', () => {
    expect(stateManager.getUIState().useEncryptedStorage).toBe(false);
    stateManager.actions.toggleUseEncryptedStorage();
    expect(stateManager.getUIState().useEncryptedStorage).toBe(true);
    expect(mockCallback).toHaveBeenCalledTimes(1);
  });

  it('should add an error to the UI state', () => {
    const error: CustomErrorEvent = { type: 'critical', message: 'Test error', context: {} };
    stateManager.actions.addError(error);
    expect(stateManager.getUIState().errors).toHaveLength(1);
    expect(stateManager.getUIState().errors[0]).toEqual(error);
    expect(mockCallback).toHaveBeenCalledTimes(1);
  });

  it('should add an asset to the UI state', () => {
    const asset = { id: 'asset-1', name: 'test-asset', nodeId: 'node-1', nodeType: 'Prompt', thumbnail: 'thumb.png' };
    stateManager.actions.addAsset(asset);
    expect(stateManager.getUIState().assets).toHaveLength(1);
    expect(stateManager.getUIState().assets[0]).toEqual(asset);
    expect(mockCallback).toHaveBeenCalledTimes(1);
  });
});
