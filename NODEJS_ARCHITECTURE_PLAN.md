# LETTERBLACK GenEdit - Node.js Full-Stack Architecture

## 🏗️ Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                     FRONTEND (React + Vite)                  │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐   │
│  │   UI     │  │  Canvas  │  │ Timeline │  │  Gallery │   │
│  │Components│  │  System  │  │  Editor  │  │  System  │   │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘   │
│       │             │              │             │          │
│       └─────────────┴──────────────┴─────────────┘          │
│                          │                                   │
│                    WebSocket/REST API                        │
└──────────────────────────┼───────────────────────────────────┘
                           │
┌──────────────────────────┼───────────────────────────────────┐
│                    Node.js BACKEND                           │
│  ┌────────────────────────────────────────────────────────┐ │
│  │              Express.js API Server                     │ │
│  │  ┌──────────┐  ┌──────────┐  ┌──────────┐           │ │
│  │  │   Auth   │  │   API    │  │ WebSocket│           │ │
│  │  │ Routes   │  │  Routes  │  │  Server  │           │ │
│  │  └────┬─────┘  └────┬─────┘  └────┬─────┘           │ │
│  └───────┼─────────────┼─────────────┼──────────────────┘ │
│          │             │             │                      │
│  ┌───────┴─────────────┴─────────────┴──────────────────┐ │
│  │              Business Logic Layer                     │ │
│  │  ┌──────────┐  ┌──────────┐  ┌──────────┐           │ │
│  │  │   AI     │  │  Asset   │  │  Project │           │ │
│  │  │ Service  │  │ Manager  │  │ Manager  │           │ │
│  │  └────┬─────┘  └────┬─────┘  └────┬─────┘           │ │
│  └───────┼─────────────┼─────────────┼──────────────────┘ │
│          │             │             │                      │
│  ┌───────┴─────────────┴─────────────┴──────────────────┐ │
│  │              Data Layer                               │ │
│  │  ┌──────────┐  ┌──────────┐  ┌──────────┐           │ │
│  │  │ MongoDB  │  │  Redis   │  │   S3/    │           │ │
│  │  │Database  │  │  Cache   │  │FileSystem│           │ │
│  │  └──────────┘  └──────────┘  └──────────┘           │ │
│  └────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
```

---

## 📁 Project Structure

```
letterblack-genedit/
├── client/                      # Frontend (React + Vite)
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── pages/
│   │   ├── services/           # API client services
│   │   ├── store/              # State management
│   │   ├── types/
│   │   └── utils/
│   ├── package.json
│   └── vite.config.ts
│
├── server/                      # Backend (Node.js + Express)
│   ├── src/
│   │   ├── config/             # Configuration files
│   │   │   ├── database.ts
│   │   │   ├── redis.ts
│   │   │   └── aws.ts
│   │   ├── controllers/        # Route controllers
│   │   │   ├── authController.ts
│   │   │   ├── projectController.ts
│   │   │   ├── assetController.ts
│   │   │   └── aiController.ts
│   │   ├── middleware/         # Express middleware
│   │   │   ├── auth.ts
│   │   │   ├── errorHandler.ts
│   │   │   └── validation.ts
│   │   ├── models/             # Database models
│   │   │   ├── User.ts
│   │   │   ├── Project.ts
│   │   │   ├── Asset.ts
│   │   │   └── Node.ts
│   │   ├── routes/             # API routes
│   │   │   ├── auth.ts
│   │   │   ├── projects.ts
│   │   │   ├── assets.ts
│   │   │   └── ai.ts
│   │   ├── services/           # Business logic
│   │   │   ├── aiService.ts
│   │   │   ├── assetService.ts
│   │   │   ├── projectService.ts
│   │   │   └── websocketService.ts
│   │   ├── utils/              # Utilities
│   │   │   ├── logger.ts
│   │   │   ├── encryption.ts
│   │   │   └── validation.ts
│   │   ├── types/              # TypeScript types
│   │   └── server.ts           # Main server file
│   ├── tests/
│   ├── package.json
│   └── tsconfig.json
│
├── shared/                      # Shared types/utils
│   ├── types/
│   └── constants/
│
├── docker-compose.yml          # Docker setup
├── .env.example
└── package.json                # Root package.json
```

---

## 🔧 Technology Stack

### Frontend
- **React 18** - UI library
- **TypeScript** - Type safety
- **Vite** - Build tool
- **TanStack Query** - Server state management
- **Zustand** - Client state management
- **Socket.io-client** - Real-time communication
- **Axios** - HTTP client

### Backend
- **Node.js 20+** - Runtime
- **Express.js** - Web framework
- **TypeScript** - Type safety
- **MongoDB** - Database
- **Mongoose** - ODM
- **Redis** - Caching & sessions
- **Socket.io** - WebSocket server
- **JWT** - Authentication
- **Multer** - File uploads
- **Bull** - Job queue for async tasks

### DevOps
- **Docker** - Containerization
- **Docker Compose** - Local development
- **PM2** - Process management
- **Winston** - Logging
- **Jest** - Testing

---

## 📋 Phase 0: Node.js Backend Setup

### Step 1: Initialize Backend Project
```bash
cd G:\Developments\00LETTERBLACK_GenEdit_1
mkdir server
cd server
npm init -y
```

### Step 2: Install Dependencies
```bash
# Core dependencies
npm install express cors dotenv mongoose redis socket.io jsonwebtoken bcryptjs

