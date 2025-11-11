import { GoogleGenAI, Modality } from "@google/genai"; // Modality is still used for Live Agent

// ─── EventBus (NEW) ───
type EventCallback = (...args: any[]) => void;
interface EventMap {
    [eventName: string]: EventCallback[];
}

class EventBus {
    private listeners: EventMap = {};

    on(eventName: string, callback: EventCallback): () => void {
        if (!this.listeners[eventName]) {
            this.listeners[eventName] = [];
        }
        this.listeners[eventName].push(callback);
        return () => this.off(eventName, callback); // Return unsubscribe function
    }

    off(eventName: string, callback: EventCallback) {
        if (!this.listeners[eventName]) {
            return;
        }
        this.listeners[eventName] = this.listeners[eventName].filter(
            (listener) => listener !== callback
        );
    }

    emit(eventName: string, ...args: any[]) {
        if (!this.listeners[eventName]) {
            return;
        }
        this.listeners[eventName].forEach((callback) => {
            try {
                callback(...args);
            } catch (error) {
                console.error(`Error in event listener for ${eventName}:`, error);
            }
        });
    }
}

const eventBus = new EventBus();


// ─── Interfaces & Types ───
// Simplified UIState, removed all generative space related properties
interface ChatMessage {
    sender: 'user' | 'agent';
    message: string;
    timestamp: number;
    actions?: { label: string; type: string; payload?: any }[]; // New: Optional action buttons
}

interface UIState {
    sidebarOpen: boolean;
    agentPanelOpen: boolean; // New: Is the agent panel open/visible?
    agentPanelWidth: number; // New: Width of the agent panel
    agentPanelMode: 'docked' | 'floating'; // New: Docked or floating mode (future)
    agentPanelPinned: boolean; // New: Is the agent panel pinned open?
    unreadAgentMessagesCount: number; // New: Number of unread messages when panel is closed
    currentWorkspaceContext: string; // New: To track what the user is viewing
}

interface GalleryAsset {
    id: string;
    nodeId: string; // Still exists for potentially old assets, but won't be generated
    nodeType: string; // Still exists for potentially old assets, but won't be generated
    thumbnail: string; // This will be the blob URL for display
    meta?: Record<string, string>;
    sourceVideo?: any; // To store the video object from the Veo API response (for old assets)
    originalMimeType?: string; // Store original mime type for downloads
}

interface AgentState {
    chatHistory: ChatMessage[];
    logs: string[];
    activeSubTab: "chat" | "quick-tools" | "logs" | "workflow"; // Updated tabs
    typing: boolean;
    logsCollapsed: boolean;
}

// ─── Canned Responses (NEW) ───
const cannedResponses = [
    "I'm here to assist you with your creative workflow. What's on your mind?",
    "Consider exploring the 'Gallery' tab to view your past creations, or let's start a new project!",
    "To achieve the best results, remember to provide clear and detailed prompts.",
    "The 'Quick Tools' tab offers shortcuts for common actions. Feel free to try them out!",
    "I can help you add a new node, suggest prompts, or provide workflow tips. Just ask!",
    "Are you working on an image, video, or audio generation today?",
    "Don't hesitate to ask for 'Workflow Tips' if you're feeling stuck!",
    "The Activity Log keeps track of everything happening. You can clear it or export the chat anytime.",
    "What kind of generative content are you interested in creating?",
    "Remember, you can always review the 'Setup APIs' section if you need to configure access.",
];
let lastCannedResponseIndex = -1; // To cycle through responses


// ─── Constants & Global Registry ───
const LOCAL_STORAGE_GALLERY_KEY = 'gallery';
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

// ─── UI Feedback Utilities ───
const UI = {
    Feedback: {
        showToast: (message: string, type: 'success' | 'error' | 'info' = 'success') => {
            const container = document.getElementById('toast-container');
            if (!container) return;
            const toast = document.createElement('div');
            toast.className = `toast toast-${type}`;
            toast.textContent = message;
            container.appendChild(toast);
            setTimeout(() => {
                toast.classList.add('show');
            }, 10);
            setTimeout(() => {
                toast.classList.remove('show');
                setTimeout(() => {
                    toast.remove();
                }, 300);
            }, 4000);
        }
    }
};

// ─── Audio Utilities ───
const AudioUtils = {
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
        view.setUint16(20, 1, true); // AudioFormat (PCM=1)
        view.setUint16(22, numChannels, true);
        view.setUint32(24, sampleRate, true);
        view.setUint32(28, byteRate, true);
        view.setUint16(32, blockAlign, true);
        view.setUint16(34, bitsPerSample, true);

        // "data" sub-chunk
        AudioUtils.writeString(view, 36, 'data');
        view.setUint32(40, dataSize, true);

        // Write PCM data
        new Uint8Array(buffer, 44).set(pcmData);

        return new Blob([view], { type: 'audio/wav' });
    },

    createPcmBlob: (data: Float32Array, sampleRate: number = 16000): { data: string, mimeType: string } => {
        const l = data.length;
        const int16 = new Int16Array(l);
        for (let i = 0; i < l; i++) {
            int16[i] = data[i] * 32768;
        }
        return {
            data: AudioUtils.encodeBytesToBase64(new Uint8Array(int16.buffer)),
            mimeType: `audio/pcm;rate=${sampleRate}`,
        };
    }
};

// ─── State Management ───
let uiState: UIState;
let agentState: AgentState;
const subscribers: ((uiState: UIState, agentState: AgentState) => void)[] = [];

const getDefaultUIState = (): UIState => ({
    sidebarOpen: !(localStorage.getItem(LOCAL_STORAGE_SIDEBAR_COLLAPSED_KEY) === 'true'),
    agentPanelOpen: localStorage.getItem(LOCAL_STORAGE_AGENT_PANEL_OPEN_KEY) === 'true',
    agentPanelWidth: parseInt(localStorage.getItem(LOCAL_STORAGE_AGENT_PANEL_WIDTH_KEY) || String(DEFAULT_AGENT_PANEL_WIDTH), 10),
    agentPanelMode: 'docked', // Default to docked
    agentPanelPinned: localStorage.getItem(LOCAL_STORAGE_AGENT_PANEL_PINNED_KEY) === 'true',
    unreadAgentMessagesCount: parseInt(localStorage.getItem(LOCAL_STORAGE_UNREAD_MESSAGES_KEY) || '0', 10), // Load unread count
    currentWorkspaceContext: localStorage.getItem(LOCAL_STORAGE_CURRENT_WORKSPACE_CONTEXT_KEY) || 'Home',
});

