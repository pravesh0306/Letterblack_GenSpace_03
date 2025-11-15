import React, { useEffect, useState } from 'react';
import { AgentState, UIState, stateManager } from '../../core/stateManager';
import { eventBus } from '../../core/eventBus';
import MiniWorkflow from './MiniWorkflow';
import { agentCore } from '../../core/AgentCore'; // Import agentCore
import { AudioUtils } from '../../utils/audioUtils';

interface LiveAgentProps {
  agentState: AgentState;
  uiState: UIState;
}

const LiveAgent: React.FC<LiveAgentProps> = ({ agentState, uiState }) => {
  const [messageInput, setMessageInput] = useState('');
  const [microphoneStatus, setMicrophoneStatus] = useState<'idle' | 'requesting' | 'granted' | 'denied' | 'error'>('idle');
  const [microphoneStream, setMicrophoneStream] = useState<MediaStream | null>(null);
  const [inputAudioContext, setInputAudioContext] = useState<AudioContext | null>(null);
  const [outputAudioContext, setOutputAudioContext] = useState<AudioContext | null>(null);

  // Initialize audio contexts
  useEffect(() => {
    const inputCtx = new AudioContext({ sampleRate: 16000 });
    const outputCtx = new AudioContext({ sampleRate: 24000 });
    setInputAudioContext(inputCtx);
    setOutputAudioContext(outputCtx);

    return () => {
      inputCtx.close();
      outputCtx.close();
    };
  }, []);

  // Request microphone permission
  const requestMicrophonePermission = async () => {
    setMicrophoneStatus('requesting');
    
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setMicrophoneStream(stream);
      setMicrophoneStatus('granted');
      
      // Setup audio processing pipeline if inputAudioContext is ready
      // TODO: Migrate to AudioWorklet for better performance (off-main-thread processing)
      // For now, using MediaStreamSource directly. Full AudioWorklet implementation
      // requires a separate processor.js file and more complex setup.
      if (inputAudioContext) {
        const source = inputAudioContext.createMediaStreamSource(stream);
        
        // Store the source for cleanup
        // Note: For production, implement AudioWorklet processor for real-time audio
        // Currently just connecting the source without processing
        // When agent voice integration is ready, use MediaRecorder or AudioWorklet
        source.connect(inputAudioContext.destination);
      } else {
        console.warn('Audio context not ready yet. Please try again.');
        setMicrophoneStatus('error');
        stateManager.actions.addAgentMessage('agent', 'Audio system initializing. Please wait a moment and try again.');
        
        // Placeholder for future AudioWorklet integration:
        // await inputAudioContext.audioWorklet.addModule('audio-processor.js');
        // const workletNode = new AudioWorkletNode(inputAudioContext, 'audio-processor');
        // source.connect(workletNode).connect(inputAudioContext.destination);
      }
    } catch (error: any) {
      console.error('Failed to get microphone access:', error);
      
      if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
        stateManager.actions.addAgentMessage('agent', 'No microphone found. Please connect a microphone and try again.');
        setMicrophoneStatus('error');
      } else if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
        stateManager.actions.addAgentMessage('agent', 'Microphone access was denied. Please enable it in your browser settings.');
        setMicrophoneStatus('denied');
      } else {
        stateManager.actions.addAgentMessage('agent', `Could not start session: ${error.message || 'Unknown error'}`);
        setMicrophoneStatus('error');
      }
    }
  };

  // Cleanup microphone stream on unmount
  useEffect(() => {
    return () => {
      if (microphoneStream) {
        microphoneStream.getTracks().forEach(track => track.stop());
      }
    };
  }, [microphoneStream]);

  const handleQuickToolClick = (tool: { label: string; type: string; payload?: any }) => {
    stateManager.actions.triggerUIAction(tool.type, tool.payload);
  };

  const handleSendMessage = () => {
    if (messageInput.trim()) {
      eventBus.emit('userMessageToAgent', messageInput);
      setMessageInput('');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  return (
    <div id="live-agent-panel-content">
      <div className="agent-chat-history">
        {agentState.chatHistory.map((msg, index) => (
          <div key={index} className={`agent-message ${msg.sender}`}>
            <div className="agent-message-bubble">{msg.message}</div> {/* Use msg.message */}
            {msg.actions && (
              <div className="agent-quick-tools">
                {msg.actions.map((action, i) => (
                  <button key={i} className="agent-tool-btn" onClick={() => stateManager.actions.triggerUIAction(action.type, action.payload)}>
                    {action.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
        {agentState.typing && (
          <div className="agent-message agent">
            <div className="agent-message-bubble typing-indicator">
              <span></span><span></span><span></span>
            </div>
          </div>
        )}
      </div>
      <MiniWorkflow nodes={uiState.nodes} selectedNode={uiState.selectedNode} />
      
      {/* Microphone control */}
      <div className="agent-microphone-control">
        {microphoneStatus === 'idle' && (
          <button className="agent-mic-btn" onClick={requestMicrophonePermission}>
            <svg viewBox="0 0 24 24" width="20" height="20">
              <path fill="currentColor" d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path>
              <path fill="currentColor" d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
              <line stroke="currentColor" strokeWidth="2" x1="12" x2="12" y1="19" y2="22"></line>
            </svg>
            Enable Voice
          </button>
        )}
        {microphoneStatus === 'requesting' && (
          <span className="mic-status">Requesting microphone access...</span>
        )}
        {microphoneStatus === 'granted' && (
          <span className="mic-status" style={{ color: '#4CAF50' }}>✓ Microphone enabled</span>
        )}
        {microphoneStatus === 'denied' && (
          <span className="mic-status" style={{ color: '#f44336' }}>Microphone access denied</span>
        )}
        {microphoneStatus === 'error' && (
          <span className="mic-status" style={{ color: '#ff9800' }}>Microphone error</span>
        )}
      </div>

      <div className="agent-message-input">
        <textarea
          value={messageInput}
          onChange={(e) => setMessageInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Message Live Agent..."
          rows={1}
        />
        <button onClick={handleSendMessage} disabled={!messageInput.trim()}>Send</button>
      </div>
    </div>
  );
};

export default LiveAgent;
