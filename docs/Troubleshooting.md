# Troubleshooting

This document provides solutions to common issues you might encounter while using LETTERBLACK GenEdit.

## Table of Contents

1.  [General Issues](#1-general-issues)
    *   [Application Not Loading](#application-not-loading)
    *   [UI Glitches or Unresponsiveness](#ui-glitches-or-unresponsiveness)
2.  [API & Generation Issues](#2-api--generation-issues)
    *   [API Key Invalid or Missing](#api-key-invalid-or-missing)
    *   [Generation Failed](#generation-failed)
    *   [Mock API Server Not Responding](#mock-api-server-not-responding)
3.  [Performance Issues](#3-performance-issues)
    *   [Slow UI or Generations](#slow-ui-or-generations)
4.  [Development Issues](#4-development-issues)
    *   [Build Errors](#build-errors)
    *   [Test Failures](#test-failures)

---

## 1. General Issues

### Application Not Loading

**Problem:** The application does not load in the browser, or you see a blank screen.

**Possible Solutions:**
*   **Check your terminal:** Ensure your development server (`npm run dev`) is running without errors.
*   **Browser Console:** Open your browser's developer console (F12) and check for any JavaScript errors.
*   **Port Conflicts:** Make sure no other application is using the same port (e.g., 3000 or 5173) as LETTERBLACK GenEdit.
*   **Clear Cache:** Try clearing your browser's cache and cookies, then refresh the page.

### UI Glitches or Unresponsiveness

**Problem:** The user interface appears broken, elements are misplaced, or the application is unresponsive.

**Possible Solutions:**
*   **Refresh the page:** A simple refresh can often resolve temporary UI issues.
*   **Check browser compatibility:** Ensure you are using a modern web browser (Chrome, Firefox, Edge, Safari).
*   **Restart the application:** Close your terminal and restart the development server.
*   **Report a bug:** If the issue persists, please report it with detailed steps to reproduce.

## 2. API & Generation Issues

### API Key Invalid or Missing

**Problem:** You receive errors related to invalid or missing API keys when attempting to generate content.

**Possible Solutions:**
*   **Check API Manager:** Navigate to "Setup APIs" in the sidebar and ensure your Google NanoBanana, Veo 3, and Custom API keys are correctly entered.
*   **Validation Status:** Look for visual indicators (e.g., red borders) and status messages in the API Manager.
*   **Encrypted Storage:** If "Use Encrypted Storage (CLI Bridge)" is enabled, ensure your CLI bridge is correctly set up and running (if applicable). Decryption errors will prevent keys from being used.
*   **Key Source:** Double-check that you are using the correct API keys provided by the respective service providers.

### Generation Failed

**Problem:** Image or video generation requests fail, and the Live Agent reports an error.

**Possible Solutions:**
*   **Check Live Agent Logs:** The Live Agent's "Logs" tab will provide more detailed error messages.
*   **API Key Validity:** Verify your API keys as described above.
*   **Prompt/Config Validity:** Ensure your prompt text or generation configuration is valid and adheres to the model's requirements.
*   **Mock API Server:** If you are using the mock API server, ensure it is running (`node index.js` in `mock-server/`).
*   **Network Issues:** Check your internet connection.
*   **Model Limits:** You might have hit rate limits or usage quotas for the AI models. Check your service provider's dashboard.

### Mock API Server Not Responding

**Problem:** When running in development, generation requests fail, and the console shows network errors related to `localhost:3001`.

**Possible Solutions:**
*   **Start Mock Server:** Ensure you have started the mock API server by navigating to `LETTERBLACK_GenEdit_1/LETTERBLACK_GenEdit_1/mock-server` and running `node index.js`.
*   **Port Conflict:** Verify that port 3001 is not being used by another application.

## 3. Performance Issues

### Slow UI or Generations

**Problem:** The application feels sluggish, or content generation takes an unusually long time.

**Possible Solutions:**
*   **System Resources:** Check your computer's CPU, memory, and GPU usage. Close any unnecessary applications.
*   **Browser Performance:** Ensure your browser is up to date.
*   **Network Speed:** Slow internet can impact generation times, especially for large assets.
*   **Model Complexity:** Very complex prompts or high-resolution generation requests can naturally take longer.
*   **Build Optimization:** Ensure you are running a production build (`npm run build`) for deployment, as development builds are not optimized for performance.

## 4. Development Issues

### Build Errors

**Problem:** The `npm run build` command fails with errors.

**Possible Solutions:**
*   **Check Console Output:** Read the error messages in your terminal carefully. They often point to the exact file and line number of the issue.
*   **Dependencies:** Ensure all `npm` dependencies are correctly installed (`npm install`).
*   **TypeScript Errors:** If you have TypeScript errors, resolve them before building.
*   **Vite/Webpack Config:** Review `vite.config.ts` for any misconfigurations.

### Test Failures

**Problem:** Unit or integration tests are failing.

**Possible Solutions:**
*   **Read Test Output:** The test runner (Vitest or Playwright) will provide details on which tests failed and why.
*   **Inspect Code:** Review the code related to the failing tests for logic errors or regressions.
*   **Debug:** Use your IDE's debugger or `console.log` statements to step through the test and the application code.
*   **Environment:** Ensure your test environment is correctly set up (e.g., mock API server running for integration tests if needed).
