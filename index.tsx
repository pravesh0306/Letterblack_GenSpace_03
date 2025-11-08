/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// FIX: The `LiveSession` type is not exported from "@google/genai". Removed it from the import.
import { GoogleGenAI, Modality, FunctionDeclaration, Type, VideoGenerationReferenceType } from "@google/genai";

// ─── Interfaces & Types ───
interface NodeData {
    text?: string;
}

interface NodeState {
    id: string;
    type: string;
    label: string;
    top: number;
    left: number;
    inputs: string[];
    outputs: string[];
    data: NodeData;
    assets: GalleryAsset[];
}

interface ConnectionState {
    id: string;
    from: string; // fromNodeId
    to: string; // toNodeId
}

interface ClipState {
    id: string;
    assetId: string;
    nodeType: string;
    start: number; // in pixels
    duration: number; // in pixels
}

interface TimelineTrack {
    id: string;
    clips: ClipState[];
}

interface UIState {
    selectedNodeIds: string[];
    selectedClipId: string | null;
    isTimelineActive: boolean;
    sidebarOpen: boolean;
    propertiesSidebarOpen: boolean;
    timeline: {
        currentTime: number; // in pixels
    };
    editbar: { // New: Edit Bar UI State
        // FIX: Standardized activeTool types to camelCase and included all possible data-tool values from HTML
        activeTool: 'cut' | 'trimStart' | 'trimEnd' | 'speed' | 'color' | 'crossfade' | 'timeRemap' | 'stepBack' | 'stepForward' |
                    'playPause' | 'loopToggle' | 'duplicate' | 'delete' | 'linkUnlink' |
                    'zoomIn' | 'zoomOut' | 'fitToView' | 'trackHeight' | 'snapToggle' | null;
        snappingEnabled: boolean;
        loopEnabled: boolean;
        trackHeightMode: 'compact' | 'expanded';
        playbackState: 'playing' | 'paused';
        speedDropdownOpen: boolean;
        colorPanelOpen: boolean;
        zoomLevel: number; // 1 = 100%, 0.5 = 50%, etc.
    };
}

interface ProjectState {
    id: string;
    name: string;
    lastOpened: number;
    nodes: NodeState[];
    connections: ConnectionState[];
    timeline: {
        tracks: TimelineTrack[];
    };
    ui: UIState;
}

interface AllProjects {
    activeProjectId: string | null;
    projects: ProjectState[];
}

interface GalleryAsset {
    id: string;
    nodeId: string; // which node created it
    nodeType: string;
    thumbnail: string; // This will be the blob URL for display
    meta?: Record<string, string>;
    sourceVideo?: any; // To store the video object from the Veo API response
}

// ─── Constants & Global Registry ───
const modelRegistry: Record<string, { name: string, type: string, generative: boolean }> = {
    prompt: { name: 'Prompt', type: 'Input', generative: false },
    nanobanana: { name: 'NanoBanana', type: 'Image Gen', generative: true },
    tts: { name: 'Gemini TTS', type: 'Audio Gen', generative: true },
    veo3: { name: 'Veo3', type: 'Video Gen', generative: true },
    veo3_1: { name: 'Veo3.1', type: 'Multi-Modal Video Gen', generative: true },
    veo_extend: { name: 'Veo Extend', type: 'Video Extension', generative: true },
    output: { name: 'Output', type: 'Final Asset', generative: false },
    dummy: { name: 'Dummy Space', type: 'Utility', generative: false }, // For the dummy node
    empty: { name: 'Empty Node', type: 'Generic', generative: false }, // For the empty node
};

const LOCAL_STORAGE_PROJECTS_KEY = 'letterblack-projects';
const LOCAL_STORAGE_GALLERY_KEY = 'gallery';
const LOCAL_STORAGE_SIDEBAR_COLLAPSED_KEY = 'sidebar-collapsed';
const LOCAL_STORAGE_PROPERTIES_SIDEBAR_COLLAPSED_KEY = 'properties-sidebar-collapsed';

const MAX_OUTGOING_CONNECTIONS_PER_NODE_OUTPUT = 3; // New constant for wiring limits (increased to 3)