const getDefaultAgentState = (): AgentState => ({
    chatHistory: [], // Will be initialized by main() with actions
    logs: ['System ready.'],
    activeSubTab: "chat",
    typing: false,
    logsCollapsed: localStorage.getItem(LOCAL_STORAGE_AGENT_LOGS_COLLAPSED_KEY) === 'true',
});

const loadInitialState = () => {
    uiState = getDefaultUIState();
    agentState = getDefaultAgentState();
};

const stateManager = {
    subscribe: (callback: (uiState: UIState, agentState: AgentState) => void) => {
        subscribers.push(callback);
    },
    emit: () => {
        for (const callback of subscribers) {
            callback(uiState, agentState);
        }
    },
    getUIState: (): UIState => {
        return uiState;
    },
    getAgentState: (): AgentState => {
        return agentState;
    },
    setUIState: (newState: Partial<UIState> | ((prevState: UIState) => Partial<UIState>)) => {
        const oldState = { ...uiState };
        const updates = typeof newState === 'function' ? newState(oldState) : newState;
        uiState = { ...oldState, ...updates };
        stateManager.emit();
    },
    setAgentState: (newState: Partial<AgentState> | ((prevState: AgentState) => Partial<AgentState>)) => {
        const oldState = { ...agentState };
        const updates = typeof newState === 'function' ? newState(oldState) : newState;
        agentState = { ...oldState, ...updates };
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
                // Simulate agent thinking, but for real responses this would come from API
                setTimeout(() => {
                     stateManager.setAgentState(prevState => ({ typing: false }));
                     // No auto-response if there were action buttons provided in this agent message
                     // A user response (via text or action button) would trigger a new agent message.
                }, 1000 + Math.random() * 1000);
            } else if (sender === 'user') {
                // When user sends a message, they are "active", so clear unread count
                stateManager.setUIState(prevState => {
                    localStorage.setItem(LOCAL_STORAGE_UNREAD_MESSAGES_KEY, '0');
                    return { unreadAgentMessagesCount: 0 };
                });
                // Simulate agent's generic text response to user's text message if no specific action triggered
                // Cycle through canned responses
                setTimeout(() => {
                    // Only send a generic canned response if no specific action was triggered
                    // or if the user's message wasn't a direct response to an agent's action request.
                    // For simplicity, we'll always send a canned response here after a user text message.
                    lastCannedResponseIndex = (lastCannedResponseIndex + 1) % cannedResponses.length;
                    const response = cannedResponses[lastCannedResponseIndex];
                    stateManager.actions.addAgentMessage('agent', response);
                }, 1000 + Math.random() * 1000); // Simulate agent thinking for a reply
            }
        },
        clearAgentChat: () => {
            stateManager.setAgentState(prevState => ({ chatHistory: [] })); // Clear only chat history
            stateManager.actions.addAgentMessage('agent', 'Chat cleared. How can I help you start fresh?', [
                { label: 'Add New Node', type: 'addNode', payload: { nodeType: 'Generative' } },
                { label: 'View Gallery', type: 'openPanel', payload: { panelName: 'Gallery' } }
            ]);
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
        addNode: (type: string, top: number, left: number) => {
            UI.Feedback.showToast(`Simulating: Adding ${type} node at (${top}, ${left}). (Generative Space removed)`, 'success');
        },
        exportTimeline: () => {
            UI.Feedback.showToast('Exporting project... (simulated)', 'success');
            eventBus.emit('projectExport', 'Project "My Awesome Project" exported.');
            // This now triggers openTimelineHelp in triggerUIAction - removing explicit call here to avoid double-trigger
            setTimeout(() => {
                const exportData = {
                    projectName: 'Simulated Export',
                    data: 'No project data to export from removed generative space.'
                };
                const stateString = JSON.stringify(exportData, null, 2);
                const blob = new Blob([stateString], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `simulated_project_export.json`;
                a.click();
                URL.revokeObjectURL(url);
                // UI.Feedback.showToast('Export complete!', 'success'); // Handled by event listener now
            }, 2000); // Simulate network delay
        },
        // New: Action to handle UI-triggered events, potentially from agent chat buttons
        triggerUIAction: (type: string, payload?: any) => {
            eventBus.emit('agentLog', `UI Action triggered: ${type}`);
            switch (type) {
                case 'addNode':
                    stateManager.actions.addNode(payload?.nodeType || 'Generic', 0, 0);
                    stateManager.actions.addAgentMessage('agent', `Okay, I've simulated adding a new ${payload?.nodeType || 'generic'} node. What next?`, [
                        { label: 'Explore Node', type: 'openPanel', payload: { panelName: 'Generative Space' } }, // Re-add this if Generative Space is ever implemented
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
                    // Find and click the corresponding nav item
                    const navButton = document.querySelector<HTMLButtonElement>(`.nav-item[data-content="${panelName}"]`);
                    if (navButton) {
                        navButton.click();
                    } else {
                        stateManager.actions.addAgentMessage('agent', `I couldn't find a navigation item for "${panelName}".`);
                    }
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
                case 'sendMessage': // Action to simulate sending a message from agent's suggested prompt
                    if (payload?.message) {
                        stateManager.actions.addAgentMessage('user', payload.message);
                        stateManager.actions.addAgentLog(`User accepted prompt: "${payload.message.substring(0, 30)}..."`);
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
                     case 'Live Agent':
                         // Agent won't respond with a new message if the Live Agent panel itself is the context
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
                 if (agentMessage && context !== 'Live Agent') { // Prevent redundant message if switching to Live Agent tab
                    stateManager.actions.addAgentMessage('agent', agentMessage, agentActions);
                 }
            }
        }
    }
};

// ─── Core UI Rendering & Updates ───
const renderAppFromState = (uiState: UIState, agentState: AgentState) => {
    // Update sidebar collapsed state
    const mainSidebar = document.getElementById('main-sidebar');
    if (mainSidebar) mainSidebar.classList.toggle('collapsed', !uiState.sidebarOpen);

    // Update Live Agent Panel state (open/close/width/pinned)
    const liveAgentPanel = document.getElementById('live-agent-panel');
    const agentResizer = document.getElementById('agent-resizer');
    const unreadIndicator = document.getElementById('agent-unread-indicator'); // New

    if (liveAgentPanel && agentResizer) {
        liveAgentPanel.style.width = uiState.agentPanelOpen ? `${uiState.agentPanelWidth}px` : '0px';
        liveAgentPanel.classList.toggle('open', uiState.agentPanelOpen);
        liveAgentPanel.classList.toggle('pinned', uiState.agentPanelPinned);
        liveAgentPanel.setAttribute('aria-hidden', String(!uiState.agentPanelOpen));
        agentResizer.classList.toggle('hidden', !uiState.agentPanelOpen);

        // Render Live Agent Panel content only when it's logically open
        if (uiState.agentPanelOpen) {
            _renderAgentPanelContent(liveAgentPanel);
        } else {
            liveAgentPanel.innerHTML = ''; // Clear content when panel is closed
        }
    }

    // New: Update unread messages indicator
    if (unreadIndicator) {
        const span = unreadIndicator.querySelector('.count');
        if (uiState.unreadAgentMessagesCount > 0 && !uiState.agentPanelOpen) {
            unreadIndicator.classList.remove('hidden');
            if (span) span.textContent = String(uiState.unreadAgentMessagesCount);
            unreadIndicator.setAttribute('aria-label', `${uiState.unreadAgentMessagesCount} new message(s) from Agent`);
        } else {
            unreadIndicator.classList.add('hidden');
        }
    }

    // New: Update header workspace info
    const headerWorkspaceInfo = document.getElementById('header-workspace-info');
    if (headerWorkspaceInfo) {
        headerWorkspaceInfo.textContent = `Current View: ${uiState.currentWorkspaceContext}`;
    }
};

// ─── Content View Renderers ───
const renderHomeContent = (mainContent: HTMLElement) => {
    const headerTitle = document.querySelector<HTMLElement>('header .title');
    if (headerTitle) headerTitle.textContent = 'LETTERBLACK_GenEdit';

    mainContent.innerHTML = `
            <div class="simple-welcome-container">
                <h1>Welcome to LETTERBLACK GenEdit</h1>
                <p>Start creating by engaging with the Live Agent or managing your Gallery.</p>
                <div class="welcome-actions">
                    <button id="go-to-live-agent-btn" class="create-btn">
                         <svg class="icon" viewBox="0 0 24 24"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" x2="12" y1="19" y2="22"></line></svg>
                        <span>Try Live Agent</span>
                    </button>
                    <button id="go-to-gallery-btn" class="create-btn">
                         <svg class="icon" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
                        <span>View Gallery</span>
                    </button>
                </div>
            </div>`;

    document.getElementById('go-to-live-agent-btn')?.addEventListener('click', () => {
        const liveAgentNavButton = document.querySelector<HTMLButtonElement>('.nav-item[data-content="Live Agent"]');
        liveAgentNavButton?.click(); // Activate Live Agent tab
    });

    document.getElementById('go-to-gallery-btn')?.addEventListener('click', () => {
        const galleryNavButton = document.querySelector<HTMLButtonElement>('.nav-item[data-content="Gallery"]');
        galleryNavButton?.click();
    });
};

const renderGallery = (mainContent: HTMLElement, elements: ReturnType<typeof getUIElements>) => {
    const headerTitle = document.querySelector<HTMLElement>('header .title');
    if (headerTitle) headerTitle.textContent = 'LETTERBLACK_GenEdit';

    const galleryAssets: GalleryAsset[] = JSON.parse(localStorage.getItem(LOCAL_STORAGE_GALLERY_KEY) || '[]');

    let content;
    if (galleryAssets.length === 0) {
        content = `<div class="empty-state">
                <h1>Gallery</h1>
                <p>Your saved assets will appear here.</p>
            </div>`;
    } else {
        content = `
                <div class="gallery-container">
                    <h1>Gallery</h1>
                    <div class="gallery-grid">
                        ${galleryAssets.map(asset => `
                            <div class="gallery-item" data-asset-id="${asset.id}" data-node-type="${asset.nodeType}" tabindex="0" aria-label="Asset from ${asset.nodeType}">
                                <img src="${asset.thumbnail}" alt="Generated asset thumbnail">
                                <div class="gallery-item-overlay">
                                    <h3 class="gallery-item-title">${asset.nodeType || 'Generic'} Asset</h3>
                                    <div class="gallery-item-actions">
                                        <button data-action="view">View</button>
                                        <button data-action="download">Download</button>
                                    </div>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
    }

    mainContent.innerHTML = content;
    setupGalleryInteractions(elements);
};

// ─── Live Agent Module (Conceptual Components) ───
const _renderAgentPanelContent = (liveAgentPanel: HTMLElement) => {
    const agentState = stateManager.getAgentState();
    const uiState = stateManager.getUIState();

    // --- ChatSection (Conceptual) ---
    let chatMessagesHTML = agentState.chatHistory.map(chat => {
        let messageContent = chat.message;
        let actionsHTML = '';
        if (chat.actions && chat.actions.length > 0) {
            actionsHTML = `
                <div class="agent-chat-actions">
                    ${chat.actions.map(action => `
                        <button class="agent-action-button" data-action-type="${action.type}" data-action-payload='${JSON.stringify(action.payload || {})}' title="${action.label}">
                            ${action.label}
                        </button>
                    `).join('')}
                </div>
            `;
        }
        return `
            <div class="chat-message ${chat.sender}">
                <p>${messageContent}</p>
                ${actionsHTML}
                <span class="timestamp">${new Date(chat.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
        `;
    }).join('');

    if (agentState.typing) {
        chatMessagesHTML += `
            <div class="typing-indicator" role="status" aria-label="Agent is thinking">
                <div class="dot"></div><div class="dot"></div><div class="dot"></div>
                <span>Agent is thinking...</span>
            </div>`;
    }

    // --- ActivityLog (Conceptual) ---
    const activityLogHTML = `
        <h4>
            Activity Log
            <button class="toggle-log" aria-expanded="${!agentState.logsCollapsed}" aria-controls="agent-log-list" title="${agentState.logsCollapsed ? 'Expand Activity Log' : 'Collapse Activity Log'}">
                <svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"></path></svg>
            </button>
        </h4>
        <ul id="agent-log-list" aria-live="polite" aria-atomic="false" tabindex="0" class="${agentState.logsCollapsed ? 'hidden' : ''}">
            ${agentState.logs.map(log => `<li>${log}</li>`).join('')}
        </ul>
        <div class="agent-log-footer">
            <button id="clear-logs-btn" title="Clear all activity log entries">
                <svg viewBox="0 0 24 24"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path><line x1="10" x2="10" y1="11" y2="17"></line><line x1="14" x2="14" y1="11" y2="17"></line></svg>
                Clear Logs
            </button>
        </div>
    `;

    // --- MiniWorkflow (Conceptual) ---
    const miniWorkflowHTML = `
        <div class="workflow-placeholder">
            <svg class="icon" viewBox="0 0 24 24"><path d="M12 2v10.5h.5V12A9.5 9.5 0 1 0 22 12c0-5.25-4.25-9.5-9.5-9.5zM12 21a9 9 0 0 1-9-9 9 9 0 0 1 9-9v18z"></path><path d="M16 16v-4h-4V8h-4"></path><path d="M4.09 15.51A9 9 0 0 1 12 3V2a10 10 0 0 0-8.91 14.51z"></path><path d="M20.62 13.91A9 9 0 0 1 12 21v1a10 10 0 0 0 8.62-7.09z"></path></svg>
            <h3>Workflow View Coming Soon!</h3>
            <p>This section will allow you to design and manage generative workflows visually.</p>
            <div class="static-workflow-nodes">
                <div class="node-box" tabindex="0">Prompt</div>
                <div class="node-connector">→</div>
                <div class="node-box" tabindex="0">NanoBanana</div>
                <div class="node-connector">→</div>
                <div class="node-box" tabindex="0">Veo3</div>
                <div class="node-connector">→</div>
                <div class="node-box" tabindex="0">Output</div>
            </div>
        </div>
    `;

    // --- AgentPanel (Orchestrator - replaces previous innerHTML logic) ---
    liveAgentPanel.innerHTML = `
        <header class="agent-header">
            <h3>Live Agent</h3>
            <div class="agent-header-controls">
                <button id="pinAgent" title="${uiState.agentPanelPinned ? 'Unpin Panel' : 'Pin Panel'}" aria-pressed="${uiState.agentPanelPinned}">
                    <svg viewBox="0 0 24 24" class="${uiState.agentPanelPinned ? 'pinned' : ''}"><path d="M17 18V5h-7V2H7a3 3 0 0 0-3 3v13c0 1.66 1.34 3 3 3h4v-3h2v3h4"></path><line x1="12" x2="12" y1="2" y2="5"></line></svg>
                </button>
                <button id="collapseAgent" title="Collapse Panel">
                    <svg viewBox="0 0 24 24"><path d="m11 17-5-5 5-5m7 10-5-5 5-5"></path></svg>
                </button>
                <button id="agentSettings" title="Agent Settings (coming soon)">
                    <svg viewBox="0 0 24 24"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.78 1.35a2 2 0 0 0 .73 2.73l.15.08a2 2 0 0 1 1 1.74v.18a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.78-1.35a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74V4a2 2 0 0 0-2-2z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                </button>
            </div>
        </header>

        <div class="agent-tabs">
            <button data-tab="chat" class="${agentState.activeSubTab === 'chat' ? 'active' : ''}" aria-selected="${agentState.activeSubTab === 'chat'}" role="tab" tabindex="${agentState.activeSubTab === 'chat' ? '0' : '-1'}">
                <svg class="icon" viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                Chat
            </button>
            <button data-tab="quick-tools" class="${agentState.activeSubTab === 'quick-tools' ? 'active' : ''}" aria-selected="${agentState.activeSubTab === 'quick-tools'}" role="tab" tabindex="${agentState.activeSubTab === 'quick-tools' ? '0' : '-1'}">
                <svg class="icon" viewBox="0 0 24 24"><rect x="18" y="4" width="3" height="3"></rect><rect x="18" y="11" width="3" height="3"></rect><rect x="18" y="18" width="3" height="3"></rect><rect x="11" y="4" width="3" height="3"></rect><rect x="11" y="11" width="3" height="3"></rect><rect x="11" y="18" width="3" height="3"></rect><rect x="4" y="4" width="3" height="3"></rect><rect x="4" y="11" width="3" height="3"></rect><rect x="4" y="18" width="3" height="3"></rect></svg>
                Quick Tools
            </button>
            <button data-tab="logs" class="${agentState.activeSubTab === 'logs' ? 'active' : ''}" aria-selected="${agentState.activeSubTab === 'logs'}" role="tab" tabindex="${agentState.activeSubTab === 'logs' ? '0' : '-1'}">
                <svg class="icon" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" x2="8" y1="13" y2="13"></line><line x1="16" x2="8" y1="17" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
                Logs
            </button>
            <button data-tab="workflow" class="${agentState.activeSubTab === 'workflow' ? 'active' : ''}" aria-selected="${agentState.activeSubTab === 'workflow'}" role="tab" tabindex="${agentState.activeSubTab === 'workflow' ? '0' : '-1'}">
                <svg class="icon" viewBox="0 0 24 24"><path d="M12 2v10.5h.5V12A9.5 9.5 0 1 0 22 12c0-5.25-4.25-9.5-9.5-9.5zM12 21a9 9 0 0 1-9-9 9 9 0 0 1 9-9v18z"></path><path d="M16 16v-4h-4V8h-4"></path><path d="M4.09 15.51A9 9 0 0 1 12 3V2a10 10 0 0 0-8.91 14.51z"></path><path d="M20.62 13.91A9 9 0 0 1 12 21v1a10 10 0 0 0 8.62-7.09z"></path></svg>
                Workflow
            </button>
        </div>

        <div class="agent-body">
            <div class="agent-section-container">
                <div id="agent-chat-section" class="agent-section ${agentState.activeSubTab === 'chat' ? '' : 'hidden'}">
                    <div class="chat-messages" aria-live="polite" aria-atomic="false" tabindex="0">
                        ${chatMessagesHTML}
                    </div>
                    <div class="chat-input">
                        <textarea id="agent-chat-input" placeholder="Ask something..." aria-label="Chat input" autofocus rows="1"></textarea>
                        <button id="sendMessage" title="Send message">
                            <svg viewBox="0 0 24 24"><path d="m22 2-7 20-4-9-9-4 20-7Z"></path><path d="M15 7l-6 6"></path></svg>
                            Send
                        </button>
                    </div>
                </div>

                <div id="agent-quick-tools-section" class="agent-section ${agentState.activeSubTab === 'quick-tools' ? '' : 'hidden'}">
                    <h4>Quick Tools</h4>
                    <div class="tools-grid">
                        <button id="add-node-tool-btn" title="Simulate adding a new generative node">🧩 Add Node</button>
                        <button id="workflow-tips-tool-btn" title="Get tips on designing workflows">⚙ Workflow Tips</button>
                        <button id="generate-prompt-tool-btn" title="Simulate generating a creative prompt">💬 Generate Prompt</button>
                        <button id="export-project-tool-btn" title="Simulate exporting current project/timeline">📤 Export Project</button>
                    </div>
                </div>

                <div id="agent-logs-section" class="agent-section ${agentState.activeSubTab === 'logs' ? '' : 'hidden'}">
                    ${activityLogHTML}
                </div>

                <div id="agent-workflow-section" class="agent-section ${agentState.activeSubTab === 'workflow' ? '' : 'hidden'}">
                    ${miniWorkflowHTML}
                </div>
            </div>
            <div class="agent-footer">
                <button id="export-chat-btn" title="Download current chat conversation">
                    <svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" x2="12" y1="15" y2="3"></line></svg>
                    Export Chat
                </button>
            </div>
        </div>
    `;

    // Setup event listeners for the newly rendered elements
    const chatMessagesEl = liveAgentPanel.querySelector('.chat-messages');
    if (chatMessagesEl) chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight; // Auto-scroll on render

    // Header controls
    document.getElementById('pinAgent')?.addEventListener('click', () => {
        stateManager.actions.toggleAgentPanelPinned();
    });
    document.getElementById('collapseAgent')?.addEventListener('click', () => {
        stateManager.actions.toggleAgentPanelOpen();
    });
    document.getElementById('agentSettings')?.addEventListener('click', () => {
        UI.Feedback.showToast('Agent Settings functionality coming soon!', 'info');
    });

    // Attach listeners for action buttons in chat
    liveAgentPanel.querySelectorAll('.agent-chat-actions .agent-action-button').forEach(button => {
        button.addEventListener('click', (e) => {
            const target = e.currentTarget as HTMLButtonElement;
            const actionType = target.dataset.actionType;
            const actionPayload = JSON.parse(target.dataset.actionPayload || '{}');
            if (actionType) {
                stateManager.actions.triggerUIAction(actionType, actionPayload);
            }
        });
    });


    // Clear Chat button (if ever added back - currently only logs/export chat)
    // const clearChatBtn = document.getElementById('clearChat');
    // if (clearChatBtn) {
    //     const oldClearChatHandler = clearChatBtn.dataset.listenerId ? (window as any)[clearChatBtn.dataset.listenerId] : null;
    //     if (oldClearChatHandler) clearChatBtn.removeEventListener('click', oldClearChatHandler);
    //     const newClearChatHandler = () => { stateManager.actions.clearAgentChat(); };
    //     const listenerId = `clearChat_${Date.now()}`;
    //     (window as any)[listenerId] = newClearChatHandler;
    //     clearChatBtn.dataset.listenerId = listenerId;
    //     clearChatBtn.addEventListener('click', newClearChatHandler);
    // }


    const chatInput = liveAgentPanel.querySelector('#agent-chat-input') as HTMLTextAreaElement;
    const sendMessageBtn = liveAgentPanel.querySelector('#sendMessage');

    const sendUserMessage = () => {
        const message = chatInput.value.trim();
        if (message) {
            stateManager.actions.addAgentMessage('user', message);
            // Logging user messages via event bus now, to centralize logging
            eventBus.emit('agentLog', `User sent message: "${message.substring(0, 30)}${message.length > 30 ? '...' : ''}"`);
            chatInput.value = '';
            chatInput.style.height = 'auto'; // Reset textarea height
            chatInput.focus(); // Keep focus after sending
        }
    };

    sendMessageBtn?.addEventListener('click', sendUserMessage);
    chatInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault(); // Prevent default new line
            sendUserMessage();
        } else if (e.key === 'Enter' && e.shiftKey) {
            // Allow new line with Shift + Enter
            // The textarea will naturally handle this, no specific action needed here.
        }
    });

    // Auto-resize textarea
    chatInput?.addEventListener('input', () => {
        chatInput.style.height = 'auto';
        chatInput.style.height = (chatInput.scrollHeight) + 'px';
    });
    // Initial resize if content already exists (e.g., from browser autofill)
    if (chatInput) {
        chatInput.style.height = 'auto';
        chatInput.style.height = (chatInput.scrollHeight) + 'px';
    }


    // Tab switching listeners
    liveAgentPanel.querySelectorAll('.agent-tabs button').forEach(button => {
        button.addEventListener('click', (e) => {
            const target = e.currentTarget as HTMLButtonElement;
            const tab = target.dataset.tab as "chat" | "quick-tools" | "logs" | "workflow";
            stateManager.actions.setAgentActiveSubTab(tab);
            // After state update, re-render will occur and set focus via autofocus on chat input
            if (tab === 'chat' && chatInput) chatInput.focus();
        });
    });

    // Quick Tools buttons
    document.getElementById('add-node-tool-btn')?.addEventListener('click', () => {
        stateManager.actions.addAgentMessage('agent', 'Simulating "Add Node". What kind of node are you looking for?', [
            { label: 'Image Node', type: 'addNode', payload: { nodeType: 'Image' } },
            { label: 'Video Node', type: 'addNode', payload: { nodeType: 'Video' } },
            { label: 'Audio Node', type: 'addNode', payload: { nodeType: 'Audio' } },
            { label: 'Cancel', type: 'cancelAction' }
        ]);
    });
    document.getElementById('workflow-tips-tool-btn')?.addEventListener('click', () => {
        stateManager.actions.addAgentMessage('agent', 'Workflow tips:\n- The current workflow view is static, but future updates will allow you to drag and drop nodes.\n- Use the "Add Node" tool to simulate adding new generative steps.\n- Always save your work! (Simulated via "Export Project").');
    });
    document.getElementById('generate-prompt-tool-btn')?.addEventListener('click', () => {
        stateManager.actions.triggerUIAction('generatePrompt');
    });
    document.getElementById('export-project-tool-btn')?.addEventListener('click', () => {
        stateManager.actions.exportTimeline(); // This emits 'projectExport' event
    });

    // Log collapsible toggle
    liveAgentPanel.querySelector('.agent-log .toggle-log')?.addEventListener('click', () => {
        stateManager.actions.toggleLogsCollapsed();
        // Scroll log to bottom if expanded
        if (!stateManager.getAgentState().logsCollapsed) {
            const logListEl = liveAgentPanel.querySelector('#agent-log-list');
            if (logListEl) logListEl.scrollTop = logListEl.scrollHeight;
        }
    });

    // Footer actions (now in .agent-footer, which is part of AgentPanel)
    document.getElementById('clear-logs-btn')?.addEventListener('click', () => {
        stateManager.actions.clearAgentLogs();
    });
    document.getElementById('export-chat-btn')?.addEventListener('click', () => {
        stateManager.actions.exportAgentChat();
    });

    // Scroll log to bottom on initial render (if not collapsed)
    if (!agentState.logsCollapsed) {
        const logListEl = liveAgentPanel.querySelector('#agent-log-list');
        if (logListEl) logListEl.scrollTop = logListEl.scrollHeight;
    }

    // Escape key listener for Live Agent panel
    // Only add once to the panel itself, not on every re-render of its content
    if (!(liveAgentPanel as any)._hasEscapeListener) {
        liveAgentPanel.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                const currentAgentState = stateManager.getAgentState();
                if (currentAgentState.logsCollapsed === false) {
                    stateManager.actions.toggleLogsCollapsed(); // Collapse logs if open
                    e.stopPropagation();
                    e.preventDefault();
                } else if (currentAgentState.typing) {
                    stateManager.setAgentState(prevState => ({ typing: false })); // Clear typing indicator
                    UI.Feedback.showToast('Agent thinking interrupted.');
                    e.stopPropagation();
                    e.preventDefault();
                }
            }
        });
        (liveAgentPanel as any)._hasEscapeListener = true; // Mark as having listener
    }
};

