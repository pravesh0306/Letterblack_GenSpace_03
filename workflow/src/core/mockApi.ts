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
