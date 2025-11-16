import { AgentProvider, AgentResponse, WorkspaceContext } from '../../core/AgentCore';

/**
 * MockAgentProvider
 * 
 * A simple rule-based agent provider for development and testing.
 * Responds to prompts with predefined patterns and actions.
 * 
 * In production, this would be replaced with:
 * - GeminiAgentProvider (Google's Gemini API)
 * - GPTAgentProvider (OpenAI's GPT API)
 * - LocalLLMAgentProvider (local models like Llama, Mistral)
 */
export class MockAgentProvider implements AgentProvider {
  id = 'mock-agent-provider';
  name = 'Mock AI Assistant';
  type: 'local' = 'local';

  async respond(prompt: string, context: WorkspaceContext): Promise<AgentResponse> {
    console.log('MockAgentProvider received prompt:', prompt);
    // Simulate API latency
    await new Promise(resolve => setTimeout(resolve, 1500));

    const lowerPrompt = prompt.toLowerCase();

    if (lowerPrompt.includes('optimize project')) {
      return {
        type: 'action',
        message: 'I can help optimize your project. Let me auto-arrange your nodes for better workflow organization.',
        action: { type: 'autoArrangeNodes' }
      };
    }

    if (lowerPrompt.includes('purge assets')) {
      return {
        type: 'action',
        message: 'Let me remove unused assets to streamline your project.',
        action: { type: 'purgeUnusedAssets' }
      };
    }

    if (lowerPrompt.includes('summarize project')) {
      return {
        type: 'action',
        message: 'I\'ll generate a summary of your project structure and content.',
        action: { type: 'summarizeProject' }
      };
    }

    if (lowerPrompt.includes('re-render node')) {
      if (context.activeNode) {
        return {
          type: 'action',
          message: `I'll re-render your selected node (${context.activeNode.id}) with fresh content.`,
          action: { type: 'reRenderNode', payload: { nodeId: context.activeNode.id } }
        };
      }
      return {
        type: 'advice',
        message: '📌 Please select a node first to re-render it. Click on any node in your workflow to select it.'
      };
    }

    if (lowerPrompt.includes('hello') || lowerPrompt.includes('hi ')) {
      return {
        type: 'advice',
        message: '👋 Hello! I\'m your project assistant. I can help you optimize, summarize, and refine your generative workflow. What would you like to do?'
      };
    }

    if (lowerPrompt.includes('timeline')) {
      return {
        type: 'reference',
        message: `📺 Timeline Info: ${context.timelineSummary}\n\nThe timeline is where you arrange, sequence, and edit all your generated assets. You can drag clips, adjust durations, and create complex compositions.`,
        details: { link: '/docs/User_Guide.md#timeline' }
      };
    }

    if (lowerPrompt.includes('node')) {
      if (context.activeNode) {
        return {
          type: 'advice',
          message: `🔍 You have a "${context.activeNode.type}" node selected (${context.activeNode.id}). What would you like to do with it? You could try "re-render node" or explore other nodes.`
        };
      }
      return {
        type: 'advice',
        message: '🟦 Nodes are the building blocks of your workflow. Use Prompt nodes to describe what you want, and Generative nodes to see the results. Connect them to create powerful generative pipelines.'
      };
    }

    if (lowerPrompt.includes('slow') || lowerPrompt.includes('performance')) {
      return {
        type: 'advice',
        message: '⚡ Performance depends on many factors like node complexity, timeline size, and system resources. Check the performance metrics overlay in development mode for insights.'
      };
    }

    if (lowerPrompt.includes('help') || lowerPrompt.includes('?')) {
      return {
        type: 'advice',
        message: '❓ You can ask me about:\n• "optimize project" - auto-arrange nodes\n• "purge assets" - remove unused content\n• "summarize project" - get an overview\n• "re-render node" - regenerate selected node\n• "timeline" - learn about the timeline\n• "node" - understand nodes'
      };
    }

    // Default fallback
    return {
      type: 'advice',
      message: `💭 I received: "${prompt}". Try asking about "optimize project", "purge assets", "summarize project", "timeline", "node", or type "help" for more options.`
    };
  }
}
