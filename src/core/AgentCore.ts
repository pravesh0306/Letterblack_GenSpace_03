import { eventBus } from './eventBus';
import { stateManager, AgentState, UIState } from './stateManager';
import { MockAgentProvider } from '../agents/providers/MockAgentProvider';

// ─── Type Definitions ───
export type AgentActionType =
  | 'autoArrangeNodes'
  | 'summarizeProject'
  | 'reRenderNode'
  | 'purgeUnusedAssets'
  | 'openPanel'
  | 'addNode'
  | 'workflowTips';

export interface WorkspaceContext {
  activeNodeId?: string;
  activeNode?: any;
  timelineSummary: string;
  workspaceSettings: UIState['workspaceSettings'];
  recentActions: string[];
  agentState: AgentState;
  uiState: UIState;
}

export interface AgentAction {
  type: AgentActionType;
  payload?: any;
}

export interface AgentResponse {
  type: 'advice' | 'action' | 'debug' | 'reference';
  message: string;
  action?: AgentAction;
  details?: any;
}

export interface AgentProvider {
  id: string;
  name: string;
  type: 'local' | 'cloud';
  respond(prompt: string, context: WorkspaceContext): Promise<AgentResponse>;
}

// ─── Provider Registry ───
// Allows dynamic registration and management of agent providers
class ProviderRegistry {
  private providers: Map<string, AgentProvider> = new Map();

  register(provider: AgentProvider): void {
    this.providers.set(provider.id, provider);
    console.log(`Registered provider: ${provider.name} (${provider.id})`);
  }

  unregister(providerId: string): void {
    this.providers.delete(providerId);
    console.log(`Unregistered provider: ${providerId}`);
  }

  get(providerId: string): AgentProvider | undefined {
    return this.providers.get(providerId);
  }

  getAll(): AgentProvider[] {
    return Array.from(this.providers.values());
  }

  has(providerId: string): boolean {
    return this.providers.has(providerId);
  }
}

export const providerRegistry = new ProviderRegistry();

// ─── AgentCore ───
class AgentCore {
  private currentProvider: AgentProvider;
  private recentActions: string[] = []; // Simple in-memory store for recent actions
  private abortController: AbortController | null = null; // For cancelling ongoing requests

  constructor() {
    const mockProvider = new MockAgentProvider();
    providerRegistry.register(mockProvider); // Register default provider
    this.currentProvider = mockProvider;
    this.setupEventListeners();
    this.greetUser(); // Fire greeting only once per session
  }

  private greetUser(): void {
    if (!sessionStorage.getItem('agentGreeted')) {
      sessionStorage.setItem('agentGreeted', 'yes');
      stateManager.actions.addAgentMessage('agent', 'Hello! I am your Auto Agent assistant. How can I help you optimize your project today?', [
        { label: 'Add New Node', type: 'addNode', payload: { nodeType: 'Generative' } },
        { label: 'View Gallery', type: 'openPanel', payload: { panelName: 'Gallery' } },
        { label: 'Workflow Tips', type: 'workflowTips' },
      ]);
    }
  }

  private setupEventListeners() {
    // Listen for agent messages from the UI to process them
    eventBus.on('userMessageToAgent', this.handleUserMessage.bind(this));
    eventBus.on('agentLog', this.handleAgentLog.bind(this)); // Capture agent logs as recent actions
    eventBus.on('uiActionTriggered', this.handleUIActionTriggered.bind(this)); // Capture UI actions
  }

  private handleAgentLog(logEntry: string) {
    this.recentActions.push(logEntry);
    if (this.recentActions.length > 10) { // Keep last 10 actions
      this.recentActions.shift();
    }
    // Emit updated recent actions via eventBus for reactive UI updates
    eventBus.emit('recentActionsUpdated', [...this.recentActions]);
  }

  private handleUIActionTriggered(actionType: string, payload: any) {
    this.recentActions.push(`UI Action: ${actionType} with payload: ${JSON.stringify(payload)}`);
    if (this.recentActions.length > 10) {
      this.recentActions.shift();
    }
  }

  private async handleUserMessage(message: string) {
    // Cancel any previous requests
    if (this.abortController) {
      this.abortController.abort();
    }
    
    // Create new abort controller for this request
    this.abortController = new AbortController();
    
    stateManager.setAgentState(prevState => ({ ...prevState, typing: true }));
    stateManager.actions.addAgentMessage('user', message); // Add user message to chat history

    const context = this.getWorkspaceContext();
    try {
      // Check if request was already aborted before making call
      if (this.abortController.signal.aborted) {
        return;
      }
      
      const response = await this.currentProvider.respond(message, context);
      
      // Check if request was aborted while waiting for response
      if (this.abortController.signal.aborted) {
        return;
      }
      
      this.processAgentResponse(response);
    } catch (error) {
      // Ignore abort errors (intentional cancellation)
      if (error instanceof Error && error.name === 'AbortError') {
        console.log('Agent request cancelled');
        return;
      }
      console.error('Error from agent provider:', error);
      stateManager.actions.addAgentMessage('agent', '⚠️ I encountered an error processing your request. Please try again.');
    } finally {
      stateManager.setAgentState(prevState => ({ ...prevState, typing: false }));
    }
  }

