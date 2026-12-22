# A living restaurant at high refresh rates

Status: active
Owner: Codex
Created: 2026-12-22
Updated: 2026-12-22

## Problem and outcome

The bistro starts behind high walls in a sparse landscape. The people share a single silhouette and their hands give few clues about their jobs. Quarter-second movement, crowded work spots and the cost of redrawing hundreds of separate objects undermine the illusion of continuous service. Make a shift worth watching and playing at desktop resolution, working toward 4.17 ms per frame.

## Scope

Codex owns direction, rendering, animation, controls, integration and acceptance in the primary checkout from c9081fe509663ae229597b4e9316449ad90b54fe. The gallery worker owns the ignored local comparison gallery, the tailor owns skinned character styling, and the service worker owns engine logistics and its tests. Keep the original Three.js game, Blender rig, version 2 saves, legacy migrations, menu economics and read-only inspection. No new runtime dependency or external art.

## Approach

Frame the restaurant as a sunlit neighborhood trattoria. Build dimension through materials, architecture, plants, crafted furniture and light. Combine static geometry while retaining interactive sources for picking. Separate the high-frequency camera and pose work from layout and inventory synchronization. Use deterministic routes, task-facing poses, distance-driven footwork and hand contacts. Compare actual browser views against the baseline and the studied service and construction evidence in [research](../../research.md).

### Dinner service proof

The owner confirmed the restaurant remains the subject. Use the real starter at seed 741852 with a seated guest at 7.50 s. Press Space to resume. Sam takes the order, Alex works at the lit stove, Sam lifts the burger and walks it back, and the diner eats. At 25.50 s the original diner must own that dish, the burner must have gone out and the waiter must be free for a second order. Disabling serving before assignment should block that chain without changing the fixed clock, furniture or starting supplies.

The camera opens on the kitchen and dining room together. Eye movement should follow the order from the nearest seated guest to the active stove and back. Repeat a full room view and a low three-quarter view of the meal handoff. Keep the opposite side at low pitch and a new seed out of tuning until acceptance. Use a 1920 by 1080 production buffer with native MSAA, no scaling or frame generation. Target p95 below 4.17 ms after warmup on the local discrete GPU and check 2560 by 1440 separately.

| Test | Observable success | Giveaway to reject |
| --- | --- | --- |
| Normal cutaway, 7.5 to 25.5 s | Order, heat and setting down the meal are visible without diagnostics. The plate has exactly one owner through the handoff. | A waiter walks empty-handed, a meal appears twice or the cooker remains active after completion. |
| Low three-quarter view on the same run | Feet meet the floor, utensils follow the working hand and a diner changes from waiting to eating. Test the actual skin and hand transforms as well as the pixels. | Rigid shoulders, a hovering dish, sudden pose changes or sliding between quarter-second updates. |
| Full and cutaway walls plus a movable worktop | Warm side light reads across wood, brass and glass. Occlusion moves with the furnishing and the object remains clickable. | Orphan shadows, flickering floor seams, a blocked camera or people crossing obvious solid objects. |

Compare fixed-step results at different display rates, test a blocked and reopened entrance, crowded staffing, multiple seeds, reloads and ware conservation. Inspect matched replays and deliberate closeups after substantial corrections. Use fresh blind comparisons at the first complete service pass and before final delivery. The [research notes](../../research.md) distinguish design references from calibrated measurements.

## Acceptance criteria

- [ ] Retain matched before and after captures, portraits, close action, real continuous motion, fixed and exploratory desktop views with working controls in the local gallery.
- [ ] Demonstrate distinguishable people, convincing changing service poses, stable seating, carrying and transitions, and readable kitchen, dining and construction states.
- [ ] Test routing, access, crowding, progress, recovery and deterministic reload without changing the save contract.
- [ ] Measure a live browser workload before and after on the same hardware. Report distribution, resolution, rendering backend and remaining gap to 240 Hz separately from monitor presentation.
- [ ] Exercise selection, camera, pause, speed, placement, panels and a meal-to-clean-dish cycle. Pass the project gates and work document check, resolve material review findings and clean up owned processes.

## Implementation steps

- [x] Pin a playable baseline and capture initial performance and visual evidence.
- [ ] Reduce draw and frame costs, remodel the restaurant and neighborhood, and improve framing and interface legibility.
- [ ] Integrate wardrobe and logistics with action-specific animation, then replay service and tune from observations.
- [ ] Review the exact revision, verify the outcome and retain the gallery and relevant measurements.

