# Engine benchmark

## Numeric C++ reference and rolling baseline — 2026-11-15

The numeric comparison epoch uses numeric authored UIDs, separate safe53 runtime
identities, one four-word world RNG and a sequential 100 ms step across all
initialized step-start Spaces. The latest accepted C++ baseline includes the Board
index, reusable full-validation scratch, program-specific index preparation,
ThinLTO, direct pure-Counter Interval Sequences, Inventory closure termination,
incremental Any/empty Pattern occupancy masks, stable bulk reset retirement and
bounded COW ownership directories with direct page reads and reuse of prepared
endpoint ID membership and lazy temporary Job membership, followed by ID-directed
lifecycle retirement, Page-block erasure, prepared free-cell reads, strict schedule
sort guards and single-probe validation insertion, image `3dd309cb21e7e68b…`.
Current reports prioritize **P50, P95, P99 and MAX**, with **AVG** as
supplementary information. Counts or percentages above the 100 ms challenge
remain visible. Percentiles belong to each run; ranges never pool samples. Any
comparison of per-run statistics states its method. MAX is an observed sample,
not a worst-case guarantee.
Historical tables retain their original reporting format. Targeted gains may be
accepted with explicit regressions elsewhere; every baseline retains the complete
latency distribution and chosen tradeoff. Future improvements are evaluated from
that measured state.

### Accepted C++ optimization: lifecycle and hot-path batch — 2026-11-16

**Accepted v13 as one combined tail-latency optimization.** The complete storage,
placement, schedule and validation batch is measured only after implementation
and correctness closure, as requested. No individual change gets a causal speedup.

At192 Spaces, whole-call MAX decreases **86.22%**:
**684.997–688.735 → 94.528–94.721 ms**.
Both candidate runs contain **0/700 observations above100ms**, against4/700 in
each control. Original Ultra whole P99/MAX improve **55.55/56.42%** and Conditions
**64.83/64.80%**; their P95 improves **27.49/27.06%**. All these tails are separated
between the two A and two B repeats. Ultra still exceeds100ms in74/100 commands
and Conditions in100/100; this does not establish an Ultra deadline guarantee.

**Accepted cost:**192-Space whole P50 increases **1.069834ms /17.54%**,
**5.968791–6.230625 →6.562500–7.776583ms**. Both B medians exceed both A medians.
This observed cost is accepted for the large P95/P99/MAX gains; no future fix is
credited. The30-Space P99 is effectively unchanged: the two repeats move in
opposite directions, despite its mean-of-statistics delta of−0.09%.

#### Resulting behavior and ownership

- Remove selects its first terminal Item through the maintained ID lookup. A prepared singleton searches narrow canonical ItemHandle order instead of dereferencing every RuntimeItem; raw aliases and incomplete native candidates retain the complete retirement path. A preceding lookup may prepare complete raw metadata. Canonical order and LIFO physical reuse remain exact.
- Stable PagedArray erase shifts one writable Page segment at a time, copying the next boundary value before that Page detaches. This retains snapshot ownership and avoids per-element write/detach checks. The handle-order search and stable suffix movement remain linear; this is not a claim that all lifecycle world work has become constant-time.
- Non-excluding free-cell checks read an existing occupancy mask with its exact Space-registry witness. Cold/stale, outside-geometry and excluding-ID cases keep the former scan without forced preparation.
- Schedule gathering skips sorting only for strictly increasing IDs. Equal IDs and disorder use the original sort, comparator and input vector, preserving raw-alias permutation and step-start/timer order.
- Validation scratch reuses the empty bucket found during duplicate detection and probes again only after growth. Full external admission, final validation, failure order and rollback remain unchanged.

Config/schema, numeric identities, RNG, publication, all-Space100ms cadence and
sequential execution are unchanged. No persistent cohort, reverse-order index,
predecessor-validation bypass, parallelism or new invalidation framework is added.

#### Measurement method and identities

Frozen A is accepted v12 `24c6ffd97b6e48e876c0c9f1182fa0338e6952845f7e317cb7d8d58575940407` (source `b903126081a87b523d4937fe632293b67dea9d03f33a14bf0c24862e1b4309ae`).
Frozen B is `3dd309cb21e7e68b7c472e7f4780a67a81e4afd097dffae6b3a04d371e884f26` (source `c9236549e56e803f61a73203ff305cc0595fe8b188eb11539183763302cc6426`).
B full guarded build-input digest is `c1d9fbf916d3bd35e9f4577c49580b88d9196174ec65b50a48563a63b5467245`.
The196 local source rows and4852 external build rows are bound to the native
image/dSYM/LTO pair. Candidate source ID hashes sorted relative-path/NUL/hash/LF
rows; the exact definition and files are archived in the proof. Baseline b903 retains
its original compact-JSON source-ID recipe. No relink follows
measurement or promotion.

- One final A1/B1/B2/A2 sequence per case:16 normal and8 Ultra fresh processes; all24 raw runs and12,000 paired core/whole measured observations are retained. No per-step optimization benchmark, trimming, pooling or replacement timing window.
- Normal uses the unchanged a10 kernel and Node26.13.1,350warm+700measured single100ms steps. Original Ultra and Conditions keep separate frozen input/kernel epochs and Node26.13.0,20warm+100measured, profile off and witness disabled.
- Whole byte command+UTF8/JSON reply decode is primary. Core brackets Engine::command after byte/JSON input decoding and before output encoding, including validation and event projection. Hash/schema/checkpoint/observer work remains outside timers; in-command COW and preparation remain included. Whole minus core is not pure serialization.
- Quantiles use per-run nearest rank. Delta below compares arithmetic means of two per-run statistics, including MAX: meanB−meanA and(meanB/meanA−1)×100. This is not a pooled percentile or the highest observed MAX. AVG is supplementary.
- Power/thermal/process snapshots are retained; they do not prove exclusive machine idle. Two repeats describe this host/window, not an independent confidence interval or a player-frame/IPC/renderer/platform guarantee. No cache-hit or hardware-counter claim is made.

#### Core latency (ms; individual runs)

| Case | Run | P50 | P95 | P99 | MAX | >100 ms | AVG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ultra-64 | A1 | 147.742708 | 887.899000 | 2571.510791 | 2660.101167 | 65/100 | 284.916540 |
| ultra-64 | B1 | 132.911041 | 599.919333 | 1141.118000 | 1144.616791 | 65/100 | 205.548446 |
| ultra-64 | B2 | 130.037583 | 576.431459 | 1086.332666 | 1096.250125 | 65/100 | 199.734487 |
| ultra-64 | A2 | 142.783834 | 882.420292 | 2578.984459 | 2661.183541 | 65/100 | 283.839219 |
| ultra-64-conditions | A1 | 204.502500 | 879.090667 | 2420.199125 | 2435.360375 | 90/100 | 328.244107 |
| ultra-64-conditions | B1 | 187.812042 | 600.007542 | 806.665875 | 836.583667 | 90/100 | 242.059638 |
| ultra-64-conditions | B2 | 203.635542 | 625.811834 | 876.552583 | 888.054167 | 90/100 | 256.791428 |
| ultra-64-conditions | A2 | 225.405333 | 930.225583 | 2671.231917 | 2720.178542 | 90/100 | 352.131415 |
| gameplay-30 | A1 | 0.261250 | 0.813208 | 1.139458 | 7.313041 | 0/700 | 0.341679 |
| gameplay-30 | B1 | 0.245416 | 0.719208 | 1.013209 | 2.370666 | 0/700 | 0.298355 |
| gameplay-30 | B2 | 0.247458 | 0.789917 | 1.165000 | 2.439083 | 0/700 | 0.304695 |
| gameplay-30 | A2 | 0.265958 | 0.806250 | 1.209375 | 7.158084 | 0/700 | 0.349886 |
| gameplay-100 | A1 | 1.240291 | 3.191083 | 8.544333 | 66.364417 | 0/700 | 1.714542 |
| gameplay-100 | B1 | 1.176458 | 3.100625 | 3.590209 | 11.755667 | 0/700 | 1.331799 |
| gameplay-100 | B2 | 1.180583 | 2.971042 | 3.879709 | 12.370250 | 0/700 | 1.344999 |
| gameplay-100 | A2 | 1.257958 | 3.152583 | 8.601875 | 67.009584 | 0/700 | 1.774511 |
| gameplay-192 | A1 | 5.270458 | 17.193042 | 48.791792 | 664.966375 | 4/700 | 9.739377 |
| gameplay-192 | B1 | 5.160333 | 12.728458 | 19.249875 | 70.749958 | 0/700 | 6.184061 |
| gameplay-192 | B2 | 5.178209 | 13.337917 | 19.916958 | 70.277375 | 0/700 | 6.266634 |
| gameplay-192 | A2 | 5.377709 | 16.903542 | 48.652750 | 659.642625 | 4/700 | 9.839098 |
| small-world | A1 | 3.012792 | 5.619750 | 6.245541 | 6.604292 | 0/700 | 3.307994 |
| small-world | B1 | 2.488166 | 3.786000 | 4.109542 | 4.569708 | 0/700 | 2.631768 |
| small-world | B2 | 2.463917 | 3.750708 | 4.059834 | 4.242500 | 0/700 | 2.613384 |
| small-world | A2 | 2.981583 | 5.578042 | 6.178667 | 6.421167 | 0/700 | 3.275179 |

#### Whole-command latency (ms; individual runs)

| Case | Run | P50 | P95 | P99 | MAX | >100 ms | AVG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ultra-64 | A1 | 243.527708 | 1072.908334 | 2638.871917 | 2721.282000 | 74/100 | 372.475425 |
| ultra-64 | B1 | 242.100750 | 790.720000 | 1200.553166 | 1209.342792 | 74/100 | 294.943846 |
| ultra-64 | B2 | 235.454875 | 765.475084 | 1147.066709 | 1160.734750 | 74/100 | 288.446935 |
| ultra-64 | A2 | 247.192458 | 1073.372625 | 2642.985250 | 2717.664500 | 74/100 | 372.241498 |
| ultra-64-conditions | A1 | 301.560250 | 1070.440333 | 2483.133041 | 2506.505792 | 100/100 | 413.775653 |
| ultra-64-conditions | B1 | 293.344584 | 783.179333 | 882.328250 | 907.179250 | 100/100 | 327.879228 |
| ultra-64-conditions | B2 | 311.624458 | 818.178542 | 955.478833 | 955.491667 | 100/100 | 345.865155 |
| ultra-64-conditions | A2 | 319.798209 | 1124.882125 | 2742.241500 | 2785.745042 | 100/100 | 440.163862 |
| gameplay-30 | A1 | 0.393667 | 2.159292 | 2.702875 | 9.106459 | 0/700 | 0.519546 |
| gameplay-30 | B1 | 0.378209 | 1.482125 | 2.534667 | 4.132458 | 0/700 | 0.476467 |
| gameplay-30 | B2 | 0.380917 | 2.101917 | 2.731417 | 5.896833 | 0/700 | 0.491841 |
| gameplay-30 | A2 | 0.398042 | 2.126625 | 2.568000 | 8.870375 | 0/700 | 0.530728 |
| gameplay-100 | A1 | 1.780000 | 8.331334 | 11.655667 | 72.733959 | 0/700 | 2.629166 |
| gameplay-100 | B1 | 1.537250 | 6.209791 | 8.927750 | 18.219042 | 0/700 | 2.245803 |
| gameplay-100 | B2 | 1.459208 | 5.979625 | 9.318750 | 18.820042 | 0/700 | 2.264646 |
| gameplay-100 | A2 | 1.804000 | 8.349208 | 11.420750 | 73.369459 | 0/700 | 2.697195 |
| gameplay-192 | A1 | 5.968791 | 37.047417 | 61.038167 | 688.734917 | 4/700 | 13.815714 |
| gameplay-192 | B1 | 6.562500 | 36.019333 | 47.041167 | 94.720625 | 0/700 | 10.286761 |
| gameplay-192 | B2 | 7.776583 | 24.902083 | 43.708625 | 94.527708 | 0/700 | 10.341121 |
| gameplay-192 | A2 | 6.230625 | 36.541000 | 59.984875 | 684.997042 | 4/700 | 13.897774 |
| small-world | A1 | 3.905667 | 6.814500 | 7.666125 | 8.886166 | 0/700 | 4.141602 |
| small-world | B1 | 3.316542 | 4.922333 | 5.552000 | 6.482667 | 0/700 | 3.462698 |
| small-world | B2 | 3.310917 | 4.973333 | 5.382459 | 5.973791 | 0/700 | 3.442938 |
| small-world | A2 | 3.867584 | 6.745417 | 7.609292 | 8.147917 | 0/700 | 4.107809 |

#### Change of the two per-run statistics

Each cell is delta ms(delta%). Positive is slower; all computed costs remain visible.

| Case / boundary | P50 | P95 | P99 | MAX | AVG |
| --- | ---: | ---: | ---: | ---: | ---: |
| ultra-64 / core | -13.788959 (-9.49%) | -296.984250 (-33.55%) | -1461.522292 (-56.75%) | -1540.208896 (-57.89%) | -81.736413 (-28.74%) |
| ultra-64 / whole | -6.582270 (-2.68%) | -295.042937 (-27.49%) | -1467.118646 (-55.55%) | -1534.434479 (-56.42%) | -80.663071 (-21.66%) |
| ultra-64-conditions / core | -19.230124 (-8.95%) | -291.748437 (-32.25%) | -1704.106292 (-66.94%) | -1715.450541 (-66.55%) | -90.762228 (-26.68%) |
| ultra-64-conditions / whole | -8.194708 (-2.64%) | -296.982292 (-27.06%) | -1693.783729 (-64.83%) | -1714.789959 (-64.80%) | -90.097566 (-21.10%) |
| gameplay-30 / core | -0.017167 (-6.51%) | -0.055167 (-6.81%) | -0.085312 (-7.26%) | -4.830688 (-66.76%) | -0.044257 (-12.80%) |
| gameplay-30 / whole | -0.016291 (-4.12%) | -0.350937 (-16.38%) | -0.002396 (-0.09%) | -3.973772 (-44.21%) | -0.040983 (-7.80%) |
| gameplay-100 / core | -0.070604 (-5.65%) | -0.136000 (-4.29%) | -4.838145 (-56.43%) | -54.624042 (-81.91%) | -0.406128 (-23.28%) |
| gameplay-100 / whole | -0.293771 (-16.39%) | -2.245563 (-26.92%) | -2.414958 (-20.93%) | -54.532167 (-74.65%) | -0.407955 (-15.32%) |
| gameplay-192 / core | -0.154813 (-2.91%) | -4.015104 (-23.55%) | -29.138855 (-59.81%) | -591.790833 (-89.35%) | -3.563890 (-36.41%) |
| gameplay-192 / whole | +1.069834 (+17.54%) | -6.333501 (-17.21%) | -15.136625 (-25.01%) | -592.241813 (-86.22%) | -3.542803 (-25.57%) |
| small-world / core | -0.521146 (-17.39%) | -1.830542 (-32.69%) | -2.127416 (-34.25%) | -2.106625 (-32.35%) | -0.669011 (-20.32%) |
| small-world / whole | -0.572896 (-14.74%) | -1.832126 (-27.02%) | -2.170479 (-28.42%) | -2.288813 (-26.87%) | -0.671887 (-16.29%) |

#### Verification and preserved evidence

Final release and ASan/UBSan each pass all11 native phases, including the extended
cross-Page/Branch owning-value, retained-snapshot, identity-retirement, alias/LIFO
reuse and placement-fallback proofs. Strict C++ lint passes. The current TS/C++
native host corpus matches328 numeric byte operations in89 traces and22 independent
checkpoint admissions. Fresh canonical equivalence matches all4,200 ordered
replies, signed-zero witnesses and complete per-step checkpoints. Every timing
process matches its final checkpoint/work and normal14blocks; Ultra matches per-step
event counts plus the ordered event digest and populations within its own epoch.
The Ultra timeline retains counts, not full warm-up event payloads.

Initial lint rejected a new reference-vector test without reserve. The test-only
fix was followed by a fresh guarded build and fresh release/sanitizer/corpus/oracle
execution; no artifact bridge or stale PASS is used. A preparation-only path-filter
assertion was corrected before any timed child/output was created; external build
rows were unchanged. Both setup records remain archived.

Standalone source, storage, correctness, harness and actual-results reviews bind
the exact batch. Original v12 and every earlier anchor remain intact. This work
does not rerun TS/Rust performance, Windows, packaging or the Game/Studio UI.

Raw data, paired symbols, source proofs, gate/review receipts and the complete
per-run analysis live under `.out/cpp-quest/lifecycle-batch-20261116/`:
`candidate-final/`, `normal-timing/`, `ultra-timing/`, `analysis.json` and
`correctness.receipt.json`. Ultra outputs are copied into unique case/run directories
so the global second-resolution producer path cannot overwrite an earlier run.


### Accepted C++ optimization: lazy temporary Job membership — 2026-11-16

**Accepted v12 as a bounded MAX improvement.** Whole-call MAX improves by
**65.920 ms / 2.44%** in original Ultra, **78.104 ms / 2.79%** in Conditions,
and **2.404 ms / 3.12%** at 100 Spaces. Every B MAX in these three cases is below
both A repeats; original Ultra P99 is also repeat-separated. These measured tails
justify the small local production change. This is not a claim that every tail,
world or average improves, and no future optimization is credited.

Accepted costs remain explicit: 30-Space whole P95/P99/MAX increase
**0.049521 / 0.083437 / 0.392229 ms** (**2.52 / 3.20 / 4.29%**); 192-Space
P95/P99/MAX increase **0.378647 / 1.020625 / 7.874750 ms**
(**1.01 / 1.67 / 1.10%**). Legacy whole MAX increases **0.898896 ms / 9.86%**, driven
by mixed repeats including B1's actual **11.849917 ms** peak. Conditions whole
P95 increases **4.955687 ms / 0.44%**; its P99 improves with overlapping ranges.
The complete core/whole tuple, including smaller regressions, remains below.

The candidate defers temporary projection `live_jobs` and `settled_jobs` population until the first JobStarted, including JobAdmitted after conversion. Its initializer scans the complete facts collection for completed/aborted IDs. Both direct `GameEvent{JobStarted}` and converted internal admissions use the same
predicate: final live ID OR any completed/aborted ID in the entire receipt. Starts
retain their original order, multiplicity and payload; live membership short-circuits
first. The ready flag is set only after both temporary sets are populated. Empty
container headers remain local; no persistent Job index/cache is added. Existing
endpoint lookup readiness, placement/captured/lifecycle rules, gameplay RNG,
identity cursor, sequence and atomic publication are unchanged.

Cold-before requested membership keeps its capped scan. When a cold receipt has a
start, participant collection and Job settlement now take two facts passes instead
of the former combined pass. A warm no-start receipt skips both Job preparation
scans. This cost is included whenever it occurs inside the observed command;
index readiness never becomes world admission.

Frozen A is accepted v11 `8dbd4f9ac650e361363caa795d4803098045b274534e668b446f8fef6d4c4f01`, source `a40c4edeab0c8810ca0618a0dfe58300e86b1cd761defd1d69bb23c95cdf7e42`. New B is `24c6ffd97b6e48e876c0c9f1182fa0338e6952845f7e317cb7d8d58575940407`, source `b903126081a87b523d4937fe632293b67dea9d03f33a14bf0c24862e1b4309ae`. These are fresh A8db/B24c6 observations, not the prior335/8db timing window.

#### Measurement boundary and method

- Normal: one A1/B1/B2/A2 sequence per existing four-world case,350warm+700measured one-step commands/process, unchanged a10 kernel and Node26.13.1.
- Original Ultra and Conditions: separate frozen workload/kernel epochs, one A1/B1/B2/A2 each,20warm+100measured commands/process, Node26.13.0, profile off and witness disabled.
- Whole native command+UTF8/JSON reply decode is primary. Native core brackets `Engine::command` after byte/JSON decoding and before response encoding, including its semantic command admission. Core and aggregate resources are supplementary; explicit whole-checkpoint snapshots, schema/hash checks and observer accounting remain outside command timers. COW captures and preparation that occur inside the command remain included.
- All quantiles are nearest-rank within one run; AVG is supplementary. Delta compares the arithmetic means of two per-run statistics, including MAX: `meanB-meanA` ms and `(meanB/meanA-1)*100`. This is neither a pooled percentile nor the highest observed MAX.
- All24 raw runs and12,000 paired core/whole samples are retained:11,200normal+800Ultra. Each >100ms count retains its own denominator. No trimming, pooling or replacement window.
- The first normal supervisor invocation rejected Root's relative spec/output paths before creating its output directory or launching any child. The archived setup error was corrected to absolute paths with the same reviewed driver/spec; zero product/timed samples came from that attempt. No off-run sample was discarded.

#### Core latency (ms; individual runs)

| Case | Run | P50 | P95 | P99 | MAX | >100 ms | AVG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ultra-64 | A1 | 150.134667 | 881.616250 | 2612.203750 | 2678.342583 | 65/100 | 286.306192 |
| ultra-64 | B1 | 145.350541 | 880.724792 | 2547.420417 | 2563.920708 | 65/100 | 282.262408 |
| ultra-64 | B2 | 150.566167 | 893.032750 | 2578.020833 | 2586.526709 | 65/100 | 285.878281 |
| ultra-64 | A2 | 152.119458 | 890.684916 | 2591.363583 | 2600.414292 | 65/100 | 287.842447 |
| ultra-64-conditions | A1 | 221.222958 | 920.905041 | 2618.318958 | 2708.717208 | 90/100 | 351.458015 |
| ultra-64-conditions | B1 | 219.156875 | 925.815250 | 2601.271292 | 2618.491292 | 90/100 | 349.122793 |
| ultra-64-conditions | B2 | 224.238292 | 937.262500 | 2620.935875 | 2679.153625 | 90/100 | 353.725328 |
| ultra-64-conditions | A2 | 216.549833 | 927.376708 | 2728.752667 | 2743.311333 | 90/100 | 354.852947 |
| gameplay-30 | A1 | 0.267708 | 0.822500 | 1.235500 | 7.265292 | 0/700 | 0.350082 |
| gameplay-30 | B1 | 0.268750 | 0.817250 | 1.229250 | 8.009250 | 0/700 | 0.351002 |
| gameplay-30 | B2 | 0.264875 | 0.836666 | 1.107583 | 7.265708 | 0/700 | 0.345256 |
| gameplay-30 | A2 | 0.266750 | 0.836125 | 1.097917 | 6.906750 | 0/700 | 0.341897 |
| gameplay-100 | A1 | 1.323916 | 3.340750 | 8.082500 | 70.032625 | 0/700 | 1.860573 |
| gameplay-100 | B1 | 1.261209 | 3.187542 | 8.494416 | 68.000750 | 0/700 | 1.756160 |
| gameplay-100 | B2 | 1.284042 | 3.274042 | 8.404000 | 67.981875 | 0/700 | 1.780332 |
| gameplay-100 | A2 | 1.319167 | 3.397917 | 8.804792 | 71.793084 | 0/700 | 1.866656 |
| gameplay-192 | A1 | 5.520125 | 17.883250 | 48.371500 | 695.066208 | 4/700 | 10.267438 |
| gameplay-192 | B1 | 5.553417 | 17.624917 | 50.326167 | 704.657291 | 4/700 | 10.241093 |
| gameplay-192 | B2 | 5.447791 | 18.174416 | 50.141167 | 691.651250 | 4/700 | 10.242001 |
| gameplay-192 | A2 | 5.617083 | 17.262833 | 50.618708 | 686.419333 | 4/700 | 10.325577 |
| small-world | A1 | 3.029083 | 5.656792 | 6.264292 | 8.836542 | 0/700 | 3.329238 |
| small-world | B1 | 2.987917 | 5.594917 | 6.080542 | 11.054208 | 0/700 | 3.300659 |
| small-world | B2 | 3.034375 | 5.613125 | 6.210292 | 6.704125 | 0/700 | 3.327332 |
| small-world | A2 | 3.021792 | 5.639667 | 6.093125 | 6.598541 | 0/700 | 3.299800 |

#### Whole-command latency (ms; individual runs)

| Case | Run | P50 | P95 | P99 | MAX | >100 ms | AVG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ultra-64 | A1 | 247.000167 | 1081.027916 | 2669.427125 | 2738.765250 | 74/100 | 374.738488 |
| ultra-64 | B1 | 244.885250 | 1070.428875 | 2603.048000 | 2629.189250 | 74/100 | 370.815726 |
| ultra-64 | B2 | 247.568250 | 1087.143625 | 2639.917500 | 2641.398333 | 74/100 | 374.784032 |
| ultra-64 | A2 | 250.390166 | 1079.709375 | 2655.818667 | 2663.662000 | 74/100 | 377.043935 |
| ultra-64-conditions | A1 | 322.988875 | 1109.794417 | 2684.683541 | 2786.261583 | 100/100 | 439.797024 |
| ultra-64-conditions | B1 | 323.281166 | 1120.909292 | 2671.915000 | 2690.069958 | 100/100 | 438.276579 |
| ultra-64-conditions | B2 | 326.246875 | 1121.035541 | 2701.218166 | 2756.965750 | 100/100 | 443.207908 |
| ultra-64-conditions | A2 | 327.114583 | 1122.239042 | 2797.857375 | 2816.981416 | 100/100 | 445.087204 |
| gameplay-30 | A1 | 0.398334 | 2.027291 | 2.637541 | 9.370584 | 0/700 | 0.531314 |
| gameplay-30 | B1 | 0.394167 | 1.965333 | 2.774500 | 9.827833 | 0/700 | 0.529418 |
| gameplay-30 | B2 | 0.397542 | 2.069708 | 2.610541 | 9.242084 | 0/700 | 0.525348 |
| gameplay-30 | A2 | 0.395583 | 1.908708 | 2.580625 | 8.914875 | 0/700 | 0.518458 |
| gameplay-100 | A1 | 1.751667 | 8.736167 | 11.031625 | 76.393750 | 0/700 | 2.819951 |
| gameplay-100 | B1 | 1.695083 | 8.468167 | 11.322125 | 74.714875 | 0/700 | 2.676950 |
| gameplay-100 | B2 | 1.665708 | 8.226125 | 11.765625 | 74.759458 | 0/700 | 2.695964 |
| gameplay-100 | A2 | 2.317041 | 8.432708 | 12.066417 | 77.888750 | 0/700 | 2.792148 |
| gameplay-192 | A1 | 7.240584 | 37.762708 | 59.971875 | 722.023916 | 4/700 | 14.445068 |
| gameplay-192 | B1 | 7.925083 | 37.675709 | 61.231625 | 731.421500 | 4/700 | 14.302676 |
| gameplay-192 | B2 | 6.087875 | 38.107542 | 62.715500 | 718.842083 | 4/700 | 14.322488 |
| gameplay-192 | A2 | 6.679625 | 37.263250 | 61.934000 | 712.490167 | 5/700 | 14.464866 |
| small-world | A1 | 3.931416 | 6.838250 | 7.715417 | 9.883333 | 0/700 | 4.174445 |
| small-world | B1 | 3.930750 | 6.760500 | 7.653584 | 11.849917 | 0/700 | 4.145145 |
| small-world | B2 | 3.963791 | 6.778583 | 7.830167 | 8.173458 | 0/700 | 4.176037 |
| small-world | A2 | 3.936667 | 6.771125 | 7.565917 | 8.342250 | 0/700 | 4.138874 |

#### Absolute and relative changes of the two per-run statistics

Every cell is `delta ms (delta %)`. Positive is higher, negative lower. Small regressions remain visible alongside the large tails.

| Case | Boundary | Δ P50 | Δ P95 | Δ P99 | Δ MAX | Δ AVG |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| ultra-64 | core | -3.168709 (-2.10%) | +0.728188 (+0.08%) | -39.063042 (-1.50%) | -64.154729 (-2.43%) | -3.003975 (-1.05%) |
| ultra-64 | whole | -2.468417 (-0.99%) | -1.582396 (-0.15%) | -41.140146 (-1.55%) | -65.919834 (-2.44%) | -3.091332 (-0.82%) |
| ultra-64-conditions | core | +2.811188 (+1.28%) | +7.398000 (+0.80%) | -62.432229 (-2.34%) | -77.191812 (-2.83%) | -1.731421 (-0.49%) |
| ultra-64-conditions | whole | -0.287709 (-0.09%) | +4.955687 (+0.44%) | -54.703875 (-2.00%) | -78.103646 (-2.79%) | -1.699870 (-0.38%) |
| gameplay-30 | core | -0.000416 (-0.16%) | -0.002354 (-0.28%) | +0.001708 (+0.15%) | +0.551458 (+7.78%) | +0.002140 (+0.62%) |
| gameplay-30 | whole | -0.001104 (-0.28%) | +0.049521 (+2.52%) | +0.083437 (+3.20%) | +0.392229 (+4.29%) | +0.002497 (+0.48%) |
| gameplay-100 | core | -0.048916 (-3.70%) | -0.138541 (-4.11%) | +0.005562 (+0.07%) | -2.921542 (-4.12%) | -0.095368 (-5.12%) |
| gameplay-100 | whole | -0.353959 (-17.40%) | -0.237291 (-2.76%) | -0.005146 (-0.04%) | -2.404084 (-3.12%) | -0.119593 (-4.26%) |
| gameplay-192 | core | -0.068000 (-1.22%) | +0.326625 (+1.86%) | +0.738563 (+1.49%) | +7.411500 (+1.07%) | -0.054960 (-0.53%) |
| gameplay-192 | whole | +0.046374 (+0.67%) | +0.378647 (+1.01%) | +1.020625 (+1.67%) | +7.874750 (+1.10%) | -0.142385 (-0.99%) |
| small-world | core | -0.014291 (-0.47%) | -0.044209 (-0.78%) | -0.033291 (-0.54%) | +1.161625 (+15.05%) | -0.000524 (-0.02%) |
| small-world | whole | +0.013229 (+0.34%) | -0.035146 (-0.52%) | +0.101208 (+1.32%) | +0.898896 (+9.86%) | +0.003932 (+0.09%) |

#### Observations and retained regressions

- Original Ultra whole P99/MAX are lower in both B runs than both A runs. Their two-run deltas are -41.140146 ms (-1.55%) and -65.919834 ms (-2.44%). Whole P50/P95 ranges overlap. Core P95 is +0.728188 ms (+0.08%); the other core summaries are lower.
- Conditions whole MAX is lower in both B than both A: -78.103646 ms (-2.79%). Whole P99 is -54.703875 ms (-2.00%) but its ranges overlap; whole P95 is +4.955687 ms (+0.44%). Core P50/P95 increase +2.811188 ms (+1.28%) / +7.398000 ms (+0.80%); core P99/MAX/AVG decrease.
- Gameplay30 whole P95/P99/MAX increase +0.049521 ms (+2.52%) / +0.083437 ms (+3.20%) / +0.392229 ms (+4.29%); AVG also increases +0.002497 ms (+0.48%). Ranges overlap. Core P99/MAX/AVG debts remain in the matrix; core P50/P95 are slightly lower.
- Gameplay100 whole P50/MAX are lower in both B than both A: -0.353959 ms (-17.40%) / -2.404084 ms (-3.12%). P50 A1/A2 are1.751667/2.317041ms and B1/B2 1.695083/1.665708ms. Other whole summaries decrease; the small core P99 increase is retained.
- Gameplay192 whole P50/P95/P99/MAX increase +0.046374 ms (+0.67%) / +0.378647 ms (+1.01%) / +1.020625 ms (+1.67%) / +7.874750 ms (+1.10%), while AVG decreases. P50 is mixed: B1 7.925083ms exceeds both A, B2 6.087875ms is below both. Other primary ranges overlap; no blanket two-repeat regression is asserted.
- Small-world whole P50/P99/MAX/AVG increase; MAX is +0.898896 ms (+9.86%). MAX A1/A2 are9.883333/8.342250ms, B1/B2 11.849917/8.173458ms: B1 exceeds both A, B2 is below both. Core MAX is +1.161625 ms (+15.05%). All these observations remain in the sample set.
- Whole >100ms is normal192 A1/A2 4/5of700 versus B1/B2 4/4; original Ultra remains74/100 each and Conditions100/100 each. Other normal runs remain0/700. Core remains4/700 normal192,65/100 original Ultra and90/100 Conditions in all repeats.
- One ABBA supplies two observations per role. No cause or noise explanation is assigned, no confidence interval is inferred, and sampled MAX is not a worst-case guarantee.

#### Supporting Job and correctness evidence

- Recorded candidate gates are native/release11 phases, ASan11 phases, C++ lint and328operations/89traces/22admissions. Fresh original normal oracle is PASS for4,200frames/no drift. The8-fact mixed projection proof covers JobAdmitted/direct JobStarted, terminal facts beyond the reverse prefix, transient suppression and duplicate-start preservation.
- Observer receipt is PASS for16processes/24rows, exact ordered events/checkpoints and per-command Job intersections. Cold/warm grouped20 is one real2s transaction; warm relocation changes revision/sequence/cursor and cold body work can prepare metadata. This is not an isolated cold-versus-warm latency experiment.
- Grouped20 gameplay30/100/192 directly retains Jobs30/100/150 before/after, with positive Counter/Move/contact and zero start/completion/abort receipts. Legacy grouped20 retains220Jobs and emits1,880starts/1,880completions, including1,660 started∩completed IDs in that single reply.
- Ordinary Tick observers remain350warm+700measured one-step calls. Measured summaries show698/700commands without emitted starts per gameplay world, versus0/700legacy. These are emitted-reply summaries, not every internal Draft fact or an independent count of lazy-initializer calls.
- Separate Ultra job-wire is PASS for both images:10individual warm steps then ONE grouped20 command, one sequence advance, actual Jobs14,720→0, started∩completed14,991 and started∩aborted14,321. Ordered reply/checkpoint hashes agree A/B. Intersections come from this one reply, not concatenated independent commands.
- Job-wire/ordinary observer clocks and resource counts are aggregate instrumentation, not additional off latency distributions. Ordinary grouped observer PMR includes snapshot/diagnostic calls bracketing its command; Tick and Job-wire include ending observation. Constructor/Config/priming stay outside their allocation windows; peak deltas are session high-water changes, not operation-local peaks or RSS. Allocation reductions alone cannot establish whole-call speedup.
- Lookup diagnostics retain exact-wrapper lineage: published after-before counters omit some before-endpoint reads and are not transaction totals. Projection workUnits do not count Job-set rows. No hardware-cache, causal CPU, packaged/Game/rendererIPC, Windows or new TS/Rust performance claim is made.
- Standalone source/harness and actual raw/math approvals are distinct from this authored analysis. Original/Conditions epochs and normal inputs retain their own kernels, Node versions and continuation evidence.

**Allocation observations support the mechanism, not acceptance by themselves.**
In real no-start grouped20 commands with 30/100/150 Jobs, logical pool requests
fall by 35/107/157 in both cold and warm variants; the constructor and relocation
prime precede the observation. The 700 measured Tick replies contain 698 no-start
commands per gameplay world. Their total logical requests are:

| Case,700 observed ticks | A requests | B requests | A → B pool-upstream allocations |
| --- | ---: | ---: | ---: |
| gameplay-30 | 346,668 | 334,488 | 619 → 619 |
| gameplay-100 | 1,188,524 | 1,151,288 | 1,613 → 1,614 |
| gameplay-192 | 4,996,744 | 4,942,108 | 4,009 → 4,010 |
| legacy small-world | 10,501,258 | 10,501,258 | 3,541 → 3,541 |

Fewer logical requests do not imply fewer upstream calls. Legacy starts in every
observed command and retains its request count. Job counts at a checkpoint are
not a per-tick census, so these totals are not divided into claimed avoided Job
rows. The separate grouped Ultra session has the same absolute pool-upstream
high-water **697,259,280 bytes** in A and B; this includes setup/warmup and is not
process RSS or a single-tick peak.

This trial changes no load preparation. Its 350/20 warmup cadence remains intact;
load/first-tick preparation requires a separate measurement boundary.

#### Evidence bindings

- Analysis `analysis.json`: `0a17b70a39823e40c76495f385eba47c21c20e7be59a51a8b4989be6e5699ea2`. Byteexact analyzer `analyze.py`: `d379e3223c75d2a0cc3cc950933b42b3581111beaf8dbca1bbae58eb40104551`; own-directory binding selects this quest.
- Normal `normal-timing/receipt.json`: `36365f0dc4bd06af402db27c05b2c37bcb6d6f449d1c782c562fb561a6e02cce`;16runs, spec SHA `2535f1cf45d8894a5d9110eef1c28bd5c244051fb16e961775c5e288c594d7da`.
- Ultra `ultra-timing/receipt.json`: `6467a1f00d634fa3647f9cdb956c2597c4cdda02020b3f84c69f1dfe2d154365`;8runs across two independent epochs.
- Ordinary `observers/receipt.json`: `7bb25f91112ed7788421f19abf30329c0349fe92d84108ffa1af642469d01e45`; job-wire `job-wire/receipt.json`: `911502809cae4b4a308d91ff7ac68ed088beebe7504fe30f28d6167dacd20344`.
- Gates `gates.receipt.json`: `be3c778613ff47b7b2a59143be48a1251bc02e91bad01c03b52924e74176a1fe`; oracle `oracle/receipt.json`: `f9a8585ae9391c6dabe91811d7f60e4b137d8ab0b6641707e62f7f32b1b702d3`.
- Source `concrete-review.json`: `0d1917c6b56349280ead1302533514000898b4d36e6a802c0016073f48faf8d6`; timing harness `harness-timing-review.json`: `8888102f5d67f7909f6763e343093299e67156f70ef259afd7f60e3216e26e6c`.
- Independent actual-data audit `actual-results-review.json`: `c02aa2a040f2f573b643a591f33a62a7e38f1308b6a80842680b2c6f2a5dd4a2`; all24 raw distributions,12,000sample pairs,224normalwork blocks,960Ultra sequence/event rows and observer/Job-wire evidence match.
- Paths above are relative to `.out/cpp-quest/job-membership-20261116/`. Raw data, frozen source/native/debug/release pairs and all earlier baseline anchors remain under the diagnostic root; the measured package becomes v12 only after the exact selective commit and append-only registry update.

### Accepted C++ optimization: prepared endpoint ID membership — 2026-11-16

**Accepted v11**, with explicit tail regressions. Reuse of the existing endpoint
lookup improves core P50/P95/P99 in the 30/100/192-Space cases and whole-call P99
by 11.32/4.46/2.43%, respectively. Both B core P50/P95/P99 observations are below
both A repeats in each of these three worlds. Whole-call AVG improves 3.94/3.03/2.16%,
but is supplementary. This is a bounded runtime gain for the intended game workload;
original Ultra tails improve less than 1%, and this is not an Ultra tail win overall.

The accepted costs are Conditions whole P99 **+0.78% (+20.732 ms)** and MAX
**+1.34% (+35.943 ms)**, legacy whole MAX **+11.96% (+0.922 ms)**, 192-Space whole
P50 **+16.88% (+1.055 ms)** and MAX **+0.43% (+2.968 ms)**, and 30-Space whole P95
**+1.94% (+0.039 ms)**. The 192 median is mixed between repeats; legacy and Conditions
tail regressions occur in both B runs above both A runs. They are not dismissed as
noise. The gain and small production change justify these measured costs; no future
optimization is credited. The rejected placement trial remains rejected.

The candidate uses an already prepared Item lookup for membership at the exact before/final endpoint. Its owning readiness getter does not prepare a lookup. Cold endpoints retain their explicit scan behavior and failure order. Prepared
metadata proves complete maintained ID coverage, not semantic world admission.
Counter receipts require before OR final membership; terminal removal still requires
before AND NOT final membership with the existing reverse/captured deduplication.
Lifecycle visibility/successor rules and every other projection set are unchanged. The composite placement set is unchanged; this is separate from the rejected placement experiment recorded in commit `4efb8572`.

Frozen control A: `3351345229df46eb2f9cd81178dec4600cfc6efbb6003a726d49473b11d288f5`, source `5d36123797cfd28009624cf889f47a1f049a3f732d6d13bfd0a85c4ff5515301`. Final candidate B: `8dbd4f9ac650e361363caa795d4803098045b274534e668b446f8fef6d4c4f01`, source `a40c4edeab0c8810ca0618a0dfe58300e86b1cd761defd1d69bb23c95cdf7e42`, archive `candidate-final`.

#### Measurement boundary and method

- Normal worlds: one A1/B1/B2/A2 sequence each, 350 warmup + 700 measured one-step commands per process; unchanged a10 kernel and Node 26.13.1.
- Ultra original and Conditions: separate workload epochs, each one A1/B1/B2/A2 sequence, 20 warmup + 100 measured commands, Node 26.13.0; profiling off and witness disabled.
- Core brackets `Engine::command` after request JSON decoding and before wire output. Whole includes the native byte call and UTF8/JSON reply decode. Observer accounting, schema/hash/checkpoint checks are outside command timers.
- Every percentile is nearest-rank within one run. AVG is supplementary. Delta is `(mean(B1,B2 statistic)/mean(A1,A2 statistic)-1)*100`, including the mean of two MAX values; it is not a pooled percentile or the highest observed MAX.
- All 24 raw runs are retained: 11,200 normal + 800 Ultra paired core/whole samples. The >100 ms column is a strict per-run count with its own denominator. No trimming, pooling or replacement run.

#### Core latency (ms; individual runs)

| Case | Run | P50 | P95 | P99 | MAX | >100 ms | AVG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ultra-64 | A1 | 142.508209 | 869.086792 | 2514.705916 | 2522.967792 | 65/100 | 279.393188 |
| ultra-64 | B1 | 148.979250 | 870.698541 | 2511.658416 | 2516.595709 | 65/100 | 279.101073 |
| ultra-64 | B2 | 143.804291 | 875.194292 | 2514.903000 | 2530.717792 | 65/100 | 279.016693 |
| ultra-64 | A2 | 147.754500 | 881.618375 | 2528.336000 | 2545.289667 | 65/100 | 282.058233 |
| ultra-64-conditions | A1 | 228.261916 | 933.944041 | 2585.360209 | 2598.777541 | 90/100 | 351.375871 |
| ultra-64-conditions | B1 | 218.561250 | 931.147083 | 2633.192875 | 2643.361833 | 90/100 | 351.676168 |
| ultra-64-conditions | B2 | 222.712042 | 926.690541 | 2603.612167 | 2635.463083 | 90/100 | 348.791739 |
| ultra-64-conditions | A2 | 226.901500 | 937.226792 | 2589.602000 | 2606.275209 | 90/100 | 352.327873 |
| gameplay-30 | A1 | 0.270292 | 0.908125 | 1.260708 | 7.661167 | 0/700 | 0.358299 |
| gameplay-30 | B1 | 0.260208 | 0.822917 | 1.099917 | 7.160084 | 0/700 | 0.337307 |
| gameplay-30 | B2 | 0.261667 | 0.828375 | 1.087791 | 7.391917 | 0/700 | 0.337765 |
| gameplay-30 | A2 | 0.271292 | 0.879041 | 1.150667 | 7.100334 | 0/700 | 0.349897 |
| gameplay-100 | A1 | 1.284250 | 3.456291 | 9.042750 | 67.235292 | 0/700 | 1.772340 |
| gameplay-100 | B1 | 1.229792 | 3.209084 | 8.549000 | 67.204167 | 0/700 | 1.707674 |
| gameplay-100 | B2 | 1.220750 | 3.287041 | 8.189709 | 65.454042 | 0/700 | 1.683775 |
| gameplay-100 | A2 | 1.289541 | 3.483750 | 8.765000 | 65.987125 | 0/700 | 1.772360 |
| gameplay-192 | A1 | 5.697333 | 18.297375 | 49.792125 | 661.421500 | 4/700 | 10.030778 |
| gameplay-192 | B1 | 5.284584 | 17.316208 | 48.497417 | 662.532958 | 4/700 | 9.659473 |
| gameplay-192 | B2 | 5.316625 | 17.116333 | 47.486583 | 661.494125 | 4/700 | 9.653741 |
| gameplay-192 | A2 | 5.477750 | 17.989834 | 49.528666 | 657.050292 | 4/700 | 9.956301 |
| small-world | A1 | 2.989459 | 5.545958 | 6.077625 | 6.242666 | 0/700 | 3.275469 |
| small-world | B1 | 2.945958 | 5.466416 | 6.096792 | 6.181042 | 0/700 | 3.210529 |
| small-world | B2 | 2.959708 | 5.503625 | 5.969209 | 8.118792 | 0/700 | 3.228622 |
| small-world | A2 | 2.992458 | 5.575958 | 6.090000 | 6.405625 | 0/700 | 3.273647 |

#### Whole-command latency (ms; individual runs)

| Case | Run | P50 | P95 | P99 | MAX | >100 ms | AVG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ultra-64 | A1 | 243.486042 | 1056.240458 | 2586.356375 | 2589.927292 | 74/100 | 366.271489 |
| ultra-64 | B1 | 238.900750 | 1052.449416 | 2567.122834 | 2581.271709 | 74/100 | 365.451113 |
| ultra-64 | B2 | 239.971166 | 1062.156333 | 2574.184417 | 2593.898541 | 74/100 | 366.999778 |
| ultra-64 | A2 | 246.875250 | 1070.848541 | 2592.407209 | 2616.507459 | 74/100 | 368.674019 |
| ultra-64-conditions | A1 | 323.894291 | 1126.762500 | 2665.342292 | 2671.618334 | 100/100 | 439.697270 |
| ultra-64-conditions | B1 | 323.561000 | 1121.438208 | 2699.359375 | 2717.853833 | 100/100 | 440.439537 |
| ultra-64-conditions | B2 | 322.932541 | 1115.417458 | 2674.069834 | 2707.477709 | 100/100 | 437.220312 |
| ultra-64-conditions | A2 | 327.206917 | 1126.033292 | 2666.622416 | 2681.827042 | 100/100 | 440.864283 |
| gameplay-30 | A1 | 0.404833 | 2.185667 | 3.120708 | 9.467959 | 0/700 | 0.542925 |
| gameplay-30 | B1 | 0.397375 | 2.098125 | 2.491333 | 9.025416 | 0/700 | 0.511108 |
| gameplay-30 | B2 | 0.396125 | 2.044042 | 2.560917 | 9.170333 | 0/700 | 0.513441 |
| gameplay-30 | A2 | 0.404375 | 1.877791 | 2.576708 | 9.105375 | 0/700 | 0.523657 |
| gameplay-100 | A1 | 1.588792 | 8.525792 | 12.104334 | 73.528542 | 0/700 | 2.670114 |
| gameplay-100 | B1 | 1.651916 | 8.197666 | 11.501375 | 73.670125 | 0/700 | 2.598537 |
| gameplay-100 | B2 | 1.549667 | 8.287334 | 11.048416 | 71.906209 | 0/700 | 2.582447 |
| gameplay-100 | A2 | 1.648708 | 8.469417 | 11.497875 | 72.726250 | 0/700 | 2.672688 |
| gameplay-192 | A1 | 6.294667 | 38.401250 | 60.979041 | 686.781666 | 4/700 | 14.038108 |
| gameplay-192 | B1 | 6.149292 | 36.963208 | 60.044166 | 687.850375 | 4/700 | 13.682317 |
| gameplay-192 | B2 | 8.458167 | 36.649917 | 58.712833 | 687.174417 | 4/700 | 13.696109 |
| gameplay-192 | A2 | 6.203333 | 38.270083 | 60.741208 | 682.308000 | 4/700 | 13.943725 |
| small-world | A1 | 3.890125 | 6.692375 | 7.342334 | 7.596958 | 0/700 | 4.083971 |
| small-world | B1 | 3.845625 | 6.599583 | 7.429584 | 8.164625 | 0/700 | 4.021828 |
| small-world | B2 | 3.843042 | 6.638959 | 7.437625 | 9.103959 | 0/700 | 4.045287 |
| small-world | A2 | 3.897458 | 6.693750 | 7.604250 | 7.826958 | 0/700 | 4.088332 |

#### Relative changes between the two per-run statistics

Negative means a lower observed statistic; positive means a higher one. These summaries supplement the individual runs above.

| Case | Boundary | Δ P50 | Δ P95 | Δ P99 | Δ MAX | Δ AVG |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| ultra-64 | core | +0.87% | -0.27% | -0.33% | -0.41% | -0.59% |
| ultra-64 | whole | -2.34% | -0.59% | -0.72% | -0.60% | -0.34% |
| ultra-64-conditions | core | -3.05% | -0.71% | +1.20% | +1.42% | -0.46% |
| ultra-64-conditions | whole | -0.71% | -0.71% | +0.78% | +1.34% | -0.33% |
| gameplay-30 | core | -3.64% | -7.60% | -9.28% | -1.42% | -4.68% |
| gameplay-30 | whole | -1.94% | +1.94% | -11.32% | -2.03% | -3.94% |
| gameplay-100 | core | -4.79% | -6.40% | -6.00% | -0.42% | -4.32% |
| gameplay-100 | whole | -1.11% | -3.00% | -4.46% | -0.46% | -3.03% |
| gameplay-192 | core | -5.14% | -5.11% | -3.36% | +0.42% | -3.37% |
| gameplay-192 | whole | +16.88% | -3.99% | -2.43% | +0.43% | -2.16% |
| small-world | core | -1.27% | -1.37% | -0.84% | +13.06% | -1.68% |
| small-world | whole | -1.27% | -1.10% | -0.53% | +11.96% | -1.29% |

#### Observed gains and retained debts

- Original Ultra whole P50 is −2.34%; P95/P99/MAX are −0.59/−0.72/−0.60%, with AVG −0.34%. Core P50 is +0.87% while its other summary statistics are lower. These are the original epoch’s observations, not a result for Conditions.
- Conditions core P50 is −3.05% and whole P50/P95 are −0.71/−0.71%. Whole P99/MAX increase +0.78/+1.34%; both B runs are above both A runs for each. Core P99/MAX also increase +1.20/+1.42%, with both B above both A. None of these runs is removed.
- Normal 30/100/192 core P50/P95/P99 are lower in their two-run summaries. Normal whole AVG is lower in all four worlds, but AVG does not replace the primary percentile/MAX tuple.
- Gameplay-30 whole P95 increases +1.94%: A1/A2 2.185667/1.877791 ms versus B1/B2 2.098125/2.044042 ms. Both B lie within the A range. Whole P99/MAX summaries are lower, as shown separately.
- Gameplay-192 whole P50 increases +16.88%: A1/A2 6.294667/6.203333 ms versus B1/B2 6.149292/8.458167 ms. This summary is mainly driven by B2; both B are not above both A. Whole P95/P99 decrease −3.99/−2.43%, while MAX increases +0.43%.
- Small-world whole MAX increases +11.96%: A1/A2 7.596958/7.826958 ms versus B1/B2 8.164625/9.103959 ms. Both B are above both A. Core MAX increases +13.06%, with B2 8.118792 ms retained. Other small-world summary statistics are lower.
- The whole >100 ms counts remain 4/700 in every normal192 run, 74/100 in every original Ultra run and 100/100 in every Conditions run; all other normal runs remain 0/700. These separate workloads are not pooled into a budget percentage.
- No cause is assigned to the differences above. One ABBA per workload supplies the recorded repeat values; no confidence interval, uninstrumented CPU attribution or future performance guarantee is claimed.

#### Correctness, observer and probe scope

- Normal receipt records PASS for all 16 runs, unchanged measured work/final checkpoints and no source drift. Ultra receipt records PASS for all eight runs, exact ordered event digests, final checkpoints, per-step event counts and initial/final populations within each epoch; the epochs remain separate.
- Recorded final validation is native/release 11 phases, ASan 11 phases, C++ lint, 328-operation/89-trace/22-admission corpus and the original 4,200-frame final oracle comparison. Standalone source/safety, harness, normal/observer and actual Ultra audits are separate evidence and report no unresolved P1/P2 finding.
- The corrected ordinary observer batch records 16 PASS processes and exact checkpoints/ordered events. Its cold/warm counter observation is one real grouped `simulation.advance(20)` command (2 seconds) in one outer transaction, not 20 independently published one-step commands. Ordinary Tick observation remains 350+700 one-step commands.
- Counter summaries count emitted `counter:changed` receipts. Owner visits sum distinct Item IDs per command; they are not globally unique owners, internal draft facts or all attempts. Warm priming is a real same-cell relocation that changes revision/sequence/cursor; cold body work can itself prepare a lookup.
- Published `after-before` lookup-counter differences follow the exact published wrapper lineage. Before-endpoint reads can be absent from the published child’s counters. A zero or reduced published delta is not proof of zero before reads, total command work or rollback failure.
- The native supplementary probe contains 18 calls per image: sparse prefix/suffix, 128 facts for one repeated owner, the dense 8,862-fact case and after-only cold/warm variants. It captures query/build differences on both exact endpoint wrappers and verifies Counter payload/count/order. These finite calls are not a latency distribution.
- Native projection-probe facts, endpoint construction and explicit index priming precede its timer and allocation snapshots. Off runs include fact construction and index preparation/maintenance only when they occur inside the measured command. Restore/Config construction and the 350/20 warmup commands are outside measured samples; explicit probe priming is not a measured cold-start cost. Observer request/upstream differences include ending snapshots/diagnostics; a peakBytes difference is a change of session high-water, not an isolated operation peak or RSS. There is no allocation-only, hardware-cache or causal speedup claim.
- The retained fault probe records eight budgets: one observed `bad_alloc` after projection entry and seven successes; the exact allocation site was not identified. This is neither seven OOM reproductions nor exhaustive allocation injection. Placement behavior, source-safety scope and the cold/warm alias cases remain separately reviewed.

The existing native output scenario also compares a mixed fact batch across four
independent before/final readiness combinations, explicit ordered expectations,
retained snapshots, a successful cold-before prefix projection and a cold-final late-row
failure. The two owning-copy lint suppressions are local and explain mutable
metadata isolation. Final native/release, ASan+UBSan, lint, corpus and oracle runs
all use the measured final source; the earlier test-only cut remains distinct.

**Supplementary projection work, not an end-to-end speed claim.** Warm endpoint
rows below observe exact wrapper counters. Population is 9,134 Items; facts and
metadata preparation are outside this finite probe. No lookup is built inside
any of its 18 calls per role. Cold paths retain the original capped/full scans.

| Case | Facts | Explicit scan A → B | B before/final queries | Logical pool requests A → B | Upstream allocations A → B |
| --- | ---: | ---: | ---: | ---: | ---: |
| sparse prefix | 1 | 1 → 0 | 1 / 0 | 114 → 110 | 0 → 0 |
| sparse suffix | 1 | 9,113 → 0 | 1 / 0 | 114 → 110 | 0 → 0 |
| repeated owner | 128 | 9,113 → 0 | 128 / 0 | 116 → 112 | 0 → 0 |
| dense Counters | 8,862 | 9,113 → 0 | 8,862 / 0 | 6,534 → 264 | 2 → 0 |
| after-only, prepared final | 1 | 9,134 → 0 | 0 / 1 | 9,247 → 112 | 1 → 0 |

The ordinary one-step observers include structural churn, index maintenance and
emitted Counter facts: 491,760 legacy, 176,307 at 30 Spaces, 959,250 at 100 and
4,217,571 at 192, with at most three emitted Counter receipts per owner per command.
These receipt counts cover the 700 observed commands after 350 warmup commands. The dense probe
covers a different synthetic receipt shape and does not replace real body costs.
No maintained replacement cache or additional admission pass was introduced.

#### Evidence bindings

- Offline analysis: `analysis.json` SHA `e119333b083b6e89b9dc182fe6ff35c2fa74c4275c8438fe2dc64e639bb8e156`; `analyze.py` SHA `d379e3223c75d2a0cc3cc950933b42b3581111beaf8dbca1bbae58eb40104551` is byte-identical to the preceding placement analyzer with its own-directory path binding.
- Normal receipt: `normal-timing/receipt.json` SHA `961cb51dd1d01051fc34ef605748e6d2cc056a93df91075ac630c0d39a173b23`; actual normal spec SHA `4454fc1da500bfc48bf7cbbcc157a60a6277fa7ec81bdff4b7eb31dc73d9a931`.
- Ultra receipt: `ultra-timing/receipt.json` SHA `334443ee4c00b0b12a60ff3d87a3ec9d377e39b702fbc8d825ebcef26abb2a32`; completed rows 8, fixed separate epochs.
- Harness source review: `harness-review.json` SHA `93d3ff8bbe8262f7b89d5913f71cd4ed09e88fdbedcd5d5472186265f12c0323`; corrected grouped-observer delta review SHA `c411eb5e0f5cf04bf745c7b56337728c495f1acd1629914bc8a6849ff9572c85`.
- Observer receipt: `observers/receipt.json` SHA `6763046445134f5acadde44399ef772ca49d3a250ba1d3637b9fb7c3bd52d4d4`; final native probe data remain `probe-final/control.jsonl` and `probe-final/candidate.jsonl`.
- Paths above are relative to `.out/cpp-quest/endpoint-lookup-20261115/`. Terminal receipts and final frozen-role proofs own the completed run status.
- Independent final raw audits: `actual-normal-observer-review.json` SHA `2b2335972a83e76b93aa62165a63bc9839dd17e224ae02bfe201b7ed6466895e`; `actual-ultra-review.json` SHA `060e0d33a238deab867f5da72c773ec051c1af7e2e772badfe29201d00aa18a6`.
- Frozen source/native/debug/release pairs and all prior baseline anchors remain retained; promotion appends v11 after the exact selective commit, preserving the previous 12 registry events. Future trials compare against measured native `8dbd4f9a…` / source `a40c4ede…`.
- Limits: elapsed samples and observed MAX are not deadline bounds. No hardware cache-hit/counter, Windows, packaged Game, renderer/IPC or fresh TS/Rust performance result is claimed. The 192 and both Ultra cases still exceed the 100 ms challenge.

### Rejected C++ trial: placement membership through Item ID lookup — 2026-11-15

**Rejected; v10 remains current.** The candidate removes a redundant temporary
placement hash set, but does not provide a convincing overall raw-CPU/tail gain.
Whole-call 30-Space P95/P99 and 192-Space P99/MAX improve, as do Conditions Ultra
P99/MAX. Those gains are acknowledged; this is not an all-metrics-must-improve
rule. Original Ultra does not improve, 100-Space P99/MAX worsen, and legacy MAX
worsens. For this bounded change, fewer pool requests do not outweigh that mixed
latency result. No future optimization is credited against present regressions.

Control A is the exact previously accepted **v10** native `3351345229df46eb…`,
source `5d361237…`, reused without rebuilding. Rejected B is native `d4b4eab51e433918…`,
source `4bb001b2…`, full input digest `88e72197…`. Compiler/SDK/header metadata and
effective ThinLTO flags agree. Ratios use newly measured A/B in this experiment,
not the earlier v10 wall-time window. The source and default native/release pair
were restored to exact A after all measurements; the baseline registry retains
its same 12 events and hash `c057ed23…`. Only this performance report is committed.

**One bounded design.** The former first Spawn/Placed fact built a
`(id, Space, UID, position)` set from all final Items. B calls the existing final
snapshot's `find_item(id)`, then compares live UID, Space and cell. It takes that
shortcut only when the already-built table's distinct-ID count equals Item count:
its complete lookup preflight and maintained metadata establish uniqueness.
Raw native duplicate IDs instead keep an any-occurrence full scan. That scan
loads every row even after a match, preserving late malformed-row failure.
No new index, payload mirror, public capability, whole-world validation, threading
or inlining option was added. All other projection sets, reverse processing,
repeated matching placement facts, terminal/lifecycle rules and unfiltered
Move/interaction receipts stay unchanged.

**Method.** Fixed sequential A1/B1/B2/A2 per case: **24 off processes**, no reruns
or discarded outliers. Normal/legacy cases use unchanged kernel `a10f5038…`,
Node v26.13.1 `a56388d5…`, 350 warmup + 700 measured 100 ms steps. Original and
Conditions Ultra each retain their independent frozen input/kernel epochs,
Node v26.13.0, 20 warmup + 100 measured steps. Every A/B within a case uses the
same input/kernel/map/Node bytes. Different cases/cadences/Nodes are never pooled.
Power/thermal/process context is retained; exclusive machine idleness is not
claimed.

The primary boundary is **whole command + UTF-8/JSON decode**, including index
preparation/maintenance, canonical settlement, validation, fact projection and
wire work. Core stops before wire output. Assertions, hashes and observer work
are outside both timers. Ranges below are min–max of two per-run nearest-rank
statistics. Delta compares arithmetic means of those two statistics, including
two observed MAX values; this is not a pooled percentile or worst-case bound.

**Uninstrumented whole-call distributions:**

| Case / role | P50 ms | P95 ms | P99 ms | MAX ms | AVG ms | >100 ms / run |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ultra-64 / A | 244.249–251.444 | 1,064.106–1,098.271 | 2,593.223–2,708.878 | 2,650.425–2,761.877 | 370.116–381.800 | 74/100 |
| ultra-64 / B | 248.068–249.117 | 1,070.581–1,103.843 | 2,668.521–2,716.604 | 2,697.117–2,721.322 | 374.360–381.747 | 74/100 |
| ultra-64-conditions / A | 321.844–325.176 | 1,130.852–1,131.732 | 2,788.079–2,812.200 | 2,815.710–2,848.889 | 448.292–449.048 | 100/100 |
| ultra-64-conditions / B | 323.167–325.229 | 1,131.300–1,148.727 | 2,731.893–2,739.677 | 2,734.812–2,760.385 | 442.069–444.447 | 100/100 |
| gameplay-30 / A | 0.406–0.410 | 2.146–2.175 | 2.715–2.721 | 8.803–9.315 | 0.539–0.551 | 0/700 |
| gameplay-30 / B | 0.407–0.409 | 2.097–2.099 | 2.569–2.621 | 9.005–9.019 | 0.532–0.538 | 0/700 |
| gameplay-100 / A | 1.697–2.375 | 8.243–8.304 | 11.376–11.400 | 73.154–74.885 | 2.762–2.778 | 0/700 |
| gameplay-100 / B | 1.709–2.372 | 8.122–8.159 | 11.776–11.887 | 76.445–89.959 | 2.769–2.792 | 0/700 |
| gameplay-192 / A | 6.673–7.953 | 37.804–38.158 | 61.103–63.285 | 720.757–725.688 | 14.487–14.553 | 4–5/700 |
| gameplay-192 / B | 7.493–7.594 | 37.650–37.942 | 59.747–60.170 | 708.983–713.938 | 14.376–14.459 | 4/700 |
| small-world / A | 3.915–3.916 | 6.897–6.933 | 7.691–7.857 | 9.004–9.194 | 4.222–4.264 | 0/700 |
| small-world / B | 3.843–3.863 | 6.848–6.852 | 7.493–7.736 | 8.210–12.986 | 4.158–4.168 | 0/700 |

**Whole-call changes** (negative is faster):

| Case, whole call | P50 | P95 | P99 | MAX | AVG |
| --- | ---: | ---: | ---: | ---: | ---: |
| ultra-64 | +0.30% | +0.56% | +1.57% | +0.11% | +0.56% |
| ultra-64-conditions | +0.21% | +0.77% | -2.30% | -2.99% | -1.21% |
| gameplay-30 | +0.01% | -2.90% | -4.53% | -0.52% | -1.85% |
| gameplay-100 | +0.23% | -1.61% | +3.90% | +12.41% | +0.38% |
| gameplay-192 | +3.16% | -0.49% | -3.59% | -1.63% | -0.70% |
| small-world | -1.59% | -0.94% | -2.05% | +16.47% | -1.88% |

The 100-Space whole P99 increases **3.90%**, 11.387604 → 11.831688 ms; MAX increases
**12.41%**, 74.019271 → 83.201542 ms in the mean-of-two-MAX comparison. Both B P99
and both B MAX values exceed both A repeats. B2's actual maximum **89.958500 ms**
remains in the data. Legacy B2's actual **12.985541 ms** MAX also remains, versus
A 9.003625–9.193667 ms, giving **+16.47%** in the same MAX-statistic comparison.
No cause is inferred, and overlapping repeat ranges are not declared statistical
noise. Original Ultra has no repeat-separated P95/P99/MAX benefit. Conditions
P99/MAX improvements do separate from A, while its P95 increases 0.77%.

**Uninstrumented core distributions:**

| Case / role | P50 ms | P95 ms | P99 ms | MAX ms | AVG ms | >100 ms / run |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ultra-64 / A | 144.620–152.723 | 883.217–908.641 | 2,531.838–2,647.587 | 2,585.858–2,700.237 | 283.531–293.093 | 65/100 |
| ultra-64 / B | 144.809–155.295 | 879.821–911.091 | 2,613.055–2,657.462 | 2,633.333–2,660.841 | 286.032–292.832 | 65/100 |
| ultra-64-conditions / A | 226.063–226.800 | 939.449–941.536 | 2,719.909–2,730.157 | 2,734.477–2,783.563 | 359.908–360.152 | 90/100 |
| ultra-64-conditions / B | 222.614–229.379 | 937.837–955.072 | 2,661.385–2,664.376 | 2,666.255–2,694.577 | 353.865–355.452 | 90/100 |
| gameplay-30 / A | 0.273–0.281 | 0.874–0.882 | 1.149–1.160 | 7.083–7.592 | 0.361–0.371 | 0/700 |
| gameplay-30 / B | 0.271–0.273 | 0.800–0.808 | 1.100–1.367 | 7.270–7.287 | 0.357–0.358 | 0/700 |
| gameplay-100 / A | 1.325–1.333 | 3.453–3.503 | 8.414–8.604 | 66.453–68.483 | 1.850–1.862 | 0/700 |
| gameplay-100 / B | 1.327–1.331 | 3.138–3.187 | 8.655–8.796 | 69.689–82.653 | 1.853–1.877 | 0/700 |
| gameplay-192 / A | 5.839–5.849 | 17.985–18.416 | 50.058–51.778 | 694.080–699.129 | 10.425–10.494 | 4/700 |
| gameplay-192 / B | 5.728–5.785 | 17.243–18.065 | 48.848–48.985 | 683.241–688.508 | 10.289–10.366 | 4/700 |
| small-world / A | 3.045–3.045 | 5.721–5.839 | 6.367–6.466 | 8.101–8.183 | 3.385–3.416 | 0/700 |
| small-world / B | 2.967–2.972 | 5.687–5.709 | 6.254–6.305 | 6.889–10.001 | 3.318–3.332 | 0/700 |

**Separate allocation/operation observers.** Each normal case has A/B aggregate
continuations with 350/700 steps and identical measured ordered-event digests,
full final checkpoints and event counts; final checkpoints also match the normal
oracle. Inputs contain Move and Replace programs. Actual counts include, for
30/100/192 Spaces respectively, 4,200/14,000/80,640 Moves,
1,230/4,004/12,556 spawned and the same counts of removed Items, plus
2,160/7,200/41,472 Placed facts. These are facts, not a per-outcome attempt census.

| Normal case | A logical requests | B logical requests | B−A requested bytes | B−A upstream calls |
| --- | ---: | ---: | ---: | ---: |
| small-world | 11,523,982 | 10,016,882 | -96,415,200 | -700 |
| gameplay-30 | 493,272 | 436,424 | -3,638,272 | -22 |
| gameplay-100 | 1,920,204 | 1,719,234 | -12,861,200 | -22 |
| gameplay-192 | 8,116,126 | 7,432,850 | -43,729,312 | -22 |

These are Runtime-pool cumulative counter deltas, including ending snapshot and
diagnostic observation, not projection-only allocations, copied bytes or live
RAM. `upstream` counts allocator calls, not OS page commitments. The stored
`peakBytes` delta is a change of session high-water mark, not an absolute local
operation peak; no native/process memory-peak or hardware cache-hit gain is claimed.

| Normal case | A projection ms | B projection ms | A explicit scan visits | B explicit scan visits | Added lookup queries |
| --- | ---: | ---: | ---: | ---: | ---: |
| small-world | 132.281 | 80.786 | 3,550,800 | 2,044,400 | +103,400 |
| gameplay-30 | 15.960 | 14.506 | 873,770 | 816,944 | +3,396 |
| gameplay-100 | 95.560 | 84.956 | 3,125,934 | 2,924,986 | +11,224 |
| gameplay-192 | 429.988 | 401.562 | 10,721,122 | 10,037,868 | +54,058 |

Projection still has 700 aggregate calls per case. Its explicit population scan
visits decrease, and ID lookup queries increase. These inclusive clocks overlap
other operation clocks and perturb execution; they are not substituted for the
off latency table. Normal Tick lookup builds are zero in both roles. A cold
projection can still build the existing index, so lower projection scan counters
do not prove eliminated cold work or a proportional total speedup.

A separate one-command placement observer covers cold lookup metadata after
restore and metadata warmed by one same-cell relocation. The measured operation
is another real same-cell `studio.relocateItem`, with exactly one Placed fact and
unchanged Item population. Cold index build occurs in its body before projection;
the whole command includes it. Warm setup changes revision/sequence/cursor, so
cold↔warm is not an isolated index-build comparison. A/B equality is checked
within each variant. There is one observation per variant, not a latency
distribution or a cold CPU-cache claim. Before/ending snapshots and diagnostics
are outside its timer but prewarm payload/output storage. An initial cheat-Spawn
observer was rejected because that operation emits no Spawn fact; no off timing
had started, and the failed diagnostic remains archived.

**Proof and closure.** Candidate native/release and ASan+UBSan each pass all 11
owning phases; C++ lint passes. The 328-operation/89-trace corpus and 22 independent
admissions match TS. Candidate B separately matches all 4,200 original full oracle
frames, including ordered replies, snapshots and negative zero; exact v10 control
reuses its already-bound full-frame proof. Timed normal work/final checkpoints and
all 120 Ultra step sequences/event counts plus final checkpoints/event digests
match within each epoch. All source/artifact fences remain exact throughout.

