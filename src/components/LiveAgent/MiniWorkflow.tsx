import React from 'react';
import { Node } from '../../core/stateManager';

interface MiniWorkflowProps {
  nodes: Node[];
  selectedNode: string | null;
}

const MiniWorkflow: React.FC<MiniWorkflowProps> = ({ nodes, selectedNode }) => {
  return (
    <div className="mini-workflow">
      <h4>Workflow</h4>
      <div className="mini-workflow-nodes">
        {nodes.map(node => (
          <div key={node.id} className={`mini-workflow-node ${selectedNode === node.id ? 'selected' : ''}`}>
            {node.type}
          </div>
        ))}
      </div>
      <div className="mini-workflow-connections">
        {/* Connections would be rendered here */}
      </div>
    </div>
  );
};

export default MiniWorkflow;