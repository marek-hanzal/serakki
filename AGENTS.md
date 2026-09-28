# Serakki agent contract

Serakki is an offline, data-driven economy game and Editor. Work as a senior engineer and architect: prefer the smallest explicit design, keep ownership visible, and optimize code and documentation for future LLM comprehension. Engine code is the reference style.

## Operating rules

- Questions and analysis requests are read-only. Edit only on explicit implementation intent.
- Use current source and tests as evidence. Active global contracts are [`README.md`](README.md), [`ARCHITECTURE.md`](ARCHITECTURE.md), [`GAME.MD`](GAME.MD), [`CONFIG.md`](CONFIG.md), and [`VERSION.md`](VERSION.md); GitHub Issues own backlog.
  Read the smallest applicable contract, not the whole set by default. [`DOMAIN_ATLAS.md`](DOMAIN_ATLAS.md) is the on-demand domain index. When a touched domain belongs to a mapped dense island, read that one local README; do not preload unrelated local maps. History is not current authority.
- Domain Atlas and local READMEs navigate current source; they do not override an active global contract or executable evidence. Keep them short, link exact public owners, distinguish behavior, value-contract, and type-only edges, and record both likely impact and explicit non-impact. Add a local map only when several peer owners form a genuinely dense island.
- If code and an active contract disagree, stop and resolve the contradiction in the same change.
- Repository commands live only in [`Argcfile.sh`](Argcfile.sh). Run them through local `argc` (`argc typecheck`, `argc test [paths...]`, `argc check`); never infer npm scripts from history.
- To discover or use the current `serakki-cli`, run `argc preview-cli --build -- --help` once, then drill down with `argc preview-cli -- <subcommand> --help` (for example, `editor import --help`). The `--` passes CLI flags through `argc`; omit `--build` only after that source build. Editor resource imports, including Artwork, Music and SFX, are available through this CLI; find their exact required arguments in help. See [`CONFIG.md`](CONFIG.md) for the resource contract.
- Always pass `--build` when running a platform preview command (for example, `argc preview-macos --build`) so UI verification uses the current source instead of a cached application bundle.
- Serakki ships desktop UI only. Use fixed desktop layouts; do not add responsive breakpoints or mobile/tablet reflow.
- Follow [`VERSION.md`](VERSION.md): readers gate on major only. Until the owner declares a stable baseline, add no migrations, legacy readers, obsolete-shape fixtures, or minor/patch-conditional paths unless explicitly requested.
- Accessibility is not an Serakki concern. Do not add or preserve ARIA, screen-reader semantics, accessibility-only focus presentation, keyboard-only paths, tests, or review. Pointer, keyboard, and focus behavior is valid only when it is deliberate product UX, never for accessibility compliance.
- Gameplay motion is intentional; do not add reduced-motion branches.
- Comments explain ownership, invariants, temporal boundaries, or why a simpler-looking design is wrong. Do not narrate syntax or preserve dead history.

## Game image generation

Apply these defaults automatically whenever the user asks for a game image; the current explicit request always wins, and the user does not need to repeat the defaults.

### Visual canon

- Inspect [`game/serakki/image/t7gotajnzi1aokgvtn405yng.png`](game/serakki/image/t7gotajnzi1aokgvtn405yng.png) before generating. It is the default canon for palette, contrast, lighting, material rendering, sharpness, and degree of stylization, not a subject or composition template.
- Inspect only one or two relevant approved assets in addition to `hero.png`; do not preload the whole asset directory. A directly edited image outranks every other reference. Otherwise the latest user-approved asset from the same series is the structural reference, with `hero.png` continuing to govern the general color and rendering profile.
- Do not copy unicorns, pink hair, gears, pipes, lettering, or other concrete motifs from `hero.png` unless the request calls for them.
- Render premium stylized fantasy art for a casual/merge game: strong 2.5D volume, rounded and slightly exaggerated proportions, a clean silhouette, saturated colors, clearly separated materials, broad gradients, soft hand-painted shading, contact shadows, ambient occlusion, and controlled edge highlights.
- Avoid book illustration, watercolor, oil painting, realistic concept art, photorealism, flat vector art, generic clipart, raw plastic 3D rendering, photographic depth of field, film grain, chromatic aberration, random surface noise, and excessive bloom.

### Reference routing

