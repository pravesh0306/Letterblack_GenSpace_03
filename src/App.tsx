import React, { useEffect, useState, useRef, useCallback, lazy, Suspense } from 'react';
import Header from './components/Header/Header';
import Sidebar from './components/Sidebar/Sidebar';
import NodeCanvas from './components/NodeCanvas/NodeCanvas';
import RightPanel from './components/RightPanel/RightPanel';
import WorkspaceSettings from './components/WorkspaceSettings/WorkspaceSettings';
import Storyboard from './components/Storyboard/Storyboard';
// import Timeline from './components/Timeline/Timeline'; // Lazy loaded
// import Gallery from './components/Gallery/Gallery'; // Lazy loaded
// import LiveAgent from './components/LiveAgent/LiveAgent'; // Lazy loaded

// Lazy loaded components
const Gallery = lazy(() => import('./components/Gallery/Gallery'));
const LiveAgent = lazy(() => import('./components/LiveAgent/LiveAgent'));
const Timeline = lazy(() => import('./components/Timeline/Timeline'));
const ExportModal = lazy(() => import('./components/ExportModal/ExportModal'));

// Import state management and event bus
import { stateManager, UIState, AgentState, GalleryAsset } from './core/stateManager';
import { AICore } from './core/apiHandler'; // Import AICore for testing
import Modal from './components/Modal/Modal';
import SystemLogsModal from './components/SystemLogsModal/SystemLogsModal';
import { eventBus, ErrorEvent as CustomErrorEvent } from './core/eventBus';
import { debounce } from './core/utils';
import { UI } from './utils/toast';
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
  const [fps, setFps] = useState(0);
  const [memoryUsage, setMemoryUsage] = useState(0);
  
  // Lightbox state
  const [showLightbox, setShowLightbox] = useState(false);
  const [lightboxContent, setLightboxContent] = useState<{ src: string; type: 'image' | 'video' | 'audio' } | null>(null);
  const previouslyFocusedElement = useRef<HTMLElement | null>(null);
  
  // Body scroll lock for lightbox
  useEffect(() => {
    document.body.style.overflow = showLightbox ? 'hidden' : '';
  }, [showLightbox]);
  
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
  const debouncedSave = useCallback(debounce((state: UIState) => {
    localStorage.setItem('LB_AutoSave', JSON.stringify(state));
    setIsSaved(true);
  }, 1500), []);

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
      if (window.confirm(recoveryMessage || 'Restore previous session?')) {
        stateManager.setUIState(JSON.parse(projectToLoad));
        UI.Feedback.showToast('Session restored.', 'success');
      } else if (manuallySavedProject && projectToLoad !== manuallySavedProject) {
        // If user declined auto-save, and a manual save exists and is different, load manual save
        stateManager.setUIState(JSON.parse(manuallySavedProject));
        UI.Feedback.showToast('Loaded manually saved project.', 'info');
      }
    }

    // Global UI Hooks
    eventBus.on('nodeAdded', (data: { type: string }) => {
      stateManager.actions.addAgentLog(`Node added: ${data.type}`);
    });
    eventBus.on('timelineUpdated', debounce((message: string) => {
      stateManager.actions.addAgentLog(message);
    }, 500));
    eventBus.on('assetCreated', (data: { nodeId: string }) => {
      stateManager.actions.addAgentLog(`Asset created for node: ${data.nodeId}`);
    });
    eventBus.on('exportStarted', () => {
      stateManager.actions.addAgentLog('Export started...');
    });
    eventBus.on('exportFinished', () => {
      stateManager.actions.addAgentLog('Export finished.');
    });
    eventBus.on('workspaceSettingsChanged', (settings: any) => {
      const changedSettings = Object.keys(settings).map(key => `${key}: ${settings[key]}`).join(', ');
      stateManager.actions.addAgentLog(`Workspace settings changed: ${changedSettings}`);
    });

    eventBus.on('agentLog', (message: string) => {
      stateManager.actions.addAgentLog(message);
    });
    eventBus.on('timelineUpdate', (message: string) => {
      stateManager.actions.addAgentLog(message);
    });
    eventBus.on('workspaceSettingChange', (message: string) => {
      stateManager.actions.addAgentLog(message);
    });
    eventBus.on('error', (error: CustomErrorEvent) => {
      // 1. Show toast
      const toastType = (error.type === 'critical' || error.type === 'validation') ? 'error' : 'info';
      UI.Feedback.showToast(error.message, toastType);

      // 2. Log to agent
      stateManager.actions.addAgentLog(`Error (${error.type}): ${error.message}`);

      // 3. Log to console
      console.error(`[${error.type}] ${error.message}`, error.context || '');

      // 4. Add to stateManager errors
      stateManager.actions.addError(error);
    });

    eventBus.on('confirmDeleteNodeWithAssets', (payload: { nodeId: string; message: string }) => {
      setNodeToDeleteWithAssets(payload);
      setIsDeleteWithAssetsModalOpen(true);
    });

    eventBus.on('toggleSystemLogsModal', () => {
      setIsSystemLogsModalOpen(prevState => !prevState);
    });

    eventBus.on('openExportModal', () => {
      setIsExportModalOpen(true);
    });

    eventBus.on('projectExport', (message: string) => {
      stateManager.actions.addAgentLog(message);
      UI.Feedback.showToast(message, 'success'); // Now UI.Feedback is available globally
      stateManager.actions.addAgentMessage('agent', 'Your project has been successfully exported. Would you like to do anything else?', [
        { label: 'Start New Node', type: 'addNode', payload: { nodeType: 'Generative' } },
        { label: 'View Gallery', type: 'openPanel', payload: { panelName: 'Gallery' } }
      ]);
    });


    return () => {
      unsubscribe();
      eventBus.off('nodeAdded', () => {});
      eventBus.off('timelineUpdated', () => {});
      eventBus.off('assetCreated', () => {});
      eventBus.off('exportStarted', () => {});
      eventBus.off('exportFinished', () => {});
      eventBus.off('workspaceSettingsChanged', () => {});
      eventBus.off('agentLog', () => {}); // Clean up event bus listeners
      eventBus.off('timelineUpdate', () => {});
      eventBus.off('workspaceSettingChange', () => {});
      eventBus.off('projectExport', () => {});
      eventBus.off('error', () => {});
      eventBus.off('confirmDeleteNodeWithAssets', () => {});
    };
  }, [debouncedSave, agentState.chatHistory.length]);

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
    setTimeout(() => {
      if (contextMenuRef.current) {
        const rect = contextMenuRef.current.getBoundingClientRect();
        const { innerWidth, innerHeight } = window;
        if (x + rect.width > innerWidth) x = innerWidth - rect.width - 5;
        if (y + rect.height > innerHeight) y = innerHeight - rect.height - 5;
        setContextMenuPosition({ x, y });
      }
    }, 0);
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
        stateManager.actions.addNode({
          id: `node-${Date.now()}`,
          type: payload.type,
          x: 150,
          y: 150,
          properties: { promptText: 'New Prompt' },
        });
        break;
      case 'delete-node':
        setNodeToDelete(payload.nodeId);
        setIsDeleteModalOpen(true);
        break;
      case 'duplicate-node':
        stateManager.actions.duplicateNode(payload.nodeId);
        break;
      case 'rename-asset':
        const newName = prompt('Enter new name for the asset:');
        if (newName) {
          const node = uiState.nodes.find(n => n.assets?.some(a => a.id === payload.assetId));
          if (node) {
            const newAssets = node.assets?.map(a => a.id === payload.assetId ? { ...a, name: newName } : a);
            stateManager.actions.updateNode(node.id, { assets: newAssets });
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
      default:
        break;
    }
  }, [hideContextMenu, uiState.nodes]);

  // Global Event Listeners for Escape key and Context Menu
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showLightbox) {
          closeLightbox();
        }
        if (isContextMenuVisible) {
          hideContextMenu();
        }
      }
      if (e.ctrlKey && e.key === "'") {
        stateManager.actions.toggleAgentPanelOpen();
      }
    };

    const handleClickOutside = () => {
      if (isContextMenuVisible) {
        hideContextMenu();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('click', handleClickOutside);
    document.addEventListener('keydown', lightboxFocusTrap); // For lightbox focus trap

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('click', handleClickOutside);
      document.removeEventListener('keydown', lightboxFocusTrap);
    };
  }, [showLightbox, showContextMenu, closeLightbox, hideContextMenu, lightboxFocusTrap]);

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
            <p>Start creating by engaging with the Live Agent or managing your Gallery.</p>
            <div className="welcome-actions">
              <button id="go-to-live-agent-btn" className="create-btn" onClick={() => stateManager.actions.triggerUIAction('openPanel', { panelName: 'Live Agent' })}>
                <svg className="icon" viewBox="0 0 24 24"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" x2="12" y1="19" y2="22"></line></svg>
                <span>Try Live Agent</span>
              </button>
              <button id="go-to-gallery-btn" className="create-btn" onClick={() => stateManager.actions.triggerUIAction('openPanel', { panelName: 'Gallery' })}>
                <svg className="icon" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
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
      case 'Generative Space': // Assuming NodeCanvas is the Generative Space
        return (
          <>
            <WorkspaceSettings />
            <NodeCanvas showContextMenu={showContextMenu} workspaceSettings={uiState.workspaceSettings} />
            <RightPanel />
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
            <p>Start creating by engaging with the Live Agent or managing your Gallery.</p>
            <div className="welcome-actions">
              <button id="go-to-live-agent-btn" className="create-btn" onClick={() => stateManager.actions.triggerUIAction('openPanel', { panelName: 'Live Agent' })}>
                <svg className="icon" viewBox="0 0 24 24"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" x2="12" y1="19" y2="22"></line></svg>
                <span>Try Live Agent</span>
              </button>
              <button id="go-to-gallery-btn" className="create-btn" onClick={() => stateManager.actions.triggerUIAction('openPanel', { panelName: 'Gallery' })}>
                <svg className="icon" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
                <span>View Gallery</span>
              </button>
            </div>
          </div>
        );
    }
  };

  const handleConfirmDelete = () => {
    if (nodeToDelete) {
      stateManager.actions.deleteNode(nodeToDelete);
      setNodeToDelete(null);
    }
    setIsDeleteModalOpen(false);
  };

  const handleConfirmDeleteWithAssets = () => {
    if (nodeToDeleteWithAssets) {
      stateManager.actions.deleteNode(nodeToDeleteWithAssets.nodeId);
      setNodeToDeleteWithAssets(null);
    }
    setIsDeleteWithAssetsModalOpen(false);
  };

  const runMockGenerations = async () => {
    console.log('Running mock generations...');
    try {
      // Simulate image generation
      const imageResult = await AICore.generateImage('A futuristic city', { style: 'cyberpunk' });
      console.log('Mock Image Generation Result:', imageResult);

      // Simulate video generation
      const videoResult = await AICore.generateVideo({ prompt: 'A serene landscape', duration: 10 });
      console.log('Mock Video Generation Result:', videoResult);
      
      UI.Feedback.showToast('Mock generations completed!', 'success');
    } catch (error: any) {
      console.error('Mock generations failed:', error);
      UI.Feedback.showToast('Mock generations failed. Check console.', 'error');
    }
  };

  const runAxeAudit = async () => {
    console.log('Running accessibility audit...');
    stateManager.actions.addAgentLog('Running accessibility audit...');
    try {
      const results = await axe.run(document.body);
      if (results.violations.length > 0) {
        console.warn('Accessibility Violations:', results.violations);
        stateManager.actions.addAgentLog(`Accessibility audit found ${results.violations.length} violations.`);
        results.violations.forEach((violation: axe.Result) => {
          stateManager.actions.addError({
            type: 'accessibility',
            message: `A11y Violation: ${violation.help} (Impact: ${violation.impact})`,
            context: { violation },
          });
        });
        UI.Feedback.showToast(`Accessibility audit found ${results.violations.length} violations. Check System Logs.`, 'error');
      } else {
        console.log('No accessibility violations found.');
        stateManager.actions.addAgentLog('No accessibility violations found.');
        UI.Feedback.showToast('Accessibility audit passed with no violations!', 'success');
      }
    } catch (error: any) {
      console.error('Axe audit failed:', error);
      stateManager.actions.addAgentLog(`Accessibility audit failed: ${error.message}`);
      stateManager.actions.addError({
        type: 'accessibility',
        message: `A11y Audit Failed: ${error.message}`,
        context: { error },
      });
      UI.Feedback.showToast('Accessibility audit failed. Check System Logs.', 'error');
    }
  };

  return (
    <div id="app-container">
      <Header isSaved={isSaved} />
      <div className={`main-layout ${uiState.sidebarOpen ? '' : 'collapsed'} view-${uiState.currentWorkspaceContext.toLowerCase().replace(/\s+/g, '-')}`}>
        <Sidebar />
        <main id="main-content" role="main" aria-live="polite">
          {renderMainContent()}
        </main>

        {/* Developer Toolbar */}
        <button 
          onClick={() => setShowTestButtons(!showTestButtons)} 
          style={{ 
            position: 'fixed', 
            bottom: showTestButtons ? '50px' : '10px',
            left: '10px', 
            zIndex: 10001,
            padding: '8px 12px',
            backgroundColor: '#6200ea',
            color: 'white',
            border: 'none',
            borderRadius: '4px',
            cursor: 'pointer',
            fontSize: '12px',
            transition: 'bottom 0.3s ease'
          }}
        >
          {showTestButtons ? '▼ Dev Tools' : '▲ Dev Tools'}
        </button>
        {showTestButtons && (
          <div className="dev-toolbar">
            <button onClick={runMockGenerations}>Mock Generate</button>
            <button onClick={() => AICore.encryptKey('test-key').then(e => console.log('Encrypted:', e))}>Test Encrypt</button>
            <button onClick={() => AICore.decryptKey(btoa('test-key')).then(d => console.log('Decrypted:', d))}>Test Decrypt</button>
            <button onClick={runAxeAudit}>A11y Audit</button>
          </div>
        )}

        {uiState.agentPanelOpen && (
          <div id="agent-resizer" onMouseDown={handleMouseDown}></div>
        )}
        {uiState.agentPanelOpen && (
          <div id="live-agent-panel" style={{ width: uiState.agentPanelWidth }} aria-hidden={!uiState.agentPanelOpen}>
            <Suspense fallback={<div>Loading Live Agent...</div>}>
              <LiveAgent agentState={agentState} uiState={uiState} />
            </Suspense>
          </div>
        )}
      </div>

      {/* Global UI elements that are not part of the main layout flow */}
      {!uiState.agentPanelOpen && (
        <div id="agent-floating-icon" onClick={stateManager.actions.toggleAgentPanelOpen}>
          <svg viewBox="0 0 24 24"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" x2="12" y1="19" y2="22"></line></svg>
        </div>
      )}
      <div id="agent-unread-indicator" className={uiState.unreadAgentMessagesCount > 0 && !uiState.agentPanelOpen ? '' : 'hidden'} role="status" aria-live="polite" tabIndex={0} onClick={() => stateManager.actions.toggleAgentPanelOpen()}>
        <span className="icon">💬</span> <span className="count">{uiState.unreadAgentMessagesCount}</span> new message(s)
      </div>

      {/* Lightbox Overlay */}
      {showLightbox && lightboxContent && (
        <div id="lightbox-overlay" role="dialog" aria-modal="true" aria-labelledby="lightbox-title" onClick={closeLightbox}>
          <h2 id="lightbox-title" className="visually-hidden">Asset Preview</h2>
          <button id="lightbox-prev" className="lightbox-nav" aria-label="Previous asset">
            <svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"></path></svg>
          </button>
          <div id="lightbox-content" onClick={(e) => e.stopPropagation()}> {/* Prevent closing when clicking content */}
            {lightboxContent.type === 'image' && <img id="lightbox-image" src={lightboxContent.src} alt="Asset preview" />}
            {lightboxContent.type === 'video' && <video id="lightbox-video" src={lightboxContent.src} controls autoPlay />}
            {lightboxContent.type === 'audio' && <audio id="lightbox-audio" src={lightboxContent.src} controls autoPlay />}
          </div>
          <button id="lightbox-next" className="lightbox-nav" aria-label="Next asset">
            <svg viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"></path></svg>
          </button>
          <button id="lightbox-close" aria-label="Close preview" onClick={closeLightbox}>&times;</button>
          {lightboxContent && (
            <button id="lightbox-send-to-timeline" onClick={() => {
              eventBus.emit('addClip', { assetId: lightboxContent.src, type: 'video', start: 0, duration: 4 });
              closeLightbox();
            }}>Send to Timeline</button>
          )}
        </div>
      )}

      {/* Custom Context Menu */}
      {isContextMenuVisible && <div id="context-menu-backdrop" onClick={hideContextMenu}></div>}
      {isContextMenuVisible && (
        <div
          ref={contextMenuRef}
          id="custom-context-menu"
          role="menu"
          tabIndex={-1}
          style={{ 
            top: contextMenuPosition.y, 
            left: contextMenuPosition.x,
            backdropFilter: 'blur(2px)',
            borderRadius: '6px'
          }}
          onContextMenu={(e) => e.preventDefault()} // Prevent browser context menu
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
            <button className="btn-secondary" onClick={() => setIsDeleteModalOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={handleConfirmDelete}>Delete</button>
          </>
        }
      >
        <p>Are you sure you want to delete this node? This action cannot be undone.</p>
      </Modal>

      {/* Delete Node with Assets Confirmation Modal */}
      <Modal
        isOpen={isDeleteWithAssetsModalOpen}
        onClose={() => setIsDeleteWithAssetsModalOpen(false)}
        title="Confirm Deletion"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setIsDeleteWithAssetsModalOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={handleConfirmDeleteWithAssets}>Delete Anyway</button>
          </>
        }
      >
        <p>{nodeToDeleteWithAssets?.message || 'Are you sure you want to delete this node and its linked assets? This action cannot be undone.'}</p>
      </Modal>

      {/* System Logs Modal */}
      <SystemLogsModal
        isOpen={isSystemLogsModalOpen}
        onClose={() => setIsSystemLogsModalOpen(false)}
        errors={uiState.errors}
      />

      {/* UI Agent Status Indicator */}
      {process.env.NODE_ENV === 'development' && (
        <div id="ui-agent-status" className={fps > 55 ? 'ok' : 'watch'} style={{
          position: 'fixed',
          top: '10px',
          right: '120px',
          background: 'rgba(32,32,32,0.8)',
          padding: '6px 10px',
          borderRadius: '6px',
          fontSize: '11px',
          color: '#fff',
          zIndex: 10000,
          borderLeft: fps > 55 ? '3px solid lime' : '3px solid orange'
        }}>
          <div>UI Agent Active</div>
          <div>Mode: {process.env.NODE_ENV}</div>
        </div>
      )}

      {/* Export Modal */}
      <Suspense fallback={<div />}>
        <ExportModal 
          isOpen={isExportModalOpen} 
          onClose={() => setIsExportModalOpen(false)} 
        />
      </Suspense>

      {/* Performance Metrics Overlay (Collapsible Corner Widget) */}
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
          onMouseEnter={(e) => e.currentTarget.style.opacity = '1'}
          onMouseLeave={(e) => e.currentTarget.style.opacity = '0.3'}
          title="Performance Monitor"
        >
          <div style={{ color: fps >= 45 ? 'limegreen' : fps >= 30 ? 'orange' : 'red' }}>
            ⏱ FPS: {fps}
          </div>
          <div>💾 Mem: {memoryUsage} MB</div>
        </div>
      )}

      {/* Toast Container - remains in index.html for now */}
      {/* <div id="toast-container"></div> */}
    </div>
  );
};

export default App;