const renderContent = (mainContent: HTMLElement, contentTitle: string, elements: ReturnType<typeof getUIElements>) => {
    // Hide all main content views initially
    document.querySelectorAll('.main-layout > div').forEach(div => {
        // Keep Live Agent panel visible for its view or if pinned
        if (div.id !== 'live-agent-panel' && div.id !== 'agent-resizer' && !div.classList.contains('sidebar')) {
            (div as HTMLElement).classList.add('hidden');
        }
    });

    const headerTitle = document.querySelector<HTMLElement>('header .title');
    if (headerTitle) headerTitle.textContent = 'LETTERBLACK_GenEdit';

    const mainLayout = document.querySelector<HTMLElement>('.main-layout');
    if (mainLayout) {
        mainLayout.className = 'main-layout'; // Reset classes
        const viewClass = `view-${contentTitle.toLowerCase().replace(/\s+/g, '-')}`;
        mainLayout.classList.add(viewClass);
    }

    // Toggle specific views
    const galleryContainer = document.querySelector<HTMLElement>('.gallery-container');
    const setupApisContainer = document.getElementById('setup-apis-container');
    const homeContainer = mainContent.querySelector<HTMLElement>('.simple-welcome-container');


    if (galleryContainer) {
        galleryContainer.classList.toggle('hidden', contentTitle !== 'Gallery');
        if (contentTitle === 'Gallery') renderGallery(mainContent, elements);
    }
    if (setupApisContainer) {
        setupApisContainer.classList.toggle('hidden', contentTitle !== 'Setup APIs');
    }
    if (homeContainer) {
        homeContainer.classList.toggle('hidden', contentTitle !== 'Home');
        if (contentTitle === 'Home') renderHomeContent(mainContent);
    } else if (contentTitle === 'Home') { // If homeContainer doesn't exist yet, render it
         renderHomeContent(mainContent);
    }


    // Agent Panel visibility logic
    const uiState = stateManager.getUIState();
    const isLiveAgentTab = contentTitle === 'Live Agent';

    let shouldAgentPanelBeOpen = uiState.agentPanelPinned || isLiveAgentTab;

    if (shouldAgentPanelBeOpen !== uiState.agentPanelOpen) {
        stateManager.setUIState(prevState => {
            localStorage.setItem(LOCAL_STORAGE_AGENT_PANEL_OPEN_KEY, String(shouldAgentPanelBeOpen));
            return { agentPanelOpen: shouldAgentPanelBeOpen };
        });
    }
    // No direct rendering call here, renderAppFromState (via subscriber) will handle it.
};