The temporary owning output extension proves cold/warm endpoint tuples, later
same-ID occurrences with different UID/Space/cell, repeated final facts, Move
eligibility, transient suppression, retained state/metadata and a matching prefix
followed by an incomplete native row. A separate ASan+UBSan Runtime budget probe
records **12 bad_alloc failures inside projection and one successful event-only
commit**, with unchanged payload/RNG and no failed sequence/event publication.
Retained metadata survives; logical and upstream allocations balance at retirement.
It does not locate every failing allocation or prove exhaustive injection.

Standalone source/necessity, harness, raw arithmetic and observer reviews retain
their exact scope. Initial WIP build/probe/observer setup failures are archived;
final gates completed before all 24 off timing processes. No new Windows,
packaged application, renderer/IPC, TS/Rust performance or hardware-counter run
is claimed. After rejection, all 196 compiled local source rows and the default
native/release outputs match frozen v10 exactly; no candidate production or test
code remains in the tracked tree.

Evidence lives under `.out/cpp-quest/placement-lookup-20261115/`: `analysis.json`,
`normal-timing/receipt.json`, `ultra-timing/receipt.json`, `observers/receipt.json`,
`candidate/proof.json`, source/safety/harness/result reviews and `decision.json`.
The rejected source, diff and native/debug pairs remain frozen for inspection.
Existing initial, numeric and v10 baseline anchors are unchanged.

### Accepted C++ optimization: bounded COW ownership directories — 2026-11-15

**Accepted v10:** native `3351345229df46eb…`, source `5d36123797cfd280…`.
This targets the sampled snapshot/root/page cost. The original direct page-pointer
read path remains intact. Roots up to 32 pages own their pages directly; after
promotion, roots retain 32-page ownership branches and borrow the same direct
read index. A large-root fork still copies that index, but retains/releases
branches instead of touching every value-page reference. Only a written branch
and value page detach. Small arrays retain the original ownership path.

The first branch pointer is inline in root metadata. Promotion transfers ownership
edges rather than incrementing them again. A shared branch must detach before a
page's reference count is inspected, including `prepare_write` for owning handles.
Both internal indexes are updated together after allocation succeeds. Failed
append can leave a valid promoted 32-page representation with unchanged logical
size and values. Last-page retirement restores empty direct ownership. The owning
README records these invariants; canonical order, RNG, IDs, rollback, validation,
value-page size and public contracts stay unchanged.

**Rejected first design.** An always-branched directory removed root scans but
added a pointer hop to every read and branch allocation to small arrays. Its own
24-process comparison improved Ultra but regressed realistic core medians by
8.8–12.7%, with P99/MAX regressions. That measured design was rejected, not promoted.
Its source, binaries and raw observations remain under `candidate/`,
`normal-timing/`, `ultra-timing/` and `analysis-candidate1.json` in
`.out/cpp-quest/cow-20261115/`. The tables here use only candidate2.

**Condition stress sibling.** `ultra-64-conditions` adds four independent 100 ms
Available gates per Item, each with an empty Sequence. Full and short-circuit
AND/OR groups use Counter Rules, nested groups, full-Board Range and adjacent Any
Pattern. True and false gates do not gate the original movement, interaction,
production or lifecycle programs. The 60-step witness retains the same event
census as original Ultra and `Items + active material Jobs = 15,744` throughout.
This exercises those Condition paths, not every possible Condition feature.

The original Ultra input `7a3fc8dd…` remains byte-identical to the historical
profiler preparation below. Its frozen kernel is `9eb55ed6…`. The new sibling has
input `261282bb…` / kernel `c1e9d37b…`; it is a separate comparison epoch. The kernel
source did not change; schema admission of the optional flag changes the new
bundle. Default preparation still selects original Ultra. Select the sibling with
`mise exec -- argc cpp-profile-prepare --scenario ultra-64-conditions [addon]`.

**Method and identity.** Fresh same-root ThinLTO control A `8281ab468038d46c…`
has pre-COW source `539d2ec2…`; measured B is the accepted image above. Effective
flags, compiler, SDK and external header rows agree. The historical v9 image
`3c92ee4c…` and its one-run profile are preserved; gains below use the fresh matched
A/B window, not subtraction of historical wall times. No compiler default changes.

Each of six cases runs a fixed sequential **A1/B1/B2/A2**, 24 fresh processes total,
without discarded outliers. Each Ultra process uses 20 warmup + 100 measured
100 ms simulation steps, Node v26.13.0; original and sibling keep identical
input/kernel/map bytes between their own A/B roles. Normal and legacy controls
use their unchanged kernel `a10f5038…`, Node v26.13.1 `a56388d5…`, 350 warmup +
700 measured steps per process. Different cases, Nodes and cadences are never
pooled. The existing normal workload remains as documented in earlier sections.

`core` measures `Engine::command`, including settlement, validation and fact
projection, before wire output. `whole` includes native command, wire output and
Node UTF-8/JSON decode. Assertions, hashes and event census are outside both.
Tables give min–max of **two per-run statistics**, with nearest-rank percentiles.
Delta compares the arithmetic means of those two statistics, including two MAX
observations; it is not a pooled percentile or guaranteed worst-case bound.

**Uninstrumented core distributions:**

| Case / role | P50 ms | P95 ms | P99 ms | MAX ms | AVG ms | >100 ms / run |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ultra-64 / A | 216.382–228.364 | 1,281.237–1,347.549 | 3,072.719–3,253.697 | 3,177.297–3,288.514 | 413.737–432.281 | 74/100 |
| ultra-64 / B | 138.806–140.328 | 844.622–849.399 | 2,412.486–2,412.797 | 2,423.811–2,436.095 | 270.120–270.955 | 65/100 |
| ultra-64-conditions / A | 288.391–309.406 | 1,316.010–1,412.862 | 3,332.562–3,583.328 | 3,336.471–3,614.415 | 480.595–513.114 | 90/100 |
| ultra-64-conditions / B | 225.565–229.607 | 935.212–940.532 | 2,658.559–2,669.737 | 2,667.388–2,671.114 | 355.197–356.167 | 90/100 |
| gameplay-30 / A | 0.275–0.285 | 0.888–0.902 | 1.190–1.306 | 7.561–7.817 | 0.364–0.370 | 0/700 |
| gameplay-30 / B | 0.283–0.284 | 0.885–0.899 | 1.174–1.213 | 7.535–7.537 | 0.369–0.370 | 0/700 |
| gameplay-100 / A | 1.306–1.324 | 4.054–4.097 | 8.850–9.436 | 71.329–71.921 | 1.849–1.879 | 0/700 |
| gameplay-100 / B | 1.303–1.303 | 3.502–3.536 | 8.848–8.952 | 68.469–68.826 | 1.789–1.798 | 0/700 |
| gameplay-192 / A | 5.758–5.768 | 28.967–29.445 | 54.435–55.966 | 737.838–744.758 | 11.225–11.281 | 4/700 |
| gameplay-192 / B | 5.676–5.871 | 18.281–18.610 | 49.850–51.294 | 666.031–673.064 | 10.151–10.326 | 4/700 |
| small-world / A | 3.133–3.167 | 5.790–5.828 | 6.254–6.413 | 6.828–7.274 | 3.462–3.465 | 0/700 |
| small-world / B | 3.103–3.112 | 5.811–5.876 | 6.439–6.509 | 6.679–6.806 | 3.438–3.442 | 0/700 |

**Uninstrumented complete call distributions:**

| Case / role | P50 ms | P95 ms | P99 ms | MAX ms | AVG ms | >100 ms / run |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ultra-64 / A | 314.607–323.908 | 1,458.767–1,531.142 | 3,135.431–3,307.593 | 3,230.176–3,351.388 | 498.408–519.594 | 74/100 |
| ultra-64 / B | 232.919–233.142 | 1,029.957–1,030.649 | 2,464.810–2,465.668 | 2,485.166–2,500.167 | 354.939–355.524 | 74/100 |
| ultra-64-conditions / A | 388.055–404.661 | 1,495.439–1,602.431 | 3,398.303–3,650.786 | 3,403.630–3,679.682 | 564.565–601.347 | 100/100 |
| ultra-64-conditions / B | 325.351–331.603 | 1,132.422–1,135.895 | 2,733.046–2,737.346 | 2,735.220–2,745.456 | 444.515–444.847 | 100/100 |
| gameplay-30 / A | 0.410–0.413 | 2.175–2.195 | 2.677–2.737 | 9.401–9.805 | 0.541–0.556 | 0/700 |
| gameplay-30 / B | 0.406–0.413 | 2.194–2.212 | 2.736–3.112 | 9.299–9.393 | 0.552–0.556 | 0/700 |
| gameplay-100 / A | 1.617–1.617 | 8.987–9.057 | 12.034–12.629 | 77.769–78.407 | 2.764–2.797 | 0/700 |
| gameplay-100 / B | 1.633–2.201 | 8.283–8.555 | 11.836–12.116 | 74.787–75.106 | 2.683–2.698 | 0/700 |
| gameplay-192 / A | 5.987–7.026 | 48.952–49.056 | 66.254–67.517 | 763.810–770.804 | 15.268–15.336 | 5/700 |
| gameplay-192 / B | 6.102–6.634 | 38.466–38.640 | 61.073–62.703 | 689.223–698.647 | 14.207–14.355 | 4–5/700 |
| small-world / A | 4.089–4.095 | 6.874–7.025 | 7.736–7.767 | 8.875–9.269 | 4.326–4.332 | 0/700 |
| small-world / B | 4.026–4.072 | 6.907–6.943 | 7.630–7.851 | 8.244–8.298 | 4.300–4.306 | 0/700 |

**Changes against the matched control** (negative is faster):

| Case / boundary | P50 | P95 | P99 | MAX | AVG |
| --- | ---: | ---: | ---: | ---: | ---: |
| ultra-64 / core | -37.24% | -35.56% | -23.73% | -24.84% | -36.04% |
| ultra-64 / whole | -27.01% | -31.08% | -23.48% | -24.25% | -30.21% |
| ultra-64-conditions / core | -23.86% | -31.26% | -22.96% | -23.20% | -28.41% |
| ultra-64-conditions / whole | -17.13% | -26.78% | -22.40% | -22.63% | -23.72% |
| gameplay-30 / core | +1.30% | -0.36% | -4.34% | -2.00% | +0.74% |
| gameplay-30 / whole | -0.45% | +0.81% | +8.03% | -2.68% | +0.95% |
| gameplay-100 / core | -0.92% | -13.65% | -2.66% | -4.16% | -3.79% |
| gameplay-100 / whole | +18.57% | -6.68% | -2.89% | -4.02% | -3.25% |
| gameplay-192 / core | +0.18% | -36.84% | -8.38% | -9.68% | -9.02% |
| gameplay-192 / whole | -2.13% | -21.33% | -7.47% | -9.56% | -6.67% |
| small-world / core | -1.35% | +0.60% | +2.22% | -4.37% | -0.68% |
| small-world / whole | -1.05% | -0.36% | -0.15% | -8.82% | -0.60% |

Both Ultra cases improve P95/P99/MAX on both boundaries; every B observation of
those per-run statistics is below both A repeats. Original Ultra core P95 is now
844.622–849.399 ms, with MAX 2,423.811–2,436.095 ms: still far above the 100 ms
challenge. Conditions does not reduce its count of >100 ms calls. Realistic
192-Space core P95 improves 36.84%, while four measured core ticks per run still
exceed 100 ms. Neither result is a deadline guarantee.

**Accepted regressions remain visible.** Whole-call P99 at 30 Spaces increases
8.03%, **2.706646 → 2.923958 ms** (+0.217312 ms); whole-call P50 at 100 Spaces
increases 18.57%, **1.616667 → 1.916813 ms** (+0.300146 ms). Both exceed the control
repeat span. No cause is inferred from these distributions. Core medians at
30/192 Spaces increase 1.30%/0.18%; legacy core P95/P99 increase 0.60%/2.22%.
The targeted tail gains are accepted with these costs; future work starts here,
without credit for an assumed future fix. Whole-call P95/P99/MAX at 192 Spaces
improve, and MAX improves for every normal/legacy control in this window.

**Condition activity and allocator traffic.** Separate aggregate continuations
match their off run's complete final checkpoint, ordered-event digest and all
120 step sequences/event counts. Original Ultra records **2,130,857 Condition
calls**, the sibling **8,173,345**: **6,042,488 additional calls**. Inclusive Condition
clocks are 4,648/9,781 ms; query calls are 2,854,273/7,386,139. These operation
clocks perturb execution and overlap. They prove live Condition pressure, not a
standalone evaluator speedup; this change does not optimize Condition evaluation.

Off-run PMR counters, measured interval only, A1/B1:

| Case / role | Logical requests | Cumulative requested bytes | Upstream calls | Upstream allocated bytes | Session upstream peak bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Ultra / A | 112,048,470 | 105,503,214,664 | 4,891 | 3,812,640,480 | 158,863,352 |
| Ultra / B | 120,588,585 | 107,530,544,472 | 4,889 | 3,812,511,408 | 158,952,976 |
| Conditions / A | 85,949,880 | 105,145,111,504 | 131,225 | 6,539,298,008 | 166,841,136 |
| Conditions / B | 94,493,092 | 107,199,167,680 | 131,223 | 6,539,218,600 | 166,972,232 |

Original Ultra logical requests increase 7.62% and requested bytes 1.92%; the
speedup comes with extra branch/index management rather than fewer logical
allocations. Avoided page-reference scans follow directly from ownership, but no
hardware cache-hit or measured memory-bandwidth gain is claimed. Runtime pool
upstream peaks remain about 159/167 MB. Whole Node RSS endpoints are 1.125/1.174 GB
for original A/B and 1.258/1.099 GB for sibling A/B; these include the JS harness
and JSON work, are not peaks, and do not measure native-engine-only memory.

**Current residual bottlenecks.** A separate candidate2 Time Profiler continuation,
with operation clocks off, matches the original Ultra off run's final checkpoint,
ordered-event digest and all step event counts/sequences. Its 29,769 measured
native-command samples attribute **30.42%** inclusively to COW/root/page/branch
management, **29.48%** to Item lifecycle, **21.59%** to Job start/completion,
**14.77%** to Condition/Range/Pattern, **14.47%** to movement/path/query,
**5.72%** to wire output and **0.94%** to full validation. Shares overlap. They
describe this image; comparison with the historical v9 sample shares is not a
matched performance experiment.

The four lifecycle peaks remain measured indexes 9/39/69/99 (steps30/60/90/120),
with Item lifecycle on **83.31–85.38%** of their command stacks. COW management is
43.50–46.01% inside those overlapping peaks. Repeated individual Item/Job scans
and stable suffix movement remain the next measured targets, not an implemented
change here. Their source paths are described in the preserved profiler section.

Matched LLVM/dSYM resolution submits 3,208 offsets; 14 first functions remain
unresolved, and 200/29,769 native leaf samples (**0.672%**) are unresolved. Filtering
uses target PID, native UUID `91967773-3AE7-3677-9229-31CE60D2B2F4`, measured wall
windows and native command stack; zero command samples fall outside those windows.
Grouping matches function names, not parameter type names. The updated analyzer
adds branch ownership functions; old evidence is unchanged. No new hardware
counter recording or cache-hit percentage is claimed.

**Correctness and evidence.** Actual native/release and ASan+UBSan each pass all
11 owning phases; C++ lint passes. The TS/C++ corpus passes 328 operations,
89 traces and 22 independent admissions. Both fresh A and B separately match
all 4,200 original oracle frames, including ordered replies, full snapshots and
negative zero. Every timed normal run matches the stored final checkpoint/work
oracle; all Ultra A/B runs match within their own epoch on final checkpoint,
ordered events and 120 per-step sequences/counts. Original Ultra also matches
its historical final checkpoint and event digest. These are separate evidence
boundaries, not a new TS/Rust performance comparison.

The owning memory scenario now covers branch boundaries, retained small/large
parents, `prepare_write` aliases, shrink/regrow, empty reuse and complete release.
A temporary ASan+UBSan budget probe observes **27 upstream allocation failures**
across shared write, 32→33 promotion and 64→65 branch append, plus hidden-tail
pointee release. Logical sizes/values and parents survive, and memory retires.
A warmed pool may satisfy logical allocations without going upstream: this is
not exhaustive failure injection at every logical allocation site.

Typecheck, dependency check (4,233 modules / 25,163 edges), scoped TypeScript lint,
formatting and shell syntax pass; the one cohesive preset guard warning was
reviewed and retained. Standalone source/safety, Conditions-source, harness and
all-raw arithmetic reviews have no open P1/P2. The arithmetic review independently
checks **12,000 core/whole pairs** and all 24 distributions. No Windows, packaged
application, renderer/IPC or TS/Rust performance run is claimed.

Raw timings, frozen source/native/release/debug pairs, rejected candidate, failure
probes and review receipts live under `.out/cpp-quest/cow-20261115/`; key owners are
`analysis-candidate2.json`, `actual-results-review.json`, `candidate2/proof.json`,
`normal-timing-candidate2/receipt.json`, `ultra-timing-candidate2/receipt.json` and
`observer-proof.json`. Aggregate runs are
`.out/engine-cpp/profile/2026-11-15T20-55-31Z-ultra-64-aggregate/` and
`2026-11-15T20-56-29Z-ultra-64-conditions-aggregate/`; sampling and attribution are
`2026-11-15T21-00-46Z-ultra-64-time/`. The v10 registry event retains the previous
11 events and original comparison anchors. The default native output is the
measured B image, not a separately relinked unmeasured image.

### Ultra64 profiler: measured bottlenecks — 2026-11-15

This is a profiler workload on the accepted **v9** image `3c92ee4c297fa453…`,
not a new engine optimization or rolling-baseline promotion. No C++ engine source
changed. Normal `gameplay-30/100/192` and legacy inputs remain regression controls
for subsequent changes; this slice does not rerun TS/Rust performance or claim
fresh normal-case latency improvements.

**Workload.** 64 global 17×17 Boards, 246 initial Items each: **15,744 Items,
85.12% fill, every Item active**. Each Board has 115 A, 115 B and 16 resource C.
All roles run 100 ms Counters, 200 ms wandering, 300 ms targeted Move, 400 ms
Counter/Range/Any/typed Pattern gates and a 3 s spawn/remove-or-Replace lifecycle.
A supplies Apply; all roles supply Receive. A/B attempt Jobs every 500 ms:
99% free 700 ms work, 1% real material 100 ms work consuming and restoring C.
C has its own active behavior but no Job. Full-Board Range counts and synchronized
periods intentionally amplify pressure. Every initialized Board runs each step,
sequentially, without bucketing, threads or speculation. Resets, navigation,
renderer/audio and owned Inventory growth are outside this bounded workload.
Rare Time/Atmosphere rolls are authored but not separately counted as witnessed
outcomes.

The 60-step witness snapshots every committed step. Its first tick records exactly
15,744 hit-Counter updates, before any other hit-producing program can run.
Every witness checkpoint preserves `Items + active material Jobs = 15,744`.
Actual population varies **15,576–15,744**, with **238–246 Items per Board** while
material is paid; 85.12% is the initial target, not a false constant occupancy.
The separate 100-measured-step run records **1,014,383 Moves, 334,653 Apply and
549,533 Receive interactions, 104,457 Job completions, 1,427 material consumptions,
63,125 spawned and 63,124 removed Items**. Replace also emits removal/spawn facts;
these are observed event counts, not independent counts of authored attempts.
The workload remains live through repeated renewals and ends at 15,744 Items.

**Uninstrumented latency.** Apple M3 Max, macOS arm64, Node **v26.13.0**;
20 warmup + 100 measured 100 ms simulation steps. These 100 observations cover
10 simulated seconds after 2 seconds of warmup, not the ordinary 350/700 cadence.
Nearest-rank percentiles belong to this one run; MAX is an observation.

| Boundary, ms | P50 | P95 | P99 | MAX | AVG | >100 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Native `coreMs` | 220.784 | 1,289.341 | 3,166.768 | 3,172.533 | 416.187 | 74/100 |
| Command + UTF-8/JSON decode | 317.979 | 1,479.373 | 3,223.422 | 3,226.043 | 501.691 | 74/100 |

`coreMs` surrounds `Engine::command`, including settlement/validation and committed
fact projection, before reply serialization. The second timer also includes the
addon boundary, wire output and Node decoding. Schema assertions, event census,
hashing and witness snapshots are outside both timers. This is neither an IPC nor
a renderer frame measurement. Replies total **2,056,073,329 bytes** over the 100
measured calls. Whole minus core averages **85.504 ms per call**; it is not all
native serialization time.

**Native CPU attribution.** Time Profiler, with engine operation clocks **off**,
retains **42,826 measured command samples** (42,826,000,000 sample-weight units).
Filtering requires the target PID, matched native UUID, measured wall windows and
native command stack. No command samples fall outside the recorded windows.
Inclusive shares below overlap: they cannot be summed or treated as promised
speedups. COW management includes root/page allocation, reference management,
detachment and release, including callees; it does not measure copied bytes.

| Observed stack path | Inclusive share of measured native command samples |
| --- | ---: |
| PagedArray COW/root/page management | **45.88%** |
| `force_remove_item` / `remove_item` paths | **22.61%** |
| Movement/path/query functions | **18.63%** |
| Job start/completion functions | **16.82%** |
| Condition evaluation including Range/Pattern | **10.22%** |
| Range matching, within the preceding row | 7.79% |
| Pattern matching, within the preceding row | 2.07% |
| Native wire serialization | 3.89% |
| Committed fact projection | 1.58% |
| Full runtime validation | 0.61% |
| Board-population preparation | 0.52% |

The nearest known native owner of leaf work is the Counter PagedArray root copy
constructor for **10.50%** of command samples; Counter page release adds **6.73%**
and Counter root release **3.60%** in this exclusive nearest-owner attribution.
The source owner is `engine-cpp/src/runtime_memory/service/paged_array.hpp`:
root detachment copies the page-pointer directory and retains its pages; writes
may then detach one page. These are directly sampled management costs, not an
inferred cache-miss rate.

The four worst core ticks are simulation steps **30, 60, 90 and 120**
(measured indexes **9, 39, 69, 99**), **3,038.565–3,172.533 ms**.
Each retires roughly 15 thousand Items and aborts about 14 thousand Jobs;
`force_remove_item`/`remove_item` occupy **76.2–77.8%** of their native command
samples. `space/service/remove_item.cpp` searches and revisits canonical Items;
`RuntimeState::retire_item` stably erases a handle suffix. `force_remove_item.cpp`
also scans Jobs and erases the owner's work. These source paths explain the
sampled scans and page operations without claiming which loop alone owns all
retirement cost. This is individual retirement under a synchronized lifecycle,
not the rare whole-Space reset optimized by v9.

The next seven heavy ticks finish roughly **14,400–14,600 Jobs** each and cost
**892–1,331 ms**. `game_tick/service/advance_runtime.cpp` looks up due Jobs in the
live array; `production_job/service/complete_job.cpp` forks, finds and stably
erases each completed Job. This is a separate measured target from Pattern or
validation tuning. Normal gameplay has far fewer and much longer Jobs, so a
change to these paths must still pass the realistic controls.

A separate aggregate-clock continuation has the **same ordered-event digest and
complete final checkpoint** as the off and Time Profiler continuations, including
sequence, identity cursor, state and RNG. Its measured deltas include 2,130,857
Condition calls / 4,426 ms, 2,854,273 query calls / 4,255 ms, 1,196,069 Move calls /
8,068 ms, and 104,457 Job completions / 4,956 ms. These clocks include descendants,
perturb execution and are not substituted for the uninstrumented latency table.
The serialization enum has no clock hook; its zero aggregate value does not mean
zero cost. Native sampling and the whole-call boundary cover that gap.

The measured aggregate interval records **112,048,470 pool allocation requests**,
against **4,891 upstream allocation calls**. Cumulative requested bytes are
105,503,214,664; this is allocator traffic, not resident RAM, memory bandwidth or
copied-byte volume. The runtime pool's upstream live bytes end at 82,439,128 with
a session peak of 158,863,352. The off benchmark Node process ends at 1,148,289,024
RSS bytes, including its JS harness, heap and JSON work; that endpoint is neither
a process peak nor a native-engine-only footprint.

**Hardware observation.** The separate CPU Counters continuation also matches
all ordered events and the complete final checkpoint. The installed template
selects `bottleneck bottlenecks EL0`, not the L1D miss-sampling mode. Its exported
`MetricTable` supplies cycles and four instruction-bandwidth fractions. Selecting
the main thread and intervals fully contained in measured **command + JSON decode**
windows yields 78,497 complete interval groups; 77,598 are on P cores. Cycle-weighted
P-core fractions are **Useful 43.94%, Instruction Processing Bottleneck 43.69%,
Instruction Delivery Bottleneck 6.63%, Discarded Bottleneck 5.74%**. The four fractions
sum to one per interval. They describe sustainable instruction bandwidth, not
wall-time percentages or the native function shares above. These windows include
wire output and JS decode, so this is not isolated native-core attribution.
Processing pressure can involve memory delays and instruction dependencies; this
mode does **not** supply a load-access/miss denominator for a cache-hit percentage.
The retained raw/symbolicated CPU Counters recording is about 2.1 GB per trace;
it is deliberately an optional deep-profile mode, not a normal optimization gate.
Its exports and `counter-attribution.json` live in
`.out/engine-cpp/profile/2026-11-15T19-08-29Z-ultra-64-counters/`.

**Evidence and limits.** Input `7a3fc8dd…`, frozen kernel `9eb55ed6…`, native UUID
`39C396CB-DC27-3F6B-86ED-B0EA32FCA30B`. Apple's DWARF reader warns during capture;
public `argc cpp-symbolize` resolves module-relative addresses with the matched
LLVM/dSYM pair. 3,016 submitted addresses include 12 unresolved first functions;
170/42,826 measured leaf samples (**0.397%**) remain unresolved. Known caller
attribution remains available for the main findings; this is not complete source
resolution. Hardware cache-hit rates are not inferred from these CPU samples.

The latest reproducible preparation is
`.out/engine-cpp/benchmark/2026-11-15T19-07-18.366Z/`; its config, checkpoint,
kernel/map and native/debug bytes equal the measured 18:57 preparation exactly.
Use `mise exec -- argc cpp-profile --mode timing|witness|aggregate|time|counters
--steps 100 <run>` with one mode at a time. Input/kernel/map/native hashes are
checked against the preparation manifest before launch; current commands also
pin Node, Argc, exact command arguments and power context. Off timing is
`.out/engine-cpp/profile/2026-11-15T18-57-35Z-ultra-64-timing/`, native sampling
`18-58-58Z-ultra-64-time/`, aggregate clocks `19-02-25Z-ultra-64-aggregate/`, and
the 60-step witness `18-55-21Z-ultra-64-witness/` under the same profile root.
`.out/cpp-quest/ultra-profile-design/summary.json` binds raw arithmetic, activity,
population and cross-observer equality; `final-freeze-proof.json` binds the later
preflight/provenance-only improvements to the measured bytes.

Fresh `argc typecheck`, the engine runner TypeScript admission, dependency check
(4,232 modules / 25,160 edges), scoped lint, formatting and shell syntax passed.
Lint retains five reviewed warnings: normal benchmark phase/boundary assertions
are independent guards, the old producer population guard is cohesive, and the
Ultra guard validates one exact preset. The new profiler's population census was
extracted as one coherent operation; no old flow was split just to lower a score.
The tampered-input CLI probe is rejected before native launch and was removed.
Standalone generator/docs and harness/source/latency/XML reviews have no open
P1/P2; their exact coverage, source hashes and the 0.397% symbol limit remain in
`.out/cpp-quest/ultra-profile-design/`. No new C++ build/corpus pass, Windows run or
three-engine parity/timing run is claimed for this tooling-only slice.

The next optimization priority is **state snapshot/COW management and repeated
Item/Job retirement scans and suffix movement**, with movement/query work next.
Pattern and full validation are lower priorities in this profile. No implementation
of those optimizations is part of this profiling change.

### Accepted C++ optimization: Stable bulk retirement for one Space reset — 2026-11-15

The bounded change replaces only reset_space's repeated Item retirement loop.
It reuses the existing discarded-ID set, preserving raw/native alias semantics;
one storage operation retires selected physical slots in canonical order and
stably compacts surviving 8-byte handles with one read/write pass and tail trim.
The common private slot helper retains counter/schedule release, lookup removal,
occupancy maintenance, generation saturation and LIFO free-slot policy. Individual
removal retains its canonical suffix erase. Terminal snapshots are captured first.
No Job/Space array erasure, Inventory destruction algorithm, canonical iteration
order, population framework, Range index, threading or inlining option changes.

The five production files change +38/-7 lines;
one existing native retirement scenario adds +61/-1 lines.
That proof closes the specific batch gap: interleaved survivors and cross-Space
raw aliases, warmed lookup/membership/occupancy, retained Counter/schedule ranges,
stale generations and exact subsequent physical reuse agree with serial removal.
Other reset, changed active geometry, paid Jobs, owned-room destruction,
evacuation, retained results and late rollback proofs remain in their owners.
No new permanent fixture framework or native test file was introduced.

Standalone source and independent harness reviews passed. Actual release and
sanitizer ran all 11 owning phases; native/lint and the 328-operation corpus
(89 traces, 22 admission cases) passed. Each frozen A/B image separately matches
all 4,200 original oracle frames. Setup/output-lock failures were archived; final
source-bound gates passed before timing, without changing source to bypass them.

Fresh same-root Thin A `8891caa2…` has accepted v8 source `ce6bdd0e…`;
B `3c92ee4c…` has source `b02dab32…`, full input digest `19e22946…`.
External compiler/SDK/Node-header rows and effective flags agree. Timing Node is
v26.13.1 `a56388d5…`; original normal kernel `a10f5038…` is unchanged.
Ratios use this matched A, not the older v8 image's separate timing window.
Percentage changes compare means of the two per-run statistics, including MAX;
the actual extrema stay visible separately and samples are never pooled.

Six synthetic reset cases cover 30/192 Spaces, 9/289 target Items at the beginning
of canonical order, plus 289-Item tail controls. Other Boards contain 196 Items
on 17x17 cells. N=5,693/5,973 or 37,445/37,725; M=9/289 includes one scheduled
marker per Board. All Items have a Counter; only markers have a 100 ms Interval
with a center Any Pattern and empty outcome. One untimed advance prepares lookup,
membership and every occupancy plane. These are isolated Item-heavy resets with
no Jobs or owned Inventories; the semantic corpus covers those lifecycle edges.

Every observation constructs from the **same restore bytes** before priming.
Reusing a reset world would append its fresh Items at the end and silently turn
the next prefix sample into a tail case. Exact prefix/tail position is checked
from actual checkpoint order. Constructor, prime, pre-reset snapshots/diagnostics,
all assertions and full checkpoint/reply hashing stay outside the reset timer;
their costs remain in raw output. Snapshot/diagnostic calls prewarm the output
buffer identically. This is a prepared reset, not cold startup or a full Game frame.

One A/B/B/A per case runs 20 warmup and **100 measured reset observations** in each
fresh process. The timer covers native studio.resetSpace plus UTF-8/JSON reply
decode, including COW, ranges/index/free-list work, recreation, validation,
publication and output. Every observation checks the frozen A oracle, all removed
snapshots/events, complete survivor/newborn order and payloads, +2*M issued IDs,
sequence, RNG and final checkpoint. These percentiles have only 100 observations
per run; P99/MAX are sample statistics, not deadline guarantees. Ranges never pool
percentiles:

| Case / role | P50 ms | P95 ms | P99 ms | MAX ms | >100 ms /run | AVG ms (secondary) |
|---|---:|---:|---:|---:|---:|---:|
| reset-30-9-prefix / A | 0.673–0.686 | 0.748–0.783 | 0.781–0.881 | 0.826–0.883 | 0 | 0.680–0.697 |
| reset-30-9-prefix / B | 0.559–0.618 | 0.630–0.684 | 0.662–0.739 | 0.667–0.794 | 0 | 0.567–0.621 |
| reset-30-289-prefix / A | 3.511–3.518 | 3.692–3.702 | 3.744–3.763 | 3.895–6.034 | 0 | 3.546–3.558 |
| reset-30-289-prefix / B | 0.962–0.986 | 1.044–1.057 | 1.120–1.704 | 1.721–3.375 | 0 | 0.983–1.010 |
| reset-30-289-suffix / A | 1.032–1.095 | 1.154–1.265 | 1.677–2.911 | 1.765–3.178 | 0 | 1.055–1.148 |
| reset-30-289-suffix / B | 0.966–0.973 | 1.095–1.099 | 1.226–1.250 | 1.700–1.733 | 0 | 0.983–0.987 |
| reset-192-9-prefix / A | 4.120–4.165 | 4.502–4.590 | 4.790–4.892 | 4.799–5.480 | 0 | 4.193–4.244 |
| reset-192-9-prefix / B | 3.807–4.015 | 4.583–4.647 | 4.781–4.957 | 4.828–5.487 | 0 | 3.905–4.075 |
| reset-192-289-prefix / A | 21.244–21.480 | 21.826–22.829 | 22.047–25.001 | 22.287–31.495 | 0 | 21.276–21.769 |
| reset-192-289-prefix / B | 3.980–3.994 | 4.295–4.672 | 4.514–5.126 | 4.828–5.353 | 0 | 4.040–4.091 |
| reset-192-289-suffix / A | 4.141–4.151 | 4.898–4.957 | 5.097–5.190 | 5.253–5.380 | 0 | 4.244–4.263 |
| reset-192-289-suffix / B | 4.172–4.175 | 4.648–4.898 | 5.068–5.125 | 5.795–17.329 | 0 | 4.231–4.371 |

The frozen primary rule passes at 192/289 prefix, with >=10% repeat-separated
P50/P95 improvement beyond both repeat spans; the 30/289 prefix also improves.
For 30/289 prefix, P95 improves **71.58%**;
for 192/289 prefix, P95 improves **79.92%**,
P99 **79.51%**, MAX **81.07%**.
At N=37,725/M=289, the old prefix loop performs 10,860,620 logical handle
assignments; stable compaction moves 37,436 survivors, plus the existing tail
retirement. This is an algorithmic operation count, not measured DRAM traffic or
hardware cache-hit attribution. Tail/small-room outcomes remain visible above. In particular, 192/9 prefix P95
regresses **1.53%**. The 192/289 suffix median/AVG regress **0.65%/1.12%**;
its P95/P99 improve, but its MAX statistic worsens **117.47%**. B1 measured
sample 16 is **17.328750 ms whole / 17.005916 ms core**, versus A maxima
5.252791–5.380334 ms and B2 5.794959 ms. This observation remains in the data;
no cause or ordinary-case cost is inferred from it, and no repeat was run to
replace it. The targeted prefix gain is accepted with that larger relative
suffix MAX loss explicitly, rather than presenting every reset as improved.

The one planned original no-reset four-world control uses its usual **350 warmup /
700 measured ticks** per process and exact original work/checkpoints. Do not pool
or compare the absolute reset and normal distributions:

