/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// FIX: The `LiveSession` type is not exported from "@google/genai". Removed it from the import.
import { GoogleGenAI, Modality } from "@google/genai";

// --- State Interfaces ---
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
    timeline: {
        currentTime: number; // in pixels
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

const modelRegistry: Record<string, { name: string, type: string, generative: boolean }> = {
    prompt: { name: 'Prompt', type: 'Input', generative: false },
    nanobanana: { name: 'NanoBanana', type: 'Image Gen', generative: true },
    tts: { name: 'Gemini TTS', type: 'Audio Gen', generative: true },
    veo3: { name: 'Veo3', type: 'Video Gen', generative: true },
    veo3_1: { name: 'Veo3.1', type: 'Multi-Modal Video Gen', generative: true },
    veo_extend: { name: 'Veo Extend', type: 'Video Extension', generative: true },
    output: { name: 'Output', type: 'Final Asset', generative: false },
};

// =================================================================
// --- STATE MANAGEMENT ---
// =================================================================
let projectState: ProjectState; // The currently active project
const subscribers: ((state: ProjectState) => void)[] = [];
let saveStateTimeout: number | null = null;

const showToast = (message: string, type: 'success' | 'error' = 'success') => {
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
};

// --- Audio Helper Functions ---
function decode(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

function encode(bytes: Uint8Array) {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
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
}


function writeString(view: DataView, offset: number, string: string) {
    for (let i = 0; i < string.length; i++) {
        view.setUint8(offset + i, string.charCodeAt(i));
    }
}

function createWavBlob(pcmData: Uint8Array): Blob {
    const sampleRate = 24000;
    const numChannels = 1;
    const bitsPerSample = 16;
    const dataSize = pcmData.length;
    const blockAlign = (numChannels * bitsPerSample) / 8;
    const byteRate = sampleRate * blockAlign;

    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);

    // RIFF chunk descriptor
    writeString(view, 0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeString(view, 8, 'WAVE');

    // "fmt " sub-chunk
    writeString(view, 12, 'fmt ');
    view.setUint32(16, 16, true); // Subchunk1Size
    view.setUint16(20, 1, true); // AudioFormat (PCM=1)
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, bitsPerSample, true);

    // "data" sub-chunk
    writeString(view, 36, 'data');
    view.setUint32(40, dataSize, true);

    // Write PCM data
    new Uint8Array(buffer, 44).set(pcmData);

    return new Blob([view], { type: 'audio/wav' });
}


const runModel = async (node: NodeState, allNodes: NodeState[], allConnections: ConnectionState[]): Promise<GalleryAsset> => {
    // Create a new client for each request to ensure the latest API key is used
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    
    if (node.type === 'nanobanana') {
        const inputConnection = allConnections.find(c => c.to === node.id);
        if (!inputConnection) throw new Error("Node has no input connection.");
        const promptNode = allNodes.find(n => n.id === inputConnection.from && n.type === 'prompt');
        if (!promptNode || !promptNode.data.text) throw new Error("Input connection is not a valid Prompt node.");
        const promptText = promptNode.data.text;
        
        try {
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
                        nodeId: node.id,
                        nodeType: node.type,
                        thumbnail: imageUrl,
                        meta: { resolution: 'Generated' }
                    };
                }
            }
            throw new Error("No image data returned from API.");
        } catch (e) {
            console.error("Gemini API call failed:", e);
            throw new Error("Failed to generate image from the model.");
        }

    } else if (node.type === 'tts') {
        const inputConnection = allConnections.find(c => c.to === node.id);
        if (!inputConnection) throw new Error("TTS node has no input connection.");
        const promptNode = allNodes.find(n => n.id === inputConnection.from && n.type === 'prompt');
        if (!promptNode || !promptNode.data.text) throw new Error("Input connection is not a valid Prompt node.");
        const promptText = promptNode.data.text;

        try {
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
                const pcmData = decode(base64Audio);
                const wavBlob = createWavBlob(pcmData);
                const audioUrl = URL.createObjectURL(wavBlob);
                
                return {
                    id: `asset-${Date.now()}`,
                    nodeId: node.id,
                    nodeType: node.type,
                    thumbnail: audioUrl,
                    meta: { type: 'Audio' }
                };
            }
            throw new Error("No audio data returned from API.");

        } catch (e) {
             console.error("Gemini TTS API call failed:", e);
            throw new Error("Failed to generate audio from the model.");
        }
    } else if (node.type === 'veo3') {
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
    } else if (node.type === 'veo3_1') {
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
                referenceType: 'ASSET',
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
    } else if (node.type === 'veo_extend') {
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
            aspectRatio: '16:9',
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

    } else {
        throw new Error(`Model type '${node.type}' is not supported for generation.`);
    }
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
            localStorage.setItem('letterblack-projects', JSON.stringify(allProjectsData));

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
            if (exists) return;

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
                
                return { nodes: newNodes, connections: newConnections, ui: {...prevState.ui, selectedNodeIds: []} };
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
                const newAsset = await runModel(node, state.nodes, state.connections);
                
                stateManager.setState(prev => ({
                    nodes: prev.nodes.map(n => n.id === nodeId ? {...n, assets: [...n.assets, newAsset]} : n)
                }));
                showToast('Asset generated successfully!', 'success');
    
            } catch (error) {
                console.error(error);
                showToast((error as Error).message, 'error');
                // Re-render to remove the loading state on failure
                stateManager.setState({}); 
            }
        },
        addAssetToGallery: (assetId: string) => {
            const state = stateManager.getState();
            let assetToAdd: GalleryAsset | null = null;
            for (const node of state.nodes) {
                const foundAsset = node.assets.find(a => a.id === assetId);
                if (foundAsset) {
                    assetToAdd = foundAsset;
                    break;
                }
            }
            if (assetToAdd) {
                const galleryAssets: GalleryAsset[] = JSON.parse(localStorage.getItem('gallery') || '[]');
                if (!galleryAssets.some(a => a.id === assetToAdd!.id)) {
                    galleryAssets.push(assetToAdd);
                    localStorage.setItem('gallery', JSON.stringify(galleryAssets));
                    showToast(`Asset sent to Gallery!`);
                } else {
                    showToast(`Asset is already in the Gallery.`);
                }
            } else {
                 console.error(`Asset with ID ${assetId} not found in any node.`);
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
    }
};

