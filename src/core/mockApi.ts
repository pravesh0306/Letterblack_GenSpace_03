import { eventBus } from './eventBus';
import { stateManager } from './stateManager';
import { GalleryAsset } from './stateManager';

const MOCK_API_LATENCY = 1000; // 1 second delay

export async function mockGenerateImage(prompt: string, settings: any): Promise<GalleryAsset> {
  eventBus.emit('generationStarted', { model: 'NanoBanana' });

  return new Promise((resolve) => {
    setTimeout(() => {
      const mockAsset: GalleryAsset = {
        id: `asset-${Date.now()}`,
        name: `Generated Image: ${prompt.substring(0, 20)}...`,
        nodeId: 'mock-node', // Placeholder
        nodeType: 'Prompt', // Placeholder
        thumbnail: `https://picsum.photos/seed/${Date.now()}/200/200`, // Random image thumbnail
        type: 'image',
        meta: {
          prompt: prompt,
          model: 'NanoBanana',
          ...settings,
        },
      };

      stateManager.actions.addAsset(mockAsset);
      eventBus.emit('generationFinished', mockAsset);
      resolve(mockAsset);
    }, MOCK_API_LATENCY);
  });
}

export async function mockGenerateVideo(data: any): Promise<GalleryAsset> {
  eventBus.emit('generationStarted', { model: 'Veo3' });

  return new Promise((resolve) => {
    setTimeout(() => {
      const mockAsset: GalleryAsset = {
        id: `asset-${Date.now()}`,
        name: `Generated Video: ${data.prompt?.substring(0, 20) || 'Untitled'}...`,
        nodeId: 'mock-node', // Placeholder
        nodeType: 'Prompt', // Placeholder
        thumbnail: `https://picsum.photos/seed/${Date.now() + 1}/200/200`, // Another random image thumbnail
        type: 'video',
        meta: {
          prompt: data.prompt,
          model: 'Veo3',
          ...data,
        },
      };

      stateManager.actions.addAsset(mockAsset);
      eventBus.emit('generationFinished', mockAsset);
      resolve(mockAsset);
    }, MOCK_API_LATENCY);
  });
}

export async function mockGenerateVideoFromImage(imageAssetId: string, prompt: string): Promise<GalleryAsset> {
  eventBus.emit('generationStarted', { model: 'Veo3', prompt });

  return new Promise((resolve) => {
    setTimeout(() => {
      const seed = Date.now();
      const mockAsset: GalleryAsset = {
        id: `asset-${seed}`,
        name: `Generated Video from Image${prompt ? ': ' + prompt.substring(0, 20) : ''}...`,
        nodeId: 'mock-node',
        nodeType: 'VideoGen',
        thumbnail: `https://picsum.photos/seed/${seed + 2}/200/200`,
        type: 'video',
        meta: {
          sourceImageAssetId: imageAssetId,
          prompt,
          model: 'Veo3',
        },
        originalMimeType: 'video/mp4',
      };

      stateManager.actions.addAsset(mockAsset);
      eventBus.emit('generationFinished', mockAsset);
      resolve(mockAsset);
    }, MOCK_API_LATENCY);
  });
}
