# Breathe Garden Lab 0.3A — Art & Vegetation (test)

Incremental patch for the published 0.2 project. Not the finished 0.3 release.

## Install
Unzip Garden-Lab-0.3A-test-patch.zip and upload the files into the root of `imlouili-wq/breathe-garden-lab` (main), replacing same-name files. Keep the existing `.github/workflows/pages.yml` with Ubuntu 24.04. Do not remove any other files. The existing GitHub Actions workflow runs tests, builds, runs Chromium smoke tests and publishes only on success. Never upload into the main Breathe repository.

## Changes
- `art.js`: original deterministic procedural mesh library, 10 plant types and 3 grass types, shared batched geometry, per-vertex colors, curved leaves, branches, blossoms, wind shader. Not external artist-authored GLB assets. No external resources needed.
- `decor.js`: route plant IDs into new library; higher detail and color seams for existing rock variants; existing lantern and plank models preserved.
- `nature.js`: moss and trailing greenery on edge (instanced), shorter ground grass, wind control.
- `main.js`: plant catalog, filtering, preview, fixed colliders, wind control and persistence. Existing plant IDs and world coordinates retained. Backup of first pre-0.3A v2 save under `backup-before-03a`, additive `wind` property in schema v2, no deletion of data.
- `index.html`, `style.css`, `package.json`: UI, version and tests.
- `art.test.mjs`, `smoke.mjs`: additional geometry tests and Chromium checks for maple placement, wind setting and offline persistence.

## Verification
Locally: `node --check` all JS/MJS passed; `node --test terrain.test.mjs` passed 6/6. npm install failed DNS resolution (`EAI_AGAIN registry.npmjs.org`); therefore new Three.js geometry tests, production build, shaders, Rapier interactions, screenshots, browser smoke and mobile FPS have not been verified here. GitHub Actions is the next test gate. Do not interpret successful syntax checking as successful visual verification. Existing offline generator and storage module not replaced. Full migration, iPhone touch, visual review, memory and FPS need device tests. Wind moves foliage and grass, not all branches/stems; shadow animation is approximate. No GLB, authored textures, LOD or additional full architecture, water, fish, sand, sound, atmospheres, full object editor or favorites in this stage. Existing 0.2 functions retained in source; regression checks pending. Moss uses mesh clusters; stone seams are vertex-color details rather than cut geometry.

## Rollback
If the workflow fails, it must not deploy this patch. Keep the prior working published version. For a source rollback, re-upload the previous 0.2 files and restore its package.json and smoke.mjs; unused art.js and art.test.mjs can remain. Do not clear browser data. This patch does not touch the main Breathe app.
