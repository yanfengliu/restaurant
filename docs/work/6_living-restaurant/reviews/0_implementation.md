# Review 0: implementation

## Target

Visual comparison of Corner Table in restaurant at `78aced57e117f75113396e0cc187eabd69dac459` against the material study based on `0f0226df46f2ece673904425101207efa2e7c8e4` with interim engine changes. Its recorded source SHA-256 is `07e2225612932497a6ed14753d85972b2328556288f6d8cc15f59162419d0db3`. The ignored gallery retains both archives of images under replays, the shot metadata and two live recordings each.

## Reviewers and coverage

Birch, Elm and Maple each started with no inherited discussion. The brief was a realistic, upbeat, vibrant 3D restaurant management game with an understandable service sequence at opening zoom and at close range. Each compared the same six pairs of 1920 by 1080 RGB PNGs, covering the room and stove at 13.50 s, the pass at 21.50 s and the table at 22.75, 23.00 and 24.75 s. The frames were encoded identically and presented in independently randomized order. No matched photograph was available. The reviewers saw neither earlier comments nor the key. These judgments cover sampled poses, not continuous motion or code.

## Reports

```text
# Birch | Independent visual review

**A wins with high confidence.** The matched cameras show a warmer, more legible service sequence in A. Faces, clothes and poses differ, so I can judge the combined effect only. Neither set contains a photograph. The stills cannot establish smooth motion.

- **13.50 s, wide and stove.** A's white toque, green apron and purple hoodie separate three roles immediately. B repeats dark uniforms and the cook faces away from an empty burner. A's steam, glow and hands explain the task. Test whether viewers can pick out the cook and server after one second at normal zoom.
- **21.50 s, left of center.** Both plates line up with the refrigerator shelf. The far hand is hidden and the visible arm hangs down, so the burger looks suspended. Check a quarter turn from either side mid-stride for palm contact under the plate.
- **22.75–23.00 s, center.** A turns and leans toward the guest while B faces away with the burger partly hidden. A's plate still appears to land across the napkin, likely because the place settings use overlapping positions. Check overhead and table-height replays for clearance and a continuous release.
- **23.00 s, left floor.** The cook's shoes lack the grounding shadows visible under nearby furniture in both versions. Moving figures may be excluded from shadow casting. Compare planted feet and chair legs under the same light.
- **24.75 s, center.** A's guest lifts a fork to an intact burger. B's pose appears unchanged. A may reuse a single eating gesture. Replay two bites and check for a hand-held burger reaching the mouth and a visibly smaller portion.
```

```text
# Elm | Independent visual review

**B wins with high confidence.** The six pairs match in framing and service stage. B's colorful characters and purposeful poses make the restaurant feel busier and friendlier. Both look rendered. Stills show changes in pose but cannot establish smooth motion.

- **13.50 s, wide left.** A's two dark aprons and similar stances blur the roles together. B's white hat, green apron and cook facing the range separate them immediately. Test by asking new viewers to point out the cook and server after one second at normal zoom.
- **13.50 s, stove.** B's steam, glowing burner and warm light on the range sell the heat. A's cook faces away. Both leave a white plate on another burner, likely a fixed staging point. Move it onto the prep counter and check that it clears the grates from two angles.
- **21.50 s, refrigerator.** Both burgers appear beside the server's face against a shelf. The near arm hangs down and the body hides the supporting hand. Offset the carry pose forward and check for a visible palm under the plate throughout a turn.
- **22.75–23.00 s, middle table.** B's server bends and the diner turns toward the meal. A's server faces away. In both, the plate appears elevated over the napkin, possibly from an incorrect landing height or weak contact shadow. Scrub a tabletop-height side view through release to check continuous support and final contact.
- **24.75 s, middle table.** B's diner lifts a utensil toward the mouth while a whole burger remains untouched. A repeats the waiting pose. A generic eating gesture may explain the mismatch. Test a burger-specific bite cycle for hand contact, mouth alignment and a visible bite afterward.
```

```text
# Maple — independent visual review

**B wins, high confidence.** All six pairs have comparable framing. B's warmer, more distinct people and legible actions carry the scene. Both look like stylized renders. Stills establish poses but cannot show smoothness.

- **13.50 s, wide.** A's two dark uniforms and similar upright poses make the jobs interchangeable. B's white toque, green apron and plum hoodie separate the roles immediately. Test whether new viewers can point out the cook, server and guest after two seconds at this zoom.
- **13.50 s, stove.** A faces away from the range. B grips a pan over a glowing burner with steam and browning food. The chef's shoes still seem to float against the bright tiles, likely from missing contact shadows. Compare the planted feet with the cabinet bases from a lower angle under the same light.
- **21.50 s, left center.** Both burgers line up with the fridge shelf. The server's torso hides the supporting arm, so even B's plate could be sitting in the fridge. Offset the carry pose and check for a visible supporting wrist and level plate throughout one stride from both sides.
- **22.75–23.00 s, center table.** A turns away. B faces the guest and bends, but the plate overlaps a raised napkin and lacks a tight shadow underneath. Check the landing height and shadow frame by frame from tabletop level. The plate should settle before the hand withdraws.
- **24.75 s, center.** B breaks A's repeated waiting pose, yet the guest raises a utensil toward their mouth while the burger stays intact. A generic eating gesture may be mismatched. Check one full bite for hands gripping the bun, mouth contact and visible food loss.
```

## Findings and disposition

- F0 from all three. Keep the distinct uniforms, active cooking, leaning delivery and expressive poses. The newer pass won A for Birch and B for both Elm and Maple.
- F1 from all three. Address the hidden supporting arm and shelf overlap. Test each side during the turn and make the wrist and plate project beyond the torso.
- F2 from all three. Separate the napkin and dish, check the table height and add contact shadow at the footprint.
- F3 from all three. Switch the first meal to a two-handed grip and progressive portions. The hot meal should remain a single object.
- F4 from Birch and Maple. Add a soft shadow at moving soles, then check it against cabinet feet on a bright tile.
- F5 from Elm. Keep service plates away from hot grates and stage them on a visible shelf at the pass.

## Verification

The browser replay verified 31 stills and the 11 engine checkpoints in both 18-second films on `78aced57e117f75113396e0cc187eabd69dac459`. The new clips repeat 20 and 18 of 540 captured intervals respectively. F3 was subsequently checked in the browser at 1920 by 1080 and by tests/serviceMotion.test.js and tests/cuisine.test.js at the food milestone. Rechecking the other findings requires the new set and cameras.

## Round outcome

All three preferred the new service pass with high confidence. Keep it recoverable and check the remaining contacts on the next pass.