| Case / role | P50 ms | P95 ms | P99 ms | MAX ms | >100 ms /run | AVG ms (secondary) |
|---|---:|---:|---:|---:|---:|---:|
| small-world / A | 3.856–3.893 | 6.544–6.552 | 7.247–7.376 | 7.905–8.018 | 0 | 3.995–4.021 |
| small-world / B | 3.887–3.897 | 6.569–6.593 | 7.281–7.486 | 7.564–8.901 | 0 | 4.023–4.038 |
| gameplay-30 / A | 0.401–0.404 | 1.999–2.166 | 2.435–2.618 | 8.739–8.821 | 0 | 0.511–0.526 |
| gameplay-30 / B | 0.403–0.405 | 1.991–2.218 | 2.507–2.593 | 9.082–9.334 | 0 | 0.515–0.520 |
| gameplay-100 / A | 1.480–1.579 | 8.831–8.910 | 11.727–12.350 | 75.292–75.324 | 0 | 2.632–2.657 |
| gameplay-100 / B | 1.464–1.488 | 8.854–8.869 | 11.692–12.119 | 75.948–78.263 | 0 | 2.620–2.651 |
| gameplay-192 / A | 5.285–5.432 | 47.460–47.502 | 63.933–65.084 | 738.903–741.783 | 5 | 14.633–14.780 |
| gameplay-192 / B | 5.374–5.444 | 47.911–47.934 | 64.657–65.611 | 746.565–747.668 | 5 | 14.688–14.749 |

No ordinary Tick speedup is inferred from the reset gain. Matched no-reset
30-Space P95/MAX change +1.05% /
+4.87%; 192-Space P95/MAX
+0.93% /
+0.91%.
Those observed regressions are accepted explicitly for the bounded reset burst
gain and small storage API; no future optimization offsets them. All normal hard
guards stay below their frozen thresholds. 192 still has five of 700 whole-command
ticks above 100 ms in every run. There is no blanket improvement claim.

Twelve separate aggregate observations (A/B for every reset case) match full A
oracles and have identical request/upstream traffic, peaks, layout, occupancy
work and operation calls/units. No persistent state/cache/scratch field was added;
RuntimeState remains 936 bytes. For 192/289 prefix both roles make 41,483 pool
requests / 2,259,480 requested bytes during reset; for the suffix 40,921 /
1,977,696. These costs are included rather than attributed as free metadata work.
The improvement removes repeated logical handle writes; it is not an allocation
reduction. Logical resource counters and snapshot-local cache counts are not RSS
or hardware cache measurements. Recursive owned-room retirement remains unchanged
and has no measured speedup from this isolated case.

Resets are uncommon in the intended games. The user reiterated that they should
not consume further tuning time: this closes the one completed small change,
with no further reset iteration or Inventory extension. Ordinary Tick and tail
performance remain the priority; the reset gain is not a whole-game throughput
claim.

Default relink `79d1cdf9cae6…` passes new native/release/debug/corpus
checks with all 196 source rows, all 5,048 native input rows and effective flags
equal to B. B sanitizer/lint/oracle evidence is reused explicitly for identical
inputs. Default C is not retimed; B is the v9 performance identity. All ten prior
registry events and the initial comparison anchors remain byte-exact. Raw data,
prepared cases, setup costs, exact proofs, reviews and decision live under
`.out/cpp-quest/reset-bulk-20261115/`; default validation under
`.out/cpp-quest/reset-bulk-integrated-default/`. No exclusive-idle, hardware-cache,
RSS, IPC/render/save, packaged-app or Windows performance claim is made.

### Accepted C++ optimization: Incremental Board occupancy masks — 2026-11-15

The single candidate follows the requested bitboard design. Static Any/empty
Patterns compile once to required/empty nine-bit masks. RuntimeState lazily owns
64-bit occupancy rows per queried Board; a query reads at most three rows and
tests the local mask. Item/Group Patterns retain the canonical scan. Ordinary
Move changes two bits, spawn/retirement one, and payload-only writes preserve the
plane. Geometry/Space registry changes invalidate derived metadata. A shared
snapshot detaches the index header, entry page and affected plane in that order;
old facts and discarded branches keep their own rows. Valid worlds still allow
one Item per cell. Raw test overlaps and the intermediate writes of a swap do
not introduce a gameplay stacking feature.

Before editing, a fresh v7 Time Profiler run attributed 36/394 million inclusive
command sample weights (9.1%) to matches_pattern. This short overlapping sample
motivated the experiment; it is not an exclusive CPU share or expected speedup.
The change adds 337 production lines, removes three, adds 289 focused test lines
and 13 README lines; no new source owner, result cache, threads or inlining flags.

Standalone source/COW/error review and the separate harness review passed. Actual
native, release, sanitizer and lint gates passed; release/sanitizer ran all 11
owning phases, including shared-mask update OOM, raw duplicate-cell/offset,
geometry/config provenance, retained snapshots and rollback scenarios. The corpus
passed 328 operations, 89 traces and 22 admissions. Frozen A and B each separately
match all 4,200 original oracle frames. Quiet and churn A/B each also match TS for
all 1,050 commands, ordered replies and full checkpoints. No TS/Rust performance
run was repeated. An initial lint failure was fixed and archived before any
candidate timing; only the corrected source below was measured.

Fresh same-root Thin A `e7bbb8ac…` has accepted v7 source `7b0ae3de…`;
B `f3bb618b…` has source `ce6bdd0e…`, full input digest `09ae0da1…`.
Both have identical external compiler/SDK/Node-header inputs. The unchanged
normal kernel is `a10f5038…`, timing Node v26.13.1 `a56388d5…`.
Each planned window runs A/B/B/A, 350 warmup and 700 measured commands per fresh
process; quantiles use nearest rank and ranges retain the two per-run values.
Ratios compare means of per-run statistics, never pooled percentiles or different
historical timing windows. Whole command includes native processing and reply
decode, all index construction/COW/update costs, and actual output production.

The 30-Space screen passed the frozen repeat-separated >=3% P50 rule:
0.418–0.422 ms → 0.401–0.404 ms (4.13% mean reduction), while P95 worsened
6.94%. The legacy screen had P50 +0.73%, P95 +1.66% and MAX +5.51%.
One planned full four-world confirmation followed; no second candidate or
repeated timing window was used:

| World / role | P50 ms | P95 ms | P99 ms | MAX ms | >100 ms /700 | AVG ms (secondary) |
|---|---:|---:|---:|---:|---:|---:|
| small-world / A | 3.939–3.970 | 6.686–6.855 | 7.345–7.537 | 7.592–8.226 | 0 | 4.116–4.187 |
| small-world / B | 3.960–3.991 | 6.694–6.920 | 7.518–7.635 | 8.262–10.156 | 0 | 4.176–4.203 |
| gameplay-30 / A | 0.414–0.414 | 1.902–1.904 | 2.551–2.572 | 8.572–9.006 | 0 | 0.517–0.521 |
| gameplay-30 / B | 0.403–0.409 | 1.843–2.157 | 2.388–2.666 | 8.730–8.957 | 0 | 0.500–0.530 |
| gameplay-100 / A | 1.445–2.510 | 8.813–9.622 | 11.375–13.116 | 71.168–77.050 | 0 | 2.587–2.927 |
| gameplay-100 / B | 1.626–2.410 | 8.694–8.884 | 12.059–12.163 | 77.233–78.296 | 0 | 2.703–2.778 |
| gameplay-192 / A | 6.873–9.402 | 51.188–51.466 | 70.593–70.674 | 765.858–766.793 | 5 | 15.980–16.260 |
| gameplay-192 / B | 6.202–8.079 | 47.432–48.666 | 65.873–67.843 | 737.056–737.426 | 5 | 14.922–15.042 |

Adoption targets the full 192-Space P95 gain: **6.39%**, repeat-separated and
beyond the within-role spans; P99 improves **5.35%**, MAX **3.80%**, AVG **7.06%**.
Native core P95 corroborates it (31.831–31.839 → 28.036–28.139 ms).
Whole P50 has a broad range and is not claimed as a strong repeat-separated win.
The five whole-command ticks above 100 ms remain five; the ~737 ms maximum still
misses the 100 ms challenge substantially.

The full 30-Space confirmation does **not** reproduce the strong screen rule:
P50 improves only 1.95%, P95 is mixed/+5.09%, and MAX +0.63%.
At 100 Spaces, medians are mixed, P95 -4.65%, MAX **+4.93%**.
Legacy P50/P95 change +0.53%/+0.54%, P99 +1.82%, and MAX **+16.44%**;
the B2 10.155958 ms observation is retained, with no cause inferred from timing
alone. It is not a repeated >=15% regression in both B samples, so the frozen
hard guard does not trigger. The user-authorized targeted-tail tradeoff accepts
these observed debts for the 192 P95/P99 improvement. They are not offset by a
promised later optimization or relabeled as a universal win.

Two derived gameplay30 cases change only seven spatial Interval periods and
their initial schedule receipts: quiet postpones Move/Replace to 1,000,000 ms;
churn uses Move 100 ms / Replace 1,000 ms. Existing Counter, Pattern and Job
programs remain. Quiet has zero moves/interactions, churn 126,000/63,000 over
the **1,050-step correctness run**; those are not 700-sample work totals.
The unchanged normal kernel deliberately rejects zero-renewal workloads, so a
separate reviewed auxiliary driver uses the same native-command/reply-decode
timer, checkpoints every 50 outside the timer and exact A/B ordered-reply,
checkpoint, full work and 14 measured-block comparisons. Absolute normal/aux
times are not interchangeable; each auxiliary case has only one ABBA:

| World / role | P50 ms | P95 ms | P99 ms | MAX ms | >100 ms /700 | AVG ms (secondary) |
|---|---:|---:|---:|---:|---:|---:|
| quiet / A | 0.398–0.412 | 1.272–1.313 | 1.828–1.918 | 2.758–2.807 | 0 | 0.440–0.466 |
| quiet / B | 0.377–0.394 | 1.143–1.573 | 1.761–1.793 | 2.156–4.135 | 0 | 0.425–0.437 |
| churn / A | 0.895–0.903 | 7.686–7.782 | 8.223–8.379 | 8.629–8.788 | 0 | 1.591–1.602 |
| churn / B | 0.901–0.941 | 7.890–7.980 | 8.165–8.715 | 8.480–9.059 | 0 | 1.592–1.667 |

Quiet P50 improves 4.86% on the mean of per-run values, with mixed P95/MAX;
it is not a strong separated result. Churn P50/P95 regress **2.48%/2.60%**,
AVG +2.07%, explicitly exposing incremental/COW maintenance cost.
Cold auxiliary native constructors span A 21.971–24.012 / B 21.950–23.668 ms;
first command whole spans A 0.551–1.329 / B 0.619–1.290 ms across the two cases.
These descriptive constructor/first-command samples are not the normal
kernel's complete startup envelope or a cold-start guarantee. A separate single
cold A/B first-50 probe locates actual first use at command 2: B builds all 30
planes there, taking 0.428 ms core / 0.683 ms whole, with 70 pooled requests /
20,776 requested bytes. Every probe snapshot matches the existing reference.
This closes first-use accounting; it is not another warm timing window or
statistical cold-start speedup claim.

Four separate aggregate profiles ran after all timings (original30 and legacy,
A/B, 1,050 steps). All 15 operation IDs and call counts agree, as do non-query
work units and final checkpoints; query work units fall 6,103,863 → 113,901 with
the same 227,802 query calls. This records eliminated scan work, not elapsed CPU
time. The 30-Space B wrapper reports 30 plane builds, 113,901 queries, 113,871
reuses, 9,378 bit updates, 4,698 header copies and 4,698 plane copies, zero invalidations,
fallbacks or allocation failures. These counters follow the retained snapshot
lineage; they do not sum work abandoned in other wrappers or measure hardware
cache hits. Header/page/plane COW is real work, not a free two-bit write.

30-Space PMR traffic over those steps changes 673,683 → 697,243 requests
(**+23,560**), 385,516,888 → 393,918,896 requested bytes (**+8,402,008**).
Final pool live bytes increase **20,448**; resource peak rises
2,334,316 → 2,373,716 bytes. Upstream traffic adds one allocation / 24,088 bytes.
Snapshot header grows **824 → 936 bytes**. Thirty current planes occupy 16,560
bytes including 15,360 row-capacity bytes; map/control-block overhead is excluded
from that capacity figure but included in PMR traffic. Legacy builds no planes
and has identical PMR traffic; it still pays the larger wrapper/header cost.
Requested traffic and allocator peaks are not RSS measurements.

The integrated default relink `0be39fbbb3f2…` has all 196 source rows,
all 5,048 native build-input rows and effective flags equal to measured B. Fresh
default native/release/debug/corpus checks pass; B sanitizer/lint/oracle evidence
is reused explicitly for identical inputs. Default C is **not retimed**; B remains
the v8 performance identity. The previous nine registry events and initial
anchors remain byte-exact. Raw files are under
`.out/cpp-quest/pattern-cell-20261115/` (proofs, reviews, 24 normal and eight
auxiliary timing files, allocation profiles, decision and full candidate source);
default validation is `.out/cpp-quest/pattern-integrated-default/`.
There is no exclusive-idle, hardware-cache-counter, RSS, IPC/render/save,
packaged-app or Windows performance claim.

### Accepted C++ optimization: Inventory closure termination — 2026-11-15

The one candidate moves the existing room-count stability check from after the
full Item scan to immediately after the Space scan. A first empty room set cannot
add Item owners; after a growing iteration, all Items in the existing rooms have
already been scanned. With unchanged canonical State inside the closure, a stable
room set makes its final Item scan redundant. Downstream retirement, terminal
capture, Jobs, navigation, Atmosphere and fact order stay unchanged. The native
diff is one file, +2/-2 lines, net zero; no index or cleanup framework was added.

Standalone source/safety review approved the exact diff. Actual native, release,
sanitizer and lint gates passed; release and sanitizer ran all 11 owning phases.
The 328-operation corpus passed 89 traces and 22 admission cases. Existing native
Inventory recursion/evacuation, output, interaction and Runtime scenarios, plus
the shared lifecycle corpus, cover empty/nested cleanup, Jobs, Atmosphere,
retained snapshots and rollback; no new permanent or temporary test was needed.
Both frozen images separately match every one of the 4,200 original oracle frames.

Fresh Thin control A `e3ba084d…` has the accepted v6 source `83d4f111…`;
B `ce001b9d…` has source `7b0ae3de…`. Ratios use this matched control, not
the preceding accepted image's separate timing window. The frozen primary rule targeted fixed steps
400/600/800/1000, selected from the previous immutable baseline before new timings:
strong wins on at least three of four steps, both B samples below both A, at least
5% reduction beyond A/B repeat spans, and the same strong target-set MAX win.
Core must corroborate the direction; ordinary/legacy steps guard material repeated
regressions. AVG has no minimum gain. Step association is not a measured CPU-share
attribution to Replace.

The one gameplay30 screen passed, with target-set MAX 10.323–10.428 ms →
9.057–9.893 ms (8.68% mean reduction), and legacy passed its guard. The one planned
four-world A/B/B/A then ran 350 warmup and 700 measured steps per process.
Whole-command milliseconds, per-run ranges without pooled percentiles:

| World | Variant | P50 | P95 | P99 | MAX | >100 ms / 700 | AVG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Legacy 64 | A: control | 4.244–4.354 | 7.627–7.678 | 8.467–8.591 | 8.983–9.306 | 0 | 4.534–4.578 |
| Legacy 64 | B: accepted | 4.061–4.088 | 6.906–7.002 | 7.830–7.858 | 8.443–8.542 | 0 | 4.295–4.310 |
| Gameplay 30 | A: control | 0.422–0.425 | 2.329–2.390 | 2.873–3.060 | 9.995–11.263 | 0 | 0.579–0.581 |
| Gameplay 30 | B: accepted | 0.423–0.425 | 2.176–2.207 | 2.978–3.156 | 9.395–9.416 | 0 | 0.575 |
| Gameplay 100 | A: control | 1.658–1.992 | 9.690–9.920 | 13.814–14.229 | 92.865–93.836 | 0 | 3.048–3.063 |
| Gameplay 100 | B: accepted | 1.764–2.486 | 9.470–10.010 | 12.852–12.935 | 79.000–79.942 | 0 | 2.962–2.971 |
| Stress 192 | A: control | 6.396–10.359 | 52.041–52.252 | 76.741–78.950 | 918.815–934.401 | 5 | 17.199–17.362 |
| Stress 192 | B: accepted | 6.619–7.072 | 53.284–53.383 | 71.501–72.301 | 774.590–781.884 | 5 | 16.610–16.633 |

The full gameplay30 observation did not confirm the primary rule: only two of
four target steps were strong wins. Its target-set MAX mean fell 11.51%, but the
1.224 ms A–B difference did not exceed A's 1.268 ms repeat span. At 100 and 192,
all four target steps were strong wins and target-set MAX fell 14.87% and 16.01%.
At 192 both B P95 values are about 2.28% higher by the run-average ratio (both B values exceed both A values), and both still have
five steps above 100 ms. There is no uniform percentile improvement or deadline
claim. All 24 timing results retain exact work, final checkpoints and 14 block
workloads. No additional timing window or second variant was run.

**Accepted targeted tradeoff:** after seeing these observations, Marek explicitly
changed the adoption policy to allow improvements of expensive spikes with modest
regressions elsewhere, judged across the optimization sequence. The original
full30 strict result remains INCONCLUSIVE; it is not relabeled PASS. The measured
14.87%/16.01% MAX gains at 100/192 Spaces justify this two-line change under that
new policy, with the higher 192 P95 retained in the next baseline. Medians at
100/192 and P99 at 30 are mixed. Future recovery of these costs remains open work,
not an assumed result. No new timing run or relaxed statistical calculation was
used to produce a different measurement.

Four separate aggregate-profile processes covered 1,050 steps each. A/B have
identical final checkpoints, all 15 operation call/work-unit pairs, PMR request
counts/byte traffic, upstream allocations/byte traffic and endpoint live bytes.
At 30 Spaces both request 673,683 allocations / 385,516,888 bytes; legacy both
request 15,899,832 / 6,402,660,436. This trial removed scans, not measured pool
traffic. RSS and hardware cache-hit rates were not measured. Startup envelopes
include addon loading, encoding, native Config preparation/restore and the first
snapshot equality check; they do not isolate this cleanup or constructor cost:

| World | A startup ms | B startup ms |
| --- | ---: | ---: |
| Legacy 64 | 53.033–55.347 | 53.141–54.703 |
| Gameplay 30 | 36.950–37.902 | 36.122–36.576 |
| Gameplay 100 | 107.686–109.460 | 107.337–108.687 |
| Stress 192 | 347.256–363.902 | 355.751–359.002 |

The source-equivalent primary default relink `d50d168d1ffef4ef…` passed fresh
native/release (11 phases), debug-pair and 328-operation checks. All 196 source
rows and 5,048 build rows/effective flags match measured B. Its sanitizer, lint
and 4,200-frame proofs are explicitly reused; C is not retimed. Receipt:
`.out/cpp-quest/remove-closure-integrated-default/receipt.json`.

Raw proof: `.out/cpp-quest/remove-closure-20261115/`, including all five gate
receipts, both complete trace proofs, 24 timing results, four separate allocation
profiles, the exact two-line diff and the frozen 196-row source/native/dSYM/LTO
bundles. The separate read-only Replace capture map confirms a source snapshot
for later CounterTransfer and a second terminal snapshot for ItemRemoved; its
admission timing and ownership were not changed in this trial. The registry keeps
all eight previous events byte-for-byte; measured B `ce001b9d…` becomes the
next baseline after separate primary default-relink validation.

### Accepted C++ optimization: pure Counter Sequences — 2026-11-15

The direct Interval path now handles any nonempty Sequence consisting only of
Counter leaves without leaf Available gates. Immutable Config preparation records
its shape; held/header admission still happens once. Every leaf completes Self,
UID, catalog and delta preparation before any write or identity issuance. The
existing writer then applies separate deltas in authored order, including repeated
Counters, saturation, no-ops, revisions and facts. It leaves identity, hold, Space
and Item slot stable, so expected refusal can only precede the first write; later
exceptions reach the outer transaction rollback. Both Outcome profile scopes and
work units remain. Other shapes retain the general table/savepoint path. The
three-file native change is +34/-23 lines, net +11; no new runtime framework.

All four actual native/release/sanitizer/lint gates passed, including 11 owning
phases in release and sanitizer. The 328-operation corpus passed 89 traces and
22 admission cases. Six temporary native A/B cases additionally cover late catalog
and delta failure before earlier writes/IDs, false-header suppression, repeated
Counter saturation and separate ordered facts, and off/aggregate/trace profiles.
Their complete results match. Two initial probe-harness mistakes (the expected
error text and omitted trace capacity) are preserved; neither changed production
source. Both frozen images independently match all 4,200 original oracle frames.

Fresh Thin control A `fc4d6f7e…` has the previous accepted single-Counter source;
measured B is `5266e95e…`. These ratios use that matched control, not the previous
report's timing window or the old general path. Under the predeclared mean-based trial gate, the gameplay30 screen improved
12.32% beyond its 0.46% A-repeat spread; legacy improved 2.16%. The single planned
full four-world A/B/B/A then used 350 warmup and 700 measured steps per process.
Whole-command milliseconds, with individual-run ranges rather than pooled
percentiles. P50/P95/P99/MAX are primary; AVG is supplementary:

| World | Variant | P50 | P95 | P99 | MAX | >100 ms / 700 | AVG |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Legacy 64 | A: previous | 3.919–3.973 | 7.037–7.155 | 7.965–8.218 | 8.758–9.059 | 0 | 4.149–4.205 |
| Legacy 64 | B: accepted | 3.934–3.967 | 6.954–6.979 | 7.822–7.931 | 8.240–8.276 | 0 | 4.090–4.116 |
| Gameplay 30 | A: previous | 0.437–0.443 | 2.376–2.428 | 3.165 | 10.107–10.192 | 0 | 0.597–0.601 |
| Gameplay 30 | B: accepted | 0.413 | 2.062–2.084 | 2.644–2.772 | 9.596–9.785 | 0 | 0.528–0.532 |
| Gameplay 100 | A: previous | 1.648–1.665 | 15.639–15.923 | 17.961–18.129 | 99.795–140.918 | 0–1 | 4.201–4.337 |
| Gameplay 100 | B: accepted | 1.509–1.711 | 8.976–9.078 | 13.128–13.561 | 86.152–86.415 | 0 | 2.691–2.876 |
| Stress 192 | A: previous | 6.277–8.761 | 127.891–129.638 | 147.837–156.409 | 928.664–968.960 | 38 | 33.713–35.193 |
| Stress 192 | B: accepted | 5.363–6.126 | 48.621–48.698 | 71.505–72.431 | 849.132–867.375 | 5 | 15.729–15.738 |

Both B P95, P99 and MAX values are below both A values in all four worlds.
P50 improves in both runs at 30 and 192 Spaces; legacy ranges overlap and 100 is
mixed (B1 1.711 ms versus A 1.648–1.665 ms, B2 1.509 ms). This is not a uniform
median improvement. Supplementary AVG reductions are 1.78% / 11.47% / 34.80% /
54.33% for legacy / 30 / 100 / 192. Both B averages are below both A averages at
core and whole boundaries; the predeclared gameplay30 mean gain exceeds its
0.58% A-repeat spread. At 100 Spaces B observed zero overruns, with maxima
86.415/86.152 ms. At 192 both B runs reduced overruns from 38 to 5 of 700 steps
(5.43% → 0.71%), but maxima remain 867.375/849.132 ms. A fixed 100 ms per-step
deadline remains unproven. All 24 timing results retain identical work, final
checkpoints and 14 block workloads. The harness and headless timer boundaries
are unchanged; no TS/Rust performance rerun was needed.

The runtime dispatch is inside the command timer. Cold classification is inside
the separately recorded startup envelope, including addon loading, encoding,
native Config preparation/restore and initial snapshot equality. These full
startup ranges do not isolate the classifier's cost; larger B1 observations at
100/192 Spaces are retained rather than claimed as a startup improvement:

| World | A startup ms | B startup ms |
| --- | ---: | ---: |
| Legacy 64 | 50.077–50.111 | 49.610–49.970 |
| Gameplay30 | 33.319–33.377 | 33.734–34.051 |
| Gameplay100 | 99.579–99.853 | 100.608–106.026 |
| Gameplay192 | 326.236–330.893 | 330.419–349.631 |

Four separate aggregate-profile processes cover 1,050 steps each, including
warmup, with equal final checkpoints and all 15 operation call/work-unit pairs.
Whole-engine PMR request counts at 30 Spaces fall from 1,621,800 to 673,683;
requested-byte traffic falls from 1,014,795,752 to 385,516,888. Upstream allocations
fall from 1,423 to 1,007, with byte traffic 74,095,504 → 73,145,488. Legacy request
counts fall 17,172,668 → 15,899,832 and requested bytes
7,231,047,220 → 6,402,660,436; its 5,737 upstream allocations are unchanged.
Endpoint live bytes are unchanged in both worlds. These counters measure traffic
through the reusable pool, not retained gigabytes, RSS or hardware cache hits;
instrumented elapsed time is not a latency result.

Independent read-only reviews recomputed all 24 raw timing results (16,800
core/whole sample pairs and 336 blocks), both complete 4,200-frame traces and the
allocation arithmetic. Initial scheduled roots eligible by shape have length-1 /
length-3 counts 220/220 in legacy, 704/704 at 30 Spaces, 2,624/2,624 at 100 and
9,991/9,991 at 192. Length-1 already qualified in A. These are initial immutable
shape counts, not executed attempts or hits; held/header guards can suppress work.

Raw evidence is under `.out/cpp-quest/counter-sequence-20261115/`; measured source
`83d4f111fc305d49…`, input digest `1434663ed969c993…`, paired native/dSYM/LTO and
196 source rows are preserved. The source-equivalent primary default relink `b74aef225190d006…` passed fresh
native/release (11 phases), debug-pair, 328-operation and six-case probe checks.
All 196 source rows and 5,048 build rows/flags match B; its sanitizer/lint/4,200-frame
proofs are explicitly reused. C is not retimed. Receipt:
`.out/cpp-quest/counter-sequence-integrated-default/receipt.json`. Future comparisons use immutable
measured B `5266e95e…`; previous anchors remain unchanged.

### Original numeric three-engine index reference

The reference matrix completed 20 processes: TS once and native Rust/C++ twice
in reversed orders for each world. Every process ran 350 warmup and 700 measured
steps from the same complete checkpoint. The table gives whole-command mean and
P95 ranges across the two native processes; TS has one observation per world.
Values are milliseconds, **mean / P95**:

| World | C++ index V1 | Native Rust | TS |
| --- | ---: | ---: | ---: |
| Legacy small-world, 64 Spaces | 5.976–6.041 / 12.465–12.657 | 5.757–5.772 / 8.396–8.422 | 25.855 / 41.357 |
| Gameplay, 30 Spaces | 1.103–1.104 / 3.858–3.922 | 1.352–1.422 / 5.562–6.192 | 7.959 / 26.086 |
| Gameplay, 100 Spaces | 7.067–7.173 / 22.564–22.704 | 17.609–17.792 / 61.546–61.645 | 54.243 / 170.842 |
| Stress, 192 Spaces | 63.770–65.817 / 213.502–214.487 | 257.996–261.271 / 771.990–777.426 | 633.928 / 1622.373 |

In the three-engine reference, at 192 Spaces C++ exceeds 100 ms on 10% of
measured steps in both processes;
Rust does so on 50%, TS on 100%. C++ maxima are 2,259 and 2,211 ms, versus Rust
1,592 and 1,582 ms. Large C++ peaks recur at logical steps 400, 600, 800 and
1000. The mean meets the informal challenge; a 100 ms per-step deadline does
not. On 100 Spaces C++ also has the larger maximum, despite its lower mean/P95.

The index has a real legacy regression. The numeric pre-index C++ processes
measured whole means 4.764/4.756 ms and P95 7.769/7.940 ms; V1 measured
5.976/6.041 and 12.465/12.657 ms. These are separate measurement windows,
not an interleaved causal A/B. The program-specific preparation trial below
measures the effect of narrowing config-wide forced index preparation. It does
not remeasure the pre-index image under the new harness.

All measured final checkpoints, work totals and 14 block workloads match the
full 1,050-step TS/native correctness oracles. The V1 C++ image separately
matched TS at every step on all four worlds; the unchanged Rust image reuses
its byte-identical prior proof. Independent review recomputed all 28,000
core/whole samples and verified all 20 raw result hashes and 1,009 source,
artifact and oracle inputs without drift. These remain bounded trace proofs;
the complete local migration gate is recorded in the closure section below.

Whole-command timing includes byte request admission, native transaction,
reply projection/encoding and JS decoding. Core timing is recorded separately.
Schema inspection and workload counting are outside the timer. A complete
checkpoint is captured outside timing every 50 steps, not on every timed step.
The headless test excludes IPC, renderer work and host saves. Normal desktop
processes remained active; there is no exclusive-machine-idle claim. Runs use
Apple M3 Max arm64, 16 CPUs, 48 GiB, Darwin 27.0.0 and actual Homebrew Node
26.13.1. Compiler/SDK flags retain the per-artifact build manifests.

The V1 C++ reference image is `ca1488a94dee6d80…`, the common executable kernel
`03c54fe3ac873371…`. Source epoch `adbf4273490e3d0f…` differs from the full
correctness epoch only by a runtime-role type alias; kernel, addons and all four
input bodies are identical. Raw evidence is under
`.out/cpp-quest/cpp-query-candidate/measure-v1/`, final receipt
`d3283b63e427f915…`, independent review `c9ac7aa5334c1069…`.

Further timing compares **C++ candidate against the last accepted C++ baseline**
in balanced orders. Each accepted change advances that baseline. Immutable
anchors retain the initial implementation at `44ae21547`, the numeric pre-index
image `1a6715abce3b6409…`, the index reference and subsequent accepted variants.
Their contracts and snapshot/command timer boundaries remain explicit; values from
different epochs are not combined into one speedup ratio. The append-only
registry and preserved source/artifact maps are under
`.out/cpp-quest/cpp-baselines/`.

### Accepted C++ optimization: single-Counter Interval pulse — 2026-11-15

Only an unconditional Sequence containing exactly one Counter leaf uses the new
direct attempt. Its shape is classified once during immutable Config preparation;
UID/delta admission remains deferred until after held and timer-Available guards.
Shared preparation preserves Self → UID → catalog → delta error precedence before
the live-origin check and fresh ID/UID lookup. The existing Counter writer owns
saturation, absent/no-op behavior, revisions and facts. This one leaf has no
sibling writes or draws requiring an inner savepoint; later exceptions still
reject the outer write. Both Outcome profiling scopes and their work units remain.
Other programs keep the general table/savepoint path.

The five-file implementation is +66/-18 lines. First lint rejected a discarded
OutcomeStatus; explicit refusal handling fixed it without suppression. All four
native/release/sanitizer/lint gates and the 328-operation corpus were then rerun
on the corrected source: exit zero, all 11 owning phases in release and sanitizer,
89 traces and 22 admission cases. Temporary A/B native probes additionally verify
false-header suppression of malformed Counter bodies, catalog-before-delta
errors, a positive pulse, retained predecessor bytes and exact profiler counts.
Both frozen images independently match all 4,200 original oracle steps.

Fresh Thin control A `a0e308c4…` has the unchanged f19 compiled source; measured
candidate B is `98d5be3a…`. The same-root builds retain their matching dSYM/LTO,
196 source rows and equal compiler/header inputs. The gameplay30 primary screen
improved 10.83% beyond a 0.13% A-repeat spread; legacy improved 2.04%. The one
planned full four-world A/B/B/A then ran 350 warmup and 700 measured steps per
process with the same Node 26.13.1, kernel and inputs. Whole-command milliseconds,
with individual-run mean/P95 ranges rather than pooled percentiles:

| World | Previous mean | Accepted mean | Mean reduction | Accepted P95 |
| --- | ---: | ---: | ---: | ---: |
| Legacy small-world, 64 Spaces | 4.232–4.251 | 4.141–4.159 | 2.15% | 6.979–7.066 |
| Gameplay, 30 Spaces | 0.653–0.662 | 0.590–0.592 | 10.14% | 2.279–2.418 |
| Gameplay, 100 Spaces | 4.949–5.025 | 3.889–3.901 | 21.89% | 15.036–15.055 |
| Stress, 192 Spaces | 48.684–50.509 | 33.486–33.608 | 32.36% | 126.672–127.990 |

Both B means fall below both A means at core and whole boundaries in all worlds;
the primary gain clears its 1.35% A-repeat spread. Legacy/30/100 have no repeated
mean/P95 regression. Legacy B1 whole P95 lies within A's range, and its whole/core
maxima of 11.461/10.617 ms exceed A's 8.319–8.510/7.000–7.138 ms; this is not a
uniform tail win. At 100 Spaces B observed zero steps above 100 ms, with maxima
91.899/91.814 ms. At 192 both B runs reduce overruns from 70 to 38 of 700 steps
(10% → 5.43%), but maxima remain 937.597/934.777 ms. These are workload results,
not deadline guarantees. All final checkpoints, work and 14 block workloads match.

The hot bool dispatch is inside the command timer. One-time classification is
inside the separately recorded native startup envelope: addon loading, request
encoding, Config preparation/restore and initial snapshot equality check. Full
envelope ranges are below; they do not isolate the classifier's own cost:

| World | A startup ms | B startup ms |
| --- | ---: | ---: |
| Legacy 64 | 49.537–49.915 | 48.628–49.120 |
| Gameplay30 | 32.815–33.421 | 33.142–33.158 |
| Gameplay100 | 98.473–99.204 | 98.965–99.558 |
| Gameplay192 | 323.210–323.611 | 322.982–324.514 |

Initial qualifying timer receipts are 220/784 in legacy, 704/1,828 in gameplay30,
2,624/6,624 in gameplay100 and 9,991/25,377 in gameplay192. These are static shape
counts, not executed pulse/hit counts; held state and timer gates still apply.

Four separate aggregate processes then replayed 1,050 steps including warmup,
with identical final checkpoints and all 15 operation calls/work-unit rows.
Logical PMR request deltas fell as follows:

| World | Requests A → B | Requested bytes A → B |
| --- | ---: | ---: |
| Gameplay30 | 2,298,688 → 1,621,800 (−29.45%) | 1,487,399,408 → 1,014,795,752 (−31.77%) |
| Legacy 64 | 18,093,172 → 17,172,668 (−5.09%) | 7,959,417,396 → 7,231,047,220 (−9.15%) |

Upstream deltas remain exactly 1,423 allocations / 74,095,504 bytes in gameplay30
and 5,737 / 402,618,880 in legacy for both roles; final live-byte deltas also
match. These whole-engine resource counters include surrounding snapshot and
diagnostic observations, omit allocations outside those resources and exclude
cold Config preparation. Byte traffic is cumulative, not resident RAM. No fewer
upstream allocations, allocation-free Tick or hardware cache-hit gain is claimed.