// ─── Utility Functions ───
const throttle = (func: (...args: any[]) => void, limit: number) => {
    let inThrottle: boolean;
    return function (this: any, ...args: any[]) {
        const context = this;
        if (!inThrottle) {
            func.apply(context, args);
            inThrottle = true;
            setTimeout(() => inThrottle = false, limit);
        }
    }
};

// ─── Event Handlers & UI Setup ───
let isResizing = false;
let initialPanelWidth = 0;
let initialMouseX = 0;

const getUIElements = () => {
    const mainContent = document.getElementById('main-content');
    const mainLayout = document.querySelector<HTMLElement>('.main-layout');
    const navItems = document.querySelectorAll<HTMLButtonElement>('.nav-item:not(.collapse-btn)');
    const sidebar = document.querySelector<HTMLElement>('.sidebar');
    const collapseBtn = document.querySelector<HTMLButtonElement>('.collapse-btn');
    const agentResizer = document.getElementById('agent-resizer'); // New
    const liveAgentPanel = document.getElementById('live-agent-panel'); // New
    const unreadIndicator = document.getElementById('agent-unread-indicator'); // New

    const lightboxOverlay = document.getElementById('lightbox-overlay');
    const lightboxImage = document.getElementById('lightbox-image') as HTMLImageElement;
    const lightboxVideo = document.getElementById('lightbox-video') as HTMLVideoElement;
    const lightboxAudio = document.getElementById('lightbox-audio') as HTMLAudioElement;
    const lightboxClose = document.getElementById('lightbox-close');
    const contextMenu = document.getElementById('custom-context-menu');

    if (!mainContent || !sidebar || !collapseBtn || !mainLayout || !lightboxOverlay || !contextMenu || !lightboxVideo || !lightboxAudio || !lightboxClose || !agentResizer || !liveAgentPanel || !unreadIndicator) {
        console.error('Core UI elements not found. App cannot initialize.');
        return null;
    }
    return {
        mainContent, mainLayout, navItems, sidebar, collapseBtn,
        agentResizer, liveAgentPanel, unreadIndicator,
        lightboxOverlay, lightboxImage, lightboxVideo, lightboxAudio, lightboxClose,
        contextMenu
    };
};

