# Artwork and rendering

`src/App.tsx` lists the complete PNG textures in the order of Figma's **Ticket fast loop** (`576:3`). Its five artwork states correspond to the five selected source compositions; the loop isn't a separate sixth artwork. The layered portrait is a flattened Figma export so its overlay blends and print corrections stay baked in. The other four states are the original, already-flattened Figma image assets.

To update the artwork, export the complete composition as a PNG and replace its file in `public/assets/`, or add it there and edit the list in `src/App.tsx`. The centered 900 × 1027 Figma frame fills the available width without stretching; shorter viewports crop the top and bottom. Update `frameRatio` in `src/surface.ts` if the source frame itself changes. Keep at least one composition in the list.

The five compositions flow leftward in Figma’s order. Each is fully visible for a brief hold, followed by a 3.6-second eased slide, instead of the original 400 ms stepped loop. Drag, swipe, scroll, or use the arrow keys to take over; automatic motion gives manual input 4.5 seconds before resuming. Press Space while the artwork is focused to pause or resume automatic motion. Reduced-motion mode disables autoplay and switches compositions without deformation or interpolation. A proportional static image remains available if WebGL is unavailable.

The reference's public client uses Three.js r161, an orthographic artwork pass into a render target, and a fullscreen shader pass for UV distortion and compositing. Its shader bends horizontal and vertical sampling differently near the edges and uses artwork brightness to modulate distortion. Its drag offset responds quickly during a gesture and eases more slowly on release; no wheel handler was found in the inspected scene bundles.

The WebGL 2 shader moves adjacent compositions along a single horizontal strip. The current print exits left as the next enters from the right, without zoom or texture overlap. Hover and drag add only a small vertical response near the edges of each print; the lettering in the center of each print stays undistorted. Drag and scroll scrub the same reversible transition. Drag release projects recent gesture velocity before settling.

The event overlay is independent of the canvas. It uses the three original SVG groups from Figma’s `591:669` EAH logo without a backing rectangle, plus a Google Maps search link for BACKYARD. On narrow or short screens the header takes its own row so it never covers the proportionally fitted ticket.
