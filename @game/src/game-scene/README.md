# Game Scene

Game Scene owns the visible Three.js Board. A standalone Worker publishes value-only Board views and
bounded cosmetic hints through [`GameWorkerClient`](../game-worker/type/GameWorkerClient.ts);
scene code renders those values, never reads Runtime or decides gameplay. [architecture.md](../../../wiki/_internal/engineering/architecture.md)
defines that direction.

Scene, tile rendering, and pointer owners capture their acquisition Effect context
for native callbacks. They do not import the desktop `RendererRuntime`; desktop
and website callers supply their own execution root. The website uses the exact
scene and Worker client with local artwork and no save capability. Desktop
Item Detail, menu, audio and cheat bindings remain in their application owners.

`createMainRuntimeFx` provides the exact scene-local [`DemandFrameLoop`](../tile-rendering/service/DemandFrameLoop.ts), [`AnimationDriver`](../tile-rendering/service/AnimationDriver.ts), [`ActorAnimator`](../tile-rendering/service/ActorAnimator.ts), [`MainActorStore`](../tile-rendering/service/MainActorStore.ts), [`MainSurface`](service/MainSurface.ts) and [`PresentationRuntime`](service/PresentationRuntime.ts) during lower-owner acquisition. Native callbacks retain that acquisition Context. These services are neither process singletons nor a second gameplay store. Game, host, textures, gesture policy and callback ports stay explicit.

The scene owns one disposal Scope and an explicitly ordered cleanup list. An acquired owner is registered before interruption can escape; retained actors and their animator close before their parent surface even though they were acquired earlier. Every cleanup is attempted in dependency order, retaining its exact Cause together with any earlier acquisition or cleanup failure. Concurrent closes join one masked disposal, including cleanup after failed initialization. The native application separately owns its admitted frame and DOM resources, so partial initialization also retires them. Destruction before native initialization succeeds is best effort and cannot replace the original initialization failure. Native renderer disposal is awaited by the same cached close; an initialized cleanup rejection joins its exact Cause. Late callbacks cannot restart a closed scene. TextureStore and gameplay interaction admission remain caller-owned across canvas remounts and are never closed by this scene Scope.

Scene retirement closes drop admission before joining ordered cleanup. A pointer drag maps to one
input-independent interaction ID. The Worker owns its exact source and Item hold; the scene owns
pointer pixels and optimistic choreography. Drop sends its final semantic target explicitly and
settles after the client applies the command's publication barrier. Closing the scene retires UI
settlement and cancels its current interaction; an already accepted command still finishes against
its original session. Finite command failures and fatal session failures belong to the client,
while renderer cleanup retains its complete local Effect Cause.

Mounted Board acquisition belongs to one renderer-supervised Scope and is interrupted
on surface retirement. Native Three.js initialization cannot be cancelled, so its owner
joins settlement before rollback can destroy late allocations. The Game provider's
interaction and textures have their own supervised mount lifetime, with one microtask
of retirement grace for development remounts; process disposal joins their cleanup
without admitting a new command into the closing renderer.

After the first Board view and native scene are ready, the scene activates its prepared
Worker session before releasing route and Board pause reasons. It checks retirement again
after activation and each pause reply before dispatching the next operation.

Every scene holds an exact host `loading` pause while its initial artwork and first complete frame prepare. Installed-player Boards also opt into a one-shot reveal: the invisible canvas waits for the active route snapshot, prepares the current face generations and fades into view before releasing that pause. The scene Scope owns readiness, the route wait and native animation; retirement cancels them together. The temporary subscription for the first Board frame detaches on success, fatal failure or cancellation. Studio and practice Boards prepare the same first frame without this initial animation.

Visible PNG capture belongs to that scene lifetime. After each render it checks submitted drops, finite presentation requests, unheld actor pose animations, Board fade settlement and actor artwork readiness. With playback stopped, it also checks BoardLighting's accepted clock and environment interpolation, including a Tick queued behind a clock assignment. Running playback captures the currently rendered light without waiting for the continuously moving clock. The capture copies the visible canvas after the applicable owners settle; active drag, hover and recurring feedback do not block it. A scene failure or failed artwork rejects capture. The Studio Board caller bounds capture to 15 seconds. Close rejects pending captures before the frame loop discards their callbacks; caller interruption retires only its own capture. The after-render callback synchronously copies the native canvas into a private 2D canvas before browser compositing can clear its back buffer. PNG encoding may then outlive another frame or scene teardown. Capture never renders the scene a second time or creates a temporary GPU target. Close never waits for a frame or native encoding, and a late encoding result cannot publish into a retired capture.

The optional capture diagnostic callback observes the exact visible frame before the pixel copy: canonical current-space identities, scene actor identities, effective alpha, transforms and texture readiness. Desktop bounds and writes this evidence to the session support log; image bytes are excluded. Observation and transport failures cannot change capture settlement.

Background uses [createAtmosphereBackgroundFx](fx/createAtmosphereBackgroundFx.ts) below every Board/mask layer. [sampleAtmosphereBackgroundFn](../atmosphere/fn/sampleAtmosphereBackgroundFn.ts) projects complete weighted appearances from the same daily timeline and BoardLighting's bounded handoff. The shader bake reuses Material lighting, surface maps, emission and Glow; a renderer-only periodic soft key field supplies map response in unit material coordinates. No Board LUT, Item lights or clamped cell participate. Repeat wraps optical tails through periodic neighbors before the full opaque tile repeats. Normal frames one image with unwrapped optical padding, keeps solid color beyond it and anchors parallax to the projected Board center; additive weighted appearances preserve different scales through a transition. [readBackgroundCameraFn](fn/readBackgroundCameraFn.ts) directly interpolates one quarter of the real camera transform around the viewport center. Clock and command interpolation follow BoardLighting without a separate Background presentation policy. The immutable config bounds GPU tiles at 512×512 per Material appearance (one pixel for color-only/hidden), all prepared before scene acquisition completes. Each appearance has two display poses. Rapid assignments flatten their current UV blend into two lazy periodic targets, reused by later retargets. Bloom scales only existing Material halos during bake. Repeat alone consumes BoardLighting’s accepted-budget drift and the shared assignment handoff. [captureAtmosphereLightingFn](fn/captureAtmosphereLightingFn.ts) keeps one value grid plus current face points; [createLightFieldFx](../tile-rendering/fx/createLightFieldFx.ts) keeps two lazy 512px Board-space coverage snapshots instead of historical body angles. Static captures use the explicit settled-frame boundary; [AtmosphereBackgroundSchema](../atmosphere/schema/AtmosphereBackgroundSchema.ts) defines units. Preview replacement owns an interruptible preparation Scope, and both preview/Game close leases and native targets before their application. The authored contract belongs to [Game Config](../game-config/README.md#background-fog-and-board-ao); the camera equation belongs to readBackgroundCameraFn.

[createBoardOcclusionFx](fx/createBoardOcclusionFx.ts) puts timeline-colored Board AO between Background and Board. [createBoardOcclusionMaskFx](fx/createBoardOcclusionMaskFx.ts) bakes the contact mask with quarter-width soft edges and a fade confined to the upper ten percent of Board height. [readSurfaceMaskShapesFn](fn/readSurfaceMaskShapesFn.ts) supplies the same silhouette as [drawMaskFx](fx/drawMaskFx.ts). Only geometry changes replace its owned mask; BoardLighting supplies color and the existing frame lifetime supplies camera updates. [AtmosphereLightingFrameSchema](../atmosphere/schema/AtmosphereLightingFrameSchema.ts) owns appearance and disable semantics; Engine light and hit geometry are unchanged.