  private getWorkspaceContext(): WorkspaceContext {
    const uiState = stateManager.getUIState();
    const agentState = stateManager.getAgentState();

    const summarizeTimeline = (timelineTracks: UIState['timelineTracks']): string => {
      if (timelineTracks.length === 0) {
        return 'The timeline is empty.';
      }
      const totalClips = timelineTracks.reduce((acc, track) => acc + track.clips.length, 0);
      const videoTracks = timelineTracks.filter(track => track.type === 'video').length;
      const audioTracks = timelineTracks.filter(track => track.type === 'audio').length;

      let summary = `The timeline has ${timelineTracks.length} tracks (${videoTracks} video, ${audioTracks} audio) and a total of ${totalClips} clips.`;
      if (totalClips > 0) {
        summary += ` The longest clip starts at ${Math.max(...timelineTracks.flatMap(t => t.clips).map(c => c.start))}s.`;
      }
      return summary;
    };

    const timelineSummary = summarizeTimeline(uiState.timelineTracks);

    return {
      activeNode: uiState.selectedNodeIds.length > 0 ? uiState.nodes.find(n => n.id === uiState.selectedNodeIds[0]) : undefined,
      timelineSummary: timelineSummary,
      workspaceSettings: uiState.workspaceSettings,
      recentActions: this.recentActions,
      agentState: agentState,
      uiState: uiState,
    };
  }

  private processAgentResponse(response: AgentResponse) {
    // Always add agent's message to chat history
    stateManager.actions.addAgentMessage('agent', response.message);

    if (!response.action) {
      return; // No action to process
    }

    // Action mapper - maps each action type to its handler function and feedback message
    const actionMapper: Record<AgentActionType, {
      handler: () => void;
      feedback: string;
      log: string;
    }> = {
      autoArrangeNodes: {
        handler: () => stateManager.actions.autoArrangeNodes(),
        feedback: 'I\'ve auto-arranged your nodes for better workflow organization.',
        log: 'Agent executed: auto-arrange nodes'
      },
      summarizeProject: {
        handler: () => {
          const context = this.getWorkspaceContext();
          const summary = `Project has ${context.uiState.nodes.length} nodes and ${context.timelineSummary}`;
          stateManager.actions.addAgentMessage('agent', `📊 Project Summary: ${summary}`);
        },
        feedback: '',  // Extra feedback already added by handler
        log: 'Agent executed: project summary'
      },
      purgeUnusedAssets: {
        handler: () => stateManager.actions.purgeUnusedAssets(),
        feedback: 'Purging unused assets to optimize your project.',
        log: 'Agent executed: purge unused assets'
      },
      reRenderNode: {
        handler: () => {
          if (response.action?.payload?.nodeId) {
            stateManager.actions.generateAssetFromPrompt(response.action.payload.nodeId);
          } else {
            stateManager.actions.addAgentMessage('agent', '⚠️ Please select a node first to re-render it.');
          }
        },
        feedback: response.action?.payload?.nodeId 
          ? `Re-rendering node ${response.action.payload.nodeId}...`
          : '',
        log: `Agent executed: re-render node ${response.action?.payload?.nodeId || 'unknown'}`
      },
      openPanel: {
        handler: () => {
          if (response.action?.payload?.panelName) {
            stateManager.setUIState(prevState => ({
              ...prevState,
              activePanel: response.action.payload.panelName
            }));
          }
        },
        feedback: response.action?.payload?.panelName 
          ? `Opening ${response.action.payload.panelName} panel...`
          : '',
        log: `Agent executed: open panel ${response.action?.payload?.panelName || 'unknown'}`
      },
      addNode: {
        handler: () => {
          if (response.action?.payload?.nodeType) {
            stateManager.actions.addNode(response.action.payload.nodeType);
          }
        },
        feedback: response.action?.payload?.nodeType
          ? `Adding a new ${response.action.payload.nodeType} node...`
          : '',
        log: `Agent executed: add node ${response.action?.payload?.nodeType || 'unknown'}`
      },
      workflowTips: {
        handler: () => {
          const tips = [
            '💡 Use Prompt nodes to describe what you want to generate',
            '🎬 Connect nodes to create complex workflows',
            '⏱️ The Timeline is where you arrange and edit your final output',
            '🎨 Gallery shows all your generated assets'
          ];
          stateManager.actions.addAgentMessage('agent', `Here are some tips:\n${tips.join('\n')}`);
        },
        feedback: '',  // Extra feedback already added by handler
        log: 'Agent executed: show workflow tips'
      }
    };

    const action = actionMapper[response.action.type];
    
    if (action) {
      stateManager.actions.addAgentLog(action.log);
      action.handler();
      if (action.feedback) {
        stateManager.actions.addAgentMessage('agent', action.feedback);
      }
    } else {
      // Fallback for unknown actions
      stateManager.actions.addAgentLog(`Agent suggested unknown action: ${response.action.type}`);
      stateManager.actions.addAgentMessage('agent', `🤔 I suggested an action "${response.action.type}", but it's not yet implemented.`);
    }
  }

  // Method to allow changing the provider (by ID from registry)
  public setProvider(providerIdOrProvider: string | AgentProvider) {
    let provider: AgentProvider;
    
    if (typeof providerIdOrProvider === 'string') {
      const foundProvider = providerRegistry.get(providerIdOrProvider);
      if (!foundProvider) {
        console.error(`Provider not found: ${providerIdOrProvider}`);
        return;
      }
      provider = foundProvider;
    } else {
      provider = providerIdOrProvider;
      providerRegistry.register(provider);
    }
    
    this.currentProvider = provider;
    stateManager.actions.addAgentLog(`Agent provider changed to: ${provider.name}`);
  }

  // Method to collect usage metrics
  public collectUsageMetric(metricName: string, value: any) {
    // In a real scenario, this would aggregate data locally (e.g., in localStorage)
    // or prepare it for opt-in remote upload.
    console.log(`Collecting usage metric: ${metricName} = ${JSON.stringify(value)}`);
    stateManager.actions.addAgentLog(`Usage metric collected: ${metricName}`);
    // For now, just log and emit a generic metric event
    eventBus.emit('usageMetricCollected', { metricName, value });
  }
}

export const agentCore = new AgentCore();