- For a simple or early-game building, inspect [`house-t1.png`](game/serakki/artwork/ucep41zyvgbrif6rlcqdabk1.png) or [`base-camp.png`](game/serakki/artwork/qtxp6ohylrzr12j45nvjl8fu.png). They define the restrained amount of structure and detail, not a house or tent motif to copy.
- For a production building or workshop, inspect [`pottery-workshop.png`](game/serakki/artwork/uqs6kzzv2zqgktzibbkidud0.png), [`roof-tile-workshop.png`](game/serakki/artwork/izh2wdwcws2mhi0k8085c0jj.png), or [`foundry.png`](game/serakki/artwork/cgzrahlcwpe0ik1nkl7akim8.png). They define a readable functional centerpiece, colorful rounded construction, and a lively compact base.
- For a field or farm plot, inspect [`empty-field.png`](game/serakki/artwork/empty-field.png) and the closest crop variant such as [`hop-field.png`](game/serakki/artwork/seg6c66labeex3dyktffd5m6.png). Preserve the shared footprint and three-row language when the series calls for it; vary plants naturally rather than cloning one specimen.
- For a natural source or world deposit, inspect [`coal-source.png`](game/serakki/artwork/ahiuwcwxg8tubpkb733p40tf.png) or [`forest.png`](game/serakki/artwork/vh26v4kb2y915z79r4x5rlqs.png). The terrain silhouette and material color should carry the identity without turning into a miniature building.
- For a standalone item, tool, or processed material, inspect [`hammer.png`](game/serakki/artwork/x9qn18vfs7ni6nl59zm968qp.png), [`cheese.png`](game/serakki/artwork/teumhc9uh2f0a8sfquyeenj0.png), or [`coin.png`](game/serakki/artwork/xmgk72sh5hvs43028cmy3rmx.png). Use one dominant object, no terrain base, and only a few supporting details.
- For an animal or animal enclosure, inspect [`cow.png`](game/serakki/artwork/cu5g8wg1z1z5egmgcf3x02jb.png) or [`cow-pen.png`](game/serakki/artwork/kvwdw73ifpkni8gmwozgsf78.png). Animals stay anatomically coherent and expressive; pens use lush grass and an irregular hand-built fence.
- For a tiered series, the approved previous tier is the mandatory structural reference. For an alternate, filled, depleted, lit, or recolored state, the corresponding approved base asset is mandatory and all unrelated properties remain locked.

### Shape and mood

- The fast style test is: **rounded, playful, bright, hand-built, and readable**. Prefer plump volumes, gently bowed rooflines, chunky beams, soft corners, and slight asymmetry. The object may be imperfect, but it must still look stable and intentionally constructed.
- Keep midtones cheerful and saturated while retaining real shading. More wealth or a higher tier may look cleaner and richer, never automatically darker, colder, sharper, or more sterile.
- Give every production building one unmistakable functional anchor and at most a few large supporting props. Function must read before ornament.
- Building and field bases use lively, uneven terrain: fluffy grass tufts, small dirt interruptions, varied stones, and a few colorful flowers. Avoid flat lawns, perfect rectangles, uniform borders, repeated copy-paste vegetation, and tiny decorative clutter.
- Preserve logical material colors and construction. Cuteness comes from volume, proportion, color, and controlled irregularity—not faces on objects, impossible supports, random machinery, or chaotic silhouettes.

### Color profile

- Use bright pink, magenta, raspberry, and violet as the expressive axis; warm cream for highlights; gold, brass, copper, and dark bronze for construction and metal; deep plum, wine-brown, and warm dark purple for shadows; and turquoise or sky blue only as a rare small accent.
- Orientation swatches are pink and magenta `#F49BE4`, `#EC69DF`, `#D765A2`; violet and lavender `#9B63D8`, `#7853AD`, `#582A51`; cream `#F6DCE2`; gold and copper `#E0A24A`, `#C18E4A`, `#9D5920`; bronze shadows `#6D4627`, `#592915`; deep shadows `#31192B`, `#110506`; and rare blue accent `#55D8F2`.
- Swatches guide color relationships rather than impose quotas. Preserve logical local material colors, never make every surface pink and gold, and never apply a universal magenta filter. Put the strongest saturation and contrast around the primary functional detail.

### Camera, composition, and readability

