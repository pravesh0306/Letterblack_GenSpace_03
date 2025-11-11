# LETTERBLACK GenEdit - MCP Server Setup

This workspace is configured to use the LetterBlack MCP Server for AI-assisted After Effects scripting.

## MCP Server Location
The MCP server is located at: `g:\Developments\00LETTERBLACK_GenEdit_1\letterblack-mcp-server`

## Configuration

### VS Code Settings
The MCP server is configured in `.vscode/settings.json` and will automatically connect when you use GitHub Copilot or other MCP-compatible AI assistants.

### Environment Setup

1. **Configure API Key**
   Edit `letterblack-mcp-server\.env` and add your NotebookLM API key:
   ```bash
   NOTEBOOKLM_API_KEY=your_actual_api_key_here
   ```

2. **Optional: Add Notebook ID**
   If you want to use a specific NotebookLM notebook:
   ```bash
   NOTEBOOK_ID=your_notebook_id
   ```

3. **Enable Encryption (Recommended)**
   To encrypt your API keys:
   ```bash
   cd ..\letterblack-mcp-server
   npm run encrypt-env
   ```

## Available Commands

From the `letterblack-mcp-server` directory:

- `npm run unlock` - Unlock encrypted environment
- `npm run encrypt-env` - Encrypt your .env file
- `npm run cleanup` - Remove plaintext .env (after encryption)
- `npm run env-status` - Check encryption status
- `npm start` - Start the MCP server manually
- `npm run dev` - Start in development mode with auto-reload
- `npm test` - Test the server

## Knowledge Base

The knowledge base is stored in `letterblack-mcp-server\knowledge-base.json`. You can add After Effects scripting knowledge, ExtendScript examples, and best practices here.

## Usage

Once configured, the MCP server will automatically provide context to AI assistants about:
- After Effects scripting best practices
- ExtendScript API documentation
- GenAI extension development patterns
- Common scripting patterns and solutions

## Troubleshooting

If the MCP server isn't working:

1. Check that Node.js is installed: `node --version` (requires v18+)
2. Verify dependencies are installed: `cd ..\letterblack-mcp-server; npm install`
3. Check your API key in `.env`
4. Look for error messages in VS Code's Output panel (View > Output > MCP)

## Repository Structure

- `LETTERBLACK_GenEdit_1/` - Main project workspace
- `letterblack-mcp-server/` - MCP server for AI assistance
