# User Guide

Welcome to the LETTERBLACK GenEdit User Guide! This guide will help you get started with the application and make the most of its features.

## Table of Contents

1.  [Getting Started](#1-getting-started)
    *   [Installation](#installation)
    *   [First Launch](#first-launch)
2.  [Workspace Overview](#2-workspace-overview)
    *   [Header](#header)
    *   [Sidebar](#sidebar)
    *   [Node Canvas (Generative Space)](#node-canvas-generative-space)
    *   [Right Panel](#right-panel)
    *   [Live Agent](#live-agent)
    *   [Timeline](#timeline)
    *   [Storyboard](#storyboard)
    *   [Gallery](#gallery)
3.  [Core Features](#3-core-features)
    *   [Node-based Workflow](#node-based-workflow)
    *   [AI Model Integration](#ai-model-integration)
    *   [API Key Management](#api-key-management)
    *   [Asset Generation](#asset-generation)
    *   [Timeline Editing](#timeline-editing)
    *   [Project Export](#project-export)
4.  [Advanced Usage](#4-advanced-usage)
    *   [Custom API Integration](#custom-api-integration)
    *   [Encrypted Storage](#encrypted-storage)
5.  [Keyboard Shortcuts](#5-keyboard-shortcuts)

---

## 1. Getting Started

### Installation

To get LETTERBLACK GenEdit up and running on your local machine, follow these steps:

1.  **Clone the repository:**
    ```bash
    git clone [repository-url]
    cd LETTERBLACK_GenEdit_1
    ```
2.  **Install dependencies:**
    ```bash
    npm install
    ```
3.  **Set up environment variables:**
    Create `.env.development` and `.env.production` files in the root directory (`LETTERBLACK_GenEdit_1/LETTERBLACK_GenEdit_1`) based on the provided `.env.example` or `.env.local.example`.
    ```
    # .env.development
    VITE_GEMINI_API_KEY=your_gemini_api_key_for_development
    # Add other development specific variables
    ```
    ```
    # .env.production
    VITE_GEMINI_API_KEY=your_gemini_api_key_for_production
    # Add other production specific variables
    ```
4.  **Start the development server:**
    ```bash
    npm run dev
    ```
    The application will typically open in your browser at `http://localhost:3000` or `http://localhost:5173`.

### First Launch

Upon first launching the application, you will be greeted by a welcome screen. The Live Agent will provide initial guidance. You can start by:
*   Adding a new generative node to your canvas.
*   Exploring the gallery for existing assets.
*   Configuring your API keys in the Workspace Settings.

## 2. Workspace Overview

LETTERBLACK GenEdit's interface is designed for an intuitive and powerful creative workflow.

### Header
The top bar provides access to global actions such as saving, loading projects, and displaying application status.

### Sidebar
Located on the left, the sidebar allows you to navigate between different sections of the application, including the Generative Space, Gallery, and Setup APIs.

### Node Canvas (Generative Space)
This is your primary creative area where you build node-based workflows. Drag and drop nodes, connect them, and define parameters for AI-driven content generation.

### Right Panel
Displays contextual information, properties of selected elements, or generated content previews.

### Live Agent
Your AI-powered assistant, located on the right side of the screen. It provides real-time help, suggestions, and logs of system activities. You can interact with it via chat or quick tools.

### Timeline
A powerful tool for sequencing and editing your generated video and audio assets. Drag clips, adjust durations, and create complex compositions.

### Storyboard
A visual representation of your project's key moments, allowing for quick navigation and organization of your generated assets.

### Gallery
Your personal library of all generated images, videos, and other assets. Organize, preview, and manage your creative output here.

## 3. Core Features

### Node-based Workflow
Build complex generative processes by connecting various nodes on the canvas. Each node performs a specific function, from text prompting to output rendering.

### AI Model Integration
Seamlessly integrate with powerful AI models like Google NanoBanana (for images) and Veo 3 (for video) to generate content directly within your workflow.

### API Key Management
Securely store and manage your API keys for various AI services. Access this feature via the "Setup APIs" section in the sidebar. You can choose to store keys ephemerally or use encrypted storage via the CLI bridge.

### Asset Generation
Trigger image and video generation directly from your nodes or through the Live Agent. Monitor the generation process and view results in real-time.

### Timeline Editing
Arrange and edit your generated video and audio clips on a multi-track timeline. Adjust timing, speed, and add transitions to create polished compositions.

### Project Export
Export your entire project, including all generated assets and workflow configurations, for sharing or further editing.

## 4. Advanced Usage

### Custom API Integration
LETTERBLACK GenEdit supports integration with optional custom APIs. Configure your custom API endpoint and key in the "Setup APIs" section.

### Encrypted Storage
For enhanced security, enable "Use Encrypted Storage (CLI Bridge)" in the API Key Management section. This feature encrypts your API keys using a local CLI tool, ensuring they are never stored in plain text.

## 5. Keyboard Shortcuts

*   `Esc`: Close active modals, lightboxes, or context menus.
*   `Ctrl + '`: Toggle Live Agent panel visibility.
*   *(Add more shortcuts as they are implemented)*
