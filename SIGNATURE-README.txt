Garden Lab 0.3A.1 — Signature Bonsai
Upload the four code files at repository root (replace existing files). This is a source patch, not a compiled build. GitHub Actions must pass before publication.
New catalog IDs: bonsaiSignature, bonsaiClassic. Classic uses the actual 0.2 source geometry. Existing bonsai ID and seed unchanged. No storage schema change.
Signature uses two batched meshes, procedural vertex colors and smooth normals; not GLB, no baked normal maps. Existing wind shader applied to canopy only. Existing thumbnail generator and fixed collider integration reused.
Local checks: JS syntax, 6 terrain tests. New geometry and browser tests not run locally (dependencies unavailable). Visual approval, mobile FPS, wind and 1/5/10/20 instance performance remain pending. No claim of visual approval.
