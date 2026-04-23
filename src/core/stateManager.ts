// src/core/stateManager.ts
// Manages the application's persistent state using localStorage.

import { eventBus, ErrorEvent as CustomErrorEvent } from './eventBus';
import { validateProjectSchema } from './validator';

// ─── Interfaces & Types ───
export interface ChatMessage {
    sender: 'user' | 'agent';
    message: string;
    timestamp: number;
    actions?: { label: string; type: string; payload?: any }[]; // New: Optional action buttons
}

export interface UIState {
    sidebarOpen: boolean;
    agentPanelOpen: boolean; // New: Is the agent panel open/visible?
    agentPanelWidth: number; // New: Width of the agent panel
    agentPanelMode: 'docked' | 'floating'; // New: Docked or floating mode (future)
    agentPanelPinned: boolean; // New: Is the agent panel pinned open?
    unreadAgentMessagesCount: number; // New: Number of unread messages when panel is closed
    currentWorkspaceContext: string; // New: To track what the user is viewing
    workspaceSettings: WorkspaceSettings; // New property
    apiKeys: { // New: API Keys for various services
        nanoBanana: string;
        veo3: string;
        custom: string;
    };
    useEncryptedStorage: boolean; // New: Toggle for encrypted storage
    nodes: Node[];
    selectedNodeIds: string[]; // Changed from selectedNodeId
    canvasOffset: { x: number; y: number };
    canvasScale: number;
    timelineTracks: Track[];
    playheadPosition: number; // in seconds
    isPlaying: boolean;
    storyboardClips: StoryboardClip[];
    connections: Connection[];
    selectedClipId: string | null;
    selectedAssetId: string | null;
    timelineOpen: boolean; // New: Is the timeline panel open/visible?
    draggingClip: {
        clip: Clip;
        trackId: string;
        x: number;
        y: number;
    } | null;
    errors: CustomErrorEvent[]; // New: Store critical errors
    assets: GalleryAsset[]; // New: Global asset storage
    projectId: string; // New: Unique ID for the current project
    lastSaveTime: string; // New: Timestamp of the last save
    appVersion: string; // New: Version of the app that saved the project
    isCollaborative: boolean; // New: Is the project in collaborative mode?
    collaborators: string[]; // New: List of collaborator UIDs
    ownerId: string; // New: UID of the project owner
    permissions: 'owner' | 'editor' | 'viewer'; // New: Current user's permission level
    lastSynced: string; // New: Timestamp of last successful sync with cloud
    collaboratorCursors: { [userId: string]: { x: number; y: number; color: string; name: string } }; // New: Collaborator cursor positions
    objectLocks: { [objectId: string]: string }; // New: Object locks by userId
}

export interface GalleryAsset {
    id: string;
    name: string;
    nodeId: string; // Still exists for potentially old assets, but won't be generated
    nodeType: string; // Still exists for potentially old assets, but won't be generated
    thumbnail: string; // This will be the blob URL for display
    type?: 'image' | 'video' | 'audio';
    meta?: Record<string, string>;
    sourceVideo?: any; // To store the video object from the Veo API response (for old assets)
    originalMimeType?: string; // Store original mime type for downloads
    linkedTo?: {
        timeline?: string;
        storyboard?: string;
    };
}

export interface AgentState {
    chatHistory: ChatMessage[];
    logs: string[];
    activeSubTab: "chat" | "quick-tools" | "logs" | "workflow"; // Updated tabs
    typing: boolean;
    logsCollapsed: boolean;
}

export interface WorkspaceSettings {
    resolution: string;
    fps: number;
    duration: string; // e.g., "00:00:10:00"
    aspectRatio: '16:9' | '9:16' | '1:1';
    backgroundColor: string; // Hex color
    gridVisible: boolean;
    safeZoneVisible: boolean;
}

export interface PromptNodeProperties {
    promptText: string;
}

export interface GenerativeNodeProperties {
    generatedAssetId?: string;
    thumbnail?: string;
    generationModel?: string;
    generationStatus?: 'idle' | 'generating' | 'complete' | 'error';
}

export interface VideoGenNodeProperties {
    inputImageAssetId?: string;  // Asset ID of the source image
    generationPrompt?: string;   // Optional text prompt to guide video generation
    generationStatus?: 'idle' | 'generating' | 'complete' | 'error';
    generatedAssetId?: string;
    thumbnail?: string;          // Preview thumbnail (first frame of video)
}

export type NodeProperties = PromptNodeProperties | GenerativeNodeProperties | VideoGenNodeProperties;

export interface Node {
    id: string;
    type: 'Prompt' | 'Generative' | 'VideoGen'; // Node types for AI content generation
    x: number;
    y: number;
    properties: NodeProperties;
    assets?: GalleryAsset[];
}

export interface Clip {
    id: string;
    assetId: string; // From GalleryAsset
    start: number; // in seconds
    duration: number; // in seconds
    trackId: string;
    speed: number;
    selected?: boolean;
}

export interface Track {
    id: string;
    type: 'video' | 'audio';
    clips: Clip[];
}

export interface StoryboardClip {
    id: string;
    assetId: string; // From GalleryAsset
    thumbnail: string;
}

export interface Connection {
    id: string;
    fromNodeId: string;
    fromOutput: string;
    toNodeId: string;
    toInput: string;
}

export const UI = {
    Feedback: {
        showToast: (message: string, type: 'success' | 'error' | 'info' = 'success') => {
            const container = document.getElementById('toast-container');
            if (!container) {
                return;
            }

            const toast = document.createElement('div');
            toast.className = `toast toast-${type}`;
            toast.textContent = message;
            container.appendChild(toast);

            requestAnimationFrame(() => {
                toast.classList.add('show');
            });

            setTimeout(() => {
                toast.classList.remove('show');
                setTimeout(() => toast.remove(), 300);
            }, 4000);
        }
    }
};

