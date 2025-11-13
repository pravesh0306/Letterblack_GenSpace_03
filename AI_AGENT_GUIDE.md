# Quick Reference: Communicating with MCP-Based AI Agent
Initialize mock-server with package.json and essential dependencies
## 📍 Current Workspace Context Issue

Your AI agent (using MCP server) is currently restricted to:
```
G:\Developments\00LETTERBLACK_GenEdit_1\letterblack-mcp-server
```

But your main project is at:
```
G:\Developments\00LETTERBLACK_GenEdit_1\LETTERBLACK_GenEdit_1
```

## ✅ Solution: How to Inform the Agent

### **Option 1: Share Documentation Files (Recommended)**

Send the agent these files which are now in the main project:

1. **UPDATES.md** - Complete summary of all changes made
2. **ROADMAP.md** - Detailed development plan for next phases
3. **SETUP.md** - Setup and installation instructions
4. **MCP_SETUP.md** - MCP server configuration details

You can say:
```
Please review these documentation files from the LETTERBLACK_GenEdit_1 project:
- UPDATES.md: Contains all recent updates and features
- ROADMAP.md: Contains the next development plan
- SETUP.md: Setup instructions
```

### **Option 2: Restart Session in Correct Directory**

1. Close current VS Code/Copilot session
2. Open VS Code from the main project directory:
   ```bash
   cd g:\Developments\00LETTERBLACK_GenEdit_1\LETTERBLACK_GenEdit_1
   code .
   ```
3. Start a new chat with GitHub Copilot

### **Option 3: Provide Text Summary**

Copy and paste this summary to your agent:

---

## 📝 Project Summary for AI Agent

**Project**: LETTERBLACK GenEdit - Video/Audio Editing with GenAI  
**Location**: `g:\Developments\00LETTERBLACK_GenEdit_1\LETTERBLACK_GenEdit_1`  
**Status**: ✅ Fully functional with all features restored

### Recent Updates (Nov 12, 2025)

1. **Merged full implementation** from editing-timeline branch
   - 3,031 lines of TypeScript (index.tsx)
   - 2,274 lines of CSS
   - Complete node-based editing system

2. **Features Available**:
   - Node canvas with 9 node types (Veo, TTS, NanoBanana, etc.)
   - Timeline editing with tracks, clips, and edit tools
   - Workspace settings (resolution, FPS, aspect ratio)
   - Gallery with asset management
   - Live AI agent panel
   - Export/import functionality

3. **MCP Server Integration**:
   - Configured at `../letterblack-mcp-server`
   - NotebookLM ID: `e80e72bc-711d-4bd1-8c43-58ecaf7fe8a7`
   - Provides AI assistance through GitHub Copilot

4. **Tech Stack**:
   - Vite 6.4.1 + TypeScript (vanilla, not React)
   - Google GenAI v1.29.0
   - Custom CSS (no framework)

### Files to Review
- `index.tsx` - Main application (3,031 lines)
- `index.css` - Styling (2,274 lines)  
- `index.html` - Structure (178 lines)
- `UPDATES.md` - Complete changelog
- `ROADMAP.md` - Development plan

### Next Development Phase

**Priority 1**: API Key Management & Error Handling  
**Priority 2**: Advanced Timeline Features (keyframes, transitions)  
**Priority 3**: New Node Types (Imagen, audio mixer, effects)  
**Priority 4**: Collaboration Features  
**Priority 5**: Asset Management Improvements

See `ROADMAP.md` for complete details.

---

## 💬 Example Prompts to Use

### For General Overview
```
"Review the UPDATES.md file and summarize the current state of the LETTERBLACK_GenEdit_1 project"
```

### For Next Steps
```
"Based on ROADMAP.md, what are the Priority 1 tasks we should implement next?"
```

### For Specific Features
```
"Looking at index.tsx, explain how the timeline system works"
```

```
"Help me implement the API key validation feature from the roadmap"
```

### For Code Changes
```
"Add a new node type for image generation following the existing pattern in index.tsx"
```

## 📂 File Access Strategy

Since the agent can't access parent directories, you can:

1. **Copy relevant files to MCP server directory temporarily**
   ```bash
   copy g:\Developments\00LETTERBLACK_GenEdit_1\LETTERBLACK_GenEdit_1\*.md g:\Developments\00LETTERBLACK_GenEdit_1\letterblack-mcp-server\
   ```

2. **Share code snippets directly** in your prompts

3. **Use git diff** to show changes:
   ```bash
   cd g:\Developments\00LETTERBLACK_GenEdit_1\LETTERBLACK_GenEdit_1
   git diff HEAD~3..HEAD
   ```

## 🎯 Quick Commands Reference

### Development Server
```bash
cd g:\Developments\00LETTERBLACK_GenEdit_1\LETTERBLACK_GenEdit_1
npm run dev
# Opens at: http://localhost:3000/
```

### MCP Server
```bash
cd g:\Developments\00LETTERBLACK_GenEdit_1\letterblack-mcp-server
npm start
```

### Build Production
```bash
npm run build
npm run preview
```

### Git Operations
```bash
git status
git add .
git commit -m "your message"
git push
```

## 📊 Project Statistics

- **Total Code**: 5,483+ lines
- **Node Types**: 9
- **UI Sections**: 20+
- **Functions**: 100+
- **API Integrations**: Google GenAI, NotebookLM

## 🔗 Related Repositories

1. **Main Project**: LETTERBLACK_GenEdit_1
2. **MCP Server**: letterblack-mcp-server
3. **GitHub**: https://github.com/pravesh0306/LETTERBLACK_GenEdit_1

---

**Last Updated**: November 12, 2025  
**Next Sync**: When starting new development tasks
