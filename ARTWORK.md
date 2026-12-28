# Artwork and rendering

`src/App.tsx` lists the complete PNG textures in the order of Figma's **Ticket fast loop** (`576:3`). Its five artwork states correspond to the five selected source compositions; the loop isn't a separate sixth artwork. The layered portrait is a flattened Figma export so its overlay blends and print corrections stay baked in. The other four states are the original, already-flattened Figma image assets.

To update the artwork, export the complete composition as a PNG and replace its file in `public/assets/`, or add it there and edit the list in `src/App.tsx`. The surface retains the centered 900 × 1027 Figma frame; textures of other proportions fit inside it without stretching. Update `frameRatio` in `src/surface.ts` if the source frame itself changes. Keep at least one composition in the list.

Drag, swipe, scroll, or use the arrow keys to scrub the states. The order comes from the Figma loop; its original automatic 400 ms playback is intentionally not run so the artwork stays still at rest. Reduced-motion mode switches states without deformation or interpolation. A proportional static image remains available if WebGL is unavailable.

The reference's public client uses Three.js r161, an orthographic artwork pass into a render target, and a fullscreen shader pass for UV distortion and compositing. Its shader bends horizontal and vertical sampling differently near the edges and uses artwork brightness to modulate distortion. Its drag offset responds quickly during a gesture and eases more slowly on release; no wheel handler was found in the inspected scene bundles.

This native WebGL 2 implementation applies those cues to a single tessellated surface. Coarse texture luminance drives an uneven traveling fold, with independent UV compression on either side. The adjacent textures exchange across the fold rather than fading across the entire frame. Hover bends and refracts the print locally; drag and scroll scrub the same reversible transition. Drag release projects recent gesture velocity before settling. No reference shader code, imagery, audio, or UI is used, and the artwork returns to its original, undistorted appearance at rest.
