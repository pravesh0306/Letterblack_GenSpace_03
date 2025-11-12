# Changelog

## 1.0.0-release - 2025-11-12

### Added
- Initial implementation of API Handler Layer (`src/core/apiHandler.ts`).
- Data Exchange Schema (`docs/schema.json`).
- Local Mock API Sandbox (`mock-server/`).
- Live Agent Event Extensions for generation workflow awareness (`src/components/LiveAgent/LiveAgent.tsx`).
- CLI Encryption Bridge placeholders (`AICore.encryptKey`, `AICore.decryptKey`).
- API Configuration & Key Management UI (`src/components/WorkspaceSettings/ApiManager.tsx`).
- Build Optimization: Code splitting for `Gallery`, `LiveAgent`, `Timeline` components.
- QA Cycle:
    - Unit testing setup with Vitest.
    - Basic unit test for `stateManager.ts`.
    - Integration testing setup with Playwright.
    - Basic integration test for workflow.
    - Placeholder directories for visual and performance tests.

### Changed
- `stateManager.ts`:
    - Updated `UIState` and `getDefaultUIState` to include `apiKeys` and `useEncryptedStorage`.
    - Added `setApiKey` and `toggleUseEncryptedStorage` actions.
    - Updated `APP_VERSION` to `1.0.0-release`.
- `App.tsx`:
    - Integrated `ApiManager` component.
    - Added temporary test buttons for mock generations and encryption/decryption.
    - Implemented `React.lazy` and `Suspense` for code splitting.
- `WorkspaceSettings.tsx`: Refactored to use `ApiManager` component.
- `vite.config.ts`: Integrated Vitest configuration.

### Fixed
- Corrected `addAgentMessage` calls in `LiveAgent.tsx` to match `stateManager` signature.