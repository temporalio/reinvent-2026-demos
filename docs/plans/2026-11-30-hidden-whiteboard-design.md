# Hidden booth whiteboard

The existing Temporal wordmark above Crash Course opens a staff whiteboard. Its image, text and geometry stay unchanged. The shortcut emits a separate screensaver event, so it neither exits to Crew nor appears in mission cards or orbiting planets.

Excalidraw is a separate Vite HTML entry served under the existing local `/booth/` route. It runs in one iframe filling the saved demo area. Its editor code loads only when opened. Fonts are copied into local launcher assets, following the [Excalidraw installation guidance](https://github.com/excalidraw/excalidraw/blob/master/dev-docs/docs/%40excalidraw/excalidraw/installation.mdx).

The editor saves its scene and imported image data to browser storage on that Mini. A storage failure leaves the current drawing usable and asks staff to keep the board open until finished. File import, save, export and image insertion controls are disabled. The pen tool starts selected and stays active between strokes, accepting stylus or finger input. No collaboration server or provider account is needed. Existing footer controls provide navigation away, and the whiteboard is exempt from the automatic return timer.

Validation covers the dedicated screensaver event, standalone station identity, idle exemption, full-panel dimensions, real pointer opening, drawing and reopening a stored scene. Compare the logo geometry against the previous launcher, and verify editor resources load from the booth origin.