- Default world assets to an isometric three-quarter view with orthographic or very weak perspective, about 45° rotation and a 30–35° top-down angle. Point the principal or front face down-right and light it from the upper-left.
- Place one complete object in the center of the square canvas with no cropping and about 8–12% free space. Keep the center of mass stable and avoid dramatic tilt or wide-angle distortion.
- Make the asset unmistakable through one strong primary silhouette, a few large secondary volumes, and a limited number of clear functional details. Avoid ornamental noise, repeated tiny decorations, thin wires, fragile projections, unreadable micro-detail, and construction that makes no functional sense.
- Create cuteness through shape, volume, and proportions; do not automatically add faces to inanimate objects.
- A building may use only a small compact terrain base that anchors its footprint. Standalone items, tools, and resources have no terrain base by default.

### Generator output and background

- Unless explicitly requested otherwise, first generate exactly one square image at the generator's native output resolution with a true transparent background and native alpha. Request an isolated subject on a transparent canvas with no environment behind it. Never request or accept a checkerboard, transparency grid, gradient, texture, horizon, vignette, floor, or baked background as a substitute for transparency.
- Treat native alpha as successful only when the returned file actually has an alpha channel, transparent corners, a clean complete silhouette, cleared real openings, and no opaque or nearly opaque background residue. Preserve a clean native-alpha result directly; do not composite it onto a key color and extract it again.
- Only when native transparency is unavailable or visibly unusable, regenerate the candidate on a flat, visually uniform chroma-key green background targeting `#00FF00`. A small color deviation or minor variation is acceptable only when the key field remains clearly distinct from every legitimate foreground color and can be removed safely into a clean alpha channel.
- The fallback key background is a temporary technical surface, not part of the art. It must reach every canvas edge, stay unlit, contain no cast or contact shadow, and produce no green bounce, reflection, outline, or spill on the subject. Do not use the background key color or a confusingly similar chroma green anywhere in the foreground; natural grass uses its normal yellow- and olive-green range instead.
- Keep contact shading inside the object or its terrain footprint. Do not paint a detached shadow blob onto transparency or a fallback key background.
- Keep the whole asset inside the canvas. Do not add a scene, landscape, room, contact sheet, multiple variants, text, pseudo-text, numbers, logo, frame, signature, or watermark.
- Preserve the generator's native output resolution when saving unless the user explicitly asks to rescale it.

### Approval and alpha workflow

- Generate and show the native-alpha candidate first. If native alpha failed, show the fallback keyed candidate instead. Do not write either candidate into [`game/serakki/artwork`](game/serakki/artwork) until the user explicitly approves it with an instruction such as `ulozit`, `prepsat`, or equivalent.
- On approval, preserve a clean native-alpha source and limit processing to demonstrated defects such as negligible alpha noise; do not re-key or re-extract its background. For a fallback keyed source, remove the key into a true alpha channel. Protect legitimate foreground greens; remove the edge-connected key field plus keyed regions visible through real openings such as handles, arches, windows, and gaps. Preserve smooth antialiased edges and eliminate green fringe instead of merely making the exact center color transparent.
- Translucent subjects such as glass need explicit inspection: preserve their rim, highlights, body, and foot while clearing the key visible through them. Never leave the key as an opaque fill inside a transparent object.
- Inspect the finished PNG over both a dark-plum background and a warm light background. Check the complete silhouette, thin projections, holes, terrain fringe, and absence of detached shadows or key-colored pixels.
- Save a new approved PNG under a fresh immutable UID filename with an adjacent `{ "title": "Readable title" }` JSON sidecar in [`game/serakki/artwork`](game/serakki/artwork). Before reporting success, reopen the saved file and verify the requested subject, exact path, dimensions, sRGBA/alpha presence, transparent corners, and Git status. When replacing an asset, verify that the intended existing path was actually overwritten.

### Iteration and tiers

- During an edit, treat every property the user did not mention as locked, especially identity, camera, silhouette, footprint, proportions, scale, palette, lighting, materials, canvas position, and approved details. A localized change is not permission for a redesign.
- A higher tier remains visibly the same object. Preserve its base silhouette, camera, footprint, primary colors, and identity anchors; add functional volume, capacity, construction, and better materials before decoration or magical effects.
- Keep Tier 1 simple, complete, iconic, and intentionally restrained so later tiers have structural and visual room to grow.

## Architecture defaults

