# QA Regression Cycle - Targets

This document outlines the key targets and benchmarks for the QA Regression Cycle to ensure the stability, performance, and accessibility of LETTERBLACK GenEdit v1.0.1.

## Goal
Validate smooth operation, WCAG compliance, and overall quality against defined benchmarks.

## Regression Targets

### 1. Timeline Drag Smoothness
- **Target:** ≤ 16 ms/frame (equivalent to 60 FPS) during clip dragging and resizing.
- **Verification:**
    - Use Chrome DevTools Performance tab to record CPU and FPS during drag/resize operations.
    - Observe visual smoothness of clips moving on the timeline.
    - Check for jank or dropped frames.

### 2. Node Connect/Generate Responsiveness
- **Target:** No dropped events or noticeable lag during node connection or asset generation.
- **Verification:**
    - Connect nodes and observe immediate visual feedback.
    - Trigger asset generation from a Prompt node.
    - Monitor Live Agent logs for `generationStarted` and `generationFinished` events.
    - Ensure UI remains responsive during generation (e.g., no frozen UI).

### 3. Auto-Save Consistency
- **Target:** Auto-save debounce mechanism consistently triggers within 1.5 seconds after user inactivity.
- **Verification:**
    - Make a change in the UI (e.g., move a node, change a setting).
    - Stop interacting with the application.
    - Observe `localStorage` for the `LB_AutoSave` key to be updated within 1.5 seconds.
    - Verify the `isSaved` state in the Header updates to `true` after auto-save.

### 4. Accessibility Compliance (axe-core baseline)
- **Target:** Passes axe-core baseline with 0 critical or serious violations.
- **Verification:**
    - Run the "Run A11y Audit" button in development mode.
    - Review the console output and `SystemLogsModal` for reported violations.
    - Address all critical and serious issues.
    - Aim for 0 violations across all categories.

### 5. Lighthouse Score
- **Target:** Score ≥ 90 overall for Performance, Accessibility, Best Practices, and SEO.
- **Verification:**
    - Run a Lighthouse audit (in Chrome DevTools or via CLI) on a production build of the application.
    - Focus on improving metrics for Performance (LCP, CLS, TBT), Accessibility, and Best Practices.

## Metrics to Monitor
- **FPS (Frames Per Second):** Maintain a consistent 60 FPS during interactive operations.
- **Memory Usage:** Monitor for leaks or excessive consumption, especially after prolonged use.
- **CPU Usage:** Keep CPU usage low during idle periods and reasonable during active use.
- **Network Latency:** Ensure API calls are efficient and do not block the main thread.
- **Console Errors/Warnings:** Continuously monitor the browser console for any errors or warnings.
