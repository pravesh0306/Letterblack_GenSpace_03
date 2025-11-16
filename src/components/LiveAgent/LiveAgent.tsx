import React from 'react';
import { AgentState, UIState, Node } from '../../core/stateManager';
import { stateManager } from '../../core/stateManager';

interface LiveAgentProps {
  agentState: AgentState;
  uiState: UIState;
}

const LiveAgent: React.FC<LiveAgentProps> = ({ agentState, uiState }) => {
  const handleNodeClick = (nodeId: string) => {
    stateManager.actions.setSelectedNodeIds([nodeId]);
  };

  const renderNodesList = () => {
    if (uiState.nodes.length === 0) {
      return (
        <div className="empty-state-content" style={{ textAlign: 'center', padding: '24px' }}>
          <p style={{ opacity: 0.6, marginBottom: '16px' }}>Create nodes in the Generative Space to see them here.</p>
        </div>
      );
    }

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {uiState.nodes.map((node: Node) => (
          <div
            key={node.id}
            onClick={() => handleNodeClick(node.id)}
            style={{
              padding: '12px',
              borderRadius: '6px',
              backgroundColor: uiState.selectedNodeIds.includes(node.id) ? 'rgba(59, 130, 246, 0.2)' : 'rgba(255, 255, 255, 0.05)',
              border: uiState.selectedNodeIds.includes(node.id) ? '1px solid #3b82f6' : '1px solid rgba(255, 255, 255, 0.1)',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: '500', color: '#3b82f6' }}>{node.type}</div>
            <div style={{ fontSize: '14px', marginTop: '4px', wordBreak: 'break-word' }}>{node.id}</div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div id="live-agent-panel-content" style={{ padding: '16px', height: '100%', overflowY: 'auto' }}>
      <h3 style={{ marginBottom: '16px', fontSize: '14px', fontWeight: '600', textTransform: 'uppercase', opacity: 0.7 }}>Nodes</h3>
      {renderNodesList()}
    </div>
  );
};

export default LiveAgent;