- One canonical runtime truth; React, Pixi, events, caches, and persistence never become mirrors.
- Domain-first ownership; no generic junk drawers or speculative frameworks. Root `shared/` is limited to immutable cross-process build metadata/limits, never domain behavior.
- Production modules default to `src/<domain>/<type>/<file>`, where `<type>` names the code grammar (`fn`, `fx`, `ui`, `schema`, `error`, `service`, `layer`, `atom`, or another equally exact kind). A deeper directory is a finer ownership boundary, not filing convenience: justify that independent policy, lifecycle, or capability in the owning contract. Repeated or deep nesting is evidence that the domain itself is too broad.
- Domain ownership names meaning and exact dependency direction; it is not access control and top-level domain names do not imply a DAG. Any owner may directly import a well-designed component, pure operation, schema, type, or capability when its contract fits and the concrete dependency points the right way. Prefer that exact reuse over duplication, forwarding APIs, adapters, or wrappers introduced only because the implementation lives in another domain. Split a broad owner into shallow semantic roots when that makes independently useful contracts visible.
- Engine decisions stay in engine/domain operations. UI binds controls and renders projections.
- Use Effect where it clarifies operations, dependencies, concurrency, or lifecycle. Follow the mandatory grammar below.
- Prefer a linear concrete flow over adapters, registries, synchronization, and forwarding introduced for hypothetical reuse.

## Code grammar

