# LETTERBLACK_GenEdit - Setup Guide

## 🚀 Quick Setup

### Prerequisites
- **Node.js** (v18 or higher)
- **Gemini API Key** from Google AI Studio

### Installation Steps

1. **Install Dependencies**
   ```bash
   cd g:\Developments\00LETTERBLACK_GenEdit_1\LETTERBLACK_GenEdit_1
   npm install
   ```

2. **Configure API Key**
   - Open `.env.local` file
   - Replace `your_gemini_api_key_here` with your actual Gemini API key
   - Get your API key from: https://aistudio.google.com/apikey

3. **Start Development Server**
   ```bash
   npm run dev
   ```
   
   The app will open at: http://localhost:3001/

4. **Build for Production**
   ```bash
   npm run build
   ```

5. **Preview Production Build**
   ```bash
   npm run preview
   ```

## 🔧 Configuration Files

- **`.env.local`** - Environment variables (API keys)
- **`vite.config.ts`** - Vite configuration
- **`tsconfig.json`** - TypeScript configuration
- **`package.json`** - Project dependencies

## 📁 Project Structure

```
LETTERBLACK_GenEdit_1/
├── src/                 # Source code
├── public/             # Static assets (favicon, etc.)
├── dist/               # Build output
├── index.html          # Main HTML entry point
├── index.css           # Global styles
├── .env.local          # Environment variables (not in git)
└── package.json        # Dependencies and scripts
```

## 🔒 MCP Server Integration

The MCP server is configured at:
`g:\Developments\00LETTERBLACK_GenEdit_1\letterblack-mcp-server`

See [MCP_SETUP.md](./MCP_SETUP.md) for MCP server configuration.

## 🌐 Available URLs

- **Local**: http://localhost:3001/
- **Network**: http://192.168.1.240:3001/ (accessible from other devices)

## 📝 Notes

- The `.env.local` file is not tracked by git (it's in `.gitignore`)
- Always keep your API keys secure and never commit them
- The dev server includes hot module replacement (HMR)
- Changes to code will automatically reload the browser

## 🐛 Troubleshooting

**Port already in use?**
- Vite will automatically try the next available port
- Or specify a different port: `npm run dev -- --port 3002`

**Dependencies not installed?**
- Run `npm install` again
- Clear cache: `npm cache clean --force`
- Delete `node_modules` and run `npm install`

**API key not working?**
- Verify the key is correct in `.env.local`
- Restart the dev server after changing `.env.local`
- Check API key permissions at Google AI Studio

## 🎨 AI Studio App

View your app in AI Studio: https://ai.studio/apps/drive/1RsRmQvLqGOKIcz-y1PLDQgR3D6Yp_iUP