const getAllProjectsFromStorage = (): AllProjects => {
    try {
        const savedData = localStorage.getItem('letterblack-projects');
        if (savedData) {
            const parsed = JSON.parse(savedData);
            // Basic validation
            if (parsed.projects && Array.isArray(parsed.projects)) {
                return parsed;
            }
        }
    } catch (e) {
        console.error("Failed to parse project data from localStorage:", e);
    }
    // Return a default empty structure if anything fails
    return { activeProjectId: null, projects: [] };
};

const getDefaultProjectState = (): ProjectState => ({
    id: `proj-${Date.now()}`,
    name: 'Untitled Project',
    lastOpened: Date.now(),
    nodes: [
        { id: 'node-prompt-1', type: 'prompt', label: 'Prompt', top: 180, left: 10, inputs: [], outputs: ['node-nanobanana-1'], data: { text: 'A neon hologram of a cat driving...' }, assets: [] },
        { id: 'node-nanobanana-1', type: 'nanobanana', label: 'Image Generation', top: 105, left: 335, inputs: ['node-prompt-1'], outputs: ['node-veo3-1'], data: {}, assets: [] },
        { id: 'node-veo3-1', type: 'veo3', label: 'Video Generation', top: 255, left: 685, inputs: ['node-nanobanana-1'], outputs: ['node-output-1'], data: {}, assets: [] },
        { id: 'node-output-1', type: 'output', label: 'Final Asset', top: 180, left: 1035, inputs: ['node-veo3-1'], outputs:[], data: {}, assets: [] },
    ],
    connections: [
        { id: 'conn-1', from: 'node-prompt-1', to: 'node-nanobanana-1' },
        { id: 'conn-2', from: 'node-nanobanana-1', to: 'node-veo3-1' },
        { id: 'conn-3', from: 'node-veo3-1', to: 'node-output-1' },
    ],
    timeline: {
        tracks: [{ id: 'V1', clips: [] }]
    },
    ui: {
        selectedNodeIds: [],
        selectedClipId: null,
        isTimelineActive: false,
        timeline: { currentTime: 50 }
    }
});

const loadInitialState = () => {
    let allProjectsData = getAllProjectsFromStorage();

    if (allProjectsData.projects.length === 0) {
        const newProject = getDefaultProjectState();
        allProjectsData.projects.push(newProject);
        allProjectsData.activeProjectId = newProject.id;
        localStorage.setItem('letterblack-projects', JSON.stringify(allProjectsData));
    }

    const activeId = allProjectsData.activeProjectId;
    let activeProject = allProjectsData.projects.find(p => p.id === activeId);

    if (!activeProject) {
        activeProject = allProjectsData.projects[0];
        allProjectsData.activeProjectId = activeProject.id;
        localStorage.setItem('letterblack-projects', JSON.stringify(allProjectsData));
    }

    projectState = activeProject;
};