export const AudioUtils = {
    decodeBase64ToBytes: (base64: string): Uint8Array => {
        const binaryString = atob(base64);
        const len = binaryString.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
            bytes[i] = binaryString.charCodeAt(i);
        }
        return bytes;
    },

    encodeBytesToBase64: (bytes: Uint8Array): string => {
        let binary = '';
        const len = bytes.byteLength;
        for (let i = 0; i < len; i++) {
            binary += String.fromCharCode(bytes[i]);
        }
        return btoa(binary);
    },

    decodePcmAudioData: async (
        data: Uint8Array,
        ctx: AudioContext,
        sampleRate: number,
        numChannels: number,
    ): Promise<AudioBuffer> => {
        const dataInt16 = new Int16Array(data.buffer);
        const frameCount = dataInt16.length / numChannels;
        const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

        for (let channel = 0; channel < numChannels; channel++) {
            const channelData = buffer.getChannelData(channel);
            for (let i = 0; i < frameCount; i++) {
                channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
            }
        }
        return buffer;
    },

    writeString: (view: DataView, offset: number, string: string) => {
        for (let i = 0; i < string.length; i++) {
            view.setUint8(offset + i, string.charCodeAt(i));
        }
    },

    createWavBlob: (pcmData: Uint8Array, sampleRate: number = 24000, numChannels: number = 1, bitsPerSample: number = 16): Blob => {
        const dataSize = pcmData.length;
        const blockAlign = (numChannels * bitsPerSample) / 8;
        const byteRate = sampleRate * blockAlign;

        const buffer = new ArrayBuffer(44 + dataSize);
        const view = new DataView(buffer);

        // RIFF chunk descriptor
        AudioUtils.writeString(view, 0, 'RIFF');
        view.setUint32(4, 36 + dataSize, true);
        AudioUtils.writeString(view, 8, 'WAVE');

        // "fmt " sub-chunk
        AudioUtils.writeString(view, 12, 'fmt ');
        view.setUint32(16, 16, true); // Subchunk1Size
        view.setUint16(20, 1, true);
        view.setUint16(22, numChannels, true);
        view.setUint32(24, sampleRate, true);
        view.setUint32(28, byteRate, true);
        view.setUint16(32, Math.floor(blockAlign), true);
        view.setUint16(34, bitsPerSample, true);

        // "data" sub-chunk
        AudioUtils.writeString(view, 36, 'data');
        view.setUint32(40, dataSize, true);

        // Write PCM data
        new Uint8Array(buffer, 44).set(pcmData);

        return new Blob([buffer], { type: 'audio/wav' });
    },

    createPcmBlob: (data: Float32Array, sampleRate: number = 16000): { data: string, mimeType: string } => {
        const l = data.length;
        const int16 = new Int16Array(l);
        for (let i = 0; i < l; i++) {
            let s = Math.round(data[i] * 32768);
            s = Math.max(-32768, Math.min(32767, s));
            int16[i] = s;
        }
        return {
            data: AudioUtils.encodeBytesToBase64(new Uint8Array(int16.buffer)),
            mimeType: `audio/pcm;rate=${sampleRate}`,
        };
    }
};

// ─── Constants & Global Registry ───
// NOTE: Update this value manually to match your package.json version.
// If your build system supports it, you can import the version dynamically:
// import { version as APP_VERSION } from '../../package.json';
const APP_VERSION = "1.0.0-release";


const LOCAL_STORAGE_SIDEBAR_COLLAPSED_KEY = 'sidebar-collapsed';
const LOCAL_STORAGE_AGENT_LOGS_COLLAPSED_KEY = 'agent-logs-collapsed';
const LOCAL_STORAGE_AGENT_PANEL_OPEN_KEY = 'agent-panel-open'; // New
const LOCAL_STORAGE_AGENT_PANEL_WIDTH_KEY = 'agent-panel-width'; // New
const LOCAL_STORAGE_AGENT_PANEL_PINNED_KEY = 'agent-panel-pinned'; // New
const LOCAL_STORAGE_UNREAD_MESSAGES_KEY = 'unread-agent-messages'; // New
const LOCAL_STORAGE_CURRENT_WORKSPACE_CONTEXT_KEY = 'current-workspace-context'; // New

const MIN_AGENT_PANEL_WIDTH = 280; // New: Min width for agent panel
const MAX_AGENT_PANEL_WIDTH = 600; // New: Max width for agent panel
const DEFAULT_AGENT_PANEL_WIDTH = 400; // New: Default width for agent panel
const MAX_CHAT_HISTORY_LENGTH = 100; // New: Limit chat history
const MAX_LOG_HISTORY_LENGTH = 50; // New: Limit activity log

// ─── State Management ───
const stateContainer = (() => {
    let uiState: UIState;
    let agentState: AgentState;
    const subscribers: ((uiState: UIState, agentState: AgentState) => void)[] = [];

    return {
        getUIState: () => uiState,
        setUIState: (newState: UIState) => { uiState = newState; },
        getAgentState: () => agentState,
        setAgentState: (newState: AgentState) => { agentState = newState; },
        getSubscribers: () => subscribers,
    };
})();

const getDefaultUIState = (): UIState => ({
    sidebarOpen: !(localStorage.getItem(LOCAL_STORAGE_SIDEBAR_COLLAPSED_KEY) === 'true'),
    agentPanelOpen: localStorage.getItem(LOCAL_STORAGE_AGENT_PANEL_OPEN_KEY) === 'true',
    agentPanelWidth: parseInt(localStorage.getItem(LOCAL_STORAGE_AGENT_PANEL_WIDTH_KEY) || String(DEFAULT_AGENT_PANEL_WIDTH), 10),
    agentPanelMode: 'docked', // Default to docked
    agentPanelPinned: localStorage.getItem(LOCAL_STORAGE_AGENT_PANEL_PINNED_KEY) === 'true',
    unreadAgentMessagesCount: parseInt(localStorage.getItem(LOCAL_STORAGE_UNREAD_MESSAGES_KEY) || '0', 10), // Load unread count
    currentWorkspaceContext: localStorage.getItem(LOCAL_STORAGE_CURRENT_WORKSPACE_CONTEXT_KEY) || 'Home',
    workspaceSettings: {
        resolution: '1920x1080',
        fps: 30,
        duration: '00:00:10:00',
        aspectRatio: '16:9',
        backgroundColor: '#1a1a1a',
        gridVisible: true,
        safeZoneVisible: false,
    },
    nodes: [],
    selectedNodeIds: [],
    canvasOffset: { x: 0, y: 0 },
    canvasScale: 1,
    timelineTracks: [
        {
            id: 'track-1',
            type: 'video',
            clips: [
                { id: 'clip-1', assetId: 'asset-1', start: 0, duration: 5, trackId: 'track-1', speed: 1 },
                { id: 'clip-2', assetId: 'asset-2', start: 6, duration: 4, trackId: 'track-1', speed: 1 },
            ],
        },
        {
            id: 'track-2',
            type: 'audio',
            clips: [
                { id: 'clip-3', assetId: 'asset-3', start: 2, duration: 6, trackId: 'track-2', speed: 1 },
            ],
        },
    ],
    playheadPosition: 0,
    isPlaying: false,
    storyboardClips: [
        { id: 'sb-clip-1', assetId: 'asset-1', thumbnail: 'https://via.placeholder.com/150' },
        { id: 'sb-clip-2', assetId: 'asset-2', thumbnail: 'https://via.placeholder.com/150' },
        { id: 'sb-clip-3', assetId: 'asset-3', thumbnail: 'https://via.placeholder.com/150' },
    ],
    connections: [],
    selectedClipId: null,
    selectedAssetId: null,
    timelineOpen: true, // Default to open
    draggingClip: null, // Initialize dragging clip state
    errors: [], // Initialize errors array
    assets: [], // Initialize global assets array
    apiKeys: { // Initialize API keys
        nanoBanana: '',
        veo3: '',
        custom: '',
    },
    useEncryptedStorage: false, // Initialize encryption toggle
    projectId: `project-${Date.now()}`, // Initialize with a unique ID
    lastSaveTime: '', // Initialize as empty
    appVersion: APP_VERSION, // Use the global APP_VERSION constant
    isCollaborative: false,
    collaborators: [],
    ownerId: '', // Will be set upon user login or project creation
    permissions: 'owner', // Default to owner for single-user mode
    lastSynced: '',
    collaboratorCursors: {},
    objectLocks: {},
});