Independent source/safety/allocation and actual-result reviews cover the fixed
source, failed-lint history, probes, complete traces, 24 timing runs and four
profiles. Raw evidence is under `.out/cpp-quest/counter-pulse-20261115/`.
The append-only registry advances to `numeric-v5-counter-pulse`, retaining all six
prior events and original anchors. The measured B image remains the timing
identity; a default-path relink receives its own validation and artifact identity.

The integrated default image `c2dc0386…` passed fresh native and release builds,
all 11 release phases, the 328-operation corpus and the three native operand/
profiler cases with complete results matching B. Its paired archived debug check
passed. All 196 local inputs and all 5,048 as-built rows/digest match measured B,
with unchanged effective flags; B's sanitizer, lint and 4,200-frame proof are
explicitly reused, not rerun on C. C was not retimed. No full repository, Electron,
packaged, GPU or Windows rerun accompanies this C++-only integration. Receipt:
`.out/cpp-quest/counter-pulse-integrated-default/receipt.json`.

### Accepted C++ optimization: ThinLTO — 2026-11-15

The source is byte-identical to accepted `f238db07…`; only the supported build
mode changes from Off to Thin. Candidate `478edd7c…` retains its matching dSYM,
67 native LTO objects and all 196 local as-built source inputs. Release and
ASan/UBSan executed all 11 native phases each. Full clang-tidy is reused for the
identical source, explicitly **three fresh gates plus prior lint**, not four new
runs. The 328-operation corpus and all 4,200 checkpoint/reply comparisons passed.

Both C++ images were freshly measured with common `a10f5038…`, Node 26.13.1,
original inputs and the same command boundary: A/B/B/A per world, 350 warmup plus
700 measured steps per process. No TS or Rust timing was repeated. Whole-command
milliseconds; P95 is the range of individual-run percentiles:

| World | Previous mean | Accepted mean | Mean reduction | Accepted P95 |
| --- | ---: | ---: | ---: | ---: |
| Legacy small-world, 64 Spaces | 4.214–4.329 | 4.078–4.113 | 4.12% | 6.916–7.012 |
| Gameplay, 30 Spaces | 0.663–0.664 | 0.629–0.630 | 5.08% | 2.452–2.530 |
| Gameplay, 100 Spaces | 4.975–4.998 | 4.812–4.826 | 3.36% | 19.790–19.837 |
| Stress, 192 Spaces | 48.697–48.772 | 48.173–48.333 | 0.99% | 173.080–173.220 |

Core-mean reductions were respectively 3.08%, 3.25%, 1.80% and 0.31%. Both B means
fell below both A means at both boundaries in every world; the target gain clears
the A-repeat spread. No repeated mean/P95 regression appears in legacy/30/100.
Legacy B2 whole P95 and 100 B1 core P95 sit inside their A ranges; this is not a
uniform P95 win. Legacy B1's whole maximum is 8.458 ms versus A 8.191–8.439 ms.

At 100 Spaces both B runs observed 0/700 steps above 100 ms, with maxima 97.086
and 97.366 ms. This is not a deadline guarantee. At 192 Spaces both still have
70/700 steps above 100 ms (10%); maxima are 1,008.001 and 995.875 ms. The small
mean improvement does not resolve the stress-case bursts or establish hardware
cache-hit rates.

Independent review recomputed all 16 raw runs: 11,200 samples at each boundary,
224 work blocks and all 6,525 source/artifact/proof pins matched before promotion.
Raw results: `.out/cpp-quest/cpp-rolling-timing/broad4-thinlto-20261115/`, receipt
`79291520f2640204…`, review `ff7ab232f99dc244…`. The registry appends
`numeric-v4-thinlto`; the previous five events remain byte-exact. The measured
baseline was built with explicit `SERAKKI_CPP_LTO=thin`. Thin is now the default
compiler mode; explicit `off` remains available. The fresh default-path image
`438ec6d5…` has its own paired dSYM and 67 retained native LTO objects. Native and
release builds, all 11 release phases and two archived debug-pair checks passed.
At that frozen build cut all 5,048 input rows matched before/after/current;
against the measured Thin build only the noncompiled `Argcfile.sh` row changes. Same compiled inputs and
effective flags explicitly reuse the prior Thin sanitizer and clang-tidy proof;
these are not new sanitizer/lint runs. The new link image does not inherit the
old image's timing hashes or advance the measured baseline.

The unchanged finite Node lifetime probe also passed on `438ec6d5…`: 80 Engines
explicitly freed, 40 rejected restore constructors and eight returned byte views
(1,361,675 bytes) remained intact across calls and frees. All eight omitted-free
wrappers were observed collected during the finite GC rounds. For this gameplay30
churn, observed process RSS ranged from 23.1 to 111.9 MiB; final JS heap was about
6.7 MiB. These are process observations, not proof that every allocation is
reclaimed or RSS must return to its start. The actual release and reused sanitizer
owning tests separately verify retained results, logical allocation balance and
upstream destruction. The 5,225 evidence inputs remained unchanged. Final build
receipt: `.out/cpp-quest/cpp-default-thin-current/gates/final-receipt.json`,
`aa994735e8e98dbc…`. Local integration closure is recorded below.

### Rejected C++ optimization: duplicate Space lookup — 2026-11-15

The candidate skips the second Space-existence lookup within an Outcome iteration
when origin and placement IDs are equal and the first lookup succeeded. Each
iteration still reads the live world, preserving origin-missing `break` before
placement-missing `continue`, including after Reset or Inventory destruction.
The entire prototype is +2/-1 lines in `execute_table.cpp`.

Fresh Thin control A `fab8c042…` uses `6184be86`'s unchanged f19 compiled source;
candidate B is `6105d85d…`. Both were built in the same isolated root with the
same flags and tools. Each matched the original oracle over all 4,200 steps.
The candidate passed fresh native/release/sanitizer/lint gates, all 11 owning
phases in each native check, and 328 operations / 89 traces / 22 admission cases.
Independent source review required no new permanent scenario.

Gameplay30 was the predeclared primary, legacy small-world the additional check.
Each ran A/B/B/A, 350 warmup plus 700 measured steps per process, with the same
kernel, inputs, Node 26.13.1 and whole-command boundary. These are individual-run
ranges from two processes per role, in milliseconds:

| World / role | Mean | P95 | P99 | Maximum |
| --- | ---: | ---: | ---: | ---: |
| Gameplay30, A | 0.646–0.659 | 2.612–2.613 | 3.495–3.636 | 10.556–10.568 |
| Gameplay30, B | 0.647–0.658 | 2.626–2.655 | 3.486–3.593 | 10.556–10.666 |
| Legacy 64, A | 4.187–4.250 | 6.946–7.264 | 8.034–8.201 | 8.326–8.763 |
| Legacy 64, B | 4.199–4.227 | 7.108–7.114 | 8.057–8.207 | 8.428–11.663 |

All eight runs matched final checkpoints, work and all 14 block workloads; none
exceeded 100 ms. The primary's mean-of-run-means falls only 0.014%, inside A's
1.97% repeat spread; both B means do not beat both A means. Both B primary P95s
are above both A observations. Legacy's 0.13% lower mean is inside its 1.50% A
spread, and B2's whole maximum exceeds both A maxima. These observations do not
establish a causal speedup or slowdown.

The single candidate is **rejected** and discarded. The finite screen stops here,
with no broad 100/192 or TS/Rust timing rerun. Production source and all six
baseline registry events remain unchanged, retaining `numeric-v4-thinlto` and
`478edd7c…`. Source/safety and actual-result/report reviews independently cover
this closure. Raw gates, frozen sources/artifacts, traces, screens and reviews
are under `.out/cpp-quest/outcome-space-20261115/`. Hardware cache-hit rates were
not measured, and no allocation improvement is claimed for this trial.

### Rejected C++ optimization: compact Job cohort — 2026-11-15

The bounded candidate replaces the frozen full-Job vector and runnable-ID hash
set with one sorted cohort containing ID, original slot, readiness and runnable
flags. Original slots expire before completion; live-ID lookup and numeric sort
remain. The only production diff is `advance_runtime.cpp`, +32/-20 lines. Fresh
Thin control A `ac15a896…` uses the unchanged `f19aa6bf` source; B is `a5f50daf…`.
These are experimental roles, not replacements for the registered `478edd7c…`.

Both images matched the original oracle over all 4,200 steps separately. The
candidate passed fresh native/release/sanitizer/lint gates, all 11 owning phases
in each native check, and 328 differential operations across 89 traces plus 22
admission cases. Independent source review found no P1/P2 for admitted Engine
sessions. No new permanent scenario was needed.

The predeclared screen uses completion-heavy legacy small-world as its primary
and gameplay30 as its ordinary-world check. Each ran A/B/B/A with the unchanged
kernel, inputs, Node 26.13.1 and whole-command boundary: 350 warmup plus 700
measured steps per process. Ranges below are the two individual runs per role,
including individual-run percentiles, in milliseconds:

| World / role | Mean | P95 | P99 | Maximum |
| --- | ---: | ---: | ---: | ---: |
| Legacy 64, A | 4.252–4.350 | 7.188–7.198 | 8.159–8.197 | 8.788–9.168 |
| Legacy 64, B | 4.268–4.567 | 7.165–7.613 | 8.156–8.462 | 8.660–9.953 |
| Gameplay30, A | 0.661–0.673 | 2.589–2.654 | 3.534–4.012 | 10.569–10.697 |
| Gameplay30, B | 0.656–0.674 | 2.639–2.688 | 3.529–3.698 | 10.597–10.825 |

All eight runs matched final checkpoints, work and all 14 block workloads;
none exceeded 100 ms. Legacy starts with 220 Jobs and completes 70,120 during
700 measured steps; gameplay30 starts with 30 and completes 48. The primary's
mean-of-run-means is 2.71% worse; both B means do not fall below both A means,
so the acceptance rule fails. Gameplay30's 0.32% lower mean lies inside A's
1.79% repeat spread. This does not establish a causal algorithmic slowdown.

Four separate aggregate profiles cover 1,050 steps each, including warmup, and
retain matching checkpoints and completion counts: 105,000 per legacy process,
72 per gameplay30 process. Their allocation deltas are:

| World | Logical requests A → B | Logical byte traffic A → B | Upstream allocations A → B |
| --- | ---: | ---: | ---: |
| Legacy 64 | 18,093,172 → 17,853,772 | 7,959,417,396 → 7,938,744,996 | 5,737 → 5,736 |
| Gameplay30 | 2,298,688 → 2,261,938 | 1,487,399,408 → 1,484,845,808 | 1,423 → 1,423 |

Logical requests fall 1.32%/1.60%; upstream byte traffic is
402,618,880 → 402,536,936 and 74,095,504 → 74,095,504 respectively. These are
instrumented pool counters and cumulative traffic, not resident RAM or a latency
gain. The saved requests do not establish useful whole-command improvement.

The candidate is **rejected**. The finite experiment stops after one variant;
there is no second variant or broad 100/192 timing run, and no TS/Rust performance
rerun. Production source and all six baseline registry events stay unchanged.
Raw gates, frozen sources/artifacts, traces, screen results, allocation profiles
and the decision are under `.out/cpp-quest/job-cohort-20261115/`. Hardware cache
hit/miss rates were not measured.

### Final C++ profiling and allocation attribution — 2026-11-15

The fresh default image `438ec6d5…` completed two separate gameplay30 profiles,
each with 1,050 steps and the exact expected checkpoint. These profiles diagnose
the accepted source; their instrumented times are not new benchmark results or
an advance of the measured `478edd7c…` baseline.

Aggregate instrumentation recorded the following inclusive totals. Parents and
children overlap, so the rows must not be added:

| Operation | Calls | Total milliseconds |
| --- | ---: | ---: |
| Tick | 1,050 | 321.086 |
| Item intervals | 1,050 | 318.907 |
| Validation | 1,050 | 148.552 |
| Outcomes | 412,250 | 114.993 |
| Conditions | 184,758 | 45.465 |
| Query | 227,802 | 34.225 |
| Event projection | 1,050 | 19.914 |
| Move | 6,240 | 8.700 |

The pool received 2,298,688 logical allocation requests and 2,298,477
deallocations. Its upstream resource made 1,423 allocations and 1,361
deallocations. Their live-byte deltas were 483,520 and 2,269,776 bytes
respectively. The 1,487,399,408 logical allocated bytes are cumulative traffic,
not resident memory. These counters omit allocations outside the instrumented
resources. Pooling reduces upstream traffic; it does not establish an
allocation-free tick. Item/handle/Counter/schedule/Job sizes were
64/8/24/24/40 bytes. The rejected pool variants did not improve latency.
Aggregate receipt: `.out/cpp-quest/final-numeric-profile/aggregate-20261115-final/`,
`0da35f992a919036…`.

Time Profiler captured 850 weighted sample rows. Of these, 503 rows with weight
503 million lie below the native Node-API command callback, including its input
decode and output encoding. Schedule advancement accounts for 59.6% of that
weight inclusively, Outcome plans for 46.1% and validation for 24.1%; these
overlap. The sampled leaf `_platform_memmove` accounts for 8.5%, not all copying
cost. No hardware cache-hit/miss rate was measured.

Apple `atos` reported DWARF bounds errors and failed the required source-line
check. The original pipeline receipt remains **FAIL**, even though all eight
child commands and the 1,050-step runtime completed successfully. Offline LLVM
analysis of the retained trace resolved functions for 486 of 487 unique native
PC offsets and source lines for 472, retaining 1,742 inline frames. Three actual
sample PCs were checked against Outcome, Condition and Runtime source lines.
LLVM DWARF verification reported zero errors and 138 name-index coverage
warnings. This establishes usable offline attribution; source lines in the
Instruments GUI remain unverified. The independently recomputed offline receipt
is `.out/cpp-quest/final-numeric-profile/offline-final/receipt.json`,
`e85df8eb959fd46a…`; review `3395dffcbf59a79f…`.

`argc cpp-symbolize` provides the same offline lookup for paired native addons:
it checks the archived manifest/binary/dSYM, rejects an active build lock and
verifies the manifest again after one ordered LLVM batch. Its seven actual CLI
checks passed, including tampered bytes, invalid input and unsupported core
executables. This command supports the generated `serakki-engine.node` image;
it does not promise relative-address lookup for arbitrary Mach-O executables.
Proof: `.out/cpp-quest/cpp-symbolize-current/proof4/receipt.json`,
`6123d75123c382eb…`, independently reviewed with the offline analysis above.

The final image also passed the actual Electron 45.2.3 utility host. Two fresh
utility processes executed five commands across new/start and restore scenarios,
with exact TS checkpoint, reply and ordered-event comparison. Restore IDs exceed
32 bits. Invalid UTF-8 was caught across the real transferred MessagePort, and
the same child subsequently initialized successfully. Both children exited once
with code zero after port closure, without a forced kill. All 675 recorded inputs
matched before/after and at independent review. This is an integration smoke,
not a new timing run, renderer/IPC-broker/GPU test, packaged-application proof or
Windows verification. Native `free()` ownership follows the unchanged production
close handler; the test does not instrument its call count. Evidence:
`.out/cpp-quest/final-numeric-electron-host/receipt.json`, `1e0616bca02f2481…`;
independent bounded runner/artifact review `2789260e77d641d4…` reuses the
byte-identical previously approved driver.

### Local integration closure — 2026-11-15

The complete `mise exec -- argc check --project game/serakki --project
game/serakki-mini` passed with no skip flags: **830 test files and 2,477 tests**,
all four TypeScript programs, public web and Game desktop builds, compiled
Serakki/Mini content preparation, dependency checks and zero code clones.
All 4,489 recorded source/SDK/patch inputs and 21,103 authored files matched
before and after. This local gate used macOS arm64 and mise Node 26.13.0;
the latency measurements above retain their actual Homebrew Node 26.13.1 epoch.

Closing fixes restored numeric UID premises in raw URL/JSON fixtures and the
compiled-config producer boundary. External overlay provider names remain opaque
text. Shared project admission and creation-search policies now serve both Studio
hosts. The native inventory-cancellation test selects the actual numeric media
path. Existing Router patches were missing from this isolated dependency install;
the ordinary pinned `argc install` restored all three declared patches without
changing the installer, package manifest, lockfile or patch definitions. The
unchanged rejected-navigation/accepted-neighbor regression then passed. The
28 affected closing cases passed separately and in the full suite. Earlier failed
receipts remain preserved, including the pack fixture's two initially uncollected
cases; no new timing or baseline promotion follows from these integration checks.

Evidence: `.out/cpp-quest/final-repository-check6/`, receipt `9fd499dc73eda7c2…`.
Independent reviews cover the final source changes, native/profiling proofs and
closing fixture boundaries. This is local source/build and native-filesystem
validation. Packaged gameplay, a full Mini/Serakki playthrough, GPU/renderer
behavior, Windows execution and release/deployment remain outside this gate.

### Accepted C++ optimization: program-specific index preparation — 2026-11-15

Each immutable compiled Outcome program now records whether its body may benefit
from shared Board membership. Only that program requests preparation before
copies; unrelated definitions no longer force it. Consumers retain their lazy
fallback. The baseline is scratch `9590baa6…`; the accepted candidate is
`f238db07…`. The added owning Output test also verifies retained results after
Engine destruction, balanced logical allocations and final resource release.

Before this series, two workload-reader schemas were moved outside the event
loop. Validation, counting and timing boundaries remain the same, but this is a
new harness epoch: **both C++ images were freshly measured with `a10f5038…`**.
Differences from the earlier `03c54fe3…` tables are not credited to C++ changes.
No TS or Rust timing was repeated. Each world again ran A/B/B/A, 350 warmup and
700 measured steps per process, on the same Node 26.13.1 and input bodies.

Whole-command milliseconds, with mean reduction calculated from the two run
means and P95 kept as individual-run ranges:

| World | Previous mean | Accepted mean | Mean reduction | Accepted P95 |
| --- | ---: | ---: | ---: | ---: |
| Legacy small-world, 64 Spaces | 5.039–5.162 | 4.281–4.346 | 15.43% | 7.083–7.305 |
| Gameplay, 30 Spaces | 0.723–0.730 | 0.667–0.678 | 7.41% | 2.610–2.867 |
| Gameplay, 100 Spaces | 5.575–5.631 | 4.998–5.008 | 10.70% | 20.449–20.547 |
| Stress, 192 Spaces | 55.113–55.953 | 48.769–48.842 | 12.11% | 173.508–174.229 |

Core-mean reductions were respectively 18.40%, 9.65%, 13.09% and 13.12%. Both B
means fell below both A observations in every world, beyond the A-repeat mean
spreads of 2.44%, 1.09%, 1.00% and 1.52%. There is no repeated mean/P95 regression
in legacy/30/100 under the predefined rule. Individual core P95s in 30/100 varied
in opposite directions: one B exceeded the A maximum by 0.0158/0.0569 ms while
the other B fell below both A observations. Whole P95 in 100 overlaps A. These
are not uniform P95 wins.

At 100 Spaces both candidate runs observed **0/700 steps above 100 ms**, with
maxima 98.560 and 99.372 ms; A had 4/700 in each run and maxima about 203 ms.
This is an observed workload result, not a deadline guarantee. At 192 Spaces
70/700 steps still exceed 100 ms (10%), while maxima fall from about 2,113 ms to
1,009/1,011 ms. Legacy B2 has one worse whole maximum, 14.724 ms versus A
13.425–13.680 ms, at logical step 718; its core sample is 8.079 ms. The cause
of that remaining non-core delay has not been profiled.

All 16 processes passed their exact final checkpoint and total/14-block work
checks. Independent review recomputed 11,200 samples at each timing boundary,
224 blocks and all raw hashes, then matched 6,221 current source/artifact/proof
pins without drift. Release, ASan/UBSan and full native lint passed, including
the new lifetime assertion. The 328-operation numeric corpus passed; a separate
single-image comparison matched all 4,200 complete checkpoint/reply hashes
against immutable V1. None of these claims includes IPC, rendering, host saves,
measured cache-hit rates or a complete repository test-migration result.

Raw results: `.out/cpp-quest/cpp-rolling-timing/broad4-priming-20261115/`, receipt
`a139865fd290be74…`, independent review `9963f48d483452fa…`. The registry now selects
`numeric-v3-program-priming`; all 196 local native as-built inputs and the paired
image/dSYM remain preserved.

### Rejected C++ trial: pooled Board shared owner — 2026-11-15

Only Board membership's shared control block moved to the existing pooled
allocator. Release, ASan/UBSan, full native lint, the 328-operation corpus and
all 4,200 checkpoint/reply comparisons passed. Its 30-Space A/B/B/A screen used
accepted `f238db07…` against `93f77ee9…`, both with the same `a10f5038…` kernel.
Whole-command means were A 0.651/0.664 ms and B 0.648/0.659 ms: a 0.60%
reduction, inside the A-repeat spread of 1.98% relative to the A-pair mean.
Core means similarly differed by 0.76% against a 2.31% A-repeat spread.
This is **flat under the predefined rule**, not evidence of a throughput win.
No broad timing matrix ran; the exact two source changes were reverted and
`f238db07…` remains the baseline. Independent review recomputed all four runs,
2,800 samples per boundary and 56 workload blocks, and verified 6,215 pins at
the pre-revert closure. Raw results: `.out/cpp-quest/cpp-rolling-timing/screen30-pooled-owner-20261115/`,
receipt `cb464353c5a6ee82…`, review `3c6ce56514d503cd…`.

### Rejected C++ trial: larger standard-pool limit — 2026-11-15

The pool's `largest_required_pool_block` changed from 64 KiB to 2 MiB;
`max_blocks_per_chunk` remained 256. This is a limit on requested allocation
sizes served by the pool, not a fixed 2 MiB chunk. Only that constructor changed,
on accepted `f238db07…`, without the rejected shared-owner change above.
Release, ASan/UBSan, full native lint, the 328-operation corpus and all 4,200
checkpoint/reply comparisons passed. A/B/B/A again used common `a10f5038…`,
Node 26.13.1 and the same 30-Space input, 350 warmup plus 700 measured steps.
Whole-command means were A 0.652/0.661 ms and B 0.662/0.667 ms: B's pair mean
increased by 1.24%; core increased by 1.71%. Both B means exceeded both A means
at each boundary. **No target-workload win: rejected**, with the single source
change reverted and `f238db07…` retained. No broad matrix or current RSS benefit
was measured. Historical allocation observations are not substituted for speed.
Independent review checked 2,800 samples per boundary, 56 work blocks and all
6,231 pins before the revert. Raw results: `.out/cpp-quest/cpp-rolling-timing/screen30-pool-threshold-20261115/`,
receipt `008cbc196a504318…`, review `104aea0cbf6b1b4c…`.

These two consecutive nonwinning screens canceled the optional further layout
variant under the finite plan. ThinLTO and the final profile/lifetime checks are
reported above. No further pool variants are planned.

### Accepted C++ optimization: reusable full validation — 2026-11-15

Three flat PMR tables reuse validation capacity across commands. All validation
phases, error priority and diagnostics remain enabled. This variant passed native
release, ASan/UBSan, full clang-tidy and the numeric 328-operation corpus. In
separate native processes, all 4,200 complete checkpoint-byte and ordered-reply
value hashes matched immutable V1, including signed-zero witnesses. This reuses
the original TS oracle transitively; no new TS or Rust timing was run.

The same frozen `03c54fe3…` executable kernel, four input bodies and Node 26.13.1
compared V1 `ca1488a9…` (A) with scratch `9590baa6…` (B), A/B/B/A per world.
Every run used 350 warmup and 700 measured steps. Values below are **whole-command
milliseconds**; reductions compare the arithmetic means of the two run means,
while P95 remains a range of individual-run percentiles.

| World | Previous mean | Accepted mean | Mean reduction | Accepted P95 |
| --- | ---: | ---: | ---: | ---: |
| Legacy small-world, 64 Spaces | 5.546–5.634 | 5.414–5.451 | 2.81% | 11.304–11.502 |
| Gameplay, 30 Spaces | 1.012–1.031 | 0.813–0.826 | 19.81% | 3.572–3.632 |
| Gameplay, 100 Spaces | 6.890–6.936 | 5.985–6.009 | 13.25% | 21.638–21.753 |
| Stress, 192 Spaces | 60.588–61.836 | 56.421–56.851 | 7.48% | 203.801–203.914 |

Core-mean reductions were respectively 3.56%, 24.36%, 15.48% and 8.06%. Both B
means and P95s fell below both A observations in every world. The 30-Space target
improved beyond its 1.87% A-mean spread; legacy/30/100 showed no repeated
mean/P95 regression, satisfying the predefined acceptance rule. The 192-Space
P95 difference is smaller than its A-repeat span, so it is not a robust tail-gain
claim. At 100 Spaces 4/700 measured steps still exceed 100 ms; at 192 it remains
70/700 (10%). Accepted 192 maxima are 2,109 and 2,094 ms. The large spikes remain.

The broad matrix completed 16/16 processes. Independent review recomputed
11,200 core and 11,200 whole samples, checked 224 workload blocks, all raw hashes
and 5,333 source/artifact/proof pins with no drift. Every final checkpoint and
per-block/total workload matches the original oracle. These are headless command
measurements with the same exclusions and desktop/platform limits above.

Raw results: `.out/cpp-quest/cpp-rolling-timing/broad4-scratch6-20261115/`, receipt
`bcf370fadba483a3…`, independent review `dce3aa3e93c299a2…`. The append-only registry
now selects `numeric-v2-validation-scratch`; all 196 local native as-built inputs
are preserved, alongside the paired image/dSYM and separately corrected nonlinked
owning test. Original and numeric-epoch anchors remain intact. This is the
predecessor of the program-specific variant reported above.

## Numeric variant: immutable Board topology — 2026-11-14

The numeric UID/RNG/Space variant is integrated. Its results must not be
compared with the legacy string-contract continuation below as a language
speedup. The bounded numeric parity, baseline matrix and local integration
closure are reported above.

The first measured static-data change prepares each Space's playable cells and
ordered neighbors once. Compiled packs carry dense playable membership, borrowed
cell positions, CSR edge offsets and one flat numeric array of destination/corner
triples. TS Move reads those spans and checks live occupancy; there is no runtime
result cache or invalidation mechanism in this experiment.

On the same Apple M3 Max arm64 host, actual Node 26.13.1, one bounded pure-TS Move
microbenchmark compared the exact `8052055b4` planner with the prepared planner:

| Scope | Previous geometry work | Prepared flat topology |
| --- | ---: | ---: |
| Mean per call across timed batches | 20.618 µs | 11.096 µs |
| Median batch mean per call | 19.988 µs | 11.184 µs |
| Timed batches | 32 | 32 |

The mean decreased by 46.18% in this workload. Each of 16 ABBA blocks used eight
passes over the same 64 queries: nearest-target and wander on open/masked 17×17
and 21×21 geometry, including crowded claims. Each backend first received 1,024
warmup calls. Both timed roles include the same result-checksum driver; topology
preparation is excluded. One A batch was slower than its peers; the median still
shows the scoped improvement. These are batch means, not individual-call tail
latencies, a full Tick result, native performance or measured cache-hit rates.

Separately observed one-time preparation took 0.077–0.301 ms per sampled geometry;
the corresponding serialized topology bodies were 23,291–55,533 bytes. These are
startup samples and JSON byte counts, not a retained-heap or RSS measurement.
All 64 complete results, frozen inputs and source hashes matched before/after.
Independent review checked the source, driver, raw rows and arithmetic. Existing
Move regressions plus compiled-table admission passed three focused tests;
5,318 complete differential results matched across 2,659 geometries. A narrow
14-root TypeScript program subsequently reported zero total diagnostics.

Evidence is under `.out/cpp-quest/static-project/`: `source-receipt.json`
(`5de9c65c…`), `integration-receipt.json` (`d6cd89bb…`), `ab-preparation.json`,
`ab-result.json` (`46fc68f9…`), `differential.log` and `typecheck-repair.log`.
The precomputed topology is integrated in TS. Rust and C++ still derive their
Move neighborhoods and mask membership at runtime; no native CSR gain is claimed.
The later native whole-engine measurements and complete local gate are reported
above. This original TS Move microbenchmark does not establish native performance,
runtime position packing or other flattening gains.

## Legacy string-contract C++ whole-world experiments — 2026-11-14

The last measured C++ in this epoch combines Material preparation, the Item
identity index and streaming output: **12.58 ms whole-call mean versus the
matched Rust 13.85 ms**,
a **9.18% lower mean** in the legacy 64-Space case. Rust still has the better
whole-call P95, **18.19 versus 18.77 ms**. This is one synthetic case and one
Rust/A/B/B/A/Rust block, not a general language or 192-Space budget result.
The streaming source is `9f56b031f`, integrated as `6a4991332`; its matched
experiment and memory limits are below. Different experiments retain their own
source, artifact and Node versions.

The first independent C++ engine is **about 1.87× slower than native Rust** in the
matched `small-world` continuation. C++ beats TS in this case, but the language
rewrite alone does not achieve the performance goal. This is the initial measured
baseline; no C++ optimization win or 192-Space budget claim follows from it.

The clean measured source is `44ae21547a76dd79c7c3d74e78922e3d337fa2e4`.
All three engines advance every initialized step-start Space each 100 ms step.
This replaces the older background cadence used by historical sections below;
their latencies are not a before/after comparison against this run. Subsequent
Runtime record-order repairs are outside this timing cut.

Measured on Apple M3 Max, 16 CPUs (12 performance, 4 efficiency), 48 GiB,
macOS 27.0.1 arm64 / Darwin 27.0.0, Node 26.13.1, en-US, AC power. C++ uses pinned
LLVM 23.1.5, C++23, `-O3 -DNDEBUG -ffp-contract=off`, debug symbols and frame pointers,
with macOS SDK 27.2 headers and the system libc++. This baseline has no C++ LTO;
Rust's release profile already enables LTO. The same-source C++ ThinLTO experiment
is reported separately below.

The legacy synthetic `small-world` has 64 Spaces, 2,152 Items and 784 active owners.
It mixes 17×15, 13×11, 11×9, 9×7 and 7×5 Boards. Its 100 ms movers and short Jobs
are deliberately harsher than the agreed ordinary 1.5–2 s movement and 30–120 s
production. Representative Mini/Serakki profiles and 100–192 Space scaling remain
to be measured.

Three fresh processes per backend rotate TS/Rust/C++, Rust/C++/TS, C++/TS/Rust.
Each runs 350 warmup and 700 measured steps from one common post-setup checkpoint,
revisions, reset gameplay seed and fresh identity namespace. Every backend occupies
each process position once; this is not all six possible predecessor orders.
The table gives the range across the three process summaries, not pooled
percentiles or confidence intervals. Milliseconds per step:

| Engine | Core mean range | Core P95 range | Core P99 range | Largest core step | Snapshot mean range | Core >100 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| TS | 34.85–35.89 | 52.84–55.24 | 60.02–62.53 | 77.93 | 39.73–40.82 | 0/2,100 |
| Native Rust | 10.45–10.50 | 14.17–14.27 | 15.27–15.92 | 18.54 | 13.65–13.70 | 0/2,100 |
| Native C++ | 19.60–19.63 | 27.14–28.00 | 31.70–32.18 | 46.52 | 33.00–33.02 | 0/2,100 |

Core is TS `advanceRuntimeElapsedFx` versus native `Engine.apply`, including native
request decode and candidate validation. The snapshot adapter additionally projects
and serializes complete State and parses the response in JS. Both timings share
that snapshot-processing loop; serialization/allocations can affect the next core
sample. Reader checks, differential comparison, Worker/client queries, rendering
and host saves are outside the timer. These are headless continuation results,
not isolated bare-kernel or production host latency.

Before timings, each native independently matched TS State, commit sequence and
ordered events after all 1,050 steps. Every measured process retained the same
final State and work totals: 106,400 Moves, 53,200 interactions, 70,120 completed
Jobs and 147,120 hits. Separately, the C++ milestone passed 606 shared TS/native
operations, release native regressions, ASan/UBSan native regressions, complete
authored clang-tidy/format checks and Node boundary/lifecycle probes. These bounded
proofs do not establish every admitted edge: lone UTF-16 surrogates and the then
known record/alias edge differences remain explicit parity work.

### Initial C++ profile and allocation evidence

A separate Time Profiler run used the frozen C++ artifact and common input above,
again matching the final State and work. Its 20,716 ms of sample weights under
`Engine::apply` cover warmup plus measured steps. Leaf weights attribute 16.9% to
`RuntimeState::item`, 15.6% to `IdentityText` equality, 9.7% to `memcmp` and 8.3% to
hash-table insertion. Inclusive `RuntimeState::find_item` accounts for 24.4%,
Material resolution 16.3% and Move 15.5%; inclusive categories overlap. This shared
lookup serves both ID-only and exact `(ID, UID)` calls; samples do not distinguish
their runtime arguments. ISAAC construction
is 3.2% of leaf weights. These samples identify candidates; they are neither exact
instruction costs nor cache-hit ratios.

Software scopes over the 700 measured steps report about 9.36 ms/tick in Job
completion, 8.47 ms in Intervals, 3.44 ms in Move, 3.63 ms in Material allocation,
0.71 ms in validation and 0.41 ms in event projection. Nested scopes overlap and
must not be summed. The explicit query scope has no calls in this workload, so
this profile does not measure the planned adventure query workload.

The same 700 steps make about **105,875 logical pool requests per tick** and
**46.4 upstream allocations per tick**, with about 1.10 MB of upstream allocation
traffic per tick. The pool is therefore not yet meeting the rare-allocation goal.
At both measured endpoints, upstream live storage is 3,567,344 bytes and its peak
is 4,304,672 bytes; logical live requests rise from 1,111,505 to 1,200,433 bytes.
Process RSS rises from 92.6 MiB at step 50 to 167.3 MiB at step 1,050 and includes
V8, JSON and allocations outside this pool. These observations do not establish
a native leak or a completed long-run memory stability proof.

The Material and Item lookup experiments motivated by these samples are reported
separately below. Their measured gains require the same outputs/work, independent
review and uninstrumented matched timing; the profile alone does not establish them.

Evidence: `.out/engine-cpp/benchmark/2026-11-14T05-40-18.070Z/` contains the frozen
bundle, both native artifacts, common input, preflights and all nine raw results;
its source/input hash is
`0577020dc4f2ca584f784c7b9ef3402d5d584ee1871b962f510e55e20aaae855`.
The final State hash is
`0b3aefa62a6a8cfb38fb2f72af909df91b79c5f3c8ac3d37d723dff02e7fa575`.
`.out/cpp-quest/baseline-profile/` retains the separate trace, exported samples,
software counters and before/after artifact receipt. Historical measurements
below retain their own source, cadence and host boundaries.

### ThinLTO-only experiment

The observed C++ core mean fell by 11.08% with `-flto=thin`; the whole timed call
fell by 1.70%. Engine and test source remains `44ae21547`. Only the two build/docs
paths committed as `1c18aef7e0ea8ce7fad2ff7bd22743e90e8fcec4` changed; the option is
integrated on this branch as `3cd5ec859`, with default `off` retained. Both variants
use the pinned Clang 23.1.5/Apple linker/libLTO pair, SDK/system-libc++ pair,
`-ffp-contract=off`, symbols and frame pointers. An actual two-translation-unit
link/run, release units and 606 shared TS/C++ operations passed for both modes.

