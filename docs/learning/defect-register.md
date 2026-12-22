# User-reported defects

## 2026-10-18 — Characters look unnatural

Symptom: the user reports that the characters still look weird and requests learning rigging, with external research or tools if useful.

Investigation: the first scene pass at `ebc138c` improves adult height and lighting, but its separate capsule limbs, visible joint transitions, blunt hands and rigid rest poses still read as a mannequin. The ignored gallery was still showing the preceding milestone when the report arrived; the current renderer also has the visible defect, so the report is not dismissed as stale imagery. Simulation and source/math checks do not establish natural character appearance.

Root cause: character construction uses independent rigid primitive segments and procedural pivot rotations rather than a coherent body/clothing surface with blended joint deformation and intentionally authored natural poses.

Correction: `e2365bf` replaces separate rigid parts with one connected Blender-authored body and normalized weights on a 20-bone skeleton. The authoring classifier initially assigned four trouser vertices to upper-body bones; the corrected weights and a whole-lower-body influence gate prevent that deformation class. Independent review also found abrupt carry transitions and a displayed-root snap on pause; smooth carry blending and a frozen visual root/heading address both.

Status and check: closed for the reported character defect after independent integrated review `docs/work/5_scene-fidelity/reviews/4_integration.md`. `scripts/check-character.mjs`, included in `npm run check`, compares 11 independent Blender pose fixtures with Three.js transforms (maximum error 0.000009918 world units), checks connectivity, weighted deformation, unrelated influences, independent rigs, resource disposal and temporal steps. Deliberately detached joints, rigid elbows, the literal bad trouser weights, abrupt carry changes and paused-root motion fail their respective checks. Numerical checks do not judge visual naturalness.

Visual closure: individually inspected native-resolution browser views cover idle, walking, turning, seated poses and meal/dirty/clean carry, hands, support feet, selection, portraits and floor/grass previews. Actual furnished plate and outdoor bowl service, reload and conservation pass. Fifty-two retained compositor frames from a complete 127-frame capture show release/empty-arm return, pause and first resumed motion; the earlier 21-frame selection is explicitly insufficient for release. The ignored gallery manifest records 131 inspected image hashes and rejects cropped/occluded images as whole-body proof. Full reference parity and hardware GPU performance remain unclaimed.

## 2026-12-22 — Crowded aisles, blocked arrivals and work areas

A seeded starter shift exposed long overlaps between idle workers, repeated assignments to the same cleaning job and workers trying to serve through a diner's back. Expanding the lot and then placing a wall at the street entrance also allowed a guest to spawn inside it, invalidating a subsequent load.

The engine now tracks walkable regions, scores paths with traffic and reservations, reserves available approaches and lets idle workers step aside. Deliveries and arrivals check access at the street. Timed pickups and returns retain existing ownership fields. Tests in tests/logistics.test.js cover a blocked and reopened entrance, crowded lunch, idle lines, dirty racks, dining positions and reloads.

The starter now includes windows and a private washroom. The perimeter test still checks the count and direction of every wall span, including windows. The deterministic breakage test uses the same 0.97-clumsiness hire and requires the same one-shot break, released reservations and reload result. In the changed route and handoff schedule, the first break moves from 184.25 to 184.50 simulation seconds.

In 3,840 quarter-second samples the number of actor pairs less than 0.48 tiles apart fell from 381 to 48 for the starter and from 21,727 to 194 with six extra hires. Both runs ended with zero pair samples closer than 0.001 tile. This comparison includes changes to the starter layout and service schedule. The three-employee run served 55 people, up from 53. The nine-employee stress run served 52, down from 55. Brief opposing passes in one-tile aisles remain possible.

## 2026-12-22 — Service poses and handoff contact

The 18-second replay exposed a stationary cook, a plate jumping from the stove, a waiter facing away from the diner and a diner staying in a waiting pose through the meal. Starting the pivot as soon as the engine switched owners moved the plate 0.320 m in one 60 Hz sample at 20.25 s. The animated cook now follows the active order. The waiter's final step, wrist contact, lift and turn have separate timing inside the existing assignments.

The same measured pickup moved 0.0022 m at 60 Hz after the change. Tests in tests/serviceMotion.test.js check both transfers at 30, 60, 144 and 240 Hz, keep ware level over a real skinned palm, limit the carrying pivot and require the plate to clear a diner head proxy. They also check the placement of each side of a rotated setting. The Blender bridge checks planted feet, hand orientation, bounds and continuity. These checks do not rule out every mesh intersection.

Across 64 matched seeds in 960-second starter shifts, median paid meals rose from 50 to 54 and the median number of close pairs across all steps fell from 329 to 47. Paid counts improved in 45 seeds, tied in 7 and declined in 12. Median first payment rose from 47.5 to 49 seconds. Run `node scripts/service-study.mjs 64 960 --raw` against each engine with the same script and compare the second lines by seed. Tests in tests/serviceReplay.test.js also compare the entire service state across display schedules, disable and restore serving before the first assignment, and close and reopen the exit before payment.