const getDefaultAgentState = (): AgentState => ({
    chatHistory: [], // Will be initialized by main() with actions
    logs: ['System ready.'],
    activeSubTab: "chat",
    typing: false,
    logsCollapsed: localStorage.getItem(LOCAL_STORAGE_AGENT_LOGS_COLLAPSED_KEY) === 'true',
});

const loadInitialState = () => {
    stateContainer.setUIState(getDefaultUIState());
    stateContainer.setAgentState(getDefaultAgentState());
    // Clean connections after initial state is loaded
    const uiState = stateContainer.getUIState();
    const validNodeIds = new Set(uiState.nodes.map(node => node.id));
    uiState.connections = uiState.connections.filter(conn =>
        validNodeIds.has(conn.fromNodeId) && validNodeIds.has(conn.toNodeId)
    );
    stateContainer.setUIState(uiState);
};

export const stateManager = {
    subscribe: (callback: (uiState: UIState, agentState: AgentState) => void) => {
        stateContainer.getSubscribers().push(callback);
        return () => { // Return an unsubscribe function
            const subscribers = stateContainer.getSubscribers();
            const index = subscribers.indexOf(callback);
            if (index > -1) {
                subscribers.splice(index, 1);
            }
        };
    },
    emit: () => {
        const uiState = stateContainer.getUIState();
        const agentState = stateContainer.getAgentState();
        for (const callback of stateContainer.getSubscribers()) {
            callback(uiState, agentState);
        }
    },
    getUIState: (): UIState => {
        return stateContainer.getUIState();
    },
    getAgentState: (): AgentState => {
        return stateContainer.getAgentState();
    },
    setUIState: (newState: Partial<UIState> | ((prevState: UIState) => Partial<UIState>)) => {
        const oldState = { ...stateContainer.getUIState() };
        const updates = typeof newState === 'function' ? newState(oldState) : newState;
        const nextState = { ...oldState, ...updates };
        stateContainer.setUIState(nextState);
        stateManager.emit();
    },
    setAgentState: (newState: Partial<AgentState> | ((prevState: AgentState) => Partial<AgentState>)) => {
        const oldState = { ...stateContainer.getAgentState() };
        const updates = typeof newState === 'function' ? newState(oldState) : newState;
        const nextState = { ...oldState, ...updates };
        stateContainer.setAgentState(nextState);
        // This emit is critical for ensuring the Live Agent panel content re-renders
        // whenever agentState changes.
        stateManager.emit(); // Emit global state change
    },
    actions: {
        setSidebarOpen: (isOpen: boolean) => {
            stateManager.setUIState(prevState => ({ sidebarOpen: isOpen }));
            localStorage.setItem(LOCAL_STORAGE_SIDEBAR_COLLAPSED_KEY, String(!isOpen));
        },
        // --- Live Agent Panel Actions ---
        toggleAgentPanelOpen: () => {
            stateManager.setUIState(prevState => {
                const newOpenState = !prevState.agentPanelOpen;
                localStorage.setItem(LOCAL_STORAGE_AGENT_PANEL_OPEN_KEY, String(newOpenState));
                // If opening, clear unread messages
                if (newOpenState) {
                    localStorage.setItem(LOCAL_STORAGE_UNREAD_MESSAGES_KEY, '0');
                    return { agentPanelOpen: newOpenState, unreadAgentMessagesCount: 0 };
                }
                return { agentPanelOpen: newOpenState };
            });
        },
        setAgentPanelWidth: (width: number) => {
            stateManager.setUIState(prevState => {
                const newWidth = Math.max(MIN_AGENT_PANEL_WIDTH, Math.min(MAX_AGENT_PANEL_WIDTH, width));
                localStorage.setItem(LOCAL_STORAGE_AGENT_PANEL_WIDTH_KEY, String(newWidth));
                return { agentPanelWidth: newWidth };
            });
        },
        setAgentPanelMode: (mode: 'docked' | 'floating') => {
            stateManager.setUIState(prevState => ({ agentPanelMode: mode }));
        },
        toggleAgentPanelPinned: () => {
            stateManager.setUIState(prevState => {
                const newPinnedState = !prevState.agentPanelPinned;
                localStorage.setItem(LOCAL_STORAGE_AGENT_PANEL_PINNED_KEY, String(newPinnedState));
                UI.Feedback.showToast(`Agent Panel ${newPinnedState ? 'Pinned' : 'Unpinned'}.`, 'info');
                return { agentPanelPinned: newPinnedState };
            });
        },
        // --- Timeline Actions ---
        toggleTimelineOpen: () => {
            stateManager.setUIState(prevState => {
                const newOpenState = !prevState.timelineOpen;
                UI.Feedback.showToast(`Timeline ${newOpenState ? 'Opened' : 'Closed'}.`, 'info');
                return { timelineOpen: newOpenState };
            });
        },
        newProject: () => {
            if (window.confirm('Are you sure you want to start a new project? All unsaved changes will be lost.')) {
                stateManager.setUIState(getDefaultUIState());
                UI.Feedback.showToast('New project started.', 'success');
            }
        },
        importProject: (projectState: string) => {
            try {
                const newState = JSON.parse(projectState);
                if (validateProjectSchema(newState)) {
                    stateManager.setUIState(newState);
                    UI.Feedback.showToast('Project imported successfully!', 'success');
                } else {
                    eventBus.emit('error', {
                        type: 'validation',
                        message: 'Invalid or corrupt project file.',
                    });
                }
            } catch (error) {
                eventBus.emit('error', {
                    type: 'validation',
                    message: 'Could not parse project file. Ensure it is valid JSON.',
                    context: error,
                });
            }
        },
        // --- Live Agent Chat/Log Actions ---
        addAgentMessage: (sender: 'user' | 'agent', message: string, actions?: { label: string; type: string; payload?: any }[]) => {
            stateManager.setAgentState(prevState => {
                const newChatHistory = [...prevState.chatHistory, { sender, message, timestamp: Date.now(), actions }];
                // Trim chat history to MAX_CHAT_HISTORY_LENGTH
                const trimmedChatHistory = newChatHistory.slice(Math.max(0, newChatHistory.length - MAX_CHAT_HISTORY_LENGTH));
                return {
                    chatHistory: trimmedChatHistory,
                    typing: sender === 'user' ? true : false,
                };
            });

            if (sender === 'agent') {
                const uiState = stateManager.getUIState();
                if (!uiState.agentPanelOpen) {
                    stateManager.setUIState(prevState => {
                        const newCount = prevState.unreadAgentMessagesCount + 1;
                        localStorage.setItem(LOCAL_STORAGE_UNREAD_MESSAGES_KEY, String(newCount));
                        return { unreadAgentMessagesCount: newCount };
                    });
                }
            } else if (sender === 'user') {
                // When user sends a message, they are "active", so clear unread count
                stateManager.setUIState(prevState => {
                    localStorage.setItem(LOCAL_STORAGE_UNREAD_MESSAGES_KEY, '0');
                    return { unreadAgentMessagesCount: 0 };
                });
            }
        },
        clearAgentChat: () => {
            stateManager.setAgentState(prevState => ({ chatHistory: [] })); // Clear only chat history
            eventBus.emit('agentLog', 'Chat history cleared.');
        },
        addAgentLog: (logEntry: string) => {
            stateManager.setAgentState(prevState => {
                const newLogs = [...prevState.logs, `${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}: ${logEntry}`];
                // Trim logs to the last MAX_LOG_HISTORY_LENGTH entries
                const trimmedLogs = newLogs.slice(Math.max(0, newLogs.length - MAX_LOG_HISTORY_LENGTH));
                return { logs: trimmedLogs };
            });
        },
        setAgentActiveSubTab: (tab: "chat" | "quick-tools" | "logs" | "workflow") => {
            stateManager.setAgentState(prevState => ({ activeSubTab: tab }));
        },
        toggleLogsCollapsed: () => {
            stateManager.setAgentState(prevState => {
                const newCollapsedState = !prevState.logsCollapsed;
                localStorage.setItem(LOCAL_STORAGE_AGENT_LOGS_COLLAPSED_KEY, String(newCollapsedState));
                return { logsCollapsed: newCollapsedState };
            });
        },
        clearAgentLogs: () => {
            stateManager.setAgentState(prevState => ({ logs: ['System ready.'] }));
            UI.Feedback.showToast('Activity logs cleared.');
            eventBus.emit('agentLog', 'Activity logs cleared by user.');
        },
        generateAssetFromPrompt: async (nodeId: string) => {
            const uiState = stateManager.getUIState();
            const node = uiState.nodes.find(n => n.id === nodeId);
            if (!node || node.type !== 'Prompt' || !('promptText' in node.properties)) {
                eventBus.emit('error', {
                    type: 'system',
                    message: 'Invalid node for generation. Must be a Prompt node with promptText.',
                    context: { nodeId },
                });
                return;
            }

            const prompt = node.properties.promptText;
            if (prompt.trim().length === 0) {
                eventBus.emit('error', {
                    type: 'validation',
                    message: 'Prompt cannot be empty.',
                    context: { nodeId },
                });
                return;
            }

            stateManager.actions.addAgentLog(`Asset generation started for node ${nodeId} with prompt: "${prompt}"`);
            UI.Feedback.showToast('Generation started...', 'info');
            // Mark connected Generative nodes as generating for UI feedback
            const connectionsFromThisNode = uiState.connections.filter(conn => conn.fromNodeId === node.id);
            connectionsFromThisNode.forEach(conn => {
                const targetNode = uiState.nodes.find(n => n.id === conn.toNodeId);
                if (targetNode && targetNode.type === 'Generative') {
                    stateManager.actions.updateNode(targetNode.id, {
                        properties: { ...targetNode.properties, generationStatus: 'generating' }
                    });
                }
            });

            try {
                // Dynamically import AICore to avoid circular dependencies if AICore imports stateManager
                const { AICore } = await import('./apiHandler');
                const result = await AICore.generateImage(prompt, {}); // Assuming default settings for now

                const newAsset: GalleryAsset = {
                    id: result.assetId,
                    name: `Generated Image for ${node.id}`,
                    nodeId: node.id,
                    nodeType: node.type,
                    thumbnail: result.thumbnail,
                    meta: { prompt: prompt },
                    originalMimeType: 'image/png', // Assuming PNG for now
                };

                stateManager.actions.addAsset(newAsset); // Add to global assets
                stateManager.actions.updateNode(node.id, { assets: [...(node.assets || []), newAsset] }); // Link to prompt node

                // Propagate asset to connected generative nodes
                const connectionsFromThisNode = uiState.connections.filter(conn => conn.fromNodeId === node.id);
                connectionsFromThisNode.forEach(conn => {
                    const targetNode = uiState.nodes.find(n => n.id === conn.toNodeId);
                    if (targetNode && targetNode.type === 'Generative') {
                        stateManager.actions.updateNode(targetNode.id, {
                            properties: { ...targetNode.properties, generatedAssetId: newAsset.id, thumbnail: newAsset.thumbnail, generationStatus: 'complete' }
                        });
                        stateManager.actions.addAgentLog(`Asset ${newAsset.id} propagated to Generative node ${targetNode.id}.`);
                    }
                });

                UI.Feedback.showToast('Generation successful!', 'success');
                stateManager.actions.addAgentLog(`Asset ${newAsset.id} generated successfully for node ${node.id}.`);
                // Collect usage metric
            //                 const { agentCore } = await import('./AgentCore');
            //                 agentCore.collectUsageMetric('prompt_generated', { prompt: prompt });

            } catch (error) {
                console.error('Error during asset generation:', error);
                // Add a UI-level error for unit tests and to show it in the UI
                stateManager.actions.addError({
                    type: 'system',
                    message: `Asset generation failed for node ${node.id}: ${error?.message ?? String(error)}`,
                    context: error,
                    timestamp: Date.now()
                });
                stateManager.actions.addAgentLog(`Asset generation failed for node ${node.id}: ${error?.message ?? String(error)}`);
                // If generation fails, mark connected generative nodes as error
                const connectionsFromThisNodeErr = uiState.connections.filter(conn => conn.fromNodeId === node.id);
                connectionsFromThisNodeErr.forEach(conn => {
                    const targetNodeErr = uiState.nodes.find(n => n.id === conn.toNodeId);
                    if (targetNodeErr && targetNodeErr.type === 'Generative') {
                        stateManager.actions.updateNode(targetNodeErr.id, {
                            properties: { ...targetNodeErr.properties, generationStatus: 'error' }
                        });
                    }
                });
                eventBus.emit('error', {
                    type: 'system',
                    message: `Asset generation failed for node ${node.id}: ${error?.message ?? String(error)}`,
                    context: error,
                });
                UI.Feedback.showToast('Generation failed. Check System Logs.', 'error');
            }
        },
        generateVideoFromImageNode: async (nodeId: string) => {
            const uiState = stateManager.getUIState();
            const node = uiState.nodes.find(n => n.id === nodeId);
            if (!node || node.type !== 'VideoGen') {
                eventBus.emit('error', {
                    type: 'system',
                    message: 'Invalid node for video generation. Must be a VideoGen node.',
                    context: { nodeId },
                });
                return;
            }

            const props = node.properties as VideoGenNodeProperties;

            // Resolve the source image: prefer explicitly set inputImageAssetId,
            // otherwise look for a Generative node connected to this node's input.
            let sourceImageAssetId = props.inputImageAssetId;
            if (!sourceImageAssetId) {
                const incomingConn = uiState.connections.find(conn => conn.toNodeId === node.id);
                if (incomingConn) {
                    const sourceNode = uiState.nodes.find(n => n.id === incomingConn.fromNodeId);
                    if (sourceNode && sourceNode.type === 'Generative') {
                        const sourceProps = sourceNode.properties as GenerativeNodeProperties;
                        sourceImageAssetId = sourceProps.generatedAssetId;
                    }
                }
            }

            if (!sourceImageAssetId) {
                eventBus.emit('error', {
                    type: 'validation',
                    message: 'VideoGen node has no source image. Connect a Generative node or set an input image.',
                    context: { nodeId },
                });
                UI.Feedback.showToast('No source image found. Connect an image node first.', 'error');
                return;
            }

            stateManager.actions.addAgentLog(`Video generation started for node ${nodeId} using image asset ${sourceImageAssetId}`);
            UI.Feedback.showToast('Video generation started...', 'info');
            stateManager.actions.updateNode(node.id, {
                properties: { ...props, generationStatus: 'generating', inputImageAssetId: sourceImageAssetId }
            });

            try {
                const { AICore } = await import('./apiHandler');
                const result = await AICore.generateVideo({
                    imageAssetId: sourceImageAssetId,
                    prompt: props.generationPrompt || '',
                    nodeId,
                });

                const newAsset: GalleryAsset = {
                    id: result.assetId,
                    name: `Generated Video for ${node.id}`,
                    nodeId: node.id,
                    nodeType: node.type,
                    thumbnail: result.thumbnail,
                    type: 'video',
                    meta: {
                        sourceImageAssetId,
                        prompt: props.generationPrompt || '',
                        model: 'Veo3',
                    },
                    originalMimeType: 'video/mp4',
                };

                stateManager.actions.addAsset(newAsset);
                stateManager.actions.updateNode(node.id, {
                    assets: [...(node.assets || []), newAsset],
                    properties: {
                        ...props,
                        generatedAssetId: newAsset.id,
                        thumbnail: newAsset.thumbnail,
                        generationStatus: 'complete',
                        inputImageAssetId: sourceImageAssetId,
                    }
                });

                UI.Feedback.showToast('Video generation successful!', 'success');
                stateManager.actions.addAgentLog(`Video asset ${newAsset.id} generated successfully for node ${node.id}.`);
            } catch (error: any) {
                console.error('Error during video generation:', error);
                stateManager.actions.addError({
                    type: 'system',
                    message: `Video generation failed for node ${node.id}: ${error?.message ?? String(error)}`,
                    context: error,
                    timestamp: Date.now()
                });
                stateManager.actions.addAgentLog(`Video generation failed for node ${node.id}: ${error?.message ?? String(error)}`);
                stateManager.actions.updateNode(node.id, {
                    properties: { ...props, generationStatus: 'error' }
                });
                eventBus.emit('error', {
                    type: 'system',
                    message: `Video generation failed for node ${node.id}: ${error?.message ?? String(error)}`,
                    context: error,
                });
                UI.Feedback.showToast('Video generation failed. Check System Logs.', 'error');
            }
        },
        exportAgentChat: () => {
            UI.Feedback.showToast('Exporting chat... (simulated)', 'success');
            setTimeout(() => {
                const state = stateManager.getAgentState();
                const exportData = {
                    chatHistory: state.chatHistory.map(msg => ({
                        sender: msg.sender,
                        message: msg.message,
                        timestamp: msg.timestamp,
                        actions: msg.actions ? msg.actions.map(a => ({ label: a.label, type: a.type })) : undefined
                    })),
                    timestamp: Date.now(),
                };
                const stateString = JSON.stringify(exportData, null, 2);
                const blob = new Blob([stateString], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `letterblack_agent_chat_${new Date().toISOString()}.json`;
                a.click();
                URL.revokeObjectURL(url);
                UI.Feedback.showToast('Chat export complete!', 'success');
                eventBus.emit('agentLog', 'Chat history exported.');
            }, 1000);
        },
        // Placeholder for actions used by Quick Tools that might still interact with other parts
        exportTimeline: () => {
            // Open export modal for video rendering
            eventBus.emit('openExportModal', undefined);
        },
        
        // NEW: Export project state as JSON (separate from video export)
        exportProjectJSON: async () => {
            const uiState = stateManager.getUIState();
            const projectState = {
                version: APP_VERSION,
                savedAt: new Date().toISOString(),
                nodes: uiState.nodes,
                timeline: uiState.timelineTracks,
                workspaceSettings: uiState.workspaceSettings,
                assets: uiState.assets,
            };
            const stateString = JSON.stringify(projectState, null, 2);
            const blob = new Blob([stateString], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `LETTERBLACK_Project_${Date.now()}.json`;
            a.click();
            URL.revokeObjectURL(url);
            UI.Feedback.showToast('Project exported as JSON!', 'success');
            stateManager.actions.addAgentLog('Project exported as JSON file.');
        },
        // New: Action to handle UI-triggered events, potentially from agent chat buttons
        triggerUIAction: (type: string, payload?: any) => {
            eventBus.emit('agentLog', `UI Action triggered: ${type}`);
            switch (type) {
                case 'addNode':
                    const nodeType = payload?.nodeType || 'Prompt';
                    const nodeProps =
                        nodeType === 'VideoGen'
                            ? ({ generationStatus: 'idle' } as VideoGenNodeProperties)
                            : nodeType === 'Generative'
                            ? ({ generationStatus: 'idle' } as GenerativeNodeProperties)
                            : ({ promptText: 'New Prompt' } as PromptNodeProperties);
                    const newNode: Node = {
                        id: `node-${Date.now()}`,
                        type: nodeType,
                        x: 150, // Default position
                        y: 150, // Default position
                        properties: nodeProps,
                    };
                    stateManager.actions.addNode(newNode);
                    stateManager.actions.addAgentMessage('agent', `Okay, I've added a new ${newNode.type} node. What next?`, [
                        { label: 'Explore Node', type: 'openPanel', payload: { panelName: 'Generative Space' } },
                        { label: 'View Gallery', type: 'openPanel', payload: { panelName: 'Gallery' } },
                        { label: 'Cancel', type: 'cancelAction' }
                    ]);
                    break;
                case 'cancelAction':
                    stateManager.actions.addAgentMessage('agent', 'Action cancelled. Let me know if you need anything else.');
                    break;
                case 'openPanel':
                    const panelName = payload?.panelName || 'unknown';
                    UI.Feedback.showToast(`Opening ${panelName} panel... (simulated)`, 'info');
                    // This part needs to be handled by React state now, not direct DOM manipulation
                    // The App component will react to currentWorkspaceContext changes
                    stateManager.actions.setCurrentWorkspaceContext(panelName);
                    break;
                case 'selectNodeContext':
                    stateManager.actions.addAgentMessage('agent', `🧩 You selected: ${payload.nodeType} (ID: ${payload.nodeId}). How can I help with this asset?`);
                    break;
                case 'openTimelineHelp':
                    stateManager.actions.addAgentMessage('agent', 'Here are some quick tips for the Timeline: This section will allow you to sequence and edit your generated assets. You can drag and drop assets from the gallery once it\'s implemented.');
                    break;
                case 'generatePrompt':
                    const suggestedPrompts = [
                        `A neon-noir cityscape at dusk, with rain-slicked streets reflecting vibrant signs.`, 
                        `A serene forest glade bathed in dappled sunlight, with ancient trees and a hidden waterfall.`, 
                        `An astronaut exploring an alien desert planet, two moons in the sky.`, 
                        `A high-tech laboratory filled with glowing equipment and holographic displays.`, 
                        `A cozy fantasy tavern, warm fire in the hearth, adventurers chatting.`, 
                    ];
                    const randomPrompt = suggestedPrompts[Math.floor(Math.random() * suggestedPrompts.length)];
                    stateManager.actions.addAgentMessage('agent', `Here's a prompt suggestion: "${randomPrompt}"`, [
                        { label: 'Use This Prompt', type: 'sendMessage', payload: { message: randomPrompt } },
                        { label: 'Suggest Another', type: 'generatePrompt', payload: { genre: payload?.genre } } // Recursively suggest another
                    ]);
                    break;
                case 'generateSamplePrompt':
                    const samplePrompts = [
                        "A majestic lion in the savanna at sunset.",
                        "A futuristic city with flying cars and neon lights.",
                        "A quiet library with books stacked to the ceiling.",
                        "A dragon breathing fire on a medieval castle.",
                        "A robot painting a masterpiece.",
                    ];
                    const randomSamplePrompt = samplePrompts[Math.floor(Math.random() * samplePrompts.length)];
                    const currentUIState = stateManager.getUIState();
                    const selectedNode = currentUIState.nodes.find(node => node.id === currentUIState.selectedNodeIds[0]);
                    if (selectedNode && selectedNode.type === 'Prompt') {
                        stateManager.actions.updateNode(selectedNode.id, { properties: { promptText: randomSamplePrompt } });
                        UI.Feedback.showToast('Sample prompt generated!', 'success');
                    } else {
                        UI.Feedback.showToast('Please select a Prompt node first.', 'info');
                    }
                    break;
                case 'showWorkspaceTips':
                    const tips = [
                        "You can drag and drop assets from the gallery to the timeline.",
                        "Double-click on a node's title to rename it.",
                        "Use Shift + click to select multiple nodes.",
                        "You can pan the canvas by holding the middle mouse button.",
                        "Use the scroll wheel to zoom in and out of the canvas.",
                    ];
                    const randomTip = tips[Math.floor(Math.random() * tips.length)];
                    UI.Feedback.showToast(randomTip, 'info');
                    break;
                case 'sendMessage': // Action to simulate sending a message from agent's suggested prompt
                    if (payload?.message) {
                        stateManager.actions.addAgentMessage('user', payload.message);
                        const preview = payload.message.substring(0, 30);
                        stateManager.actions.addAgentLog(`User accepted prompt: "${preview}${payload.message.length > 30 ? '...' : ''}"`);
                    }
                    break;
                default:
                    UI.Feedback.showToast(`Unknown UI action: ${type}`, 'info');
                    stateManager.actions.addAgentMessage('agent', `I don't know how to handle the action "${type}" yet.`);
            }
        },
        // New: Action to update current workspace context
        setCurrentWorkspaceContext: (context: string) => {
            stateManager.setUIState(prevState => {
                localStorage.setItem(LOCAL_STORAGE_CURRENT_WORKSPACE_CONTEXT_KEY, context);
                return { currentWorkspaceContext: context };
            });
            eventBus.emit('agentLog', `Workspace context set to: ${context}`);

            // Agent contextual response when context changes, if panel is open and context actually changed
            const uiState = stateManager.getUIState();
            if (uiState.agentPanelOpen && context !== uiState.currentWorkspaceContext) {
                 let agentMessage = '';
                 let agentActions: { label: string; type: string; payload?: any }[] | undefined = undefined;
                 switch(context) {
                     case 'Home':
                         agentMessage = 'Welcome back to the Home screen! How can I help you get started?';
                         agentActions = [
                            { label: 'Add New Node', type: 'addNode', payload: { nodeType: 'Generative' } },
                            { label: 'View Gallery', type: 'openPanel', payload: { panelName: 'Gallery' } }
                         ];
                         break;
                     case 'Auto Agents':
                         // Agent won't respond with a new message if the Auto Agents panel itself is the context
                         break;
                     case 'Gallery':
                         agentMessage = 'You are now in the Gallery. I can help you manage your assets here.';
                         agentActions = [{ label: 'View Asset', type: 'openPanel', payload: { panelName: 'Gallery' } }]; // Simplified action
                         break;
                     case 'Setup APIs':
                         agentMessage = 'You are in the API setup section. Let me know if you need help with configuration.';
                         break;
                     // Add more cases for other specific contexts
                     default:
                         agentMessage = `You've navigated to ${context}. How can I assist you with this?`;
                 }
                 if (agentMessage && context !== 'Auto Agents') { // Prevent redundant message if switching to Auto Agents tab
                    stateManager.actions.addAgentMessage('agent', agentMessage, agentActions);
                 }
            }
        },
        setWorkspaceSettings: (newSettings: Partial<WorkspaceSettings>) => {
            stateManager.setUIState(prevState => ({
                workspaceSettings: { ...prevState.workspaceSettings, ...newSettings }
            }));
            eventBus.emit('workspaceSettingsChanged', newSettings); // Emit event
        },
        setTimelineDuration: (duration: string) => {
            stateManager.setUIState(prevState => ({
                workspaceSettings: {
                    ...prevState.workspaceSettings,
                    duration,
                }
            }));
        },
        addNode: async (node: Node) => {
            const currentState = stateManager.getUIState();
            if (currentState.nodes.some(n => n.id === node.id)) {
                eventBus.emit('error', {
                    type: 'system',
                    message: `Duplicate node ID detected: ${node.id}`,
                });
                return;
            }
            stateManager.setUIState(prevState => ({
                nodes: [...prevState.nodes, node]
            }));
            eventBus.emit('nodeAdded', { type: node.type });
            // Collect usage metric
            //             const { agentCore } = await import('./AgentCore');
            //             agentCore.collectUsageMetric('node_added', { type: node.type });
        },
        setSelectedNodeIds: (nodeIds: string[]) => {
            stateManager.setUIState({ selectedNodeIds: nodeIds });
        },
        updateNode: (nodeId: string, updates: Partial<Node>) => {
            stateManager.setUIState(prevState => ({
                nodes: prevState.nodes.map(node => {
                    if (node.id === nodeId) {
                        return { ...node, ...updates };
                    }
                    return node;
                })
            }));
        },
        deleteNode: (nodeId: string) => {
            const currentState = stateManager.getUIState();
            const nodeToDelete = currentState.nodes.find(node => node.id === nodeId);
            if (!nodeToDelete) return;

            const hasLinkedAssets = nodeToDelete.assets && nodeToDelete.assets.length > 0;

            if (hasLinkedAssets) {
                eventBus.emit('confirmDeleteNodeWithAssets', { nodeId, message: `Node "${nodeId}" has linked assets. Deleting it will also remove these assets. Are you sure?` });
                return;
            }

            stateManager.setUIState(prevState => ({
                nodes: prevState.nodes.filter(node => node.id !== nodeId)
            }));
        },
        duplicateNode: (nodeId: string) => {
            stateManager.setUIState(prevState => {
                const nodeToDuplicate = prevState.nodes.find(node => node.id === nodeId);
                if (!nodeToDuplicate) return {};

                const newNode: Node = {
                    ...nodeToDuplicate,
                    id: `node-${Date.now()}`,
                    x: nodeToDuplicate.x + 20,
                    y: nodeToDuplicate.y + 20,
                };

                return { nodes: [...prevState.nodes, newNode] };
            });
        },
        setCanvasOffset: (offset: { x: number; y: number }) => {
            stateManager.setUIState({ canvasOffset: offset });
        },
        setCanvasScale: (scale: number) => {
            stateManager.setUIState({ canvasScale: scale });
        },
        addClip: (trackId: string, clip: Clip) => {
            const newStoryboardClip: StoryboardClip = {
                id: `sb-clip-${Date.now()}`,
                assetId: clip.assetId,
                thumbnail: `https://picsum.photos/seed/${clip.assetId}/150`, // Placeholder thumbnail
            };
            stateManager.setUIState(prevState => {
                const node = prevState.nodes.find(n => n.assets?.some(a => a.id === clip.assetId));
                if (node) {
                    const asset = node.assets?.find(a => a.id === clip.assetId);
                    if (asset) {
                        newStoryboardClip.thumbnail = asset.thumbnail;
                        asset.linkedTo = { ...asset.linkedTo, timeline: clip.id };
                    }
                }

                return {
                    timelineTracks: prevState.timelineTracks.map(track => {
                        if (track.id === trackId) {
                            return { ...track, clips: [...track.clips, clip] };
                        }
                        return track;
                    }),
                    storyboardClips: [...prevState.storyboardClips, newStoryboardClip],
                };
            });
            eventBus.emit('timelineUpdated', 'Clip added');
        },
        updateClip: (trackId: string, clipId: string, updates: Partial<Clip>) => {
            stateManager.setUIState(prevState => ({
                timelineTracks: prevState.timelineTracks.map(track => {
                    if (track.id === trackId) {
                        return {
                            ...track,
                            clips: track.clips.map(clip => {
                                if (clip.id === clipId) {
                                    return { ...clip, ...updates };
                                }
                                return clip;
                            })
                        };
                    }
                    return track;
                })
            }));
            eventBus.emit('timelineUpdated', 'Clip updated');
        },
        movePlayhead: (position: number) => {
            stateManager.setUIState({ playheadPosition: position });
        },
        togglePlay: () => {
            stateManager.setUIState(prevState => ({ isPlaying: !prevState.isPlaying }));
        },
        addStoryboardClip: (clip: StoryboardClip) => {
            stateManager.setUIState(prevState => ({
                storyboardClips: [...prevState.storyboardClips, clip]
            }));
        },
        addConnection: (connection: Connection) => {
            stateManager.setUIState(prevState => ({
                connections: [...prevState.connections, connection]
            }));
        },
        deleteConnection: (connectionId: string) => {
            stateManager.setUIState(prevState => ({
                connections: prevState.connections.filter(conn => conn.id !== connectionId)
            }));
        },
        selectClip: (clipId: string | null) => {
            const currentState = stateManager.getUIState();
            const clip = currentState.timelineTracks.flatMap(t => t.clips).find(c => c.id === clipId);
            stateManager.setUIState({ selectedClipId: clipId, selectedAssetId: clip ? clip.assetId : null });
        },
        cutClip: async (clipId: string, trackId: string, position: number) => {
            stateManager.setUIState(prevState => {
                const newTracks = prevState.timelineTracks.map(track => {
                    if (track.id === trackId) {
                        const clipToCut = track.clips.find(c => c.id === clipId);
                        if (clipToCut) {
                            // Ensure position is within the clip's bounds
                            const cutPoint = Math.max(clipToCut.start, Math.min(clipToCut.start + clipToCut.duration, position));

                            // If cutPoint is at the start or end, no split occurs
                            if (cutPoint === clipToCut.start || cutPoint === clipToCut.start + clipToCut.duration) {
                                UI.Feedback.showToast('Cannot cut at the start or end of a clip.', 'info');
                                return track;
                            }

                            const newDuration1 = cutPoint - clipToCut.start;
                            const newDuration2 = (clipToCut.start + clipToCut.duration) - cutPoint;

                            const newClip1: Clip = { ...clipToCut, duration: newDuration1 };
                            const newClip2: Clip = { ...clipToCut, id: `clip-${Date.now()}-2`, start: cutPoint, duration: newDuration2 };

                            return {
                                ...track,
                                clips: track.clips.filter(c => c.id !== clipId).concat([newClip1, newClip2])
                            };
                        }
                    }
                    return track;
                });
                return { timelineTracks: newTracks };
            });
            eventBus.emit('timelineUpdated', 'Clip cut');
            // Collect usage metric
            //             const { agentCore } = await import('./AgentCore');
            //             agentCore.collectUsageMetric('clip_cut', { clipId: clipId });
        },
        deleteClip: (clipId: string, trackId: string) => {
            stateManager.setUIState(prevState => {
                const clip = prevState.timelineTracks.find(t => t.id === trackId)?.clips.find(c => c.id === clipId);
                if (clip) {
                    // Find the asset and clear its linkedTo.timeline property
                    const asset = prevState.assets.find(a => a.id === clip.assetId);
                    if (asset && asset.linkedTo?.timeline === clip.id) {
                        delete asset.linkedTo.timeline;
                    }
                }
                return {
                    timelineTracks: prevState.timelineTracks.map(track => {
                        if (track.id === trackId) {
                            return { ...track, clips: track.clips.filter(c => c.id !== clipId) };
                        }
                        return track;
                    })
                };
            });
            eventBus.emit('timelineUpdated', 'Clip deleted');
        },
        setClipSpeed: (trackId: string, clipId: string, speed: number) => {
            stateManager.setUIState(prevState => ({
                timelineTracks: prevState.timelineTracks.map(track => {
                    if (track.id === trackId) {
                        return {
                            ...track,
                            clips: track.clips.map(clip => {
                                if (clip.id === clipId) {
                                    const originalDuration = clip.duration * clip.speed; // Calculate original content duration
                                    const newDuration = originalDuration / speed; // New duration based on new speed
                                    return { ...clip, speed: speed, duration: newDuration };
                                }
                                return clip;
                            })
                        };
                    }
                    return track;
                })
            }));
            eventBus.emit('timelineUpdated', 'Clip speed adjusted');
        },
        addCrossfade: (clipId1: string, clipId2: string, duration: number) => {
            // Placeholder for crossfade logic
            UI.Feedback.showToast(`Crossfade added between ${clipId1} and ${clipId2} for ${duration}s (visual only for now).`, 'info');
            eventBus.emit('timelineUpdated', 'Crossfade added');
        },
        cleanConnections: () => {
            stateManager.setUIState(prevState => {
                const validNodeIds = new Set(prevState.nodes.map(node => node.id));
                const cleanedConnections = prevState.connections.filter(conn =>
                    validNodeIds.has(conn.fromNodeId) && validNodeIds.has(conn.toNodeId)
                );
                if (cleanedConnections.length !== prevState.connections.length) {
                    eventBus.emit('error', {
                        type: 'recoverable',
                        message: `Removed ${prevState.connections.length - cleanedConnections.length} corrupted connections.`,
                        context: { originalConnections: prevState.connections, cleanedConnections },
                    });
                }
                return { connections: cleanedConnections };
            });
        },
        addError: (error: CustomErrorEvent) => {
            stateManager.setUIState(prevState => {
                const updatedErrors = [...prevState.errors, error].slice(-10); // Keep last 10 errors
                return { errors: updatedErrors };
            });
        },
        addAsset: (asset: GalleryAsset) => {
            stateManager.setUIState(prevState => ({
                assets: [...prevState.assets, asset]
            }));
            eventBus.emit('assetAdded', asset);
        },
        // New: API Key Management Actions
        setApiKey: (keyType: 'nanoBanana' | 'veo3' | 'custom', value: string) => {
            stateManager.setUIState(prevState => ({
                apiKeys: {
                    ...prevState.apiKeys,
                    [keyType]: value,
                },
            }));
        },
        toggleUseEncryptedStorage: () => {
            stateManager.setUIState(prevState => ({
                useEncryptedStorage: !prevState.useEncryptedStorage,
            }));
        },
        // Placeholder for Persistence Validation
        validatePersistence: () => {
            stateManager.actions.addAgentLog('Running persistence validation...');
            UI.Feedback.showToast('Running persistence validation...', 'info');

            const autoSavedProject = localStorage.getItem('LB_AutoSave');
            const manuallySavedProject = localStorage.getItem('LB_Project');
            const currentAppVersion = APP_VERSION;

            let autoSaveValid = false;
            let manualSaveValid = false;
            let autoSaveData: any = null;
            let manualSaveData: any = null;

            // Validate Auto-Save
            if (autoSavedProject) {
                try {
                    autoSaveData = JSON.parse(autoSavedProject);
                    if (validateProjectSchema(autoSaveData)) {
                        autoSaveValid = true;
                        stateManager.actions.addAgentLog('Auto-save data found and is valid.');
                    } else {
                        stateManager.actions.addAgentLog('Auto-save data found but is invalid/corrupt.');
                        eventBus.emit('error', { type: 'recoverable', message: 'Auto-save data is corrupt.', context: autoSaveData });
                    }
                } catch (e) {
                    stateManager.actions.addAgentLog('Auto-save data found but is corrupt JSON.');
                    eventBus.emit('error', { type: 'recoverable', message: 'Auto-save data is corrupt JSON.', context: e });
                }
            } else {
                stateManager.actions.addAgentLog('No auto-save data found.');
            }

            // Validate Manual Save
            if (manuallySavedProject) {
                try {
                    manualSaveData = JSON.parse(manuallySavedProject);
                    if (validateProjectSchema(manualSaveData)) {
                        manualSaveValid = true;
                        stateManager.actions.addAgentLog('Manual save data found and is valid.');
                    } else {
                        stateManager.actions.addAgentLog('Manual save data found but is invalid/corrupt.');
                        eventBus.emit('error', { type: 'recoverable', message: 'Manual save data is corrupt.', context: manualSaveData });
                    }
                } catch (e) {
                    stateManager.actions.addAgentLog('Manual save data found but is corrupt JSON.');
                    eventBus.emit('error', { type: 'recoverable', message: 'Manual save data is corrupt JSON.', context: e });
                }
            } else {
                stateManager.actions.addAgentLog('No manual save data found.');
            }

            // Version Mismatch Checks
            if (autoSaveValid && autoSaveData.version && autoSaveData.version !== currentAppVersion) {
                stateManager.actions.addAgentLog(`Auto-save version mismatch: ${autoSaveData.version} vs ${currentAppVersion}`);
                eventBus.emit('error', { type: 'validation', message: `Auto-save from different version (${autoSaveData.version}). Current: ${currentAppVersion}.`, context: autoSaveData });
            }
            if (manualSaveValid && manualSaveData.version && manualSaveData.version !== currentAppVersion) {
                stateManager.actions.addAgentLog(`Manual save version mismatch: ${manualSaveData.version} vs ${currentAppVersion}`);
                eventBus.emit('error', { type: 'validation', message: `Manual save from different version (${manualSaveData.version}). Current: ${currentAppVersion}.`, context: manualSaveData });
            }

            if (autoSaveValid || manualSaveValid) {
                UI.Feedback.showToast('Persistence check complete. Potential recovery options available.', 'info');
            } else {
                UI.Feedback.showToast('Persistence check complete. No valid saved projects found.', 'info');
            }
        },
        // Cloud Sync Placeholders
        uploadProjectToCloud: async () => {
            stateManager.actions.addAgentLog('Simulating project upload to cloud...');
            UI.Feedback.showToast('Uploading project to cloud (simulated)...', 'info');
            await new Promise(resolve => setTimeout(resolve, 2000)); // Simulate network delay
            UI.Feedback.showToast('Project uploaded to cloud (simulated)!', 'success');
            stateManager.actions.addAgentLog('Project uploaded to cloud (simulated).');
        },
        downloadProjectFromCloud: async (projectId: string) => {
            stateManager.actions.addAgentLog(`Simulating project download from cloud for ID: ${projectId}...`);
            UI.Feedback.showToast(`Downloading project ${projectId} from cloud (simulated)...`, 'info');
            await new Promise(resolve => setTimeout(resolve, 3000)); // Simulate network delay
            // In a real scenario, this would fetch project data and then call stateManager.importProject
            UI.Feedback.showToast(`Project ${projectId} downloaded from cloud (simulated)!`, 'success');
            stateManager.actions.addAgentLog(`Project ${projectId} downloaded from cloud (simulated).`);
        },
        // Anonymous Performance Metrics Tracking
        addMetric: (metricName: string, value: any) => {
            // In a real scenario, this would send data to an analytics service
            stateManager.actions.addAgentLog(`Metric tracked: ${metricName} = ${JSON.stringify(value)}`);
        },
        // Adaptive UI Feedback Actions
        autoArrangeNodes: () => {
            stateManager.actions.addAgentLog('Simulating auto-arranging nodes...');
            UI.Feedback.showToast('Auto-arranging nodes (simulated)...', 'info');
            // TODO: Implement actual node arrangement logic
            stateManager.setUIState(prevState => {
                // Simple example: arrange nodes in a grid
                const newNodes = prevState.nodes.map((node, index) => ({
                    ...node,
                    x: 100 + (index % 3) * 250,
                    y: 100 + Math.floor(index / 3) * 150,
                }));
                return { nodes: newNodes };
            });
            UI.Feedback.showToast('Nodes auto-arranged (simulated)!', 'success');
            stateManager.actions.addAgentLog('Nodes auto-arranged (simulated).');
        },
        purgeUnusedAssets: () => {
            stateManager.actions.addAgentLog('Simulating purging unused assets...');
            UI.Feedback.showToast('Purging unused assets (simulated)...', 'info');
            // TODO: Implement actual logic to identify and remove unused assets
            stateManager.setUIState(prevState => {
                const usedAssetIds = new Set<string>();
                prevState.nodes.forEach(node => {
                    node.assets?.forEach(asset => usedAssetIds.add(asset.id));
                });
                prevState.timelineTracks.forEach(track => {
                    track.clips.forEach(clip => usedAssetIds.add(clip.assetId));
                });
                prevState.storyboardClips.forEach(clip => usedAssetIds.add(clip.assetId));

                const newAssets = prevState.assets.filter(asset => usedAssetIds.has(asset.id));
                const purgedCount = prevState.assets.length - newAssets.length;

                if (purgedCount > 0) {
                    UI.Feedback.showToast(`${purgedCount} unused assets purged!`, 'success');
                    stateManager.actions.addAgentLog(`${purgedCount} unused assets purged.`);
                } else {
                    UI.Feedback.showToast('No unused assets found.', 'info');
                    stateManager.actions.addAgentLog('No unused assets found.');
                }
                return { assets: newAssets };
            });
        },
    }
};

// Load initial state when the module is first imported
loadInitialState();