[`MainRuntime.readViewportCenterLocationFx`](service/MainRuntime.ts) captures the live viewport center through the native ground inverse and the applied Board layout. It returns no location during transitions or after close. Outside-rectangle coordinates clamp to its edge, preserving ordinary Manhattan nearest-cell ordering; mask and occupancy remain Worker decisions. The shared [`PlayableBoard`](../game-shell/ui/PlayableBoard.tsx) supplies this capability to the cheat picker at selection, retaining the exact canvas lifetime and any Studio runtime observer. No camera value enters Runtime or saves.

## Owners

| Concern | Public owner |
| --- | --- |
| Acquisition, teardown, Board subscription and activation | [createMainRuntimeFx.ts](fx/createMainRuntimeFx.ts) |
| Board geometry, layers, mask and canonical hit testing | [createMainSurfaceFx.ts](fx/createMainSurfaceFx.ts) |
| Current-space actor identity and visual reconciliation | [createMainReconcilerFx.ts](fx/createMainReconcilerFx.ts) |
| Space navigation and explicit reset fade, readiness and admission | [createBoardTransitionPresenterFx.ts](fx/createBoardTransitionPresenterFx.ts) |
| Replaceable item and Board feedback requests | [createPresentationRuntimeFx.ts](fx/createPresentationRuntimeFx.ts) |
| Playable-shell cursor and native suppression across Board and overlays | [useGameCursor.ts](ui/useGameCursor.ts), [createGameCursorFx.ts](fx/createGameCursorFx.ts) |
| Built-in cursor artwork and hotspot shared with Studio preview | [BuiltinGameCursors.ts](constant/BuiltinGameCursors.ts) |
| Camera fit, pan, zoom, WASD and edge navigation | [createBoardCameraFx.ts](fx/createBoardCameraFx.ts) |
| Semantic Board projection in the C++ engine | [GameView](../../../@engine/src/game_view/service/game_view.hpp) |
| Host media hydration from compact actor values | [createBoardActorHydratorFx.ts](../tile-presentation/fx/createBoardActorHydratorFx.ts) |
| Pinned publication time and Board environment | [GameSceneFrame.ts](type/GameSceneFrame.ts), [readBoardAtmosphereFn.ts](fn/readBoardAtmosphereFn.ts) |
| Committed-time ambient light and physical source/caster selection | [createBoardLightingFx.ts](fx/createBoardLightingFx.ts), [readAtmosphereLightingFn.ts](../atmosphere/fn/readAtmosphereLightingFn.ts) |
| Board radiance, merged shadow coverage and GPU lifetime | [createLightFieldFx.ts](../tile-rendering/fx/createLightFieldFx.ts) |
| Direct light sampling, common display response and shadow pose | [readPointLightingFn.ts](../lighting/fn/readPointLightingFn.ts), [readDisplayLightFn.ts](../lighting/fn/readDisplayLightFn.ts), [readShadowPoseFn.ts](../lighting/fn/readShadowPoseFn.ts) |
| Native actors, texture readiness, interpolation | [createTileActorFx.ts](../tile-rendering/fx/createTileActorFx.ts), [createAnimationDriverFx.ts](../tile-rendering/fx/createAnimationDriverFx.ts) |
| Pointer gestures, preview and drop submission | [createMainDragControllerFx.ts](../tile-interaction/fx/createMainDragControllerFx.ts), [createDropSubmissionFx.ts](../tile-interaction/fx/createDropSubmissionFx.ts) |

The Materials catalog shares one static Item preview across its virtual cards;
rendered Item Detail images use the same capture owner in their own preview lifetime.
Both static thumbnail readers use [MaterialThumbnailLighting](../tile-rendering/constant/MaterialThumbnailLighting.ts)
for the same noon ambient environment and upper-left test light; renderer and capture lifetimes remain caller-owned.
`createAtmospherePreviewFx.renderToCanvasFx` serializes each frame's complete material
readiness, a fresh native frame, then synchronous demand-frame flush and pixel copy.
Native pass textures are frame-cached, so another flush alone cannot establish fresh pixels.
A paused hidden-document frame delays capture; interruption or preview close cancels
that wait without requiring visibility or a frame. The preview Scope owns queued and
active captures; card retirement interrupts its request.
Cards hide superseded pixels while preparing the current resource revision and use
the Material editor's default upper-left test light. All/Unused filters read authored
Item and Atmosphere Background Material assignments. This changes no Game lighting,
authored Material or Engine state.

## Flow

- Acquisition observes the Board before initializing Three.js. Once the scene is ready, it clears its
  route/Board pause reasons and activates a prepared session. Releasing its exact observation
  pauses an unmounted Board. Control status never supplies the time of a rendered frame:
  [`readGameSceneFrameFn`](fn/readGameSceneFrameFn.ts) pins Board, world time, simulation step and
  hints from one applied publication. [`BoardLighting.applyFrameFx`](service/BoardLighting.ts) alone
  owns the live lighting clock: acquisition and a new Board settle their committed appearance;
  every later same-Board publication grants only the difference in committed simulation steps × 100 ms.
  Hydration and cosmetic hint resets do not change clock continuity. A clock assignment is detected
  from actual world time against that committed advance and retargets from the visible appearance.
- An ordinary publication updates canonical actor identities and presentation requests. The reconciler
  requests pop on arrival, fade and shrink on departure, crossfade for different artwork
  replacing one another in a slot, or travel toward a live target. A ready single-face
  replacement with identical artwork and size takes over a fully visible predecessor
  without an opacity transition, even when its runtime identity changes. Artwork
  replacement waits for a complete texture and then
  crossfades through the same presentation owner, including interactions that keep their runtime ID.
  A matching retained face reverses from the visible blend without new resources. Two faces
  blend at once; a third distinct target keeps only the latest pending replacement until that
  blend settles. Normal completion then publishes a ready pending face; explicit cancellation
  settles it without starting another request. Production progress follows the current snapshot. Interval clocks have no progress indicator.
- Tile Rendering always refreshes actor metadata from that projection, but writes Three.js geometry,
  progress only when their rendered values change. Applied values belong to each
  physical face or actor; retained and loading faces still receive resize and geometry updates.
  The fixed CSS palette is read once at scene acquisition and styles actor-level Production progress.
  Texture readiness, animated pose and alpha keep their existing owners.
- Board actors project timed Production Job progress automatically. Item Detail keeps its own progress and timer presentation.
- Bounded `placement-origin` hints give new Board items a visible origin when that
  origin has a live actor in the same Space at commit admission. They pop from its captured pose,
  arc to their live destination and settle, even when that commit removes the origin. Each toss
  samples a small height and launch-angle variation once. Cast shadows follow the ground path,
  and fake AO follows the Item and fades with height. If the origin leaves the Board in that commit, an output in its
  exact former cell crossfades with the retained origin actor without changing size, including
  Interval actions. Missing or different-Space origin actors use destination
  pops. Only surviving committed identities animate; outputs consumed within the same transaction
  do not produce a birth animation. Canonical placement, interaction order and availability never wait for travel.
  A same-slot replacement with different artwork and without
  that birth relationship also crossfades. A replacement or output admitted with a departure
  survives later publications without cutting its flight or crossfade. A newly claimed former
  slot still retires obsolete departure feedback.
- A paid Production start removes its materials immediately. A visible departing material can
  slide and fade toward its exact consumer's cell on the same Board. Only the exiting visual
  remains during the slide. Move contacts and same-slot replacements keep their existing
  choreography. Departures without an admitted target use the ordinary fade.