const setupNavigationListeners = (elements: ReturnType<typeof getUIElements>) => {
    if (!elements) return;
    const { navItems, mainContent, sidebar, collapseBtn } = elements;

    const handleNavClick = (e: Event) => {
        const target = e.currentTarget as HTMLElement;
        const contentTitle = target.dataset.content || 'Page';

        // Set the appropriate class for the main-layout
        const mainLayout = document.querySelector<HTMLElement>('.main-layout');
        if (mainLayout) {
            // Remove existing view classes
            mainLayout.classList.remove('view-home', 'view-gallery', 'view-live-agent', 'view-setup-apis');
            mainLayout.classList.add(`view-${contentTitle.toLowerCase().replace(/\s+/g, '-')}`);
        }

        navItems.forEach(item => {
            item.classList.remove('active');
            item.removeAttribute('aria-current');
        });
        target.classList.add('active');
        target.setAttribute('aria-current', 'page');

        // New: Update workspace context via state manager, which will trigger agent response
        stateManager.actions.setCurrentWorkspaceContext(contentTitle);

        renderContent(mainContent, contentTitle, elements); // This will handle panel visibility via stateManager.setUIState
    };

    navItems.forEach(item => item.addEventListener('click', handleNavClick));

    collapseBtn.addEventListener('click', () => {
        stateManager.actions.setSidebarOpen(!sidebar.classList.contains('collapsed'));
    });
};

