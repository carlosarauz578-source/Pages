# Window-state editing workflow

Create closed, half-open and open versions of the SAME original panorama. Do not generate each state from the previous edited state.

1. Work on one room first (Home A living room) before processing all six scenes.
2. Change only the window treatment. Preserve the exact room, camera position, window frame, architecture, lighting and all objects outside the window-treatment area.
3. Check alignment by alternating between the original and edited panorama. Window-frame edges must not move.
4. If the editing model changes other parts of the panorama, composite only the edited window region over the original using a mask.
5. Use the naming pattern `assets/states/{sceneId}_{style}_{closed|half|open}.jpg` (example: `la_layered_closed.jpg`).
6. Integrate the three states with a crossfade controlled by the open/close slider or animation. Keep the procedural overlay only as a fallback.

Important: generate one state at a time with an image-editing tool that actually edits the supplied image. Do not accept unchanged images as completed edits.
