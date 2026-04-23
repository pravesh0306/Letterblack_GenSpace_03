import React, { useEffect, useState, useRef, useCallback, lazy, Suspense } from 'react';
import Header from './components/Header/Header';
import Sidebar from './components/Sidebar/Sidebar';
import NodeCanvas from './components/NodeCanvas/NodeCanvas';
import WorkspaceSettings from './components/WorkspaceSettings/WorkspaceSettings';
import Storyboard from './components/Storyboard/Storyboard';
import Modal from './components/Modal/Modal';
import SystemLogsModal from './components/SystemLogsModal/SystemLogsModal';
// Lazy loaded components
const Gallery = lazy(() => import('./components/Gallery/Gallery'));
const LiveAgent = lazy(() => import('./components/LiveAgent/LiveAgent'));
const Timeline = lazy(() => import('./components/Timeline/Timeline'));
const ExportModal = lazy(() => import('./components/ExportModal/ExportModal'));

// Import state management and event bus
import { stateManager, UIState, AgentState, GalleryAsset, PromptNodeProperties, GenerativeNodeProperties, VideoGenNodeProperties } from './core/stateManager';
import { eventBus, ErrorEvent } from './core/eventBus';
import { AICore } from './core/apiHandler'; // Import AICore for testing
import { UI } from './utils/toast';
import { debounce } from './utils/async';
import * as axe from 'axe-core'; // Import axe-core
import { useUIEvents } from './hooks/useUIEvents';

// Extend Performance interface to include memory property
interface PerformanceMemory {
  usedJSHeapSize: number;
  totalJSHeapSize: number;
  jsHeapSizeLimit: number;
}
interface ExtendedPerformance extends Performance {
  memory?: PerformanceMemory;
}

