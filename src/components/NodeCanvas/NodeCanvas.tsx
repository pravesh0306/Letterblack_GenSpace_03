import React, { useEffect, useState, useRef, useCallback } from 'react';
import { stateManager, UIState, Node, Connection, WorkspaceSettings as WorkspaceSettingsType, PromptNodeProperties, GenerativeNodeProperties, VideoGenNodeProperties } from '../../core/stateManager';
import { collaborationService } from '../../core/CollaborationService'; // Import collaborationService

interface NodeCanvasProps {
  showContextMenu: (e: React.MouseEvent, items: { label: string; action: string; payload?: any }[]) => void;
  workspaceSettings: WorkspaceSettingsType;
}

const NodeCanvas: React.FC<NodeCanvasProps> = ({ showContextMenu, workspaceSettings }) => {
  const [uiState, setUiState] = useState<UIState>(stateManager.getUIState());
  const canvasRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [isConnecting, setIsConnecting] = useState<{ fromNodeId: string; fromOutput: string; } | null>(null);
  const [newConnectionPath, setNewConnectionPath] = useState<string | null>(null);
  const [cursorPos, setCursorPos] = useState({ x: 0, y: 0 });
  const [renamingNodeId, setRenamingNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [connectionHoveredId, setConnectionHoveredId] = useState<string | null>(null);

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
    } else if (isConnecting) {
      setCursorPos({ x: e.clientX, y: e.clientY });
      const fromNode = uiState.nodes.find(n => n.id === isConnecting.fromNodeId);
      if (fromNode && canvasRef.current) {
        const rect = canvasRef.current.getBoundingClientRect();
        const fromX = fromNode.x + 250; // Node width 250px
        const fromY = fromNode.y + 55; // Middle of node header
        const toX = (e.clientX - rect.left - uiState.canvasOffset.x) / uiState.canvasScale;
        const toY = (e.clientY - rect.top - uiState.canvasOffset.y) / uiState.canvasScale;
        
        // Bezier curve for smooth connection
        const path = `M ${fromX} ${fromY} C ${fromX + 80} ${fromY} ${toX - 80} ${toY} ${toX} ${toY}`;
        setNewConnectionPath(path);
      }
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
      // Prevent dragging if clicking on buttons, inputs, or textareas
      const target = e.target as HTMLElement;
      if (target.tagName === 'BUTTON' || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
        return;
      }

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
    // Compute canvas relative coordinates so new nodes can be spawned where user clicked
    const canvas = canvasRef.current;
    const rect = canvas ? canvas.getBoundingClientRect() : { left: 0, top: 0 } as DOMRect;
    const canvasX = (e.clientX - rect.left - uiState.canvasOffset.x) / Math.max(uiState.canvasScale, 0.0001);
    const canvasY = (e.clientY - rect.top - uiState.canvasOffset.y) / Math.max(uiState.canvasScale, 0.0001);

    const pointer = { clientX: e.clientX, clientY: e.clientY, canvasX, canvasY };

    showContextMenu(e, [
      { label: 'Add Prompt Node', action: 'add-node', payload: { type: 'Prompt', pointer } },
      { label: 'Add Generative Node', action: 'add-node', payload: { type: 'Generative', pointer } },
      { label: 'Add VideoGen Node', action: 'add-node', payload: { type: 'VideoGen', pointer } },
      { label: 'Reset View', action: 'reset-view', payload: {} },
    ]);
  };

  const handleNodeContextMenu = (e: React.MouseEvent, nodeId: string) => {
    e.preventDefault();
    e.stopPropagation();
    // include pointer canvas coords so App can spawn nodes relative to node or at the click location
    const canvas = canvasRef.current;
    const rect = canvas ? canvas.getBoundingClientRect() : { left: 0, top: 0 } as DOMRect;
    const canvasX = (e.clientX - rect.left - uiState.canvasOffset.x) / Math.max(uiState.canvasScale, 0.0001);
    const canvasY = (e.clientY - rect.top - uiState.canvasOffset.y) / Math.max(uiState.canvasScale, 0.0001);
    const pointer = { clientX: e.clientX, clientY: e.clientY, canvasX, canvasY };

    showContextMenu(e, [
      { label: 'Duplicate Node', action: 'duplicate-node', payload: { nodeId } },
      { label: 'Delete Node', action: 'delete-node', payload: { nodeId } },
      // offer to create a node in the same area
      { label: 'Add Prompt Node Here', action: 'add-node', payload: { type: 'Prompt', pointer, nodeId } },
      { label: 'Add Generative Node Here', action: 'add-node', payload: { type: 'Generative', pointer, nodeId } },
      { label: 'Add VideoGen Node Here', action: 'add-node', payload: { type: 'VideoGen', pointer, nodeId } },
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

      const fromX = fromNode.x + 250; // Node width 250px
      const fromY = fromNode.y + 55; // Middle of node header
      const toX = toNode.x;
      const toY = toNode.y + 55; // Input connector position

      // Bezier curve for smooth connections
      const path = `M ${fromX} ${fromY} C ${fromX + 80} ${fromY} ${toX - 80} ${toY} ${toX} ${toY}`;
      const isHovered = connectionHoveredId === conn.id;
      
      return (
        <g key={conn.id} onMouseEnter={() => setConnectionHoveredId(conn.id)} onMouseLeave={() => setConnectionHoveredId(null)}>
          <path 
            d={path} 
            className={`connection ${isHovered ? 'highlighted' : ''}`}
            style={{
              stroke: isHovered ? '#3b82f6' : '#4a9eff',
              strokeWidth: isHovered ? 3 : 2,
              opacity: isHovered ? 1 : 0.8,
              cursor: 'pointer',
              transition: 'stroke 0.2s, stroke-width 0.2s, opacity 0.2s'
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              showContextMenu(e as any, [
                { label: 'Delete Connection', action: 'delete-connection', payload: { connId: conn.id } },
              ]);
            }}
          />
        </g>
      );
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
        <div className="canvas-controls-group">
          <button
            className="control-btn zoom-in"
            onClick={() => {
              const newScale = Math.min(uiState.canvasScale * 1.2, 3);
              stateManager.actions.setCanvasScale(newScale);
            }}
            title="Zoom In (Scroll Up)"
          >
            +
          </button>
          <button
            className="control-btn zoom-out"
            onClick={() => {
              const newScale = Math.max(uiState.canvasScale / 1.2, 0.1);
              stateManager.actions.setCanvasScale(newScale);
            }}
            title="Zoom Out (Scroll Down)"
          >
            −
          </button>
          <button
            className="control-btn"
            onClick={() => {
              stateManager.actions.setCanvasScale(1);
              stateManager.actions.setCanvasOffset({ x: 0, y: 0 });
            }}
            title="Reset View"
          >
            ⊙
          </button>
        </div>

        <div className="canvas-controls-group">
          <button
            className="control-btn"
            onClick={() => {
              uiState.selectedNodeIds.forEach(nodeId => {
                stateManager.actions.deleteNode(nodeId);
              });
              stateManager.actions.setSelectedNodeIds([]);
            }}
            disabled={uiState.selectedNodeIds.length === 0}
            title="Delete Selected Nodes (Del)"
          >
            🗑
          </button>
        </div>
      </div>

      <div className="canvas-info">
        <span className="canvas-scale">Scale: {(uiState.canvasScale * 100).toFixed(0)}%</span>
        <span className="canvas-hint">Middle Click to Pan | Scroll to Zoom | Shift+Click to Multi-Select</span>
      </div>

      {uiState.nodes.length === 0 && (
        <div className="empty-canvas-state" style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          textAlign: 'center',
          color: 'rgba(255, 255, 255, 0.6)',
          fontSize: '16px',
          pointerEvents: 'none',
          zIndex: 1
        }}>
          <p>No nodes yet. Add a node to get started.</p>
        </div>
      )}

      <div
        className="canvas-transform-group"
        style={{
          transform: `scale(${uiState.canvasScale}) translate(${uiState.canvasOffset.x / uiState.canvasScale}px, ${uiState.canvasOffset.y / uiState.canvasScale}px)`,
        }}
      >
        <svg 
          ref={svgRef}
          className="connections-svg"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'auto',
            zIndex: 5
          }}
        >
          <defs>
            <marker id="arrowhead" markerWidth="10" markerHeight="10" refX="9" refY="3" orient="auto">
              <polygon points="0 0, 10 3, 0 6" fill="#4a9eff" />
            </marker>
          </defs>
          {renderConnections()}
          {newConnectionPath && (
            <path 
              d={newConnectionPath} 
              className="new-connection"
              style={{
                stroke: '#3b82f6',
                strokeWidth: 2,
                fill: 'none',
                strokeDasharray: '5 5',
                opacity: 0.9
              }}
            />
          )}
        </svg>

        {uiState.nodes.map(node => (
          <div
            key={node.id}
            className={`node ${node.type.toLowerCase()} ${
              uiState.selectedNodeIds.includes(node.id) ? 'selected' : ''
            } ${
              isConnecting && hoveredNodeId === node.id && node.type !== isConnecting.fromNodeId && node.type !== 'Prompt' ? 'highlight' : ''
            }`}
            style={{ 
              top: `${node.y}px`, 
              left: `${node.x}px`, 
              zIndex: uiState.selectedNodeIds.includes(node.id) ? 10 : 1 
            }}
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
                      stateManager.actions.updateNode(node.id, { type: (e.target as HTMLInputElement).value as 'Prompt' | 'Generative' });
                      setRenamingNodeId(null);
                    }
                  }}
                  autoFocus
                  className="node-name-input"
                />
              ) : (
                <h4>{node.type}</h4>
              )}
              <button 
                className="delete-node-btn" 
                data-tooltip="Delete Node" 
                onClick={(e) => {
                  e.stopPropagation();
                  stateManager.actions.deleteNode(node.id);
                }}
              >
                ×
              </button>
            </div>

            <div className="node-body">
              {node.type === 'Prompt' && (
                <textarea
                  defaultValue={(node.properties as any).promptText || ''}
                  placeholder="Describe your scene..."
                  onChange={(e) => stateManager.actions.updateNode(node.id, { properties: { promptText: e.target.value } })}
                  className="prompt-textarea"
                />
              )}
              {node.type === 'Generative' && (
                <div className="generative-preview">
                  {(node.properties as GenerativeNodeProperties).thumbnail ? (
                    <img src={(node.properties as GenerativeNodeProperties).thumbnail} alt="Generated Asset" style={{ maxWidth: '100%', height: 'auto', borderRadius: 4 }} />
                  ) : (
                    <div className="no-asset-placeholder">No asset generated</div>
                  )}
                  {/* Show spinner overlay when the generation is in progress */}
                  {(node.properties as GenerativeNodeProperties).generationStatus === 'generating' && (
                    <div className="generative-spinner-overlay">
                      <div className="spinner" aria-hidden="true"></div>
                    </div>
                  )}
                </div>
              )}
              {node.type === 'VideoGen' && (
                <div className="videogen-preview">
                  <textarea
                    defaultValue={(node.properties as VideoGenNodeProperties).generationPrompt || ''}
                    placeholder="Optional: describe the motion or style..."
                    onChange={(e) => stateManager.actions.updateNode(node.id, {
                      properties: { ...(node.properties as VideoGenNodeProperties), generationPrompt: e.target.value }
                    })}
                    className="prompt-textarea"
                    style={{ marginBottom: 8 }}
                  />
                  {(node.properties as VideoGenNodeProperties).thumbnail ? (
                    <video
                      src={(node.properties as VideoGenNodeProperties).thumbnail}
                      style={{ maxWidth: '100%', height: 'auto', borderRadius: 4 }}
                      muted
                      loop
                      onMouseEnter={(e) => (e.currentTarget as HTMLVideoElement).play()}
                      onMouseLeave={(e) => { (e.currentTarget as HTMLVideoElement).pause(); (e.currentTarget as HTMLVideoElement).currentTime = 0; }}
                    />
                  ) : (
                    <div className="no-asset-placeholder">
                      {(node.properties as VideoGenNodeProperties).inputImageAssetId
                        ? 'Ready to generate video'
                        : 'Connect a Generative node to provide an image'}
                    </div>
                  )}
                  {(node.properties as VideoGenNodeProperties).generationStatus === 'generating' && (
                    <div className="generative-spinner-overlay">
                      <div className="spinner" aria-hidden="true"></div>
                    </div>
                  )}
                  {(node.properties as VideoGenNodeProperties).generationStatus === 'error' && (
                    <div className="no-asset-placeholder" style={{ color: '#f87171' }}>Generation failed</div>
                  )}
                </div>
              )}
            </div>

            <div className="node-footer">
              {node.type === 'Prompt' && (
                <button
                  className="node-action-btn generate-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    stateManager.actions.generateAssetFromPrompt(node.id);
                  }}
                  disabled={!(node.properties as PromptNodeProperties).promptText}
                  title="Generate Asset from Prompt"
                >
                  ✨ Generate
                </button>
              )}
              {node.type === 'Generative' && (
                <button 
                  className="node-action-btn send-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                  }}
                  title="Send to Timeline"
                >
                  → Timeline
                </button>
              )}
              {node.type === 'VideoGen' && (
                <button
                  className="node-action-btn generate-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    stateManager.actions.generateVideoFromImageNode(node.id);
                  }}
                  disabled={(node.properties as VideoGenNodeProperties).generationStatus === 'generating'}
                  title="Generate Video from Image"
                >
                  🎬 Generate Video
                </button>
              )}
            </div>

            {/* Connection Points */}
            <div className="node-inputs">
              {node.type !== 'Prompt' && (
                <div 
                  className="node-input" 
                  data-tooltip={node.type === 'VideoGen' ? 'Image Input' : 'Input'}
                  onMouseUp={(e) => handleInputMouseUp(e, node.id, 'input')}
                  style={{
                    position: 'absolute',
                    left: '-7px',
                    top: '55px',
                    width: '14px',
                    height: '14px',
                    backgroundColor: node.type === 'VideoGen' ? '#f59e0b' : '#3b82f6',
                    border: '2px solid #1f2937',
                    borderRadius: '50%',
                    cursor: 'crosshair',
                    zIndex: 100,
                    transition: 'all 0.2s',
                    ...(isConnecting && hoveredNodeId === node.id ? {
                      backgroundColor: node.type === 'VideoGen' ? '#fbbf24' : '#60a5fa',
                      boxShadow: node.type === 'VideoGen' ? '0 0 8px rgba(245, 158, 11, 0.8)' : '0 0 8px rgba(59, 130, 246, 0.8)'
                    } : {})
                  }}
                />
              )}
            </div>

            <div className="node-outputs">
              {(node.type === 'Prompt' || node.type === 'Generative' || node.type === 'VideoGen') && (
                <div 
                  className="node-output" 
                  data-tooltip={
                    node.type === 'Prompt' ? 'Prompt Output'
                    : node.type === 'VideoGen' ? 'Video Output'
                    : 'Generated Asset Output'
                  }
                  onMouseDown={(e) => handleOutputMouseDown(e, node.id, 'output')}
                  style={{
                    position: 'absolute',
                    right: '-7px',
                    top: '55px',
                    width: '14px',
                    height: '14px',
                    backgroundColor: node.type === 'Prompt' ? '#8b5cf6' : node.type === 'VideoGen' ? '#f59e0b' : '#10b981',
                    border: '2px solid #1f2937',
                    borderRadius: '50%',
                    cursor: 'crosshair',
                    zIndex: 100,
                    transition: 'all 0.2s',
                    ...(isConnecting?.fromNodeId === node.id ? {
                      backgroundColor: node.type === 'Prompt' ? '#a78bfa' : node.type === 'VideoGen' ? '#fbbf24' : '#34d399',
                      boxShadow: node.type === 'Prompt' ? '0 0 12px rgba(139, 92, 246, 1)' : node.type === 'VideoGen' ? '0 0 12px rgba(245, 158, 11, 1)' : '0 0 12px rgba(16, 185, 129, 1)'
                    } : {})
                  }}
                />
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default NodeCanvas;