// ─── UI Feedback Utilities ───
const UI = {
    Feedback: {
        showToast: (message: string, type: 'success' | 'error' = 'success') => {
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

// ─── AI Integration & Model Runners ───
const AI = {
    NanoBanana: {
        generateImage: async (promptText: string): Promise<GalleryAsset> => {
            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
            const response = await ai.models.generateContent({
                model: 'gemini-2.5-flash-image',
                contents: { parts: [{ text: promptText }] },
                config: { responseModalities: [Modality.IMAGE] },
            });

            for (const part of response.candidates[0].content.parts) {
                if (part.inlineData) {
                    const base64ImageBytes: string = part.inlineData.data;
                    const imageUrl = `data:image/png;base64,${base64ImageBytes}`;
                    return {
                        id: `asset-${Date.now()}`,
                        nodeId: '', // To be filled by runModel
                        nodeType: 'nanobanana',
                        thumbnail: imageUrl,
                        meta: { resolution: 'Generated' }
                    };
                }
            }
            throw new Error("No image data returned from API.");
        }
    },

    GeminiTTS: {
        generateSpeech: async (promptText: string): Promise<GalleryAsset> => {
            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
            const response = await ai.models.generateContent({
                model: "gemini-2.5-flash-preview-tts",
                contents: [{ parts: [{ text: promptText }] }],
                config: {
                    responseModalities: [Modality.AUDIO],
                    speechConfig: {
                        voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
                    },
                },
            });

            const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
            if (base64Audio) {
                const pcmData = AudioUtils.decodeBase64ToBytes(base64Audio);
                const wavBlob = AudioUtils.createWavBlob(pcmData);
                const audioUrl = URL.createObjectURL(wavBlob);
                return {
                    id: `asset-${Date.now()}`,
                    nodeId: '', // To be filled by runModel
                    nodeType: 'tts',
                    thumbnail: audioUrl,
                    meta: { type: 'Audio' }
                };
            }
            throw new Error("No audio data returned from API.");
        }
    },

    Veo: {
        _checkApiKey: async (nodeId: string, assetsContent: HTMLElement): Promise<boolean> => {
            const hasKey = await (window as any).aistudio?.hasSelectedApiKey();
            const placeholderEl = assetsContent.querySelector<HTMLElement>('#veo-controls-placeholder');
            if (!placeholderEl) return false;

            if (hasKey) {
                placeholderEl.innerHTML = `<button id="generate-btn-${nodeId}">Generate Video</button>`;
                document.getElementById(`generate-btn-${nodeId}`)?.addEventListener('click', () => {
                    assetsContent.innerHTML = `<div class="asset-grid-loading"><div class="spinner"></div><p>Generating video...<br>This may take a few minutes.</p></div>`;
                    stateManager.actions.generateAsset(nodeId);
                });
                return true;
            } else {
                placeholderEl.innerHTML = `
                    <div class="api-key-prompt">
                        <p>Veo generation requires an API key with billing enabled. <a href="https://ai.google.dev/gemini-api/docs/billing" target="_blank" rel="noopener noreferrer">Learn more</a>.</p>
                        <button id="select-api-key-btn-${nodeId}">Select API Key</button>
                    </div>
                `;
                document.getElementById(`select-api-key-btn-${nodeId}`)?.addEventListener('click', async () => {
                    await (window as any).aistudio?.openSelectKey();
                    stateManager.emit(); // Re-render to show the generate button
                });
                return false;
            }
        },

        generateVideo: async (node: NodeState, allNodes: NodeState[], allConnections: ConnectionState[]): Promise<GalleryAsset> => {
            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
            const inputConnection = allConnections.find(c => c.to === node.id);
            if (!inputConnection) throw new Error("Veo node has no input connection.");
            const inputNode = allNodes.find(n => n.id === inputConnection.from);
            if (!inputNode) throw new Error("Invalid input connection for Veo node.");

            const videoPayload: any = {
                model: 'veo-3.1-fast-generate-preview',
                config: { numberOfVideos: 1, resolution: '720p', aspectRatio: '16:9' }
            };

            if (inputNode.type === 'prompt' && inputNode.data.text) {
                videoPayload.prompt = inputNode.data.text;
            } else if (inputNode.type === 'nanobanana' && inputNode.assets.length > 0) {
                const latestAsset = inputNode.assets[inputNode.assets.length - 1];
                if (!latestAsset.thumbnail.startsWith('data:image/')) {
                    throw new Error("Input image asset is not a valid base64 image.");
                }
                const [header, base64Data] = latestAsset.thumbnail.split(',');
                const mimeType = header.match(/:(.*?);/)?.[1] || 'image/png';

                videoPayload.image = { imageBytes: base64Data, mimeType: mimeType };

                const promptConnection = allConnections.find(c => c.to === inputNode.id);
                if (promptConnection) {
                    const promptNode = allNodes.find(n => n.id === promptConnection.from && n.type === 'prompt');
                    if (promptNode && promptNode.data.text) videoPayload.prompt = promptNode.data.text;
                }
            } else {
                throw new Error("Veo node requires a connected Prompt or a NanoBanana node with a generated image.");
            }

            try {
                let operation = await ai.models.generateVideos(videoPayload);

                while (!operation.done) {
                    await new Promise(resolve => setTimeout(resolve, 10000));
                    operation = await ai.operations.getVideosOperation({ operation: operation });
                }

                const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
                if (!downloadLink) throw new Error("Video generation finished but no download link was provided.");

                const videoResponse = await fetch(`${downloadLink}&key=${process.env.API_KEY}`);
                if (!videoResponse.ok) throw new Error(`Failed to download video file. Status: ${videoResponse.status}`);

                const videoBlob = await videoResponse.blob();
                const videoUrl = URL.createObjectURL(videoBlob);
                const videoObjectForExtension = operation.response?.generatedVideos?.[0]?.video;

                return {
                    id: `asset-${Date.now()}`,
                    nodeId: node.id,
                    nodeType: node.type,
                    thumbnail: videoUrl,
                    meta: { resolution: '720p Video' },
                    sourceVideo: videoObjectForExtension
                };
            } catch (e: any) {
                if (e.message.includes('Requested entity was not found')) {
                    throw new Error("API Key is invalid or missing permissions. Please select a valid key.");
                }
                console.error("Veo API call failed:", e);
                throw new Error("Failed to generate video from the model.");
            }
        },

        generateMultiImageVideo: async (node: NodeState, allNodes: NodeState[], allConnections: ConnectionState[]): Promise<GalleryAsset> => {
            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
            const inputConnections = allConnections.filter(c => c.to === node.id);
            const inputNodes = inputConnections.map(c => allNodes.find(n => n.id === c.from)).filter(Boolean) as NodeState[];

            const promptNode = inputNodes.find(n => n.type === 'prompt');
            if (!promptNode || !promptNode.data.text) {
                throw new Error("Veo3.1 requires a connected Prompt node with text.");
            }

            const imageNodes = inputNodes.filter(n => n.type === 'nanobanana').slice(0, 3);
            if (imageNodes.length === 0) {
                throw new Error("Veo3.1 requires at least one connected NanoBanana node with a generated image.");
            }

            const referenceImagesPayload: any[] = [];
            for (const imgNode of imageNodes) {
                if (imgNode.assets.length === 0) {
                    throw new Error(`Connected NanoBanana node (${imgNode.label}) has no generated assets.`);
                }
                const latestAsset = imgNode.assets[imgNode.assets.length - 1];
                if (!latestAsset.thumbnail.startsWith('data:image/')) {
                    throw new Error(`Asset from ${imgNode.label} is not a valid base64 image.`);
                }
                const [header, base64Data] = latestAsset.thumbnail.split(',');
                const mimeType = header.match(/:(.*?);/)?.[1] || 'image/png';

                referenceImagesPayload.push({
                    image: { imageBytes: base64Data, mimeType: mimeType },
                    referenceType: VideoGenerationReferenceType.ASSET,
                });
            }

            const videoPayload: any = {
                model: 'veo-3.1-generate-preview',
                prompt: promptNode.data.text,
                config: {
                    numberOfVideos: 1,
                    referenceImages: referenceImagesPayload,
                    resolution: '720p',
                    aspectRatio: '16:9'
                }
            };

            try {
                let operation = await ai.models.generateVideos(videoPayload);

                while (!operation.done) {
                    await new Promise(resolve => setTimeout(resolve, 10000));
                    operation = await ai.operations.getVideosOperation({ operation: operation });
                }

                const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
                if (!downloadLink) throw new Error("Video generation finished but no download link was provided.");

                const videoResponse = await fetch(`${downloadLink}&key=${process.env.API_KEY}`);
                if (!videoResponse.ok) throw new Error(`Failed to download video file. Status: ${videoResponse.status}`);

                const videoBlob = await videoResponse.blob();
                const videoUrl = URL.createObjectURL(videoBlob);
                const videoObjectForExtension = operation.response?.generatedVideos?.[0]?.video;

                return {
                    id: `asset-${Date.now()}`,
                    nodeId: node.id,
                    nodeType: node.type,
                    thumbnail: videoUrl,
                    meta: { resolution: '720p Video' },
                    sourceVideo: videoObjectForExtension
                };
            } catch (e: any) {
                if (e.message.includes('Requested entity was not found')) {
                    throw new Error("API Key is invalid or missing permissions. Please select a valid key.");
                }
                console.error("Veo API call failed:", e);
                throw new Error("Failed to generate video from the model.");
            }
        },

        extendVideo: async (node: NodeState, allNodes: NodeState[], allConnections: ConnectionState[]): Promise<GalleryAsset> => {
            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
            const inputConnections = allConnections.filter(c => c.to === node.id);
            const inputNodes = inputConnections.map(c => allNodes.find(n => n.id === c.from)).filter(Boolean) as NodeState[];

            const promptNode = inputNodes.find(n => n.type === 'prompt');
            const videoNode = inputNodes.find(n => n.type === 'veo3' || n.type === 'veo3_1' || n.type === 'veo_extend');

            if (!promptNode || !promptNode.data.text) {
                throw new Error("Veo Extend requires a connected Prompt node with text.");
            }
            if (!videoNode) {
                throw new Error("Veo Extend requires a connected Veo video node as input.");
            }
            if (videoNode.assets.length === 0) {
                throw new Error(`Connected video node (${videoNode.label}) has no generated assets.`);
            }

            const sourceAsset = videoNode.assets[videoNode.assets.length - 1];
            if (!sourceAsset.sourceVideo) {
                throw new Error(`The asset from ${videoNode.label} is not extendable (missing source video data).`);
            }

            const videoPayload: any = {
                model: 'veo-3.1-generate-preview',
                prompt: promptNode.data.text,
                video: sourceAsset.sourceVideo,
                config: {
                    numberOfVideos: 1,
                    resolution: '720p',
                    aspectRatio: sourceAsset.sourceVideo.aspectRatio || '16:9', // Use same aspect ratio
                }
            };

            try {
                let operation = await ai.models.generateVideos(videoPayload);

                while (!operation.done) {
                    await new Promise(resolve => setTimeout(resolve, 10000));
                    operation = await ai.operations.getVideosOperation({ operation: operation });
                }

                const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
                if (!downloadLink) throw new Error("Video extension finished but no download link was provided.");

                const videoResponse = await fetch(`${downloadLink}&key=${process.env.API_KEY}`);
                if (!videoResponse.ok) throw new Error(`Failed to download extended video file. Status: ${videoResponse.status}`);

                const videoBlob = await videoResponse.blob();
                const videoUrl = URL.createObjectURL(videoBlob);
                const videoObjectForExtension = operation.response?.generatedVideos?.[0]?.video;

                return {
                    id: `asset-${Date.now()}`,
                    nodeId: node.id,
                    nodeType: node.type,
                    thumbnail: videoUrl,
                    meta: { resolution: '720p Extended' },
                    sourceVideo: videoObjectForExtension
                };
            } catch (e: any) {
                if (e.message.includes('Requested entity was not found')) {
                    throw new Error("API Key is invalid or missing permissions. Please select a valid key.");
                }
                console.error("Veo Extend API call failed:", e);
                throw new Error("Failed to extend video from the model.");
            }
        }
    },

    runModel: async (node: NodeState, allNodes: NodeState[], allConnections: ConnectionState[]): Promise<GalleryAsset> => {
        let newAsset: GalleryAsset;
        try {
            switch (node.type) {
                case 'nanobanana':
                    const inputConnectionNano = allConnections.find(c => c.to === node.id);
                    if (!inputConnectionNano) throw new Error("Node has no input connection.");
                    const promptNodeNano = allNodes.find(n => n.id === inputConnectionNano.from && n.type === 'prompt');
                    if (!promptNodeNano || !promptNodeNano.data.text) throw new Error("Input connection is not a valid Prompt node.");
                    newAsset = await AI.NanoBanana.generateImage(promptNodeNano.data.text);
                    break;
                case 'tts':
                    const inputConnectionTTS = allConnections.find(c => c.to === node.id);
                    if (!inputConnectionTTS) throw new Error("TTS node has no input connection.");
                    const promptNodeTTS = allNodes.find(n => n.id === inputConnectionTTS.from && n.type === 'prompt');
                    if (!promptNodeTTS || !promptNodeTTS.data.text) throw new Error("Input connection is not a valid Prompt node.");
                    newAsset = await AI.GeminiTTS.generateSpeech(promptNodeTTS.data.text);
                    break;
                case 'veo3':
                    newAsset = await AI.Veo.generateVideo(node, allNodes, allConnections);
                    break;
                case 'veo3_1':
                    newAsset = await AI.Veo.generateMultiImageVideo(node, allNodes, allConnections);
                    break;
                case 'veo_extend':
                    newAsset = await AI.Veo.extendVideo(node, allNodes, allConnections);
                    break;
                default:
                    throw new Error(`Model type '${node.type}' is not supported for generation.`);
            }
            // Add nodeId to the generated asset
            newAsset.nodeId = node.id;
            return newAsset;
        } catch (error) {
            console.error("AI Model generation failed:", error);
            throw error;
        }
    }
};

// ─── State Management ───
let projectState: ProjectState; // The currently active project
const subscribers: ((state: ProjectState) => void)[] = [];
let saveStateTimeout: number | null = null;

const getAllProjectsFromStorage = (): AllProjects => {
    try {
        const savedData = localStorage.getItem(LOCAL_STORAGE_PROJECTS_KEY);
        if (savedData) {
            const parsed = JSON.parse(savedData);
            if (parsed.projects && Array.isArray(parsed.projects)) {
                return parsed;
            }
        }
    } catch (e) {
        console.error("Failed to parse project data from localStorage:", e);
    }
    return { activeProjectId: null, projects: [] };
};

const getDefaultProjectState = (): ProjectState => ({
    id: `proj-${Date.now()}`,
    name: 'Untitled Project',
    lastOpened: Date.now(),
    nodes: [
        // Keep only one functional node (prompt) and add dummy/empty for simplicity
        { id: 'node-prompt-1', type: 'prompt', label: 'My Prompt', top: 180, left: 100, inputs: [], outputs: [], data: { text: 'A futuristic city skyline at sunset with flying cars.' }, assets: [] },
        { id: 'node-dummy-1', type: 'dummy', label: 'Dummy Space', top: 300, left: 400, inputs: [], outputs: [], data: {}, assets: [] },
        { id: 'node-empty-1', type: 'empty', label: 'Empty Node', top: 100, left: 500, inputs: [], outputs: [], data: {}, assets: [] },
    ],
    connections: [], // No default connections
    timeline: {
        tracks: [{ id: 'V1', clips: [] }]
    },
    ui: {
        selectedNodeIds: [], // Start with no selected nodes
        selectedClipId: null,
        isTimelineActive: false,
        sidebarOpen: !(localStorage.getItem(LOCAL_STORAGE_SIDEBAR_COLLAPSED_KEY) === 'true'),
        propertiesSidebarOpen: !(localStorage.getItem(LOCAL_STORAGE_PROPERTIES_SIDEBAR_COLLAPSED_KEY) === 'true'),
        timeline: { currentTime: 50 },
        editbar: { // Initialize editbar state
            activeTool: null,
            snappingEnabled: true,
            loopEnabled: false,
            trackHeightMode: 'compact',
            playbackState: 'paused',
            speedDropdownOpen: false,
            colorPanelOpen: false,
            zoomLevel: 1 // Default zoom
        }
    }
});

const loadInitialState = () => {
    let allProjectsData = getAllProjectsFromStorage();

    if (allProjectsData.projects.length === 0) {
        const newProject = getDefaultProjectState();
        allProjectsData.projects.push(newProject);
        allProjectsData.activeProjectId = newProject.id;
        localStorage.setItem(LOCAL_STORAGE_PROJECTS_KEY, JSON.stringify(allProjectsData));
    }

    const activeId = allProjectsData.activeProjectId;
    let activeProject = allProjectsData.projects.find(p => p.id === activeId);

    if (!activeProject) {
        activeProject = allProjectsData.projects[0];
        allProjectsData.activeProjectId = activeProject.id;
        localStorage.setItem(LOCAL_STORAGE_PROJECTS_KEY, JSON.stringify(allProjectsData));
    }

    // Ensure UI state is properly initialized from localStorage or defaults
    const isSidebarCollapsed = localStorage.getItem(LOCAL_STORAGE_SIDEBAR_COLLAPSED_KEY) === 'true';
    const isPropertiesSidebarCollapsed = localStorage.getItem(LOCAL_STORAGE_PROPERTIES_SIDEBAR_COLLAPSED_KEY) === 'true';

    projectState = {
        ...activeProject,
        ui: {
            ...activeProject.ui,
            sidebarOpen: !isSidebarCollapsed,
            propertiesSidebarOpen: !isPropertiesSidebarCollapsed,
            // Ensure editbar state is present if not loaded from old project save
            editbar: activeProject.ui.editbar || getDefaultProjectState().ui.editbar
        }
    };
};

const stateManager = {
    subscribe: (callback: (state: ProjectState) => void) => {
        subscribers.push(callback);
    },
    emit: () => {
        for (const callback of subscribers) {
            callback(projectState);
        }
    },
    getState: (): ProjectState => {
        return projectState;
    },
    replaceState: (newState: ProjectState) => {
        projectState = newState;
        // Don't auto-save on load, just emit
        stateManager.emit();
        // Trigger a manual save after load to update localStorage
        stateManager.setState({});
    },
    setState: (newState: Partial<ProjectState> | ((prevState: ProjectState) => Partial<ProjectState>)) => {
        const oldState = { ...projectState };
        const updates = typeof newState === 'function' ? newState(oldState) : newState;
        projectState = { ...oldState, ...updates };

        const saveStatusEl = document.querySelector<HTMLElement>('.save-status');
        const saveSpinner = document.getElementById('save-spinner');
        if (saveStatusEl && saveSpinner) {
            saveSpinner.classList.remove('hidden');
            saveStatusEl.textContent = '● Saving...';
            saveStatusEl.style.color = '#ffbd2e';
        }
        if (saveStateTimeout) clearTimeout(saveStateTimeout);
        saveStateTimeout = window.setTimeout(() => {
            const allProjectsData = getAllProjectsFromStorage();
            const projectIndex = allProjectsData.projects.findIndex(p => p.id === projectState.id);
            if (projectIndex !== -1) {
                allProjectsData.projects[projectIndex] = { ...projectState, lastOpened: Date.now() };
            } else {
                allProjectsData.projects.push({ ...projectState, lastOpened: Date.now() });
            }
            localStorage.setItem(LOCAL_STORAGE_PROJECTS_KEY, JSON.stringify(allProjectsData));

            if (saveStatusEl && saveSpinner) {
                saveSpinner.classList.add('hidden');
                saveStatusEl.textContent = '● Saved';
                saveStatusEl.style.color = '#28c940';
                saveStatusEl.title = `Last saved: ${new Date().toLocaleTimeString()}`;
            }
        }, 1500);

        stateManager.emit();
    },
    actions: {
        updateNodePosition: (nodeId: string, top: number, left: number) => {
            stateManager.setState(prevState => ({
                nodes: prevState.nodes.map(n => n.id === nodeId ? { ...n, top, left } : n)
            }));
        },
        setSelectedNodes: (nodeIds: string[]) => {
            stateManager.setState(prevState => ({ ui: { ...prevState.ui, selectedNodeIds: nodeIds, selectedClipId: null } }));
        },
        setSelectedClip: (clipId: string | null) => {
            stateManager.setState(prevState => ({ ui: { ...prevState.ui, selectedClipId: clipId, selectedNodeIds: [] } }));
        },
        addNode: (type: string, top: number, left: number) => {
            const newNode: NodeState = {
                id: `node-${Date.now()}`,
                type: type,
                label: modelRegistry[type]?.name || 'New Node',
                top,
                left,
                inputs: [],
                outputs: [],
                data: type === 'prompt' ? { text: 'New prompt...' } : {},
                assets: []
            };
            stateManager.setState(prevState => ({ nodes: [...prevState.nodes, newNode] }));
        },
        addConnection: (fromNodeId: string, toNodeId: string) => {
            // Prevent self-connections and duplicate connections
            if (fromNodeId === toNodeId) return;
            const exists = projectState.connections.some(c => c.from === fromNodeId && c.to === toNodeId);
            if (exists) {
                UI.Feedback.showToast('Connection already exists!', 'error');
                return;
            }

            // Check wiring limit for the output port
            const outgoingConnections = projectState.connections.filter(c => c.from === fromNodeId).length;
            if (outgoingConnections >= MAX_OUTGOING_CONNECTIONS_PER_NODE_OUTPUT) {
                UI.Feedback.showToast(`Output port limit reached (${MAX_OUTGOING_CONNECTIONS_PER_NODE_OUTPUT} connections)!`, 'error');
                return;
            }

            const newConnection: ConnectionState = {
                id: `conn-${Date.now()}`,
                from: fromNodeId,
                to: toNodeId,
            };
            stateManager.setState(prevState => ({ connections: [...prevState.connections, newConnection] }));
        },
        deleteSelectedNodes: () => {
            stateManager.setState(prevState => {
                const selectedIds = prevState.ui.selectedNodeIds;
                if (selectedIds.length === 0) return {};

                const newNodes = prevState.nodes.filter(n => !selectedIds.includes(n.id));
                const newConnections = prevState.connections.filter(c => !selectedIds.includes(c.from) && !selectedIds.includes(c.to));

                return { nodes: newNodes, connections: newConnections, ui: { ...prevState.ui, selectedNodeIds: [] } };
            });
        },
        addClipToTimeline: (assetId: string, nodeType: string, trackId: string = 'V1', start: number = 10) => {
            stateManager.setState(prevState => {
                const newClip: ClipState = {
                    id: `clip-${Date.now()}`,
                    assetId,
                    nodeType,
                    start,
                    duration: 140, // default width
                };
                return {
                    timeline: {
                        ...prevState.timeline,
                        tracks: prevState.timeline.tracks.map(track =>
                            track.id === trackId ? { ...track, clips: [...track.clips, newClip] } : track
                        )
                    }
                };
            });
        },
        updateClip: (clipId: string, updates: Partial<ClipState>) => {
            stateManager.setState(prevState => ({
                timeline: {
                    ...prevState.timeline,
                    tracks: prevState.timeline.tracks.map(track => ({
                        ...track,
                        clips: track.clips.map(clip => clip.id === clipId ? { ...clip, ...updates } : clip)
                    }))
                }
            }));
        },
        setTimelinePlayhead: (position: number) => {
            stateManager.setState(prevState => ({
                ui: { ...prevState.ui, timeline: { ...prevState.ui.timeline, currentTime: position } }
            }));
        },
        generateAsset: async (nodeId: string) => {
            const state = stateManager.getState();
            const node = state.nodes.find(n => n.id === nodeId);
            if (!node) return;

            try {
                const newAsset = await AI.runModel(node, state.nodes, state.connections);

                stateManager.setState(prev => ({
                    nodes: prev.nodes.map(n => n.id === nodeId ? { ...n, assets: [...n.assets, newAsset] } : n)
                }));
                UI.Feedback.showToast('Asset generated successfully!', 'success');

            } catch (error) {
                console.error(error);
                UI.Feedback.showToast((error as Error).message, 'error');
                // Re-render to remove the loading state on failure
                stateManager.setState({});
            }
        },
        addAssetToGallery: (asset: GalleryAsset) => {
            const galleryAssets: GalleryAsset[] = JSON.parse(localStorage.getItem(LOCAL_STORAGE_GALLERY_KEY) || '[]');
            if (!galleryAssets.some(a => a.id === asset.id)) {
                galleryAssets.push(asset);
                localStorage.setItem(LOCAL_STORAGE_GALLERY_KEY, JSON.stringify(galleryAssets));
                UI.Feedback.showToast(`Asset sent to Gallery!`);
            } else {
                UI.Feedback.showToast(`Asset is already in the Gallery.`);
            }
        },
        renameProject: (newName: string) => {
            stateManager.setState({ name: newName });
        },
        toggleTimeline: () => {
            stateManager.setState(prevState => ({
                ui: { ...prevState.ui, isTimelineActive: !prevState.ui.isTimelineActive }
            }));
        },
        setSidebarOpen: (isOpen: boolean) => {
            stateManager.setState(prevState => ({ ui: { ...prevState.ui, sidebarOpen: isOpen } }));
            localStorage.setItem(LOCAL_STORAGE_SIDEBAR_COLLAPSED_KEY, String(!isOpen));
        },
        setPropertiesSidebarOpen: (isOpen: boolean) => {
            stateManager.setState(prevState => ({ ui: { ...prevState.ui, propertiesSidebarOpen: isOpen } }));
            localStorage.setItem(LOCAL_STORAGE_PROPERTIES_SIDEBAR_COLLAPSED_KEY, String(!isOpen));
        },
        // --- Edit Bar Actions ---
        toggleEditbarTool: (toolName: UIState['editbar']['activeTool']) => {
            stateManager.setState(prevState => {
                const currentTool = prevState.ui.editbar.activeTool;
                let newTool: UIState['editbar']['activeTool'] = null;

                // Toggle logic: if clicking active tool, deactivate it. Else, activate new tool.
                if (currentTool !== toolName) {
                    newTool = toolName;
                }

                // Close dropdowns if switching tools or deactivating current
                let speedDropdownOpen = prevState.ui.editbar.speedDropdownOpen;
                let colorPanelOpen = prevState.ui.editbar.colorPanelOpen;
                if (toolName !== 'speed' && speedDropdownOpen) speedDropdownOpen = false;
                if (toolName !== 'color' && colorPanelOpen) colorPanelOpen = false;

                return {
                    ui: {
                        ...prevState.ui,
                        editbar: {
                            ...prevState.ui.editbar,
                            activeTool: newTool,
                            speedDropdownOpen,
                            colorPanelOpen,
                        }
                    }
                };
            });
        },
        toggleSnapping: () => {
            stateManager.setState(prevState => ({
                ui: { ...prevState.ui, editbar: { ...prevState.ui.editbar, snappingEnabled: !prevState.ui.editbar.snappingEnabled } }
            }));
        },
        toggleLoop: () => {
            stateManager.setState(prevState => ({
                ui: { ...prevState.ui, editbar: { ...prevState.ui.editbar, loopEnabled: !prevState.ui.editbar.loopEnabled } }
            }));
        },
        setPlaybackState: (state: UIState['editbar']['playbackState']) => {
            stateManager.setState(prevState => ({
                ui: { ...prevState.ui, editbar: { ...prevState.ui.editbar, playbackState: state } }
            }));
        },
        stepPlayhead: (direction: 'back' | 'forward', step: number = 10) => { // Step in pixels
            stateManager.setState(prevState => {
                const currentPos = prevState.ui.timeline.currentTime;
                const newPos = direction === 'forward' ? currentPos + step : currentPos - step;
                return {
                    ui: { ...prevState.ui, timeline: { ...prevState.ui.timeline, currentTime: Math.max(0, newPos) } }
                };
            });
        },
        toggleTrackHeightMode: () => {
            stateManager.setState(prevState => ({
                ui: { ...prevState.ui, editbar: { ...prevState.ui.editbar, trackHeightMode: prevState.ui.editbar.trackHeightMode === 'compact' ? 'expanded' : 'compact' } }
            }));
        },
        setSpeedDropdownOpen: (isOpen: boolean) => {
            stateManager.setState(prevState => ({
                ui: { ...prevState.ui, editbar: { ...prevState.ui.editbar, speedDropdownOpen: isOpen, activeTool: isOpen ? 'speed' : null } }
            }));
        },
        setColorPanelOpen: (isOpen: boolean) => {
            stateManager.setState(prevState => ({
                ui: { ...prevState.ui, editbar: { ...prevState.ui.editbar, colorPanelOpen: isOpen, activeTool: isOpen ? 'color' : null } }
            }));
        },
        zoomTimeline: (type: 'in' | 'out' | 'fit') => {
            stateManager.setState(prevState => {
                let newZoom = prevState.ui.editbar.zoomLevel;
                if (type === 'in') newZoom = Math.min(4, newZoom * 1.2);
                else if (type === 'out') newZoom = Math.max(0.25, newZoom / 1.2);
                else if (type === 'fit') newZoom = 1; // Reset to 1 for now

                return {
                    ui: { ...prevState.ui, editbar: { ...prevState.ui.editbar, zoomLevel: newZoom } }
                };
            });
        }
    }
};

// ─── Core UI Rendering & Updates ───
const updateSvgPath = (path: SVGPathElement, fromNode: NodeState, toNode: NodeState, scale: number = 1) => {
    const fromEl = document.getElementById(fromNode.id);
    const toEl = document.getElementById(toNode.id);
    if (!fromEl || !toEl) return;

    const fromRect = fromEl.getBoundingClientRect();
    const toRect = toEl.getBoundingClientRect();
    const canvasRect = document.getElementById('node-canvas')?.getBoundingClientRect();
    if (!canvasRect) return;

    // Calculate positions relative to canvas viewport (scaled)
    const startX = (fromRect.right - canvasRect.left) / scale;
    const startY = (fromRect.top + fromRect.height / 2 - canvasRect.top) / scale;
    const endX = (toRect.left - canvasRect.left) / scale;
    const endY = (toRect.top + toRect.height / 2 - canvasRect.top) / scale;

    const handleOffset = Math.max(50, Math.abs(endX - startX) * 0.4);
    const d = `M ${startX} ${startY} C ${startX + handleOffset} ${startY}, ${endX - handleOffset} ${endY}, ${endX} ${endY}`;
    path.setAttribute('d', d);
};

const renderAssetsForNode = (node: NodeState) => {
    const assetsContent = document.getElementById('generated-assets-content');
    if (!assetsContent) return;

    const assets = node.assets || [];

    if (assets.length > 0) {
        assetsContent.innerHTML = `
             <div class="asset-controls">
                 <select id="asset-filter" aria-label="Filter assets by type">
                     <option value="all">All</option>
                     <option value="images">Images</option>
                     <option value="videos">Videos</option>
                     <option value="audio">Audio</option>
                 </select>
             </div>
            <div class="asset-grid">
                ${assets.map(asset => {
            const isVideo = asset.nodeType.startsWith('veo');
            const isAudio = asset.nodeType === 'tts';
            let mediaElement = '';

            if (isVideo) {
                mediaElement = `<video src="${asset.thumbnail}" autoplay muted loop playsinline></video>`;
            } else if (isAudio) {
                mediaElement = `<audio src="${asset.thumbnail}" controls></audio>`;
            } else {
                mediaElement = `<img src="${asset.thumbnail}" alt="Generated asset thumbnail">`;
            }

            return `
                    <div class="asset-thumbnail" data-asset-id="${asset.id}" data-node-id="${asset.nodeId}" data-node-type="${asset.nodeType}" role="button" tabindex="0" aria-label="Preview asset ${asset.id}" draggable="true">
                        ${mediaElement}
                        <div class="asset-overlay">
                            <div class="asset-meta">
                                <span class="chip">${modelRegistry[asset.nodeType]?.name || asset.nodeType}</span>
                                ${asset.meta?.resolution ? `<span class="chip">${asset.meta.resolution}</span>` : ''}
                                 ${asset.meta?.type ? `<span class="chip">${asset.meta.type}</span>` : ''}
                            </div>
                        </div>
                    </div>
                    `}).join('')}
            </div>`;
    } else {
        assetsContent.innerHTML = `<div class="asset-grid-placeholder"><p>No assets generated yet.</p></div>`;
    }
};

const updatePropertiesPanel = (selectedNodes: NodeState[], allConnections: ConnectionState[]) => {
    const panelGeneral = document.getElementById('panel-general');
    const panelParameters = document.getElementById('panel-parameters');
    const panelOutput = document.getElementById('panel-output');
    const assetsContent = document.getElementById('generated-assets-content');
    if (!panelGeneral || !panelParameters || !panelOutput || !assetsContent) return;

    if (selectedNodes.length === 0) {
        panelGeneral.innerHTML = `<p class="placeholder">Select a node to see its properties.</p>`;
        panelParameters.innerHTML = `<p class="placeholder">Select a node to see its parameters.</p>`;
        panelOutput.innerHTML = `<p class="placeholder">Node output will appear here.</p>`;
        assetsContent.innerHTML = `<div class="asset-grid-placeholder"><p>Select a node to see its assets.</p></div>`;
        return;
    }

    if (selectedNodes.length > 1) {
        panelGeneral.innerHTML = `<p><strong>${selectedNodes.length} nodes selected</strong></p>`;
        panelParameters.innerHTML = `<p class="placeholder">Multi-edit not available.</p>`;
        panelOutput.innerHTML = `<p class="placeholder">Multi-edit not available.</p>`;
        assetsContent.innerHTML = `<div class="asset-grid-placeholder"><p>Select a single node to see its assets.</p></div>`;
        return;
    }

    const node = selectedNodes[0];
    const nodeType = node.type;
    const nodeModel = modelRegistry[nodeType] || { name: nodeType, generative: false };

    panelGeneral.innerHTML = `<p><strong>Type:</strong> ${nodeModel.name}</p><p><strong>ID:</strong> ${node.id}</p>`;

    let paramsHTML = '';
    if (nodeType === 'prompt') {
        paramsHTML = `<label for="prompt-text">Prompt Text:</label><textarea id="prompt-text" rows="4" style="width: 100%; margin-top: 8px;">${node.data.text || ''}</textarea>`;
    } else if (nodeType.startsWith('veo')) {
        paramsHTML = `<div id="veo-controls-placeholder"><div class="spinner"></div> Checking API Key...</div>`;
        // This needs to be async, so we render a placeholder first and update it after the check
        (async () => {
            try {
                await AI.Veo._checkApiKey(node.id, assetsContent);
            } catch (error) {
                console.error("API Key check failed:", error);
                UI.Feedback.showToast("Failed to check API key status.", "error");
                const placeholderEl = assetsContent.querySelector<HTMLElement>('#veo-controls-placeholder');
                if(placeholderEl) placeholderEl.innerHTML = `<p class="error-message">Error checking API key status.</p>`;
            }
        })();
    } else if (nodeModel.generative) {
        paramsHTML = `<p>Settings for ${nodeModel.name}...</p><button id="generate-btn-${node.id}">Generate</button>`;
    } else {
        paramsHTML = `<p class="placeholder">No parameters for this node.</p>`;
    }
    panelParameters.innerHTML = paramsHTML;

    // Attach listeners for interactive elements in the properties panel
    if (nodeType === 'prompt') {
        const promptTextArea = document.getElementById('prompt-text') as HTMLTextAreaElement;
        promptTextArea?.addEventListener('input', () => {
            const currentNode = projectState.nodes.find(n => n.id === node.id);
            if (currentNode) {
                currentNode.data.text = promptTextArea.value;
                const nodeEl = document.querySelector<HTMLElement>(`#${node.id} .node-content`);
                if (nodeEl) nodeEl.textContent = promptTextArea.value;
                stateManager.setState({}); // Trigger a save and re-render of current state
            }
        });
    } else if (nodeType !== 'veo3' && nodeType !== 'veo3_1' && nodeType !== 'veo_extend' && nodeModel.generative) {
        document.getElementById(`generate-btn-${node.id}`)?.addEventListener('click', () => {
            assetsContent.innerHTML = `<div class="asset-grid-loading"><div class="spinner"></div><p>Generating...</p></div>`;
            stateManager.actions.generateAsset(node.id);
        });
    }

    panelOutput.innerHTML = `<p class="placeholder">Node output will appear here after generation.</p>`;
    renderAssetsForNode(node);
};

const renderGenerativeSpaceElements = (state: ProjectState, scale: number) => {
    const viewport = document.getElementById('canvas-viewport');
    const connectionsEl = document.getElementById('node-connections');
    const timelinePanel = document.getElementById('timeline-panel');
    const timelineEditbar = document.getElementById('timeline-editbar');
    if (!viewport || !connectionsEl || !timelinePanel || !timelineEditbar) return;

    const existingNodeIds = Array.from(viewport.querySelectorAll<HTMLElement>('.node')).map(n => n.id);
    const stateNodeIds = state.nodes.map(n => n.id);
    const selectedNodes = state.nodes.filter(n => state.ui.selectedNodeIds.includes(n.id));

    // Remove nodes that are no longer in state
    existingNodeIds.filter(id => !stateNodeIds.includes(id)).forEach(id => {
        document.getElementById(id)?.remove();
    });

    // Add/Update nodes
    state.nodes.forEach(node => {
        let nodeEl = document.getElementById(node.id) as HTMLElement;
        if (!nodeEl) {
            nodeEl = document.createElement('div');
            nodeEl.className = 'node';
            nodeEl.id = node.id;
            nodeEl.dataset.nodeType = node.type;
            nodeEl.tabIndex = -1;
            nodeEl.setAttribute('aria-label', `${node.type} node`);
            viewport.appendChild(nodeEl);
            nodeEl.classList.add('node-pop-in');
            nodeEl.addEventListener('animationend', () => nodeEl.classList.remove('node-pop-in'));
        }
        // Set node positions based on unscaled values from state
        nodeEl.style.top = `${node.top}px`;
        nodeEl.style.left = `${node.left}px`;
        nodeEl.innerHTML = `
                <div class="node-header"><span>${node.label}</span></div>
                <div class="node-content">${node.data.text || ''}</div>
                ${node.type !== 'output' ? '<div class="node-connector output"></div>' : ''}
                ${node.type !== 'prompt' && node.type !== 'dummy' && node.type !== 'empty' ? '<div class="node-connector input"></div>' : ''}
            `;
        nodeEl.classList.toggle('selected', state.ui.selectedNodeIds.includes(node.id));
    });

    // Update connections
    connectionsEl.innerHTML = '';
    state.connections.forEach(conn => {
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.id = conn.id;
        path.classList.add('connection-flow');
        path.classList.toggle('highlighted', state.ui.selectedNodeIds.includes(conn.from) || state.ui.selectedNodeIds.includes(conn.to));
        connectionsEl.appendChild(path);
        const fromNode = state.nodes.find(n => n.id === conn.from);
        const toNode = state.nodes.find(n => n.id === conn.to);
        if (fromNode && toNode) {
            updateSvgPath(path, fromNode, toNode, scale);
        }
    });

    // Update properties panel
    updatePropertiesPanel(selectedNodes, state.connections);

    // Update timeline playhead
    const playhead = document.getElementById('timeline-playhead');
    if (playhead) playhead.style.left = `${state.ui.timeline.currentTime}px`;

    // Update timeline tracks and clips
    const timelineZoomFactor = state.ui.editbar.zoomLevel;
    const timelineTracksContainer = document.querySelector<HTMLElement>('.timeline-tracks-container');
    const timelineRuler = document.querySelector<HTMLElement>('.timeline-ruler');
    
    if (timelineTracksContainer) timelineTracksContainer.style.transform = `scaleX(${timelineZoomFactor})`;
    if (timelineRuler) timelineRuler.style.transform = `scaleX(${timelineZoomFactor})`;


    state.timeline.tracks.forEach(trackData => {
        const trackEl = document.getElementById(`timeline-track-${trackData.id}`);
        if (!trackEl) return;
        trackEl.innerHTML = ''; // Clear existing clips
        trackData.clips.forEach(clip => {
            const clipEl = document.createElement('div');
            clipEl.className = 'timeline-clip';
            clipEl.id = clip.id;
            clipEl.dataset.assetId = clip.assetId;
            clipEl.dataset.nodeType = clip.nodeType;
            clipEl.style.left = `${clip.start}px`;
            clipEl.style.width = `${clip.duration}px`;
            clipEl.textContent = `${modelRegistry[clip.nodeType]?.name || 'Clip'}`;
            clipEl.tabIndex = 0;
            clipEl.classList.toggle('selected', clip.id === state.ui.selectedClipId);

            const resizerStart = document.createElement('div');
            resizerStart.className = 'clip-resizer start';
            const resizerEnd = document.createElement('div');
            resizerEnd.className = 'clip-resizer end';
            clipEl.appendChild(resizerStart);
            clipEl.appendChild(resizerEnd);

            trackEl.appendChild(clipEl);
        });
    });

    // --- Update Edit Bar UI States ---
    const editbarState = state.ui.editbar;
    const selectedClipId = state.ui.selectedClipId;

    // Playback controls
    const playPauseBtn = document.getElementById('editbar-play-pause');
    if (playPauseBtn) {
        playPauseBtn.classList.toggle('active', editbarState.playbackState === 'playing');
        playPauseBtn.setAttribute('aria-pressed', String(editbarState.playbackState === 'playing'));
        playPauseBtn.innerHTML = editbarState.playbackState === 'playing' ? '❚❚' : '▶';
    }
    const loopBtn = document.getElementById('editbar-loop-toggle');
    if (loopBtn) {
        loopBtn.classList.toggle('active', editbarState.loopEnabled);
        loopBtn.setAttribute('aria-pressed', String(editbarState.loopEnabled));
    }

    // Editing tools (disabled if no clip selected)
    document.querySelectorAll('.editing-tools .editbar-btn, .transitions-tools .editbar-btn').forEach(btn => {
        if (selectedClipId === null) {
            btn.classList.add('disabled');
            btn.setAttribute('aria-disabled', 'true');
        } else {
            btn.classList.remove('disabled');
            btn.removeAttribute('aria-disabled');
        }
    });

    // Active tool highlighting
    document.querySelectorAll('.tool-group .editbar-btn').forEach(btn => {
        const toolName = (btn as HTMLElement).dataset.tool; // FIX: Explicitly cast to HTMLElement to ensure dataset is available
        btn.classList.toggle('active', editbarState.activeTool === toolName);
    });

    // Snapping toggle
    const snapBtn = document.getElementById('editbar-snap-toggle');
    if (snapBtn) {
        snapBtn.classList.toggle('active', editbarState.snappingEnabled);
        snapBtn.setAttribute('aria-pressed', String(editbarState.snappingEnabled));
    }

    // Track height toggle
    const trackHeightBtn = document.getElementById('editbar-track-height-toggle');
    if (trackHeightBtn) {
        trackHeightBtn.classList.toggle('active', editbarState.trackHeightMode === 'expanded');
        trackHeightBtn.setAttribute('aria-pressed', String(editbarState.trackHeightMode === 'expanded'));
    }

    // Speed Dropdown & Color Panel visibility
    const speedDropdown = document.getElementById('speed-control-dropdown');
    const colorPanel = document.getElementById('color-adjust-panel');
    if (speedDropdown) speedDropdown.classList.toggle('hidden', !editbarState.speedDropdownOpen);
    if (colorPanel) colorPanel.classList.toggle('hidden', !editbarState.colorPanelOpen);
};

const renderAppFromState = (state: ProjectState) => {
    const generativeSpaceContainer = document.querySelector<HTMLElement>('.generative-space-container');
    const projectTitle = document.getElementById('project-title');
    const mainSidebar = document.getElementById('main-sidebar');
    const propertiesSidebar = document.getElementById('properties-sidebar');
    const timelinePanel = document.getElementById('timeline-panel');
    const timelineResizer = document.getElementById('timeline-resizer');

    if (generativeSpaceContainer) {
        generativeSpaceContainer.classList.toggle('timeline-active', state.ui.isTimelineActive);
    }
    if (projectTitle) projectTitle.textContent = state.name;

    // Update sidebar collapsed state
    if (mainSidebar) mainSidebar.classList.toggle('collapsed', !state.ui.sidebarOpen);
    if (propertiesSidebar) propertiesSidebar.classList.toggle('collapsed', !state.ui.propertiesSidebarOpen);

    // Update timeline panel height based on trackHeightMode
    if (timelinePanel) {
        if (state.ui.editbar.trackHeightMode === 'expanded') {
            timelinePanel.style.height = '400px'; // Example expanded height
            if (timelineResizer) timelineResizer.style.bottom = '400px';
        } else {
            timelinePanel.style.height = '250px'; // Default compact height
            if (timelineResizer) timelineResizer.style.bottom = '250px';
        }
    }


    // Re-render Generative Space specific elements if it's the active view
    const mainLayout = document.querySelector<HTMLElement>('.main-layout');
    if (mainLayout?.classList.contains('view-generative-space')) {
        const viewport = document.getElementById('canvas-viewport');
        const currentScale = parseFloat(viewport?.style.transform.match(/scale\(([^)]+)\)/)?.[1] || '1');
        renderGenerativeSpaceElements(state, currentScale);
    }
};

// ─── Content View Renderers ───
const renderWorkspaceGrid = (projects: ProjectState[]) => {
    const gridContainer = document.getElementById('workspace-grid-container');
    if (!gridContainer) return;

    if (projects.length === 0) {
        gridContainer.innerHTML = `<div class="empty-state"><p>No matching workspaces found.</p></div>`;
        return;
    }

    projects.sort((a, b) => b.lastOpened - a.lastOpened);

    const gridContent = `
            <div class="workspace-grid">
                ${projects.map(p => {
        const lastOpened = new Date(p.lastOpened).toLocaleString();
        return `
                    <div class="workspace-card" data-workspace-id="${p.id}" role="button" tabindex="0" aria-label="Open workspace: ${p.name}">
                        <div class="card-thumbnail"></div>
                        <div class="card-content">
                            <h3 class="card-title">${p.name}</h3>
                            <p class="card-meta">Opened ${lastOpened}</p>
                        </div>
                        <div class="card-footer">
                            <span class="card-tag">
                                <svg class="icon" viewBox="0 0 24 24"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
                                Project File
                            </span>
                        </div>
                    </div>
                `}).join('')}
            </div>`;

    gridContainer.innerHTML = gridContent;

    document.querySelectorAll('.workspace-card').forEach(card => {
        card.addEventListener('click', (e) => {
            const projectId = (e.currentTarget as HTMLElement).dataset.workspaceId;
            if (projectId) loadProject(projectId);
        });
    });
};

const renderHomeContent = (mainContent: HTMLElement) => {
    const headerTitle = document.querySelector<HTMLElement>('header .title');
    if (headerTitle) headerTitle.textContent = 'LETTERBLACK_GenEdit';

    mainContent.innerHTML = `
            <div class="workspace-header">
                <div class="workspace-header-left">
                     <h1>All Workspaces</h1>
                     <div class="search-container">
                        <svg class="search-icon" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                        <input type="search" id="workspace-search" placeholder="Search workspaces...">
                     </div>
                </div>
                <button id="create-workspace-btn" class="create-btn">
                    <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                    <span>Create a New Workspace</span>
                </button>
            </div>
            <div id="workspace-grid-container"></div>`;

    const searchInput = document.getElementById('workspace-search') as HTMLInputElement;
    const allProjects = getAllProjectsFromStorage().projects;

    renderWorkspaceGrid(allProjects);

    searchInput?.addEventListener('input', () => {
        const query = searchInput.value.toLowerCase().trim();
        const filtered = allProjects.filter(p => p.name.toLowerCase().includes(query));
        renderWorkspaceGrid(filtered);
    });

    document.getElementById('create-workspace-btn')?.addEventListener('click', () => {
        const newProject = getDefaultProjectState();
        const allProjectsData = getAllProjectsFromStorage();
        allProjectsData.projects.push(newProject);
        allProjectsData.activeProjectId = newProject.id;
        localStorage.setItem(LOCAL_STORAGE_PROJECTS_KEY, JSON.stringify(allProjectsData));
        loadProject(newProject.id);
    });
};

const renderGenerativeSpace = (mainContent: HTMLElement) => {
    const headerTitle = document.querySelector<HTMLElement>('header .title');
    if (headerTitle) headerTitle.textContent = 'LETTERBLACK_GenEdit';

    mainContent.innerHTML = `
            <div class="generative-space-container">
                <div class="canvas-header">
                    <h3 id="project-title" title="Click to rename" tabindex="0">Untitled Project</h3>
                    <button id="toggle-timeline-btn" class="canvas-header-btn" title="Toggle Timeline" aria-label="Toggle Timeline Panel">
                        <svg viewBox="0 0 24 24"><path d="M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zM5 10h14M8 14h2M12 14h2"></path></svg>
                    </button>
                </div>
                <div id="node-canvas" tabindex="0">
                     <div id="canvas-hint">Right-click to add a node, or drop one from the left sidebar.</div>
                     <div id="canvas-focus-overlay"></div>
                     <div class="canvas-toolbar">
                        <button id="zoom-in-btn" title="Zoom In" aria-label="Zoom In">+</button>
                        <button id="zoom-out-btn" title="Zoom Out" aria-label="Zoom Out">-</button>
                        <button id="zoom-reset-btn" title="Reset View" aria-label="Reset View">◎</button>
                        <button id="snap-grid-btn" title="Toggle Snap Grid" aria-label="Toggle Snap Grid">⊞</button>
                    </div>
                    <div id="canvas-viewport">
                        <svg id="node-connections" width="100%" height="100%" aria-hidden="true"></svg>
                    </div>
                </div>
                <div id="minimap" aria-hidden="true">
                    <div id="minimap-nodes"></div>
                    <div id="minimap-view"></div>
                </div>
                <div id="timeline-resizer"></div>
                <div id="timeline-panel">
                    <div class="timeline-editbar" id="timeline-editbar">
                      <div class="tool-group playback-controls">
                        <button class="editbar-btn" id="editbar-play-pause" data-tool="playPause" aria-label="Play / Pause" title="Play / Pause (Space)">▶</button>
                        <button class="editbar-btn" id="editbar-step-back" data-tool="stepBack" aria-label="Step Back" title="Step Back (Left Arrow)">⏮</button>
                        <button class="editbar-btn" id="editbar-step-forward" data-tool="stepForward" aria-label="Step Forward" title="Step Forward (Right Arrow)">⏭</button>
                        <button class="editbar-btn" id="editbar-loop-toggle" data-tool="loopToggle" aria-label="Loop Playback" title="Loop Playback (L)">🔁</button>
                      </div>
                      <div class="tool-group editing-tools">
                        <button class="editbar-btn" id="editbar-cut" data-tool="cut" aria-label="Cut Clip" title="Cut Clip (C)">✂</button>
                        <button class="editbar-btn" id="editbar-duplicate" data-tool="duplicate" aria-label="Duplicate Clip" title="Duplicate Clip (D)">🔁</button>
                        <button class="editbar-btn" id="editbar-delete" data-tool="delete" aria-label="Delete Clip" title="Delete Clip (Delete)">🧹</button>
                        <button class="editbar-btn" id="editbar-trim-start" data-tool="trimStart" aria-label="Trim Clip Start" title="Trim Clip Start">📐</button>
                        <button class="editbar-btn" id="editbar-trim-end" data-tool="trimEnd" aria-label="Trim Clip End" title="Trim Clip End">📏</button>
                        <button class="editbar-btn" id="editbar-link-unlink" data-tool="linkUnlink" aria-label="Link / Unlink" title="Link / Unlink">⛓</button>
                      </div>
                      <div class="tool-group transitions-tools">
                        <button class="editbar-btn" id="editbar-crossfade" data-tool="crossfade" aria-label="Apply Crossfade" title="Apply Crossfade">⧉</button>
                        <button class="editbar-btn" id="editbar-time-remap" data-tool="timeRemap" aria-label="Time Remap" title="Time Remap">🕒</button>
                        <div class="editbar-dropdown-wrapper">
                            <button class="editbar-btn" id="editbar-speed-control" data-tool="speed" aria-label="Speed Control" title="Speed Control (Alt + S)">🐢/🚀</button>
                            <div class="editbar-dropdown hidden" id="speed-control-dropdown">
                                <button data-speed="0.25x">0.25×</button>
                                <button data-speed="0.5x">0.5×</button>
                                <button data-speed="1x">1×</button>
                                <button data-speed="2x">2×</button>
                                <button data-speed="4x">4×</button>
                            </div>
                        </div>
                        <div class="editbar-panel-wrapper">
                            <button class="editbar-btn" id="editbar-color-adjust" data-tool="color" aria-label="Color Adjust" title="Color Adjust (Alt + C)">🎨</button>
                            <div class="editbar-panel hidden" id="color-adjust-panel">
                                <p>Color Adjustment Controls</p>
                                <!-- Example controls -->
                                <label>Exposure: <input type="range" min="-10" max="10" value="0"></label>
                                <label>Contrast: <input type="range" min="0" max="2" value="1" step="0.1"></label>
                            </div>
                        </div>
                      </div>
                      <div class="tool-group view-controls">
                        <button class="editbar-btn" id="editbar-zoom-in" data-tool="zoomIn" aria-label="Zoom In Timeline" title="Zoom In Timeline (Alt + +)">🔎</button>
                        <button class="editbar-btn" id="editbar-zoom-out" data-tool="zoomOut" aria-label="Zoom Out Timeline" title="Zoom Out Timeline (Alt + -)">🔍</button>
                        <button class="editbar-btn" id="editbar-fit-to-view" data-tool="fitToView" aria-label="Fit Timeline to View" title="Fit Timeline to View (Shift + Z)">📏</button>
                        <button class="editbar-btn" id="editbar-track-height-toggle" data-tool="trackHeight" aria-label="Toggle Track Height" title="Toggle Track Height">🎚</button>
                        <button class="editbar-btn" id="editbar-snap-toggle" data-tool="snapToggle" aria-label="Toggle Snapping" title="Toggle Snapping (S)">🧭</button>
                      </div>
                    </div>
                    <div class="timeline-content">
                        <div class="timeline-preview"><div class="preview-placeholder">Preview</div></div>
                        <div class="timeline-tracks-container">
                             <div class="timeline-ruler"></div>
                             <div class="timeline-tracks"><div id="timeline-track-V1" class="track"></div></div>
                        </div>
                        <div id="timeline-playhead"></div>
                    </div>
                </div>
                <div id="prompt-console">
                     <input id="prompt-input" type="text" placeholder="Ask Anything... (Press Enter to create a Prompt Node)" aria-label="Prompt console input" />
                </div>
            </div>`;

    setupGenerativeSpaceEventHandlers();
    // Initial render from state
    stateManager.emit();
};

// FIX: Added 'elements' as a parameter to renderGallery
const renderGallery = (mainContent: HTMLElement, elements: ReturnType<typeof getUIElements>) => {
    const headerTitle = document.querySelector<HTMLElement>('header .title');
    if (headerTitle) headerTitle.textContent = 'LETTERBLACK_GenEdit';

    const galleryAssets: GalleryAsset[] = JSON.parse(localStorage.getItem(LOCAL_STORAGE_GALLERY_KEY) || '[]');

    let content;
    if (galleryAssets.length === 0) {
        content = `<div class="empty-state">
                <h1>Gallery</h1>
                <p>Your saved assets will appear here. <br>Right-click an asset in the Generative Space and select "Send to Gallery".</p>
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
                                    <h3 class="gallery-item-title">${modelRegistry[asset.nodeType]?.name || asset.nodeType} Asset</h3>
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
    // FIX: Passed 'elements' to setupGalleryInteractions
    setupGalleryInteractions(elements);
};

// ─── Live Agent Module ───
const LiveAgent = {
    // FIX: Changed type from `LiveSession` to `any` since it's not an exported type.
    liveSession: null as any | null,
    inputAudioContext: null as AudioContext | null,
    outputAudioContext: null as AudioContext | null,
    scriptProcessor: null as ScriptProcessorNode | null,
    mediaStreamSource: null as MediaStreamAudioSourceNode | null,
    nextStartTime: 0,
    sources: new Set<AudioBufferSourceNode>(),
    transcriptionEl: null as HTMLElement | null,
    statusEl: null as HTMLElement | null,
    buttonEl: null as HTMLElement | null,

    render: (mainContent: HTMLElement) => {
        const headerTitle = document.querySelector<HTMLElement>('header .title');
        if (headerTitle) headerTitle.textContent = 'LETTERBLACK_GenEdit';

        mainContent.innerHTML = `
            <div class="live-agent-container">
                <h1>Live Conversational Agent</h1>
                <div id="live-agent-visualizer">
                    ${Array(32).fill(0).map(() => `<div class="visualizer-bar"></div>`).join('')}
                </div>
                <div id="live-agent-status">Ready to connect</div>
                <button id="live-agent-button">Start Conversation</button>
                <div id="live-transcription"><p><em>Transcription will appear here...</em></p></div>
            </div>
        `;
        LiveAgent.setupListeners();
    },

    setupListeners: () => {
        LiveAgent.buttonEl = document.getElementById('live-agent-button');
        LiveAgent.statusEl = document.getElementById('live-agent-status');
        LiveAgent.transcriptionEl = document.getElementById('live-transcription');

        LiveAgent.buttonEl?.addEventListener('click', () => {
            if (LiveAgent.liveSession) {
                LiveAgent.stop();
            } else {
                LiveAgent.start();
            }
        });
    },

    start: async () => {
        if (!LiveAgent.statusEl || !LiveAgent.buttonEl || !LiveAgent.transcriptionEl) return;

        try {
            LiveAgent.statusEl.textContent = 'Requesting mic...';
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

            LiveAgent.inputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
            LiveAgent.outputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });

            const sessionPromise = ai.live.connect({
                model: 'gemini-2.5-flash-native-audio-preview-09-2025',
                callbacks: {
                    onopen: () => {
                        if (!LiveAgent.statusEl || !LiveAgent.buttonEl || !LiveAgent.inputAudioContext || !LiveAgent.outputAudioContext) return;
                        LiveAgent.statusEl.textContent = 'Connected';
                        LiveAgent.statusEl.className = 'connected';
                        LiveAgent.buttonEl.textContent = 'End Conversation';
                        LiveAgent.buttonEl.classList.add('active');
                        LiveAgent.transcriptionEl!.innerHTML = '';

                        LiveAgent.mediaStreamSource = LiveAgent.inputAudioContext.createMediaStreamSource(stream);
                        LiveAgent.scriptProcessor = LiveAgent.inputAudioContext.createScriptProcessor(4096, 1, 1);

                        LiveAgent.scriptProcessor.onaudioprocess = (audioProcessingEvent) => {
                            const inputData = audioProcessingEvent.inputBuffer.getChannelData(0);
                            const pcmBlob = AudioUtils.createPcmBlob(inputData);
                            sessionPromise.then(session => session.sendRealtimeInput({ media: pcmBlob }));
                        };

                        LiveAgent.mediaStreamSource.connect(LiveAgent.scriptProcessor);
                        LiveAgent.scriptProcessor.connect(LiveAgent.inputAudioContext.destination);
                    },
                    onmessage: async (message) => {
                        if (!LiveAgent.outputAudioContext) return;
                        const base64Audio = message.serverContent?.modelTurn?.parts[0]?.inlineData.data;
                        if (base64Audio) {
                            LiveAgent.nextStartTime = Math.max(LiveAgent.nextStartTime, LiveAgent.outputAudioContext.currentTime);
                            const audioBuffer = await AudioUtils.decodePcmAudioData(AudioUtils.decodeBase64ToBytes(base64Audio), LiveAgent.outputAudioContext, 24000, 1);
                            const source = LiveAgent.outputAudioContext.createBufferSource();
                            source.buffer = audioBuffer;
                            source.connect(LiveAgent.outputAudioContext.destination);
                            source.addEventListener('ended', () => LiveAgent.sources.delete(source));
                            source.start(LiveAgent.nextStartTime);
                            LiveAgent.nextStartTime += audioBuffer.duration;
                            LiveAgent.sources.add(source);
                        }

                        if (message.serverContent?.outputTranscription) {
                            const text = message.serverContent.outputTranscription.text;
                            LiveAgent.transcriptionEl!.innerHTML += `<span class="agent-speech">${text}</span>`;
                            LiveAgent.transcriptionEl!.scrollTop = LiveAgent.transcriptionEl!.scrollHeight;
                        }
                        if (message.serverContent?.inputTranscription) {
                            const text = message.serverContent.inputTranscription.text;
                            LiveAgent.transcriptionEl!.innerHTML += `<span class="user-speech">${text}</span>`;
                            LiveAgent.transcriptionEl!.scrollTop = LiveAgent.transcriptionEl!.scrollHeight;
                        }
                        if (message.serverContent?.turnComplete) {
                            LiveAgent.transcriptionEl!.innerHTML += '<br>';
                        }

                        if (message.serverContent?.interrupted) {
                            for (const source of LiveAgent.sources.values()) {
                                source.stop();
                                LiveAgent.sources.delete(source);
                            }
                            LiveAgent.nextStartTime = 0;
                        }
                    },
                    onerror: (e) => {
                        console.error('Live session error:', e);
                        UI.Feedback.showToast('Live session error.', 'error');
                        LiveAgent.stop();
                    },
                    onclose: () => {
                        LiveAgent.stop();
                    },
                },
                config: {
                    responseModalities: [Modality.AUDIO],
                    outputAudioTranscription: {},
                    inputAudioTranscription: {},
                    speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } } }
                }
            });

            LiveAgent.liveSession = await sessionPromise;

        } catch (error: any) {
            console.error('Failed to start live session:', error);
            let errorMessage = 'An unknown error occurred while starting the session.';

            if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
                errorMessage = 'No microphone found. Please connect a microphone and try again.';
            } else if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
                errorMessage = 'Microphone access was denied. Please enable it in your browser settings.';
            } else if (error instanceof Error && error.message) {
                errorMessage = `Could not start session: ${error.message}`;
            }

            UI.Feedback.showToast(errorMessage, 'error');
            if (LiveAgent.statusEl) {
                LiveAgent.statusEl.textContent = 'Error';
                LiveAgent.statusEl.className = 'error';
            }
        }
    },

    stop: () => {
        if (LiveAgent.liveSession) {
            LiveAgent.liveSession.close();
            LiveAgent.liveSession = null;
        }
        if (LiveAgent.scriptProcessor) {
            LiveAgent.scriptProcessor.disconnect();
            LiveAgent.scriptProcessor = null;
        }
        if (LiveAgent.mediaStreamSource) {
            LiveAgent.mediaStreamSource.disconnect();
            LiveAgent.mediaStreamSource = null;
        }
        if (LiveAgent.inputAudioContext) {
            LiveAgent.inputAudioContext.close();
            LiveAgent.inputAudioContext = null;
        }
        if (LiveAgent.outputAudioContext) {
            LiveAgent.outputAudioContext.close();
            LiveAgent.outputAudioContext = null;
        }
        for (const source of LiveAgent.sources.values()) {
            source.stop();
        }
        LiveAgent.sources.clear();
        LiveAgent.nextStartTime = 0;

        if (LiveAgent.statusEl) {
            LiveAgent.statusEl.textContent = 'Disconnected';
            LiveAgent.statusEl.className = '';
        }
        if (LiveAgent.buttonEl) {
            LiveAgent.buttonEl.textContent = 'Start Conversation';
            LiveAgent.buttonEl.classList.remove('active');
        }
    }
};

// FIX: Added 'elements' as a parameter to renderContent
const renderContent = (mainContent: HTMLElement, contentTitle: string, elements: ReturnType<typeof getUIElements>) => {
    // Clean up live session if navigating away
    if (contentTitle !== 'Live Agent' && LiveAgent.liveSession) LiveAgent.stop();

    const mainLayout = document.querySelector<HTMLElement>('.main-layout');
    if (mainLayout) {
        mainLayout.className = 'main-layout'; // Reset classes
        const viewClass = `view-${contentTitle.toLowerCase().replace(/\s+/g, '-')}`;
        mainLayout.classList.add(viewClass);
    }

    if (contentTitle === 'Home') {
        renderHomeContent(mainContent);
    } else if (contentTitle === 'Generative Space') {
        renderGenerativeSpace(mainContent);
    } else if (contentTitle === 'Gallery') {
        // FIX: Passed 'elements' to renderGallery
        renderGallery(mainContent, elements);
    } else if (contentTitle === 'Live Agent') {
        LiveAgent.render(mainContent);
    } else {
        const headerTitle = document.querySelector<HTMLElement>('header .title');
        if (headerTitle) headerTitle.textContent = 'LETTERBLACK_GenEdit';
        mainContent.innerHTML = `<h1>${contentTitle}</h1><p>Content for ${contentTitle} will appear here.</p>`;
    }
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
let _viewportScale = 1;
let _viewportPanX = 0;
let _viewportPanY = 0;
const MIN_SCALE = 0.2;
const MAX_SCALE = 2.0;

const getUIElements = () => {
    const mainContent = document.getElementById('main-content');
    const mainLayout = document.querySelector<HTMLElement>('.main-layout');
    const navItems = document.querySelectorAll<HTMLButtonElement>('.nav-item:not(.collapse-btn)');
    const sidebar = document.querySelector<HTMLElement>('.sidebar');
    const collapseBtn = document.querySelector<HTMLButtonElement>('.collapse-btn');
    const propertiesSidebar = document.getElementById('properties-sidebar');
    const collapsePropertiesBtn = document.querySelector<HTMLButtonElement>('.collapse-properties-btn');
    const sidebarResizer = document.getElementById('sidebar-resizer');
    const lightboxOverlay = document.getElementById('lightbox-overlay');
    const lightboxImage = document.getElementById('lightbox-image') as HTMLImageElement;
    const lightboxVideo = document.getElementById('lightbox-video') as HTMLVideoElement;
    const lightboxAudio = document.getElementById('lightbox-audio') as HTMLAudioElement;
    const lightboxClose = document.getElementById('lightbox-close');
    const contextMenu = document.getElementById('custom-context-menu');
    const saveProjectBtn = document.getElementById('save-project-btn');
    const loadProjectBtn = document.getElementById('load-project-btn');
    const loadProjectInput = document.getElementById('load-project-input') as HTMLInputElement;
    const focusModeBtn = document.getElementById('focus-mode-btn');

    if (!mainContent || !sidebar || !collapseBtn || !mainLayout || !propertiesSidebar || !collapsePropertiesBtn || !lightboxOverlay || !contextMenu || !sidebarResizer || !lightboxVideo || !lightboxAudio || !lightboxClose || !saveProjectBtn || !loadProjectBtn || !loadProjectInput || !focusModeBtn) {
        console.error('Core UI elements not found. App cannot initialize.');
        return null;
    }
    return {
        mainContent, mainLayout, navItems, sidebar, collapseBtn,
        propertiesSidebar, collapsePropertiesBtn, sidebarResizer,
        lightboxOverlay, lightboxImage, lightboxVideo, lightboxAudio, lightboxClose,
        contextMenu, saveProjectBtn, loadProjectBtn, loadProjectInput, focusModeBtn
    };
};

const loadProject = (projectId: string) => {
    const allProjectsData = getAllProjectsFromStorage();
    const projectToLoad = allProjectsData.projects.find(p => p.id === projectId);
    if (projectToLoad) {
        allProjectsData.activeProjectId = projectId;
        localStorage.setItem(LOCAL_STORAGE_PROJECTS_KEY, JSON.stringify(allProjectsData));
        stateManager.replaceState(projectToLoad);
        // FIX: Get elements before calling renderContent
        const elements = getUIElements();
        if (elements) {
            renderContent(elements.mainContent, 'Generative Space', elements);
        }
    } else {
        console.error(`Project with ID ${projectId} not found.`);
        alert(`Error: Could not load project.`);
    }
};

const setupNavigationListeners = (elements: ReturnType<typeof getUIElements>) => {
    if (!elements) return;
    const { navItems, mainContent, sidebar, collapseBtn } = elements;

    const handleNavClick = (e: Event) => {
        const target = e.currentTarget as HTMLElement;
        const contentTitle = target.dataset.content || 'Page';

        // If we are already in the correct view, don't re-render everything
        const currentViewClass = `view-${contentTitle.toLowerCase().replace(/\s+/g, '-')}`;
        if (elements.mainLayout.classList.contains(currentViewClass) && contentTitle !== 'Home') {
            return;
        }

        navItems.forEach(item => {
            item.classList.remove('active');
            item.removeAttribute('aria-current');
        });
        target.classList.add('active');
        target.setAttribute('aria-current', 'page');
        // FIX: Passed 'elements' to renderContent
        renderContent(mainContent, contentTitle, elements);
    };

    navItems.forEach(item => item.addEventListener('click', handleNavClick));

    collapseBtn.addEventListener('click', () => {
        stateManager.actions.setSidebarOpen(!sidebar.classList.contains('collapsed'));
    });
};

const setupPropertiesSidebarEventHandlers = (elements: ReturnType<typeof getUIElements>) => {
    if (!elements) return;
    const { propertiesSidebar, collapsePropertiesBtn, sidebarResizer, lightboxOverlay } = elements;

    collapsePropertiesBtn.addEventListener('click', () => {
        stateManager.actions.setPropertiesSidebarOpen(!propertiesSidebar.classList.contains('collapsed'));
    });

    // Property panel tab logic
    document.querySelectorAll('.properties-tab-btn').forEach(tabButton => {
        tabButton.addEventListener('click', () => {
            document.querySelectorAll('.properties-tab-btn').forEach(btn => {
                btn.classList.remove('active');
                btn.setAttribute('aria-selected', 'false');
            });
            tabButton.classList.add('active');
            tabButton.setAttribute('aria-selected', 'true');

            document.querySelectorAll('.properties-tab-panel').forEach(panel => {
                panel.classList.add('hidden');
            });
            const targetPanelId = tabButton.getAttribute('aria-controls');
            if (targetPanelId) {
                document.getElementById(targetPanelId)?.classList.remove('hidden');
            }
        });
    });

    // Generated assets section collapse
    const assetsSectionHeader = propertiesSidebar.querySelector('.assets-section .section-header');
    const generatedAssetsContent = propertiesSidebar.querySelector('#generated-assets-content');
    assetsSectionHeader?.addEventListener('click', () => {
        const isExpanded = assetsSectionHeader.getAttribute('aria-expanded') === 'true';
        assetsSectionHeader.setAttribute('aria-expanded', String(!isExpanded));
        generatedAssetsContent?.classList.toggle('hidden', isExpanded);
    });

    let isResizing = false;
    sidebarResizer.addEventListener('mousedown', (e: MouseEvent) => {
        e.preventDefault();
        isResizing = true;
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';

        const onResize = (moveEvent: MouseEvent) => {
            if (!isResizing || !propertiesSidebar) return;
            const newWidth = window.innerWidth - moveEvent.clientX;
            if (newWidth > 250 && newWidth < 600) {
                propertiesSidebar.style.width = `${newWidth}px`;
            }
        };
        const onResizeEnd = () => {
            isResizing = false;
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
            document.removeEventListener('mousemove', onResize);
            document.removeEventListener('mouseup', onResizeEnd);
        };
        document.addEventListener('mousemove', onResize);
        document.addEventListener('mouseup', onResizeEnd);
    });

    // Asset drag & drop from properties panel
    propertiesSidebar.addEventListener('dragstart', (e: DragEvent) => {
        const target = e.target as HTMLElement;
        if (target.classList.contains('asset-thumbnail')) {
            target.classList.add('dragging');
            e.dataTransfer?.setData('text/plain', target.dataset.assetId || '');
            e.dataTransfer?.setData('text/nodetype', target.dataset.nodeType || '');
        }
    });
    propertiesSidebar.addEventListener('dragend', (e: DragEvent) => {
        (e.target as HTMLElement).classList.remove('dragging');
    });

    // Asset filter (optional, not implemented in state)
    document.getElementById('asset-filter')?.addEventListener('change', (e) => {
        const filterValue = (e.target as HTMLSelectElement).value;
        // Logic to filter assets based on filterValue
        console.log("Filtering assets by:", filterValue);
        // This would require a re-render of assetsForNode with filter applied
    });
};

const setupGenerativeSpaceEventHandlers = () => {
    const promptInput = document.getElementById('prompt-input') as HTMLInputElement;
    const canvas = document.getElementById('node-canvas');
    const viewport = document.getElementById('canvas-viewport');
    const connectionsEl = document.getElementById('node-connections');
    const timelinePanel = document.getElementById('timeline-panel');
    const toggleTimelineBtn = document.getElementById('toggle-timeline-btn');
    const projectTitleEl = document.getElementById('project-title');
    const timelineEditbar = document.getElementById('timeline-editbar');

    if (!canvas || !viewport || !connectionsEl || !timelinePanel || !toggleTimelineBtn || !projectTitleEl || !promptInput || !timelineEditbar) return;

    toggleTimelineBtn.addEventListener('click', () => {
        stateManager.actions.toggleTimeline();
    });

    // --- Canvas Zoom & Pan ---
    const throttledRenderConnections = throttle(() => {
        const state = stateManager.getState();
        state.connections.forEach(conn => {
            const path = document.querySelector<SVGPathElement>(`path[id="${conn.id}"]`);
            const fromNode = state.nodes.find(n => n.id === conn.from);
            const toNode = state.nodes.find(n => n.id === conn.to);
            if (path && fromNode && toNode) {
                updateSvgPath(path, fromNode, toNode, _viewportScale);
            }
        });
    }, 33);

    const updateCanvasTransform = () => {
        viewport.style.transform = `translate3d(${_viewportPanX}px, ${_viewportPanY}px, 0) scale(${_viewportScale})`;
        throttledRenderConnections();
    };

    const zoom = (factor: number, centerX: number, centerY: number) => {
        const worldX = (centerX - _viewportPanX) / _viewportScale;
        const worldY = (centerY - _viewportPanY) / _viewportScale;
        const newScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, _viewportScale * factor));
        _viewportPanX = centerX - worldX * newScale;
        _viewportPanY = centerY - worldY * newScale;
        _viewportScale = newScale;
        updateCanvasTransform();
    };

    canvas.addEventListener('wheel', (e: WheelEvent) => {
        e.preventDefault();
        const canvasRect = canvas.getBoundingClientRect();
        const mouseX = e.clientX - canvasRect.left;
        const mouseY = e.clientY - canvasRect.top;
        const zoomFactor = e.deltaY > 0 ? 0.9 : 1.1;
        zoom(zoomFactor, mouseX, mouseY);
    });

    let isPanning = false;
    let lastPanX: number, lastPanY: number;

    canvas.addEventListener('mousedown', (e: MouseEvent) => {
        if ((e.target as HTMLElement).closest('.node')) return;
        if ((e.target as HTMLElement).closest('.canvas-toolbar')) return;
        if ((e.target as HTMLElement).closest('#timeline-panel')) return; // Don't pan if clicking timeline
        isPanning = true;
        lastPanX = e.clientX;
        lastPanY = e.clientY;
        canvas.style.cursor = 'grabbing';
    });
    document.addEventListener('mousemove', (e: MouseEvent) => {
        if (!isPanning) return;
        const dx = e.clientX - lastPanX;
        const dy = e.clientY - lastPanY;
        _viewportPanX += dx;
        _viewportPanY += dy;
        lastPanX = e.clientX;
        lastPanY = e.clientY;
        updateCanvasTransform();
    });
    document.addEventListener('mouseup', () => {
        if (isPanning) {
            isPanning = false;
            canvas.style.cursor = 'grab';
        }
    });

    document.getElementById('zoom-in-btn')?.addEventListener('click', () => zoom(1.2, canvas.clientWidth / 2, canvas.clientHeight / 2));
    document.getElementById('zoom-out-btn')?.addEventListener('click', () => zoom(0.8, canvas.clientWidth / 2, canvas.clientHeight / 2));
    document.getElementById('zoom-reset-btn')?.addEventListener('click', () => {
        _viewportScale = 1; _viewportPanX = 0; _viewportPanY = 0;
        updateCanvasTransform();
    });

    // --- Node Selection & Dragging ---
    canvas.addEventListener('click', e => {
        const targetNodeEl = (e.target as HTMLElement).closest<HTMLElement>('.node');
        if (targetNodeEl) {
            const currentSelected = stateManager.getState().ui.selectedNodeIds;
            if (e.shiftKey) {
                if (currentSelected.includes(targetNodeEl.id)) {
                    stateManager.actions.setSelectedNodes(currentSelected.filter(id => id !== targetNodeEl.id));
                } else {
                    stateManager.actions.setSelectedNodes([...currentSelected, targetNodeEl.id]);
                }
            } else {
                stateManager.actions.setSelectedNodes([targetNodeEl.id]);
            }
        } else {
            if (!(e.target as HTMLElement).closest('.timeline-clip')) { // Deselect nodes if clicking outside node or clip
                stateManager.actions.setSelectedNodes([]);
            }
        }
    });

    let activeNodeId: string | null = null;
    let startNodeUnscaledX: number, startNodeUnscaledY: number; // Storing unscaled initial node positions
    let startMouseX: number, startMouseY: number;

    const onNodeMouseMove = (e: MouseEvent) => {
        if (!activeNodeId) return;
        e.preventDefault();
        // Calculate mouse movement in scaled pixels relative to the original mouse down point
        const currentMouseX = e.clientX;
        const currentMouseY = e.clientY;

        // Calculate the change in mouse position in unscaled canvas coordinates
        const dx = (currentMouseX - startMouseX) / _viewportScale;
        const dy = (currentMouseY - startMouseY) / _viewportScale;

        const activeNodeEl = document.getElementById(activeNodeId);
        if (activeNodeEl) {
            // Apply the delta to the initial UNscaled node position and set the style
            activeNodeEl.style.left = `${startNodeUnscaledX + dx}px`;
            activeNodeEl.style.top = `${startNodeUnscaledY + dy}px`;
            throttledRenderConnections();
        }
    };

    const onNodeMouseUp = () => {
        if (activeNodeId) {
            const activeNodeEl = document.getElementById(activeNodeId);
            activeNodeEl?.classList.remove('dragging');
            if (activeNodeEl) {
                // Get the final rendered position (which is scaled)
                const finalLeftScaled = activeNodeEl.offsetLeft;
                const finalTopScaled = activeNodeEl.offsetTop;

                // Convert scaled positions back to unscaled canvas coordinates for state update
                stateManager.actions.updateNodePosition(
                    activeNodeId,
                    finalTopScaled / _viewportScale,
                    finalLeftScaled / _viewportScale
                );
            }
        }
        activeNodeId = null;
        document.removeEventListener('mousemove', onNodeMouseMove);
        document.removeEventListener('mouseup', onNodeMouseUp);
    };

    viewport.addEventListener('mousedown', (e: MouseEvent) => {
        const targetNode = (e.target as HTMLElement).closest<HTMLElement>('.node');
        if (!targetNode || (e.target as HTMLElement).classList.contains('node-connector')) return;
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

        e.stopPropagation();
        activeNodeId = targetNode.id;
        targetNode.classList.add('dragging');

        // Store initial unscaled node positions
        startNodeUnscaledX = targetNode.offsetLeft / _viewportScale;
        startNodeUnscaledY = targetNode.offsetTop / _viewportScale;
        
        startMouseX = e.clientX;
        startMouseY = e.clientY;
        document.addEventListener('mousemove', onNodeMouseMove);
        document.addEventListener('mouseup', onNodeMouseUp);
    });

    // --- Node Linking ---
    let linkPreviewPath: SVGPathElement | null = null;
    let linkingFromNodeId: string | null = null;
    viewport.addEventListener('mousedown', (e: MouseEvent) => {
        const target = e.target as HTMLElement;
        if (!target.classList.contains('node-connector') || !target.classList.contains('output')) return;

        e.stopPropagation();
        const fromNodeEl = target.closest<HTMLElement>('.node');
        if (!fromNodeEl) return;
        linkingFromNodeId = fromNodeEl.id;

        linkPreviewPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        linkPreviewPath.classList.add('link-preview');
        connectionsEl.appendChild(linkPreviewPath);

        const fromRect = fromNodeEl.getBoundingClientRect();
        const canvasRect = canvas.getBoundingClientRect();

        // Calculate startX and startY in unscaled canvas coordinates
        const startX = (fromRect.right - canvasRect.left) / _viewportScale;
        const startY = (fromRect.top + fromRect.height / 2 - canvasRect.top) / _viewportScale;

        const onLinkingMove = (moveEvent: MouseEvent) => {
            if (!linkPreviewPath) return;
            const endX = (moveEvent.clientX - canvasRect.left - _viewportPanX) / _viewportScale;
            const endY = (moveEvent.clientY - canvasRect.top - _viewportPanY) / _viewportScale;
            const handleOffset = Math.max(50, Math.abs(endX - startX) * 0.4);
            const d = `M ${startX} ${startY} C ${startX + handleOffset} ${startY}, ${endX - handleOffset} ${endY}, ${endX} ${endY}`;
            linkPreviewPath.setAttribute('d', d);
        };

        const onLinkingUp = (upEvent: MouseEvent) => {
            linkPreviewPath?.remove();
            linkPreviewPath = null;

            const toConnector = (upEvent.target as HTMLElement).closest<HTMLElement>('.node-connector.input');
            const toNodeEl = toConnector?.closest<HTMLElement>('.node');

            if (linkingFromNodeId && toNodeEl) {
                stateManager.actions.addConnection(linkingFromNodeId, toNodeEl.id);
            }

            linkingFromNodeId = null;
            document.removeEventListener('mousemove', onLinkingMove);
            document.removeEventListener('mouseup', onLinkingUp);
        };

        document.addEventListener('mousemove', onLinkingMove);
        document.addEventListener('mouseup', onLinkingUp);
    });

    // --- Node Creation via Drag & Drop ---
    canvas.addEventListener('dragover', e => e.preventDefault());
    canvas.addEventListener('drop', e => {
        e.preventDefault();
        const nodeType = e.dataTransfer?.getData('text/nodetype');
        if (nodeType) {
            const rect = canvas.getBoundingClientRect();
            // Calculate drop position in unscaled canvas coordinates
            const left = (e.clientX - rect.left - _viewportPanX) / _viewportScale;
            const top = (e.clientY - rect.top - _viewportPanY) / _viewportScale;
            stateManager.actions.addNode(nodeType, top, left);
        }
    });
    document.querySelectorAll('.node-item').forEach(item => {
        item.setAttribute('draggable', 'true');
        item.addEventListener('dragstart', (e: DragEvent) => {
            e.dataTransfer?.setData('text/nodetype', (item as HTMLElement).dataset.nodeType || '');
        });
    });

    // --- Timeline Interactions ---
    const setupTimelineInteraction = () => {
        const trackContainer = document.querySelector('.timeline-tracks');
        const ruler = document.querySelector<HTMLElement>('.timeline-ruler');
        const playhead = document.querySelector<HTMLElement>('#timeline-playhead');
        if (!trackContainer || !ruler || !playhead) return;

        trackContainer.addEventListener('dragover', (e: DragEvent) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement).classList.add('drag-over');
        });
        trackContainer.addEventListener('dragleave', (e: DragEvent) => {
            (e.currentTarget as HTMLElement).classList.remove('drag-over');
        });
        trackContainer.addEventListener('drop', (e: DragEvent) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement).classList.remove('drag-over');
            const assetId = e.dataTransfer?.getData('text/plain');
            const nodeType = e.dataTransfer?.getData('text/nodetype');
            if (assetId && nodeType) {
                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                const x = e.clientX - rect.left;
                stateManager.actions.addClipToTimeline(assetId, nodeType, 'V1', x);
            }
        });

        let activeClip = { id: '', action: 'none', startX: 0, startLeft: 0, startWidth: 0 };
        trackContainer.addEventListener('mousedown', (e: MouseEvent) => {
            const target = e.target as HTMLElement;
            const clipEl = target.closest<HTMLElement>('.timeline-clip');
            if (!clipEl) {
                stateManager.actions.setSelectedClip(null);
                return;
            };

            e.stopPropagation();
            stateManager.actions.setSelectedClip(clipEl.id);

            activeClip.id = clipEl.id;
            activeClip.startX = e.clientX;
            activeClip.startLeft = clipEl.offsetLeft;
            activeClip.startWidth = clipEl.offsetWidth;

            if (target.classList.contains('clip-resizer-start')) {
                activeClip.action = 'resize-start';
            } else if (target.classList.contains('clip-resizer-end')) {
                activeClip.action = 'resize-end';
            } else {
                activeClip.action = 'drag';
            }

            const onClipMouseMove = (moveEvent: MouseEvent) => {
                const dx = moveEvent.clientX - activeClip.startX;
                if (activeClip.action === 'drag') {
                    clipEl.style.left = `${activeClip.startLeft + dx}px`;
                } else if (activeClip.action === 'resize-end') {
                    clipEl.style.width = `${Math.max(20, activeClip.startWidth + dx)}px`;
                } else if (activeClip.action === 'resize-start') {
                    clipEl.style.left = `${activeClip.startLeft + dx}px`;
                    clipEl.style.width = `${Math.max(20, activeClip.startWidth - dx)}px`;
                }
            };
            const onClipMouseUp = () => {
                if (activeClip.action !== 'none' && activeClip.id) {
                    stateManager.actions.updateClip(activeClip.id, {
                        start: clipEl.offsetLeft,
                        duration: clipEl.offsetWidth
                    });
                }
                activeClip.id = '';
                activeClip.action = 'none';
                document.removeEventListener('mousemove', onClipMouseMove);
                document.removeEventListener('mouseup', onClipMouseUp);
            };

            document.addEventListener('mousemove', onClipMouseMove);
            document.addEventListener('mouseup', onClipMouseUp);
        });

        const dragPlayhead = (e: MouseEvent) => {
            const rulerRect = ruler.getBoundingClientRect();
            const newPos = Math.max(0, e.clientX - rulerRect.left);
            stateManager.actions.setTimelinePlayhead(newPos);
        };

        const onPlayheadMouseUp = () => {
            document.removeEventListener('mousemove', dragPlayhead);
            document.removeEventListener('mouseup', onPlayheadMouseUp);
        };

        playhead.addEventListener('mousedown', e => {
            e.preventDefault();
            document.addEventListener('mousemove', dragPlayhead);
            document.addEventListener('mouseup', onPlayheadMouseUp);
        });
        ruler.addEventListener('mousedown', e => {
            e.preventDefault();
            dragPlayhead(e);
            document.addEventListener('mousemove', dragPlayhead);
            document.addEventListener('mouseup', onPlayheadMouseUp);
        });
    };
    setupTimelineInteraction();

    // --- Edit Bar Interactions ---
    timelineEditbar.addEventListener('click', (e) => {
        const target = e.target as HTMLElement;
        const button = target.closest<HTMLButtonElement>('.editbar-btn');
        const speedOption = target.closest<HTMLButtonElement>('#speed-control-dropdown button');
        const colorAdjustBtn = document.getElementById('editbar-color-adjust');

        if (button) {
            // FIX: Ensure toolName is correctly cast to the wider union type
            const toolName = (button.dataset.tool || null) as UIState['editbar']['activeTool'];
            if (!toolName) return;

            // Handle disabled buttons first
            if (button.classList.contains('disabled')) {
                UI.Feedback.showToast('Select a clip first!', 'error');
                return;
            }

            switch (toolName) {
                // FIX: Update case names to match camelCase types in UIState
                case 'playPause':
                    const currentState = stateManager.getState().ui.editbar.playbackState;
                    stateManager.actions.setPlaybackState(currentState === 'playing' ? 'paused' : 'playing');
                    break;
                // FIX: Update case names to match camelCase types in UIState and pass correct type to toggleEditbarTool
                case 'stepBack':
                    stateManager.actions.stepPlayhead('back', 10); // 10px step for now
                    stateManager.actions.toggleEditbarTool('stepBack'); // Activate visually for a moment
                    setTimeout(() => stateManager.actions.toggleEditbarTool(null), 100);
                    break;
                // FIX: Update case names to match camelCase types in UIState and pass correct type to toggleEditbarTool
                case 'stepForward':
                    stateManager.actions.stepPlayhead('forward', 10); // 10px step for now
                    stateManager.actions.toggleEditbarTool('stepForward'); // Activate visually for a moment
                    setTimeout(() => stateManager.actions.toggleEditbarTool(null), 100);
                    break;
                // FIX: Update case names to match camelCase types in UIState
                case 'loopToggle':
                    stateManager.actions.toggleLoop();
                    break;
                // FIX: Update case names to match camelCase types in UIState
                case 'snapToggle':
                    stateManager.actions.toggleSnapping();
                    break;
                // FIX: Update case names to match camelCase types in UIState
                case 'trackHeight':
                    stateManager.actions.toggleTrackHeightMode();
                    break;
                case 'speed':
                    const isSpeedOpen = stateManager.getState().ui.editbar.speedDropdownOpen;
                    stateManager.actions.setSpeedDropdownOpen(!isSpeedOpen);
                    // Ensure color panel is closed if speed opens
                    if (!isSpeedOpen) stateManager.actions.setColorPanelOpen(false);
                    break;
                case 'color':
                    const isColorOpen = stateManager.getState().ui.editbar.colorPanelOpen;
                    stateManager.actions.setColorPanelOpen(!isColorOpen);
                    // Ensure speed dropdown is closed if color opens
                    if (!isColorOpen) stateManager.actions.setSpeedDropdownOpen(false);
                    break;
                // FIX: Update case names to match camelCase types in UIState
                case 'zoomIn':
                    stateManager.actions.zoomTimeline('in');
                    break;
                // FIX: Update case names to match camelCase types in UIState
                case 'zoomOut':
                    stateManager.actions.zoomTimeline('out');
                    break;
                // FIX: Update case names to match camelCase types in UIState
                case 'fitToView':
                    stateManager.actions.zoomTimeline('fit');
                    break;
                // Default toggle for simple active states (now explicitly listing all direct toggle tools)
                case 'cut':
                case 'duplicate':
                case 'delete':
                case 'trimStart':
                case 'trimEnd':
                case 'linkUnlink':
                case 'crossfade':
                case 'timeRemap':
                    stateManager.actions.toggleEditbarTool(toolName);
                    break;
            }
        } else if (speedOption) {
            console.log('Set speed to:', speedOption.dataset.speed);
            UI.Feedback.showToast(`Speed set to ${speedOption.dataset.speed}`);
            stateManager.actions.setSpeedDropdownOpen(false); // Close dropdown after selection
        } else if (!target.closest('#color-adjust-panel') && colorAdjustBtn && stateManager.getState().ui.editbar.colorPanelOpen) {
             // Close color panel if clicking outside it and it's open
            stateManager.actions.setColorPanelOpen(false);
        }
    });

    // Keyboard Shortcuts for Edit Bar
    document.addEventListener('keydown', (e) => {
        // Only trigger shortcuts if timeline is active and not typing in an input
        const state = stateManager.getState();
        if (!state.ui.isTimelineActive || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
            return;
        }

        switch (e.key) {
            case ' ': // Space for Play/Pause
                e.preventDefault();
                const currentState = stateManager.getState().ui.editbar.playbackState;
                stateManager.actions.setPlaybackState(currentState === 'playing' ? 'paused' : 'playing');
                break;
            case 'ArrowLeft': // Step Back
                e.preventDefault();
                stateManager.actions.stepPlayhead('back', 10);
                stateManager.actions.toggleEditbarTool('stepBack'); // Use correct type
                setTimeout(() => stateManager.actions.toggleEditbarTool(null), 100);
                break;
            case 'ArrowRight': // Step Forward
                e.preventDefault();
                stateManager.actions.stepPlayhead('forward', 10);
                stateManager.actions.toggleEditbarTool('stepForward'); // Use correct type
                setTimeout(() => stateManager.actions.toggleEditbarTool(null), 100);
                break;
            case 'l': // L for Loop Toggle
            case 'L':
                e.preventDefault();
                stateManager.actions.toggleLoop();
                break;
            case 's': // S for Snap Toggle
            case 'S':
                e.preventDefault();
                stateManager.actions.toggleSnapping();
                break;
            case 'Z': // Shift + Z for Fit to View
                if (e.shiftKey) {
                    e.preventDefault();
                    stateManager.actions.zoomTimeline('fit');
                }
                break;
            case '+': // Alt + + for Zoom In
                if (e.altKey) {
                    e.preventDefault();
                    stateManager.actions.zoomTimeline('in');
                }
                break;
            case '-': // Alt + - for Zoom Out
                if (e.altKey) {
                    e.preventDefault();
                    stateManager.actions.zoomTimeline('out');
                }
                break;
            case 'c': // Alt + C for Color Adjust Panel
                if (e.altKey) {
                    e.preventDefault();
                    const isColorOpen = stateManager.getState().ui.editbar.colorPanelOpen;
                    stateManager.actions.setColorPanelOpen(!isColorOpen);
                    if (!isColorOpen) stateManager.actions.setSpeedDropdownOpen(false); // Close other panels
                }
                break;
            case 'S': // Alt + S for Speed Control Dropdown (using S for simplicity, could be another key)
                if (e.altKey) {
                    e.preventDefault();
                    const isSpeedOpen = stateManager.getState().ui.editbar.speedDropdownOpen;
                    stateManager.actions.setSpeedDropdownOpen(!isSpeedOpen);
                    if (!isSpeedOpen) stateManager.actions.setColorPanelOpen(false); // Close other panels
                }
                break;
            case 'Delete':
            case 'Backspace':
                // Allow delete if a clip is selected, but not if in input/textarea
                if (stateManager.getState().ui.selectedClipId && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
                    // Implement delete clip logic here:
                    console.log('Delete selected clip:', stateManager.getState().ui.selectedClipId);
                    UI.Feedback.showToast(`Clip ${stateManager.getState().ui.selectedClipId} deleted! (dummy)`, 'success');
                    // For now, let's just deselect the clip
                    stateManager.actions.setSelectedClip(null);
                }
                break;
        }
    });


    // --- Project Title Rename ---
    projectTitleEl.addEventListener('click', () => {
        const currentTitle = projectTitleEl.textContent || '';
        const input = document.createElement('input');
        input.type = 'text';
        input.id = 'project-title-input';
        input.value = currentTitle;

        projectTitleEl.replaceWith(input);
        input.focus();
        input.select();

        const saveTitle = () => {
            const newTitle = input.value.trim();
            if (newTitle && newTitle !== currentTitle) {
                stateManager.actions.renameProject(newTitle);
            }
            // Re-render will replace input with h3
            stateManager.emit();
        };

        input.addEventListener('blur', saveTitle);
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') input.blur();
            if (e.key === 'Escape') {
                input.value = currentTitle; // revert
                input.blur();
            }
        });
    });

    // --- Prompt Console Input ---
    promptInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && promptInput.value.trim() !== '') {
            e.preventDefault();
            stateManager.actions.addNode('prompt', 100, 100); // Add at a default position
            promptInput.value = '';
        }
    });

    // --- Delete Key for Nodes ---
    canvas.addEventListener('keydown', e => {
        if (e.key === 'Delete' || e.key === 'Backspace') {
            e.preventDefault();
            stateManager.actions.deleteSelectedNodes();
        }
    });
};

// FIX: Added 'elements' as a parameter to setupGalleryInteractions
const setupGalleryInteractions = (elements: ReturnType<typeof getUIElements>) => {
    const galleryContainer = document.querySelector('.gallery-grid');
    if (!galleryContainer) return;

    galleryContainer.addEventListener('click', (e) => {
        const target = e.target as HTMLElement;
        const galleryItem = target.closest<HTMLElement>('.gallery-item');
        if (!galleryItem) return;

        const assetId = galleryItem.dataset.assetId;
        const nodeType = galleryItem.dataset.nodeType;

        const state = stateManager.getState();
        let asset: GalleryAsset | undefined;
        for (const node of state.nodes) {
            asset = node.assets.find(a => a.id === assetId);
            if (asset) break;
        }

        if (!asset) {
            // Check localStorage gallery directly if not found in current project's nodes
            const galleryAssets: GalleryAsset[] = JSON.parse(localStorage.getItem(LOCAL_STORAGE_GALLERY_KEY) || '[]');
            asset = galleryAssets.find(a => a.id === assetId);
        }

        if (asset) {
            if (target.dataset.action === 'view') {
                // FIX: Passed 'elements' as the third argument
                openLightbox(asset.thumbnail, asset.nodeType, elements);
            } else if (target.dataset.action === 'download') {
                // Implement download logic for the asset
                const link = document.createElement('a');
                link.href = asset.thumbnail;
                link.download = `letterblack_asset_${assetId}.${asset.nodeType.startsWith('veo') ? 'mp4' : (asset.nodeType === 'tts' ? 'wav' : 'png')}`;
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
    } else {
        lightboxImage.classList.remove('hidden');
        lightboxImage.src = src || "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 800 600'%3E%3Crect width='800' height='600' fill='%252525'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' font-family='sans-serif' font-size='30' fill='%252555'%3EAsset Preview%3C/text%3E%3C/svg%3E";
    }

    lightboxOverlay.classList.remove('hidden');
    lightboxOverlay.addEventListener('keydown', (e) => lightboxFocusTrap(e, elements));
    lightboxClose?.focus();
};

const closeLightbox = (elements: ReturnType<typeof getUIElements>) => {
    if (!elements) return;
    const { lightboxOverlay, lightboxVideo, lightboxAudio } = elements;
    lightboxOverlay.classList.add('hidden');
    lightboxOverlay.removeEventListener('keydown', (e) => lightboxFocusTrap(e, elements)); // Remove specific listener instance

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
    const { saveProjectBtn, loadProjectBtn, loadProjectInput, focusModeBtn, mainContent, lightboxOverlay, contextMenu } = elements;

    saveProjectBtn.addEventListener('click', () => {
        const state = stateManager.getState();
        const stateString = JSON.stringify(state, null, 2);
        const blob = new Blob([stateString], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${state.name.replace(/\s+/g, '_') || 'project'}.json`;
        a.click();
        URL.revokeObjectURL(url);
        UI.Feedback.showToast('Project saved to file!', 'success');
    });

    loadProjectBtn.addEventListener('click', () => {
        loadProjectInput.click();
    });

    loadProjectInput.addEventListener('change', (e) => {
        const file = (e.target as HTMLInputElement).files?.[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (event) => {
                try {
                    const newState = JSON.parse(event.target?.result as string);
                    if (newState.id && newState.nodes && newState.connections) {
                        const allProjectsData = getAllProjectsFromStorage();
                        const existingIndex = allProjectsData.projects.findIndex(p => p.id === newState.id);
                        if (existingIndex > -1) {
                            allProjectsData.projects[existingIndex] = newState;
                        } else {
                            allProjectsData.projects.push(newState);
                        }
                        allProjectsData.activeProjectId = newState.id;
                        localStorage.setItem(LOCAL_STORAGE_PROJECTS_KEY, JSON.stringify(allProjectsData));
                        stateManager.replaceState(newState);
                        // FIX: Pass elements to renderContent
                        renderContent(mainContent, 'Generative Space', elements);
                        UI.Feedback.showToast('Project loaded successfully!', 'success');

                    } else {
                        alert('Error: Invalid project file format.');
                        UI.Feedback.showToast('Invalid project file format.', 'error');
                    }
                } catch (err) {
                    console.error('Failed to load project file:', err);
                    alert('Error: Could not parse the project file.');
                    UI.Feedback.showToast('Could not parse the project file.', 'error');
                }
            };
            reader.readAsText(file);
            (e.target as HTMLInputElement).value = '';
        }
    });

    focusModeBtn.addEventListener('click', () => {
        const appContainer = document.getElementById('app-container');
        if (!appContainer) return;

        const isFocus = appContainer.classList.toggle('focus-mode');

        const icon = focusModeBtn.querySelector('svg');
        const text = focusModeBtn.querySelector('span');

        if (isFocus) {
            focusModeBtn.title = "Exit Focus Mode";
            if (text) text.textContent = 'Exit';
            if (icon) icon.innerHTML = `<path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"></path>`;
        } else {
            focusModeBtn.title = "Enter Focus Mode";
            if (text) text.textContent = 'Focus';
            if (icon) icon.innerHTML = `<path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"></path>`;
        }
    });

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

    mainContent.addEventListener('contextmenu', (e: MouseEvent) => {
        const target = e.target as HTMLElement;
        const node = target.closest<HTMLElement>('.node');
        const assetThumbnail = target.closest<HTMLElement>('.asset-thumbnail');
        const isCanvas = target.id === 'node-canvas' || target.id === 'canvas-viewport' || target.id === 'node-connections';

        if (node) {
            const nodeId = node.id;
            showContextMenu(e, `
                <button role="menuitem" class="context-menu-item" data-action="rename" data-id="${nodeId}">Rename</button>
                <button role="menuitem" class="context-menu-item" data-action="duplicate" data-id="${nodeId}">Duplicate</button>
                <div class="context-menu-separator" role="separator"></div>
                <button role="menuitem" class="context-menu-item" data-action="delete" data-id="${nodeId}">Delete Node</button>
            `);
        } else if (assetThumbnail) {
            const assetId = assetThumbnail.dataset.assetId;
            const nodeId = assetThumbnail.dataset.nodeId;
            const nodeType = assetThumbnail.dataset.nodeType;

            const currentProjectState = stateManager.getState();
            const sourceNode = currentProjectState.nodes.find(n => n.id === nodeId);
            const asset = sourceNode?.assets.find(a => a.id === assetId);

            if (asset) {
                showContextMenu(e, `
                    <button role="menuitem" class="context-menu-item" data-action="send-to-timeline" data-asset-id="${assetId}" data-node-type="${nodeType}">Send to Timeline</button>
                    <button role="menuitem" class="context-menu-item" data-action="send-to-gallery" data-asset-id="${assetId}" data-node-id="${nodeId}" data-node-type="${nodeType}">Send to Gallery</button>
                    <div class="context-menu-separator" role="separator"></div>
                    <button role="menuitem" class="context-menu-item" data-action="download" data-asset-id="${assetId}" data-node-type="${nodeType}">Download</button>
                `);
            }
        } else if (isCanvas) {
            const canvasEl = document.getElementById('node-canvas');
            if (!canvasEl) return;
            const worldX = (e.clientX - canvasEl.getBoundingClientRect().left - _viewportPanX) / _viewportScale;
            const worldY = (e.clientY - canvasEl.getBoundingClientRect().top - _viewportPanY) / _viewportScale;
            showContextMenu(e, `
                     <button role="menuitem" class="context-menu-item" data-action="add-node-prompt" data-x="${worldX}" data-y="${worldY}">Add Prompt Node</button>
                     <button role="menuitem" class="context-menu-item" data-action="add-node-nanobanana" data-x="${worldX}" data-y="${worldY}">Add NanoBanana Node</button>
                     <div class="context-menu-separator" role="separator"></div>
                     <button role="menuitem" class="context-menu-item" data-action="reset-view">Reset View</button>
                `);
        }
    });

    contextMenu.addEventListener('click', e => {
        const target = e.target as HTMLButtonElement;
        if (target.classList.contains('context-menu-item')) {
            const action = target.dataset.action;
            const assetId = target.dataset.assetId;
            const nodeId = target.dataset.nodeId;
            const nodeType = target.dataset.nodeType;
            const coordX = target.dataset.x ? Number(target.dataset.x) : 0;
            const coordY = target.dataset.y ? Number(target.dataset.y) : 0;

            if (action === 'send-to-timeline' && assetId && nodeType) {
                stateManager.actions.addClipToTimeline(assetId, nodeType);
            } else if (action === 'send-to-gallery' && assetId && nodeId && nodeType) {
                const state = stateManager.getState();
                const sourceNode = state.nodes.find(n => n.id === nodeId);
                const asset = sourceNode?.assets.find(a => a.id === assetId);
                if (asset) stateManager.actions.addAssetToGallery(asset);
                else UI.Feedback.showToast("Asset not found in current node for gallery.", "error");
            } else if (action === 'download' && assetId && nodeType) {
                const state = stateManager.getState();
                let asset: GalleryAsset | undefined;
                for (const node of state.nodes) {
                    asset = node.assets.find(a => a.id === assetId);
                    if (asset) break;
                }
                if (asset) {
                    const link = document.createElement('a');
                    link.href = asset.thumbnail;
                    link.download = `letterblack_asset_${assetId}.${nodeType.startsWith('veo') ? 'mp4' : (nodeType === 'tts' ? 'wav' : 'png')}`;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                    UI.Feedback.showToast(`Downloading asset!`);
                } else {
                    UI.Feedback.showToast("Asset not found for download.", "error");
                }
            } else if (action === 'delete' && nodeId) {
                stateManager.actions.setSelectedNodes([nodeId]); // Select node before deleting
                stateManager.actions.deleteSelectedNodes();
            } else if (action === 'add-node-prompt') {
                stateManager.actions.addNode('prompt', coordY, coordX);
            } else if (action === 'add-node-nanobanana') {
                stateManager.actions.addNode('nanobanana', coordY, coordX);
            } else if (action === 'reset-view') {
                document.getElementById('zoom-reset-btn')?.click();
            }

            hideContextMenu();
        }
    });
};

function main() {
    const elements = getUIElements();
    if (!elements) return;

    const { mainContent, sidebar, propertiesSidebar, collapseBtn, collapsePropertiesBtn } = elements;

    // Apply initial sidebar states from localStorage
    const isSidebarCollapsed = localStorage.getItem(LOCAL_STORAGE_SIDEBAR_COLLAPSED_KEY) === 'true';
    sidebar.classList.toggle('collapsed', isSidebarCollapsed);
    collapseBtn.setAttribute('aria-expanded', String(!isSidebarCollapsed));

    const isPropertiesSidebarCollapsed = localStorage.getItem(LOCAL_STORAGE_PROPERTIES_SIDEBAR_COLLAPSED_KEY) === 'true';
    propertiesSidebar.classList.toggle('collapsed', isPropertiesSidebarCollapsed);
    collapsePropertiesBtn.setAttribute('aria-expanded', String(!isPropertiesSidebarCollapsed));

    loadInitialState();
    stateManager.subscribe(renderAppFromState);

    // Setup all event listeners
    setupNavigationListeners(elements);
    setupPropertiesSidebarEventHandlers(elements);
    setupLightboxHandlers(elements);
    setupGlobalAppListeners(elements);

    // Initial content render based on active project
    const activeProject = stateManager.getState();
    if (activeProject) {
        const homeNavButton = document.querySelector<HTMLButtonElement>('.nav-item[data-content="Home"]');
        homeNavButton?.click(); // Start on Home
    } else {
        const generativeSpaceNavButton = document.querySelector<HTMLButtonElement>('.nav-item[data-content="Generative Space"]');
        generativeSpaceNavButton?.click(); // Fallback
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', main);
} else {
    main();
}