## Outcome

The original main checkout was clean and four commits ahead of its tracking branch. The offline gallery at output/gallery/living-restaurant/index.html has the baseline room, close views and clip. The original production run at 1080p on the RTX 4090 took 5.9 ms median and 11.6 ms p95 at 3×, with 2,271 median draws. The first batching pass took 1.8 and 2.7 ms with 54 draws in a comparable 12-second run. Updated art, service and verification remain in progress.

The service worker completed reservation changes, replay tests and a 64-seed cohort. The tailor completed the skinned wardrobe, food and tableware. The gallery worker retained matched 18-second recordings and manifest data. The [first blind comparisons](reviews/0_implementation.md) selected the animated service at 78aced5 in all three cases. The food milestone at 9ef518b adds a two-hand grip. Next work covers the table, chair approach, plate visibility and shadows, then the wider room, interface, final independent review and performance.

At f16fa07, the new tableware, chairs and service poses were captured at 1080p. The gallery worker found a missing burger across frames 466–478. Local playback decoded 540 frames, and dense contact crops confirmed the gap. Commit b3ecd64 added a linear light probe, two source angles and an isolated light study. Commit c78978c retained the burger during the grip transition and moved Sam's palm out to the plate rim. Commit 3e95ace added a moving chair and tested actual leg clearance. The gallery worker confirmed the missing frames now contain the burger. The service worker is addressing a four-bowl menu stall and missing stock warnings. The tailor is refining skin, hair, human proportions and clothing in isolation.

At 315e913, a fresh matched 15-second production run at 1920 by 1080 measured 5.1/7.8 ms median/p95 on the original lunch and 0.8/1.7 ms with sliding chairs and the new materials. All 386 frames in the new draw probe reached the default framebuffer. First usable frame took 1005 vs 1980 ms. These are intermediate headless measurements from output/living-bench, without a physical monitor test. Startup and a 29.8 ms worst frame need investigation.

At e8ea886 an accessible sink broke the four-bowl deadlock. At 4ad4dd8 the pass, fire, pan, plating and grip followed a single burger from cook to server. At befc4d5 sculpted faces, sleeves and fingers retained the rig and one draw per person. At 35015b3 the pantry, cold line, wash cycle and rack contacts passed the 27 focused checks. The gallery worker verified the first plate's return, updated output/gallery/living-restaurant/index.html#washer and fixed intermittent gaps during capture. At cf40785 two recordings of each of the two fixed views had 540 distinct source samples each. The browser clock now pauses during readback. Separate live benchmarks remain essential.

At 06:07 UTC work on the arcades, continuous artwork, moving doors and cut-independent shadows is in progress. The tailor owns original plants and trees in src/botany.js and the service worker is checking blocked table clearance, inaccessible toilets and pass reservations. Codex owns integration, lighting, traffic poses, the interface and neighborhood. The plan still includes a reserved angle, fresh blind comparisons, production controls, performance and exact revision review.

At the first architectural pass a near wall pivoted out of sight on the entry close-up, and the intended sunlight blockers were at the origin. Marking the copied matrices dirty restored shadow patterns through the windows. The cut now accounts for the viewing side, and the floor ends just past the plinth. The 3.75–6.00 s doorway series showed an automatic opening, clear threshold and closed panels after the first guest passed. The cut, mural continuity, glass transmission and door checks passed.

At 923e4aa the gallery documented the sliding doors and mural. At 8ee0dc0 job clearance checks kept unreachable restrooms, blocked exits and canceled plates out of fresh orders. At 4db1c13 the long diagonal reach used the free palm and cleared a crowded table at 120 Hz. At 388ff0e program precompilation and CPU canvas readback reduced the worst readback from 676 to 24 ms, but the 2.3 s production start still includes shader stalls.

At d3c9726 three indoor plant families, flower boxes and fruit trees passed their batching, geometry and fit checks. The offline package at aa59df3 launched with networking off. At a4c5ab8 the four-chair replay showed the same plate at both sides of the 132.75–136.75 s wash. A raised drain mat and an outward elbow pole cleared the steel lip. The 120 Hz probe measured about 1 mm at pickup. All 38 service and motion checks passed. The gallery worker is building the matched chapter. The tailor owns facial detail, a jaw morph and material response. The service worker is testing stationary overlaps and congestion in isolation. Codex owns the new streetscape and approach, interface, pose integration, delivery and acceptance.

