import React, { useEffect, useState } from 'react';
import { AgentState, UIState, stateManager } from '../../core/stateManager';
import { eventBus } from '../../core/eventBus';
import MiniWorkflow from './MiniWorkflow';
import { agentCore } from '../../core/AgentCore'; // Import agentCore

interface LiveAgentProps {
  agentState: AgentState;
  uiState: UIState;
}

const LiveAgent: React.FC<LiveAgentProps> = ({ agentState, uiState }) => {
  const [messageInput, setMessageInput] = useState('');

  // No longer need to subscribe to generation events directly here, AgentCore handles it
  // useEffect(() => {
  //   const handleGenerationStarted = ({ model }: { model: string }) => {
  //     stateManager.actions.addAgentMessage(
  //       'agent',
  //       `Generating with ${model}...`
  //     );
  //   };
  //   // ... (rest of generation event handlers)
  // }, []);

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