- Move keeps the same actor and uses a short hop along the placement arc for each visible step.
  When Move interacts with an occupied cell, its actor lands at the target before the target's
  ordinary Apply/Receive replacement or departure begins. A retired source's result in that
  contacted cell also waits for landing and crossfades there; it never flies from the source's
  former pose alongside the original actor. Other originated outputs keep their ordinary flights.
  A surviving actor then hops to its canonical relocation cell. A redirected hop starts at the
  visible height and adjusts its lift to keep repeated redirects from accumulating height.
  Each source retains its active contact and
  at most the newest queued contact. Faster commits replace older queued destinations and immediately
  release their stale targets. The scene removes completed contacts.
  `move-contact` hints precede ordinary departure feedback. An outgoing actor
  waits only for earlier incoming contacts, so a later contact cannot form a visual dependency cycle.
  Move contacts retain their exact visible target until arrival when needed;
  canonical retargeting or coalescing releases the obsolete dependency instead of waiting for it.
  Reuse of a departing actor's former Board slot retires its obsolete choreography. Visual receipts
  and retained actors therefore follow current Board identities and bounded pending contacts,
  rather than accumulating every historical commit. This is presentation ownership, never a
  reconstructed gameplay store or a delay in Engine work.
- Settled drops release only their exact retained source's deferred pose from the applied Board,
  without replaying a publication or rebasing active presentation. This preserves the other swap actor,
  automatic contacts and lifecycle feedback already admitted by that publication.
- Resize and other same-Board rebases invalidate old contact receipts before
  cancelling their requests, destroy released actors and preserve the living actor instances.
  A new Board arrival also replaces those living actors. Late completion callbacks cannot claim
  a newer flight, revive a retired actor or leave a released source parked in the transient layer.
  Scene close uses the same retirement boundary before disposing its other owners.
- Space navigation and Board reset fade the live Board host out over 100 ms before cold work.
  The presenter marks that host until reveal settles. Its sibling spinner stays above the fade,
  and the shell cursor hides while retaining the latest pointer position.
  Its zero opacity reveals the existing dark Game Shell backdrop while the latest committed Board
  replaces the one live scene, fits the camera and settles its lighting. One exact host `loading`
  claim pauses automatic simulation through fade-in and joins the last in-flight Worker view.
  Automatic demand frames stay suspended during cold preparation; image decode, current actor
  identities and face generations, native cooperative shader compilation, an explicit complete frame
  and its submitted GPU work all settle
  before rendering resumes for the 180 ms fade-in. There is no minimum loading hold.
  Any newer publication during preparation or reveal retires obsolete readiness and prepares the latest
  Board under the dark hold. A reveal in progress is cancelled before that replacement is applied;
  no post-reveal hydrate can introduce unchecked artwork. Late obsolete failures are ignored;
  a current preparation failure stays dark and blocked. Initial and room loading claims have separate
  holders, so retirement cannot resume another scene's loading or override menu/system pauses.
  Hidden documents and an active routed View Transition skip room animation; becoming hidden
  finishes an in-flight fade without waiting for rAF. Close cancels the native animation, wakes
  preparation and restores the original inline opacity without waiting for assets or a frame.
  No outgoing actor set, screenshot, second Scene or GPU target belongs to this handoff.
  Save and unsaved Material previews bake alpha bounds, masks, packed maps and bloom pixels in
  the image worker. Cold preparation still waits for image decode and GPU upload. Intermediate
  texture completion cannot redraw the partially prepared scene; the final frame still uses the
  ordinary renderer and shadow cache.
  Frame preparation updates lighting and dynamic GPU texture dimensions before the main PassNode's
  native `compileAsync`; it does not acknowledge after-render work. Compilation borrows render state
  and resources until it settles, so retargeting and close join it before retiring those resources.
  Game retirement includes the host fade in its canvas-only still opacity. Its opaque Game Shell
  backing stays above the closing live canvas, so restoring host styles cannot reveal it during cleanup.
- The shared [Game Shell notice](../game-shell/ui/SpaceTransitionNotice.tsx) explains committed destruction of the viewed room and surviving current-instance rebuilds. It names the actual final destination, clears on later navigation and expires without blocking gameplay. Replay and offscreen work produce no notice, and no notification history is persisted. Board transitions, admission and Item Detail retirement retain their existing owners.
- A presentation reset immediately rebases cosmetic choreography. Missing or overflowed hints
  never change essential actor state and are never replayed.
- Interaction is blocked until the Board has settled. Pointer drag, camera gestures and exact
  pending-drop generations keep their local owners during ordinary Item feedback. A travel
  request blocks grabbing its actor even while artwork loads. Dragged items keep their visible
  pose through canonical updates.
  Threshold crossing maps this UI gesture to `interaction.start`; changed semantic destinations
  use the coalesced `interaction-target` control, with null clearing the current destination.
  The matching interaction ID and target revision supply preview and candidate Item IDs.
  A matching Swap preview lifts its target while picking still uses the ground pose. Release
  keeps the lifted target at its original cell through canonical publication. A matching Swap receipt
  starts its arc into the vacated cell, while a cancelled or rejected drop settles the lift.
  A newer Move or consumption can take over from the visible pose and retire that
  target's pending Swap feedback before its receipt arrives.
  Release at a destination sends active `interaction.execute` with the final target, without
  waiting for preview. Release without a destination, cancellation and teardown send
  `interaction.cancel`. Other input methods may use the same domain contract or direct execution.
  The Worker captures source ID, definition UID and cell; it retains no gesture or Board epoch.
  Replacement, removal, movement or a changed definition invalidates the pending operation;
  Counter, progress and material changes do not rewrite its intent.
  No hold token, gameplay matcher, local preview evaluator or Runtime crosses into this owner.

During an active Atmosphere handoff, ordinary committed updates coalesce to one latest endpoint. Ordinary interpolation uses 100 ms. An explicit clock assignment immediately retargets from the displayed appearance through a 300 ms handoff; later ordinary receipts do not restart it. Once it settles, a coalesced clock-only update resumes ordinary interpolation without another palette crossfade. These bounded presentation handoffs never delay or change canonical environment selection.

## Native renderer and lighting

[SceneApplication](../tile-rendering/service/SceneApplication.ts) owns the required native
Three.js WebGPU renderer, a Z-up `OrthographicCamera`, the Board scene, the decorative background
scene and one demand-frame loop. Authored Board XY remains canonical: X projects right/down,
Y left/down, and Z projects upward. The root reflects authored Y into native world Y; the
counter-reflected billboard quaternion keeps pictures upright and unmirrored. Its projection,
ground inverse and projected bounds own the camera/input seam. HTML menus and Item Detail remain
ordinary React overlays outside the canvas. There is no DOM gameplay mirror.

