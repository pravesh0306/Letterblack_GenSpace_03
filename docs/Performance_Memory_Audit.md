# Performance Profiling - Memory Usage Audit

This document outlines the steps to perform a memory usage audit using Chrome DevTools, focusing on identifying potential memory leaks or excessive memory consumption when the application is idle.

## Goal
Ensure the application's memory footprint remains stable and low when idle for an extended period (e.g., 30 minutes), indicating no significant memory leaks.

## Audit Steps

### 1. Prepare the Environment
1.  **Open LETTERBLACK GenEdit:** Launch the application in Google Chrome.
2.  **Open Chrome DevTools:** Press `F12` or right-click anywhere on the page and select "Inspect".
3.  **Navigate to Memory Tab:** In DevTools, go to the "Memory" panel.

### 2. Establish Baseline Memory Usage
1.  **Perform Initial Actions:** Interact with the application briefly (e.g., open/close sidebar, navigate to Gallery, add a node) to load all necessary components.
2.  **Force Garbage Collection:** Click the "Collect garbage" icon (a trash can) in the Memory panel. This helps to get a cleaner baseline.
3.  **Take a Heap Snapshot (Snapshot 1):** Click the "Take snapshot" button. This records the current memory state. Note down the "Size" (total memory used).

### 3. Monitor Idle Memory Usage
1.  **Leave Application Idle:** Minimize DevTools or move it to a separate screen. Leave the LETTERBLACK GenEdit application running in the foreground (or a visible tab) for at least 30 minutes without any user interaction.
2.  **Avoid External Factors:** Ensure no other heavy browser tabs or applications are running that might interfere with memory usage.

### 4. Take Subsequent Heap Snapshots
1.  **After 15 Minutes (Snapshot 2):** After 15 minutes of idle time, return to the Memory panel, force garbage collection, and take another heap snapshot. Note the "Size".
2.  **After 30 Minutes (Snapshot 3):** After 30 minutes of idle time, return to the Memory panel, force garbage collection, and take a final heap snapshot. Note the "Size".

### 5. Analyze Snapshots
1.  **Compare Snapshots:**
    *   Select "Snapshot 2" and compare it to "Snapshot 1".
    *   Select "Snapshot 3" and compare it to "Snapshot 2".
    *   In the "Comparison" view (select "Comparison" from the dropdown above the snapshots), look for objects that have significantly increased in "Retained Size" or "Delta" (new objects allocated and not garbage collected).
2.  **Identify Leaks:**
    *   Focus on objects that show a continuous increase across snapshots. These are potential memory leaks.
    *   Look for detached DOM nodes, event listeners that are not cleaned up, or large data structures that are unexpectedly retained.
3.  **Drill Down:**
    *   Click on suspicious objects in the comparison view to see their "Retainers" (what is holding onto them in memory). This helps trace the leak back to the source code.

## Expected Outcome
- The "Size" reported in the heap snapshots should remain relatively stable or decrease slightly over the 30-minute idle period.
- No significant increase in "Retained Size" for application-specific objects should be observed across snapshots.

## Troubleshooting
- If memory continuously increases, use the "Allocation instrumentation on timeline" to record allocations over time and identify where new objects are being created and not released.
- Pay close attention to `useEffect` cleanup functions in React components, event listener removals, and proper disposal of large objects.
