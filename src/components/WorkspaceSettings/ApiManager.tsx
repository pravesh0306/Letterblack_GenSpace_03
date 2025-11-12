import React, { useState, useEffect } from 'react';
import { stateManager } from '../../core/stateManager';
import { AICore } from '../../core/apiHandler'; // Import AICore for encryption/decryption

const ApiManager: React.FC = () => {
  const [apiKeys, setApiKeys] = useState(stateManager.getUIState().apiKeys);
  const [useEncryptedStorage, setUseEncryptedStorage] = useState(stateManager.getUIState().useEncryptedStorage);
  const [decryptedKeys, setDecryptedKeys] = useState({ nanoBanana: '', veo3: '', custom: '' });
  const [validationStatus, setValidationStatus] = useState({
    nanoBanana: 'idle', // 'idle', 'valid', 'invalid', 'checking'
    veo3: 'idle',
    custom: 'idle',
  });

  useEffect(() => {
    const unsubscribe = stateManager.subscribe((uiState) => {
      setApiKeys(uiState.apiKeys);
      setUseEncryptedStorage(uiState.useEncryptedStorage);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    // Decrypt keys when useEncryptedStorage is true and keys are present
    if (useEncryptedStorage) {
      const decryptAllKeys = async () => {
        const newDecryptedKeys = { nanoBanana: '', veo3: '', custom: '' };
        if (apiKeys.nanoBanana) {
          try {
            newDecryptedKeys.nanoBanana = await AICore.decryptKey(apiKeys.nanoBanana);
          } catch (e) {
            console.error("Failed to decrypt NanoBanana key:", e);
            newDecryptedKeys.nanoBanana = 'DECRYPTION_ERROR';
          }
        }
        if (apiKeys.veo3) {
          try {
            newDecryptedKeys.veo3 = await AICore.decryptKey(apiKeys.veo3);
          } catch (e) {
            console.error("Failed to decrypt Veo3 key:", e);
            newDecryptedKeys.veo3 = 'DECRYPTION_ERROR';
          }
        }
        if (apiKeys.custom) {
          try {
            newDecryptedKeys.custom = await AICore.decryptKey(apiKeys.custom);
          } catch (e) {
            console.error("Failed to decrypt Custom key:", e);
            newDecryptedKeys.custom = 'DECRYPTION_ERROR';
          }
        }
        setDecryptedKeys(newDecryptedKeys);
      };
      decryptAllKeys();
    } else {
      setDecryptedKeys({ nanoBanana: '', veo3: '', custom: '' });
    }
  }, [useEncryptedStorage, apiKeys]);

  const handleKeyChange = async (keyType: 'nanoBanana' | 'veo3' | 'custom', value: string) => {
    setValidationStatus(prev => ({ ...prev, [keyType]: 'idle' })); // Reset validation status on change
    if (useEncryptedStorage) {
      try {
        const encryptedValue = await AICore.encryptKey(value);
        stateManager.actions.setApiKey(keyType, encryptedValue);
      } catch (e) {
        console.error(`Failed to encrypt ${keyType} key:`, e);
        // Optionally, show an error to the user
      }
    } else {
      stateManager.actions.setApiKey(keyType, value);
    }
  };

  const handleToggleEncryptedStorage = () => {
    stateManager.actions.toggleUseEncryptedStorage();
    // When toggling, re-encrypt/decrypt all keys
    const reprocessKeys = async () => {
      const currentKeys = stateManager.getUIState().apiKeys;
      for (const keyType of ['nanoBanana', 'veo3', 'custom'] as const) {
        const currentValue = currentKeys[keyType];
        if (currentValue) {
          if (!useEncryptedStorage) { // If switching to encrypted
            try {
              const encryptedValue = await AICore.encryptKey(currentValue);
              stateManager.actions.setApiKey(keyType, encryptedValue);
            } catch (e) {
              console.error(`Failed to encrypt ${keyType} key during toggle:`, e);
            }
          } else { // If switching to unencrypted
            try {
              const decryptedValue = await AICore.decryptKey(currentValue);
              stateManager.actions.setApiKey(keyType, decryptedValue);
            } catch (e) {
              console.error(`Failed to decrypt ${keyType} key during toggle:`, e);
            }
          }
        }
      }
    };
    reprocessKeys();
  };

  const validateKey = async (keyType: 'nanoBanana' | 'veo3' | 'custom', key: string) => {
    if (!key) {
      setValidationStatus(prev => ({ ...prev, [keyType]: 'invalid' }));
      return;
    }
    setValidationStatus(prev => ({ ...prev, [keyType]: 'checking' }));
    // Simulate API call for validation
    await new Promise(resolve => setTimeout(resolve, 1000)); // Simulate network delay
    const isValid = key.length > 10 && key.startsWith('sk-'); // Simple mock validation
    setValidationStatus(prev => ({ ...prev, [keyType]: isValid ? 'valid' : 'invalid' }));
  };

  const getKeyDisplayValue = (keyType: 'nanoBanana' | 'veo3' | 'custom') => {
    if (useEncryptedStorage) {
      return decryptedKeys[keyType];
    }
    return apiKeys[keyType];
  };

  const getValidationClass = (keyType: 'nanoBanana' | 'veo3' | 'custom') => {
    const status = validationStatus[keyType];
    if (status === 'valid') return 'border-green-500';
    if (status === 'invalid') return 'border-red-500';
    if (status === 'checking') return 'border-yellow-500';
    return '';
  };

  return (
    <div className="api-manager p-4 space-y-4">
      <h3 className="text-lg font-semibold mb-4">API Configuration</h3>

      <div className="flex items-center justify-between">
        <label htmlFor="encrypted-storage-toggle" className="text-sm font-medium text-gray-300">
          Use Encrypted Storage (CLI Bridge)
        </label>
        <input
          type="checkbox"
          id="encrypted-storage-toggle"
          checked={useEncryptedStorage}
          onChange={handleToggleEncryptedStorage}
          className="form-checkbox h-5 w-5 text-blue-600"
        />
      </div>

      {/* NanoBanana API Key */}
      <div>
        <label htmlFor="nanobanana-key" className="block text-sm font-medium text-gray-300">
          Google NanoBanana API Key
        </label>
        <input
          type="password"
          id="nanobanana-key"
          className={`mt-1 block w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-md text-white placeholder-gray-400 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm ${getValidationClass('nanoBanana')}`}
          value={getKeyDisplayValue('nanoBanana')}
          onChange={(e) => handleKeyChange('nanoBanana', e.target.value)}
          onBlur={(e) => validateKey('nanoBanana', e.target.value)}
          placeholder="Enter NanoBanana API Key"
        />
        {validationStatus.nanoBanana === 'checking' && <p className="text-yellow-500 text-xs mt-1">Checking connection...</p>}
        {validationStatus.nanoBanana === 'invalid' && <p className="text-red-500 text-xs mt-1">Invalid or missing key.</p>}
        {validationStatus.nanoBanana === 'valid' && <p className="text-green-500 text-xs mt-1">Connection valid.</p>}
      </div>

      {/* Veo 3 / Veo 3.1 API Key */}
      <div>
        <label htmlFor="veo3-key" className="block text-sm font-medium text-gray-300">
          Veo 3 / Veo 3.1 API Key
        </label>
        <input
          type="password"
          id="veo3-key"
          className={`mt-1 block w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-md text-white placeholder-gray-400 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm ${getValidationClass('veo3')}`}
          value={getKeyDisplayValue('veo3')}
          onChange={(e) => handleKeyChange('veo3', e.target.value)}
          onBlur={(e) => validateKey('veo3', e.target.value)}
          placeholder="Enter Veo 3 / Veo 3.1 API Key"
        />
        {validationStatus.veo3 === 'checking' && <p className="text-yellow-500 text-xs mt-1">Checking connection...</p>}
        {validationStatus.veo3 === 'invalid' && <p className="text-red-500 text-xs mt-1">Invalid or missing key.</p>}
        {validationStatus.veo3 === 'valid' && <p className="text-green-500 text-xs mt-1">Connection valid.</p>}
      </div>

      {/* Optional Custom API Key */}
      <div>
        <label htmlFor="custom-key" className="block text-sm font-medium text-gray-300">
          Optional Custom API Key
        </label>
        <input
          type="password"
          id="custom-key"
          className={`mt-1 block w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-md text-white placeholder-gray-400 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm ${getValidationClass('custom')}`}
          value={getKeyDisplayValue('custom')}
          onChange={(e) => handleKeyChange('custom', e.target.value)}
          onBlur={(e) => validateKey('custom', e.target.value)}
          placeholder="Enter Custom API Key"
        />
        {validationStatus.custom === 'checking' && <p className="text-yellow-500 text-xs mt-1">Checking connection...</p>}
        {validationStatus.custom === 'invalid' && <p className="text-red-500 text-xs mt-1">Invalid or missing key.</p>}
        {validationStatus.custom === 'valid' && <p className="text-green-500 text-xs mt-1">Connection valid.</p>}
      </div>
    </div>
  );
};

export default ApiManager;