[drawMaskFx](fx/drawMaskFx.ts) builds the real shallow floor from the authored rounded rectangle
or enabled cell spans, including internal holes. [createMainSurfaceFx](fx/createMainSurfaceFx.ts)
owns that geometry, retained actor groups and native raycasting. Artwork
is an upright alpha-cut plane. The unscaled base canvas uses its bottom-center as the contact point,
independently of alpha bounds. That point uses the shared
[tileArtworkGroundAnchor](../tile-rendering/constant/tileArtworkGroundAnchor.ts) at
`(x + 1, y + 1)`, exactly at the projected cell's front tip. For projected tile height `T`
and base-canvas height `B = cellSize * 0.8`, the image center is `tileCenterY + (T - B) / 2`.
Authored `artworkScale` changes the full image size around that fixed center. Its local bottom
offset is `(B - scaledImageSize) / 2`, so smaller Items do not slide toward the front tip.
Transparent padding remains part of the image and is never compensated by placement.
Artwork, fake AO, sources and cast masks use this anchor. Artwork and fake AO
rise together during a lift. Cast masks stay on the Board and fade with visible height,
disappearing at half a cell size above the ground. Locate reports the visible image
center, and picking excludes transparent padding outside those bounds.
Pickup springs center the same base canvas under the pointer using the camera's ground inverse,
independently of alpha bounds, camera pan and zoom.
The shared TextureStore loads prepared AVIF and f16 textures and uses `Material.baked` metadata
for picking and masks. All PBR maps keep their original UVs; image, contact, optical and cast
placement receive the same translation.
Item previews frame the full image plus its optical quads. Tutorial framing includes the same
anchor. Engine cells retain their authored coordinates. It uses native
depth ordering. Raised and held artwork remains in the atmosphere-lit surface pass.
A matching base-alpha silhouette erases earlier optics before its own emission, Glow and progress.
BoardLighting sorts all actors by camera depth, with raised Items after grounded Items and held
Items last; consecutive mesh orders keep one actor's silhouette and optics together without moving
its ground contact shadow.
Glow may overlap around silhouettes but cannot shine through the foreground body.
Grounded surfaces retain native depth testing in normal and hover states; their silhouettes still
cover earlier optics. Ray hits select the canonical occupant rather than the floor cell behind the
visible picture. [isSpaceCellFn](../space/fn/isSpaceCellFn.ts)
still decides whether a location exists. A hole neither receives light nor blocks light travelling
across it. Floor stencil clips the fake contact AO to real receiving pixels without another pass.

[createBoardLightingFx](fx/createBoardLightingFx.ts) projects the existing stylized lighting model.
[readBoardAtmosphereFn](fn/readBoardAtmosphereFn.ts) hydrates the Worker-selected immutable
Atmosphere; [sampleAtmosphereEnvironmentFn](../atmosphere/fn/sampleAtmosphereEnvironmentFn.ts)
keeps its independent Board/Item ambient, exposure, saturation and accepted clock. Daily blends share
one linear progress across the whole scene and Background; Atmosphere commands retain spatial fronts.
A 66×33 half-float texture contains the two 33×33 energy and grading planes. Camera motion
changes neither authored illumination nor competing-light fill. Current and retained ready faces
contribute their physical source and caster positions; loading faces do not.
Hover, drop feedback and assistance dimming do not attenuate physical source energy. Assistance
removes shadow membership discretely until the Item is fully restored.

Each visible daily lighting revision shares one immutable sample across the Board;
moving Sun/Moon bodies do not rebuild an unchanged energy/grading/fog field. Captured handoffs
and Atmosphere command fronts keep exact positional sampling. A render-local point cache shares
face/caster reads and clears before the next preparation, so paused Item motion cannot retain old poses.

[createLightSourceIndexFx](../tile-rendering/fx/createLightSourceIndexFx.ts) shares one camera-independent
two-cell XY grid between the floor and Mini-PBR shaders. Its RGBA8 bitsets retain every conservatively
intersecting source in original order; exact radius rejection and the existing light response still
decide contribution. Position, radius, order and Board bounds invalidate membership; radiance-only
changes reuse it. Fewer than eight sources, dense overlap or the 4096-cell/64KiB budgets select the
full loop, as do receiver pixels outside the grid. No source is truncated. The scene and authoring
preview acquire this owner before all borrowing materials and release it after them. Its metadata
updates before either shader's source table is consumed; camera pan and zoom do not rebuild it.

[createLightFieldFx](../tile-rendering/fx/createLightFieldFx.ts) owns one native floor node material,
a nearest-sampled float source table and a camera-independent RGBA8 mask atlas. Each local source
and the atmospheric body union have a cached coverage tile up to 512px; the whole atlas stays within 2048×2048 (16MiB) by adapting tile resolution without dropping sources. Without casters the tiles shrink to one pixel and one whole-atlas clear supplies their shared empty coverage. Lamp revisions still update illumination without redrawing empty tiles; returning casters invalidate that empty coverage. Atmospheric handoff snapshots retain their existing blend. Alpha silhouettes use native MAX blending and the existing
[readShadowFillFn](../lighting/fn/readShadowFillFn.ts) and
[readShadowPoseFn](../lighting/fn/readShadowPoseFn.ts) policies: soft alpha silhouettes shortened
behind their image anchor in the fixed isometric view, bounded 0.20-cell displacement, source-owner exclusion
and competing-light suppression. Each mask removes
only its own source's light. Sun/Moon masks affect only ambient ground light and soften and fade
from the image anchor toward the tip within their existing atlas pass. Local sources fill that
shadow. Unoccluded energy selects exposure, so a shadow cannot amplify another lamp. No normal-map
geometry or Item-to-Item lighting occlusion is inferred. Two lazy 512px snapshots retain the visible
body blend during retargeting. There are no native shadow maps, GI, SSGI or real AO in this path;
walls and their mesh lighting remain a later capability.
Caster geometry is compared once per update. The source-table revision still publishes every photometric change for floor/fog consumers. Separate exact source geometry/order and fill-input revisions own shadow reuse; saturation does not invalidate fill, while RGB/intensity changes still use the original fill calculation. Receiver XY, ambient color/intensity
and shadow capacity also own cached competing-light fill. Local tiles do not depend on the Sun/Moon pose;
the atmospheric tile still tracks every receiver's bodies and caster geometry, independently of lamp revisions. Only passive XY translations with unchanged
caster membership, order and shape may retain local coverage: both old and new padded projected
silhouettes must be outside that lamp's existing float32-radius/one-texel culling margin. A change to exactly one lamp with unchanged casters, source count and owner order may retain other local tiles when every contributing caster keeps the same fill. The comparison uses the same padded projected footprint and filter margin as drawing; changed fill outside a tile cannot affect its pixels. Changed lamp geometry still redraws its own tile. Policy changes, multiple changed lamps, source membership/order changes and combined source/caster changes retain conservative invalidation. Photometric changes with identical fill reuse local coverage.
Comparison samples advance only after successful submission, so a rejected update cannot acknowledge
stale coverage. A rejected submission invalidates all coverage keys because the atlas may already contain partial writes; the next update rebuilds it even when returning to the last successful source frame. All caches retire with this light-field owner.