const setupAgentPanelResizing = (elements: ReturnType<typeof getUIElements>) => {
    if (!elements) return;
    const { agentResizer, liveAgentPanel } = elements;
    // const uiState = stateManager.getUIState(); // Get initial state for width - not needed here, stateManager handles it

    agentResizer.addEventListener('mousedown', (e) => {
        e.preventDefault();
        isResizing = true;
        initialMouseX = e.clientX;
        initialPanelWidth = liveAgentPanel.offsetWidth;
        document.body.classList.add('resizing-agent-panel'); // Add class to body to change cursor globally
    });

    document.addEventListener('mousemove', (e) => {
        if (!isResizing) return;
        const dx = initialMouseX - e.clientX; // Calculate change in X
        const newWidth = initialPanelWidth + dx;
        stateManager.actions.setAgentPanelWidth(newWidth);
    });

    document.addEventListener('mouseup', () => {
        if (isResizing) {
            isResizing = false;
            document.body.classList.remove('resizing-agent-panel');
        }
    });
};


const setupGalleryInteractions = (elements: ReturnType<typeof getUIElements>) => {
    const galleryContainer = document.querySelector('.gallery-grid');
    if (!galleryContainer) return;

    galleryContainer.addEventListener('click', (e) => {
        const target = e.target as HTMLElement;
        const galleryItem = target.closest<HTMLElement>('.gallery-item');
        if (!galleryItem) return;

        const assetId = galleryItem.dataset.assetId;
        const nodeType = galleryItem.dataset.nodeType;

        const galleryAssets: GalleryAsset[] = JSON.parse(localStorage.getItem(LOCAL_STORAGE_GALLERY_KEY) || '[]');
        const asset = galleryAssets.find(a => a.id === assetId);

        if (asset) {
            // New: Simulate selecting a node/clip by interacting with gallery item
            stateManager.actions.triggerUIAction('selectNodeContext', { nodeId: asset.id, nodeType: asset.nodeType || 'Asset' });

            if (target.dataset.action === 'view') {
                openLightbox(asset.thumbnail, asset.nodeType, elements);
            } else if (target.dataset.action === 'download') {
                const link = document.createElement('a');
                link.href = asset.thumbnail;
                link.download = `letterblack_asset_${assetId}.${asset.originalMimeType?.split('/')[1] || 'bin'}`;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                UI.Feedback.showToast(`Downloading asset!`);
            }
        } else {
            UI.Feedback.showToast('Asset not found for interaction.', 'error');
        }
    });
};

