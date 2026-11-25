# Serakki development

Each `@` module owns its tools and tasks in `mise.toml`. See `mise -C <module> tasks ls` and the module README for entry points. Desktop builds run on macOS arm64 and Windows x64. macOS can also cross-build for Windows x64.

## Install

```bash
mise -C <module> trust
mise -C <module> install        # pinned tools
mise -C <module> run install    # npm dependencies, where provided
```

- Desktop tasks use mise 2026.11.7 or newer for shared output locks.
- Modules that import Game or Studio source (Studio, Web, CLI, benchmark) also need those modules' `install`.
- macOS needs Xcode Command Line Tools and produces builds for macOS 14 or later. Windows needs Visual Studio C++ Build Tools with MSVC x64 and the Windows SDK. Mise provides Xmake and the Windows LLVM toolchain.

## Local validation

There is no hosted CI. [Testing](testing.md) owns scope, evidence and closing gates.

- Each module pins its own Biome, TypeScript, Dependency Cruiser, jscpd and Knip in mise and keeps their configuration locally.
- Exceptions stay exact and documented beside their declaration; no baselines or success overrides.
- Knip findings mean delete or move to the real owner; never add a downstream consumer to keep an owner alive.

## Application builds

Game and Studio use explicit builds followed by Electron preview; neither has a Vite dev server. Build current source before preview.

`mise build` at the repository root builds the C++ core, both Game editions, and Studio for the host. The desktop builds include the native addons and the CLI. On macOS arm64 it also builds Web and its WASM reactor. It builds Mini first so the shared Game staging directory is ready for the standard edition at the end.

For a single desktop package, run the module's build with the required `--target`.

```sh
mise -C @game run build -- --target macos-arm64 --project ../project/serakki
mise -C @studio run build -- --target windows-x64
```

- Game builds the renderer, packs the projects and the shared [`project/serakki-tutorial`](../../project/serakki-tutorial/README.md) with the host CLI and stages the target's Electron resources. Studio builds the renderer and bundles a CLI for the selected target.
- `macos-arm64` requires a Mac. `windows-x64` uses the installed MSVC and Windows SDK on Windows and the `xwin` SDK on Mac. Packaging uses the target's Electron distribution and addons.
- Game selects the edition with `--mode game|mini` (default `game`) and content with repeated `--project`; the first project is the default and Mini accepts exactly one. The tutorial pack is the only implicit bundled project and is never a catalog entry; [game-catalog](../domains/game-catalog.md) owns the staged layout. An unpackaged preview reads the same staged `.out/desktop/game/`, so run `pack` before previewing the tutorial.
- Low-level phases operate on shared prepared output; finish a matching sequence before switching source, platform or edition.
- `package-*` only packages and `preview-macos` only opens prepared output; neither rebuilds. `package-win -- --dir` emits only the unpacked app.
- All desktop writers share the native `serakki-desktop` mise lock; close a preview before replacing its files.
- Outputs are unsigned: a macOS `.app`, or an NSIS installer plus `win-unpacked/`, under `<app>/.out/desktop/release/` (`release/mini/` for Mini). Package success does not prove installation, launch, Steam overlay, Cloud or Proton execution.
- The CLI `run` task executes the prepared `@cli/.out/build/serakki.mjs` and fails if it is missing; compile first. Artwork and Image import go through the CLI; Music/SFX import is manual in Studio.

## Launch flags

Pass application arguments after both separators: `mise -C @game run preview-macos -- -- <flags>`.

| Flag | App | Effect |
| --- | --- | --- |
| `--data <dir>` | Game, Studio, CLI | Use this exact user-data root. |
| `--port <n>` | Game, Studio | Loopback server port (defaults: Game 32311, Studio 32310). |
| `--control <port>` | Game, Studio | Loopback Chromium control for automation. |
| `--dev` | Game, Studio | Show Dev Settings; never saved, no cheats, no debugging port. |
| `--steam` | Game | Enable the Steam provider. |
| `--studio <dir>` | Studio | Open a portable project on its Board. |
| `--space <uid>` | Studio | Start a fresh session in this Space definition; requires `--studio`. |
| `--paused` | Studio | Start without automatic simulation; requires `--studio`. |
| `--launch <uuid>` | Studio | Identify one automation invocation. |

