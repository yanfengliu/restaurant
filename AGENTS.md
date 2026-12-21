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
<!-- FLEET-CANON:BEGIN sha=8b44e3e9b42d generated from ../fleet/FLEET.md by `npm run sync-canon` — do not edit inside this block; this repo's own rules go in docs/policies/local-rules.md -->
## Fleet constitution

Local rules cannot weaken `../fleet/FLEET.md`. [R13]

- Main agent owns delivery. Use subagents for independent work when they save main-thread tokens or improve speed or quality. Summarize bulky results. Keep small or tightly coupled tasks local. [R2, R3]
- `main` in primary checkout only. No side branches or linked worktrees. Check status first. Commit only your paths. Never revert or overwrite others' work. [R7]
- Push small coherent commits directly to `main`. Ask before force-pushing, history rewrites, deploying/publishing, major architecture/dependency/format/security changes, external actions or rule edits (propose in `../fleet/canon-candidates.md`). [R8, R14]
- Pass fast checks on intermediate commits. Pass full gates and inspect outgoing commits before push. Follow CI to completion. [R14, R15]
- Batch independent reads. Script routine work or lower effort. Back off after empty polls. At milestones trim stale context, keep evidence. [R5, R6]
- For substantial or high-risk changes, use independent review when available. Review the exact revision against the task's criteria; `../fleet/docs/skills/multi-cli-review.md` provides the review mechanics. [R10]
- Desktop only unless specified. Verify visuals headlessly at full resolution. Stop after 5 failed attempts per root cause. [R11, R16]
- Test or lint invariants and owner defects. Log owner defects in `docs/learning/defect-register.md`. Gitignore raw output. No binaries >512 KiB, files >1 MiB or `docs/devlog/`. Keep multi-session plans/reviews in `docs/work/`. [R9, R17, R23, R24]
- Node 24 baseline; plain words, one line per paragraph. Reviewers never hardcode CLI versions or model IDs; use the latest flagship model at highest thinking effort with fallback per `../fleet/docs/skills/multi-cli-review.md`. [R25, R28, R29]
<!-- FLEET-CANON:END -->
