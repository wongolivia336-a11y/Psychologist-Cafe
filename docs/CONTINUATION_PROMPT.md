> 2026 年 10 月静物实验存档。现行版本见 [开发交接](HANDOFF.md)。

# Continuation prompt

Continue the production hardening of codex/still-life-rebuild from the current working tree.

1. Read docs/ARCHITECTURE.md, docs/VERIFICATION.md, docs/3D_PIPELINE.md and docs/SAFETY_REVIEW.md. Preserve the current no-calorie/no-weight/no-body-evaluation constraints.
2. Add a non-interactive lint configuration or replace the next lint script with an explicit ESLint CLI setup; do not claim lint passed until it runs unattended.
3. Reproduce and resolve the G-drive Next build error: EISDIR readlink at src/app/api/dish/route.ts. Keep D-drive build evidence separate until it is fixed.
4. With a real staging deployment and credentials, verify chat cancellation, upstream provider timeout/error classification, serverless retrieval-index tracing and shared Upstash limits. Do not call Mock output a model evaluation.
5. Before persistent data is added, implement SQL migrations, RLS ownership tests, deletion semantics and retention configuration for the proposed session model in docs/ARCHITECTURE.md.
6. Acquire a licensed Blender source file, export real plate/glass/paper/watch GLB assets, and compare raw Three/R3F with fixed-camera prerender at the four documented viewports. Measure LCP, decoded asset weight, mobile FPS, GPU memory and fallback behavior.
7. Run screenshots in Firefox or WebKit, then update docs/VERIFICATION.md with actual evidence.
8. Complete the human clinical review, regional 12356 availability check, crisis drills and deployment-log review listed in docs/SAFETY_REVIEW.md.
