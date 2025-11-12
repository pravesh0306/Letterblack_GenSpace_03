import { eventBus } from './eventBus';
import { stateManager } from './stateManager';

export const AICore = {
  async generateImage(prompt: string, settings: any) {
    eventBus.emit('generationStarted', { model: 'NanoBanana' });
    const res = await fetch('/api/nanobanana', {
      method: 'POST',
      body: JSON.stringify({ prompt, settings }),
      headers: { 'Content-Type': 'application/json' }
    });
    const data = await res.json();
    eventBus.emit('generationFinished', data);
    return data;
  },

  async generateVideo(config: any) {
    eventBus.emit('generationStarted', { model: 'Veo3' });
    const res = await fetch('/api/veo3', {
      method: 'POST',
      body: JSON.stringify(config),
      headers: { 'Content-Type': 'application/json' }
    });
    const data = await res.json();
    eventBus.emit('generationFinished', data);
    return data;
  },

  // Placeholder for CLI Encryption Bridge
  async encryptKey(key: string): Promise<string> {
    console.log('Simulating key encryption...');
    // In a real scenario, this would call a local CLI tool via IPC or REST
    // For now, just return a base64 encoded string as a placeholder
    return btoa(key); // Simple base64 encode as a mock encryption
  },

  async decryptKey(encryptedKey: string): Promise<string> {
    console.log('Simulating key decryption...');
    // In a real scenario, this would call a local CLI tool via IPC or REST
    // For now, just return a base64 decoded string as a placeholder
    try {
      return atob(encryptedKey); // Simple base64 decode as a mock decryption
    } catch (error) {
      console.error('Decryption failed:', error);
      throw new Error('Failed to decrypt key. Invalid format or CLI bridge error.');
    }
  }
};