# File handling
npm install multer @aws-sdk/client-s3

# Validation & utilities
npm install joi helmet compression morgan

# AI SDKs
npm install @google/generative-ai openai

# Development dependencies
npm install -D typescript @types/node @types/express @types/cors @types/multer
npm install -D nodemon ts-node @types/jsonwebtoken @types/bcryptjs
npm install -D eslint @typescript-eslint/parser @typescript-eslint/eslint-plugin
npm install -D jest @types/jest ts-jest supertest @types/supertest
```

### Step 3: Create Backend Structure
```typescript
// server/src/server.ts
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import { createServer } from 'http';
import { Server } from 'socket.io';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: process.env.CLIENT_URL || 'http://localhost:3001',
    credentials: true
  }
});

// Middleware
app.use(helmet());
app.use(cors({
  origin: process.env.CLIENT_URL || 'http://localhost:3001',
  credentials: true
}));
app.use(compression());
app.use(morgan('dev'));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Routes
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date() });
});

// Import routes
import authRoutes from './routes/auth';
import projectRoutes from './routes/projects';
import assetRoutes from './routes/assets';
import aiRoutes from './routes/ai';

app.use('/api/auth', authRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/assets', assetRoutes);
app.use('/api/ai', aiRoutes);

// WebSocket setup
io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);
  
  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

const PORT = process.env.PORT || 5000;

httpServer.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});

export { app, io };
```

---

## 🗄️ Database Schema (MongoDB)

### User Model
```typescript
// server/src/models/User.ts
import mongoose, { Schema, Document } from 'mongoose';

