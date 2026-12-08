# 0007. 3D panel with fault highlight: rationale

## Context

Feature 8 is the slice that makes the project look like more than a dashboard: a 3D solar panel you turn with your finger, where the part tied to a fault glows and a card explains the cause. The scope's done line is concrete: each fault type lights its own part, the cause card matches the push text, and it runs smoothly on a mid range phone. It is also the centrepiece of the defense demo, shown on a projector to a committee, so it must be reliable, readable from the back of a room, and fail gracefully rather than show a blank canvas.

Much is already fixed. Spec 0001 chose React Three Fiber and drei. Spec 0004 fixed the scene's character (matte, stylized, transparent background, emissive glow plus a halo, no post processing, render on demand, never mirrored) and the `faultPart` mapping shared with the 2D thumbnail. Spec 0006 built the live snapshot, the stream into the TanStack Query cache, the link state and the stale rules. What is open is how the 3D screen sits in the app, how it gets its data, what the model looks like part by part, how the camera and labels behave, how several faults at once are shown, and what happens on a phone that cannot run WebGL.

The forces: one developer and two to three weeks for the whole project, so the screen has to reuse what exists. A mid range phone and an iPhone in Safari, where WebGL contexts can be lost when the app goes to the background. A large three.js download on a PWA that also has to open fast from a push tap. Arabic right to left layout around a scene that must stay physical. And the feature 7 stream was built inside the Live screen, which a second live screen would reopen on every tab switch.

Not deciding means `/develop` invents the geometry, the camera and the stream sharing, which is where a demo breaking bug (labels not rendering, a second stream, a white canvas on a lost context) would hide.

## Options considered

### Option 1: Code built R3F scene, pure view model, app wide stream, pinned labels, lazy with a 2D fallback

Draw the panel from simple meshes in code, compute every glow, label and focus from one pure model over the shared snapshot, lift the stream to one provider above the routes, pin the five numbers to their parts with drei `Html`, load the scene as a lazy chunk on `/panel` and in the Live laptop split, and fall back to the 2D `PanelThumb` when WebGL is missing or lost.

**Pros**:
- Reuses `faultPart`, `liveView`, `sortFaults`, the tokens and the motion values, so the 3D screen and the Live screen cannot disagree.
- No model file to author or load; every part is a component whose glow is a prop, as `apps/web/AGENTS.md` asks.
- The pure model is testable in Vitest without a GPU.
- Phones below the laptop width that never open the panel do not run three.js.

**Cons**:
- Refactors feature 7's stream ownership and header.
- Hand placed geometry and label anchors need tuning on a real phone.
- The precache grows by the 3D chunk.

### Option 2: Enlarged 2D drawing with a CSS tilt, no three.js

Scale up the `PanelThumb` SVG, fake depth with a CSS 3D transform and drag to tilt, and overlay the numbers.

**Pros**:
- Smallest download and no WebGL risk at all.
- Fastest to build, and it already matches the thumbnail.

**Cons**:
- No back side, so the junction box story and the camera move are lost.
- Falls short of the scope's "3D panel you can rotate", which the committee was promised.
- Leaves spec 0001's 3D choice and spec 0004's scene style unused.

### Option 3: A modelled panel (GLTF from Blender) loaded with `useGLTF`

Model a realistic panel in Blender, export it as a compressed GLTF, and switch materials on named meshes at runtime.

**Pros**:
- The most realistic look, with real frame profiles and cable shapes.
- Geometry tweaks happen in a modelling tool rather than code.

**Cons**:
- A new tool and asset pipeline for one developer under a deadline.
- Realism conflicts with spec 0004's stylized look that matches the 2D art.
- Mesh names become an untyped contract between a binary file and the code; an exhaustive `switch` cannot catch a renamed mesh.
- An extra file to download and cache, plus loading states.

## Rationale

Option 1 is the only one that meets the scope's promise of a real rotatable panel without adding a tool or a pipeline. The scene is a dozen boxes and two tubes, which is less code than a GLTF loader with its naming contract, and it keeps the stylized look spec 0004 already approved. Driving everything from one pure model over the snapshot follows the project's functional rule, and it also prevents the worst demo bug: the 3D panel saying one thing while the Live tiles say another. Reusing `liveView(...).tiles` for the labels makes the stale and glow rules identical by construction rather than by care.

Lifting the stream into one provider was chosen over letting each screen open its own because spec 0006 deliberately shows "Connecting…" and refetches on a new stream. With two live screens, every tab switch would flash that state in front of the committee and briefly hold two connections against the server's client cap. The refactor is small (one layout route around `/` and `/panel`, one context hook), and it also makes the new fault announcement happen once. The fault page stays outside the layout: it already knows whether its fault is open from its own query, so a push tap keeps loading only what it needs.

The lazy chunk plus fallback answers the two real phone risks. A push tap opens the fault page, which must not wait for three.js, so the scene loads only when shown. Safari can drop a WebGL context when the app goes to the background, and a blank canvas during the defense is worse than a 2D drawing; the fallback reuses `PanelThumb`, which already lights the right part. Putting the junction box on the back costs one camera move but gives the demo its clearest moment; that move orbits around the panel rather than cutting through it, and the 10 s touch rule keeps automatic moves from fighting your finger. Labels without occlusion were picked over occluded ones because a temperature label vanishing whenever the box faces away would read as a bug; the cost is anchor tuning, which task 8 owns.

`PerformanceMonitor` and adaptive resolution were left out on purpose: the scene is tiny and renders on demand, and no frame rate problem has been measured. The follow-up adds it only if the Android phone misses 30 fps.