[ArtworkMaterial](../artwork-material/type/ArtworkMaterial.ts) carries exact resolved media for the
selected Material. [createArtworkMaterialShaderFx](../tile-rendering/fx/createArtworkMaterialShaderFx.ts)
uses public Three node materials/WGSL functions for the existing GGX/Smith/Schlick response,
flat/mapped influence, source-weighted saturation, `itemTint`, emission and bounded exposure.
The Board shares the node graph across faces. Each material keeps its own pose, opacity,
lighting and texture inputs, which Three reads during object updates. The shadow atlas likewise
shares its mask material across projected copies and supplies each mask's own coverage and penumbra.
Normal maps remain +X right, +Y up, +Z toward the viewer. The image axes map through the same ground
inverse as pointer input. [createArtworkLightSourcesFx](../tile-rendering/fx/createArtworkLightSourcesFx.ts)
shares the scene's nearest float source table; all-flat frames skip its upload. Studio Material Bake packs scalar Artwork red channels into roughness/metallic/specular without gamma conversion; the renderer reads that prepared AVIF. Ambient remains isotropic
fill. Clock-derived Sun/Moon poses steer diffuse fill and GGX reflection through the same billboard
basis as the artwork. Material light follows a semicircle from screen-left through overhead to
screen-right in a plane tilted 80° above the Board toward the viewer. The private
`celestialMaterialArcTiltDegrees` value supplies the 80° default; the scene-lifetime
`MainRuntime.setCelestialMaterialArcTiltFx` capability accepts finite 0–180° preview tuning.
It refreshes immutable Material samples without changing time, bodies or ground-shadow geometry.
The development demo clock exposes this as a live slider; no authored config or save stores it. Morning shadows point right, noon
shadows behind, and evening shadows left; the Moon repeats this orbit at night. A 90-minute
crossfade centered at dawn/dusk retains both opposing bodies. Celestial pose updates continue
inside a single all-day phase. The face keeps its flat diffuse response at zero normal
influence, and the lamp budget uses the unmodulated fill. Both keys follow the same spatial
and clock handoff, storing weighted XYZ and strength per body alongside each captured sample. Production retains
local-light height 2 and lit view. Each source adds up to 0.5 cells of surface-only lift
from its owner's existing clamped `dragOcclusion` animation, reaching 2.5 while held and
returning smoothly to 2 on release. This does not change XY falloff, ground shadows, fog
or self-light. Graphics settings still select advanced materials
and directional/contact shadows. [readPointLightingFn](../lighting/fn/readPointLightingFn.ts)
samples explicit visible source poses for the renderer; gameplay Rules do not observe incident light.
Required source `falloff` selects Physical, Linear, Soft or Ring.
[LightFalloffProfiles](../lighting/constant/LightFalloffProfiles.ts) owns the polynomial coefficients;
CPU sampling and generated WGSL consume that same definition. Ground, Item PBR, shadow fill and
fog share the profile. Packed source tables reuse a spare float, adding no texture or render pass.
A profile change invalidates source radiance and shadow fill, but retains radius-based source
membership and shadow geometry. Profiles share peak intensity, not total integrated energy.

[createTextureStoreFx](../tile-rendering/fx/createTextureStoreFx.ts) shares exact media versions across
canvas remounts with active pins, a 128 MiB decoded idle LRU per store and acquisition Effect Context.
Active leases can exceed the idle budget. Each of four shared load slots covers transport and native
decode so compressed downloads do not collect ahead of their decoders. Board faces borrow normal,
transmission and surface maps only with Advanced
Materials enabled. Toggling the setting leaves the base face intact; disabling retires pending map
loads and enabling replaces the flat response when its maps are ready. Atmosphere background baking
and Studio material previews retain their existing material response. Board memory samples separate
active and idle decoded texture estimates and pending loads from the renderer's GPU estimates. Color and
linear data roles stay separate. All source AVIFs and flat prepared maps use this same cache; raw f16
halos read their dimensions from generated `Material.baked`, which also supplies alpha bounds and
mask content sizes/padding. One opaque linear Material `mask` texture supplies cast coverage in R
and contact coverage in G through one lease; the independent draw poses remain unchanged. Dynamic
Board AO retains its own canvas-alpha mask. Studio Save and unsaved preview share
[`bakeArtworkMaterialFx`](../../../@studio/src/artwork-material/fx/bakeArtworkMaterialFx.ts); Game performs no pixel bake,
archive unpacking or extra provenance admission. Optional missing derived effects are omitted while
base Artwork remains visible. Image sources decode to oriented bitmaps before first draw so WebGPU
can upload them without rasterizing HTML images during animation. The final pin aborts transport and
joins finalizers and any in-flight decode. The shared texture owns its bitmap until disposal.
Fatal/mixed cleanup Causes and destructor failures remain visible.
Private materials, geometry, render targets and progress textures retain their exact scene/face
owner. No image or map generates mipmaps.

[createBoardOcclusionMaskFx](fx/createBoardOcclusionMaskFx.ts) bakes the dynamic Board silhouette at runtime. Item shadow/contact masks come from Material Bake. [updateActorOcclusionFx](../tile-rendering/fx/updateActorOcclusionFx.ts)
keeps `Item.lighting.occlusionColor`, the resting 104%/0.8/0.25% outline and the existing drag growth,
fade and offset. It darkens through native multiply composition and vanishes on black; white
remains its disable value. [createBoardOcclusionFx](fx/createBoardOcclusionFx.ts) retains the authored
timeline-colored exterior Board contact on the decorative background. Color/camera changes reuse the
geometry-only bake. This is the retained fake AO, not a screen-space AO effect.

[createArtworkBloomFx](../tile-rendering/fx/createArtworkBloomFx.ts) and
[createArtworkGlowFx](../tile-rendering/fx/createArtworkGlowFx.ts) borrow cached linear half-float
convolutions. Native additive image planes preserve independent emission, Glow and their halos
without per-frame image convolution. Their alpha blend does not create opaque optical rectangles.
Glow, emission and their halos have no Board stencil; they extend across holes and external bounds
for grounded, raised and held Items alike. The optical pass has no depth/stencil attachment.
Dragging moves the actual Item without leaving a bitmap at its origin.
Progress indicators are cached canvas-texture planes. The native foreground pass composites these
above the lit world; foreground alpha erasers cover earlier optics while artwork retains atmosphere bloom.
[createAtmosphereBloomFx](../tile-rendering/fx/createAtmosphereBloomFx.ts) extracts the spatial B
channel from the same grading texture and uses the native separable Gaussian blur bounded to
512px. A zero field selects the plain pipeline, bypassing that blur. The final native RenderPipeline
composites the background, world and foreground, retains optical coverage in transparent captures, then applies ACES Filmic and Three's sRGB output
conversion once. Existing artistic surface ceilings still act before this final display response.
MSAA, temporal AA and GI are disabled. Rendering uses one backing pixel per CSS pixel (DPR 1),
including resize; camera and pointer geometry remain in CSS pixels.

[createAtmospherePreviewFx](../tile-rendering/fx/createAtmospherePreviewFx.ts) shares these exact
actors, material/light owners, floor and output pipeline for Board, Material and Item previews.
The default Board sample is 3×3 with a hole in the center. Space General previews use their authored dimensions,
mask and placements at noon without simulation or interaction. Item composition centers one face on a 3×3 floor and expands
framing for authored optical bounds. The Material laboratory alone supplies its adjustable test
light. Static captures serialize complete map readiness, frame flush and pixel copy without a
live clock handoff. Retiring a preview interrupts queued/preparing work before disposing its GPU
owners and shared texture leases.

[readGraphicsAvailabilityFx](../tile-rendering/fx/readGraphicsAvailabilityFx.ts) admits a WebGPU adapter for
both Launcher and Board. The application checks the renderer actually initialized that backend;
there is no WebGL fallback. Unsupported graphics use the existing terminal graphics screen.
GPU/device failures stop the demand loop and report through the scene's critical-failure owner.
Three owns bindings and backend caches; application code never walks SDK caches or patches internals.

Simple mode assistance arrives as the active interaction's selector-based `candidateItemIds` and `sourceItemId`. [`createMainDragAssistanceFx`](../tile-interaction/fx/createMainDragAssistanceFx.ts) keeps the source and candidate actors clear and eases unrelated actors toward `actor.assistanceOpacity = 0.5` through the independent 180 ms `assistance-opacity` channel. Updated projected assistance retargets from visible alpha; unchanged values do not restart the tween. Newborn actors receive their intended alpha before publication. Contact shadows use that same visible opacity; directional cast membership changes discretely at fade entry/restoration. The Worker alone evaluates Apply and Receive selectors and setting changes; pointer pixels never run matching.

