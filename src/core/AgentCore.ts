import { eventBus } from './eventBus';
import { stateManager, AgentState, UIState, ChatMessage } from './stateManager';
import { AICore } from './apiHandler'; // Assuming AICore is needed for some actions

// ─── Agent Provider Abstraction ───
export interface WorkspaceContext {
  activeNode?: any; // Simplified for now, will be stateManager.selectedNode
  timelineSummary?: string;
  workspaceSettings: UIState['workspaceSettings'];
  recentActions: string[]; // Simplified, will be eventBus.recent(10)
  agentState: AgentState;
  uiState: UIState;
}

export interface AgentResponse {
  type: 'advice' | 'action' | 'debug' | 'reference';
  message: string;
  action?: {
    type: string; // e.g., 'addFadeTransition', 'reRenderNode', 'summarizeProject'
    payload?: any;
  };
  // Additional fields for structured responses
  details?: any;
}

export interface AgentProvider {
  id: string;
  name: string;
  type: 'local' | 'cloud';
  respond(prompt: string, context: WorkspaceContext): Promise<AgentResponse>;
}

// ─── Mock Agent Provider (for initial implementation) ───
class MockAgentProvider implements AgentProvider {
  id = 'mock-agent-provider';
  name = 'Mock AI Assistant';
  type: 'local' = 'local';

  async respond(prompt: string, context: WorkspaceContext): Promise<AgentResponse> {
    console.log('MockAgentProvider received prompt:', prompt, 'with context:', context);
    await new Promise(resolve => setTimeout(resolve, 1500)); // Simulate API call delay

    const lowerPrompt = prompt.toLowerCase();

    if (lowerPrompt.includes('optimize project')) {
      return {
        type: 'action',
        message: 'I can help optimize your project. Would you like me to auto-arrange nodes or purge unused assets?',
        action: { type: 'autoArrangeNodes' } // Default to auto-arrange for now
      };
    } else if (lowerPrompt.includes('purge assets')) {
      return {
        type: 'action',
        message: 'Purging unused assets...',
        action: { type: 'purgeUnusedAssets' }
      };
        } else if (lowerPrompt.includes('summarize project')) {
          return {
            type: 'action',
            message: 'Generating a project summary...', 
            action: { type: 'summarizeProject' }
          };
        } else if (lowerPrompt.includes('re-render node')) {
          if (context.activeNode) {
            return {
              type: 'action',
              message: `Re-rendering the selected node (${context.activeNode.id})...`,
              action: { type: 'reRenderNode', payload: { nodeId: context.activeNode.id } }
            };
          } else {
            return {
              type: 'advice',
              message: 'Please select a node first to re-render it.',
            };
          }
        } else if (lowerPrompt.includes('fix')) {
          return {
            type: 'advice',
            message: 'It seems like you are looking for a fix. Could you please provide more details about the issue?',
          };
        } else if (lowerPrompt.includes('hello')) {
          return {
            type: 'advice',
            message: 'Hello there! How can I assist you with your project today?',
          };
        }
        else if (lowerPrompt.includes('timeline')) {
          return {
            type: 'reference',
            message: `You asked about the timeline. Here's a summary: ${context.timelineSummary}. The timeline allows you to sequence and edit your generated video and audio assets. You can drag clips, adjust durations, and create complex compositions.`,
            details: {
              link: '/docs/User_Guide.md#timeline'
            }
            };
        } else if (lowerPrompt.includes('node')) {
          if (context.activeNode) {
            return {
              type: 'advice',
              message: `You currently have a "${context.activeNode.type}" node selected with ID "${context.activeNode.id}". What would you like to know or do with it? You could try "re-render node".`,
            };
          } else {
            return {
              type: 'advice',
              message: 'You asked about nodes. Nodes are the building blocks of your generative workflow. You can add Prompt or Output nodes to start.',
            };
          }
        } else if (lowerPrompt.includes('slow')) {
          return {
            type: 'advice',
            message: 'Performance can be affected by many factors. Have you checked the performance metrics overlay in development mode?',
            details: {
              suggestion: 'Check performance metrics overlay.'
            }
          };
        }
    
            return {
    
              type: 'advice',
    
              message: `I received your message: "${prompt}". I'm a mock agent, so I can only provide generic responses for now. Try asking about "optimize project", "purge assets", "summarize project", "re-render node", "timeline", or "node".`,
    
            };
    
          }}