Each cell is the mean of three fresh-process means with 350 warmup and 700
measured steps per process. Each block also has independent native/TS 1,050-step
State/sequence/ordered-event preflights. Milliseconds:

| Backend | Off core | Thin core | Off whole call | Thin whole call |
| --- | ---: | ---: | ---: | ---: |
| TS control | 35.416 | 34.965 | 40.427 | 39.942 |
| Rust control | 10.703 | 10.590 | 13.915 | 13.806 |
| C++ | 19.657 | 17.480 | 33.036 | 32.474 |

The outer block order was Off→Thin, with no thermal counterbalance. TS core also
fell by 1.27% and Rust by 1.05% in the later block. Normalizing against Rust gives
a 10.13% C++ core improvement and only 0.93% for the whole call (0.51% against TS).
The C++ call-minus-core gap rises from 13.379 to 14.994 ms; these data do not
attribute that difference to projection, DOM construction, encoding or JS parsing.
The observed whole-call change does not establish a broad throughput gain.

Both blocks use exactly the same non-C++-artifact inputs, runner bundle, source
map and checkpoint (`d2d811f7f3e7cbe08abebd9f0209a2eeefe22af7ea57b3ebcdf79554c0871dbd`).
Work and final State hashes match the baseline above. The off artifact is
`87a786861f95a928c331d04b277e94ac32c719b101b83ac0daa8a7f37836e7ca`;
Thin is `f703f5a5580c8a176c1355e21084ab40f73025562d23581acc8dc163b9cf2148`.
Raw runs are `2026-11-14T06-59-45.914Z` and `2026-11-14T07-08-41.413Z` under the
experiment worktree's `.out/engine-cpp/benchmark/`. Its
`.out/cpp-quest/lto/{receipt,comparison}.json` retains the complete binding.
Source and all 18 raw results were independently reviewed. This predates later
record/private-storage/material/index changes and establishes no new Thin ASan,
Windows, production host or 192-Space result.

The frozen Thin artifact has function symbols but no resolvable source DWARF:
65 OSO records have empty paths, its debug map has no object entries, and
`dsymutil --no-output` reports no debug symbols. Source-line and optimized-inline
attribution are therefore unproven for this artifact. Retaining the LTO objects
and a matching dSYM is a separate build repair; default `off` remains unchanged.

### Material candidate preparation

The isolated three-path change `68b49e252` (integrated as `a1818228b`) prepares
exact-ID representatives only for filtered, ordered material candidates. It
removes the old all-world identity-map prepass for every input resolution while
preserving occurrence preference, disjoint matching, external plan IDs and
first-live held-payment admission. The production delta is only
`production_input/service/line_inputs.cpp`; the other two paths extend existing
allocator/runtime proofs. Source digest is
`2c5edf0bf9b79a771b9dc3cdb8a68688afd3ac4103fba4470db9bf2329413340`.

The control starts at `44ae21547`; the candidate adds only the three-path delta
above. Both use off/O3, Node 26.13.1 and the frozen common input/bundle above.
Each of four fresh processes runs
350 warmup plus 700 measured steps in A/B/B/A order. Pooled 1,400 observations
per variant give descriptive nearest-rank tails, not a confidence interval:

| Material variant | Core mean | Core P95 | Whole-call mean | Whole-call P95 |
| --- | ---: | ---: | ---: | ---: |
| All-world preparation | 19.740 | 27.734 | 33.206 | 43.639 |
| Selected candidates | 16.559 | 24.482 | 30.141 | 40.797 |

Core mean falls **16.12%**, whole-call mean **9.23%**. Both chronological pairs
and all 14 aligned 50-step blocks improve. Every complete Applied value matches
through all 1,050 steps; aggregate operation calls/work, final State and measured
work totals also match. Release, ASan/UBSan, complete lint and 606 TS/C++ operations
including 88 recorded operations pass. This is one legacy 64-Space case.

Over the same 700 accepted steps, logical pool allocation requests fall from
74,112,769 to 13,856,769 (**81.30%**), and requested bytes from 9,325,773,202 to
6,433,709,202 (**31.01%**). These count pool requests, not physical heap allocations
or exact map nodes. Upstream allocations fall from 32,491 to 4,491, and allocation
traffic from 767,682,520 to 284,738,520 bytes. Upstream live bytes are flat across
each run's measured endpoints, 3,567,344 for A and 3,468,896 for B. Logical live
payloads and layout/population counts are unchanged. Sampled RSS is slightly
higher for B; there is no demonstrated RSS, live-State footprint or leak win.

The frozen A artifact is `c9d5f7277d483951dcc50e263bc492272e6c21c557be4817c550068c7702f447`,
B is `0e24f768eabd4a4375c4c2e37f096235a17a84a94e5a31cd305adf372f14ed67`.
The material worktree's
`.out/cpp-quest/materials-ab-2026-11-14T08-45-48.814Z/receipt.json` and
`materials-ab-analysis.json` bind raw results, exact source, scripts, Node and
artifacts before/after. Source, executable gates and raw evidence were independently
reviewed. This experiment excludes later Item-storage, index and Rust repairs.

### Snapshot-owned Item lookup

The reviewed six-path change `cea187f0d` (integrated as `c7b8f0b63`) replaces
repeated canonical Item scans with a lazily built hash table and same-ID links.
Each snapshot owns its metadata header and shares immutable COW pages; there is
no shared mutable lookup or copied identity string. Full text equality resolves
hash collisions. Canonical alias order, exact `(ID, UID)` lookup, slot reuse,
ID/UID rewrites and rejected-draft isolation retain their existing meaning.
The included page-array move fix preserves copy accounting. The six-source digest
is `976a5d6ad251a1d652bc9d9ce0c313e0758be15f08ef92949ff2bba281b0360c`.

This separate experiment uses fresh no-index source `3cd5ec859`, the index
candidate above, off/O3 and pinned Node 26.13.0. A freshly built Rust control
includes the reviewed record representation and finite-admission repairs.
It uses the same legacy input and frozen bundle, with fresh processes ordered
Rust/A/B/B/A/Rust. Each variant has 1,400 measured observations:

| Item lookup variant | Core mean | Core P95 | Whole-call mean | Whole-call P95 |
| --- | ---: | ---: | ---: | ---: |
| Canonical scan | 19.618 | 27.614 | 33.132 | 43.832 |
| Snapshot index | 12.322 | 17.904 | 25.735 | 33.498 |
| Current Rust control | 10.775 | 14.392 | 13.933 | 18.204 |

Index core mean falls **37.19%**, whole-call mean **22.33%**; all 14 aligned
blocks improve. C++ is still **1.14× slower in core and 1.85× in the whole call**
than current Rust. All measured work/final hashes and every complete Applied
value through the 1,050-step equality pass match. Release, ASan/UBSan, full lint,
606 TS/C++ operations and a separate direct-core sanitized replay of 827 calls
(606 applies, 69 frees; the capture footer reports zero live Engines) pass for
the exact source.

The index costs memory. Its 4,096 eight-byte buckets and 2,153 four-byte links use
41,380 raw bytes, excluding headers/page rounding. Logical live storage grows
43,136 bytes at both measured endpoints, upstream retained storage 195,656 bytes.
Logical requests rise from 74,112,769 to 74,520,006 over 700 steps; upstream
allocation count stays 32,491. The candidate builds the lookup once and records
no linear fallback visits in this run. Snapshot-local diagnostic counters exclude
discarded branches; current-array copy counters are not cumulative tick totals.
Sampled RSS is higher, so this is a measured speed/memory tradeoff, not a footprint
win. A real addon mutation also reproduced zero copy bytes before the move repair
and 784 bytes after it, with the same index-key change.

A is `230c137482433c337cb572b455428937a5ae9315fe8cc939aa2d9b7acaf56016`,
B is `12b4bb2140e5444db7d1d7aa98d3769e37b0b2936e3c788c81ff07d1e51038f4`,
Rust is `f6ef822b3154d93c6532f043adc365496963775d9e67d2d9ac502f5328aec7b1`.
The index worktree's
`.out/cpp-quest/index/ab-2026-11-14T08-52-18.814Z/receipt.json` retains raw results
and stable source/artifact/script/input/Node bindings. Independent review verified
all raw summaries and integration. The window coordinated development jobs but
did not isolate the host: observed desktop snapshots include active Serakki
Preview, WindowServer and Codex processes. This and the two-process-per-variant
sample size limit the result. Material/Index/LTO gains from different source cuts
and Node versions must not be added or multiplied; the combined engine is measured
separately below.

### Streaming the complete response

The reviewed 20-path change `9f56b031f` replaces the hot Applied/State/event DOM
projection and dump with domain-owned append operations and one reusable output
buffer per native instance. It retains the complete public snapshot/event payload,
canonical record enumeration and synchronous Node ownership copy. Endpoint State,
Config and event snapshots remain pinned until encoding completes. Cold DOM
wrappers use the same field owners; this is not a reduced-output benchmark.

A is the combined Material/index implementation `c7b8f0b63`; B adds only this
streaming delta. Both use off/O3, Node 26.13.1 and the common prepared input
`d2d811f7f3e7cbe08abebd9f0209a2eeefe22af7ea57b3ebcdf79554c0871dbd`.
The frozen kernel is
`e1008b2f72ec48a97f07dcf5afa26164177bb3892b0fa96993f736ab9bed7f47`.
Six fresh processes run Rust/A/B/B/A/Rust, each with 350 warmup and 700 measured
steps. Pooled 1,400 observations per role give descriptive nearest-rank tails:

| Variant | Core mean | Core P95 | Whole-call mean | Whole-call P95 | Whole-call P99 | Whole-call max |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Combined C++ A | 9.290 | 14.820 | 22.709 | 30.295 | 33.778 | 39.275 |
| Streaming C++ B | 9.148 | 14.638 | 12.575 | 18.766 | 20.885 | 22.524 |
| Current Rust control | 10.690 | 14.318 | 13.847 | 18.191 | 19.876 | 27.984 |

All values are milliseconds; no sample exceeded 100 ms. Streaming lowers the
whole-call mean **44.62%** against the matched combined C++ control. The **1.54%**
core difference is not attributed to output-only acceleration: Rust bookends also
change by 1.62% in core and 1.35% in whole-call mean. The shared text escaper also
runs in seed construction inside core. This single ABBA block has correlated
samples and coordinated development quiet, with desktop applications still active.

All 1,050 complete Applied values match in a separate A/B equality run, preserving
arrays, record order and signed zero. Both timed halves retain the same work,
cohorts and final State. Ordinary measured payloads are exactly 551,438,234 bytes
per variant; measured-envelope totals differ only with timing number spelling.
Release units, ASan/UBSan units, full authored lint, the 606-operation TS/native
corpus and a separate 827-call direct-core sanitized replay pass. Returned output
survives later calls and engine release; the recorded-measured ABI has an
additional actual TS-backed check. Source, gates and raw A/B evidence passed
independent review.

Separate untimed native processes have the same Runtime-pool live/peak and
upstream live/peak bytes: 1,243,569 / 2,517,913 and 3,664,552 / 4,401,880.
These counters exclude old DOM/default-heap allocations. B's final output is
1,048,863 bytes in a 1,572,863-byte buffer with zero byte-buffer growth for that
response; this does not count every scratch allocation. Single final RSS readings
are 166,314,496 for A and 180,404,712 for B and do not establish isolated native
footprint savings or a regression.

Rust and C++ stop the core timer before full State serialization; neither eagerly
materializes the entire portable State DTO inside every timed apply. A narrower
asymmetry remains: Rust captures terminal removal snapshots eagerly, while C++
pins their source for later encoding. Whole-call latency is the common complete
ABI boundary; no measured frequency attributes a core advantage to this detail.

A is `0e8a820c777ca8ef90814af06fc1b3adebc5a7e7ad4e49d2a853a05bf00b7bf7`,
B is `03ed71a3569c0bbad3d80329e6614d9f79625109fbb7ac9f26b607fd45946475`,
and Rust remains `f6ef822b3154d93c6532f043adc365496963775d9e67d2d9ac502f5328aec7b1`.
The streaming worktree's `.out/cpp-quest/streaming-ab/result-receipt.json` binds
all seven successful/stable phase certificates, raw results, the exact input,
Node, scripts and source. It records source digest
`8fe1772b66d33f09257afb2433896e75e0b30715a9323da958f229bae72f21b5`
using compact sorted path-to-SHA JSON. Its semantic gate receipt remains separate.

### Gameplay workload preparation

Commit `709f9dc34ecbcba6ec1c798f4b0af78cdb2e33eb` (integrated as `ac9d0a29f`) adds
three explicit synthetic workload budgets based on the agreed game primitives.
These are prepared and validated inputs, not observed player worlds or performance
results. The seven original authored configurations and checkpoints remain
byte-identical. Direct TS/native preflights have since passed all 1,050 steps for
both Rust and the combined C++ source `c7b8f0b63` on gameplay-30 and gameplay-100,
as well as the legacy small-world case. Each pair retains the same final State,
work and all 14 cohorts. The 192-Space Rust/TS preflight hit its 30-minute watchdog
after at least 950 full-step assertions; this was a timeout, not a value mismatch
or successful certificate. C++192 had not started. Per-case certificates preserve
the three completed cases and all 957 frozen source/input hashes before/after.
A separate TS192 reference capture is in progress; no gameplay timing is claimed.

| Profile | Post-paid Items | Active owners | Moving beings | Fast owners | Production owners / Jobs |
| --- | ---: | ---: | ---: | ---: | ---: |
| gameplay-30 | 2,583 | 1,154 | 120 | 120 | 30 / 30 |
| gameplay-100 | 9,134 | 4,100 | 400 | 800 | 100 / 100 |
| gameplay-192 | 31,057 | 15,536 | 2,304 | 3,840 | 150 / 150 |

Movement runs every 2 s and still reselects local targets. Fast 100/200 ms owners
are capped at 4/8/20 per Board; moving beings at 4/4/12. Remaining active content
uses 1–2 s Counter pulses, 20 s Replace and 15 s local Atmosphere phases. Pulse
gates include actual local Range and Pattern work. Factories cluster in 3/10/15
Boards with 10 owners each: one fuel-consuming courier, seven other 30 s Jobs and
two 120 s Jobs. Couriers are production owners, not moving beings. The 120 s Jobs
are expected to remain in flight after a 105 s continuation; the 30 s Jobs are
designed to exercise both 35 s measured renewal windows. These scheduling
expectations are covered by the completed 30/100 continuations; the 192 case
still requires completion. Rendering and Artwork queries remain excluded.
Fast-owner caps here are per Board and automatic Counter pulses are intentionally
heavy synthetic content; these are not measured frequencies from a played world.

Ordinary profiles use 65% authored fill and 45% activity; the 192 profile uses
70% and 50%, with 16 exceptional 21×21 Boards. Actual ratios include rounding and
the paid fuel removal; detailed per-Board counts and cadence histograms are in
prepared metadata. These profile limits do not restrict the 1..64 Board schema.
Actual schema/Config/paid setup, TypeScript/native-runner typechecks, scoped lint,
dependency graph and eight invalid-input diagnostic probes passed. Final metadata
for 322 Boards also passed the shared identity schema. Evidence remains in the
profile worktree's `.out/cpp-quest/profiles/receipt-final.json` and its linked
prepare/source/byte-continuity receipts.

Subsequent correctness work has closed the recorded Runtime property-order and
finite placement/relocation gaps and encapsulated physical Item storage. The Rust
record repair also changes its DOM/record representation; future comparisons use
a freshly built reference and retain a separate source cut. The lone UTF-16
transport gap, long-run memory checks and actual GameWorker integration remain
open. Material preparation and Item lookup have separate measured wins above;
their combination with streaming now has a matched legacy-case measurement.
Gameplay-profile performance and the 192-Space continuation remain unproven.

## Rust admission and immutable data — 2026-11-08

Measured 2026-11-08 on Apple M3 Max, 16 CPUs, 48 GiB, Darwin 27.0.0 arm64, Node v26.13.0, en-US, AC power.

The new Rust changes lower mean core latency by **22.2% in dense-64**, **20.8% in dense-192** and **25.1% in small-world** versus the newly timed common Rust baseline. Rust after is **0.63× / 0.60× / 0.47×** the frozen TS core latency respectively. The daily-Atmosphere change and subsequent TS A/B performance changes are outside this matrix; later standalone parity evidence does not make this a comparison against latest TS performance.

The common before package is `790ec204b4fac8f8d470a1187ad3061c56e09904`: final Counter/Transfer plus the saved-Counter intrinsic admission fix. The after source is `815f144ff5168690ef10435a42ea2d0b02ff5427` plus the exact eight-file Atmosphere COW delta committed as `1c50e73b78dc8a820a024cde68c012cc5a9b5b4e`. It is built in a detached 815 worktree, excluding the concurrent daily-Atmosphere semantic change and later TS refactoring. Both sides use identical prepared inputs and the frozen TS kernel.

## Source changes

Engine owns immutable Config and its private Runtime. Its first admission is complete; only a successfully admitted immediate predecessor under that same Config permits reusing Item-local Counter/Schedule proofs. Identical Rc Item payloads remain alive on both sides of the comparison. Global ID/Board/Inventory proofs additionally require actual ordered input and registry/navigation equality. Jobs, Atmosphere and scalar references are checked. Provenance adopts after all checks/sequence admission and rolls back with Runtime. Standalone Runtime and direct validation always retain the full fallback.

Rust-specific changes borrow Job owner/ID keys and authored schedule descriptors, allocate duplicate/collision collections only for actual duplicates, and reuse an available candidate population index. ISAAC state shares Rc storage until its first gameplay draw without changing the seed algorithm or draw order. Sparse Atmosphere maps remain shared across checkpoints until actual retarget/progress/cleanup; absent or settled work does not detach them. No interior mutable predecessor payload or address-history cache is introduced.

The Counter intrinsic fix rejects missing/inverted/out-of-range saved bounds after numeric normalization and before hydration identities. Unexpected catalogue identities still belong to later Runtime validation. This fix is already common to both measured Rust packages.

## Core and complete snapshot timing

Milliseconds per 100 ms simulation step. Each scenario/backend has 1400 raw measured samples from two fresh processes. Percentiles are nearest rank; lower latency ratios are better.

| Scenario | TS core mean | Rust before | Rust after | After/TS | Reduction vs before |
| --- | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 27.396 | 22.152 | 17.240 | 0.629× | 22.2% |
| dense-192 | 149.814 | 113.818 | 90.118 | 0.602× | 20.8% |
| small-world | 6.421 | 4.022 | 3.014 | 0.469× | 25.1% |

| Scenario | Engine | Core P95 | Core P99 | Core max | Core >100 ms |
| --- | --- | ---: | ---: | ---: | ---: |
| dense-64 | TS | 61.799 | 98.385 | 141.824 | 13/1400 (0.93%) |
| dense-64 | Rust before | 41.853 | 68.856 | 99.604 | 0/1400 (0.00%) |
| dense-64 | Rust after | 37.471 | 65.779 | 96.176 | 0/1400 (0.00%) |
| dense-192 | TS | 345.822 | 514.856 | 843.627 | 896/1400 (64.00%) |
| dense-192 | Rust before | 254.681 | 409.155 | 846.786 | 595/1400 (42.50%) |
| dense-192 | Rust after | 219.458 | 371.924 | 700.843 | 369/1400 (26.36%) |
| small-world | TS | 10.915 | 14.757 | 20.084 | 0/1400 (0.00%) |
| small-world | Rust before | 6.123 | 7.720 | 9.617 | 0/1400 (0.00%) |
| small-world | Rust after | 5.306 | 6.744 | 8.710 | 0/1400 (0.00%) |

In dense-192, the after mean is 90.118 ms, but **369/1400 steps (26.36%) still exceed 100 ms** and P95 is 219.458 ms. This extreme workload does not consistently meet the step budget.

The complete snapshot adapter includes the core operation, State projection/JSON serialization and JSON.parse. Zod reader validation and event/work accounting occur after the adapter timer; their allocations can affect subsequent samples.

| Scenario | TS snapshot mean | Rust before | Rust after | After/TS | TS P95 | After P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 47.109 | 34.504 | 29.968 | 0.636× | 81.985 | 51.038 |
| dense-192 | 210.070 | 152.821 | 129.721 | 0.618× | 405.218 | 261.093 |
| small-world | 9.625 | 6.185 | 5.191 | 0.539× | 14.578 | 7.585 |

| Scenario | Engine | Core repeat 1 | Core repeat 2 | Snapshot repeat 1 | Snapshot repeat 2 |
| --- | --- | ---: | ---: | ---: | ---: |
| dense-64 | TS | 27.185 | 27.607 | 46.663 | 47.556 |
| dense-64 | Rust before | 21.749 | 22.554 | 33.953 | 35.054 |
| dense-64 | Rust after | 16.939 | 17.541 | 29.484 | 30.453 |
| dense-192 | TS | 151.114 | 148.515 | 210.896 | 209.243 |
| dense-192 | Rust before | 109.132 | 118.505 | 147.781 | 157.861 |
| dense-192 | Rust after | 89.244 | 90.991 | 128.348 | 131.093 |
| small-world | TS | 6.409 | 6.433 | 9.619 | 9.632 |
| small-world | Rust before | 4.022 | 4.022 | 6.188 | 6.181 |
| small-world | Rust after | 3.007 | 3.020 | 5.191 | 5.191 |

Two processes balance order but do not establish a narrow confidence interval. Periodic steps are correlated. The dense-192 before repeats 109.132/118.505 ms show material variation; no significance claim for small differences follows.

## Profiling evidence

All six release-WASM profiles use the same input, work, final State and fourteen cohorts per scenario. Values below are weighted sampled seconds under `Runtime::transact_settled`, over 1050 steps including 350 warmup; request decode and output-copy tails are outside this ancestor. Inclusive owners overlap and cannot be added. Profiles diagnose code, not unprofiled latency or a causal speedup for an individual change.

| Profile stage | dense-64 transaction | dense-64 validation | dense-192 transaction | dense-192 validation |
| --- | ---: | ---: | ---: | ---: |
| Common before 790 | 22.977053 | 8.024337 | 146.894407 | 38.984150 |
| Intermediate 815 | 19.405039 | 3.133160 | 132.023833 | 17.613303 |
| Final 815+COW | 18.501030 | 3.055662 | 110.603373 | 14.243895 |

The remaining named clone/drop loops and string hashing remain visible. Atmosphere COW removes map copies by construction but does not remove Item-vector handle copying. Direct `Rc<Vec<RuntimeItem>>` was reviewed as a possible later step; it has not been implemented or credited here.

## Atomicity and parity

Strict Clippy and 53 native scenarios passed on live 13881+COW and isolated 815+COW. Each also passed 581 standalone WASM operations and 11 raw restore cases with full 3545 input rebinding. After the TS A refactor landed as `ecd1783e9861a21c878fbfc25c2a18f03b7b6c53`, a new 581+11 shadow run passed again (source hash `603966d4df6a25623839d63ca58822e983e31c71699d2638c600fb444737e968`); all native inputs remained identical to the selected native proof. Retained snapshots are independently serialized before later writes; rejected paid candidates and late admission failures retain State, facts, sequence and gameplay entropy while issued identities remain consumed.

All three scenarios passed exact coupled State/sequence/ordered-event comparison after every step: **3150 compared steps**, including warmup. Every timing process also matches world/final-State hashes, work totals and all 14 work/population/batch/cadence cohorts. Raw JSON equals its schema reader result. The common before package has its standalone native/WASM proofs and this end-state/work check; the per-step coupled preflight is the final Rust package against TS.

| Scenario | Spaces | Items | Active owners | Current Items | Background hubs |
| --- | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 64 | 11200 | 5696 | 175 | 63 |
| dense-192 | 192 | 33600 | 17088 | 175 | 191 |
| small-world | 64 | 2152 | 784 | 203 | 3 |

The authored [template](engine-template.json) and [generator](../src/serakki-utils/fn/createEngineBenchmarkConfigFn.ts) at the measured source define the synthetic workloads. TS paid setup creates one checkpoint. Both engines independently resume exact State/revisions with the shared fresh identity namespace and reset gameplay seed; neither is refreshed from the other between steps. These bounded scenarios do not establish parity for all possible inputs. Full authored Config admission is still TS-owned; a lone UTF-16 surrogate remains a known transport mismatch.

## Measurement method and source binding

The completed matrix uses two opposite complete triplets per scenario: TS/before/after and after/before/TS. Each fresh plain production Node process runs 350 warmup and 700 measured 100 ms steps. Nearest-rank percentiles and strict >100 ms counts are pooled from raw accepted samples, never from averages of percentile summaries. Both before and after are newly timed members of this matrix, not historical unpaired references.

All 6 triplets were accepted from 6 attempts; rejected attempts: 0. No historical timing rows are pooled.

Every triplet requires two quiet observations at least 15 seconds apart. A 15 second ps observer rejects all three rows upon observed foreign listed code >=50% CPU, independently of latency. All attempts remain recorded. This is observed qualification, not machine exclusivity; activity between observations and other host interference remain possible.

The timer distinguishes core from complete State projection/JSON serialization/JSON.parse. Snapshot processing and schema readers outside the core timer still allocate and can affect following steps. This is headless release WASM in Node; Worker/browser/Electron execution, rendering, startup, native-Rust speed and memory capacity are not measured. Canonical TS Worker authority and client API are unchanged.

The original prepared 448 entry map omits shared dependencies resolving outside the isolated root. Independent supplementary binding verifies 396 embedded sources and rebinds 343 loaded dependency inputs, yielding 791 entries. The standalone TS bundle and all three prepared inputs match the common before bytes; the final frozen WASM is exactly the isolated shadow artifact. Do not present 448 entries alone as a complete dependency-source closure.

## Evidence

- Common before prepared: `.out/engine-rust/benchmark/2026-11-08T19-11-07.037Z/`.
- Intermediate profile cut: `.out/engine-rust/benchmark/2026-11-08T19-30-39.488Z/`.
- Final prepared: `.out/engine-rust/final-source-815/.out/engine-rust/benchmark/2026-11-08T19-57-17.265Z/`.
- Source/isolation/commit/gate evidence: `.out/engine-rust/validation-work/`. The first isolated-native receipt is explicitly retired due shared-Cargo freshness uncertainty; native-2 recompiles in a fresh independent target and is selected.
- Supplementary compiled-input closure: `.out/rust-review/prepared-cow-1957-binding.json` and `prepared-cow-1957-compiled-inputs.json`.
- Before profiles: `.out/engine-rust/profile/2026-11-08T19-12-34Z-dense-64-rust/` and `2026-11-08T19-14-29Z-dense-192-rust/`.
- Intermediate profiles: `.out/engine-rust/profile/2026-11-08T19-32-53Z-dense-64-rust/` and `2026-11-08T19-33-49Z-dense-192-rust/`.
- Final profiles: `.out/engine-rust/profile/2026-11-08T20-04-05Z-dense-64-rust/` and `2026-11-08T20-05-48Z-dense-192-rust/`; `transaction-summary.json` owns the sampled table.
- Completed profile audit: `.out/rust-review/validation-cow-profile-review.json`.
- Current raw matrix: `.out/engine-rust/validation-matched/2026-11-08T20-10-37.206Z/` (completed 2026-11-08T20:55:36.177Z).
- Pooled raw/source-reference hash: `340bf24b9b07bde78050c7b9bc972dd3efe4e05da9513ac22359775bd0afbbfd`.
- Independent raw-data review: `.out/rust-review/validation-matched-data-independent.json`.
- Source, execution and method reviews: `.out/rust-review/validation-*.json`, `atmosphere-cow-*.json`; final report review: `.out/rust-review/validation-matched-data-report-review.json`.
- Final source/build input hash: `e7710a47d2dd0b92195a7f799c60c2d2713cf1bc1325c151baba6f8e25bc6ead`; final WASM: `b79ccdd69024672f36e7ca0dbb9a50c1ccab1262de0b5c68aadd304f55bb947b`.

`argc rust-benchmark --prepare-only dense-64 dense-192 small-world` freezes inputs/artifacts from an explicitly prepared source. `argc rust-profile <prepared-directory> dense-192` samples that immutable package. The qualified triplet launcher and pooling helper are retained under `.out/engine-rust/launch-validation-matched.ts`, `validation-matched-timings.mjs` and `pool-validation-matched.py`, hash-bound in the raw matrix. The single tracked report keeps its history in Git.

## Finished-WASM post-processing experiment

Binaryen 133 was measured separately on the same Mac with plain production Node. This source cut uses full `5a813547a098f3e169f58c8f7ed0cd76c271c4c5` plus the later committed two-file rounding witness; it predates the next Rust validation/Move/projection ports and the illumination Rule retirement. It is independent of the 790→815+COW matrix above.

The exact official arm64 macOS archive was pinned by SHA-256 `ad66da82ac13f163e424b1643f16c6dfcccc98b5966296b43e52d3cab04f84a8`. O3 was selected before results. Each command used only its optimization level and `-g`, without fast-math or changed trap assumptions. Export names/kinds, compatible imports and feature metadata were checked and every generated module passed `WebAssembly.validate`.

| Module | Bytes | Runtime evidence |
| --- | ---: | --- |
| Raw wasm-bindgen output | 1,469,645 | Primary before |
| O3 | 1,365,435 | Primary after; 7.09% smaller |
| O4 | 1,370,065 | Size control only |
| Os | 1,360,926 | Size control only |
| Oz | 1,356,461 | Size control only |

Actual O3 shadow execution passed **581 operations and 11 raw restore cases**. Both raw and O3 then passed full coupled TS State/sequence/ordered-event comparison across all 1,050 dense-192 steps each: **2,100 compared steps**. Every timing child matched the prepared world, final State, work and fourteen cohorts.

The completed timing run used two opposite whole triplets, TS/raw/O3 then O3/raw/TS: two attempts, both accepted, six fresh timing processes, 350 warmup and 700 measured steps each. There are 1,400 measured samples per backend. Quiet-window qualification and the 15 second observer are the same method described above; 192 ambient observations recorded no qualifying foreign heavy process. This remains an observed host qualification.

| dense-192 backend | Core mean | Core P95 | Core P99 | Core >100 ms | Snapshot mean |
| --- | ---: | ---: | ---: | ---: | ---: |
| TS | 150.444 | 352.719 | 546.483 | 910/1400 (65.00%) | 211.626 |
| Raw WASM | 94.785 | 230.596 | 364.874 | 403/1400 (28.79%) | 135.803 |
| O3 WASM | 97.605 | 224.215 | 346.375 | 446/1400 (31.86%) | 138.865 |

Core process means were raw 95.701/93.868 ms and O3 99.335/95.875 ms. O3 increased pooled core mean by **2.98%** and snapshot mean by **2.26%**. Both O3 process means were higher than their corresponding raw repeats. Its lower P95/P99/max do not establish a universal improvement or outweigh the mean result. Two repeats do not support a narrow confidence interval. This experiment supports a smaller artifact, with no demonstrated throughput gain; Binaryen is therefore not added to the production build.

The frozen raw module is `7f36f35c997247959b14ea46c354178aca7d4e501db03ae2bac2239074251b64`; O3 is `f54c6ee71e3acf1b6a2d85633a131c86afcc68d7b4f2ce3550198cc865cd2d8d`. O4/Os/Oz were not run through gameplay parity or timing. Shadow temporarily substituted only the generated Node module, archived its actual evidence, then restored the raw module and checked its digest. The immutable prepared packages were retained throughout.

Evidence:

- Prepared source/artifacts: `.out/engine-rust/benchmark/2026-11-08T21-04-14.279Z/`, source hash `dfb815a53e6268a89df7e36a0df0128f02526b34e11e902ad940017311685ce7`.
- Tool commands, archive, module checks and actual shadow: `.out/engine-rust/wasm-opt/current-5a813/`; artifact/shadow review `.out/rust-review/wasmopt-actual-artifact-shadow-review.json`.
- Completed matrix: `.out/engine-rust/wasmopt-matched/2026-11-08T21-10-41.312Z/`; pooled source-reference hash `b4042a8b45ddeaf24c77cb448516a6acdb8f7a63be4329f726ea7e854e2a730e`.
- Independent raw data review: `.out/rust-review/wasmopt-matched-data-review.json`; supplementary independent binding/statistics audit `.out/rust-review/wasmopt-2207-independent-raw-audit.json`.
- The pool initially rejected the recorded `/usr/bin/tar` executable alias. The corrected auditor admits only actual command-executable aliases with matching original before/after bytes, literal argv and current resolved bytes; Node/artifact checks stay strict. Original failure, script and review remain in `.out/rust-review/wasmopt-pool-command-alias-failure.json`, `pool-wasmopt-matched.pre-command-alias-fix.py` and `wasmopt-matched-pool-alias-review.json`. No engine was rerun for this correction.
- The tool's dynamically linked `libbinaryen.dylib` was rebound after execution against the pinned archive. It was omitted from the original pre/post tool maps; this supplemental check is not a claim that those original maps included the library.

## TypeScript volume audit — Windows before/after

Measured on 2026-11-08 on Obsidian: Intel i9-13900K, 32 logical CPUs, 64 GiB, Windows 11 Pro 10.0.26300 x64, Node 26.13.0, npm 12.2.2, argc 1.24.0. The active power scheme was High performance. These Windows results are independent of every macOS/Rust comparison above.

The fixed audit baseline is `815f144ff5168690ef10435a42ea2d0b02ff5427`; the measured TypeScript implementation is `762838d2ea8824a0c8a2cb729c56a90abb4722fd` (the A/B patches were later integrated as `5a813547a098f3e169f58c8f7ed0cd76c271c4c5`). The measured cut is isolated 815→762; the full main 5a813 tree also contains concurrent daily-Atmosphere semantic changes and was not measured by this Windows matrix. Later follow-up candidates are outside this timing cut.

`argc benchmark` ran the complete eight-scenario matrix in before → after → after → before order. Each fresh case process ran 350 warmup and 700 measured steps; pooled distributions contain 1,400 measured steps per source and scenario. Periodic steps are correlated; two processes are empirical repeats, not a narrow confidence interval.

Milliseconds per 100 ms core step:

| Scenario | Before mean | After mean | Mean decrease | Before P95 | After P95 | Before P99 | After P99 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-192 | 296.554 | 290.866 | 1.9% | 643.831 | 642.122 | 963.734 | 934.659 |
| dense-64 | 63.377 | 61.365 | 3.2% | 144.541 | 139.397 | 218.809 | 210.711 |
| eight-hubs-away | 1.515 | 1.361 | 10.1% | 6.501 | 6.090 | 9.101 | 8.219 |
| eight-hubs-colliding | 1.468 | 1.359 | 7.4% | 3.188 | 3.013 | 30.899 | 30.811 |
| eight-hubs | 12.512 | 11.504 | 8.1% | 26.905 | 25.134 | 34.837 | 36.295 |
| five-hubs | 9.763 | 8.746 | 10.4% | 20.779 | 19.443 | 33.938 | 28.424 |
| small-world-away | 1.293 | 1.191 | 7.9% | 4.680 | 4.774 | 8.537 | 7.941 |
| small-world | 12.428 | 11.948 | 3.9% | 23.955 | 24.962 | 35.567 | 38.521 |