Before canvas acquisition, `useBoardRuntime` registers its exact scoped lifetime with `GameInteractionControl`. Parent retirement aborts and joins both pending acquisition rollback and complete scene teardown before the existing provider unloads shared textures. The registration remains live until that scope settles; a retired parent rejects new acquisition. React cleanup and renderer shutdown join the same boundary.

`PlayableGameShell` retains the action's menu while the exact Game resource retires its renderer readers through `GamePresentation`. Board, Detail and cheat Spotlight read `GameMenuControl.isInteractionBlockedFn` synchronously, so closed-menu F9 also blocks new gestures/details while its action settles; a rejected lookup unblocks the same scene. Admission closes before asynchronous teardown; scene removal waits for completed retirement. The shell captures only its current canvas before scene cleanup and may retain that still behind pending controls until the prepared destination commits. It never clones UI or borrows released media URLs. Audio, cursor and playback join the same exact resource receipt, independently of accepted menu/navigation commands. Replacement Game providers remount by exact session identity.

## Interaction and lifetime

`useGameCursor` binds `createGameCursorFx` to `PlayableGameShell`, independently of the Three.js canvas lifetime. One pointer-transparent 384px capture anchor contains a centered 192px artwork layer with preloaded 48px cursor images, each offset so its own hotspot stays at the pointer. The injected AtomRegistry projects the accepted CursorSizeAtom preference by scaling that artwork layer from 0.5 to 2; image-relative hotspots, shadows, crossfades and Wait rotation share that transform without reloading artwork. The capture margin covers the maximum 96px display size. Settings and persistence remain owned by application-settings; no size enters Engine state or Serapack configuration. The padding contains every admitted 0–100% hotspot, including a rotating corner hotspot sweeping the artwork diagonal, and its soft dark-plum alpha shadow during native View Transition capture. The image filter derives the shadow from ordinary Artwork transparency and shares its opacity, so authored cursor images and crossfades need no separate shadow assets. It loads application assets or the exact per-slot `cursors` Artwork through the Game’s media URL capability. The shell and its descendants permanently suppress native cursors; the active root mask also covers portals and native transition pseudo-elements.

`createBoardCameraFx` alone admits the pan phase. Its canvas emits [`BoardPanEvent`](constant/BoardPanEvent.ts) after crossing the right-drag threshold and clears it on release, cancellation, blocking and teardown. The shell cursor listens only to its descendant canvas signals and projects the selected image; it does not infer gesture state from mouse buttons. The Item gesture owner emits [`ItemDragEvent`](../tile-interaction/constant/ItemDragEvent.ts) with its engine-owned drop-preview kind after actual drag admission and each changed preview. It clears that projection at release, cancellation, source removal, blocking and teardown. Accepted drop settlement releases Drag immediately. The local DropPresentation generation map emits `ItemDropPendingEvent` only when it becomes non-empty or empty; the cursor shows Wait only over that exact canvas until settlement or map retirement, while a new drag or pan retains priority. DOM overlays keep their own cursor. Apply/Receive, Swap and Reject select full-size symbols; Move and Ignored keep the pinch. The camera emits [`BoardEdgePanEvent`](constant/BoardEdgePanEvent.ts) from its admitted movement, clearing it at limits and every edge-navigation stop. It chooses the stronger moving axis at corners, with horizontal ties. The existing Item hover owner publishes [`ItemHoverEvent`](../tile-interaction/constant/ItemHoverEvent.ts) for the canonical Item at the pointer. Cursor selection remains independent of physical hover growth and input admission, which still wait for movement and pending-drop ownership. [`readItemHoverKindFn`](../tile-interaction/fn/readItemHoverKindFn.ts) classifies an available explicit primary shortcut as Action before running-job Wait; ordinary running-job hover still waits, followed by idle Action or Open/Grab. Hover and press capture pointer-intent metadata. Admitted desktop clicks submit canonical primary activation, so modifier and middle clicks follow the configured Item trigger: Open or an immediate sole-recipe Action attempt. Keydown/keyup repaint a stationary pointer; native pointer events synchronize entry with modifiers already held, and blur clears the preview. A pressed gesture keeps its captured click intent until release; actual drag and pan retain cursor priority. Native idle cursor presentation reuses the ordinary unmodified classification. Same-actor metadata refresh republishes a changed kind; camera refresh reprojects a stationary pointer. A short press retains hover until actual drag. Admission publishes Drag before clearing hover; release refreshes canonical hover before clearing Drag. The cursor therefore crossfades directly between variants while artwork settles, without a Default interlude. Idle pointer movement also refreshes that target; exit, blocked interaction, actor departure and close clear it. Priority is right-button Pan, Item drag/preview, the current DOM surface/control, edge navigation, Item hover, then Default. The image opacity values crossfade for 75 ms without an animation scheduler or delayed input. While an authored gesture image is loading, the ready default image remains available.

Pointer visibility uses shell viewport bounds. [GameMenuPanel](../game-menu/ui/GameMenuPanel.tsx) exposes an explicit `data-ui-portal-root` DOM boundary; [Select](../ui/ui/Select.tsx) binds its FloatingPortal to the nearest such ancestor through [useSelectController](../ui/ui/useSelectController.ts). The dropdown stays inside the exact shell and its cursor observer; selects outside a portal-root boundary retain body portals. Inside those bounds, native `elementFromPoint` selects the current DOM surface: enabled buttons/links and explicit `data-ui-cursor="pointer"` controls use Action; exact backdrop targets marked `data-ui-cursor="back"` use Back while dismissal is admitted, even if the picker’s interior is waiting. That intent never inherits into panel content; disabled controls, inert ancestors and `data-ui-cursor="not-allowed"` use the shared Blocked slot. Shared Button/LinkButton/anchor primitives publish their existing resolved CursorSemantic through typed `data-ui-cursor`. `wait` and `progress` select Wait before disabled-state fallback; inert ancestors remain blocked. Item and Menu command owners project their existing AsyncResult waiting value, while save-slot reads include their initial state. Board hover independently selects Wait from its existing live running-job projection. Primary Board activations expose their canonical per-owner admission Set through `TileItemActivationAtom`; concurrent settlement cannot clear another owner’s waiting cursor. Closed-menu F5/F9 use the existing menu action claim. Explicit `data-ui-cursor-scope="wait"` on a waiting Board surface overrides its descendant controls (including disabled inputs and canvas), after inert rejection and without changing admission. The Board’s cheat picker uses that same scope intent for search and spawning. Presentation animation alone never selects Wait. A nested control owns its own state before a parent control intent; non-interactive DOM areas mask Board hover. The scoped MutationObserver and captured scroll events refresh this projection for a stationary pointer. The dedicated Game save view stays inside its own GameShell, retaining that cursor and observation lifetime. DOM reads never decide Three.js gameplay admission. Pointer movement writes screen coordinates directly without React state or a second animation clock. The named native transition group follows the same coordinates above snapshots. Capture listeners attach before image I/O, while the child Three.js application is still initializing; camera propagation cannot starve pointer motion. Loading replays the latest pointer. A scoped lifetime cleans up all images, listeners and root mask on failed/interrupted acquisition or shell retirement. Leaving the viewport, pointer cancellation, window blur and document hiding hide the anchor; permanent shell suppression remains until shell unmount. Cursor presentation owns no gesture or command admission.

