# API Schema Reference

This document provides a comprehensive reference for the data exchange schema used within LETTERBLACK GenEdit. It defines the structure of metadata, workspace data, and request/response payloads for API interactions.

The schema is defined in `schema.json` located in this directory.

## `schema.json` Overview

The `schema.json` file standardizes the frontend ↔ backend payloads, ensuring consistent data exchange.

```json
{
  "meta": { "version": "1.1.0", "projectId": "LB_001" },
  "workspace": {
    "settings": {},
    "nodes": [],
    "timeline": [],
    "assets": []
  },
  "requests": {
    "type": "image" | "video",
    "model": "NanoBanana" | "Veo3",
    "payload": {}
  },
  "response": {
    "assetId": "",
    "thumbnail": "",
    "duration": 0,
    "status": "success" | "error"
  }
}
```

## Details of Schema Sections

### `meta`
Contains metadata about the project, such as version and project ID.
- `version`: (string) The version of the schema.
- `projectId`: (string) A unique identifier for the project.

### `workspace`
Represents the current state of the user's workspace.
- `settings`: (object) Workspace-specific settings (e.g., resolution, FPS).
- `nodes`: (array) A collection of nodes in the generative canvas.
- `timeline`: (array) Data related to the timeline tracks and clips.
- `assets`: (array) A list of assets used in the project.

### `requests`
Defines the structure for requests sent to the AI model APIs.
- `type`: ("image" | "video") The type of generation requested.
- `model`: ("NanoBanana" | "Veo3") The AI model to be used for generation.
- `payload`: (object) Model-specific parameters for the generation request.

### `response`
Defines the structure for responses received from the AI model APIs.
- `assetId`: (string) Unique identifier for the generated asset.
- `thumbnail`: (string) URL or base64 encoded thumbnail of the asset.
- `duration`: (number) Duration of the asset in seconds (for video/audio).
- `status`: ("success" | "error") The status of the generation request.
