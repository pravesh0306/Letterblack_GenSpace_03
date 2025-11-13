# Node Engine Validation Pass - QA Checklist

This checklist outlines the key areas to validate for the Node Engine to ensure every node interaction behaves correctly and maintains data integrity.

## Goal
Ensure every node interaction (drag, link, delete, asset generation) behaves correctly, and that the system remains stable and consistent across various operations.

## QA Checklist

### 1. Node Creation/Deletion Lifecycle Events
- [ ] **Create Node:**
    - [ ] Verify new node appears on canvas at expected coordinates.
    - [ ] Verify default properties are correctly assigned (e.g., `promptText` for a Prompt node).
    - [ ] Check Live Agent logs for "Node added" event.
    - [ ] Ensure `stateManager` reflects the new node.
- [ ] **Delete Node (No Assets):**
    - [ ] Verify node is removed from canvas.
    - [ ] Verify associated connections are removed.
    - [ ] Check Live Agent logs for "Node deleted" event (if implemented).
    - [ ] Ensure `stateManager` no longer contains the node.
- [ ] **Delete Node (With Assets):**
    - [ ] Verify confirmation modal appears.
    - [ ] Confirm deletion removes node and its linked assets from Gallery/Timeline.
    - [ ] Check Live Agent logs for relevant deletion events.
    - [ ] Ensure `stateManager` is updated accordingly.
- [ ] **Duplicate Node:**
    - [ ] Verify a new node appears with identical properties (except ID) at an offset position.
    - [ ] Ensure `stateManager` reflects the duplicated node.

### 2. Connection Validity
- [ ] **Create Connection:**
    - [ ] Verify connection line appears between nodes.
    - [ ] Ensure `stateManager` records the new connection.
- [ ] **Delete Connection:**
    - [ ] Verify connection line is removed.
    - [ ] Ensure `stateManager` removes the connection.
- [ ] **Connection Persistence on Reload:**
    - [ ] Create nodes and connections.
    - [ ] Save project (if manual save is available) or rely on auto-save.
    - [ ] Reload the application.
    - [ ] Verify all connections are restored correctly.
- [ ] **Connection Integrity on Node Deletion:**
    - [ ] Create a node with incoming and outgoing connections.
    - [ ] Delete the node.
    - [ ] Verify all connections associated with the deleted node are also removed.

### 3. EventBus Emissions on Generate → Asset Creation → Right Panel Sync
- [ ] **Trigger Image Generation (e.g., from Prompt Node):**
    - [ ] Verify `generationStarted` event is emitted (check Live Agent logs).
    - [ ] Verify `generationFinished` event is emitted upon completion (check Live Agent logs).
    - [ ] Ensure generated asset appears in the Gallery.
    - [ ] Ensure generated asset appears in the Right Panel (if applicable).
    - [ ] Check `stateManager` for the new asset in `uiState.assets`.
- [ ] **Trigger Video Generation:**
    - [ ] Repeat the above steps for video generation.
- [ ] **Error Handling during Generation:**
    - [ ] Simulate an API error (e.g., by temporarily breaking the mock server response).
    - [ ] Verify `generationError` event is emitted (check Live Agent logs).
    - [ ] Ensure appropriate error messages are displayed to the user (e.g., toast, Live Agent chat).

### 4. Node Property Updates
- [ ] **Update Node Properties:**
    - [ ] Modify a property of a node (e.g., `promptText`).
    - [ ] Verify the change is reflected in the node's display.
    - [ ] Ensure `stateManager` reflects the updated property.
    - [ ] Verify persistence of updated properties after reload.

### 5. Canvas Interactions
- [ ] **Pan Canvas:**
    - [ ] Verify canvas can be dragged and offset changes.
    - [ ] Ensure `stateManager` reflects `canvasOffset`.
- [ ] **Zoom Canvas:**
    - [ ] Verify canvas can be zoomed in/out.
    - [ ] Ensure `stateManager` reflects `canvasScale`.
- [ ] **Reset View:**
    - [ ] Verify canvas returns to default offset and scale.

## Metrics to Monitor (Console/DevTools)
- **EventBus Emissions:** Confirm correct events are fired at appropriate times.
- **State Manager Updates:** Verify `uiState` and `agentState` are consistently updated.
- **Network Requests:** Monitor API calls to `/api/nanobanana` and `/api/veo3` during generation.
- **Error Messages:** Check for any unexpected errors or warnings in the console.
