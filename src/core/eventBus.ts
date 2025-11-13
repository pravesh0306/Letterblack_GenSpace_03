// src/core/eventBus.ts
// Global event bus for inter-component communication.

export type EventCallback = (...args: any[]) => void;

export interface EventMap {
    [eventName: string]: EventCallback[];
}

export interface ErrorEvent {
  type: 'validation' | 'userAction' | 'system' | 'recoverable' | 'critical' | 'accessibility';
  message: string;
  context?: any;
}

export class EventBus {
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

export const eventBus = new EventBus();