let previouslyFocusedElement: HTMLElement | null;
const lightboxFocusTrap = (e: KeyboardEvent, elements: ReturnType<typeof getUIElements>) => {
    if (!elements || !elements.lightboxOverlay) return;
    const focusableElements = Array.from(elements.lightboxOverlay.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    ));
    const firstElement = focusableElements[0];
    const lastElement = focusableElements[focusableElements.length - 1];

    if (e.key === 'Tab') {
        if (e.shiftKey) {
            if (document.activeElement === firstElement) {
                lastElement.focus();
                e.preventDefault();
            }
        } else {
            if (document.activeElement === lastElement) {
                firstElement.focus();
                e.preventDefault();
            }
        }
    }
};

const openLightbox = (src: string, nodeType: string, elements: ReturnType<typeof getUIElements>) => {
    if (!elements) return;
    const { lightboxOverlay, lightboxImage, lightboxVideo, lightboxAudio, lightboxClose } = elements;
    previouslyFocusedElement = document.activeElement as HTMLElement;

    lightboxImage.classList.add('hidden');
    lightboxVideo.classList.add('hidden');
    lightboxAudio.classList.add('hidden');

    if (nodeType.startsWith('veo')) {
        lightboxVideo.classList.remove('hidden');
        lightboxVideo.src = src;
        lightboxVideo.play();
    } else if (nodeType === 'tts') {
        lightboxAudio.classList.remove('hidden');
        lightboxAudio.src = src;
        lightboxAudio.play();
    } else { // Assume it's an image if not video or audio
        lightboxImage.classList.remove('hidden');
        lightboxImage.src = src || "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 800 600'%3E%3Crect width='800' height='600' fill='%252525'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' font-family='sans-serif' font-size='30' fill='%252555'%3EAsset Preview%3C/text%3E%3C/svg%3E";
    }

    lightboxOverlay.classList.remove('hidden');
    // Important: Re-add a new listener to prevent potential stale closures if elements re-render often
    // Or, ensure only one instance is ever attached to a persistent element.
    // For lightbox, it's a static element, so we can ensure one listener.
    if (!(lightboxOverlay as any)._hasKeydownListener) {
        lightboxOverlay.addEventListener('keydown', (e) => lightboxFocusTrap(e, elements));
        (lightboxOverlay as any)._hasKeydownListener = true;
    }
    lightboxClose?.focus();
};

const closeLightbox = (elements: ReturnType<typeof getUIElements>) => {
    if (!elements) return;
    const { lightboxOverlay, lightboxVideo, lightboxAudio } = elements;
    lightboxOverlay.classList.add('hidden');

    if (!lightboxVideo.paused) lightboxVideo.pause();
    if (!lightboxAudio.paused) lightboxAudio.pause();

    lightboxVideo.src = ''; // Release resource
    lightboxAudio.src = '';

    previouslyFocusedElement?.focus();
};

const setupLightboxHandlers = (elements: ReturnType<typeof getUIElements>) => {
    if (!elements) return;
    const { lightboxClose, lightboxOverlay } = elements;

    lightboxClose.addEventListener('click', () => closeLightbox(elements));
    lightboxOverlay.addEventListener('click', (e) => {
        if (e.target === lightboxOverlay) closeLightbox(elements);
    });
};