- A total synchronous value operation depending only on explicit arguments and immutable module constants is named `fooFn`, including when it is a private helper inside its exact owner's module. It is observationally pure: it returns neither Effect nor Promise, does not throw, and does not use `Effect.run*`, ambient or global state, clock, randomness, I/O, subscriptions, schedulers, live or shared mutation, or stateful capabilities. Call-local mutation of fresh scratch or output values allocated during that invocation is a valid computation detail; that state may pass through private helpers but is never retained for later work. A `*Fn` never mutates an argument or anything reachable from an argument, and a completed fresh value may escape only as the returned output with no retained alias. Diagnostics, `Option`, and discriminated results may remain data.
- Primitive `*Fn` helpers are private and co-located with their exact owner by default. Prefer one cohesive linear owner over a constellation of tiny exported modules and import hops; file length alone is not a split rule. A standalone exported `fooFn.ts` is justified for an independently useful policy, algorithm, or calculation with a clear public contract; it need not remain private merely because its first consumer lives in the same domain. Put a distinct responsibility in its own shallow semantic domain when that exposes a cleaner reusable contract than a broad owner. Callers import the exact operation directly—never add a forwarding API, adapter, or duplicate solely to preserve artificial domain privacy. `fn/` contains only total explicit-input data-to-data operations and their operation-owned declarations, never Effect programs, schemas, standalone types, Context/Layer/error/capability declarations, constants, or a global/shared junk drawer.
- An Effect operation is named `fooFx` in `fooFx.ts` when it owns typed failure, environment, time or randomness, I/O, async work, interruption, concurrency, scope or resources, live mutation, subscriptions, transactions, or stateful capabilities. `Effect<_, never, never>` is a review trigger, never an automatic conversion rule.
- Every production Serakki-owned named callable value makes its execution representation explicit. A callable Props/Output/capability field, function-valued parameter, destructured binding, or local callback ends in `Fn` when invocation returns an ordinary JavaScript value, `void`, `Promise`, or `PromiseLike`, and in `Fx` when invocation returns `Effect`. For callable values, `Fn` identifies direct JavaScript invocation and does not assert that an imperative callback is observationally pure. The stricter totality and purity guarantee above applies when the identifier declares a project value operation. React components and `use*` hooks retain framework grammar. JSX/DOM and external-library property or method names keep their prescribed spelling; suffix the Serakki-owned value passed to them. Anonymous inline callbacks have no suffix.
- Composition is one-way: Fn may call Fn; Fx may call Fn or Fx; Fn never calls or runs Fx.
- Framework declarations keep framework grammar: React components and `use*` hooks, Effect Atom declarations, Zod schemas, Effect Context/Layer/error declarations, types, namespaces, constants, and inline callbacks are not project operations. Existing plain-operation violations are cleanup debt, not precedent or a reason to widen unrelated work.
- Prefer one cohesive public ownership boundary per file. Sole-owner helpers, commands, constants, Props, Result, and other implementation declarations stay private and co-located with that owner. Split when a policy, lifecycle, capability, component, or contract is independently meaningful or reusable; do not export implementation details merely to keep files short or directly test them. Once such a contract is public, consumers may use it directly across domains subject to the real import direction. Public and cross-module domain contracts use their concrete owner type rather than `ReturnType`, `Effect.Success`, `Layer.Success`, or a 1:1 proxy alias. A framework-generated configured API with no stable public extractor stays inferred at its exact owner instead of manually mirroring unstable library generics. Standalone public schemas, typed failures, Context/Layer/capability identities, Atom state identities, and framework entrypoints retain their own domain-owned files. Do not create catch-all barrels or `types.ts` piles.
- Reusable Serakki capabilities are readonly objects produced by explicit Effect factories. Do not add project-owned classes, constructor-injected repositories, managers, generic services, or adapters. Framework/external constructors remain valid.
- All exact identifiers use the shared `IdSchema`. Business schemas are strict unless unknown keys are deliberate and export `FooSchema`, `type FooSchema = typeof FooSchema`, and `namespace FooSchema { type Type = z.infer<FooSchema> }`.
- Effect services/Layers own real capabilities and lifecycles, not ordinary domain logic. Scoped fibers/resources belong to a Scope; production time/randomness use injected Effect services.
- Orchestrators read in domain order (`resolve → assert → plan → apply`) and own sequencing/transaction boundaries. Do not hide that order in generic pipelines or mutable mini state machines.
- Expected rejection is typed failure. Defects remain defects unless isolated at the correct external boundary; preserve observable error precedence.
- UI may consume UI and non-UI owners; non-UI code never imports a `ui/` module. UI consumes semantic tokens and shared primitives (`src/ui/ui`) instead of page-local copies. Use exhaustive matching for real state variants, focused ownership hooks for non-trivial lifecycle, and a stable `data-ui` marker on substantial DOM owners; Pixi does not create a DOM/ARIA gameplay mirror.
- Prefer native HTML state when it directly owns product behavior. Otherwise project semantic visual state through `readDataUiFn` into typed `data-ui-*` attributes and style stable selectors; never encode application state in ARIA or duplicate the same decision through conditional `className`, `cn`, or `twMerge` branches.
- React components may and should compose cohesive screens from smaller components. Extract a component for independently meaningful presentation or interaction ownership, actual reuse across Game, Editor, Launcher, and other products, or a real render boundary; keep private single-owner presentation helpers beside their public component. Before duplicating a similar surface, compare its semantics and prefer one cross-product `src/ui` component with explicit composition, slot, or variant inputs when behavior and ownership are genuinely shared. Do not abstract incidental CSS resemblance, speculate about future reuse, split by line count, or replace one readable component with forwarding wrappers.
- A meaningful stateful surface may use a neighboring typed `useFooController` when it provides one coherent, nameable responsibility. The hook exposes `useFooController.Props` and `useFooController.Output`; component props extend the controller input (`interface FooProps extends useFooController.Props`) and add only presentation or composition inputs. The controller owns the state, effects, lifecycle, asynchronous command orchestration, and semantic callbacks for that one concern; the component owns JSX, attributes, simple presentation decisions, and straightforward DOM/event binding. A controller may retain a DOM ref or event adapter only when that resource lifecycle is its responsibility. It may compose smaller focused hooks when it adds meaningful coordination and an explicit public contract; pass inputs and project outputs by name, never merge hook result bags with object spread. Compose focused hooks or child components directly when concerns are independent; never create a god-controller that merely relocates a god-component, mirror the component through hook input/output, or let controller state replace domain, Atom, Effect, repository, or other canonical truth. Small stateless leaves need no controller.
- Stabilize hook callbacks and composite values when their identity crosses a memoized child, React effect or subscription dependency, Context provider, ref adapter, or another identity-sensitive boundary. Do not add `useCallback` or `useMemo` to handlers used only by native DOM elements, or when semantic inputs necessarily change the value on each render.
- Enforce stable import directions and graph integrity with Dependency Cruiser, semantic ownership with the active contracts and review, types/schemas with TypeScript/Zod, and behavior with focused tests. Never add source-text or custom-AST policy tests for names, calls, copy, token spelling, or topology.

## Tests

Tests are fast risk feedback, not a coverage project.

