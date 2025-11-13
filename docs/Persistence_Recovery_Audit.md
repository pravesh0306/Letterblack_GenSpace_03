# Persistence & Recovery Audit - QA Checklist

This checklist focuses on thoroughly testing the application's ability to persist user data and recover gracefully from various scenarios, including unexpected closures and data corruption.

## Goal
Confirm saved projects reload flawlessly across sessions, ensuring data integrity and a robust recovery mechanism.

## QA Checklist

### 1. Auto-Save Functionality
- [ ] **Basic Auto-Save:**
    - [ ] Make several changes to the workspace (add nodes, clips, change settings).
    - [ ] Close the browser tab/window without manually saving.
    - [ ] Re-open the application.
    - [ ] Verify that the "Auto-saved session detected. Restore?" prompt appears.
    - [ ] Confirm that restoring loads the last auto-saved state correctly.
- [ ] **Auto-Save vs. Manual Save:**
    - [ ] Make changes, then manually save the project.
    - [ ] Make further changes without saving.
    - [ ] Close and re-open the application.
    - [ ] Verify the "Recovered unsaved progress detected. Restore from auto-save?" prompt appears.
    - [ ] Test both "Restore from auto-save" and "Load manually saved project" options.

### 2. Manual Save & Load
- [ ] **Manual Save:**
    - [ ] Create a project with various elements.
    - [ ] Use the "Save Project" functionality (if available, otherwise simulate via export/import).
    - [ ] Verify a project file is downloaded/saved.
- [ ] **Manual Load (Import):**
    - [ ] Start a new project.
    - [ ] Use the "Import Project" functionality to load a previously saved project file.
    - [ ] Verify the project loads correctly with all nodes, timeline, and settings intact.

### 3. Version Mismatch Handling
- [ ] **Simulate Older Version Save:**
    - [ ] (Requires a way to manually edit a saved project file) Change the `meta.version` in a saved `LB_Project.json` to an older, incompatible version (e.g., "0.9.0").
    - [ ] Attempt to import this project.
    - [ ] Verify a "Version mismatch" warning or error is displayed.
    - [ ] Confirm the application handles the old version gracefully (e.g., attempts migration, or prompts user to update).
- [ ] **Simulate Newer Version Save:**
    - [ ] (Requires a way to manually edit a saved project file) Change the `meta.version` in a saved `LB_Project.json` to a future version (e.g., "2.0.0").
    - [ ] Attempt to import this project.
    - [ ] Verify an appropriate warning or error is displayed, indicating the project was created with a newer version.

### 4. Corrupt JSON Detection and Recovery
- [ ] **Simulate Corrupt Auto-Save:**
    - [ ] Manually edit the `LB_AutoSave` entry in `localStorage` to be invalid JSON (e.g., remove a bracket, add extra comma).
    - [ ] Reload the application.
    - [ ] Verify the application detects the corrupt data and does not crash.
    - [ ] Confirm a "Corrupt project file" error is displayed, and the application starts with a fresh state or offers a recovery option.
- [ ] **Simulate Corrupt Manual Save:**
    - [ ] Manually corrupt a saved `LB_Project.json` file.
    - [ ] Attempt to import this file.
    - [ ] Verify the application detects the corrupt data and displays an error message.

### 5. `stateManager.validatePersistence()` Functionality
- [ ] **Call `validatePersistence()`:**
    - [ ] Trigger the `stateManager.actions.validatePersistence()` function (e.g., via a temporary button or console command).
    - [ ] Observe console logs and Live Agent messages for the simulated validation process.
    - [ ] (Once implemented) Verify the function performs its checks and reports findings.

## Metrics to Monitor (Console/DevTools)
- **LocalStorage Access:** Monitor reads and writes to `localStorage` for `LB_AutoSave` and `LB_Project`.
- **Error Messages:** Check for any `JSON.parse` errors or custom validation errors.
- **State Consistency:** After loading/recovering, verify that the `uiState` and `agentState` are as expected.
- **Performance:** Note any significant delays during project load or save operations, especially for large projects.