The Wait image alone uses a placement wrapper: its translation preserves the click hotspot while the image rotates around that authored point. The wrapper owns the shared shadow so its offset remains downward. CSS holds and flips the whole artwork by 180 degrees in a 2.4-second cycle; selection and anchor visibility control play/pause. Opacity remains on the image, preserving its current angle during the ordinary cursor crossfade.

The Board uses 640 px world cells around 512 px unscaled Item images. Their shared
[tileArtworkScale](../tile-rendering/constant/tileArtworkScale.ts) keeps cells 25% larger than
images; authored Item scales still apply to the picture, progress. Item-only previews
frame the image independently of the larger floor. The camera supports pointer-anchored wheel/pinch zoom,
right drag, WASD/arrow keys, edge navigation, `0` to fit smoothly, and resize that preserves the viewed center.
Primary pointer input and focus select the exact existing `[data-ui="BoardSurface"]` DOM
owner before a camera consumes keyboard events. Selecting another Board immediately retires
the previous camera's held keys and coasting; keyup remains global. Without a selected or focused
Board, keyboard admission falls back only to the sole mounted Board canvas. This is a direct
Game Scene/UI marker seam, with no registry or shared camera state.
Embedded callers may pass `edgePan={false}` to `BoardSurface` to disable automatic edge
navigation for that scene. Omission keeps it enabled; other camera and Item interactions retain their owners.
The live Studio Board disables it through `PlayableBoard`.
Wheel and pinch deltas accumulate and ease toward their target on the camera's demand frames.
Each step zooms around the latest wheel anchor. Wheel zoom remains available during a right drag.
Engine preview owns drop validity; camera
changes reproject hover and the held Item through the existing pointer owner after applying the
complete transform. Hover feedback never changes hit geometry or command admission.
Ordinary idle pointer movement keeps only its latest sample in the existing demand-frame slot.
One physical pick supplies both hover and canonical target facts; it is never retained across frames.
Camera, publication and modifier refreshes remain immediate and supersede queued idle work.
Press/release still read fresh facts synchronously; leave, blocking and retirement cancel queued hover.
Picking borrows each ready face's geometry and alpha bounds with a transform that skips only
the actor's hover layer; authored scale, lifecycle/drop scale and the existing ground-pose lift policy remain intact.
Idle hover marks both empty and occupied logical cells through the same retained
[ground marker](fx/createDropFeedbackFx.ts) as drag preview. A contrasting outline keeps its
screen width through zoom, with a translucent accent fill beneath Item artwork. Drag preview
exclusively owns the marker after admission; leave, blocking and retirement clear it.

Ordinary WASD/arrows (including coasting), right drag and edge navigation share one bound
calculation and transform application in `createBoardCameraFx`; edge input supplies only movement.
For each axis, let `B` be the Board's projected size (`size × zoom`), `S` its projected start,
and `V` the viewport size. Both axes use the same desired centered travel
`T = max(Board width, Board height) × zoom / 2`. Translation is clamped to `C ± R`, where
`C = (V − B) / 2 − S` and `R = min(T, max(B, V) / 2)`.
This permits half the longer Board dimension of travel from centered framing, with a visibility
cap on each axis: at least half of `min(B, V)` remains visible, including at corners.
The same finite interval works for sub-viewport Boards without locking them at center or
reversing endpoints. Edge cells remain reachable. Bounds use the enclosing geometry of the
actual current Space instance's active definition, independently of its playable mask.
Wheel/pinch, resize and surface replacement reevaluate them; replacement clamps the starting
view before an optional fit tween. `0` eases pan and zoom to the whole Board over 650ms through the existing AnimationDriver; new camera input or retirement cancels that exact generation. Outward keyboard velocity is
discarded at contact, right drag consumes rejected displacement, and blocked movement sleeps
without edge feedback. Inward input starts normally without paying back rejected travel.

WASD/arrow keys and external direction share one current camera intent and one demand-frame owner.
Keyboard movement eases toward normalized digital directions with a 120 ms exponential response and brakes
with a 90 ms response after release or opposing keys. Curve integration preserves travel across
frame cadences; release retires the demand loop after velocity falls below 0.001. Full keyboard
speed is 1200 world pixels per second: zooming out slows screen travel, zooming in speeds it up.
External pan retains its magnitude below one and is radially limited above one without changing
direction; full speed stays 1200 canvas pixels per second, independently of zoom and without easing.
Positive `x` looks right and positive `y` looks down. Opposing held keys retain keyboard ownership
at rest. Same-direction WASD/arrow keys combine as one direction; releasing either keeps the
other held key active. Coasting retains keyboard ownership until it stops, then ordinary edge navigation may
resume. A right-button camera press discards coasting immediately. Text focus, Ctrl/Alt/Meta,
blocking, cancellation and teardown retire all movement and zoom intent. Key
repeat cannot restart a retired key without a fresh press.

