# UI audit and redesign

## What was wrong
- Video Studio was one 2800 px page. Everything was stacked, so the preview scrolled away.
- Sidebar was a flat list with no groups.
- No global project switcher. Each page asked for a project in its own way.
- Pages with no project showed a bare message.
- Leaving a page with unsaved edits could lose them.
- Settings did not show whether FFmpeg, the speech model or the upscaler were ready.
- No way to remove a project.

## What changed
- Sidebar groups: Home, Create (Song, Video, Shorts, Mixes), Publish (Release), System (Connections, Settings).
- Top bar project chooser on project pages, with "+ New project". Last project is remembered.
- Home shows every project as a card with steps (Lyrics, Audio, Timed, Video, Short, Released) and a "next step" button.
- Video Studio has a sticky preview on the left and three tabs on the right: Lyrics & timing, Look, Export. Page height dropped to about 1170 px.
- Timing banner: red and blocking only for real errors. Warnings say you can still export.
- Unsaved-change guard when switching page or project.
- Song page: "Remove this project" (archived, not deleted).
- Settings: "Your setup" card with FFmpeg, speech model, upscaler, Library folder and data folder.
- Empty states with a clear button on every page that needs a project.

## Checked
- 114 automated tests pass (new: dashboard next-step and app tools).
- End-to-end smoke test passes on the new layout (create, import, cues, style, export, restart).

## Ideas for later (not done)
- Mixes slideshow with a picture per song.
- Keyboard shortcuts list.
- Dark/light toggle.
- Suno, YouTube upload and scheduling (Phases 2 to 4, only when you ask).