const setupGlobalAppListeners = (elements: ReturnType<typeof getUIElements>) => {
    if (!elements) return;
    const { lightboxOverlay, contextMenu } = elements;

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            if (!lightboxOverlay.classList.contains('hidden')) closeLightbox(elements);
            if (!contextMenu.classList.contains('hidden')) contextMenu.classList.add('hidden');
        }
    });

    // --- Context Menu ---
    const showContextMenu = (e: MouseEvent, itemsHTML: string) => {
        e.preventDefault();
        contextMenu.innerHTML = itemsHTML;
        const { innerWidth, innerHeight } = window;
        const menuWidth = contextMenu.offsetWidth;
        const menuHeight = contextMenu.offsetHeight;

        let top = e.clientY;
        let left = e.clientX;

        if (e.clientX + menuWidth > innerWidth) left = innerWidth - menuWidth - 5;
        if (e.clientY + menuHeight > innerHeight) top = innerHeight - menuHeight - 5;

        contextMenu.style.top = `${top}px`;
        contextMenu.style.left = `${left}px`;

        contextMenu.classList.remove('hidden');
        (contextMenu.querySelector('[role="menuitem"]') as HTMLElement)?.focus();
    };
    const hideContextMenu = () => contextMenu.classList.add('hidden');
    document.addEventListener('click', hideContextMenu);

    elements.mainContent.addEventListener('contextmenu', (e: MouseEvent) => {
        const target = e.target as HTMLElement;
        const galleryItem = target.closest<HTMLElement>('.gallery-item');

        if (galleryItem) {
            const assetId = galleryItem.dataset.assetId;
            const nodeType = galleryItem.dataset.nodeType;

            showContextMenu(e, `
                <button role="menuitem" class="context-menu-item" data-action="download-gallery-asset" data-asset-id="${assetId}" data-node-type="${nodeType}">Download Asset</button>
            `);
        }
    });

    contextMenu.addEventListener('click', e => {
        const target = e.target as HTMLButtonElement;
        if (target.classList.contains('context-menu-item')) {
            const action = target.dataset.action;
            const assetId = target.dataset.assetId;
            const nodeType = target.dataset.nodeType;

            if (action === 'download-gallery-asset' && assetId && nodeType) {
                const galleryAssets: GalleryAsset[] = JSON.parse(localStorage.getItem(LOCAL_STORAGE_GALLERY_KEY) || '[]');
                const asset = galleryAssets.find(a => a.id === assetId);

                if (asset) {
                    const link = document.createElement('a');
                    link.href = asset.thumbnail;
                    link.download = `letterblack_gallery_asset_${assetId}.${asset.originalMimeType?.split('/')[1] || 'bin'}`;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                    UI.Feedback.showToast(`Downloading gallery asset!`);
                    eventBus.emit('agentLog', `Gallery asset '${assetId}' downloaded.`);
                } else {
                    UI.Feedback.showToast("Asset not found for download.", "error");
                    eventBus.emit('agentLog', `Attempted to download unknown asset '${assetId}'.`);
                }
            }

            hideContextMenu();
        }
    });
};

function main() {
    const elements = getUIElements();
    if (!elements) return;

    const { sidebar, collapseBtn, unreadIndicator } = elements;

    // Apply initial sidebar states from localStorage
    const isSidebarCollapsed = localStorage.getItem(LOCAL_STORAGE_SIDEBAR_COLLAPSED_KEY) === 'true';
    sidebar.classList.toggle('collapsed', isSidebarCollapsed);
    collapseBtn.setAttribute('aria-expanded', String(!isSidebarCollapsed));

    loadInitialState();
    stateManager.subscribe(renderAppFromState); // Subscribe to re-render main app layout on UI state changes

    // Setup all event listeners
    setupNavigationListeners(elements);
    setupLightboxHandlers(elements);
    setupGlobalAppListeners(elements);
    setupAgentPanelResizing(elements); // New: Setup resizing handlers

    // New: Listener for unread indicator
    unreadIndicator?.addEventListener('click', () => {
        stateManager.actions.toggleAgentPanelOpen();
        // Also ensure the Live Agent tab is active
        const liveAgentNavButton = document.querySelector<HTMLButtonElement>('.nav-item[data-content="Live Agent"]');
        if (liveAgentNavButton && !liveAgentNavButton.classList.contains('active')) {
            liveAgentNavButton?.click();
        }
    });

    // Initial content render - now defaults to Home or last context
    // This will trigger renderAppFromState, which also renders Live Agent Panel if open.
    const initialContext = stateManager.getUIState().currentWorkspaceContext;
    const initialNavButton = document.querySelector<HTMLButtonElement>(`.nav-item[data-content="${initialContext}"]`);
    if (initialNavButton) {
        initialNavButton.click(); // This will trigger setCurrentWorkspaceContext and renderAppFromState
    } else {
        const homeNavButton = document.querySelector<HTMLButtonElement>('.nav-item[data-content="Home"]');
        homeNavButton?.click(); // Fallback to Home
    }

    // Set initial agent message with action buttons if chat history is empty or default
    const currentAgentState = stateManager.getAgentState();
    if (currentAgentState.chatHistory.length === 0) {
        stateManager.actions.addAgentMessage('agent', 'Hello! I am your Live Agent. How can I help you with your project today?', [
            { label: 'Add New Node', type: 'addNode', payload: { nodeType: 'Generative' } },
            { label: 'View Gallery', type: 'openPanel', payload: { panelName: 'Gallery' } },
            { label: 'Workflow Tips', type: 'workflowTips' },
        ]);
    }


    // ─── Global UI Hooks (NEW) ───
    eventBus.on('agentLog', (message: string) => {
        stateManager.actions.addAgentLog(message);
    });

    // Mock events for timeline/workspace changes
    // (These would normally be triggered by other parts of the app)
    setTimeout(() => {
        eventBus.emit('timelineUpdate', 'Timeline clip "MyVideo_01" moved.');
    }, 5000);
    setTimeout(() => {
        eventBus.emit('workspaceSettingChange', 'Resolution set to 1920x1080.');
    }, 10000);
    // Project export is handled by stateManager.actions.exportTimeline, which then emits 'projectExport'
    // when the simulated export completes.

    eventBus.on('timelineUpdate', (message: string) => {
        stateManager.actions.addAgentLog(message);
    });
    eventBus.on('workspaceSettingChange', (message: string) => {
        stateManager.actions.addAgentLog(message);
    });
    eventBus.on('projectExport', (message: string) => {
        stateManager.actions.addAgentLog(message);
        UI.Feedback.showToast(message, 'success');
        stateManager.actions.addAgentMessage('agent', 'Your project has been successfully exported. Would you like to do anything else?', [
            { label: 'Start New Project', type: 'addNode', payload: { nodeType: 'Generative' } },
            { label: 'View Gallery', type: 'openPanel', payload: { panelName: 'Gallery' } }
        ]);
    });
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', main);
} else {
    main();
}