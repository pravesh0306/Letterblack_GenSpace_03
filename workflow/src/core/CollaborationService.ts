import { db, auth } from './firebase';
import { doc, collection, onSnapshot, setDoc, getDoc, updateDoc } from 'firebase/firestore';
import { stateManager, UIState } from './stateManager';
import { eventBus } from './eventBus';

interface ProjectMetadata {
  owner: string;
  members: string[];
  lastUpdated: number;
  appVersion: string;
}

interface PresenceData {
  projectId: string;
  cursor: { x: number; y: number };
  lastActive: number;
}

class CollaborationService {
  private currentProjectId: string | null = null;
  private unsubscribeFromProject: (() => void) | null = null;
  private unsubscribeFromPresence: (() => void) | null = null;
  private currentUserId: string | null = null;

  constructor() {
    // Listen for auth state changes to get current user ID
    auth.onAuthStateChanged(user => {
      this.currentUserId = user ? user.uid : null;
      if (!this.currentUserId) {
        this.leaveProject(); // Automatically leave if user logs out
      }
    });
  }

  public async createProject(initialState: UIState): Promise<string> {
    if (!this.currentUserId) {
      throw new Error('User not authenticated to create project.');
    }

    const projectId = `collab-${Date.now()}-${this.currentUserId.substring(0, 5)}`;
    const projectRef = doc(db, 'projects', projectId);

    const projectData = {
      owner: this.currentUserId,
      members: [this.currentUserId],
      state: initialState,
      lastUpdated: Date.now(),
      appVersion: initialState.appVersion,
    };

    await setDoc(projectRef, projectData);
    stateManager.actions.addAgentLog(`Created new collaborative project: ${projectId}`);
    eventBus.emit('projectCreated', projectId);
    return projectId;
  }

  public async joinProject(projectId: string) {
    if (!this.currentUserId) {
      throw new Error('User not authenticated to join project.');
    }
    if (this.currentProjectId === projectId) {
      stateManager.actions.addAgentLog(`Already joined project: ${projectId}`);
      return;
    }

    this.leaveProject(); // Leave any currently joined project

    this.currentProjectId = projectId;
    stateManager.actions.addAgentLog(`Attempting to join collaborative project: ${projectId}`);

    const projectRef = doc(db, 'projects', projectId);
    const projectSnap = await getDoc(projectRef);

    if (!projectSnap.exists()) {
      throw new Error(`Project with ID ${projectId} not found.`);
    }

    const projectData = projectSnap.data() as { state: UIState; members: string[]; owner: string; appVersion: string };

    // Update local state with project data
    stateManager.setUIState(projectData.state);
    stateManager.setUIState(prevState => ({
      isCollaborative: true,
      collaborators: projectData.members,
      ownerId: projectData.owner,
      permissions: projectData.owner === this.currentUserId ? 'owner' : 'editor', // Simplified permission
      projectId: projectId,
    }));

    // Add current user to members if not already there
    if (!projectData.members.includes(this.currentUserId)) {
      await updateDoc(projectRef, {
        members: [...projectData.members, this.currentUserId],
      });
    }

    // Set up real-time listener for project state changes
    this.unsubscribeFromProject = onSnapshot(projectRef, (snapshot) => {
      const updatedData = snapshot.data() as { state: UIState; members: string[]; owner: string; appVersion: string };
      if (updatedData) {
        // Apply remote changes to local state, avoiding self-inflicted updates
        // This is a simplified merge strategy (last-writer-wins for full state)
        // A more robust solution would use JSON patches or CRDTs
        stateManager.setUIState(updatedData.state);
        stateManager.setUIState(prevState => ({
          collaborators: updatedData.members,
          ownerId: updatedData.owner,
          appVersion: updatedData.appVersion,
          lastSynced: new Date().toISOString(),
        }));
        stateManager.actions.addAgentLog('Project state updated from cloud.');
      }
    });

    // Set up presence tracking
    this.setupPresence();
    stateManager.actions.addAgentLog(`Successfully joined project: ${projectId}`);
    eventBus.emit('projectJoined', projectId);
  }

  public leaveProject() {
    if (this.unsubscribeFromProject) {
      this.unsubscribeFromProject();
      this.unsubscribeFromProject = null;
      stateManager.actions.addAgentLog(`Left collaborative project: ${this.currentProjectId}`);
    }
    if (this.unsubscribeFromPresence) {
      this.unsubscribeFromPresence();
      this.unsubscribeFromPresence = null;
      // Remove presence document from Firestore
      if (this.currentUserId && this.currentProjectId) {
        const presenceRef = doc(db, 'presence', this.currentUserId);
        setDoc(presenceRef, { projectId: null, lastActive: Date.now() }); // Mark as offline
      }
    }
    this.currentProjectId = null;
    stateManager.setUIState(prevState => ({
      isCollaborative: false,
      collaborators: [],
      ownerId: '',
      permissions: 'owner',
      projectId: `local-${Date.now()}`, // Reset to a local project ID
    }));
  }

