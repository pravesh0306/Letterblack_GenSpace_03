# Timeline Interaction Review - QA Checklist

This checklist focuses on validating the functionality and consistency of the Timeline and EditBar interactions.

## Goal
Stress-test multi-track timeline editing for consistency, accuracy, and responsiveness, ensuring all tools behave as expected.

## QA Checklist

### 1. Clip Manipulation
- [ ] **Add Clip:**
    - [ ] Drag an asset from the Gallery to a timeline track.
    - [ ] Verify the clip appears on the track at the correct position and duration.
    - [ ] Ensure `stateManager` reflects the new clip.
    - [ ] Verify the asset's `linkedTo.timeline` property is updated.
- [ ] **Move Clip:**
    - [ ] Drag a clip along its track.
    - [ ] Verify the clip's position updates visually and in `stateManager`.
    - [ ] Drag a clip between different tracks.
    - [ ] Verify the clip moves to the new track and its `trackId` in `stateManager` is updated.
- [ ] **Resize Clip (Drag Edges):**
    - [ ] Drag the start and end edges of a clip.
    - [ ] Verify the clip's duration and start/end times update visually and in `stateManager`.
    - [ ] Ensure resizing respects minimum duration limits.
- [ ] **Split Clip (Cut Tool):**
    - [ ] Select a clip and use the cut tool (if available) or a context menu action.
    - [ ] Verify the clip splits into two at the playhead position.
    - [ ] Ensure the two new clips have correct start times and durations.
    - [ ] Verify `stateManager` reflects the split clips.
- [ ] **Delete Clip:**
    - [ ] Select a clip and delete it.
    - [ ] Verify the clip is removed from the timeline.
    - [ ] Ensure `stateManager` no longer contains the clip.
    - [ ] Verify the asset's `linkedTo.timeline` property is cleared.

### 2. EditBar Tools
- [ ] **Speed Adjustment:**
    - [ ] Select a clip.
    - [ ] Adjust the speed using the EditBar control.
    - [ ] Verify the clip's visual duration changes (if applicable) and its `speed` property in `stateManager` is updated.
    - [ ] Playback the clip to confirm speed change.
- [ ] **Crossfade (Placeholder):**
    - [ ] Select two overlapping clips and apply a crossfade (if UI exists).
    - [ ] Verify visual representation of crossfade (if implemented).
    - [ ] Ensure `stateManager` reflects crossfade properties.
- [ ] **Playback Controls:**
    - [ ] **Play/Pause:** Verify playhead moves, and `isPlaying` state updates.
    - [ ] **Seek:** Drag the playhead to different positions. Verify `playheadPosition` updates.
    - [ ] **Loop:** (If implemented) Verify playback loops within a defined range.

### 3. Multi-Track Behavior
- [ ] **Overlapping Clips:**
    - [ ] Place clips on different tracks that overlap in time.
    - [ ] Verify correct visual layering and playback behavior (e.g., top track video takes precedence).
- [ ] **Track Management:**
    - [ ] Add/remove tracks (if implemented).
    - [ ] Verify `stateManager` reflects track changes.

### 4. Persistence
- [ ] **Timeline State on Reload:**
    - [ ] Create a complex timeline with multiple clips, tracks, and edits.
    - [ ] Save project (if manual save is available) or rely on auto-save.
    - [ ] Reload the application.
    - [ ] Verify the timeline state (clips, positions, durations, speeds) is fully restored.

## Console Metrics to Monitor

During testing, pay attention to the browser's developer console for the following:

- **Playhead Drift:**
    - Monitor `playheadPosition` updates during playback. Look for inconsistencies or jumps.
    - Check if `playheadPosition` accurately reflects the visual position.
- **Render Timing:**
    - Observe any performance warnings or long frame times during complex timeline operations (e.g., many clips, rapid resizing).
    - Look for jank or stuttering during playback.
- **State Sync Delay:**
    - After performing an action (e.g., moving a clip), check how quickly `stateManager` updates and how quickly the UI reflects that update.
    - Look for any noticeable lag between user action and UI response.
- **Error Messages:**
    - Any unexpected errors or warnings related to timeline rendering, state updates, or media playback.
- **EventBus Emissions:**
    - Confirm `timelineUpdated` events are emitted correctly after modifications.