const App: React.FC = () => {
  const [uiState, setUiState] = useState<UIState>(stateManager.getUIState());
  const [agentState, setAgentState] = useState<AgentState>(stateManager.getAgentState());
  const [isSaved, setIsSaved] = useState(true);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [nodeToDelete, setNodeToDelete] = useState<string | null>(null);
  const [isDeleteWithAssetsModalOpen, setIsDeleteWithAssetsModalOpen] = useState(false);
  const [nodeToDeleteWithAssets, setNodeToDeleteWithAssets] = useState<{ nodeId: string; message: string } | null>(null);
  const [isSystemLogsModalOpen, setIsSystemLogsModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [showTestButtons, setShowTestButtons] = useState(false);
  const [isRenameModalOpen, setIsRenameModalOpen] = useState(false);
  const [assetToRename, setAssetToRename] = useState<{ nodeId: string; assetId: string; currentName: string } | null>(null);
  const [newAssetName, setNewAssetName] = useState('');
  const [fps, setFps] = useState(0);
  const [memoryUsage, setMemoryUsage] = useState(0);
  
  // Lightbox state
  const [lightboxContent, setLightboxContent] = useState<{ src: string; type: 'image' | 'video' | 'audio' } | null>(null);
  const [showLightbox, setShowLightbox] = useState(false);
  const previouslyFocusedElement = useRef<HTMLElement | null>(null);
  
  // Context menu state
  const [isContextMenuVisible, setIsContextMenuVisible] = useState(false);
  const [contextMenuPosition, setContextMenuPosition] = useState({ x: 0, y: 0 });
  const [contextMenuItems, setContextMenuItems] = useState<Array<{ label: string; action: string; payload?: any }>>([]);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  
  const lastFrameTime = useRef(performance.now());
  const frameCount = useRef(0);

  // Use UI events hook
  useUIEvents();

  // Debounced save function
  const debouncedSave = useCallback(
    debounce((state: UIState) => {
      localStorage.setItem('LB_AutoSave', JSON.stringify(state));
      setIsSaved(true);
    }, 1500),
    []
  );

  // Performance monitoring useEffect
  useEffect(() => {
    let animationFrameId: number;
    const monitorPerformance = (currentTime: DOMHighResTimeStamp) => {
      frameCount.current++;
      const deltaTime = currentTime - lastFrameTime.current;
      
      if (deltaTime >= 1000) { // Update every second
        setFps(Math.round(frameCount.current * 1000 / deltaTime));
        frameCount.current = 0;
        lastFrameTime.current = currentTime;
      }
      
      const extendedPerformance = performance as ExtendedPerformance;
      if (extendedPerformance.memory) { // Check if performance.memory is available
        setMemoryUsage(Math.round(extendedPerformance.memory.usedJSHeapSize / (1024 * 1024))); // MB
      }
      
      animationFrameId = requestAnimationFrame(monitorPerformance);
    };
    animationFrameId = requestAnimationFrame(monitorPerformance);
    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  // Set active panel indicator on body
  useEffect(() => {
    document.body.dataset.activePanel = uiState.currentWorkspaceContext;
    
    // Smooth scroll to top on workspace context change
    const mainContent = document.getElementById('main-content');
    if (mainContent) {
      mainContent.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [uiState.currentWorkspaceContext]);

  // Sidebar collapse animation smoothness
  useEffect(() => {
    requestAnimationFrame(() => {
      document.body.classList.toggle('sidebar-collapsed', !uiState.sidebarOpen);
    });
  }, [uiState.sidebarOpen]);

  // Event handlers - defined at component level before useEffect
  const handleNodeAdded = useCallback((data: { type: string }) => {
    stateManager.actions.addAgentLog(`Node added: ${data.type}`);
  }, []);

  const handleTimelineUpdated = useCallback(debounce((message: string) => {
    stateManager.actions.addAgentLog(message);
  }, 500), []);

  const handleAssetCreated = useCallback((data: { nodeId: string }) => {
    stateManager.actions.addAgentLog(`Asset created for node: ${data.nodeId}`);
  }, []);

  const handleExportStarted = useCallback(() => {
    stateManager.actions.addAgentLog('Export started...');
  }, []);

  const handleExportFinished = useCallback(() => {
    stateManager.actions.addAgentLog('Export finished.');
  }, []);

  const handleWorkspaceSettingsChanged = useCallback((settings: any) => {
    const changedSettings = Object.keys(settings).map(key => `${key}: ${settings[key]}`).join(', ');
    stateManager.actions.addAgentLog(`Workspace settings changed: ${changedSettings}`);
  }, []);

  const handleAgentLog = useCallback((message: string) => {
    stateManager.actions.addAgentLog(message);
  }, []);

  const handleTimelineUpdate = useCallback((message: string) => {
    stateManager.actions.addAgentLog(message);
  }, []);

  const handleGenerationStarted = useCallback((payload: { model: string; prompt?: string; nodeId?: string }) => {
    const msg = `Generation started using model: ${payload?.model || 'unknown'}` + (payload?.prompt ? `; prompt: "${String(payload.prompt).slice(0, 60)}"` : '');
    stateManager.actions.addAgentLog(msg);
    UI.Feedback.showToast('AI generation started...', 'info');
  }, []);

  const handleGenerationFinished = useCallback((asset: any) => {
    stateManager.actions.addAgentLog(`Generation finished: ${asset?.id ?? 'unknown'}`);
    UI.Feedback.showToast('AI generation finished.', 'success');
  }, []);

  const handleWorkspaceSettingChange = useCallback((message: string) => {
    stateManager.actions.addAgentLog(message);
  }, []);

  const handleError = useCallback((error: ErrorEvent) => {
    // 1. Show toast
    const toastType = error.type === 'critical' || error.type === 'validation' ? 'error' : 'info';
    UI.Feedback.showToast(error.message, toastType);
    // 2. Log to agent
    stateManager.actions.addAgentLog(`Error (${error.type}): ${error.message}`);
    // 3. Log to console
    console.error(`[${error.type}] ${error.message}`, error.context || '');
    // 4. Add to stateManager errors
    stateManager.actions.addError(error);
  }, []);

  const handleConfirmDeleteNodeWithAssets = useCallback((payload: { nodeId: string; message: string }) => {
    setNodeToDeleteWithAssets(payload);
    setIsDeleteWithAssetsModalOpen(true);
  }, []);

  const handleToggleSystemLogsModal = useCallback(() => {
    setIsSystemLogsModalOpen(prev => !prev);
  }, []);

  const handleOpenExportModal = useCallback(() => {
    setIsExportModalOpen(true);
  }, []);

  const handleProjectExport = useCallback((message: string) => {
    stateManager.actions.addAgentLog(message);
    UI.Feedback.showToast(message, 'success');
    stateManager.actions.addAgentMessage('agent', 'Your project has been successfully exported. Would you like to do anything else?', [
      { label: 'Start New Node', type: 'addNode', payload: { nodeType: 'Generative' } },
      { label: 'View Gallery', type: 'openPanel', payload: { panelName: 'Gallery' } }
    ]);
  }, []);

  // State manager subscription
  useEffect(() => {
    const unsubscribe = stateManager.subscribe((newUiState, newAgentState) => {
      setUiState(newUiState);
      setAgentState(newAgentState);
      setIsSaved(false);
      debouncedSave(newUiState);
    });

    // Load existing project from localStorage
    const autoSavedProject = localStorage.getItem('LB_AutoSave');
    const manuallySavedProject = localStorage.getItem('LB_Project');
    let projectToLoad = null;
    let recoveryMessage = '';

    if (autoSavedProject && manuallySavedProject && autoSavedProject !== manuallySavedProject) {
      // Auto-save exists and is different from manual save
      recoveryMessage = 'Recovered unsaved progress detected. Restore from auto-save?';
      projectToLoad = autoSavedProject;
    } else if (autoSavedProject && !manuallySavedProject) {
      // Only auto-save exists
      recoveryMessage = 'Auto-saved session detected. Restore?';
      projectToLoad = autoSavedProject;
    } else if (manuallySavedProject) {
      // Only manual save exists or auto-save is same as manual save
      projectToLoad = manuallySavedProject;
    }

    if (projectToLoad) {
      try {
        const parsedProject = JSON.parse(projectToLoad);
        
        if (parsedProject && typeof parsedProject === 'object') {
          if (window.confirm(recoveryMessage || 'Restore previous session?')) {
            stateManager.setUIState(parsedProject);
            UI.Feedback.showToast('Session restored.', 'success');
          } else if (manuallySavedProject && projectToLoad !== manuallySavedProject) {
            // If user declined auto-save, and a manual save exists and is different, load manual save
            const parsedManualProject = JSON.parse(manuallySavedProject);
            if (parsedManualProject && typeof parsedManualProject === 'object') {
              stateManager.setUIState(parsedManualProject);
              UI.Feedback.showToast('Loaded manually saved project.', 'info');
            } else {
              throw new Error('Invalid manual save data structure');
            }
          }
        } else {
          throw new Error('Invalid project data structure');
        }
      } catch (error) {
        console.error('Failed to restore project from localStorage:', error);
        UI.Feedback.showToast('Failed to restore saved session. Starting fresh.', 'error');
        // Clear corrupted data
        localStorage.removeItem('LB_AutoSave');
        if (projectToLoad === manuallySavedProject) {
          localStorage.removeItem('LB_Project');
        }
        stateManager.actions.addAgentLog('Failed to restore saved session due to corrupted data.');
      }
    }

    eventBus.on('nodeAdded', handleNodeAdded);
    eventBus.on('timelineUpdated', handleTimelineUpdated);
    eventBus.on('assetCreated', handleAssetCreated);
    eventBus.on('exportStarted', handleExportStarted);
    eventBus.on('exportFinished', handleExportFinished);
    eventBus.on('workspaceSettingsChanged', handleWorkspaceSettingsChanged);
    eventBus.on('agentLog', handleAgentLog);
    eventBus.on('timelineUpdate', handleTimelineUpdate);
    eventBus.on('generationStarted', handleGenerationStarted);
    eventBus.on('generationFinished', handleGenerationFinished);
    eventBus.on('workspaceSettingChange', handleWorkspaceSettingChange);
    eventBus.on('error', handleError);
    eventBus.on('confirmDeleteNodeWithAssets', handleConfirmDeleteNodeWithAssets);
    eventBus.on('toggleSystemLogsModal', handleToggleSystemLogsModal);
    eventBus.on('openExportModal', handleOpenExportModal);
    eventBus.on('projectExport', handleProjectExport);

    return () => {
      unsubscribe();
      eventBus.off('nodeAdded', handleNodeAdded);
      eventBus.off('timelineUpdated', handleTimelineUpdated);
      eventBus.off('assetCreated', handleAssetCreated);
      eventBus.off('exportStarted', handleExportStarted);
      eventBus.off('exportFinished', handleExportFinished);
      eventBus.off('workspaceSettingsChanged', handleWorkspaceSettingsChanged);
      eventBus.off('agentLog', handleAgentLog);
      eventBus.off('timelineUpdate', handleTimelineUpdate);
      eventBus.off('workspaceSettingChange', handleWorkspaceSettingChange);
      eventBus.off('error', handleError);
      eventBus.off('generationStarted', handleGenerationStarted);
      eventBus.off('generationFinished', handleGenerationFinished);
      eventBus.off('confirmDeleteNodeWithAssets', handleConfirmDeleteNodeWithAssets);
      eventBus.off('toggleSystemLogsModal', handleToggleSystemLogsModal);
      eventBus.off('openExportModal', handleOpenExportModal);
      eventBus.off('projectExport', handleProjectExport);
    };
  }, [debouncedSave, handleNodeAdded, handleTimelineUpdated, handleAssetCreated, handleExportStarted, handleExportFinished, handleWorkspaceSettingsChanged, handleAgentLog, handleTimelineUpdate, handleWorkspaceSettingChange, handleError, handleConfirmDeleteNodeWithAssets, handleToggleSystemLogsModal, handleOpenExportModal, handleProjectExport]);

  // Lightbox Functions
  const openLightbox = useCallback((src: string, type: 'image' | 'video' | 'audio') => {
    previouslyFocusedElement.current = document.activeElement as HTMLElement;
    setLightboxContent({ src, type });
    setShowLightbox(true);
  }, []);

  const closeLightbox = useCallback(() => {
    setShowLightbox(false);
    setLightboxContent(null);
    previouslyFocusedElement.current?.focus();
  }, []);

  const lightboxFocusTrap = useCallback((e: KeyboardEvent) => {
    if (!showLightbox) return;
    const focusableElements = Array.from(
      document.querySelectorAll<HTMLElement>(
        '#lightbox-overlay button, #lightbox-overlay [href], #lightbox-overlay input, #lightbox-overlay select, #lightbox-overlay textarea, #lightbox-overlay [tabindex]:not([tabindex="-1"])'
      )
    );
    const firstElement = focusableElements[0];
    const lastElement = focusableElements[focusableElements.length - 1];
    if (e.key === 'Tab') {
      if (e.shiftKey) {
        if (document.activeElement === firstElement) {
          lastElement.focus();
          e.preventDefault();
        }
      } else {
        if (document.activeElement === lastElement) {
          firstElement.focus();
          e.preventDefault();
        }
      }
    }
  }, [showLightbox]);

  // Context Menu Functions
  const showContextMenu = useCallback((e: React.MouseEvent, items: { label: string; action: string; payload?: any }[]) => {
    e.preventDefault();
    setIsContextMenuVisible(true);
    setContextMenuItems(items);
    // Initial position
    let x = e.clientX;
    let y = e.clientY;
    setContextMenuPosition({ x, y });
    // Adjust position after render using ref for accurate measurement
    requestAnimationFrame(() => {
      if (contextMenuRef.current) {
        const rect = contextMenuRef.current.getBoundingClientRect();
        const { innerWidth, innerHeight } = window;
        if (x + rect.width > innerWidth) x = innerWidth - rect.width - 5;
        if (y + rect.height > innerHeight) y = innerHeight - rect.height - 5;
        setContextMenuPosition({ x, y });
      }
    });
  }, []);

  const hideContextMenu = useCallback(() => {
    setIsContextMenuVisible(false);
    setContextMenuItems([]);
  }, []);

  const handleContextMenuItemClick = useCallback((action: string, payload: any) => {
    hideContextMenu();
    switch (action) {
      case 'download-gallery-asset':
        const galleryAssets: GalleryAsset[] = JSON.parse(localStorage.getItem('gallery') || '[]');
        const asset = galleryAssets.find(a => a.id === payload.assetId);
        if (asset) {
          const link = document.createElement('a');
          link.href = asset.thumbnail;
          link.download = `letterblack_gallery_asset_${asset.id}.${asset.originalMimeType?.split('/')[1] || 'bin'}`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          UI.Feedback.showToast(`Downloading gallery asset!`);
          eventBus.emit('agentLog', `Gallery asset '${asset.id}' downloaded.`);
        } else {
          UI.Feedback.showToast("Asset not found for download.", "error");
          eventBus.emit('agentLog', `Attempted to download unknown asset '${payload.assetId}'.`);
        }
        break;
      case 'add-node':
        // If context menu provided canvas coordinates, spawn node at that position
        const px = payload?.pointer?.canvasX;
        const py = payload?.pointer?.canvasY;
        const spawnX = typeof px === 'number' ? px : 150;
        const spawnY = typeof py === 'number' ? py : 150;

        // Choose default properties based on node type
        const defaultProperties: PromptNodeProperties | GenerativeNodeProperties | VideoGenNodeProperties =
          payload?.type === 'Generative'
            ? ({ generationStatus: 'idle' } as GenerativeNodeProperties)
            : payload?.type === 'VideoGen'
            ? ({ generationStatus: 'idle' } as VideoGenNodeProperties)
            : ({ promptText: 'New Prompt' } as PromptNodeProperties);

        // If the context menu action includes a nodeId, attempt to place the new node adjacent
        // to the referenced node (to the right and slightly lower) so it doesn't overlap the original
        if (payload?.nodeId) {
          const refNode = stateManager.getUIState().nodes.find(n => n.id === payload.nodeId);
          if (refNode) {
            const offset = 260; // 250 width + 10px spacing
            const verticalOffset = 20;
            stateManager.actions.addNode({
              id: `node-${Date.now()}`,
              type: payload.type,
              x: refNode.x + offset,
              y: refNode.y + verticalOffset,
              properties: defaultProperties,
            });
            break;
          }
        }

        stateManager.actions.addNode({
          id: `node-${Date.now()}`,
          type: payload.type,
          x: spawnX,
          y: spawnY,
          properties: defaultProperties,
        });
        break;
      case 'delete-node':
        setNodeToDelete(payload.nodeId);
        setIsDeleteModalOpen(true);
        break;
      case 'rename-asset':
        const nodeForRename = uiState.nodes.find(n => n.assets?.some(a => a.id === payload.assetId));
        if (nodeForRename) {
          const assetForRename = nodeForRename.assets?.find(a => a.id === payload.assetId);
          if (assetForRename) {
            setAssetToRename({ nodeId: nodeForRename.id, assetId: payload.assetId, currentName: assetForRename.name || '' });
            setNewAssetName(assetForRename.name || '');
            setIsRenameModalOpen(true);
          }
        }
        break;
      case 'delete-asset':
        const node = uiState.nodes.find(n => n.assets?.some(a => a.id === payload.assetId));
        if (node) {
          const newAssets = node.assets?.filter(a => a.id !== payload.assetId);
          stateManager.actions.updateNode(node.id, { assets: newAssets });
        }
        break;
      case 'reset-view':
        stateManager.actions.setCanvasOffset({ x: 0, y: 0 });
        stateManager.actions.setCanvasScale(1);
        break;
      case 'delete-connection':
        stateManager.actions.deleteConnection(payload.connId);
        UI.Feedback.showToast('Connection deleted', 'info');
        break;
      default:
        break;
    }
  }, [hideContextMenu, uiState.nodes]);

  // Global Event Listeners for Escape key and Context Menu
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showLightbox) closeLightbox();
        if (isContextMenuVisible) hideContextMenu();
      }
      if (e.ctrlKey && e.key === "'") {
        stateManager.actions.toggleAgentPanelOpen();
      }
    };

    const handleClickOutside = () => {
      if (isContextMenuVisible) hideContextMenu();
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('click', handleClickOutside);
    document.addEventListener('keydown', lightboxFocusTrap);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('click', handleClickOutside);
      document.removeEventListener('keydown', lightboxFocusTrap);
    };
  }, [showLightbox, closeLightbox, isContextMenuVisible, hideContextMenu, lightboxFocusTrap]);

  // Agent Panel Resizing logic
  const [isResizing, setIsResizing] = useState(false);
  const [initialPanelWidth, setInitialPanelWidth] = useState(0);
  const [initialMouseX, setInitialMouseX] = useState(0);

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
    setInitialMouseX(e.clientX);
    setInitialPanelWidth(uiState.agentPanelWidth);
    document.body.classList.add('resizing-agent-panel');
  };

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!isResizing) return;
    const dx = initialMouseX - e.clientX;
    const newWidth = initialPanelWidth + dx;
    stateManager.actions.setAgentPanelWidth(newWidth);
    // Update CSS variable for dynamic workspace padding
    document.documentElement.style.setProperty('--agent-panel-width', `${newWidth}px`);
    // Persist agent panel width
    localStorage.setItem('LB_AgentPanelWidth', newWidth.toString());
  }, [isResizing, initialMouseX, initialPanelWidth]);

  const handleMouseUp = useCallback(() => {
    if (isResizing) {
      setIsResizing(false);
      document.body.classList.remove('resizing-agent-panel');
    }
  }, [isResizing]);

  useEffect(() => {
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [handleMouseMove, handleMouseUp]);

  // Determine which main content to display based on currentWorkspaceContext
  const renderMainContent = () => {
    switch (uiState.currentWorkspaceContext) {
      case 'Home':
        return (
          <div className="simple-welcome-container">
            <h1>Welcome to LETTERBLACK GenEdit</h1>
            <p>Start creating by managing your Gallery or exploring Generative Space.</p>
            <div className="welcome-actions">
              <button 
                id="go-to-auto-agents-btn" 
                className="create-btn" 
                onClick={() => stateManager.actions.triggerUIAction('openPanel', { panelName: 'Generative Space' })}
              >
                <svg className="icon" viewBox="0 0 24 24">
                  <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path>
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
                  <line x1="12" x2="12" y1="19" y2="22"></line>
                </svg>
                <span>Auto Agents</span>
              </button>
              <button 
                id="go-to-gallery-btn" 
                className="create-btn" 
                onClick={() => stateManager.actions.triggerUIAction('openPanel', { panelName: 'Gallery' })}
              >
                <svg className="icon" viewBox="0 0 24 24">
                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                  <circle cx="8.5" cy="8.5" r="1.5"></circle>
                  <polyline points="21 15 16 10 5 21"></polyline>
                </svg>
                <span>View Gallery</span>
              </button>
            </div>
          </div>
        );
      case 'Gallery':
        return (
          <Suspense fallback={<div>Loading Gallery...</div>}>
            <Gallery openLightbox={openLightbox} showContextMenu={showContextMenu} />
          </Suspense>
        );
      case 'Setup APIs':
        return (
          <div id="setup-apis-container">
            <div className="empty-state">
              <h1>Setup APIs</h1>
              <p>Configure your API keys here.</p>
            </div>
          </div>
        );
      case 'Generative Space':
        return (
          <>
            <WorkspaceSettings />
            <NodeCanvas 
              showContextMenu={showContextMenu} 
              workspaceSettings={uiState.workspaceSettings} 
            />
            <div className="storyboard-timeline-wrapper">
              <Storyboard />
              {uiState.timelineOpen && (
                <Suspense fallback={<div>Loading Timeline...</div>}>
                  <Timeline />
                </Suspense>
              )}
            </div>
          </>
        );
      default:
        return (
          <div className="simple-welcome-container">
            <h1>Welcome to LETTERBLACK GenEdit</h1>
            <p>Start creating by managing your Gallery or exploring Generative Space.</p>
            <div className="welcome-actions">
              <button 
                id="go-to-auto-agents-btn" 
                className="create-btn" 
                onClick={() => stateManager.actions.triggerUIAction('openPanel', { panelName: 'Generative Space' })}
              >
                <svg className="icon" viewBox="0 0 24 24">
                  <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path>
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
                  <line x1="12" x2="12" y1="19" y2="22"></line>
                </svg>
                <span>Auto Agents</span>
              </button>
              <button 
                id="go-to-gallery-btn" 
                className="create-btn" 
                onClick={() => stateManager.actions.triggerUIAction('openPanel', { panelName: 'Gallery' })}
              >
                <svg className="icon" viewBox="0 0 24 24">
                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                  <circle cx="8.5" cy="8.5" r="1.5"></circle>
                  <polyline points="21 15 16 10 5 21"></polyline>
                </svg>
                <span>View Gallery</span>
              </button>
            </div>
          </div>
        );
    }
  };

  // Modal Handlers
  const handleConfirmDelete = () => {
    if (nodeToDelete) {
      stateManager.actions.deleteNode(nodeToDelete);
      setNodeToDelete(null);
    }
    setIsDeleteModalOpen(false);
  };

  const handleConfirmDeleteWithAssets = () => {
    if (nodeToDeleteWithAssets?.nodeId) {
      stateManager.actions.deleteNode(nodeToDeleteWithAssets.nodeId);
    }
    setIsDeleteWithAssetsModalOpen(false);
  };

  const handleConfirmRename = () => {
    if (assetToRename && newAssetName.trim()) {
      const node = uiState.nodes.find(n => n.id === assetToRename.nodeId);
      if (node) {
        const newAssets = node.assets?.map(a => 
          a.id === assetToRename.assetId ? { ...a, name: newAssetName.trim() } : a
        );
        stateManager.actions.updateNode(node.id, { assets: newAssets });
        UI.Feedback.showToast('Asset renamed successfully', 'success');
      }
    }
    setIsRenameModalOpen(false);
    setAssetToRename(null);
    setNewAssetName('');
  };

  // Dev testing functions
  const runMockGenerations = useCallback(() => {
    UI.Feedback.showToast('Mock generation started...', 'info');
    stateManager.actions.addAgentLog('Running mock asset generation');
    // Simulate generating assets
    setTimeout(() => {
      UI.Feedback.showToast('Mock generation complete!', 'success');
      stateManager.actions.addAgentLog('Mock generation completed');
    }, 2000);
  }, []);

  const runAxeAudit = useCallback(() => {
    UI.Feedback.showToast('Running accessibility audit...', 'info');
    axe.run((results: any) => {
      const violations = results.violations.length;
      const passes = results.passes.length;
      stateManager.actions.addAgentLog(`Accessibility audit: ${passes} passes, ${violations} violations`);
      const toastType = violations > 0 ? 'error' : 'success';
      UI.Feedback.showToast(`A11y audit complete: ${violations} violations found`, toastType);
      console.log('Axe audit results:', results);
    });
  }, []);

  // Dev tools refs + focus management for accessibility
  const devToggleBtnRef = useRef<HTMLButtonElement | null>(null);
  const devToolbarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (showTestButtons) {
      // Move focus into the toolbar so keyboard users can act on tools immediately
      requestAnimationFrame(() => {
        const firstBtn = devToolbarRef.current?.querySelector<HTMLButtonElement>('button');
        firstBtn?.focus();
      });
    } else {
      // Return focus to toggle button when toolbar closes
      devToggleBtnRef.current?.focus();
    }
  }, [showTestButtons]);

  return (
    <div id="app-container">
      <Header isSaved={isSaved} />
      
      <div 
        className={`main-layout ${!uiState.sidebarOpen ? 'collapsed' : ''} view-${uiState.currentWorkspaceContext.toLowerCase().replace(/\s+/g, '-')}`}
      >
        <Sidebar />
        <main id="main-content">
          {renderMainContent()}
        </main>

        {/* Dev Tools Toggle Button */}
        <button
          ref={devToggleBtnRef}
          className="dev-tools-toggle"
          onClick={() => setShowTestButtons(prev => !prev)}
          aria-controls="dev-toolbar"
          style={{
            position: 'fixed',
            bottom: '10px',
            right: '10px',
            backgroundColor: 'rgba(0,0,0,0.8)',
            color: 'white',
            padding: '6px 10px',
            borderRadius: '6px',
            fontSize: '12px',
            transition: 'bottom 0.3s ease'
          }}
        >
          {showTestButtons ? '▼ Dev Tools' : '▲ Dev Tools'}
        </button>

        {/* Dev Toolbar */}
        {showTestButtons && (
          <div 
            ref={devToolbarRef}
            className="dev-toolbar"
            style={{ fontSize: '12px', cursor: 'pointer' }}
          >
            <button onClick={runMockGenerations}>Mock Generate</button>
            <button onClick={() => AICore.encryptKey('test-key').then(e => console.log('Encrypted:', e))}>
              Test Encrypt
            </button>
            <button onClick={() => AICore.decryptKey(btoa('test-key')).then(d => console.log('Decrypted:', d))}>
              Test Decrypt
            </button>
            <button onClick={runAxeAudit}>A11y Audit</button>
          </div>
        )}

        {/* Agent Panel Resizer and LiveAgent */}
        {uiState.agentPanelOpen && (
          <div 
            id="agent-resizer" 
            onMouseDown={handleMouseDown}
            style={{ cursor: 'col-resize' }} // Add resize cursor
          />
        )}
        {uiState.agentPanelOpen && (
          <div 
            id="live-agent-panel" 
            style={{ width: `${uiState.agentPanelWidth}px` }} 
            aria-hidden={!uiState.agentPanelOpen}
          >
            <Suspense fallback={<div>Loading Live Agent...</div>}>
              <LiveAgent agentState={agentState} uiState={uiState} />
            </Suspense>
          </div>
        )}

        {/* Agent Floating Icon */}
        {!uiState.agentPanelOpen && (
          <div 
            id="agent-floating-icon" 
            onClick={() => stateManager.actions.toggleAgentPanelOpen()}
            style={{
              position: 'fixed',
              bottom: '20px',
              right: '20px',
              backgroundColor: '#007bff',
              color: 'white',
              padding: '6px 12px',
              borderRadius: '6px',
              cursor: 'pointer'
            }}
          >
            <svg viewBox="0 0 24 24">
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path>
              <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
              <line x1="12" x2="12" y1="19" y2="22"></line>
            </svg>
          </div>
        )}

        {/* Agent Unread Indicator */}
        <div
          id="agent-unread-indicator"
          className={uiState.unreadAgentMessagesCount > 0 && !uiState.agentPanelOpen ? 'unread' : 'hidden'}
          role="status"
          aria-live="polite"
          tabIndex={0}
          onClick={() => stateManager.actions.toggleAgentPanelOpen()}
          style={{
            position: 'fixed',
            bottom: '20px',
            right: '20px',
            backgroundColor: '#dc3545',
            color: 'white',
            padding: '4px 8px',
            borderRadius: '4px',
            cursor: 'pointer'
          }}
        >
          <span className="icon">💬</span>
          <span className="count">{uiState.unreadAgentMessagesCount}</span> new message(s)
        </div>

        {/* Lightbox Overlay */}
        {showLightbox && lightboxContent && (
          <div 
            id="lightbox-overlay" 
            role="dialog" 
            aria-modal="true" 
            aria-labelledby="lightbox-title"
            onClick={closeLightbox}
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: 'rgba(0,0,0,0.8)',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center'
            }}
          >
            <h2 id="lightbox-title" className="visually-hidden">Asset Preview</h2>
            
            <div 
              id="lightbox-content" 
              onClick={(e) => e.stopPropagation()}
              style={{
                margin: 'auto',
                maxWidth: '90%',
                maxHeight: '90%'
              }}
            >
              {lightboxContent.type === 'image' && (
                <img 
                  id="lightbox-image" 
                  src={lightboxContent.src} 
                  alt="Asset preview" 
                  style={{ maxWidth: '100%', maxHeight: '100%' }}
                />
              )}
              {lightboxContent.type === 'video' && (
                <video 
                  id="lightbox-video" 
                  src={lightboxContent.src} 
                  controls 
                  autoPlay 
                  style={{ maxWidth: '100%', maxHeight: '100%' }}
                />
              )}
              {lightboxContent.type === 'audio' && (
                <audio 
                  id="lightbox-audio" 
                  src={lightboxContent.src} 
                  controls 
                  autoPlay 
                />
              )}
            </div>

            <button 
              id="lightbox-close" 
              aria-label="Close preview" 
              onClick={closeLightbox}
              style={{
                position: 'absolute',
                top: '20px',
                right: '20px',
                fontSize: '24px',
                background: 'none',
                border: 'none',
                cursor: 'pointer'
              }}
            >
              ×
            </button>

            {lightboxContent && (
              <button 
                id="lightbox-send-to-timeline" 
                onClick={() => {
                  eventBus.emit('addClip', { 
                    clipData: {
                      assetId: lightboxContent.src, 
                      type: lightboxContent.type, 
                      start: 0, 
                      duration: 4
                    },
                    assetId: lightboxContent.src, 
                    type: lightboxContent.type, 
                    start: 0, 
                    duration: 4 
                  });
                  closeLightbox();
                }}
                style={{
                  position: 'absolute',
                  bottom: '20px',
                  right: '20px',
                  padding: '6px 12px',
                  backgroundColor: '#007bff',
                  color: 'white',
                  borderRadius: '4px',
                  cursor: 'pointer'
                }}
              >
                Send to Timeline
              </button>
            )}
          </div>
        )}

        {/* Custom Context Menu */}
        {isContextMenuVisible && (
          <div 
            id="context-menu-backdrop" 
            onClick={hideContextMenu}
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: 'rgba(0,0,0,0.5)'
            }}
          />
        )}
        {isContextMenuVisible && (
          <div
            ref={contextMenuRef}
            id="custom-context-menu"
            role="menu"
            tabIndex={-1}
            onContextMenu={(e) => e.preventDefault()}
          >
            {contextMenuItems.map((item, index) => (
              <button
                key={index}
                role="menuitem"
                className="context-menu-item"
                onClick={() => handleContextMenuItemClick(item.action, item.payload)}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}

        {/* Delete Confirmation Modal */}
        <Modal
          isOpen={isDeleteModalOpen}
          onClose={() => setIsDeleteModalOpen(false)}
          title="Confirm Deletion"
          footer={
            <>
              <button 
                className="btn-secondary" 
                onClick={() => setIsDeleteModalOpen(false)}
              >
                Cancel
              </button>
              <button 
                className="btn-primary" 
                onClick={handleConfirmDelete}
              >
                Delete
              </button>
            </>
          }
        >
          <p>Are you sure you want to delete this node? This action cannot be undone.</p>
        </Modal>

        {/* Delete With Assets Confirmation Modal */}
        <Modal
          isOpen={isDeleteWithAssetsModalOpen}
          onClose={() => setIsDeleteWithAssetsModalOpen(false)}
          title="Confirm Deletion"
          footer={
            <>
              <button 
                className="btn-secondary" 
                onClick={() => setIsDeleteWithAssetsModalOpen(false)}
              >
                Cancel
              </button>
              <button 
                className="btn-primary" 
                onClick={handleConfirmDeleteWithAssets}
              >
                Delete Anyway
              </button>
            </>
          }
        >
          <p>{nodeToDeleteWithAssets?.message || 'Are you sure you want to delete this node and its linked assets? This action cannot be undone.'}</p>
        </Modal>

        {/* Rename Asset Modal */}
        <Modal
          isOpen={isRenameModalOpen}
          onClose={() => {
            setIsRenameModalOpen(false);
            setAssetToRename(null);
            setNewAssetName('');
          }}
          title="Rename Asset"
          footer={
            <>
              <button 
                className="btn-secondary" 
                onClick={() => {
                  setIsRenameModalOpen(false);
                  setAssetToRename(null);
                  setNewAssetName('');
                }}
              >
                Cancel
              </button>
              <button 
                className="btn-primary" 
                onClick={handleConfirmRename} 
                disabled={!newAssetName.trim()}
              >
                Rename
              </button>
            </>
          }
        >
          <div style={{ padding: '1rem 0' }}>
            <label 
              htmlFor="asset-name-input" 
              style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}
            >
              New Asset Name:
            </label>
            <input
              id="asset-name-input"
              type="text"
              value={newAssetName}
              onChange={(e) => setNewAssetName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newAssetName.trim()) {
                  handleConfirmRename();
                }
              }}
              autoFocus
              style={{
                width: '100%',
                padding: '0.5rem',
                fontSize: '14px',
                border: '1px solid #ccc',
                borderRadius: '4px'
              }}
              aria-label="Enter new asset name"
            />
          </div>
        </Modal>

        {/* System Logs Modal */}
        <SystemLogsModal
          isOpen={isSystemLogsModalOpen}
          onClose={() => setIsSystemLogsModalOpen(false)}
          errors={uiState.errors}
        />

        {/* Export Modal */}
        <Suspense fallback={<div>Loading Export Modal...</div>}>
          <ExportModal
            isOpen={isExportModalOpen}
            onClose={() => setIsExportModalOpen(false)}
          />
        </Suspense>

        {/* Performance Metrics Overlay */}
        {process.env.NODE_ENV === 'development' && (
          <div 
            className="perf-monitor" 
            style={{
              position: 'fixed',
              bottom: '10px',
              right: '10px',
              backgroundColor: 'rgba(0,0,0,0.8)',
              color: 'white',
              padding: '6px 10px',
              borderRadius: '6px',
              fontSize: '11px',
              zIndex: 10000,
              opacity: 0.3,
              transition: 'opacity 0.3s ease',
              cursor: 'pointer'
            }}
            onMouseEnter={(e) => (e.currentTarget.style.opacity = '1')}
            onMouseLeave={(e) => (e.currentTarget.style.opacity = '0.3')}
            role="status"
            aria-live="polite"
            aria-label="Performance metrics monitor"
          >
            <div style={{ color: fps >= 45 ? 'limegreen' : fps >= 30 ? 'orange' : 'red' }}>
              ⏱ FPS: {fps}
            </div>
            <div>💾 Mem: {memoryUsage} MB</div>
          </div>
        )}

        {/* UI Agent Status Indicator */}
        {process.env.NODE_ENV === 'development' && (
          <div 
            id="ui-agent-status" 
            className={fps > 55 ? 'ok' : 'watch'}
            style={{
              position: 'fixed',
              top: '10px',
              right: '120px',
              background: 'rgba(32,32,32,0.8)',
              padding: '6px 10px',
              borderRadius: '6px',
              fontSize: '11px',
              color: '#fff',
              zIndex: 10000,
              borderLeft: fps > 55 ? '3px solid lime' : '3px solid orange',
              cursor: 'pointer'
            }}
            role="status"
            aria-live="polite"
            aria-label="UI Agent status"
          >
            <div>UI Agent Active</div>
            <div>Mode: {process.env.NODE_ENV}</div>
          </div>
        )}
      </div>
    </div>
  );
};

export default App;