  private setupPresence() {
    if (!this.currentUserId || !this.currentProjectId) return;

    const presenceRef = doc(db, 'presence', this.currentUserId);

    // Update presence periodically
    const updateInterval = setInterval(() => {
      if (this.currentProjectId && this.currentUserId) {
        const uiState = stateManager.getUIState();
        setDoc(presenceRef, {
          projectId: this.currentProjectId,
          cursor: { x: uiState.canvasOffset.x, y: uiState.canvasOffset.y }, // Simplified cursor
          lastActive: Date.now(),
        }, { merge: true });
      } else {
        clearInterval(updateInterval);
      }
    }, 10000); // Every 10 seconds

    // Listen for other users' presence
    const presenceCollectionRef = collection(db, 'presence');
    this.unsubscribeFromPresence = onSnapshot(presenceCollectionRef, (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        const presence = change.doc.data() as PresenceData;
        if (presence.projectId === this.currentProjectId && change.doc.id !== this.currentUserId) {
          stateManager.actions.addAgentLog(`Collaborator ${change.doc.id} is active at ${presence.cursor.x}, ${presence.cursor.y}`);
          // TODO: Update UI to show collaborator cursors
        }
      });
    });
  }

  public async updateProjectState(newState: UIState) {
    if (!this.currentProjectId || !this.currentUserId) {
      throw new Error('Not in a collaborative project.');
    }
    if (stateManager.getUIState().permissions === 'viewer') {
      throw new Error('Viewers cannot update project state.');
    }

    const projectRef = doc(db, 'projects', this.currentProjectId);
    await updateDoc(projectRef, {
      state: newState,
      lastUpdated: Date.now(),
    });
    stateManager.setUIState(prevState => ({ lastSynced: new Date().toISOString() }));
    stateManager.actions.addAgentLog('Project state pushed to cloud.');
  }

  // Placeholder for versioning
  public async saveSnapshot(state: UIState, message: string) {
    if (!this.currentProjectId) return;
    const snapshotsRef = collection(db, 'projects', this.currentProjectId, 'snapshots');
    await setDoc(doc(snapshotsRef), {
      state: state,
      timestamp: Date.now(),
      userId: this.currentUserId,
      message: message,
    });
    stateManager.actions.addAgentLog('Project snapshot saved.');
  }

  // Placeholder for fetching snapshots
  public async getSnapshots(projectId: string) {
    const snapshotsRef = collection(db, 'projects', projectId, 'snapshots');
    // TODO: Implement fetching and ordering snapshots
    stateManager.actions.addAgentLog('Fetching project snapshots (placeholder).');
    return [];
  }

  // Placeholder for commenting
  public async addComment(targetId: string, message: string) {
    if (!this.currentProjectId || !this.currentUserId) return;
    const commentsRef = collection(db, 'projects', this.currentProjectId, 'comments');
    await setDoc(doc(commentsRef), {
      targetId: targetId,
      message: message,
      userId: this.currentUserId,
      timestamp: Date.now(),
    });
    stateManager.actions.addAgentLog(`Comment added to ${targetId}.`);
  }

  // Placeholder for fetching comments
  public async getComments(projectId: string, targetId: string) {
    const commentsRef = collection(db, 'projects', projectId, 'comments');
    // TODO: Implement fetching comments for a targetId
    stateManager.actions.addAgentLog(`Fetching comments for ${targetId} (placeholder).`);
    return [];
  }

  // Placeholder for object-level locking
  public async acquireLock(objectId: string): Promise<boolean> {
    if (!this.currentProjectId || !this.currentUserId) return false;
    const lockRef = doc(db, 'projects', this.currentProjectId, 'locks', objectId);
    const lockSnap = await getDoc(lockRef);

    if (lockSnap.exists() && lockSnap.data()?.userId !== this.currentUserId) {
      stateManager.actions.addAgentLog(`Object ${objectId} is locked by ${lockSnap.data()?.userId}.`);
      return false; // Locked by another user
    }

    await setDoc(lockRef, { userId: this.currentUserId, timestamp: Date.now() });
    stateManager.actions.addAgentLog(`Acquired lock on ${objectId}.`);
    return true;
  }

  public async releaseLock(objectId: string): Promise<void> {
    if (!this.currentProjectId || !this.currentUserId) return;
    const lockRef = doc(db, 'projects', this.currentProjectId, 'locks', objectId);
    const lockSnap = await getDoc(lockRef);

    if (lockSnap.exists() && lockSnap.data()?.userId === this.currentUserId) {
      await setDoc(lockRef, { userId: null, timestamp: Date.now() }); // Release lock
      stateManager.actions.addAgentLog(`Released lock on ${objectId}.`);
    }
  }
}

export const collaborationService = new CollaborationService();