- `--data` is the root itself; relative paths resolve against the working directory, so share an absolute path between desktop and CLI. Empty or repeated `--data` fails; there is no environment override and existing data is never moved.
- Parallel previews need distinct `--port`/`--control` values and isolated `--data` roots.
- Close a running copy before changing launch mode; focusing an existing process keeps its mode.
- Launch options never edit Project Start; unknown projects or Spaces fail explicitly.

## Local MCP

Studio serves Local MCP on its listener whenever it runs. Open a project and connect the client to `http://127.0.0.1:<port>/api/mcp`. For an external client, run a tunnel yourself (for example `ngrok http http://127.0.0.1:32310`) and append `/api/mcp` to its HTTPS address. Transport, authentication and cancellation: [authoring-mcp](../domains/authoring-mcp.md).

## Steam identity and overlay

1. Download **Steamworks SDK 1.65** from the [Valve download page](https://partner.steamgames.com/downloads/list) and extract it to ignored `.steam/sdk/`, or set `STEAM_SDK_PATH`.
2. Build the native addon with `mise -C @steam run build`. Game's Electron tasks stage it with the target's SDK library.
3. Launch with `--steam` (Steam launch options must include it); add `--dev` only for development launches.

Identity, overlay, storage root and Auto-Cloud rules: [Steam integration](../domains/steam.md).

## Platform and delivery evidence

- A test run proves behavior on its executing OS. Run the Windows packages on Windows to verify the cross-built runtime.
- Linux has no native build. Linux gameplay validation runs the Windows build through Proton, recording the BuildID, distribution, Proton version and graphics environment, and exercises launch, interaction, overlay, audio, save/reload and Cloud where advertised.
- Game and Studio `build --target` compile and package. `package-*` assembles prepared files. Packaging, upload, installation, launch and gameplay are separate evidence.
- For an authorized implementation or validation task, the agent may deploy the version under test to the development website after verifying the target. See the [infra deployment commands](../../infra/README.md). Production deployment, release publication, and provider, DNS or state-backend changes need separate authorization. A read-only review never deploys.

## Release preparation

- Signing, notarization, version/tag preparation and Steam upload or branch activation have no tasks.
- A published macOS release needs Developer ID signing (`Marek Hanzal (4PC33M37YA)`), hardened runtime and notarization; [entitlements](../../@game/resources/entitlements.mac.plist) and [inherited entitlements](../../@game/resources/entitlements.mac.inherit.plist) allow JIT and Valve's Steam client.
- Credentials stay outside application inputs.
- Keep source and prepared bytes unchanged throughout a delivery; each delivery step (upload, branch readback, install, launch, overlay, Cloud) is separate evidence.
- [Version](version.md) owns compatibility and tags; [changelog](../../changelog/README.md) owns release notes.

## Prototype in a scratch project

Experiments never edit `project/*`. Copy a small project and open it in an isolated data root:

```bash
mkdir -p .out/scratch && cp -R project/serakki-web .out/scratch/proto
mise -C @studio run build -- --target macos-arm64
mise -C @studio run preview-macos -- -- --data "$PWD/.out/scratch/data" --studio "$PWD/.out/scratch/proto" --paused
```

Author through Studio or Local MCP, then drive the Board with MCP `board_command` or `serakki-cli studio play --file <jsonl>` ([studio-command](../domains/studio-command.md)). Delete `.out/scratch/` when done.

## Engine benchmark

The [benchmark task](../../tool/benchmark/mise.toml) measures tick wall time through the native binding on macOS arm64. Run the default matrix or pass scenario names. Scenario versions identify the authored workload and timing method.

```sh
mise -C tool/benchmark run bench
mise -C tool/benchmark run bench -- gameplay-30 scale-008
mise -C tool/benchmark run bench -- nested-inventories
```

Tick scenarios validate gameplay activity in each measured half by replaying its starting checkpoint after timing. Consecutive Tick observations capture activity from short-lived Items.

The opt-in `nested-inventories` scenario records three series. `create` measures one Tick per depth as Open recipes settle. `steady` measures Ticks in the fully populated World with active Intervals and Jobs. `destroy` measures one Tick per global Board as Discard recipes remove its roots and cascade through their descendants. The run verifies the complete cascade immediately after each destruction Tick and the return home when the viewed Inventory is destroyed. Recipe starts, checkpoint checks and restore validation run outside the timing windows. The [scenario definition](../../tool/benchmark/src/constant/NestedInventoryBenchmarkScenario.ts) owns the workload bounds.

Each successful invocation appends its rows to [`benchmark/results.tsv`](../../benchmark/results.tsv). Console deltas use the last row with the same versioned scenario, host and tick count. The first measurement of a series is its baseline.

The `query` task imports the TSV into an in-memory SQLite table called `runs` and prints tab-separated results. Cast numeric columns for arithmetic and numeric sorting.

```sh
mise -C tool/benchmark run query -- "SELECT at_utc, host, CAST(p95_ms AS REAL) AS p95_ms FROM runs WHERE scenario = 'gameplay-30@1' ORDER BY rowid"
```

## Engine saturation

[Saturation](../../tool/saturation/README.md) exercises the native addon in a supervised process. [Scenarios](../../tool/saturation/scenarios) declare the initial global Boards, Board geometry, pulsing Items, seed, growth cadence and limits. Edit a preset or pass a JSON path to `mise -C tool/saturation run run -- path/to/scenario.json`. Each new Board has one holder whose Recipe opens its own Inventory in the next batch. Every Inventory uses the same definition and contains another holder, so each batch adds one level per global Board. The tool checks the actual ownership chain at depth two and compares Item revisions on the newest Boards around each measurement window.

Growth ends when the Tick deadline or optional working-set limit is reached. The Tick watchdog limits the round trip and can stop the worker inside the addon. `maxRequestMs` reports an unresponsive setup, growth or observation request as a separate failure. It defaults to 30 seconds. A scenario may also set a wall-time budget for a short verification run.

The terminal reports the phase, live Space count from holder locations, Item count from the verified Board layouts, growth depth, native Tick latency, process CPU as a percentage of one core, and sampled working set. The working set includes the native engine and Node. The stage log includes the JS heap and the number of new workers whose revisions advanced. The p95 uses up to the latest 1,024 native Tick measurements in a stage. The log, frozen scenario, engine hash and final stop reason are in `.out/saturation/<run>/`.

On Windows, run `mise -C tool/saturation run profile-native` to build the profiled addon with symbols. With the dense scenario, `"profile": { "spaces": 128, "ticks": 20 }` records a CPU stack sample window at that Space count using Windows Performance Recorder from an elevated terminal. Open `cpu.etl` in Windows Performance Analyzer and filter CPU Usage (Sampled) by the worker PID in the report. Load the PDB saved with the run to resolve C++ frames. If recording fails, `summary.json` shows `profileError` alongside the stop reason and the process exits with a failure status.

## Engine soak

[Soak](../../tool/soak/README.md) advances one native Session for a configurable wall-clock duration after startup. It sends one Tick at a time as fast as the worker answers. Its [scenarios](../../tool/soak/scenarios) declare the Board layout, seed, duration, warm-up, reporting interval and limits. Use a preset or run `mise -C tool/soak run run -- path/to/scenario.json`. The dense preset runs for two hours. The tool counts the fixed population before and after simulation and watches a pulse Item's revision throughout.

The first sample in the measured interval is the RSS reference. A zero warm-up uses the startup sample. The terminal and `progress.jsonl` show progress, working set and change from the reference, CPU as a percentage of one core, and native Tick p95 over up to the last 1,024 Ticks since the previous progress sample. If the worker is busy, the parent reports the pending request and its age. The JSON log also includes V8 heap used and external memory. RSS includes both Node and the native engine. The worker's Tick deadline, request deadline and optional working-set limit stop an unhealthy run. A successful run verifies the final population and releases the Session. Find the frozen scenario, addon hash and result in `.out/soak/<run>/`.

Set `"profile": true` on Windows and use the [profile build and elevated launch](#engine-saturation). Soak saves the most recent CPU stack samples retained by [WPR's circular memory buffers](https://learn.microsoft.com/en-us/windows-hardware/test/wpt/logging-mode) in `cpu.etl`.

## Engine churn

[Churn](../../tool/churn/README.md) repeats one checked lifecycle in a native Session. The [scenarios](../../tool/churn/scenarios) declare Board sizes, Inventory depth and breadth, Move lanes, production volumes, a seed and limits. Run `mise -C tool/churn run repro` for one deterministic cycle or `mise -C tool/churn run dense` for five minutes. Pass another JSON with `mise -C tool/churn run run -- path/to/scenario.json`. One wall budget covers the run, including a partial last cycle. Optional `cycles` stops at an exact verified boundary.

The startup check first rejects a second Game start. It reads the same actor before and at the start of its Artwork window. Its Job tries Previous with empty history, then navigates to an uninitialized global Archive and resets it in the same completion. Churn checks the initialized navigation, rebuilt Board, the identities issued during both layouts and the final occupant. The player starts the Archive Guide's Job from its Board. On the next Tick the Job returns to the original Space and retires the Guide without issuing new identities. Both Ticks count toward Tick latency and the emptied Archive stays initialized throughout the workload.

The routing check sends a runner toward a Group on a Board with a blocked diagonal. Two targets are equally close. The search discovers the later target first, and the runner must take the legal first step toward the earlier target in row order. In the same Tick, a Wander on a masked Board chooses between two enabled cells using exactly one RNG draw. The `repro` and `smoke` seeds select opposite neighbors. After that first draw, `repro` retains the contact's boundary tickets. Another Wander has no legal move and keeps its Job ready at zero.

The dispatch Recipe is hidden before its time window and a Board command cannot start it. At the window start, status shows it and the Board command starts its Job. The Job targets a disabled coordinate in the masked Board. The layout reply must retain the mask and show the exact output in the nearest enabled cell. Churn also checks the canonical locations, revisions and RNG state before clearing the fixtures.

A Job and Interval share a deadline of 51,201 simulation milliseconds, just beyond the timing wheels' 512-step rings. At 51,200 ms both have one millisecond left and the latch is unchanged. On the next Tick the Job opens the latch and the Interval closes it. The Counter stays at zero and the two revisions prove both writes and their order. A second Interval on the same owner reopens the latch one Tick later. Both Intervals retain their phase from their original deadlines. All 512 lead-in Ticks use the Tick watchdog and are counted separately from the P95 sample.

One `simulation.advance` runs two Ticks under the request deadline. On the first Tick, a courier increments its seal Counter and reaches the adjacent depot. Its Apply Outcome moves Self into that depot's newly initialized Inventory and orders a zero-duration return Job. Another depot of the same definition already exists farther away. The delivery window opens on the second Tick. The ordered Job leaves a Billet inside the receiving Inventory and moves the same courier to the previous Space while the viewed Board stays at Home. Churn checks the exact Inventory owner, occupancy, the updated Counter and one publication commit for two simulation steps. The report records batch time separately from single-Tick latency.

Container Jobs open each Inventory layer. Scheduled Walkers make a legal step, then contact a receiver and merge through Apply. Workshops pay Ore, complete or cancel their Jobs, drop Billets locally and ship cargo to their parent Boards. Refine pays from those Billets. The tool moves the outputs through an empty cell across Boards, recreates some in their freed cells, and checks the native Board publication against the canonical reads.

A paid `Run while` Job shares the first three Ticks with Inventory growth. Its reusable tool starts a Move Job first, leaves the close ring on the first Tick and moves back on the second. The same paid Job has one Tick left at both checkpoints. On the third Tick it completes and increments its Counter exactly once. LLVM checks the gate and credit decisions alongside the checkpoint assertions. Churn clears the outbox before it is needed for shipment.

A dispatcher issues two Orders to the same pair of workshops. Its first Order spends their one shared Billet. The second skips the newly busy workshop and finds the other short of material. The checkpoint must restore the exact Billet and retain the dispatch Job at zero. Adding a second Billet lets the same dispatch retry. Both new zero-duration Jobs remain in the retry checkpoint and each increments its workshop's Counter on the next Tick. LLVM checks the candidate starts, the busy rejection, the shortage and the exhausted candidate list.

A paid Move bumps into a workshop with a `Receive` rule. Receive starts a Job on the workshop and pays with the incoming courier. The Dragged branch then loses its subject, so the workshop's start and revision roll back, the courier is restored, and its Move Job stays ready. A second courier in an equally close cell earlier in row order pays on retry. The original courier's Counter records the Dragged branch, and the workshop's Job finishes one Tick later. LLVM checks Receive ownership, Self Order, the missing subject and the rejected contact.

A kiln's first Interval pulse replaces itself and removes an adjacent fuel Item through Apply, then tries to place two outputs. Only one cell is free, so rollback restores both Items and they each still run a due pulse in that Tick. An older fuel Item pulses immediately before the kiln. The gap between its revision and the restored kiln's revision witnesses the provisional replacement. A later crate pulse frees the other cell. On the next Tick the bake commits, and the engine skips the old kiln's remaining pulse and the retired fuel's turn. The replacement starts with fresh 100 ms and 150 ms clocks and first pulses in the following Tick. LLVM checks the nested Apply, the Interval's refusal and both retired-owner guards.

On the mounted workshop Board, a player starts paid work and holds its owner for two Ticks. The Job reaches zero and waits. The held owner's due pulse is consumed while the other workshop pulses normally. Cancelling an older gesture leaves the new gesture active. A newer Swap preview survives a stale target update. The active drop swaps the two identities, and the original paid Job settles in its new cell on the next Tick with one ordinary pulse. Checkpoint checks track both clocks, exact ownership and the absence of saved hold tokens.

Detail follows the original workshop through payment, hold and Swap. The publication shows exact Ore consumption only if that Item was visible on the previous Board. Live inspection exposes the hold and the surviving Job. After reset and a fresh Item in the same cell, the original watch still shows its final Counters and removal sequence, and a new watch of that identity is unavailable. The Board, layout and instance queries report the actual occupants and distinguish retired identities from a live Item outside the filter. After the refused completion, inspection also compares the whole restored Inventory subtree with the checkpoint. After retry, both Board queries report its former current Space missing.

Clicking the workshop opens its Detail. A click using its old position after Swap leaves the Session intact. A separate Item's Action shortcut starts one Job through a double-click and completes on the next Tick. The same Item also accepts tool activation of its sole Recipe. Cancelling the earlier workshop Job by its retired ID leaves the second paid Job active. Cancelling that paid Job from Detail preserves its Counters and the spent Ore stays consumed.

An Item moves out and back into the same cell. Exact Drop rejects its original revision as source or occupied target, and ignores a Drop onto the original source cell. A semantic Drop can still move that Item by its original identity. An occupied target then changes identity between hover and Drop. Simple mode suggests the live replacement while the original target's preview and Drop reject the stale identity. An unrelated Item stays outside the suggestions. Dropping on the source cell then releases the hold. A fresh Drop moves into an empty cell, and a final Apply Drop retires both original actors. The committed changes are checked through live occupants and placement against the Board grid.

Four overlapping material requests exercise the allocation chain on the cleared dispatch Board. Holding the last Pin blocks both the status preview and the attempted start. Refusal leaves the hold and all stock intact. Releasing the Pin lets the final request take the Bracket and makes two earlier requests move to the Collar and Pin. The native publication identifies all four consumed Items in authored input order.

The optional `scheduleSeed` draws a gap among the Refine Job starts in each cycle. The population and reach relocations run together at that gap, before the Refine Tick. The seed also orders two contests for the last local Billet on the cleared dispatch Board. Starting Refine first spends the exact Billet and relocation rejects its retired identity. Moving it to another Board first makes the Job refuse input 0 and leaves that Billet in its new cell. Both contests run before the same Tick. The paid Job produces one Finished Item and the two Boards are then cleared. The frozen scenario stores the seed. Each cycle records `refineJobsBeforeMoves` and `materialRaceFirst` in `progress.jsonl`. Without a seed, the probe moves precede the batch and Churn runs the start-first contest first.

One Job replaces `rollbackBoards` warehouses and the reach probe Board with 1×1 Boards, removes the currently viewed Inventory's root and tries to ship to an occupied one-cell Board. The refusal restores the original Board definitions, Items, Inventory trees, navigation and paid Jobs, including the ready Job at zero. The restored warehouse timers pulse in that Tick. Relocation probes verify occupied cells. The plug moves from the sink into a restored warehouse's vacant cell when one is available. The same Job retries and commits its resets. Its removal also kills a later ready Job whose destination is a dedicated empty outbox. A zero `rollbackBoards` scenario keeps the reach probe reset and Inventory teardown. The cycle ends by removing roots and resetting the Boards, then verifying the clean population. The report records the number of confirmed Board rollbacks, timer pulses and occupancy probes alongside the last retry's Job IDs and sequences.

Optional `restoreAtCycle` selects the one-based cycle in which Churn rebuilds the live Session after freeing the sink and before retrying the ready Job. Churn validates the saved checkpoint through SKB3, compares the fresh Session's checkpoint bytes and verifies its mounted Board. The existing retry checks then run on that new Session with the same saved Jobs, schedules, RNG and Atmosphere transition. Ordinary runs without `restoreAtCycle` keep the Session live across cycles.

The blocked Job selects its cargo with weights 1 and 3 before attempting the resets and one-cell delivery. The checkpoint must advance the world stream by exactly one draw on the refused attempt and by one more on the retry. Only the retry's cargo may reach the sink. Each cycle records the predicted blocked choice and the committed cargo UID. LLVM counts both visits to the compiled weighted selection. Teardown restores the original plug before the next cycle.

The two opening contacts select the same workshop playlist. The blocked Job switches to the dispatch playlist before dismantling the Inventory. Refusal restores the workshop selection, including across the optional Session restore. Retry commits the dispatch selection. The reset contact modifies a Counter and transfers its current value and bounds through Replace, overwriting the successor's defaults. Transfer of a missing source leaves the successor's initial Counter intact.

The terminal and `progress.jsonl` report the active phase, pending request age, confirmed workload counts, native Tick latency, CPU and working set. Population counts come from the latest verified snapshot. The JSON log also includes sampled population maxima and the JS heap. The worker stops on the configured Tick, request, time or working-set limit. A time stop succeeds after at least one complete cycle or reports an incomplete fixed-cycle request. Find the frozen scenario and addon hash in `.out/churn/<run>/`. Set `"profile": true` and use the [Windows profile build and elevated launch](#engine-saturation) to save the retained CPU stack samples.

Churn checks `Outcome.available` with Counter and time Conditions while Jobs are running. The probe pulses on the last Tick before midnight and at midnight. It reads a signed Counter at −1 and again at 0, with separate Outcomes for open, closed, omitted and equal bounds. The checkpoint confirms which Outcomes took effect. LLVM verifies the selected comparisons and that a failed minimum skips the maximum. The time windows cover inclusive starts, exclusive ends, equal bounds and both sides of midnight, with their own Counter Outcomes and native comparison counts.

Two markers and a companion in the same Group start together on one Board. During production one marker moves into the Inventory that the blocked Job will remove. Exact `PopulationRange` gates pulse before and after the move, after rollback, and after the retry. The check compares Item and Group counts on each marker's physical Board and across all Spaces. The surviving marker sees the global count drop when the retry commits. Native branch counts verify both lookup scopes and the inclusive bound comparisons.

The reach probe sits at the top-right of a 64-column Board. One marker moves from the diagonal neighbor into the outer ring at column 63. A Group member on the side of the outer ring exercises its side mask, and a marker three cells away distinguishes `far` from `near-close`. Exact ranges use Item, Group and Any selectors to check all five local reaches. The probe pulses again after the refused reset and must see the same occupants and counts as after the move. The committed retry removes the probe and replaces the 64-column Board. LLVM counts confirm the five distance paths in `population::board`.

The same pulse checks fixed `Pattern` neighbors at the corner. A persistent occupant in column 63 separates the required occupancy bit from the diagonal that becomes empty. Typed patterns check Item and Group matches and reject a wrong occupant in that cell. Both evaluators treat neighbors beyond the edge as empty. An occupant at the start of the next row exposes a typed read that wraps across the right edge. The checkpoint and LLVM counts verify the accepted and rejected patterns before the move, after the move and after rollback.

A Walker on the off-screen observation Board takes two Moves in one Interval. Apply looks left and right from the Walker's new position using the Board captured before the first Move. The old position must still contain the Walker on the left, and the target must be on the right. The receiver also requires a `PopulationRange` of at most zero Walkers in its `close` ring. The Walker is two cells away on the captured Board and one cell away at contact. The checkpoint verifies that the original participants are gone and a fresh merged Item occupies the target cell. Churn resets that Board before the population probe uses it. LLVM verifies the Pattern and PopulationRange reads across the two snapshots.

Between the two Moves, the Interval increments the Walker's Counter from −2 to −1. Apply only removes the Walker if the dragged branch reads −1 and only replaces the target if the receiver branch reads its own value of 2. Both Items carry the same Counter definition. LLVM checks the Counter prerequisite and value reads from the contact snapshot, alongside the Pattern read from the earlier Board.

The contact starts at 06:00. Its new Atmosphere has a morning phase that begins one Tick later, at the exact clock the Interval captures. Between Moves, the Interval selects that Atmosphere and assigns the clock to the day's last Tick. The replacement requires the new Atmosphere's morning phase. The checkpoint checks the merged Item, the selected Atmosphere on that exact Board and the assigned clock. LLVM verifies the Atmosphere read across the two snapshots.

The off-screen reach Board carries a marker with two `in-space` recipe gates. Production status must allow only the recipe for the original layout before the reset attempt and after rollback. The successful retry replaces the marker with the same Item definition in the same Space instance. The status then allows only the recipe for the compact layout. LLVM checks both results of the active definition comparison.

An earlier Interval resets that Board to a five-cell layout, moves its Walker there from the outbox, and contacts the new receiver. Apply requires the reset layout and checks that the creation layout no longer matches. Two `has-counter` Rules require the receiver's zero-valued Counter in the overflow list and rule out a different Counter present only in the Walker's mask. The checkpoint proves that those gates allowed the replacement at the target cell and the Space kept its identity. LLVM verifies the layout and Counter presence reads from the contact snapshot. Churn restores the original layout before the later reach checks.

Before moving, the Walker pulses a weighted plan whose only set is gated out. The checkpoint requires exactly one Billet from the preceding contact, so replaying its plan during the empty pulse fails. At contact the sole eligible dragged set has weight 3 and removes the Walker. The receiver has two eligible replacements with weights 1 and 3. Each plan excludes a set with weight 128, and only the receiver's selection spends a draw. The `repro` seed puts the selection ticket on boundary 1, so it lands in the second eligible set. LLVM checks the three eligibility cases and the excluded weights.

The receiver's 0% roll must leave it alive for the guaranteed replacement. Its 100% roll also places one or two Ore. Separate 35% rolls can add a Billet before the Ore quantity draw and a Shipment afterward. The checkpoint must advance the stream by four draws, verify the selected replacement and place each piece of cargo in the expected cell around the receiver. After selection, the `repro` seed puts the first chance ticket on the 35% boundary, yields two Ore, and passes the last ticket. LLVM verifies both chance shortcuts and the two comparisons.

The midnight pulses also check `atmosphere-phase`. The named outbox advances through two exact phase boundaries. The first pulse starts a handoff on the probe's origin Board, and the next pulse must see its target and midnight phase while the transition is still running. A compact layout used by an existing Board still fails the lookup as a named global until initialized under its own identity. Counter Outcomes and LLVM counts verify scope, missing Spaces, effective Atmosphere and phase matches, and the short-circuit when no phase is requested.

The 64-bit Counter mask and the fallback list both evaluate `has-counter` during those same pulses. The probe owns zero-valued Counters at catalog indices 63 and 64. Its companion owns the adjacent Counters at indices 62 and 65. The checkpoint verifies that the companion keeps them through the workload. The probe holds another Counter at index 66 to distinguish a missing entry from a higher one. Its Outcomes confirm that only its own Counters pass. LLVM counts confirm the native rule dispatch, mask reads and list hits and misses.

Numeric Counter Conditions reuse those same Items. A Counter present only on the companion blocks `NOT` and an `OR` whose first child would pass. A partially satisfied mask falls back to the prerequisite scan. In the Tick, the scan stops at the first missing Counter. A list-only match reaches the numeric comparison and credits its Outcome. `production.status` bypasses the mask and picks the first missing Rule with a hint, or keeps the first missing Rule when none has one. A present Counter with a hint and a later missing Counter with another hint distinguish the choices. The checkpoint verifies the blocked Outcomes, and the status query checks the exact blocker after rollback and retry. LLVM counts the precheck decisions and reads in both modes.

Grouped Conditions reuse those Counters to check AND, OR, negation of Rules and groups, and cancellation of two negations. A nested OR accepts early and a nested AND rejects early. Each parent then has to read its final child. The checkpoint checks the selected Outcomes. LLVM compares the expected Counter reads and group decisions, including AND and OR reaching the end of their children.

Three AND groups each guard an Interval Outcome and a recipe. At rollback and retry, `production.status` reports the first blocking hint, keeps the original unhinted rejection when the last hinted Rule passes, and stops at the first rejection when no hints exist. Churn checks the exact blocker in the recipe status and start admission. The checkpoint confirms that all three Interval Outcomes stayed blocked, and LLVM verifies how far the Tick and the status query read.

Two OR groups use the same Tick and status checks. An exhausted OR retains the first blocking hint from a nested negated group, including the nested group UID. Another OR accepts a later alternative and skips its final child. Its Outcome credits a Counter and the recipe has no Rule blockers. LLVM verifies both OR exits and the Counter reads leading to them.

On Windows, `mise -C tool/churn run coverage -- scenarios/repro.json` builds a separate LLVM-instrumented addon and verifies actual branch counts against those checkpoint checks. Use `scenarios/dense.json` to cover the same paths with the dense workload. Coverage defaults to one cycle, or through `restoreAtCycle` when set without a cycle count. It reconstructs the Session in the selected cycle or on the final cycle by default. `summary.json` lists the checked paths, missing evidence and native counts. `native-engine-coverage.json` reports line, branch and function counts for the files under `@engine/src` mapped by LLVM in the linked addon, including files with zero hits. An incomplete coverage run exits with an error and retains the report. The regular Churn tasks report state checks, Tick timings and RSS from the release addon. [Clang source-based coverage](https://clang.llvm.org/docs/SourceBasedCodeCoverage.html)

## Engine save and restore

[Restore](../../tool/restore/README.md) sends identical native commands to two Sessions. One runs continuously. The other saves to SKB3, releases its Session and constructs a new one from that checkpoint. Command replies and checkpoints match byte for byte. The home and dock Board reads compare actors, Job progress and Atmosphere independently of the mounted view's epoch.

`mise -C tool/restore run repro` saves and restores after every Tick in one small cycle. A blocked shipment carries its Job through midnight at zero remaining time while a Worker Interval is one Tick away from firing and the home Atmosphere is transitioning. Opening the dock triggers the retry and the Worker pulse draws from the saved random stream. The cycle also checks the completion of the transition and the longer Jobs. `mise -C tool/restore run dense` runs the same sequence on 64 workshop Boards for three minutes. [Scenario JSON](../../tool/restore/scenarios) sets the world size, seed, Tick count, restore cadence, time budget and resource limits. Pass another file with `mise -C tool/restore run run -- path/to/scenario.json`.

The terminal and `progress.jsonl` report restore counts, CPU and worker RSS. The Tick deadline covers both Session calls. Save latency measures the native checkpoint query. Restore latency includes decoding the save, encoding the Construct request, releasing the old Session and creating its replacement. The log includes checkpoint sizes and rolling p95 over up to 1,024 samples. `.out/restore/<run>/` contains the frozen inputs and first divergence, including the exact SKB3 request and last equal checkpoint. Set `"profile": true` and use the [Windows profile build and elevated launch](#engine-saturation) to record CPU samples.

## Content projects

- PR footage and press media: [`project/serakki-press`](../../project/serakki-press/README.md); record the real window so application cursors are captured.
- Website demo project and landing media: [`project/serakki-web`](../../project/serakki-web/README.md), [Web](../domains/web.md).
- Tutorial practice content: [`project/serakki-tutorial`](../../project/serakki-tutorial/README.md), [player entry](../domains/game-onboarding.md).
- Engine gameplay parity: [`tool/parity`](../../tool/parity/README.md).
- Raw recordings stay outside Git; generated exports and diagnostics go under `.out/`.
