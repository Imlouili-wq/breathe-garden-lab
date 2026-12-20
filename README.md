# Breathe Garden Lab 0.2 — Living Terrain (test candidate)

Source patch for the existing Garden Lab 0.1/0.1.1 repository. Upload the contents of the patch ZIP at repository root; do not upload the ZIP itself. Keep the existing `.github/workflows/pages.yml` (Ubuntu 24.04 configuration). GitHub Actions installs dependencies, tests, builds, runs Chromium smoke checks and publishes only after success. No changes to Breathe main app.

## Files
`index.html`, `style.css`, `main.js`, `terrain.js`, `terrain-math.js`, `nature.js` (new), `decor.js`, `storage.js`, `package.json`, `offline.mjs`, `terrain.test.mjs`, `smoke.mjs`, `README.md`.

## Controls
Top row: view, build, terrain, camera toggle, undo, redo. The icon with four arrows switches between camera and editing in build/terrain. One finger rotates the camera, two fingers zoom/pan (when camera enabled). In build, choose a thumbnail and touch the terrain; drag to preview, release to place. Objects are fixed Rapier bodies. In terrain mode choose a sculpt tool or one of eight material swatches; open the settings drawer to tune brush and four density sliders. In test mode the FPS counter remains visible.

## Data compatibility
The existing IndexedDB database `garden-lab-01`, store `world`, and key `save` are retained. The v1 record is backed up as `backup-v1` before the v2 migration. Previous square-grid height/coverage are sampled into the organic geometry, legacy green coverage becomes moss; boundary objects are shifted inward only if needed. Old rock rotations/offsets are deliberately replaced with terrain-aligned fixed placement. New saves contain eight weight arrays, original heights, densities and brush settings. Do not clear Safari storage. Actual browser migration remains to be verified by CI. Previous v1 empty/ready origin was not stored, so a migrated save's restore brush uses the ready template; new worlds retain their own original terrain.

## Local verification
Node syntax checks and 6 mathematical tests pass. npm registry DNS failed in the working environment (`EAI_AGAIN`); actual Vite build, shaders, Rapier API integration, Chromium screenshots, offline reload and IndexedDB browser tests have NOT run locally. Expanded `smoke.mjs` runs in GitHub Actions and prevents deployment if a test fails. iPhone and MacBook touch/graphics/performance need real-device testing. No screenshots of the new scene are provided because no real rendered result was available.

## Scope and known limitations
Procedural 3D rock models and nature geometry are first-pass, not professionally art-directed GLB assets. The terrain is one mesh with eight normalized per-vertex material weights and procedural color/roughness; micro detail uses instanced geometry and deterministic sampling, rebuilt after a stroke (not spatially chunked yet). Soft shadows use PCF; terrain self-shadow casting is disabled to reduce shadow artifacts and duplicate flat base geometry is removed. Actual visual disappearance of mottling and plank gaps must be checked. Contact shading is from shadow maps, not a dedicated AO pass. Object previews are placed on release after tapping or dragging; on mouse, hover shows preview. Collision checking uses Rapier shape query when available; the query must be verified in the real browser. Fixed bodies prevent rolling. No water, weather, animals or cloud changes. This is a test candidate, not an accepted production release.