All eight means decreased, but tail latency did not improve uniformly: small-world P95 increased by 4.2% and P99 by 8.3%; eight-hubs P99 increased by 4.2% and its maximum by 18.5%, and small-world-away P95 by 2.0%. Dense-192 mean decreased by 1.9%, smaller than the 2.78% spread between its baseline process means. Small-world optimized process means differed by 5.42%. Dense-64 steps above 100 ms fell from 215/1,400 (15.36%) to 192/1,400 (13.71%); dense-192 remained above budget in 1,275/1,400 steps (91.07%, before 91.21%). The largest world still exceeds the core step budget. These limits remain part of the result.

All prepared input/world hashes, final State hashes, executed work totals and every work/population/selected-Space cadence block matched across sources and repeats. The timing processes did not compare ordered events and State after every step; focused regression tests and the separate A-wave event equivalence investigation provide behavioral evidence with their own scope.

The Windows canonical manifest collector recorded only the template and lockfile because Vite module IDs and the repository root use different path separators. Independent source binding used the exact baseline checkout, all 28 changed-path hashes, validated full binary patch `15a0c4b56e57ee95d0fe7aee87da22524ed8cdd67d759c9e85052f9086196c8b`, unchanged complete diffs before/after each run and verified emitted bundle hashes. No code changed during any timing process.

For unchanged target-only publication, a separate real publisher and paused-session fixture used 1,000 Board Items and live Detail. Each process excluded its initial full snapshot, then ran 20 warmup and 100 measured dirty publications. The same transition, selection and semantic Board/Detail hashes remained exact; subsequent frames carried no Board/Detail patch.

The measured projection/frame wall-time span decreased from **4.726 to 0.235 ms mean (95.0%)**, with 200 samples per source. P95 was 8.036 → 0.411 ms; P99 10.157 → 0.598 ms. The span starts at interaction capture and ends at postFrame entry. It excludes cadence wait, the new reuse-key lookup, session projection, transport and rendering; null interaction and light Detail do not establish real drag latency or whole-publisher CPU cost.

The minified standalone Node engine runner shrank from **325,860 to 324,842 bytes** (1,018 bytes, 0.31%). This artifact is not a production Worker or WASM bundle. Production TypeScript source changed by −126 lines in A and +70 lines in B, for −56 net; B primarily removes repeated traversals, transient data and retained roots rather than source lines.

At the measured source, focused Windows validation passed 56 tests in 10 files, affected validation passed 485 tests in 171 files, all four TypeScript configurations and Dependency Cruiser passed. Five lint warnings were independently reviewed for actual maintenance need; no extra refactor was warranted. Source/clean-head reviews found no P1/P2 findings. These checks do not establish native application/renderer smoke or release validation.

Raw artifacts, source patches, input/semantic receipts and independent reviews remain under `.out/wasm-volume-audit/`; the pooled Windows result is `.out/wasm-volume-audit/work/.out/ts-volume-validation/windows-results/comparison.json`.

### Selected follow-up from the same audit

Commit `8409b49fef6f7bf46953668569697300325c7814` adds the fixed report’s WP-B3 static preparation and WP-B6 diagnostic cut. Its isolated assistance measurements compare against `762838d2e`; they are separate from the core table above. Timing applied only the WP-B3 implementation and owning test, binary patch `2df72d590fa337127ffe07c3397059c913a1b6a23e6d21b26aaae53559ff73ed`. The six-file validation receipt below separately covers WP-B3, the cold WP-B6 cut and the ownership README.

WP-B3 now retains one static Apply UID set for the exact immutable source definition under its factory Config. Every read still projects current Runtime membership, holds, physical Space, Receive matching and ordered candidate IDs. Closing clears the one-slot memo. It retains no Runtime, live Item list or Condition result. The existing same-factory scenario now observes a live target move and a subsequent source-definition switch, preventing stale live IDs or a stale selector union.

A fresh before → memo → memo → before experiment reused the identical real interaction/session/hold probe and all 20 fixture/semantic/ordered-ID hashes. Each process ran 8 warmup and 32 measured batches of 16 reads. Pooling yields 64 batch-mean observations (1,024 actual reads) per source and case. Values below are milliseconds per steady read; percentiles would describe batch means, not individual-read tails. Setup, cold memo construction, source switching, target preview, publication cadence, transport and rendering are outside the timed boundary.

| Catalogue / local Items | Apply rules | Matching rule | Before mean | Memo mean | Memo/before |
| --- | ---: | --- | ---: | ---: | ---: |
| 1024 / 16 | 0 | none | 0.005745 | 0.006715 | 1.169× |
| 1024 / 16 | 1 | none | 0.017422 | 0.002932 | 0.168× |
| 1024 / 16 | 1 | first | 0.012284 | 0.002236 | 0.182× |
| 1024 / 16 | 1 | last | 0.009780 | 0.001608 | 0.164× |
| 1024 / 16 | 8 | none | 0.073439 | 0.001613 | 0.022× |
| 1024 / 16 | 8 | first | 0.066977 | 0.001604 | 0.024× |
| 1024 / 16 | 8 | last | 0.066526 | 0.002596 | 0.039× |
| 1024 / 16 | 32 | none | 0.268128 | 0.001509 | 0.006× |
| 1024 / 16 | 32 | first | 0.269179 | 0.001523 | 0.006× |
| 1024 / 16 | 32 | last | 0.264945 | 0.001472 | 0.006× |
| 8 / 1024 | 0 | none | 0.024549 | 0.022790 | 0.928× |
| 8 / 1024 | 1 | none | 0.021856 | 0.022199 | 1.016× |
| 8 / 1024 | 1 | first | 0.022218 | 0.021809 | 0.982× |
| 8 / 1024 | 1 | last | 0.022436 | 0.022066 | 0.984× |
| 8 / 1024 | 8 | none | 0.022873 | 0.022044 | 0.964× |
| 8 / 1024 | 8 | first | 0.024432 | 0.022025 | 0.901× |
| 8 / 1024 | 8 | last | 0.024293 | 0.029479 | 1.213× |
| 8 / 1024 | 32 | none | 0.034479 | 0.021456 | 0.622× |
| 8 / 1024 | 32 | first | 0.026665 | 0.022900 | 0.859× |
| 8 / 1024 | 32 | last | 0.026127 | 0.022986 | 0.880× |

Large-catalogue, 32-rule steady means fell by about 99.4%. Dense cases avoided the rejected direct-selector variant’s severe regressions, but this is not a universal speedup: dense R8/last increased by 21.3% (about 0.0052 ms), and sparse R0 increased by 16.9% (about 0.0010 ms). The cold/read-switch semantics are tested; their latency was not timed.

WP-B6 removes the duplicate `board.read.claims` schema and whole-population filter/map. Exact actor occurrence/order and positions remain in Board, and the pinned `readSequence` and query admission remain unchanged. This is a cold diagnostic source/wire cut with no Tick latency claim.

At the exact selected six-file source, Windows format/lint, 22 focused tests in 3 files, 91 affected tests in 28 files, all four TypeScript configurations, Dependency Cruiser and whitespace checks passed. All six source hashes and full patch `9fbd8c59726adebda3ab5ede4943f163b10dbd14f177b0ca1410374bbffe1734` matched the local commit. Independent source/lifetime reviews approved both changes. Raw selected results are in `.out/wasm-volume-audit/work/.out/ts-volume-validation/windows-selected/comparison.json`.

Synthetic investigation also rejected unconditional shared material sorting (core-05): a broad 12-input fixture improved from 1.206 to 0.628 ms, but a narrow single-input fixture regressed from 0.197 to 1.244 ms (6.33×). Exact output/readiness/disjoint-order proofs passed; production sorting was left unchanged. The first WP-B3 direct-selector variant was rejected after a dense case regressed 15.6×; the bounded static preparation above replaced it.

V5/V8 gameplay illumination candidates were stopped after the separate explicit product decision to remove that Rule. No candidate lighting/Condition/cohort code was integrated; existing visual lighting was not changed by this branch. Earlier synthetic data and source patches remain diagnostic evidence, and the revised illumination timing matrix was never executed. Lack of current authored usage was not used to waive feature testing.

The accepted follow-up adds 19 production lines for the bounded static memo and removes 14 production lines from diagnostics: +5 net. Combined accepted A/B/follow-up production TypeScript source is −51 lines from the fixed audit baseline; test and ownership documentation changes are counted separately.

### core-04: ordinary Job detachment lookup

Commit `50a0d23b8389e6402825762be25b2dc3507196ed`, integrated as `60f1f3766dc62f92a27d72230183850caa577df3`, implements the first bounded slice of the same fixed audit's core-04. Successful completion reports whether Output retained the exact provisional Jobs array after removal of the completed ID. Tick then deletes only that ID from its existing step-local Map. Any other Jobs-array change retains the full first-occurrence rebuild. Blocked completion retains paid work; arbitrary removal/reset/Order changes remain visible to later frozen IDs, and new Jobs receive no time in their birth step. The transient boolean enters no Runtime, State, fact or protocol. ID-addressed admission and the repeated Job `find` and immutable `filter` are unchanged; this is not a linear-time cohort redesign.

All execution took place on Windows Obsidian, Node26.13.0/npm12.2.2/argc1.24.0 under the high-performance power plan. The frozen synthetic standalone runner compares `8409b49fef6f7bf46953668569697300325c7814` with exact five-path patch `eedd2ab859de5576a8f4889313ebbbf4902af046ac0b9f410c2240af9cbd82c1`. It uses real `advanceRuntimeStepFx`, valid admitted Config/initial Runtime and the scoped production MessageChannel scheduler. Each invocation repeats the same immutable admitted input; the result is not committed into the next invocation. The timer includes clock advance, Job credit/settlement, retained common step work and cooperative yields. It excludes Config/Runtime admission, State projection, hashing/assertions, commit validation, event projection, Worker transport and rendering.

The sequence was before → candidate → candidate → before, with 12 configurations and a fresh Node child for each: ordinary empty Output at 128/512/2048 Jobs, not-ready at 2048, and Self Order renewal at 512/2048, each in aligned and reverse physical Job order. Every child ran 8 warmup and 48 measured invocations. The table pools 96 individual step observations per source/case from two children; P95/P99 use nearest rank; with 96 observations, P99 is the observed maximum. Values are milliseconds, and negative mean change denotes a decrease. Off-timer assertion/hash allocations can affect later GC; both sources use the identical probe.

| Output / Jobs | Order | Before mean | After mean | Mean change | Before P95 | After P95 | Before P99 | After P99 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| empty / 128 | aligned | 2.084 | 1.968 | -5.5% | 2.683 | 3.281 | 4.932 | 4.375 |
| empty / 128 | reverse | 2.064 | 2.052 | -0.6% | 3.166 | 2.966 | 4.493 | 4.375 |
| empty / 512 | aligned | 9.719 | 7.281 | -25.1% | 11.375 | 8.864 | 16.684 | 14.949 |
| empty / 512 | reverse | 9.467 | 7.546 | -20.3% | 11.276 | 9.678 | 16.662 | 14.208 |
| empty / 2048 | aligned | 121.983 | 37.974 | -68.9% | 190.116 | 46.927 | 201.313 | 49.695 |
| empty / 2048 | reverse | 124.938 | 41.601 | -66.7% | 202.686 | 56.805 | 220.590 | 57.542 |
| not-ready / 2048 | aligned | 2.187 | 2.244 | +2.6% | 3.042 | 3.182 | 4.510 | 4.056 |
| not-ready / 2048 | reverse | 2.224 | 2.292 | +3.0% | 3.061 | 2.873 | 5.348 | 5.268 |
| renew / 512 | aligned | 21.714 | 21.854 | +0.6% | 27.305 | 27.648 | 28.764 | 32.497 |
| renew / 512 | reverse | 21.394 | 21.559 | +0.8% | 26.702 | 26.474 | 29.275 | 30.269 |
| renew / 2048 | aligned | 564.233 | 564.214 | -0.0% | 616.824 | 615.880 | 709.950 | 637.511 |
| renew / 2048 | reverse | 567.841 | 566.014 | -0.3% | 661.630 | 619.248 | 677.230 | 633.280 |

Ordinary 512-Job means fell 20.3–25.1%, and 2048-Job means fell 66.7–68.9%, with consistent source repeats. This is workload-specific: 128/reverse improved only 0.6%, while 128/aligned P95 increased 2.683→3.281 ms. Not-ready means increased 2.6–3.0% (about 0.057–0.068 ms); renewal 512 increased 0.6–0.8%; renewal 2048 was approximately unchanged. These controls do not establish a benefit and remain part of the accepted result. Small cohorts below 128, cold inputs, real committed multi-step worlds and the canonical full benchmark matrix were not timed for this slice. In particular, the canonical self-renewing Production work uses the conservative fallback; the ordinary-cohort gain must not be projected onto its full-engine results.

All 2688 invocations (2304 measured, 384 warmup) deep-equaled the independently authored complete State and ordered facts outside the timer, retained the full input Runtime hash and produced stable full Runtime/fact and completion hashes. Corresponding fixture/input/semantic/full-result hashes matched across all four passes. All 305 bound inputs, including the lockfile, were verified unchanged during each child; the only before/candidate input differences were the three intended production modules. Emitted bundle hashes were identical within each source across all cases/repeats. Full source patches before/after each pass matched. Separate temporary real-Fx differential cases proved first-ready duplicate removal, first-not-ready duplicate compatibility and a held blocked Job among successful completions; all 12 observations matched exactly. Malformed duplicate inputs exercise standalone utility compatibility and were not claimed to be valid admitted worlds.

A separate baseline CPU profile localized 179.590 ms in `indexJobsFn` within 808.948 ms of whole-child samples (empty/reverse 1024, 4 warmup + 16 measured). This profile includes startup, admission, assertions and hashing and perturbs execution; its shares and timings are not the exact core-step denominator and were excluded from A/B latency.

At the exact candidate source, Windows format/lint, 21 focused tests in 11 files, 370 affected tests in 127 files, all four TypeScript configurations, Dependency Cruiser and whitespace checks passed. Lint emitted no warnings; the affected run emitted nonfatal React act/shortcut warnings. Independent source, validation/method and final evidence reviews found no P1/P2 findings. Native application/renderer smoke and release validation were not performed.

This slice adds 12 production TypeScript lines to remove repeated full Map allocation/traversal; accepted audit changes now total −39 production lines relative to the fixed audit baseline. It does not remove the remaining per-completion immutable filtering or ID lookup. No production Worker/bundle-size measurement was made for this slice. Raw results, all emitted artifacts, semantic/source receipts and comparison are under `.out/wasm-volume-audit/work/.out/core04/`; archived methods and independent reviews remain under `.out/wasm-volume-audit/`.

The explicit product priority for subsequent fixed-audit work is absolute latency in heavy worlds, including dense-64/192. Cheap small-world regressions may be accepted in exchange for material heavy-world gains; relative percentage increases alone are not a rejection criterion. The ordinary-cohort measurements above do not establish such a whole-world gain.

## Current-source Rust validation follow-up

This independently completed Mac matrix measures only the nine-file Rust validation/Move/publication delta committed as `5e6d091091fb1373db60cf67ed07e098159c5dc4`. The common TS cut is `ffebc241bd99cbbb171300e56b75c2f9b3e95c0c`, after the illumination Rule retirement. Both Rust packages include the same seven-file saved-Atmosphere intrinsic fix later committed as `d949427b0f23985b8c70db03e773d4ef7ff4dbbd`. Before is isolated ffeb plus that fix; after is 5e6d plus the same fix. The later TS core-04 change, activation protocol cleanup and unbuilt Item/Job-vector COW candidates are outside these timings.

The changes reuse admitted Atmosphere/Job inputs, narrow Wander occupancy and target copies, and prepare publication membership only for receipt participants and possible Job starts. No validation proof enters portable State or events; cold/standalone/changed-input checks retain the complete fallback.

All six opposite-order triplets were accepted from six attempts; 18 fresh timing processes, 350 warmup + 700 measured steps each, yield 1,400 measured samples per case/backend. All three final-WASM preflights passed full State/sequence/ordered-event comparison at every one of 1,050 steps each (3,150 in total). Timing children also match all world/final-State/work hashes and fourteen cohorts. Percentiles are nearest rank.

| Scenario | TS core mean | Rust before | Rust after | After/before | After/TS | After core P95 | After >100 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 27.715 | 17.030 | 16.795 | 0.986× | 0.606× | 37.699 | 1/1400 (0.07%) |
| dense-192 | 146.046 | 104.654 | 100.499 | 0.960× | 0.688× | 234.439 | 470/1400 (33.57%) |
| small-world | 6.510 | 3.163 | 2.957 | 0.935× | 0.454× | 5.258 | 0/1400 (0.00%) |

Pooled core mean decreased by 1.4% / 4.0% / 6.5% respectively. This is a modest result, with material process variation. Dense-192 before means were 100.927/108.381 ms and after 103.628/97.371 ms: the after/before direction changes between repeats. These two correlated process repeats do not establish a narrow confidence interval or a causal per-change speedup. Dense-192 still fails the step budget in 470/1400 steps (33.57%), with mean 100.499 ms, P95 234.439 ms and P99 400.006 ms.

| Scenario | TS snapshot mean | Rust before | Rust after | After/before |
| --- | ---: | ---: | ---: | ---: |
| dense-64 | 47.919 | 29.617 | 29.372 | 0.992× |
| dense-192 | 205.631 | 147.776 | 143.456 | 0.971× |
| small-world | 9.898 | 5.408 | 5.153 | 0.953× |

The snapshot timer has the same projection/serialization/parse boundary and excluded-reader limitations as the initial Mac matrix above. Worker/browser/rendering performance is not measured.

Strict Clippy and 52 native scenarios passed for both selected sources. Actual after shadow passed 577 operations plus 18 raw restore cases; before passed 575 plus 18 (the difference is two forced Wander operations added to the existing trace). Frozen artifacts, inputs and completed execution receipts were rebound independently. The isolated prepared manifest initially omitted 343 realpathed shared dependency inputs: its 430 entries are supplemented to 773; all 381 embedded sources and the entire TS bundle/input bytes match across both packages. The compiled-input supplement is required for the complete closure claim.

During untimed preflights, isolated count diagnostics and a bounded TS UI check batch used CPU concurrently. Their latency is excluded. Every accepted timing triplet has its own quiet proof and no observed qualifying foreign heavy process; maximum observed gap was 15.008 seconds. Sampling still does not prove host exclusivity.

A separate instrumented diagnostic, derived from the after source, passed another 3,150 full coupled steps and counted exactly one nonempty-Job validity guard per Tick. It observed zero hits in all three worlds. All 1,145,254 Job pointer comparisons and 564,690 owner UID comparisons are logical-operation counts, never latency or machine-instruction estimates. This bounds the claim: this guard skipped no Job check in these active workloads. The separate COW candidate refines it to whole-vector Rc identity and skips owner-proof preparation when the vector changed; adoption and speed remain pending execution.

| Diagnostic, 1050 Tick/case | Guard hits | Job pointer comparisons | Owner UID comparisons |
| --- | ---: | ---: | ---: |
| dense-64 | 0 | 458970 | 152661 |
| dense-192 | 0 | 612077 | 321506 |
| small-world | 0 | 74207 | 90523 |

Release-WASM diagnostic profiles have matching world/State/work/cohorts. Weighted sampled transaction time was 111.393371 s before and 128.270546 s after; after includes 24.886744 s in disjoint checkpoint clone/drop owners (19.40%), 28.247404 s in hash-named leaf classifications (22.02%, including HashMap operations), and 5.071421 s in full Job validation (3.95%). Unchanged owners also grew; one profile pair is not an unprofiled latency comparison or attribution to a particular patch. The Job guard has no separately emitted frame.

Evidence:

- Completed matrix: `.out/engine-rust/validation-matched/2026-11-08T22-45-34.258Z/`; source-reference hash `6152da7dd910f61af042b41447e4f0d29e935c2f759d555ac4084d205467de5c`.
- Source, native, shadow and prepare receipts: `.out/engine-rust/ts-port-round2/validation/`; source/execution reviews `.out/rust-review/ts-port-round2-review.json` and `ts-port-round2-execution-review.json`.
- Before prepared: `.out/engine-rust/ts-port-round2/performance-before/.out/engine-rust/benchmark/2026-11-08T22-24-19.051Z/`; after prepared: `.out/engine-rust/benchmark/2026-11-08T22-25-00.161Z/`.
- Independent prepared closure: `.out/rust-review/ts-port-round2-prepared-binding.json` and its complete-input supplement.
- Job-guard diagnostic source/execution/raw archive: `.out/engine-rust/ts-port-round2/job-proof-probe/`; actual counts `execution/analysis.json`. The instrumented module is separate from every timing package.
- Before/after profiles: `.out/engine-rust/profile/2026-11-08T22-31-29Z-dense-192-rust/` and `2026-11-08T22-26-02Z-dense-192-rust/`; independent paired audit `.out/rust-review/ts-port-round2-profile-comparison.json`.

### core-07: contiguous Counter writes in heavy worlds

Commit `81cd4df0486d015c36b662fefc201078c6c3a780`, integrated as `1fce01e3c2086e6705488f44f874327ae62b1b58`, continues the original fixed audit. `applyCounterChangesFx` replaces the single-leaf publication owner. The Outcome table collects only contiguous resolved Counter leaves, prepares every live value in order and lazily copies the global Item array once for that run. It pins the completed array before the next non-Counter operation. Each effective leaf retains its own clamp, revision and nested fact; both origin guards, held blocking, later rollback, first ID+UID occurrence and immutable predecessor snapshots remain intact. No Counter delta aggregation or cross-attempt batching occurs.

This slice was measured against `50a0d23b8389e6402825762be25b2dc3507196ed`, using exact formatted nine-path patch `40e69785e619e305ccad1e8b16b95075172317631d1defc37167010633b84dd5`. The audit baseline remains `815f144ff5168690ef10435a42ea2d0b02ff5427`. All execution used Windows Obsidian, Node 26.13.0 / npm 12.2.2 / argc 1.24.0, high-performance power plan.

The unchanged canonical TypeScript benchmark runner executed dense-64 (11,200 Items), dense-192 (33,600 Items) and the sparse-view small-world-away control. Each case ran in a fresh unprofiled minified Node child, in before → candidate → candidate → before order. Twelve children each executed 350 warmup and 700 measured committed 100 ms steps: 12,600 steps total, 8,400 timed, and 1,400 observations per source/case. Percentiles are pooled nearest rank; budget overruns mean strictly above 100 ms. Timed core transactions include fixed-step replay, validation and committed-event projection; admission/warmup, Worker projection/transport, renderer and native application behavior are outside that timer.

| Scenario | Before mean | After mean | Mean change | Change | P95 before → after | P99 before → after | Steps >100ms before → after /1400 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 61.872 | 49.788 | -12.084 | -19.53% | 140.379 → 114.663 | 208.361 → 169.956 | 208 → 109 |
| dense-192 | 295.159 | 243.574 | -51.585 | -17.48% | 641.225 → 554.591 | 939.111 → 812.773 | 1290 → 1219 |
| small-world-away | 1.168 | 1.123 | -0.046 | -3.90% | 4.476 → 4.491 | 7.538 → 6.816 | 0 → 0 |

The heavy-world gains are material absolute reductions: about 12.1 ms per dense-64 step and 51.6 ms per dense-192 step. They repeat across sources: dense-64 process means 61.453/62.291→49.997/49.578 ms; dense-192 294.807/295.510→242.833/244.315 ms. Baseline/candidate process-mean spreads were 0.839/0.419 ms and 0.703/1.482 ms respectively, substantially below those mean reductions. The cheap control's P95 increased by 0.015 ms; its candidate process means differed by 5.15%, so its small mean decrease is not a broad speedup claim. The product's heavy-world absolute-latency priority is retained.

This does not close the 100 ms budget problem: dense-64 still exceeds it in 7.79% of measured steps and has P95 114.663 ms. Dense-192 still averages 243.574 ms and exceeds 100 ms in 87.07% of steps. Its remaining filtering, lookup, schedule, Job and other core work was not removed by this slice. Only these three unchanged canonical cases were timed; the full eight-case matrix was not rerun.

All prepared-input/world hashes, final State hashes, work totals and every 14-block population/Job/work/selected-Space cadence record matched across all sources and repeats. Every actual emitted bundle and all 315 bound inputs per build were verified against baseline Git objects and the candidate manifest; only the Counter owner replacement and two Outcome modules differed in executed source. Full patches before/after each pass were exact. The canonical timing runner does not retain complete State and ordered events after every step; that is not claimed as its proof.

Separate temporary diagnostics produced 56 focused case/mode outputs across four passes, checking complete table Runtime/effects, explicit clamp/fact values, revision entropy, old snapshots and ordinary per-leaf dispatch equivalence. They cover indexed/indexless execution, conflicting duplicate ID+UID standalone compatibility, missing/no-op Counters, a successful prefix followed by a held block, Counter→Time→Counter pinning, and both distinct missing-origin guards. Malformed duplicate inputs were not admitted-world fixtures. Existing OutcomeSettlement success and rollback scenarios were extended for immutable predecessors, exact four nested Counter effects, per-effective-leaf deterministic revisions and a multi-Counter prefix before a later block; no new permanent scenario was added.

A separate unminified baseline dense-192 CPU profile exposed 29.667 s self-time in the single Counter publication owner within 279.308 s of whole-child samples, including admission and warmup. It motivated the cut; profiling perturbs execution and its denominator is not the exact core timer. Profile timings were excluded from the A/B table.

Windows format/lint, 22 focused tests in 9 files, 408 affected tests in 141 files, all four TypeScript configurations, Dependency Cruiser and whitespace checks passed. The formatter changed only layout in three files, rebound to the exact patch above; lint emitted no warnings. Independent source, validation/method and complete raw-evidence reviews found no P1/P2 findings. The affected run emitted nonfatal React act/shortcut warnings. Native application/renderer smoke and release validation were not performed.

The three logical production owners add 43 TypeScript lines; the old single Counter module is removed. Accepted audit production source is now +4 net lines relative to the original baseline. The minified standalone Node runner grew 325,059→325,453 bytes (+394, 0.12%); it is not a production Worker or WASM bundle. The benefit here is fewer whole-world array traversals/allocations and dispatches. Three effective consecutive Counter leaves copy N references once instead of three times; at 33,600 Items this avoids 67,200 reference copies for that qualifying run, without claiming measured heap bytes.

Raw results, executed artifacts, source/semantic receipts and pooled comparison remain under `.out/wasm-volume-audit/work/.out/core07/`. Independent reviews and archived exact methods remain under `.out/wasm-volume-audit/`.

## Rust checkpoint sharing and live Job reuse

This Mac comparison isolates the Rust changes committed as `9b3d1dab83eb00e4ea6961ecac77e76fc145dde3`. The common TypeScript reference is `1fce01e3c2086e6705488f44f874327ae62b1b58`, including core-07 Counter batching and the current activation message. Rust before includes the preceding validation changes and the same activation cleanup. Both prepared packages bind 773 inputs and use byte-identical case inputs and the same TS kernel body.

The ordered Item and Job arrays share storage across checkpoints and copy only when a mutation needs unique storage. The Counter path checks applicability and prepares its value, revision and fact before detaching; consecutive Counter writes already share the Rust draft. Job validation checks whole-array identity before proving that the ordered owner IDs and definition UIDs still match. It keeps the full check when the proof fails. Tick reuses the first live Job for completion and keeps TypeScript's readiness semantics for duplicate IDs. Portable State and atomic rollback, including gameplay RNG, are preserved.

Unprofiled production Node 26.13.0 on Apple M3 Max, arm64, on AC power. All six opposite-order triplets were accepted on the first attempt. Each of the 18 fresh timing processes ran 350 warmup and 700 measured steps: 1,400 samples per case/backend. Percentiles are pooled nearest rank. Each accepted triplet had two quiet-start observations and no observed qualifying foreign process; the longest gap between ambient samples inside a triplet was 15.009 seconds. Sampling does not establish machine exclusivity.

| Scenario | TS core mean (ms) | Rust before (ms) | Rust after (ms) | Rust mean change | Rust core P95 before → after (ms) | Rust steps >100 ms before → after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 24.314 | 16.596 | 15.511 | −6.54% | 37.175 → 35.328 | 0 → 0 / 1,400 |
| dense-192 | 131.844 | 92.245 | 84.419 | −8.48% | 212.295 → 197.939 | 390 → 327 / 1,400 |
| small-world | 5.450 | 2.944 | 2.832 | −3.81% | 5.256 → 4.983 | 0 → 0 / 1,400 |

Rust after improved in both orders in every world. The two core means for Rust before → after were 16.554/16.638 → 15.573/15.449 ms in dense-64, 92.488/92.002 → 84.740/84.098 ms in dense-192, and 2.942/2.946 → 2.837/2.826 ms in small-world. Dense-192 saved 7.826 ms per step versus Rust before and 47.425 ms versus TS. Its mean improved in all fourteen matched work cohorts in each repeat. The budget is still missed in 327/1,400 steps (23.36%); after P99 is 305.004 ms and the maximum is 550.508 ms.

| Scenario | TS snapshot mean (ms) | Rust before (ms) | Rust after (ms) |
| --- | ---: | ---: | ---: |
| dense-64 | 43.784 | 29.089 | 27.986 |
| dense-192 | 191.471 | 133.100 | 124.796 |
| small-world | 8.589 | 5.112 | 5.011 |

The complete snapshot path includes State projection, JSON serialization and parsing. Dense-192 still exceeds 100 ms on that path in 848/1,400 after steps (60.57%). This is a release-WASM Node harness comparison of the core operation and snapshot path. Production Worker, browser and rendering latency are outside both timers.

Strict Clippy and 52 native tests passed. Both release WASM builds passed 577 shadow operations and 18 raw restore cases against the frozen TS source, plus direct WASM smoke of the current activation message. The three coupled preflights compared the after package with TS for all 3,150 steps, including State, sequence and ordered events. All timing children matched the world, final State, work totals and fourteen work cohorts per case.

The separate release-WASM dense-192 CPU profile attributed 0.005 s to the named checkpoint clone frame, versus 12.454 s in the preceding diagnostic with matching workload and final State. Checkpoint drop still accounted for 7.963 s, and generic `Rc::make_mut` had 7.771 s of sampled self-time. The named clone is no longer a visible hotspot; detachment still has a cost. These profiles are from different source cuts. The generic frame cannot assign costs to a specific type or count allocations, and the profile is outside the timing comparison.

Evidence:

- Completed matrix and pooled samples: `.out/engine-rust/validation-matched/2026-11-08T23-57-51.901Z/`; source-reference hash `80f305b3cfdcf465f8a5181a93ad1be7a480099f2a806fc824e078bacf5af3bf`.
- Before and after prepared packages: `.out/engine-rust/benchmark/2026-11-08T23-49-38.653Z/` and `2026-11-08T23-55-25.354Z/`. Source and validation receipts: `.out/engine-rust/cow-work/`; independent bindings and review: `.out/rust-review/composed-cow-2357-execution-binding.json` and `cow-composed-review.json`.
- Profile: `.out/engine-rust/profile/2026-11-08T23-57-51Z-dense-192-rust/`. Profile and activation evidence review: `.out/rust-review/cow-profile-and-activation-review.json`.

## Rust live Material slot trial

This isolated trial starts from `54e327cd30d76313210ccffd7e18d9bf4dd69b22`. After validating the whole disjoint cohort, payment resolves the first live Item once and passes its ordinal through forced retirement to Space cleanup. Cancelling root work preserves the Item order in the fork. Space checks the expected ID at that slot before retiring it. The next material resolves again in the live draft. In the exercised three-material payment this removes six ordered prefix scans. The shared retirement path also reuses the slot for Remove and Replace.

Strict Clippy and 53 native tests passed on both versions, including a paid start with a material that owns a Job and the exact order of its receipts. A direct payment plan exercises late `MaterialRetired` after the first material destroys the Inventory containing the next. It preserves the committed checkpoint, receipts and next gameplay draw while consuming one provisional identity. This is a payment-level fixture because authored material selection stays within one Space. Candidate release WASM passed 577 differential operations against TS at the same source cut.

Unprofiled release WASM ran on the same Apple M3 Max on AC, in Node 26.13.0. Four opposite-order pairs were accepted from four attempts. Each fresh process used 350 warmup and 700 measured steps, giving 1,400 samples per case and version. Both builds used identical frozen kernel, map and case input bytes. World, final State, work and all fourteen cohorts matched. No qualifying foreign load was observed in the timed pairs, with a maximum ambient observation gap of 15.007 s.

