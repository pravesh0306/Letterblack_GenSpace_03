import React, { useEffect } from 'react';
import { AgentState, UIState, stateManager } from '../../core/stateManager';
import { eventBus } from '../../core/eventBus';
import MiniWorkflow from './MiniWorkflow';

interface LiveAgentProps {
  agentState: AgentState;
  uiState: UIState;
}

const LiveAgent: React.FC<LiveAgentProps> = ({ agentState, uiState }) => {
  useEffect(() => {
    const handleGenerationStarted = ({ model }: { model: string }) => {
      stateManager.actions.addAgentMessage(
        'agent',
        `Generating with ${model}...`
      );
    };

    const handleGenerationFinished = (data: any) => {
      stateManager.actions.addAgentMessage(
        'agent',
        `Generation successful! Asset ID: ${data.assetId}`
      );
      // TODO: Add asset preview to right panel (requires stateManager update for assets)
    };

    const handleGenerationError = (error: any) => {
      stateManager.actions.addAgentMessage(
        'agent',
        `Generation failed: ${error.message || 'Unknown error'}. Please try again.`
      );
    };

    eventBus.on('generationStarted', handleGenerationStarted);
    eventBus.on('generationFinished', handleGenerationFinished);
    eventBus.on('generationError', handleGenerationError);

    return () => {
      eventBus.off('generationStarted', handleGenerationStarted);
      eventBus.off('generationFinished', handleGenerationFinished);
      eventBus.off('generationError', handleGenerationError);
    };
  }, []);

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
