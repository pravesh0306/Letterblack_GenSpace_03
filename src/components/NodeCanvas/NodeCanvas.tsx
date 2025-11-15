import React, { useEffect, useState, useRef, useCallback } from 'react';
import { stateManager, UIState, Node, Connection, WorkspaceSettings as WorkspaceSettingsType, PromptNodeProperties, OutputNodeProperties } from '../../core/stateManager';
import { collaborationService } from '../../core/CollaborationService'; // Import collaborationService

interface NodeCanvasProps {
  showContextMenu: (e: React.MouseEvent, items: { label: string; action: string; payload?: any }[]) => void;
  workspaceSettings: WorkspaceSettingsType;
}

const NodeCanvas: React.FC<NodeCanvasProps> = ({ showContextMenu, workspaceSettings }) => {
  const [uiState, setUiState] = useState<UIState>(stateManager.getUIState());
  const canvasRef = useRef<HTMLDivElement>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [isConnecting, setIsConnecting] = useState<{ fromNodeId: string; fromOutput: string; } | null>(null);
  const [newConnectionPath, setNewConnectionPath] = useState<string | null>(null);
  const [renamingNodeId, setRenamingNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = stateManager.subscribe((newUiState) => {
      setUiState(newUiState);
    });
    return () => unsubscribe();
  }, []);

  const handleWheel = useCallback((e: WheelEvent) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const newScale = uiState.canvasScale * (1 - e.deltaY * 0.001);
    const scale = Math.max(0.1, Math.min(newScale, 3)); // Clamp scale

    const newOffsetX = mouseX - (mouseX - uiState.canvasOffset.x) * (scale / uiState.canvasScale);
    const newOffsetY = mouseY - (mouseY - uiState.canvasOffset.y) * (scale / uiState.canvasScale);

    stateManager.actions.setCanvasScale(scale);
    stateManager.actions.setCanvasOffset({ x: newOffsetX, y: newOffsetY });
  }, [uiState.canvasScale, uiState.canvasOffset]);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button === 1) { // Middle mouse button
      setIsPanning(true);
      setDragStart({ x: e.clientX, y: e.clientY });
    }
  }, []);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (isPanning) {
      const dx = e.clientX - dragStart.x;
      const dy = e.clientY - dragStart.y;
      stateManager.actions.setCanvasOffset({
        x: uiState.canvasOffset.x + dx,
        y: uiState.canvasOffset.y + dy,
      });
      setDragStart({ x: e.clientX, y: e.clientY });
    } else if (draggingNodeId) {
      requestAnimationFrame(() => {
        const dx = (e.clientX - dragStart.x) / uiState.canvasScale;
        const dy = (e.clientY - dragStart.y) / uiState.canvasScale;

        if (uiState.selectedNodeIds.includes(draggingNodeId)) {
          // Move all selected nodes
          uiState.selectedNodeIds.forEach(nodeId => {
            const node = uiState.nodes.find(n => n.id === nodeId);
            if (node) {
              stateManager.actions.updateNode(nodeId, {
                x: node.x + dx,
                y: node.y + dy,
              });
            }
          });
        } else {
          // Move only the dragged node
          const node = uiState.nodes.find(n => n.id === draggingNodeId);
          if (node) {
            stateManager.actions.updateNode(draggingNodeId, {
              x: node.x + dx,
              y: node.y + dy,
            });
          }
        }
        setDragStart({ x: e.clientX, y: e.clientY });
      });
    } else if (isConnecting) {
      requestAnimationFrame(() => {
        const fromNode = uiState.nodes.find(n => n.id === isConnecting.fromNodeId);
        if (fromNode) {
          const fromX = fromNode.x + 200; // Assuming node width is 200
          const fromY = fromNode.y + 45; // Assuming output is in the middle of the header
          const toX = (e.clientX - uiState.canvasOffset.x) / uiState.canvasScale;
          const toY = (e.clientY - uiState.canvasOffset.y) / uiState.canvasScale;
          setNewConnectionPath(`M ${fromX} ${fromY} C ${fromX + 50} ${fromY} ${toX - 50} ${toY} ${toX} ${toY}`);
        }
      });
    }
  }, [isPanning, dragStart, uiState.canvasOffset, draggingNodeId, uiState.nodes, uiState.canvasScale, uiState.selectedNodeIds, isConnecting]);

  const handleMouseUp = useCallback(() => {
    setIsPanning(false);
    setDraggingNodeId(null);
    setIsConnecting(null);
    setNewConnectionPath(null);
  }, []);

  // Use refs to always call the latest handlers without re-adding listeners
  const handleMouseMoveRef = useRef(handleMouseMove);
  const handleMouseUpRef = useRef(handleMouseUp);
  const handleWheelRef = useRef(handleWheel);

  useEffect(() => {
    handleMouseMoveRef.current = handleMouseMove;
  }, [handleMouseMove]);

  useEffect(() => {
    handleMouseUpRef.current = handleMouseUp;
  }, [handleMouseUp]);

  useEffect(() => {
    handleWheelRef.current = handleWheel;
  }, [handleWheel]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const wheelHandler = (e: WheelEvent) => handleWheelRef.current(e);
    const mouseMoveHandler = (e: MouseEvent) => handleMouseMoveRef.current(e);
    const mouseUpHandler = () => handleMouseUpRef.current();

    canvas.addEventListener('wheel', wheelHandler, { passive: false });
    document.addEventListener('mousemove', mouseMoveHandler);
    document.addEventListener('mouseup', mouseUpHandler);

    return () => {
      canvas.removeEventListener('wheel', wheelHandler);
      document.removeEventListener('mousemove', mouseMoveHandler);
      document.removeEventListener('mouseup', mouseUpHandler);
    };
  }, []); // Empty dependency array - only set up once

  const handleNodeMouseDown = (e: React.MouseEvent, nodeId: string) => {
    if (e.button === 0) { // Left mouse button
      setDraggingNodeId(nodeId);
      setDragStart({ x: e.clientX, y: e.clientY });

      if (e.shiftKey) {
        const selectionHasNode = uiState.selectedNodeIds.includes(nodeId);
        const newSelectedNodeIds = selectionHasNode
          ? uiState.selectedNodeIds.filter(id => id !== nodeId)
          : [...uiState.selectedNodeIds, nodeId];
        stateManager.actions.setSelectedNodeIds(newSelectedNodeIds);
      } else {
        if (!uiState.selectedNodeIds.includes(nodeId)) {
          stateManager.actions.setSelectedNodeIds([nodeId]);
        }
      }
      e.stopPropagation();
    }
  };

  const handleCanvasContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    showContextMenu(e, [
      { label: 'Add Prompt Node', action: 'add-node', payload: { type: 'Prompt' } },
      { label: 'Add Output Node', action: 'add-node', payload: { type: 'Output' } },
      { label: 'Reset View', action: 'reset-view', payload: {} },
    ]);
  };

  const handleNodeContextMenu = (e: React.MouseEvent, nodeId: string) => {
    e.preventDefault();
    e.stopPropagation();
    showContextMenu(e, [
      { label: 'Duplicate Node', action: 'duplicate-node', payload: { nodeId } },
      { label: 'Delete Node', action: 'delete-node', payload: { nodeId } },
    ]);
  };

  const handleOutputMouseDown = (e: React.MouseEvent, fromNodeId: string, fromOutput: string) => {
    e.stopPropagation();
    setIsConnecting({ fromNodeId, fromOutput });
  };

  const handleInputMouseUp = (e: React.MouseEvent, toNodeId: string, toInput: string) => {
    e.stopPropagation();
    if (isConnecting) {
      const newConnection: Connection = {
        id: `conn-${Date.now()}`,
        ...isConnecting,
        toNodeId,
        toInput,
      };
      stateManager.actions.addConnection(newConnection);
    }
    setIsConnecting(null);
    setNewConnectionPath(null);
  };

  const renderConnections = () => {
    return uiState.connections.map(conn => {
      const fromNode = uiState.nodes.find(n => n.id === conn.fromNodeId);
      const toNode = uiState.nodes.find(n => n.id === conn.toNodeId);
      if (!fromNode || !toNode) return null;

      const fromX = fromNode.x + 200; // Assuming node width is 200
      const fromY = fromNode.y + 45; // Assuming output is in the middle of the header
      const toX = toNode.x;
      const toY = toNode.y + 45; // Assuming input is in the middle of the header

      const path = `M ${fromX} ${fromY} C ${fromX + 50} ${fromY} ${toX - 50} ${toY} ${toX} ${toY}`;
      return <path key={conn.id} d={path} className="connection" />;
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Delete') {
      uiState.selectedNodeIds.forEach(nodeId => {
        stateManager.actions.deleteNode(nodeId);
      });
      stateManager.actions.setSelectedNodeIds([]);
    }
  };

  return (
    <div
      ref={canvasRef}
      className={`node-canvas ${workspaceSettings.gridVisible ? 'grid-visible' : ''} ${workspaceSettings.safeZoneVisible ? 'safe-zone-visible' : ''}`}
      onMouseDown={handleMouseDown}
      onContextMenu={handleCanvasContextMenu}
      style={{ backgroundColor: workspaceSettings.backgroundColor }}
      onKeyDown={handleKeyDown}
      tabIndex={0} // Make the div focusable
    >
      <div id="canvas-focus-overlay"></div>
      <div className="canvas-controls">
        <button
          className="control-btn"
          onClick={() => {
            uiState.selectedNodeIds.forEach(nodeId => {
              stateManager.actions.deleteNode(nodeId);
            });
            stateManager.actions.setSelectedNodeIds([]);
          }}
          disabled={uiState.selectedNodeIds.length === 0}
        >
          Delete Selected
        </button>
      </div>
      <div
        className="canvas-transform-group"
        style={{
          transform: `scale(${uiState.canvasScale}) translate(${uiState.canvasOffset.x / uiState.canvasScale}px, ${uiState.canvasOffset.y / uiState.canvasScale}px)`,
        }}
      >
        <svg className="connections-svg">
          {renderConnections()}
          {newConnectionPath && <path d={newConnectionPath} className="new-connection" />}
        </svg>
        {uiState.nodes.map(node => (
          <div
            key={node.id}
            className={`node ${node.type.toLowerCase()} ${uiState.selectedNodeIds.includes(node.id) ? 'selected' : ''} ${isConnecting && hoveredNodeId === node.id ? 'highlight' : ''}`}
            style={{ top: node.y, left: node.x, zIndex: uiState.selectedNodeIds.includes(node.id) ? 10 : 1 }}
            onMouseDown={(e) => handleNodeMouseDown(e, node.id)}
            onContextMenu={(e) => handleNodeContextMenu(e, node.id)}
            onDoubleClick={() => setRenamingNodeId(node.id)}
            onMouseEnter={() => setHoveredNodeId(node.id)}
            onMouseLeave={() => setHoveredNodeId(null)}
          >
            <div className="node-header">
              {renamingNodeId === node.id ? (
                <input
                  type="text"
                  defaultValue={node.type}
                  onBlur={() => setRenamingNodeId(null)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      stateManager.actions.updateNode(node.id, { type: (e.target as HTMLInputElement).value as 'Prompt' | 'Output' });
                      setRenamingNodeId(null);
                    }
                  }}
                  autoFocus
                />
              ) : (
                <h4>{node.type}</h4>
              )}
              <button className="delete-node-btn" data-tooltip="Delete Node" onClick={() => stateManager.actions.deleteNode(node.id)}>&times;</button>
            </div>
            <div className="node-body">
              {node.type === 'Prompt' && (
                <textarea
                  defaultValue={(node.properties as any).promptText}
                  placeholder="Describe scene..."
                  onChange={(e) => stateManager.actions.updateNode(node.id, { properties: { promptText: e.target.value } })}
                />
              )}
              {node.type === 'Output' && (
                <div className="output-preview">
                  {(node.properties as OutputNodeProperties).thumbnail ? (
                    <img src={(node.properties as OutputNodeProperties).thumbnail} alt="Generated Asset" style={{ maxWidth: '100%', height: 'auto' }} />
                  ) : (
                    'No asset yet'
                  )}
                </div>
              )}
            </div>
            <div className="node-footer">
              {node.type === 'Prompt' && (
                  <button
                    className="node-action-btn"
                    onClick={() => stateManager.actions.generateAssetFromPrompt(node.id)}
                    disabled={!(node.properties as PromptNodeProperties).promptText}
                  >
                    Generate
                  </button>
              )}
              {node.type === 'Output' && <button>Send to Timeline</button>}
            </div>
            <div className="node-inputs">
              {node.type !== 'Prompt' && <div className="node-input" data-tooltip="Input" onMouseUp={(e) => handleInputMouseUp(e, node.id, 'input')}></div>}
            </div>
            <div className="node-outputs">
              {node.type !== 'Output' && <div className="node-output" data-tooltip="Output" onMouseDown={(e) => handleOutputMouseDown(e, node.id, 'output')}></div>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default NodeCanvas;