## 2026-12-22 — Visible food through a change of owner

At f16fa07, frames 466 to 478 of the close replay lost the burger for 0.43 seconds. The scene moved the mesh into the world before the diner had finished the previous gesture. Sam's support point also stayed 26 mm below the plate base at release, inside the tabletop.

The detachable part now follows the ceramic base until the actual lift. The waiter shifts to the near rim, with the palm 28 mm above the tabletop at release. At 60 Hz the two plate transfers moved 1.9 and 2.2 mm in a frame. The same close route, seen from both sides, retained the burger through withdrawal, reach and bite. Tests in tests/cuisine.test.js reproduce the full gesture transition. The service motion test checks the rim grip at four display rates. A cleared plate also keeps its last visible place setting instead of jumping to the middle of a dirty table.


## 2026-12-22 — Small menus and partial dish racks

A pasta-only service could put all four bowls into a five-dish rack. Without a compatible fifth order the cook then waited indefinitely for clean tableware. Open service now uses a reachable sink when the enabled menu, existing tickets and compatible prepaid dishes cannot fill a batch. The change preserves the five-dish automatic cycle and does not release dishes that are already loaded.

A 960-second pasta-only run improved from 4 to 38 paid meals. The standard and nine-worker starters matched the preceding engine at every opening step through 25.50 seconds and at 15-second intervals through 960 seconds. The normal menu can also run out of a scheduled ingredient when other batches fill its storage. The inventory now identifies the missing item and recommends space or a batch change. Delivery quantities and catalog order remain the player's responsibility.

The recovery tests in tests/logistics.test.js restore an open rack through a fifth compatible prepaid bowl, carry a prior menu ticket across a menu change and make room for tomatoes. Ordering a plate leaves the pasta shortage visible. Forecasts assume that queued tableware can be delivered. Mixed partial racks in different rooms can still need attention.


## 2026-12-22 — High clearances at the dish return

The ordinary serving pose put Jordan's head into the raised machine at 53.47 and 129.70 seconds in the opening service. A shorter step cleared the head, but a rotating plate still brushed the hood by 6 mm and the stroke started before the arm was clear.

The rack now receives the plate near its front edge. The porter remains more upright and holds the rim during the turn. The hood rises 505 mm and waits for the forearm. The regression in tests/kitchen.test.js compares the skinned vertices and dish envelope against the moving hood at 60 Hz during the last load. It also checks that the plate settles within a centimetre of the assigned slot. Other machine orientations, approach paths and dish sizes can still have tighter clearances.


## 2026-12-22 — Table clearance, trapped diners and canceled tickets

Four solid chairs could surround a served table with no free cardinal tile for dish collection. In a connected layout the first plate then stayed on the table through 960 s. A busser can now stand at a reachable corner beside a chair, preferring the diner's side when known. A disconnected wash area triggers a warning. Across four comparable four-chair runs the number of paid meals rose from 31 to 169.

A plant at (13,14) could trap a departing diner in the washroom. After 90 s the old timeout removed the diner and paid their bill. Washroom routing now checks for a way back out and a blocked tab remains outstanding until its payer reaches the exit. A canceled ticket also allowed another meal to start on the dirty pass. Clearing a stopped station now wins ties within each worker's priority level. A canceled return can still meet a meal that is already underway.

The regression cases are in tests/clearance.test.js. Six 5,400 s starter runs went from 74 fresh starts on dirty stations to none. The 64 normal 960 s samples kept a median of 54 paid meals, with total paid down from 3,441 to 3,435. Four crowded runs went from 207 to 202. These are behavior and recovery improvements with a small throughput cost in some schedules.

## 2026-12-22 — Hands, utensils and ceramic contact

A hand-only fork left another fork on the napkin. Taking the table's actual fork exposed an inward thumb in the forward-facing bind pose, a wrist bend near 100 degrees and a 21 mm step when the portion decreased. The fork now belongs to a specific cover. The hand closes on its shaft, and the tip picks up the meal before reaching the moving lips. The thumb passes the same pencil contact checks after reorientation. The guest lifts both hands out of the lap before moving over the table edge.

A palm target at the lip of a plate left fingers visible inside the bowl during a long diagonal pickup. Test the deformed mesh with its finger curl applied. The hand now starts behind the ceramic and slides under the base during the lift, with a distinct contact path for the deeper bowl. Tests in tests/cutlery.test.js, tests/expression.test.js and tests/serviceMotion.test.js cover these cases. The contact paths approximate the ceramic profiles, with no rigid-body simulation of the food.

An arriving and departing guest could occupy each other's torso even with separate path destinations. At 110 s a diner also stood up into the person clearing the same table. The departure side now accounts for the busser and checks the open space. Displayed feet pause before a rapid reversal. A second spacing pass uses rendered positions and preserves contacts and limited lane widths. Tests in tests/aisle.test.js cover roots at crossings and queues, handoff priorities and 24–240 Hz pivot timing. A 30-shift sample still shows short shoulder brushes on overloaded routes. A clearance check between the root positions does not certify that sleeves never meet.