At 7eca9c7 the 120-second four-person standstill cleared in 4.75 seconds. At 668feb1 the service worker replayed 30 matched 960-second shifts with proximity and station access factored into dispatch. Paid meals rose from 1544 to 1740 and losses fell from 617 to 448. A very dense floor still shows occasional overlaps. Ten of 120 staff in the overstaffed scenarios did no work. The raw rows, script and summary are in output/living-bench/dispatch.

At dd5953a the front walk, verge, public bench and shadow footprint changed. At 8bba974 Blender regenerated the base head without changing the 20-bone rig. At 4af115b the 1152 styling samples stayed under 10000 triangles per actor and guests started speaking in turn with the waiter. At 112740f the pencil tip touched both lines within 1 mm in a 120 Hz probe. The gallery worker checked 401 links, 12 matched pairs and the offline launch. Two clips had 90 distinct source frames each, and software playback skipped four and nine. The next corrections are utensil ownership and the wrist, street deliveries and the remaining room fixtures. The tailor owns vehicle models and their tests. Codex owns all integration, lighting, motion, interface and acceptance.

At c5e656f the two original vehicles passed their isolated geometry and batching checks. Next the tailor owns only the two remaining floor fixtures. Codex will test the game against the delivery calendar and review visibility and cost of the vehicles.


At cd1c050 the fork left its place setting on pickup. The 120 Hz test checks four bites of pasta, hand grip, lip contact and the plate. At 0ccff0a the fingertips began tracing separate paths along bowls and flat plates. The side view at 114.21 s showed the palm beneath the ceramic edge and the 240 Hz pass measured under 3 mm of movement at the handoff. See the gallery chapters fork, rim and plate.

At b4b8f50 the tailor delivered the pleated floor lamp and porcelain fixture. At 36b1f06 the van arrived at the curb from the actual replenishment schedule. The money transfer was immediate at 135 s and the display followed within 0.16 s. This is a curb arrival and an inventory transaction. It omits carrying boxes. At 090de85 the fixture studies and limits were recorded. At 98936f5 the room lighting grid changed 60% of the lamp crop by over one luminance level while changing about 2% of the wide image. The paired production runs at 1080p gave 3.2 and 2.8 ms p95, compared with 4.3 and 3.3 ms at 090de85. GPU frequency varies and these results do not establish a speedup.

The gallery worker owns the matched street and lamp chapter. The service worker is testing passing traffic in a private copy. The 110 s four-chair test shows intersecting torsos. Codex owns the interface, camera, remaining character and kitchen work, acceptance and integration. The offline package currently contains 98936f5.


The 98936f5 gallery now includes the curb stop, a passing car and both fixtures. The new camera is 2.05× at desktop height with a 0.528 radian elevation and uses a separate fit for overhead. Each of 27 pointer targets was checked at three points at 11 sizes plus a long restaurant name. The close material study still shows the pan, worktop and table in both grades. The tailor owns a detached fryer basket and body. Codex owns control windows, the service camera, traffic verification and all motion. The traffic worker supplied a candidate and 30-run report under tmp/living-service/round3.

At adc44a5 the management dock and closer view passed native desktop play. At a6cd424 the same 30 shifts paired on payment counts and losses gave 67.209 to 10.5 pair-seconds within 0.32 m and 2532 to 1010 abrupt velocity reversals. Reproduce with node output/living-bench/aisles/run.mjs. The 24 Hz sample measures root separation. The worst changes at strong hand contact stayed below 5 mm, with no new furniture center entries. Shoulder brushes near 217 s remain. The first planted turn used only one display frame and let a worker linger on a counter cell. The retained version uses elapsed seconds. The gallery worker checked the opening, matched camera and crowded aisle, including 54 native stills and four 60 fps films.

The panel pass tested the seven management screens, build categories, inventory, hiring and settings at 1920 by 1080 and 1280 by 720. Control checks at 1280 and 1440 cover price changes, removing a recipe, ingredient batches, prepaid dishes and refunds, priority cycles, hiring and placement, rotating and placing a plant, open, close, step, save, rename, load and two start modes. Two ticket checks followed Alex at the stove and Sam en route. The 118.75 s bowl and 285 s storage shortages still clear or persist appropriately. The initial check gate including scratch fixtures passed. The tailor now owns clothing detail, the service worker owns an isolated public walk study and Codex owns integration, motion, lighting, the watch camera and acceptance.
