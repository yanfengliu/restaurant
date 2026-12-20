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
<!-- FLEET-CANON:BEGIN sha=bbfd89b7be50 generated from ../fleet/FLEET.md by `npm run sync-canon` — do not edit inside this block; this repo's own rules go in docs/policies/local-rules.md -->
## Fleet constitution

Shared rules for `github/` repos (`../fleet/FLEET.md`); repo rules live in `docs/policies/local-rules.md` and cannot weaken these limits. [R13]

- Work directly on `main` in the primary checkout (no side branches or linked worktrees); check status before editing, commit only your paths, and never revert or overwrite others' work. [R7]
- Commit and push directly to `main` in small coherent units; ask before force-pushing, rewriting history, deploying/publishing, major architecture/dependency/format/security changes, external actions, or editing fleet/local rules (propose in `../fleet/canon-candidates.md`). [R8, R14]
- Pass fast checks on intermediate commits and full gates before pushing; inspect outgoing commits first and follow CI to completion. [R14, R15]
- Batch independent reads. Script mechanical work or use lower effort. Back off after empty polls. Trim stale context at milestones, keeping evidence. [R5, R6]
- For substantial or high-risk changes, use independent review when available. Review the exact revision against the task's criteria; `../fleet/docs/skills/multi-cli-review.md` provides the review mechanics. [R10]
- Desktop-only unless specified; verify visual work headlessly at full resolution; stop after 5 failed attempts at one root cause. [R11, R16]
- Encode invariants and owner defects as tests/lints (record owner defects in `docs/learning/defect-register.md`); keep raw output ignored, no binaries >512 KiB or files >1 MiB, no `docs/devlog/`; keep multi-session plans/reviews in `docs/work/`. [R9, R17, R23, R24]
- Node 24 baseline; plain words, one line per paragraph. Reviewers never hardcode CLI versions or model IDs; use the latest flagship model at highest thinking effort with fallback per `../fleet/docs/skills/multi-cli-review.md`. [R25, R28, R29]
<!-- FLEET-CANON:END -->