function main() {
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

    // --- Live Agent State ---
    // FIX: Changed type from `LiveSession` to `any` since it's not an exported type.
    let liveSession: any | null = null;
    let inputAudioContext: AudioContext | null = null;
    let outputAudioContext: AudioContext | null = null;
    let scriptProcessor: ScriptProcessorNode | null = null;
    let mediaStreamSource: MediaStreamAudioSourceNode | null = null;
    let nextStartTime = 0;
    const sources = new Set<AudioBufferSourceNode>();


    if (!mainContent || !sidebar || !collapseBtn || !mainLayout || !propertiesSidebar || !collapsePropertiesBtn || !lightboxOverlay || !contextMenu || !sidebarResizer || !lightboxVideo || !lightboxAudio) {
        console.error('Core UI elements not found. App cannot initialize.');
        return;
    }
    
    const setView = (contentTitle: string) => {
        // Clean up live session if navigating away
        if (liveSession) stopLiveSession();

        mainLayout.className = 'main-layout'; // Reset classes
        const viewClass = `view-${contentTitle.toLowerCase().replace(/\s+/g, '-')}`;
        mainLayout.classList.add(viewClass);
        renderContent(contentTitle);
    }
    
    const loadProject = (projectId: string) => {
        const allProjectsData = getAllProjectsFromStorage();
        const projectToLoad = allProjectsData.projects.find(p => p.id === projectId);
        if (projectToLoad) {
            allProjectsData.activeProjectId = projectId;
            localStorage.setItem('letterblack-projects', JSON.stringify(allProjectsData));
            stateManager.replaceState(projectToLoad);
            setView('Generative Space');
        } else {
            console.error(`Project with ID ${projectId} not found.`);
            alert(`Error: Could not load project.`);
        }
    };

    const handleWorkspaceClick = (e: MouseEvent) => {
        const card = (e.currentTarget as HTMLElement).closest<HTMLElement>('.workspace-card');
        const projectId = card?.dataset.workspaceId;
        if (projectId) {
            loadProject(projectId);
        }
    };

    const renderWorkspaceGrid = (projects: ProjectState[]) => {
        const gridContainer = document.getElementById('workspace-grid-container');
        if (!gridContainer) return;

        if (projects.length === 0) {
            gridContainer.innerHTML = `<div class="empty-state"><p>No matching workspaces found.</p></div>`;
            return;
        }
        
        // Sort projects by last opened date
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
            card.addEventListener('click', handleWorkspaceClick);
        });
    };

    const renderHomeContent = () => {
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
            localStorage.setItem('letterblack-projects', JSON.stringify(allProjectsData));
            loadProject(newProject.id);
        });
    };
    
    const renderGenerativeSpace = () => {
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
                    <div class="timeline-toolbar"><button>Cut</button><button>Crossfade</button><button>Time Remap</button><button>Speed</button><button>Color</button></div>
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
        
        setupGenerativeSpaceListeners();
        // Initial render from state
        stateManager.emit();
    };

    const renderGallery = () => {
        const headerTitle = document.querySelector<HTMLElement>('header .title');
        if (headerTitle) headerTitle.textContent = 'LETTERBLACK_GenEdit';

        const galleryAssets: GalleryAsset[] = JSON.parse(localStorage.getItem('gallery') || '[]');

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
    }

    const renderLiveAgent = () => {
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
        setupLiveAgentListeners();
    };

    const setupLiveAgentListeners = () => {
        const button = document.getElementById('live-agent-button');
        button?.addEventListener('click', () => {
            if (liveSession) {
                stopLiveSession();
            } else {
                startLiveSession();
            }
        });
    };

    const startLiveSession = async () => {
        const statusEl = document.getElementById('live-agent-status');
        const buttonEl = document.getElementById('live-agent-button');
        const transcriptionEl = document.getElementById('live-transcription');

        if (!statusEl || !buttonEl || !transcriptionEl) return;

        try {
            statusEl.textContent = 'Requesting mic...';
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            
            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
            
            inputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
            outputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
            
            const sessionPromise = ai.live.connect({
                model: 'gemini-2.5-flash-native-audio-preview-09-2025',
                callbacks: {
                    onopen: () => {
                        statusEl.textContent = 'Connected';
                        statusEl.className = 'connected';
                        buttonEl.textContent = 'End Conversation';
                        buttonEl.classList.add('active');
                        transcriptionEl.innerHTML = '';

                        mediaStreamSource = inputAudioContext!.createMediaStreamSource(stream);
                        scriptProcessor = inputAudioContext!.createScriptProcessor(4096, 1, 1);
                        
                        scriptProcessor.onaudioprocess = (audioProcessingEvent) => {
                            const inputData = audioProcessingEvent.inputBuffer.getChannelData(0);
                            const pcmBlob = {
                                data: encode(new Uint8Array(new Int16Array(inputData.map(x => x * 32768)).buffer)),
                                mimeType: 'audio/pcm;rate=16000',
                            };
                            sessionPromise.then(session => session.sendRealtimeInput({ media: pcmBlob }));
                        };
                        
                        mediaStreamSource.connect(scriptProcessor);
                        scriptProcessor.connect(inputAudioContext!.destination);
                    },
                    onmessage: async (message) => {
                        const base64Audio = message.serverContent?.modelTurn?.parts[0]?.inlineData.data;
                        if (base64Audio) {
                            nextStartTime = Math.max(nextStartTime, outputAudioContext!.currentTime);
                            const audioBuffer = await decodeAudioData(decode(base64Audio), outputAudioContext!, 24000, 1);
                            const source = outputAudioContext!.createBufferSource();
                            source.buffer = audioBuffer;
                            source.connect(outputAudioContext!.destination);
                            source.addEventListener('ended', () => sources.delete(source));
                            source.start(nextStartTime);
                            nextStartTime += audioBuffer.duration;
                            sources.add(source);
                        }
                        
                        if (message.serverContent?.outputTranscription) {
                            const text = message.serverContent.outputTranscription.text;
                             transcriptionEl.innerHTML += `<span class="agent-speech">${text}</span>`;
                             transcriptionEl.scrollTop = transcriptionEl.scrollHeight;
                        }
                        if (message.serverContent?.inputTranscription) {
                            const text = message.serverContent.inputTranscription.text;
                            transcriptionEl.innerHTML += `<span class="user-speech">${text}</span>`;
                            transcriptionEl.scrollTop = transcriptionEl.scrollHeight;
                        }
                        if(message.serverContent?.turnComplete) {
                            transcriptionEl.innerHTML += '<br>';
                        }

                        if (message.serverContent?.interrupted) {
                            for (const source of sources.values()) {
                                source.stop();
                                sources.delete(source);
                            }
                            nextStartTime = 0;
                        }
                    },
                    onerror: (e) => {
                        console.error('Live session error:', e);
                        showToast('Live session error.', 'error');
                        stopLiveSession();
                    },
                    onclose: () => {
                        stopLiveSession();
                    },
                },
                config: {
                    responseModalities: [Modality.AUDIO],
                    outputAudioTranscription: {},
                    inputAudioTranscription: {},
                    speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } } }
                }
            });

            liveSession = await sessionPromise;
            
        } catch (error: any) {
            console.error('Failed to start live session:', error);
            let errorMessage = 'An unknown error occurred while starting the session.';
            
            // Check for specific error names from the MediaDevices API
            if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
                errorMessage = 'No microphone found. Please connect a microphone and try again.';
            } else if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
                errorMessage = 'Microphone access was denied. Please enable it in your browser settings.';
            } else if (error instanceof Error && error.message) {
                // For other errors, use their message if available
                errorMessage = `Could not start session: ${error.message}`;
            }

            showToast(errorMessage, 'error');
            if (statusEl) { // Check if statusEl is not null
                statusEl.textContent = 'Error';
                statusEl.className = 'error';
            }
        }
    };
    
    const stopLiveSession = () => {
        if (liveSession) {
            liveSession.close();
            liveSession = null;
        }
        if (scriptProcessor) {
            scriptProcessor.disconnect();
            scriptProcessor = null;
        }
        if (mediaStreamSource) {
            mediaStreamSource.disconnect();
            mediaStreamSource = null;
        }
        if (inputAudioContext) {
            inputAudioContext.close();
            inputAudioContext = null;
        }
        if (outputAudioContext) {
            outputAudioContext.close();
            outputAudioContext = null;
        }
        for (const source of sources.values()) {
            source.stop();
        }
        sources.clear();
        nextStartTime = 0;

        const statusEl = document.getElementById('live-agent-status');
        const buttonEl = document.getElementById('live-agent-button');
        if (statusEl) {
            statusEl.textContent = 'Disconnected';
            statusEl.className = '';
        }
        if (buttonEl) {
            buttonEl.textContent = 'Start Conversation';
            buttonEl.classList.remove('active');
        }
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
            document.querySelectorAll('.asset-thumbnail').forEach(thumb => {
                const mediaEl = thumb.querySelector('img, video, audio') as HTMLImageElement | HTMLVideoElement | HTMLAudioElement;
                if (!mediaEl) return;
                const src = mediaEl.src;
                const nodeType = (thumb as HTMLElement).dataset.nodeType || '';
                thumb.addEventListener('dblclick', () => openLightbox(src, nodeType));
                thumb.addEventListener('keydown', (e) => {
                    if ((e as KeyboardEvent).key === 'Enter') openLightbox(src, nodeType);
                });
            });
        } else {
             assetsContent.innerHTML = `<div class="asset-grid-placeholder"><p>No assets generated yet.</p></div>`;
        }
    }
    
    const updatePropertiesPanel = (nodes: NodeState[]) => {
        const panelGeneral = document.getElementById('panel-general');
        const panelParameters = document.getElementById('panel-parameters');
        const panelOutput = document.getElementById('panel-output');
        const assetsContent = document.getElementById('generated-assets-content');
        if (!panelGeneral || !panelParameters || !panelOutput || !assetsContent) return;

        if (nodes.length === 0) {
            panelGeneral.innerHTML = `<p class="placeholder">Select a node to see its properties.</p>`;
            panelParameters.innerHTML = `<p class="placeholder">Select a node to see its parameters.</p>`;
            panelOutput.innerHTML = `<p class="placeholder">Node output will appear here.</p>`;
            assetsContent.innerHTML = `<div class="asset-grid-placeholder"><p>Select a node to see its assets.</p></div>`;
            return;
        }

        if (nodes.length > 1) {
            panelGeneral.innerHTML = `<p><strong>${nodes.length} nodes selected</strong></p>`;
            panelParameters.innerHTML = `<p class="placeholder">Multi-edit not available.</p>`;
            panelOutput.innerHTML = `<p class="placeholder">Multi-edit not available.</p>`;
            assetsContent.innerHTML = `<div class="asset-grid-placeholder"><p>Select a single node to see its assets.</p></div>`;
            return;
        }

        const node = nodes[0];
        const nodeType = node.type;
        const nodeModel = modelRegistry[nodeType] || { name: nodeType, generative: false };
        
        panelGeneral.innerHTML = `<p><strong>Type:</strong> ${nodeModel.name}</p><p><strong>ID:</strong> ${node.id}</p>`;
        
        let paramsHTML = '';
        if (nodeType === 'prompt') {
            paramsHTML = `<label for="prompt-text">Prompt Text:</label><textarea id="prompt-text" rows="4" style="width: 100%; margin-top: 8px;">${node.data.text || ''}</textarea>`;
        } else if (nodeType === 'veo3' || nodeType === 'veo3_1' || nodeType === 'veo_extend') {
            paramsHTML = `<div id="veo-controls-placeholder"><div class="spinner"></div> Checking API Key...</div>`;
            
            // This needs to be async, so we render a placeholder first and update it after the check
            (async () => {
                const hasKey = await (window as any).aistudio?.hasSelectedApiKey();
                const placeholderEl = document.getElementById('veo-controls-placeholder');
                if (!placeholderEl) return; 

                if (hasKey) {
                    placeholderEl.innerHTML = `<button id="generate-btn">Generate Video</button>`;
                    document.getElementById('generate-btn')?.addEventListener('click', () => {
                        assetsContent.innerHTML = `<div class="asset-grid-loading"><div class="spinner"></div><p>Generating video...<br>This may take a few minutes.</p></div>`;
                        stateManager.actions.generateAsset(node.id);
                    });
                } else {
                    placeholderEl.innerHTML = `
                        <div class="api-key-prompt">
                            <p>Veo generation requires an API key with billing enabled. <a href="https://ai.google.dev/gemini-api/docs/billing" target="_blank" rel="noopener noreferrer">Learn more</a>.</p>
                            <button id="select-api-key-btn">Select API Key</button>
                        </div>
                    `;
                    document.getElementById('select-api-key-btn')?.addEventListener('click', async () => {
                        await (window as any).aistudio?.openSelectKey();
                        stateManager.emit(); // Re-render to show the generate button
                    });
                }
            })();
        } else if (nodeModel.generative) {
            paramsHTML = `<p>Settings for ${nodeModel.name}...</p><button id="generate-btn">Generate</button>`;
        } else {
             paramsHTML = `<p class="placeholder">No parameters for this node.</p>`;
        }
        panelParameters.innerHTML = paramsHTML;
        
        if (nodeType === 'prompt') {
            const promptTextArea = document.getElementById('prompt-text') as HTMLTextAreaElement;
            promptTextArea.addEventListener('input', () => {
                const currentNode = projectState.nodes.find(n => n.id === node.id);
                if(currentNode) {
                    currentNode.data.text = promptTextArea.value;
                    const nodeEl = document.querySelector<HTMLElement>(`#${node.id} .node-content`);
                    if(nodeEl) nodeEl.textContent = promptTextArea.value;
                    stateManager.setState({});
                }
            });
        } else if (nodeType !== 'veo3' && nodeType !== 'veo3_1' && nodeType !== 'veo_extend' && nodeModel.generative) { // Veo buttons are handled async
            document.getElementById('generate-btn')?.addEventListener('click', () => {
                assetsContent.innerHTML = `<div class="asset-grid-loading"><div class="spinner"></div><p>Generating...</p></div>`;
                stateManager.actions.generateAsset(node.id);
            });
        }

        panelOutput.innerHTML = `<p class="placeholder">Node output will appear here after generation.</p>`;
        renderAssetsForNode(node);
    };

    const updateSvgPath = (path: SVGPathElement, fromNode: NodeState, toNode: NodeState) => {
        const fromEl = document.getElementById(fromNode.id);
        const toEl = document.getElementById(toNode.id);
        if(!fromEl || !toEl) return;
        
        const startConnector = fromEl.querySelector<HTMLElement>('.node-connector.output');
        const endConnector = toEl.querySelector<HTMLElement>('.node-connector.input');
        if(!startConnector || !endConnector) return;

        const startX = fromNode.left + fromEl.offsetWidth;
        const startY = fromNode.top + fromEl.offsetHeight / 2;
        const endX = toNode.left;
        const endY = toNode.top + toEl.offsetHeight / 2;
        
        const handleOffset = Math.max(50, Math.abs(endX - startX) * 0.4);
        const d = `M ${startX} ${startY} C ${startX + handleOffset} ${startY}, ${endX - handleOffset} ${endY}, ${endX} ${endY}`;
        path.setAttribute('d', d);
    };
    
    const throttle = (func: (...args: any[]) => void, limit: number) => {
        let inThrottle: boolean;
        return function(this: any, ...args: any[]) {
            const context = this;
            if (!inThrottle) {
                func.apply(context, args);
                inThrottle = true;
                setTimeout(() => inThrottle = false, limit);
            }
        }
    };

    const setupGenerativeSpaceListeners = () => {
        const promptInput = document.getElementById('prompt-input') as HTMLInputElement;
        const canvas = document.getElementById('node-canvas');
        const viewport = document.getElementById('canvas-viewport');
        const connectionsEl = document.getElementById('node-connections');
        const timelinePanel = document.getElementById('timeline-panel');
        const toggleTimelineBtn = document.getElementById('toggle-timeline-btn');
        const projectTitleEl = document.getElementById('project-title');
        
        if (!canvas || !viewport || !connectionsEl || !timelinePanel || !toggleTimelineBtn) return;

        toggleTimelineBtn.addEventListener('click', () => {
            stateManager.actions.toggleTimeline();
        });

        let scale = 1;
        let panX = 0;
        let panY = 0;
        const MIN_SCALE = 0.2;
        const MAX_SCALE = 2.0;
        
        const throttledRenderConnections = throttle(() => {
            const state = stateManager.getState();
            state.connections.forEach(conn => {
                const path = document.querySelector<SVGPathElement>(`path[id="${conn.id}"]`);
                const fromNode = state.nodes.find(n => n.id === conn.from);
                const toNode = state.nodes.find(n => n.id === conn.to);
                if(path && fromNode && toNode) {
                    updateSvgPath(path, fromNode, toNode);
                }
            });
        }, 33);

        const updateCanvasTransform = () => {
            if (!viewport) return;
            viewport.style.transform = `translate3d(${panX}px, ${panY}px, 0) scale(${scale})`;
            throttledRenderConnections();
        };

        const zoom = (factor: number, centerX: number, centerY: number) => {
            const worldX = (centerX - panX) / scale;
            const worldY = (centerY - panY) / scale;
            const newScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale * factor));
            panX = centerX - worldX * newScale;
            panY = centerY - worldY * newScale;
            scale = newScale;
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
            isPanning = true;
            lastPanX = e.clientX;
            lastPanY = e.clientY;
            canvas.style.cursor = 'grabbing';
        });
        document.addEventListener('mousemove', (e: MouseEvent) => {
            if (!isPanning) return;
            const dx = e.clientX - lastPanX;
            const dy = e.clientY - lastPanY;
            panX += dx;
            panY += dy;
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
            scale = 1; panX = 0; panY = 0;
            updateCanvasTransform();
        });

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
                if (!(e.target as HTMLElement).closest('.timeline-clip')) {
                    stateManager.actions.setSelectedNodes([]);
                }
            }
        });
        
        canvas.addEventListener('dragover', e => e.preventDefault());
        canvas.addEventListener('drop', e => {
            e.preventDefault();
            const nodeType = e.dataTransfer?.getData('text/nodetype');
            if (nodeType) {
                const rect = canvas.getBoundingClientRect();
                const left = (e.clientX - rect.left - panX) / scale;
                const top = (e.clientY - rect.top - panY) / scale;
                stateManager.actions.addNode(nodeType, top, left);
            }
        });
        document.querySelectorAll('.node-item').forEach(item => {
            item.setAttribute('draggable', 'true');
            item.addEventListener('dragstart', (e: DragEvent) => {
                e.dataTransfer?.setData('text/nodetype', (item as HTMLElement).dataset.nodeType || '');
            });
        });
        
        let activeNodeId: string | null = null;
        let startNodeX: number, startNodeY: number, startMouseX: number, startMouseY: number;
        
        const onMouseMove = (e: MouseEvent) => {
            if (!activeNodeId) return;
            e.preventDefault();
            const dx = (e.clientX - startMouseX) / scale;
            const dy = (e.clientY - startMouseY) / scale;
            
            const activeNodeEl = document.getElementById(activeNodeId);
            if(activeNodeEl) {
                activeNodeEl.style.left = `${startNodeX + dx}px`;
                activeNodeEl.style.top = `${startNodeY + dy}px`;
                throttledRenderConnections();
            }
        };

        const onMouseUp = () => {
            if (activeNodeId) {
                const activeNodeEl = document.getElementById(activeNodeId);
                activeNodeEl?.classList.remove('dragging');
                if (activeNodeEl) {
                    stateManager.actions.updateNodePosition(activeNodeId, activeNodeEl.offsetTop, activeNodeEl.offsetLeft);
                }
            }
            activeNodeId = null;
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
        };

        viewport.addEventListener('mousedown', (e: MouseEvent) => {
            const targetNode = (e.target as HTMLElement).closest<HTMLElement>('.node');
            if (!targetNode || (e.target as HTMLElement).classList.contains('node-connector')) return;
            if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

            e.stopPropagation();
            activeNodeId = targetNode.id;
            targetNode.classList.add('dragging');
            startNodeX = targetNode.offsetLeft;
            startNodeY = targetNode.offsetTop;
            startMouseX = e.clientX;
            startMouseY = e.clientY;
            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
        });
        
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

            const startX = fromNodeEl.offsetLeft + fromNodeEl.offsetWidth;
            const startY = fromNodeEl.offsetTop + fromNodeEl.offsetHeight / 2;

            const onLinkingMove = (moveEvent: MouseEvent) => {
                if (!linkPreviewPath) return;
                const canvasRect = canvas.getBoundingClientRect();
                const endX = (moveEvent.clientX - canvasRect.left - panX) / scale;
                const endY = (moveEvent.clientY - canvasRect.top - panY) / scale;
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

        const setupTimelineListeners = () => {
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

        if (timelinePanel) setupTimelineListeners();
        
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

        const showContextMenu = (e: MouseEvent, items: string) => {
            e.preventDefault();
            contextMenu.innerHTML = items;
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
                showContextMenu(e, `
                    <button role="menuitem" class="context-menu-item" data-action="send-to-timeline" data-id="${assetId}">Send to Timeline</button>
                    <button role="menuitem" class="context-menu-item" data-action="send-to-gallery" data-id="${assetId}">Send to Gallery</button>
                    <div class="context-menu-separator" role="separator"></div>
                    <button role="menuitem" class="context-menu-item" data-action="download" data-id="${assetId}">Download</button>
                `);
            } else if (isCanvas) {
                 const worldX = (e.clientX - canvas.getBoundingClientRect().left - panX) / scale;
                 const worldY = (e.clientY - canvas.getBoundingClientRect().top - panY) / scale;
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
                const id = target.dataset.id;
                
                if (action === 'send-to-timeline' && id) {
                    const assetEl = document.querySelector<HTMLElement>(`.asset-thumbnail[data-asset-id="${id}"]`);
                    if (assetEl) stateManager.actions.addClipToTimeline(id, assetEl.dataset.nodeType || '');
                } else if (action === 'send-to-gallery' && id) {
                    stateManager.actions.addAssetToGallery(id);
                } else if (action === 'delete' && id) {
                    stateManager.actions.setSelectedNodes([id]); // Select node before deleting
                    stateManager.actions.deleteSelectedNodes();
                } else if (action === 'add-node-prompt') {
                    stateManager.actions.addNode('prompt', Number(target.dataset.y), Number(target.dataset.x));
                } else if (action === 'add-node-nanobanana') {
                    stateManager.actions.addNode('nanobanana', Number(target.dataset.y), Number(target.dataset.x));
                } else if (action === 'reset-view') {
                    document.getElementById('zoom-reset-btn')?.click();
                }

                hideContextMenu();
            }
        });
        
        projectTitleEl?.addEventListener('click', () => {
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

        promptInput?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && promptInput.value.trim() !== '') {
                e.preventDefault();
                stateManager.actions.addNode('prompt', 100, 100);
                promptInput.value = '';
            }
        });

        canvas.addEventListener('keydown', e => {
            if(e.key === 'Delete' || e.key === 'Backspace') {
                e.preventDefault();
                stateManager.actions.deleteSelectedNodes();
            }
        });
    };

    const renderAppFromState = (state: ProjectState) => {
        const viewport = document.getElementById('canvas-viewport');
        const connectionsEl = document.getElementById('node-connections');
        const generativeSpaceContainer = document.querySelector<HTMLElement>('.generative-space-container');

        if (generativeSpaceContainer) {
            generativeSpaceContainer.classList.toggle('timeline-active', state.ui.isTimelineActive);
        }

        if (!viewport || !connectionsEl) return;
        
        const projectTitle = document.getElementById('project-title');
        if (projectTitle) projectTitle.textContent = state.name;
        
        const existingNodeIds = Array.from(viewport.querySelectorAll<HTMLElement>('.node')).map(n => n.id);
        const stateNodeIds = state.nodes.map(n => n.id);
        const selectedNodes = state.nodes.filter(n => state.ui.selectedNodeIds.includes(n.id));
        
        existingNodeIds.filter(id => !stateNodeIds.includes(id)).forEach(id => {
            document.getElementById(id)?.remove();
        });

        state.nodes.forEach(node => {
            let nodeEl = document.getElementById(node.id) as HTMLElement;
            if (!nodeEl) {
                nodeEl = document.createElement('div');
                nodeEl.className = 'node';
                nodeEl.id = node.id;
                nodeEl.dataset.nodeType = node.type;
                nodeEl.tabIndex = -1; // Not individually tabbable
                nodeEl.setAttribute('aria-label', `${node.type} node`);
                viewport.appendChild(nodeEl);
                // Animation for new nodes
                nodeEl.classList.add('node-pop-in');
                nodeEl.addEventListener('animationend', () => nodeEl.classList.remove('node-pop-in'));
            }
            nodeEl.style.top = `${node.top}px`;
            nodeEl.style.left = `${node.left}px`;
            nodeEl.innerHTML = `
                <div class="node-header"><span>${node.label}</span></div>
                <div class="node-content">${node.data.text || ''}</div>
                ${node.type !== 'output' ? '<div class="node-connector output"></div>' : ''}
                ${node.type !== 'prompt' ? '<div class="node-connector input"></div>' : ''}
            `;
            nodeEl.classList.toggle('selected', state.ui.selectedNodeIds.includes(node.id));
        });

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
                updateSvgPath(path, fromNode, toNode);
            }
        });
        
        updatePropertiesPanel(selectedNodes);
        
        const playhead = document.getElementById('timeline-playhead');
        if (playhead) playhead.style.left = `${state.ui.timeline.currentTime}px`;

        state.timeline.tracks.forEach(trackData => {
            const trackEl = document.getElementById(`timeline-track-${trackData.id}`);
            if(!trackEl) return;
            trackEl.innerHTML = '';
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
    };

    const renderContent = (contentTitle: string) => {
        if (contentTitle === 'Home') {
            renderHomeContent();
        } else if (contentTitle === 'Generative Space') {
            renderGenerativeSpace();
        } else if (contentTitle === 'Gallery') {
            renderGallery();
        } else if (contentTitle === 'Live Agent') {
            renderLiveAgent();
        } else {
            const headerTitle = document.querySelector<HTMLElement>('header .title');
            if (headerTitle) headerTitle.textContent = 'LETTERBLACK_GenEdit';
            mainContent.innerHTML = `<h1>${contentTitle}</h1><p>Content for ${contentTitle} will appear here.</p>`;
        }
    }

    const handleNavClick = (e: Event) => {
        const target = e.currentTarget as HTMLElement;
        const contentTitle = target.dataset.content || 'Page';
        
        // If we are already in the correct view, don't re-render everything
        const currentViewClass = `view-${contentTitle.toLowerCase().replace(/\s+/g, '-')}`;
        if(mainLayout.classList.contains(currentViewClass) && contentTitle !== 'Home') {
            return;
        }

        navItems.forEach(item => {
            item.classList.remove('active');
            item.removeAttribute('aria-current');
        });
        target.classList.add('active');
        target.setAttribute('aria-current', 'page');
        setView(contentTitle);
    };
    
    let previouslyFocusedElement: HTMLElement | null;
    const lightboxFocusTrap = (e: KeyboardEvent) => {
        if (!lightboxOverlay) return;
        const focusableElements = Array.from(lightboxOverlay.querySelectorAll<HTMLElement>(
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
    const openLightbox = (src: string, nodeType: string) => {
        if (!lightboxOverlay || !lightboxImage || !lightboxVideo || !lightboxAudio) return;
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
        lightboxOverlay.addEventListener('keydown', lightboxFocusTrap);
        lightboxClose?.focus();
    };
    const closeLightbox = () => {
        if (!lightboxOverlay || !lightboxVideo || !lightboxAudio) return;
        lightboxOverlay.classList.add('hidden');
        lightboxOverlay.removeEventListener('keydown', lightboxFocusTrap);
        
        if (!lightboxVideo.paused) lightboxVideo.pause();
        if (!lightboxAudio.paused) lightboxAudio.pause();
        
        lightboxVideo.src = ''; // Release resource
        lightboxAudio.src = '';

        previouslyFocusedElement?.focus();
    };


    navItems.forEach(item => item.addEventListener('click', handleNavClick));

    const setSidebarCollapsed = (isCollapsed: boolean) => {
        if (!sidebar || !collapseBtn) return;
        sidebar.classList.toggle('collapsed', isCollapsed);
        collapseBtn.setAttribute('aria-expanded', String(!isCollapsed));
        localStorage.setItem('sidebar-collapsed', String(isCollapsed));
    };
    collapseBtn.addEventListener('click', () => {
        if (!sidebar) return;
        setSidebarCollapsed(!sidebar.classList.contains('collapsed'));
    });
    if (localStorage.getItem('sidebar-collapsed') === 'true') {
        setSidebarCollapsed(true);
    }
    
    const setPropertiesCollapsed = (isCollapsed: boolean) => {
         if (!propertiesSidebar || !collapsePropertiesBtn) return;
         propertiesSidebar.classList.toggle('collapsed', isCollapsed);
         collapsePropertiesBtn.setAttribute('aria-expanded', String(!isCollapsed));
         localStorage.setItem('properties-sidebar-collapsed', String(isCollapsed));
    };
    collapsePropertiesBtn.addEventListener('click', () => {
        if (!propertiesSidebar) return;
        setPropertiesCollapsed(!propertiesSidebar.classList.contains('collapsed'));
    });
    if (localStorage.getItem('properties-sidebar-collapsed') === 'true') {
        setPropertiesCollapsed(true);
    }
    
    let isResizing = false;
    sidebarResizer.addEventListener('mousedown', (e: MouseEvent) => {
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

    lightboxClose?.addEventListener('click', closeLightbox);
    lightboxOverlay?.addEventListener('click', (e) => {
        if (e.target === lightboxOverlay) closeLightbox();
    });
    
    saveProjectBtn?.addEventListener('click', () => {
        const state = stateManager.getState();
        const stateString = JSON.stringify(state, null, 2);
        const blob = new Blob([stateString], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${state.name.replace(/\s+/g, '_') || 'project'}.json`;
        a.click();
        URL.revokeObjectURL(url);
    });

    loadProjectBtn?.addEventListener('click', () => {
        loadProjectInput?.click();
    });

    loadProjectInput?.addEventListener('change', (e) => {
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
                        localStorage.setItem('letterblack-projects', JSON.stringify(allProjectsData));
                        stateManager.replaceState(newState);
                        setView('Generative Space');

                    } else {
                        alert('Error: Invalid project file format.');
                    }
                } catch (err) {
                    console.error('Failed to load project file:', err);
                    alert('Error: Could not parse the project file.');
                }
            };
            reader.readAsText(file);
            (e.target as HTMLInputElement).value = '';
        }
    });

    focusModeBtn?.addEventListener('click', () => {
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
            if (!lightboxOverlay?.classList.contains('hidden')) closeLightbox();
            if (!contextMenu?.classList.contains('hidden')) contextMenu?.classList.add('hidden');
        }
    });

    loadInitialState();
    stateManager.subscribe(renderAppFromState);

    // Load the active project view on startup
    const activeProject = stateManager.getState();
    if(activeProject) {
        // Decide whether to start on Home or Generative Space.
        // Let's start on Home to show the project management aspect.
        const homeNavButton = document.querySelector<HTMLButtonElement>('.nav-item[data-content="Home"]');
        homeNavButton?.click();
    } else {
         // Fallback if no active project is found (should not happen with new logic)
        const generativeSpaceNavButton = document.querySelector<HTMLButtonElement>('.nav-item[data-content="Generative Space"]');
        generativeSpaceNavButton?.click();
    }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', main);
} else {
  main();
}