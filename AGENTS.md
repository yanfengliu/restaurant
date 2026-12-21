# Repository instructions

## What this is

Corner Table is an original, locally playable 3D restaurant management game. Stack: Node.js 24, Vite 8, Three.js, and vanilla JavaScript modules. Repository rules: [docs/policies/local-rules.md](docs/policies/local-rules.md).

## Gates

- `npm run check`: JavaScript syntax, character check, Node simulation/hygiene tests (`npm test`), and production build.
- `npm run audit`: dependency advisory gate after dependency changes.

## Invariants and boundaries

- Engine state is serializable and validated on load; save schema version is 2, with validated version 1 migration.
- Prices, cash, path access, staff priorities, and simulation speed have explicit engine validation.
- Keep simulation logic in `src/engine.js`, catalog data in `src/catalog.js`, 3D rendering in `src/scene.js`, and interface state in `src/main.js`.
- Product names, content, geometry, interface art, and code belong to this original game (`tests/hygiene.test.js`); external research attribution belongs in `docs/research.md`.

## Conventions

Use ES modules and the smallest dependency set needed for the game. Preserve read-only dev inspection on `window` without exposing mutable engine state (`tests/hygiene.test.js`).
<!-- FLEET-CANON:BEGIN sha=9aa6cadc4547 From ../fleet/FLEET.md. Do not edit. Local rules in docs/policies/local-rules.md -->
## Fleet constitution

Read `../fleet/docs/work-rules.md` first. Local rules may only tighten these. [R13]

- Main agent owns delivery. Use subagents for independent work to save main-thread tokens or improve speed or quality. Summarize results. Keep small or tightly coupled tasks local. [R2, R3]
- `main` in primary checkout only. No side branches or linked worktrees. Check status first. Commit only your paths. Never revert or overwrite others' work. [R7]
- Ask before force-pushing, history rewrites, deploying/publishing, major product/architecture/dependency changes, persistent format or security changes and external actions. Edit rules, skills, runbooks or memory only on request. [R8]
- Fast checks and small commits at each working step and stop. Pass full gates and inspect outgoing commits before pushing to `main`. Follow code CI. Docs alone need content and docs gates. [R14, R15]
- Batch reads. Script routine work. Back off empty polls. Serialize shared writes and heavy gates. Fix contention. Trim stale context at milestones. [R5, R6, R22]
- For substantial or high-risk changes, use independent review when available. Review the exact revision against the task's criteria; `../fleet/docs/skills/multi-cli-review.md` provides the review mechanics. [R10]
- Desktop by default. Verify headlessly at full resolution via real controls, fixed and random views. Rethink after 2 failures per cause, stop at 5. [R11, R16]
- Test invariants and owner defects. Log defects in `docs/learning/defect-register.md`. Gitignore raw output. No binaries >512 KiB, files >1 MiB or `docs/devlog/`. Plans/reviews in `docs/work/`. [R9, R17, R23, R24]
- Node 24 baseline; plain words, one line per paragraph. Reviewers never hardcode CLI versions or model IDs; use the latest flagship model at highest thinking effort with fallback per `../fleet/docs/skills/multi-cli-review.md`. [R25, R28, R29]
<!-- FLEET-CANON:END -->