export interface IUser extends Document {
  email: string;
  password: string;
  name: string;
  apiKeys: {
    gemini?: string;
    openai?: string;
    custom?: string;
  };
  settings: {
    theme: 'light' | 'dark';
    notifications: boolean;
  };
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema({
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  name: { type: String, required: true },
  apiKeys: {
    gemini: { type: String, select: false },
    openai: { type: String, select: false },
    custom: { type: String, select: false }
  },
  settings: {
    theme: { type: String, enum: ['light', 'dark'], default: 'dark' },
    notifications: { type: Boolean, default: true }
  }
}, { timestamps: true });

export default mongoose.model<IUser>('User', UserSchema);
```

### Project Model
```typescript
// server/src/models/Project.ts
import mongoose, { Schema, Document } from 'mongoose';

export interface IProject extends Document {
  name: string;
  description?: string;
  userId: mongoose.Types.ObjectId;
  nodes: any[];
  connections: any[];
  timeline: {
    tracks: any[];
    clips: any[];
  };
  settings: any;
  collaborators: mongoose.Types.ObjectId[];
  isPublic: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const ProjectSchema = new Schema({
  name: { type: String, required: true },
  description: { type: String },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  nodes: [{ type: Schema.Types.Mixed }],
  connections: [{ type: Schema.Types.Mixed }],
  timeline: {
    tracks: [{ type: Schema.Types.Mixed }],
    clips: [{ type: Schema.Types.Mixed }]
  },
  settings: { type: Schema.Types.Mixed, default: {} },
  collaborators: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  isPublic: { type: Boolean, default: false }
}, { timestamps: true });

export default mongoose.model<IProject>('Project', ProjectSchema);
```

### Asset Model
```typescript
// server/src/models/Asset.ts
import mongoose, { Schema, Document } from 'mongoose';

export interface IAsset extends Document {
  name: string;
  type: 'image' | 'video' | 'audio';
  url: string;
  thumbnail?: string;
  projectId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  nodeId?: string;
  metadata: {
    size: number;
    duration?: number;
    dimensions?: { width: number; height: number };
    mimeType: string;
  };
  createdAt: Date;
}

const AssetSchema = new Schema({
  name: { type: String, required: true },
  type: { type: String, enum: ['image', 'video', 'audio'], required: true },
  url: { type: String, required: true },
  thumbnail: { type: String },
  projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  nodeId: { type: String },
  metadata: {
    size: { type: Number, required: true },
    duration: { type: Number },
    dimensions: {
      width: { type: Number },
      height: { type: Number }
    },
    mimeType: { type: String, required: true }
  }
}, { timestamps: true });

export default mongoose.model<IAsset>('Asset', AssetSchema);
```

---

## 🔐 API Endpoints

### Authentication
```
POST   /api/auth/register       - Register new user
POST   /api/auth/login          - Login user
POST   /api/auth/logout         - Logout user
GET    /api/auth/me             - Get current user
PUT    /api/auth/api-keys       - Update API keys
```

### Projects
```
GET    /api/projects            - Get all user projects
GET    /api/projects/:id        - Get project by ID
POST   /api/projects            - Create new project
PUT    /api/projects/:id        - Update project
DELETE /api/projects/:id        - Delete project
POST   /api/projects/:id/share  - Share project
```

### Assets
```
GET    /api/assets              - Get all assets for project
GET    /api/assets/:id          - Get asset by ID
POST   /api/assets/upload       - Upload asset
DELETE /api/assets/:id          - Delete asset
GET    /api/assets/:id/download - Download asset
```

### AI Generation
```
POST   /api/ai/generate/image   - Generate image
POST   /api/ai/generate/video   - Generate video
GET    /api/ai/status/:jobId    - Check generation status
```

---

## 🔄 WebSocket Events

### Client → Server
```typescript
'project:join'         - Join project room
'project:leave'        - Leave project room
'project:update'       - Update project state
'node:add'            - Add node
'node:update'         - Update node
'node:delete'         - Delete node
'cursor:move'         - Update cursor position
```

### Server → Client
```typescript
'project:updated'      - Project state changed
'node:added'          - Node added by collaborator
'node:updated'        - Node updated by collaborator
'node:deleted'        - Node deleted by collaborator
'user:joined'         - User joined project
'user:left'           - User left project
'cursor:moved'        - Collaborator cursor moved
```

---

## 🚀 Updated Reconstruction Phases

### Phase 0: Backend Foundation
- [ ] Set up Node.js/Express server
- [ ] Configure MongoDB connection
- [ ] Set up Redis for caching
- [ ] Create basic authentication system
- [ ] Set up WebSocket server
- [ ] Create health check endpoint

### Phase 1: Authentication & Users
- [ ] Implement user registration
- [ ] Implement JWT authentication
- [ ] Create user profile management
- [ ] Add API key encryption/storage
- [ ] Set up session management

### Phase 2: Project Management
- [ ] Create project CRUD endpoints
- [ ] Implement project listing/filtering
- [ ] Add project sharing functionality
- [ ] Set up real-time project sync
- [ ] Add project versioning

### Phase 3: Asset Management
- [ ] Set up file upload (Multer)
- [ ] Implement S3/local storage
- [ ] Create thumbnail generation
- [ ] Add asset metadata extraction
- [ ] Implement asset CDN

### Phase 4: AI Integration
- [ ] Integrate Gemini API
- [ ] Add job queue for generations
- [ ] Implement progress tracking
- [ ] Add retry logic
- [ ] Create webhook handlers

### Phase 5: Frontend Integration
- [ ] Create API client service
- [ ] Implement TanStack Query
- [ ] Set up Socket.io client
- [ ] Add authentication flow
- [ ] Connect all features

---

## 🐳 Docker Setup

```yaml
# docker-compose.yml
version: '3.8'

services:
  mongodb:
    image: mongo:7
    container_name: letterblack-mongo
    ports:
      - "27017:27017"
    environment:
      MONGO_INITDB_ROOT_USERNAME: admin
      MONGO_INITDB_ROOT_PASSWORD: password
    volumes:
      - mongo-data:/data/db

  redis:
    image: redis:7-alpine
    container_name: letterblack-redis
    ports:
      - "6379:6379"
    volumes:
      - redis-data:/data

  server:
    build: ./server
    container_name: letterblack-server
    ports:
      - "5000:5000"
    environment:
      - NODE_ENV=development
      - MONGODB_URI=mongodb://admin:password@mongodb:27017/letterblack?authSource=admin
      - REDIS_URL=redis://redis:6379
    depends_on:
      - mongodb
      - redis
    volumes:
      - ./server:/app
      - /app/node_modules

  client:
    build: ./client
    container_name: letterblack-client
    ports:
      - "3001:3001"
    environment:
      - VITE_API_URL=http://localhost:5000
    volumes:
      - ./client:/app
      - /app/node_modules

volumes:
  mongo-data:
  redis-data:
```

---

## 🎯 Benefits of Node.js Backend

1. **Real-time Collaboration** - WebSocket support for live updates
2. **Scalability** - Handle multiple concurrent AI generation jobs
3. **Security** - Centralized API key management
4. **Performance** - Redis caching for fast data access
5. **File Management** - Robust asset upload/storage system
6. **Authentication** - Secure user management with JWT
7. **Job Queue** - Handle long-running AI tasks asynchronously
8. **Monitoring** - Centralized logging and error tracking

---

## 📊 Next Steps

1. **Phase 0**: Set up Node.js backend structure
2. **Database**: Connect MongoDB and create models
3. **API**: Build REST endpoints
4. **WebSocket**: Set up real-time communication
5. **Frontend**: Update client to use backend API

Would you like to start with **Phase 0: Backend Foundation**? 🚀