- All tests and test-only support live under the top-level `test/` tree beside `src/`, never inside `src/`. Mirror the production domain/type path where it makes ownership easier to locate; do not invent deeper test-only topology for a single fixture.
- Every test protects one named Serakki regression: a high-risk behavior, invariant, failure boundary, or lifecycle contract. If that regression cannot be stated, do not add the test.
- Test the authoritative lower layer. A higher-layer test must prove a distinct boundary risk such as admission, exact identity wiring, cancellation, stale-result suppression, destructive navigation, or settlement—not repeat engine/schema/selector facts through React DOM.
- Prioritize engine transactions, Tick, jobs, output, placement, merge ownership, persistence, compiler, and Serapack integrity/trust/load/signing; then renderer-process concurrency; UI presentation last.
- Do not test copy, CSS/token spelling, markup inventories, visual tuning, framework behavior, trivial passthroughs, schema mechanics, enum membership, defaults, or permutations without distinct risk.
- Use the smallest representative synthetic fixture. Permanent tests must not depend on `game/serakki`, generated official snapshots, or platform packaging.
- Keep scenarios readable. Around 250 lines is a review signal; move non-trivial fixtures beside `Foo.test.ts` under `Foo.test/`, without a global fixture DSL.
- Search the owning suites first. Do not duplicate an existing proof; delete an older scenario when a new one subsumes it.
- Test private `*Fn` helpers through their owner's public behavior. Extract and test a standalone pure operation only when it owns an independent contract rather than to make an implementation detail importable.
- Run the narrowest useful focused suite while implementing. `argc check`, build, hosted/platform delivery, and packaging are deliberate closing gates, not substitutes for focused feedback.
- Hosted branch and prerelease validation runs the complete `argc check` once on Linux. macOS and Windows run `argc platform-check`: the production build and Community Serapack verification plus the real filesystem, Electron, pack, source, and schema-writer suites. Pure engine, domain, and UI behavior is not repeated per operating system.
- A regression that depends on native filesystem semantics, paths, Electron-main integration, or portable artifact I/O belongs under an owner already selected by `platform-check`; extend that canonical command in the same change when a new platform boundary has a different owner. `platform-check` is hosted portability evidence, not a local substitute for focused tests or the complete closing gate.

## Independent review

For substantial work, use read-only agents when useful:

- **Reviewer:** checks the touched boundary against this contract and its owning domain document.
- **Clean head:** explains the resulting design from minimal context and flags hidden mental load.
- **Code bloat:** looks for avoidable files, machinery, duplication, and oversized diffs.
- **Worker:** implements one bounded, explicitly owned slice.

Run at least one standalone read-only reviewer for substantial code or architecture changes. An implementation worker does not approve its own work. Reviews may validly conclude that no further change is needed.

A review is read-only unless implementation or external tracking is explicitly requested. Record `.git`, HEAD/baseline/range, dirty state, and toolchain; review the diff plus complete touched ownership boundaries. Each finding states contract, exact location, actual behavior, impact, evidence type, required behavior, and focused proof. Distinguish reproduced, generated-output observation, deterministic test, direct structural inference, and speculation (not a finding). P1 means release/security/data/canonical-truth/core-lifecycle blocker; P2 means material recoverable contract or maintenance defect. Ignore taste and hypothetical extensibility.

When Biome reports `noExcessiveCognitiveComplexity` in touched code, review the flagged function's branching and responsibilities and state whether it actually needs maintenance. Refactor only when that review finds a clearer flow or a coherent responsibility to extract; do not split code solely to lower the score.

When Biome flags six or more `if` statements in one block, review whether they are variants of one decision better expressed with `ts-pattern` or independent guards and validations. State the conclusion; keep the guards when they clarify the flow, and do not split code solely to reduce the count.

Validate focused → affected → broad as risk requires, using `argc`; report hangs, failures, skipped platforms, and generated/package smoke honestly. Preserve unrelated worktree changes and remove probes. If issue tracking is requested, search open/closed Issues before creating or duplicating anything.

## Product boundaries

The Game loads a Serapack and runs the canonical gameplay engine. The Editor authors portable projects and provides Item editing, Assets, a live Board, Connections, Chain, Notes, Build, and a project-scoped MCP server. The shared `graph` domain owns typed authored relationships and revision-scoped DataScript queries consumed by Editor and MCP. It preserves exact operation, participant, alternative and source identities without evaluating runtime state or calculating acquisition estimates.