// ─── AgentCore ───
class AgentCore {
  private currentProvider: AgentProvider;
  private recentActions: string[] = []; // Simple in-memory store for recent actions

  constructor() {
    this.currentProvider = new MockAgentProvider(); // Default to mock provider
    this.setupEventListeners();
    // Send initial welcome message
    stateManager.actions.addAgentMessage('agent', 'Hello! I am your Live Agent. How can I help you with your project today?', [
      { label: 'Add New Node', type: 'addNode', payload: { nodeType: 'Generative' } },
      { label: 'View Gallery', type: 'openPanel', payload: { panelName: 'Gallery' } },
      { label: 'Workflow Tips', type: 'workflowTips' },
    ]);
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
  }

  private handleUIActionTriggered(actionType: string, payload: any) {
    this.recentActions.push(`UI Action: ${actionType} with payload: ${JSON.stringify(payload)}`);
    if (this.recentActions.length > 10) {
      this.recentActions.shift();
    }
  }

  private async handleUserMessage(message: string) {
    stateManager.setAgentState(prevState => ({ ...prevState, typing: true }));
    stateManager.actions.addAgentMessage('user', message); // Add user message to chat history

    const context = this.getWorkspaceContext();
    try {
      const response = await this.currentProvider.respond(message, context);
      this.processAgentResponse(response);
    } catch (error) {
      console.error('Error from agent provider:', error);
      stateManager.actions.addAgentMessage('agent', 'I apologize, but I encountered an error trying to process your request.');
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
    stateManager.actions.addAgentMessage('agent', response.message); // Add agent's message to chat history

    if (response.action) {
      // Map agent actions to stateManager actions or eventBus emissions
      switch (response.action.type) {
        case 'autoArrangeNodes':
          stateManager.actions.addAgentLog('Agent suggested auto-arranging nodes.');
          stateManager.actions.autoArrangeNodes();
          stateManager.actions.addAgentMessage('agent', 'Nodes auto-arranged!');
          break;
        case 'summarizeProject':
          stateManager.actions.addAgentLog('Agent is generating project summary...');
          stateManager.actions.exportProject(); // Trigger project export as a form of summary
          stateManager.actions.addAgentMessage('agent', 'Project summary (export) initiated!');
          break;
        case 'reRenderNode':
          if (response.action.payload && response.action.payload.nodeId) {
            stateManager.actions.addAgentLog(`Agent suggested re-rendering node: ${response.action.payload.nodeId}`);
            stateManager.actions.generateAssetFromPrompt(response.action.payload.nodeId); // Re-trigger generation
            stateManager.actions.addAgentMessage('agent', `Re-rendering node ${response.action.payload.nodeId} initiated!`);
          } else {
            stateManager.actions.addAgentLog('Agent suggested re-rendering a node, but no nodeId was provided.');
            stateManager.actions.addAgentMessage('agent', 'I can re-render a node, but I need to know which one. Please select a node first.');
          }
          break;
        case 'purgeUnusedAssets':
          stateManager.actions.addAgentLog('Agent suggested purging unused assets.');
          stateManager.actions.purgeUnusedAssets();
          stateManager.actions.addAgentMessage('agent', 'Purging unused assets initiated!');
          break;
        // Add more cases for other actions
        default:
          stateManager.actions.addAgentLog(`Agent suggested unknown action: ${response.action.type}`);
          stateManager.actions.addAgentMessage('agent', `I suggested an action "${response.action.type}", but it's not yet implemented.`);
          break;
      }
    }
  }

  // Method to allow changing the provider
  public setProvider(provider: AgentProvider) {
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