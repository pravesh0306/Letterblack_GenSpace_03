import React from 'react';
import { AgentState, UIState, stateManager } from '../../core/stateManager';
import MiniWorkflow from './MiniWorkflow';

interface LiveAgentProps {
  agentState: AgentState;
  uiState: UIState;
}

const LiveAgent: React.FC<LiveAgentProps> = ({ agentState, uiState }) => {
  const handleQuickToolClick = (tool: { label: string; type: string; payload?: any }) => {
    stateManager.actions.triggerUIAction(tool.type, tool.payload);
  };

  return (
    <div id="live-agent-panel-content">
      <div className="agent-chat-history">
        {agentState.chatHistory.map((msg, index) => (
          <div key={index} className={`agent-message ${msg.sender}`}>
            <div className="agent-message-bubble">{msg.text}</div>
            {msg.quickTools && (
              <div className="agent-quick-tools">
                {msg.quickTools.map((tool, i) => (
                  <button key={i} className="agent-tool-btn" onClick={() => handleQuickToolClick(tool)}>
                    {tool.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      <MiniWorkflow nodes={uiState.nodes} selectedNode={uiState.selectedNode} />
    </div>
  );
};

export default LiveAgent;