| Scenario | Rust core mean before → after (ms) | Mean change | Core P95 (ms) | Core P99 (ms) | Core steps >100 ms | Snapshot mean (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 15.166 → 15.010 | −1.03% | 34.372 → 33.647 | 58.403 → 59.465 | 0 → 0 / 1,400 | 27.467 → 27.268 |
| dense-192 | 81.725 → 80.378 | −1.65% | 190.442 → 188.872 | 296.022 → 290.705 | 308 → 292 / 1,400 | 121.533 → 120.264 |

Dense-192 saved 1.096 and 1.598 ms per step in the two orders. Its heaviest cohort saved about 1.1 ms in each order. Measured step 675 took 235.64/235.46 → 236.93/237.69 ms in the two pairs. The 521.86 ms candidate maximum occurred at step 343 in the first pair. That same step improved from 475.24 to 460.50 ms in the reverse pair. Dense-64 P99 worsened in both orders. The candidate remains isolated because the small absolute gains and mixed tail results do not justify changing the shared retirement path.

Raw samples, receipts and pooled analysis are in `.out/engine-rust/material-slot-trial/matched/2026-11-09T02-08-16.025Z/`. The paired summary SHA-256 is `2dd0e58e65bc4cad3f3584a552fd443161e973e412c767a54b14b339cb1f4a0f`. The isolated source patch, payment proof and validation logs are in `.out/engine-rust/material-slot-trial/`.

## Rust Interval owner slot trial

Both releases were prepared at `8fcfb00b9e172fe78d9c28fc732fd13a44a2671c` with identical kernel, map and case input bytes. The candidate reuses an available live `ItemPopulation` with unique IDs. It also carries a confirmed single removal through accepted drafts so a frozen Interval owner slot can be repaired by position. An appended successor with a frozen ID, a duplicate layout, Inventory cleanup or an unproved change retains the complete lookup.

Separate count probes ran 350 warmup and 700 observed steps per world. Every original shifted lookup had a one-slot displacement and none could reuse a prepared population. The candidate still reused zero prepared populations in these two worlds. Its reductions came from the exact removal proof. The focused native scenario also exercised a prepared population.

| Scenario | Whole Item array passes before → after | Item visits in those passes before → after | Stale lookups repaired |
| --- | ---: | ---: | ---: |
| dense-64 | 5,725 → 704 | 64,120,000 → 7,884,800 | 5,021 / 5,025 |
| dense-192 | 11,631 → 704 | 390,801,600 → 23,654,400 | 10,927 / 10,931 |

Strict Clippy and 53 native tests passed, including blocked and accepted Replace, a shifted later owner, ordered committed receipts and the successor's next-step pulse. The release candidate matched 577 TS shadow operations. In the separate coupled count run, every one of 2,100 steps matched full State, sequence and ordered events against the frozen TS source. The timing processes matched world, final State, work totals and all fourteen work cohorts.

Unprofiled release WASM ran on Apple M3 Max on AC power with Node 26.13.0. The accepted before/after and after/before pairs each used fresh processes with 350 warmup and 700 measured steps. There are 1,400 pooled observations per version and case. Three whole pairs were excluded for observed foreign Node or TypeScript work. The largest gap between ambient observations in accepted pairs was 17.194 seconds.

| Scenario | Core mean before → after (ms) | Core P95 (ms) | Core P99 (ms) | Core steps >100 ms | Snapshot mean (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 15.343 → 13.768 | 34.993 → 27.678 | 61.394 → 44.455 | 0 → 0 / 1,400 | 27.657 → 26.239 |
| dense-192 | 90.970 → 79.718 | 225.379 → 163.731 | 371.609 → 223.055 | 364 → 313 / 1,400 | 132.914 → 123.936 |

Dense-192 mean gains were 15.730 and 6.774 ms in the two accepted orders. Budget overruns were 181 → 122 and 183 → 191 per 700 steps. The same three expensive ordinals picked from the previous runs improved in both orders.

| Logical step | First pair before → after (ms) | Reverse pair before → after (ms) | Full Item passes before → after |
| --- | ---: | ---: | ---: |
| dense-64 #693 | 86.52 → 50.22 | 87.80 → 49.16 | 127 → 1 |
| dense-192 #343 | 656.97 → 234.59 | 489.37 → 327.06 | 253 → 1 |
| dense-192 #676 | 543.42 → 287.23 | 446.82 → 239.48 | 232 → 1 |
| dense-192 #693 | 560.35 → 269.86 | 473.84 → 244.94 | 253 → 1 |
| dense-192 #76 | 136.58 → 150.73 | 153.72 → 228.00 | 1 → 1 |

The candidate stays isolated. Six dense-192 steps above 100 ms in both baseline runs were slower in both paired candidate runs. Five of those six steps, including #76, had no stale-slot repair. Step #232 slowed by 13.57 and 10.62 ms despite avoiding seven scans. The paired results establish the regressions for these samples while leaving their cause unresolved.

Raw timings and the paired summary are in `.out/engine-rust/interval-slot-trial/matched/2026-11-09T07-53-02.583Z/`. The summary SHA-256 is `3633e6e27b5a4ef6500e9ad92a3fc470620524ae547b62f0f728a6a40bac2a77`. Both count probes, artifact bindings, validation logs and the isolated patch are in `.out/engine-rust/interval-slot-trial/`.

## Rust Interval stability confirmation

The exact candidate above was accepted as `fe5f8ffe94f2c14d36ef2b6cc3cc840bfa3c6556` after two independent controls for the expensive-step regressions and a new ordinary timing pair. All three used the two frozen WASM packages and byte-identical dense-192 input from the first trial.

The first control advanced two original and two candidate engines in separate fresh Node processes. Each step ran serially in a rotating set of 24 orders. The two existing WASM clock calls also sampled CPU time on the executing thread. State, sequence and ordered events matched by exact Applied byte digest at every one of 1,050 steps. The final State hash matched the original timings. Five ambient observations caught foreign code, so this diagnostic is considered separately from the ordinary wall-time benchmark.

The two-copy control's pooled core wall mean was 90.506 → 74.329 ms, P95 was 209.676 → 141.974 ms, and steps above 100 ms fell from 381 to 257 per 1,400 observations. Among the 175 logical steps above 100 ms in both originals, zero had both candidates consume more CPU than both originals by more than the larger of 3 ms and the two originals' difference at that step. None of the six previously flagged steps slowed in both candidate copies.

The fresh ordinary reverse pair ran the candidate then the original in separate unmodified benchmark processes. It used 350 warmup and 700 measured steps per process and excluded one whole attempt for a concurrent TypeScript check.

| Boundary | Rust core mean before → after (ms) | Core P95 (ms) | Core P99 (ms) | Core steps >100 ms |
| --- | ---: | ---: | ---: | ---: |
| dense-192 reverse confirmation | 91.396 → 79.633 | 212.144 → 153.524 | 331.682 → 217.094 | 203 → 153 / 700 |

Ordinary step 76 improved from 173.63 to 148.76 ms and #693 from 561.56 to 337.22 ms. Step 388 was slower in that pair at 110.12 → 132.65 ms. A separate normal-prefix control used the original harness through 350 warmup and 400 measured steps in each of four fresh processes, in candidate/original/original/candidate order. The two original #388 wall samples were 106.55 and 101.49 ms. The two candidate samples were 100.25 and 111.96 ms. Each candidate reduced mean thread CPU across steps 375–400. All 34 captured logical steps matched the Applied digests of the first control and none was above both CPU controls by the same margin in both candidates.

Strict Clippy, 53 native tests and 577 differential operations passed again with the exact patch over TS commit `57bb7028a1a52245271cf2f498fa531870d86d8f`. Its release WASM hash was `6b25d42b683def396efdd782c7796fc77532b2da35c553159e8fa6e95dec504f`, identical to the timed artifact.

Raw data and summaries are under `.out/engine-rust/interval-slot-trial/lockstep-runs/2026-11-09T08-35-44.075Z-dense-192/`, `reverse-confirmation/2026-11-09T08-46-19.747Z/`, and `prefix-watch/2026-11-09T09-03-19.402Z/` in the same trial directory.

## Rust WASM SIMD Replace occupancy trial

An isolated dense-192 profile attributed 3.330 s of 76.611 sampled transaction seconds to the exact replacement-cell occupancy scan. Finding the owner took 1.251 ms in the same profile. The scan tests Space instance keys of 27–29 bytes in this input. The release scalar build uses byte-by-byte `memcmp`.

The candidate keeps the ordered Item scan and exact position check. For equal-length Space keys of 16–32 bytes it compares the first and last 16 bytes with WASM SIMD. Those windows cover the entire key, and the safe slice loads use the existing string bytes. Other lengths and native Rust use the original equality. The release disassembly confirms `v128.load`, `v128.xor`, and `v128.any_true` in this predicate. The toolchain also emitted vector instructions elsewhere in the module, so the timings measure the entire SIMD build.

Both releases were frozen at `9b2584efd9c39bd4f7af95694911df9a666892da` with identical prepared inputs, TS kernel, source map and Node glue. The only source delta was the occupancy predicate and its helper. The scalar WASM SHA-256 was `6b25d42b683def396efdd782c7796fc77532b2da35c553159e8fa6e95dec504f` and the SIMD WASM SHA-256 was `8a6868af09f6425a4eb4dcabc6878ae40cb627b04e9fd536d4c9467fd329b733`. A separate smoke loaded both artifacts in one Node Worker and matched the exact Applied bytes for 100 steps, with 319 Item removals and 319 spawns. World, final State, work and all fourteen cohorts matched in every timed run.

On Apple M3 Max with AC power and Node 26.13.0, each fresh process ran the frozen kernel in one Worker with 350 warmup steps and 700 timed steps. Both variant orders qualified, giving 1,400 observations per case and variant. One dense-192 pair was excluded for an observed foreign TypeScript check. The largest interval between ambient observations inside a qualified pair was 15.007 s. Core includes the occupancy reads, and complete snapshot timing also covers projection, serialization and parsing.

| Scenario | Core mean scalar → SIMD (ms) | Core P95 (ms) | Core P99 (ms) | Core steps >100 ms | Snapshot mean (ms) | Snapshot P95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 13.522 → 12.657 | 27.348 → 23.874 | 43.477 → 36.498 | 0 → 0 / 1,400 | 25.796 → 24.840 | 39.936 → 36.665 |
| dense-192 | 73.481 → 66.978 | 139.855 → 120.820 | 194.033 → 164.958 | 257 → 159 / 1,400 | 114.961 → 107.596 | 184.294 → 162.387 |

Dense-192 core overruns fell from 109 to 75 and from 148 to 84 in the two orders. Of the 99 logical steps above 100 ms in both scalar runs, 70 were faster in both SIMD runs and three were slower in both. Step 543 was the sole repeated slowdown greater than both 3 ms and the spread between its two scalar readings, at +3.72 and +3.90 ms. Previously watched step 76 was mixed and #388 was faster in both orders.

| Dense-192 logical step | Scalar first, scalar → SIMD (ms) | SIMD first, scalar → SIMD (ms) |
| --- | ---: | ---: |
| #343 | 228.38 → 166.66 | 215.70 → 164.96 |
| #676 | 265.03 → 203.43 | 322.94 → 218.67 |
| #693 | 255.92 → 200.89 | 282.28 → 216.79 |

The parity gate reran after `fca1c56dfebce39223bab534bb356f4c72eca20a` added the material consumption owner to both engines. The integrated scalar release passed strict Clippy and 53 native tests. Both scalar and SIMD releases matched 577 TS differential operations each on that source. The SIMD change is isolated in the trial worktree and its measured speedup is specific to the ARM64 host above.

Raw timing receipts, bindings, ambient samples and the paired summary are under `.out/engine-rust/simd-trial/matched/2026-11-09T09-29-57.516Z/`. The summary SHA-256 is `98a2998e774029b6e9d220a28df52734aa1c980c45c1d4f72fd8a6f11c214fbb`. The source patch, profile attribution, same-Worker smoke and updated parity logs are under `.out/engine-rust/simd-trial/`.

## Rust Replace common-pass trial

The candidate finds the first exact owner and tests the replacement cell in a single ordered Item traversal. It excludes only the retired ordinal and compares coordinates before Space IDs. When the owner has no Inventory, Space cleanup reuses that ordinal and emits the same terminal snapshot without an empty subtree walk. Inventory owners still check the live cell after recursive cleanup. Root Job cancellation, replacement admission, fact order and draft adoption keep their existing boundaries.

Both releases were frozen at `3c5c8b69bceb0b2870d914298207b5c3b464db2e`. The inputs, TS kernel, map and Node glue were byte-identical. The original and candidate WASM SHA-256 hashes were `b3bb851088c5123c07a52d7097af97ad0101045c1a3054d6afb271a93d716886` and `f2aaf50eabc9602a487dcd0e517f2c16127c063a408f5ce49fc09fa6c187bb43`. Strict Clippy and 54 native tests passed. The focused regression checks claimants before and after the retired slot and confirms that a blocked Replace preserves the original Item, paid Job and facts. The exact candidate matched 577 TS shadow operations and all 2,100 coupled dense steps, comparing State, sequence and ordered events in one Worker per scenario. Review also identified a pre-existing difference for artificially aliased Item IDs. Scalar Rust retires the first occurrence and TS removes all occurrences of that ID. The ordinary Worker admits unique identities and supplies fresh identity entropy. The trial preserves the scalar behavior on those artificial inputs.

All four unprofiled pairs qualified on Apple M3 Max on AC power with Node 26.13.0. Each fresh process ran one Worker with 350 warmup steps and 700 measured steps. Both variants produced the same World, final State, work and fourteen work cohorts. The longest gap between ambient observations in a qualified pair was 15.005 s. Each pooled row contains 1,400 observations per variant.

| Scenario | Core mean original → candidate (ms) | Core P95 (ms) | Core P99 (ms) | Core steps >100 ms | Snapshot mean (ms) | Snapshot P95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 14.230 → 13.604 | 28.518 → 25.021 | 46.338 → 35.851 | 0 → 0 / 1,400 | 26.921 → 26.330 | 41.810 → 38.073 |
| dense-192 | 71.848 → 75.971 | 138.712 → 135.288 | 188.081 → 172.007 | 244 → 255 / 1,400 | 112.750 → 119.895 | 183.397 → 180.947 |

The 86 dense-192 ordinals were fixed before timing. They were above 100 ms in five earlier scalar wall-time runs and both copies of a separate thread-CPU control. The exact input, final State and fourteen work cohorts match the historical reference. A newly below-budget step starts at or above 100 ms in its paired original and falls strictly below 100 ms in the candidate.

| Dense-192 order | Core P95 original → candidate (ms) | Core steps >100 ms | Watched steps <100 ms | Newly <100 ms | Newly ≥100 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original first | 153.807 → 128.642 | 157 → 110 / 700 | 0 → 8 / 86 | 8 | 0 |
| Candidate first | 125.275 → 138.342 | 87 → 145 / 700 | 4 → 3 / 86 | 2 | 3 |

Two of the 86, #328 and #329, crossed below 100 ms in both orders. Three candidate steps were below 100 ms in both runs, including #14, which already passed in the second original. Across the 86, 26 steps were faster in both orders and 14 were slower in both. Step #505 slowed by 20.09 and 24.17 ms. Step #506, outside the 86, went from below 100 ms to above it in both orders.

| Dense-192 logical step | Original first, original → candidate (ms) | Candidate first, original → candidate (ms) |
| --- | ---: | ---: |
| #343 | 233.19 → 159.01 | 203.99 → 181.00 |
| #676 | 325.31 → 226.09 | 241.05 → 235.01 |
| #693 | 243.49 → 210.59 | 243.70 → 213.48 |

The candidate remains isolated. The peak savings repeated, while the dense-192 P95 and budget-overrun improvements changed direction with the order. The pooled dense-192 mean and overrun count increased.

Raw receipts, bindings and the 86 paired step readings are in `.out/engine-rust/replace-fused-trial/matched/2026-11-09T10-24-53.520Z/`. The paired summary SHA-256 is `22c00c4496f672bccaae6dfa60d2ddf9d08b1c3b3ba5bd9749716da7119614d4`. The exact patch, native and differential logs, and coupled parity receipts are under `.out/engine-rust/replace-fused-trial/`.

## TypeScript Item-array copies at due Interval pulses

Counter-only Interval sequences can keep the Item array private across due pulses. Each pulse resolves its Counter leaves before applying them in order. An ordinary Outcome receives the current immutable draft, and the next write copies that array before changing it.

Obsidian ran four fresh minified Node 26.13.0 processes in before → candidate → candidate → before order. Each process used 350 warmup and 350 measured steps on dense-192 with 33,600 Items and the existing Space buckets. The baseline was `3c5c8b69bceb0b2870d914298207b5c3b464db2e`. The integrated production patch matches the measured patch with SHA-256 `31fd23dc85374dc7a6b65849e2fec9721db90e5e8ad15d1b79aeabad083b5136`.

| Mean (ms) | P95 (ms) | P99 (ms) | Maximum (ms) | Steps over 100 ms |
| ---: | ---: | ---: | ---: | ---: |
| 231.30 → 208.69 | 483.32 → 461.84 | 693.16 → 640.03 | 1083.18 → 970.76 | 614 → 579 / 700 |

Of 318 ordinals that exceeded 100 ms in at least one run, both candidate samples beat both baseline samples at 168 and trailed both at eight. Step 326 went from 952–985 to 844–858 ms. Step 325 went from 430–435 to 460–465 ms in clean runs and improved in the separately instrumented pair. Adoption follows the repeated aggregate and tail gains across the synthetic runs.

A separate 100-step replay matched persisted State, transition sequence and the ordering of all 57,699 events. Item-array copies in the Interval phase fell from 21,534 to 10,452. Raw receipts and diagnostic results are in `.out/interval-pulse-copies/`.

## TypeScript Job index reuse after renewal

When a completed Job's Outcome retains the exact detached Job references in order, Tick removes the completed ID from its lookup and adds the appended Jobs. A structural change still rebuilds the lookup.

Obsidian ran two baseline and two candidate processes in before → candidate → candidate → before order on dense-192 with the existing Space buckets and 33,600 Items. Each minified Node 26.13.0 run used 350 warmup and 350 measured steps. Baseline `2e559caa5e1995376407d333422a8a244ef7221b` and candidate patch SHA-256 `4d750b9f907ab6f18f45cb23f81ea2494828726a5b9fa78e20d4ec5d58999f3f` matched cadence, work and final persisted State.

| Mean (ms) | P50 (ms) | P95 (ms) | P99 (ms) | Maximum (ms) | Steps over 100 ms |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 204.66 → 198.77 | 166.33 → 172.00 | 458.56 → 441.38 | 629.14 → 619.70 | 950.61 → 955.24 | 579 → 566 / 700 |

Both candidate process means were below both baseline means. Of 309 ordinals that exceeded 100 ms in at least one process, both candidate samples beat both baseline samples on 81 and trailed both on 37.

A separate 100-step replay matched persisted State, transition sequence and all 57,699 ordered events. The candidate lookup matched a full rebuild by exact Job reference after 1,208 completion attempts, including 1,208 renewals. Raw receipts and per-step results are under `.out/job-renewal-current/`.

## Rust Replace common-pass adoption

The adopted Rust path finds the Item to remove and checks the replacement footprint in the same Space pass. Replace with Inventory keeps its existing cleanup path. The rollback regression covers a blocked footprint on either side of the old Item and preserves the paid Job, State, and facts.

On Apple M3 Max with Node 26.13.0, four isolated dense-192 copies ran the original and candidate in balanced ABBA/BAAB blocks. One Worker executed at a time. Each copy warmed up for 350 steps and timed the same 700 steps. The table pools two copies per variant. This is Worker-thread CPU time on a shared desktop host, with one observed development Node process at 71.1% CPU during the run.

| Worker CPU mean (ms) | P95 (ms) | P99 (ms) | Steps over 100 ms |
| ---: | ---: | ---: | ---: |
| 76.607 → 72.200 | 145.582 → 132.492 | 206.206 → 178.152 | 290 → 224 / 1,400 |

Mean CPU fell by 5.75%, including 5.59% when the original ran first and 5.90% when the candidate ran first. Of 700 logical steps, 461 were faster by the mean of their two readings. Of the 86 previously tracked expensive steps, 12 newly finished below 100 ms in both candidate copies.

All four copies matched on all 1,050 outputs including warmup. The exact measured candidate also matched TypeScript State, transition sequence and ordered facts on 1,050 dense-64 and 1,050 dense-192 steps using the TypeScript inputs from `39bbcf7c0`. Those inputs are unchanged at `ce67904ca`, where the same WASM also passed the 577-operation differential suite. Native Rust validation passed 54 tests and strict Clippy.

The CPU summary and raw rows are in `.out/engine-rust/replace-fused-trial/reversal/cpu-full-2026-11-09T11-07-09Z/`. The summary SHA-256 is `bc668bd522856fac0e47bd276f65ed9ab0a8af7022454ec6d7d1e5ccfac30881`. The adoption receipts are in `.out/engine-rust/replace-fused-trial/adoption-2026-11-09T11-17-07Z/`.

## TypeScript Core-06 material payment and retirement

The first material payment reuses the Item already found during cohort validation. Later payments read the live draft. Forced retirement handles owned Job cleanup, Inventory destruction and terminal Item facts in one operation.

Obsidian ran three baseline and three candidate processes in before → candidate → candidate → before → before → candidate order on dense-192 with existing Space buckets, 33,600 Items and Job renewal. Each minified Node 26.13.0 process used 350 warmup and 350 measured steps. The baseline was `53ae31ab1a44de6b3fcc5ce26445d5dce8d04076`. The candidate patch SHA-256 is `c4d784bc5b71f1177782c90f3b385aeacc4dbbb71c153635213ec8644bc6fc86`. All runs matched cadence, work and final persisted State.

| Mean (ms) | P50 (ms) | P95 (ms) | P99 (ms) | Maximum (ms) | Steps over 100 ms |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 195.95 → 193.42 | 165.86 → 163.98 | 434.10 → 435.12 | 604.61 → 586.52 | 943.58 → 941.39 | 840 → 847 / 1050 |

Candidate mean latency was lower in each of the three paired comparisons. Of 316 ordinals exceeding 100 ms in at least one process, all candidate samples beat all baseline samples on 30 and trailed all on 10.

A separate 100-step replay matched persisted State, transition sequence and all 57,699 ordered events, including 482 consumption events with exact source and owner identities. A focused case also matched the committed order of Job start, paid Job abort, Item removal and material consumption. Raw receipts and per-step results are under `.out/core06-current/`.

## Rust WASM SIMD with scalar fallback

The same Rust source builds separate scalar and `simd128` variants for Node and web. The opted-in Worker validates a small SIMD module, loads the SIMD artifact when supported, and retries with scalar WASM if SIMD initialization fails. The regular TypeScript build omits both artifacts. Chromium Worker smoke exercised all three enabled paths with matching Applied bytes and also verified the disabled build.

The benchmark compares SIMD against the adopted Replace common pass on Apple M3 Max with Node 26.13.0. Four isolated copies ran serially in balanced ABBA/BAAB blocks, with 350 warmup and 700 measured steps per copy. The table pools two copies per variant. The host was shared and ambient samples caught concurrent TypeScript checks.

| Scenario | Worker CPU mean (ms) | CPU P95 (ms) | CPU steps over 100 ms | Snapshot wall mean (ms) |
| --- | ---: | ---: | ---: | ---: |
| dense-64 | 13.015 → 12.939 | 23.770 → 23.805 | 0 → 0 / 1,400 | 24.932 → 24.812 |
| dense-192 | 67.856 → 67.720 | 123.232 → 124.192 | 171 → 167 / 1,400 | 106.880 → 106.772 |

Performance was effectively unchanged over the adopted common pass. Dense-192 mean CPU fell by 0.69% in the scalar-first blocks and rose by 0.25% in the SIMD-first blocks.

All four copies matched exact Applied bytes at every step, including warmup, across both workloads. The workload inputs match the earlier full TypeScript parity replay byte for byte. Both exact WASM variants also passed the 577-operation differential suite independently against TypeScript at `297ea9a8f` after the material payment and Item retirement changes. This comparison covers performance on Apple Silicon.

Raw rows are in `.out/engine-rust/simd-integration/cpu-2026-11-09T11-30-27Z-dense-64/` and `cpu-2026-11-09T11-30-27Z-dense-192/` in the same directory. The `simd-cpu-summary.json` SHA-256 is `feccce18eae00663182ba627f7b5f517a38a0471b1d21a8d0917b01652c7d20f`. Worker smoke receipts are under `.out/playwright/simd-integration/`.

## TypeScript S1 private array across single Counter pulses

Single unconditional Counter pulses keep the Item array private across owners. A general Outcome pins the latest draft before reading it. Later writes copy a pinned array before changing it.

Obsidian ran fresh minified Node 26.13.0 processes with 350 warmup and 700 measured ticks each. The 192-Space inputs used the existing buckets and 33,600 Items. Fused-192 used baseline → candidate → candidate → baseline, then baseline → candidate. Dense-192 used candidate → baseline → baseline → candidate to control the workload with its ordinary Intervals. Baseline `8d8ddfe5cac07e0c0ecc9c28aed22f8ce5b9c0da` includes Item-copy reduction, Job renewal and narrow Core-06. The candidate patch SHA-256 is `930d3f92960a528507dade6e2af8d5bdbc2398cd27d9226b01ab8a1e7ff0b436`.

| Case | Samples per source | Mean (ms) | P50 (ms) | P95 (ms) | P99 (ms) | Max (ms) | Steps over 100 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| fused-192 | 2,100 | 201.63 → 196.11 | 166.41 → 161.83 | 460.22 → 463.16 | 713.13 → 709.15 | 1153.40 → 1112.25 | 1713 → 1670 |
| dense-192 | 1,400 | 198.92 → 199.90 | 165.37 → 164.31 | 466.77 → 463.00 | 695.67 → 705.58 | 1130.65 → 1096.37 | 1132 → 1136 |

| Case | Step 535 baseline (ms) | Step 535 candidate (ms) | Steps 534–535 baseline (ms) | Steps 534–535 candidate (ms) |
| --- | ---: | ---: | ---: | ---: |
| fused-192 | 150.8, 192.3, 202.6 | 147.1, 198.1, 150.2 | 425.4, 399.3, 416.9 | 377.8, 418.7, 380.7 |
| dense-192 | 200.1, 198.2 | 171.1, 207.5 | 434.5, 419.3 | 459.1, 461.8 |

Fused-192 process means were 204.6, 197.5, 202.7 ms before and 194.0, 199.0, 195.3 ms with the candidate. Of 616 ordinals exceeding 100 ms in at least one sample, all candidate samples beat all baselines on 89 and trailed all on 17. All timing runs matched the corresponding world, final persisted State, cadence and work.

The separate 100-tick fused-192 replay matched persisted State, transition sequence and all 48,085 ordered events. It counted 10,604 pulses through the changed single-Counter path and 21,057 → 10,457 scheduler-owned Item-array copies.
The separate 100-tick dense-192 replay matched persisted State, transition sequence and all 57,699 ordered events. It counted 0 pulses through the changed single-Counter path and 10,452 → 10,452 scheduler-owned Item-array copies.

The focused mixed-pulse case verified that a general Outcome saw earlier fused writes in stable owner order. The later fused write preserved the frozen snapshot used by that Outcome.

Raw timings, per-step results, source bindings and proof archives are under `.out/s1-current/`.

## Rust single Replace Interval without a savepoint

The adopted path handles a single unconditional Replace with no owned Inventory after proving its first live slot. It prepares the successor, terminal snapshot and placement before changing the unpublished Tick draft. The focused Interval tests cover an aborted paid Job on success and an intact paid Job on placement refusal. Both paths preserve phase, identity issuance and receipt order.

A separate SIMD copy probe counted actual Item vector copies at the retirement write, using the strong owner count immediately before `Rc::make_mut`. Across 700 measured steps, dense-64 made 4,746 → 0 copies and dense-192 made 10,122 → 0. The candidate eliminated 53,155,200 and 340,099,200 Item reference copies respectively. Pulse and write counts matched on every step.

On Apple M3 Max with Node 26.13.0, each of four fresh Node processes ran one Worker that replayed 350 warmup and 700 measured steps per workload. The serial per-step ABBA/BAAB schedule used the current SIMD Rust release and an uninstrumented candidate with the same build flags. The table pools two copies per variant. Ambient sampling recorded concurrent Node and TypeScript work on the shared host.

| Scenario | Core CPU mean (ms) | CPU P95 (ms) | CPU readings over 100 ms | Core wall P95 (ms) |
| --- | ---: | ---: | ---: | ---: |
| dense-64 | 13.592 → 13.379 | 26.225 → 25.332 | 0 → 0 / 1,400 | 26.308 → 25.586 |
| dense-192 | 74.895 → 73.684 | 136.487 → 132.884 | 244 → 226 / 1,400 | 137.852 → 133.971 |

Dense-192 mean CPU improved by 2.32% with the baseline first and 0.97% with the candidate first. CPU P95 was 138.968 → 125.538 ms and 134.562 → 139.838 ms respectively. The same five logical steps moved from at least 100 ms in both baseline CPU copies to below 100 ms in both candidate copies. Four are in the historical 86-step cohort. Six crossed by core wall time. All dense-64 steps already fit the budget. On the 58 dense-192 steps with at least 64 eligible pulses, mean CPU fell from 115.298 to 106.972 ms and 53 steps improved.

All four timing copies and both count probes matched exact Applied bytes at every step. The exact candidate matched TypeScript State, sequence and ordered events over 2,100 coupled dense steps at `8fe5af34f`. Both release variants passed 577 differential operations again at `e9b925fbb`. The single-Counter branch changed in `be8fe7ca7` requires exactly one due timer. In both byte-identical dense inputs the only eligible Counter timers have a sibling due on every visit. The independent source review, strict Clippy and 55 native tests passed.

The measured patch and receipts are under `.out/engine-rust/interval-leaf-replace-trial/`. The patch SHA-256 is `443744f2de972da634a457935b18e896740804b7de412a74098ce59733b3ccf4`. The `cpu-summary.json` SHA-256 is `940b06d8778285038ec3a44d162c9635d3486ece94dc7603c37e794bdc001d47`. Raw per-step rows, copy receipts and current TS binding are in the same directory.

## Rust WASM returns to a single scalar build

The post-Replace comparison used the committed Rust source with and without `simd128`, identical dense inputs, and Node 26.13.0 on Apple M3 Max. Two copies per variant each ran 350 warmup and 700 measured steps, balanced in both orders. All 2,100 step outputs matched.

| Scenario | Mean CPU scalar → SIMD (ms) | CPU P95 (ms) | Snapshot wall mean (ms) |
| --- | ---: | ---: | ---: |
| dense-64 | 14.327 → 14.217 | 27.001 → 26.915 | 27.396 → 27.183 |
| dense-192 | 69.810 → 69.393 | 130.347 → 127.966 | 110.376 → 109.554 |

The mean CPU gain was 0.77% and 0.60% respectively. Dense-192 gained four logical steps below 100 ms in both CPU copies and lost two in the other direction. The build now keeps one scalar variant with Node and web bindings. The opted-in Chromium Worker loaded the exact scalar asset and completed a simulation step. The disabled build emitted zero WASM assets. The scalar artifact matched 577 current TypeScript differential operations.

Raw data and order splits are in `.out/engine-rust/simd-after-leaf-replace/`. The summary SHA-256 is `5d5eea44d03ea0bb4f06322d2a5ea396b21d6db61878830fe641795f06dd8777`.

## TypeScript E3 prepared Item ordinals for committed events

Adopted after retesting against the current TypeScript engine.

The projector borrows the existing full unique Item ordinals separately for each exact committed endpoint. It reads values from those exact arrays. Cold, sparse and duplicate layouts use the existing scans and last-occurrence lookup. Commit order and facts are unchanged.

Obsidian ran fresh minified Node 26.13.0 processes on `0758fbacb0c1ee9afe1f26bccf01e578e12dd970`, with 350 warmup and 350 measured 100 ms ticks per process. Dense-192 has 33,600 Items and dense-64 has 11,200. Both retain the 50-slot Space rotation. Every compared run within a case matched world, final persisted State, cadence and work.

| Run | Mean (ms) | P50 (ms) | P95 (ms) | P99 (ms) | Steps over 100 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Dense-192 pair 1, baseline first | 196.82 → 191.57 | 163.74 → 165.53 | 461.32 → 424.36 | 606.77 → 616.42 | 281 → 276 / 350 |
| Dense-192 pair 2, candidate first | 195.59 → 192.53 | 161.98 → 160.33 | 433.04 → 423.62 | 612.04 → 576.83 | 282 → 277 / 350 |
| Dense-192 pooled | 196.21 → 192.05 | 162.77 → 162.41 | 438.86 → 423.62 | 606.77 → 576.83 | 563 → 553 / 700 |
| Dense-64 control, candidate first | 42.64 → 41.84 | 37.05 → 35.88 | 98.33 → 96.71 | 146.65 → 143.22 | 17 → 15 / 350 |

Among 303 dense-192 ordinals exceeding 100 ms in any sample, every candidate sample beat every baseline sample at 82 ordinals and trailed every baseline sample at 37.

| Dense-192 ordinal | Spaces | Baseline min–max (ms) | Candidate min–max (ms) |
| ---: | ---: | ---: | ---: |
| 343 | 12 | 981.2–1007.8 | 911.7–917.2 |
| 326 | 12 | 841.0–857.3 | 835.2–843.0 |
| 261 | 7 | 207.6–213.9 | 138.9–142.7 |
| 254 | 3 | 95.0–97.7 | 158.3–158.7 |
| 132 | 8 | 133.9–135.9 | 192.2–197.5 |

A separate replay matched all 500,943 ordered events across 702 projector calls against the exact baseline on the same Runtime endpoints and facts. Both prepared indexes were available in all 350 measured projector calls. The focused diagnostic covered cold, sparse and duplicate fallbacks, moved values and the exact terminal snapshot.

Independent source review, 24 focused and 176 affected tests, TypeScript checks, Dependency Cruiser and scoped formatting passed. Lint reported the existing projector complexity warning at 51. The added guard stays with the final Item lookup because both paths resolve the same exact endpoint; separating it would split one decision.

Candidate patch SHA-256 was `3960921cf5b3e9987d08d8b96e49129295483a8f5f935c4c7c399ffd0b4540e4`. Raw samples, artifact and source receipts and parity evidence are under `.out/e3-current/`.

## Native Rust in Electron utility processes

The probe compared the same Engine source at `51750971a` through scalar WASM and a Node-API addon on Apple M3 Max with Electron 45.2.3 and its Node 24.22.2. Each workload used four fresh utility processes, two per variant, with 350 warmup and 700 measured steps in balanced per-step orders. The renderer used direct MessagePorts and applied the same synthetic actor delta for each response. The round trip includes the JSON adapter, diagnostic digest and projection. Main relayed zero simulation messages. Ambient sampling recorded concurrent work on the shared host.

| Scenario | Core CPU mean (ms) | Core CPU P95 (ms) | Renderer round-trip mean (ms) | Renderer round-trip P95 (ms) |
| --- | ---: | ---: | ---: | ---: |
| small-world | 2.661 → 2.149 | 3.855 → 2.975 | 4.827 → 4.257 | 6.100 → 5.200 |
| dense-64 | 13.176 → 10.426 | 24.422 → 17.992 | 25.319 → 21.918 | 37.100 → 30.300 |
| dense-192 | 68.232 → 50.234 | 125.169 → 86.484 | 106.092 → 84.826 | 166.000 → 123.000 |
| dense-192 with shared seed formatter | 68.976 → 50.872 | 119.933 → 85.902 | 107.306 → 85.758 | 160.800 → 121.800 |

The original matrix matched exact Applied bytes, sequence and applied actor deltas at all 3,150 steps. The corrected dense-192 pair matched all 1,050 steps, including the earlier scalar digests. Both release variants passed 577 TypeScript differential operations with the formatter change. The fixed release passed 56 native tests. The exact ticket `65537 / 131072` previously changed a Wander choice from index 1 to 5 through decimal tie rounding. The shared ECMAScript formatter passed the regression and matched JS String across all 131,072 tickets on that grid.

In the corrected dense-192 run, the native mean core CPU improvement was 26.36% with WASM first and 26.13% with native first. The same 226 logical renderer round trips crossed below 100 ms in both native copies. No logical round trip crossed the other way in both copies. The synthetic Board deltas had a JSON-equivalent P95 of 3,472 bytes. The separate 8,268,953-byte checkpoint transfer took 37.9 and 38.3 ms with WASM and 33.6 and 32.8 ms with native, measured from request through renderer parse. These are two samples per variant.

A separate dense-64 run compared the corrected portable native release with `-Ctarget-cpu=native` applied across the Rust dependency graph. Mean core CPU was 10.034 → 10.085 ms and the renderer round trip was 21.302 → 21.338 ms. All 1,050 steps matched. The portable release is the reference for the desktop Rust shadow.

The prototype and receipts are under `.out/engine-rust/native-probe/`. The original comparison is in `ab-2026-11-09T13-08-58Z/`, the corrected comparison in `fixed/`, and the host-specific compiler trial in `tuned/`. The formatter and report are in the isolated `codex/native-engine-probe` worktree.
