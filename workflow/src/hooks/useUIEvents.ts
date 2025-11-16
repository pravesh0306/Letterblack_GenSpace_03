import { useEffect } from 'react';
import { eventBus } from '../core/eventBus';
import { UI } from '../utils/toast';

/**
 * Custom hook for managing UI events and feedback
 * Centralizes toast notifications and modal triggers
 */
export const useUIEvents = () => {
  useEffect(() => {
    const handleToast = ({ message, type }: { message: string; type: 'success' | 'error' | 'info' }) => {
      UI.Feedback.showToast(message, type);
    };

    const handleModalTrigger = ({ modalType, data }: { modalType: string; data?: any }) => {
      // Whitelist of allowed modal types to prevent arbitrary event emission
      const allowedModalTypes = ['SystemLogs', 'Delete', 'Settings', 'Export', 'Import'];
      
      if (!allowedModalTypes.includes(modalType)) {
        console.warn(`Invalid modal type attempted: ${modalType}`);
        return;
      }
      
      // Handle different modal types
      eventBus.emit(`open${modalType}Modal`, data);
    };

    // Subscribe to UI events
    eventBus.on('showToast', handleToast);
    eventBus.on('triggerModal', handleModalTrigger);

    return () => {
      eventBus.off('showToast', handleToast);
      eventBus.off('triggerModal', handleModalTrigger);
    };
  }, []);
};