The plate for a hot order overlapped the fryer and the cook could reach across the well from the back. A separate ceramic landing supports the plate. Both kitchen and floor staff approach from the side of the basket grip, with an open-side fallback when the cabinet faces a solid object. Tests in tests/fryer.test.js and tests/fryerService.test.js check the physical clearance, all four orientations, a blocked side, a save and an order through pickup.


At the end of a deep-fried order, the ready tick removes the cook from the ticket. The hand used to drop about 73 cm in one 120 Hz frame when the prop contact disappeared. It now releases the handle into a short withdrawal preserved in arm space. Tests in tests/fryMotion.test.js exercise this transition through actual dispatch, arm joints and basket geometry. They check the wire sides, oil tank and cup, in-flight centers and final plate vertices. The trajectories and finger curl approximate contact. They do not resolve collisions between every fingertip, handle or potato.

A porter standing from the bench used to take the shins through the seat front. Moving the feet first left both palms inside the thighs. The new transition shifts weight over both supported ankles, with hands following the thighs before relaxing. Tests in tests/receiving.test.js exercise skinned shins and seat contact, palm attachment, arm movement, real charge and rejection, supported goods, pause and reload. The 60 Hz declined trip and 120 Hz paid trip limit seat compression to 3 mm. A planter built at 127.5 s also reset the walking porter to the bench. The first detour left him facing the flowers. Tests in tests/trafficMotion.test.js now check that the same delivery reaches the same drawer at three edit times. Extremely late construction directly on a person or a return lane can still force a correction. The game does not reserve public delivery tiles.

A shelf filling in catalog order could continually take flour and tomatoes before the last requested ingredient. After 135 s the first delivery filled every space, leaving the second unable to replace a sold-out avocado. The fix reserves space for depleted scheduled ingredients when one full set of requested batches fits in the reachable storage class, retaining catalog priority for competing orders and storage ID order for placement. Test with tests/restocking.test.js. Partial batches can change the goods mix and invoice. A full set larger than all storage of its kind can still starve late items. The player can reduce batches or add space.

A turner centered on the right point can still pass through the meat. Its first rising bend was under the patty, and when the order changed to ready the cook lost the lean before releasing the handle. At 120 Hz the free hand moved 191 mm in one frame. Extend the flat tang past the food, keep the patty elevated while withdrawing and blend the torso on the same release as the arms. Check the real blade, slots, grip, wrist and ready transition in tests/turner.test.js plus the seated pan and island rail in tests/skillet.test.js. The release at e4a76f0 moved the same hand 1.5 mm.

Forcing a chef to approach the nearest side could leave the turner on the far side of the range. A rapid final turn also swept the free arm at 37 m/s. Choose one reachable working face and use it for the fixture, preview, path, replan and grip. Test all four rotations in tests/rangeService.test.js. Recheck the wrist through the whole approach and release with a sideways start.

A hand with a fixed palm goal can fold the thumb or miss a shrinking burger. Rebuild the finger web, bend the pads along the grip arc and fit each side to the remaining portion. Check skinned triangles through partial curls and both viewing distances in tests/digits.test.js. Check the bite count, placement, replay and plate handoff in tests/bites.test.js and tests/serviceMotion.test.js. The lip target is a point on the rig.

An order could take the last reachable dish without leaving a space for a dirty dish to return. Count committed returns and reserved meals together, recheck the service path when the room changes and let the player locate blocked equipment. Exercise interruptions and old saves in tests/serviceAccess.test.js. Preserve replay and prices for an open route.

Contact with one point on the writing pad hid pencil crossings and a jump when the tools disappeared. Keep both tools at full size from pocket to page. Check the nib, shaft, page and both hands over approach, writing, cancellation and stow in tests/orderPad.test.js.

A turn close to half a circle can reverse when sampled at another display rate. Use the next bend to settle the sign, check left and right shoe surfaces, and watch the last step into the chair. Walking distance alone does not show a shoe rotating in place.

A palm can stay on a prop while a forearm flips. Measure all the joints into the preceding and following task in tests/armMotion.test.js. For a dish arriving at the table, subtract the first credited tick before blending out of the waiting pose. For the turner, check the working hand against the opposite arm in tests/turner.test.js.

A clear palm does not guarantee that a cuff clears the table or that a thumb rests on the visible side of a menu. Sweep the triangles from both sides and include the change of grip. Check the approach, cancellation, pickup and release in tests/armMotion.test.js, tests/menu.test.js and tests/chair.test.js.

A person looking at a moving colleague can appear to miss even with the right target. The other head may still be in the preceding pose or the target beyond comfortable eye rotation. Finish posing the pair, share the turn with the head and check both irises on the rendered mesh, including a detail swap, in tests/gaze.test.js.