External directing dispatches [`CameraEvent`](constant/CameraEvent.ts), named **`camera`**, on
the exact live `[data-ui="BoardSurface"] canvas. Its detail is a strict
[`CameraCommandSchema`](schema/CameraCommandSchema.ts) command or `null`:

The existing `move`/`pose` directing port deliberately retains exact framing outside ordinary
user travel limits. Press capture's [camera keyframes](../../../@studio/src/studio-command/README.md)
and [practice Board framing](../game-onboarding/fx/frameTutorialBoardFx.ts) depend on exact poses;
continuous directing retains its canvas-pixel motion. There is no new camera policy or store.
Ordinary pointer/keyboard navigation, wheel, resize and Space replacement use the common bounds
when they next take effect; external `fit` uses ordinary whole-Board fit.

| Detail | Meaning |
| --- | --- |
| `{ kind: "move", x, y, zoom, anchor }` | Continuous pan and zoom rates. Omitted rates become zero; omitted anchor is the canvas center. Every command replaces the complete previous intent. |
| `{ kind: "pose", x, y, zoom }` | Immediately put the selected Board-relative point at the center of the viewport, at the exact absolute scale. Both position axes are `0..1`: `0.5` is 50% of the combined Board bounds. Scale must be `0.08..1.65`; invalid framing is ignored atomically. |
| `{ kind: "fit" }` | Immediately fit the complete Board using the ordinary camera fit. |
| `null` | Release external ownership to ordinary navigation. |

Continuous zoom is independently limited to `-1..1`: full positive input doubles scale per
second, full negative input halves it. Wheel and continuous zoom use the same anchor-preserving
geometry and target scale limits `0.08..1.65`. The optional anchor is in normalized canvas coordinates
`0..1` and does not move the mouse. Each frame applies anchored zoom first, then pan in canvas
pixels, and refreshes the held pointer once. Zoom-only motion still runs when translation is
unchanged. A zoom intent at its limit sleeps; wheel movement back inside the range restarts it.

`{ kind: "move" }` holds the camera completely still, suppressing edge pan without keeping a
frame loop alive. Pose and fit also retain external ownership at rest. Held WASD/arrow keys take priority;
external samples received during that time are discarded, and releasing keys never resumes an
old external command. A fresh command may take control again. Right-button camera press also
retires external intent; wheel zoom can accompany an external movement. The external port
admits new commands only in a focused, visible document with no text editor focused or manual
camera gesture active. The ordinary camera blocker also covers menus and Board transitions.
Invalid commands leave the current view and intent unchanged.

```js
const canvas = document.querySelector('[data-ui="BoardSurface"] canvas');
const cameraFn = (detail) => canvas.dispatchEvent(new CustomEvent("camera", { detail }));
cameraFn({ kind: "pose", x: 0.7, y: 0.3, zoom: 0.8 }); // Center on 70% across, 30% down.
cameraFn({ kind: "move", x: 0.3, y: -0.4, zoom: 0.2, anchor: { x: 0.6, y: 0.4 } });
cameraFn({ kind: "move" }); // Hold the complete view still.
cameraFn({ kind: "fit" }); // Restore whole-Board framing.
cameraFn(null); // Release in the directing caller's finally/stop path.
```

The director supplies its own per-frame direction/speed envelope for easing and curves. A fresh
external command discards keyboard coasting immediately; no keyboard easing affects external input.
The camera adds no recording, global control object, gamepad polling or Engine state.

External native input can locate an authored Item through [`LocateEvent`](constant/LocateEvent.ts),
named **`locate`**, on that same exact canvas. Its strict
[`LocateRequestSchema`](schema/LocateRequestSchema.ts) detail supplies expected `space` and
`spaceUid`, `itemUid`, a `near: { x, y }` hint in continuous Board cells, an optional exact
`itemId`, and a synchronous caller-owned `replyFn`. Reconciliation selects only current canonical
actors with matching ready visuals; retained departure actors are excluded. First resolution
chooses the nearest canonical cell to the hint. Supplying `itemId` pins that exact live identity;
a miss never switches to a duplicate. A runtime instance or active Space definition mismatch returns `null`.

The callback receives [`LocatedItemSchema`](schema/LocatedItemSchema.ts) or `null`: runtime ID,
authored UID, actual transformed visible center in normalized canvas `x/y`, canonical `cell`
and positional `moving` state. The center may be outside `0..1` when offscreen. `moving` reports
presentation travel/pose channels; it grants no click admission and makes no gameplay decision.
Ordinary native pointer input still owns hit testing, drag and commands. The listener retires
with the reconciler; a closed canvas has no query response. There is no DOM actor mirror,
window registry, recording or persistence capability.

With cheats enabled, Backspace or Delete removes the actively dragged Item through the Cheat
command. Text editing, Ctrl/Alt/Meta, key repeat and an ordinary press never admit removal.

Native raycasting and camera gestures share Tile Rendering's live client-to-canvas mapping,
including ancestor 2D CSS rotation and scale; the canvas is borderless and scroll stays in client space.

A short left click follows the observed Item's required `trigger`, independently of its `ui`. Board activation, drag admission and cheat removal identify that Item by runtime ID, definition UID and cell within the observed `boardEpoch`. Counter and job changes do not retire the player's intent; a replaced, transformed or moved Item does. The Worker validates that reference at canonical admission and uses its current internal revision. Drop targets likewise identify the observed occupant and cell; a held gesture keeps its existing Worker source ownership. No canonical Item revision crosses the ordinary Board or Detail stream.

Open shows the authored interface; Action attempts canonical immediate start of its sole recipe and opens that same interface on expected rejection. Shift/middle click follow the trigger. An Open trigger grants no modifier production shortcut. Accepted work has already paid its complete inputs; a failed attempt retains no future production intent. `TileItemActivationAtom` retains an admitted mutable request through UI unmount, while its interruptible continuation retires any delayed Open. A live continuation also verifies the same observed identity, definition, cell and captured `boardEpoch`. Stale results retire; unexpected failures retain fail-stop semantics. Per-owner pending admission and Game lifetime remain unchanged. Right drag remains camera pan.

[Native GameView](../../../@engine/src/game_view/service/game_view.hpp) owns semantic activity, progress and primary-action availability in the C++ engine. UI receives compact values and hydrates them from the session's immutable definitions and media. The Worker opens the C++ session from the portable config and transports bounded publications; the engine owns live rules, Job indexes and admission.

[`createBoardActorHydratorFx`](../tile-presentation/fx/createBoardActorHydratorFx.ts) hydrates the Worker-selected Material under this scene's exact immutable config and media capability. It retains only the latest successful Board's actor bindings: the same actor array reuses its output, while changed arrays reuse only exact actor values in the same Space and Board epoch. Changed progress, availability, position, definition or Material still hydrates. A catalog-bounded native Effect cache shares successful Material descriptors, never resolved transport URLs, until scene close; another Game or Studio revision acquires a fresh owner. This skips no reconciliation, texture readiness or animation work. Definition-only authored previews use [`readTileActorVisualFx`](../../../@studio/src/tile-presentation/fx/readTileActorVisualFx.ts) with the definition's base Material; live conditional selection remains exclusively in [native GameView material selection](../../../@engine/src/game_view/service/game_view.hpp).

Gameplay actor and definition IDs remain numeric wire values; physical renderer handles such as
`TileActor.instanceId` stay opaque text. Pure `TileActorVisual` carries no definition identity.
Resource-only previews use private monotonic numeric actor slots and surface `0`; their Item UID
`0` means no authored Item and never enters gameplay or interaction admission.

The scene owns one actor per visible runtime identity. A transported identity receives a fresh
native actor in its destination Space. Animation requests can be replaced or cancelled without
changing Engine truth. A lifecycle replacement continues from the current frame; cancelling an
arrival restores a complete visible face for the next owner. Async texture generations and scene teardown prevent late callbacks from
publishing into destroyed actors. The animation driver invalidates demand frames; Three.js has no
second animation clock.

Ground fog uses [createAtmosphereFogFx](../tile-rendering/fx/createAtmosphereFogFx.ts), owned by the native application and driven by BoardLighting's existing sampled environment. A density-weighted 33×33 field carries local extinction, height and independent fog ambient RGB at Board ambient intensity. Unshadowed physical lamp radiance borrows the ground owner's exact source table; a bounded XY irradiance bake evaluates each source with its existing radius rejection and falloff. No Item mask or surface exposure enters this bake. Camera movement reuses it.

A parallel orthographic ray is clipped to the finite Board volume in cell units, then integrated in 16 cubic-spaced segments. Ten fixed, ground-weighted height slices share one RGBA16F atlas (scattering RGB and transmittance); each slice is at most a quarter of native resolution and 256 pixels on its longest side. The native `Scene.fogNode` samples this integral before ordinary surface alpha blending, retaining cropped cards, lifecycle fades and held artwork. Floor geometry and artwork alpha clip the visible fog to their receivers, including masked holes; no separate fog light covers the decorative sky. Contact AO uses the fourth power of that transmittance to fade its multiplier more strongly toward neutral white without adding fog RGB to the multiplier. UI and additive optical layers opt out. There is no depth reconstruction, shadow march, new AA or temporal history. Height/XY interpolation is deliberately a low-frequency approximation.

Zero density removes the fog hook, retires its private targets/materials/field, and submits no fog pass or upload. The application owns final cleanup after native initialization; BoardLighting disables the hook before its borrowed source table retires. Static fog and camera poses reuse the complete integral until a relevant input changes. The light bake is capped at 257 pixels per axis, at up to four samples per cell, so ray steps never repeat a per-lamp loop.

## Changing this island

Likely affected: Game Shell mount/teardown, Game View/Worker publication values, Tile Presentation media hydration, Tile Rendering
visuals/animation channels, Tile Interaction gestures, and focused `test/game-scene` or
`test/tile-*` behavior.

Usually not affected: Engine Tick, production outcomes, project persistence, Studio authoring,
Graph queries and Electron IPC. Follow the Game View/Worker contract for DTO changes and an Engine owner only if canonical command
semantics change.
