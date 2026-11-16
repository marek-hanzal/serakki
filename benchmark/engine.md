# Engine benchmark

## Independent native engine challenge — 2026-11-16 UTC

`engine-next` is a complete separate native implementation. It owns its canonical
World, page transactions, compiled programs, domain execution, indexes, scheduling
and byte projection. Independent source review against the actual frozen C++ v18
confirms a materially different core. The original `engine-cpp` and its tests are
unchanged in this worktree; shared components are the pinned toolchain, JSON vendor,
public byte contract, decoder and benchmark boundary.

**The candidate beats accepted v18 in every measured case's whole-command mean.**
Original Ultra whole P95 falls **39.99%**, Conditions **32.45%**. At 192 homogeneous
Boards / 20,736 Items, mean falls **61.49%**. With every cold owner due each step,
the same large population falls **31.76%**. All 76 fresh timing runs and 48,400
paired core/whole measured observations are retained.

**Costs remain explicit.** Heterogeneous gameplay-192 whole P99 rises **16.55% /
3.552104 ms**; gameplay-30 P95 rises **14.32% / 0.123354 ms**. Saturated population
growth is steeper for the new engine: 24× Items costs **31.798×** its mean duration,
against **26.927×** for v18. This finite series supports a cheaper large world,
not universal linear growth or an optimality claim. Ultra still exceeds 100 ms
frequently. This accepts a reviewable standalone native candidate, not a Game,
Studio, platform or production rollout.

### Design that changed the cost

- Private noncopyable World columns separate identity, location, revision, hold,
  ordering, Counter presence/value/bounds and deadlines. Closed semantic writers
  maintain values and their indexes in the same undo boundary. Ordinary admitted
  commands use those invariants; a sticky provisional-construction obligation
  still triggers complete admission after later effects can repair the candidate.
  New/restore admission and explicit independent inspection remain complete.
- Direct current pages and stable guard lanes retain the first before-image for
  every active ancestor. Warm fence opening copies no world directory; child
  commit merges no journal. Reads select one lane's saved page or current page,
  without a history search. Reused memory and physical handles remain stable.
- Global counts, sparse actual Board/definition/group pairs, exact ID/address
  indexes, owned Inventory edges, Board grids and 64-bit occupancy rows make local
  work local. Logical death immediately updates live indexes and agendas; physical
  slots recycle with generations. No unconditional end-of-tick world compaction
  is needed. Ordered gameplay traversal is independent of physical slot reuse.
- Unconditional Jobs and timer owners use absolute deadlines; only due owners,
  conditional RunWhile gates, deferred static faults and active atmosphere
  transitions need their corresponding work. Every initialized Space still earns
  the same sequential 100 ms step. Birth/frontier, held/blocked retry, error and
  identity ordering remain observable semantics.
- Immutable Catalog programs lower dense references and admission order. Pure
  admitted Counter packets avoid unnecessary retained observations/savepoints.
  RouteRead resolves common facts once in one lexical read scope and borrows an
  actual occupancy page; only owned route results survive writes.
- Stable uninitialized receipt blocks, prefix reservations and mark/truncate
  replace child fact-vector insertion. Closed exact-live producer provenance and
  the command-start identity cursor prove before-membership; final eligibility
  uses exact current indexes. Command replies encode directly to SKB1 and copy
  into independently owned JS bytes. Full snapshots and inspection are explicit.

Boost 1.92.0 is pinned by archive checksum and prepared header closure. The immutable
Catalog uses `boost::unordered_flat_map`. Sixteen separately checked ABBA
micro-kernels filtered map, short-vector and pool hypotheses; reused reserved
`std::vector` beat `small_vector` in the reusable-packet cases. No whole-engine
gain is assigned to Boost or to an individual read-path change. PageStore still
uses its own session PMR owner; the pool microprobe was not adopted as engine proof.

### Exact participants and measurement

The worktree branches from C++ Git base
`d31ad7914add007a269a08dcd1110e0d5e919f43`. Performance A is the independently
copied accepted **v18**, promotion commit
`b60b63472904128195ae807b78c99750578152a3`; B is physical **next-read-4**. Later
unaccepted work in the original chat never changes this control.

| Identity | A: accepted v18 | B: next-read-4 |
| --- | --- | --- |
| Native SHA256 | `ed059ca6c713ebb39d72097268dd8202d23ef1aaba944a6fa00692356d77511f` | `c3f8b804291b5a30bb6ab8c4128061c70420f4897bdb1c3602e4dd7ebda0e860` |
| Source ID | `ccbc4f847882d738233efe7e77925080f77db4a46dfe7fdcab0f8c047da62bdf` | `51251d565eb279b3838dedbaa333c0c1aa66306d77eaf7ca7fd736406768701f` |
| Native build-input digest | `cdba3c2af53de13a98dd2650b3ec87900c096f90963bd18ef4a87f7eee3b3887` | `1b0a5bca15d354820dbbbf9a0b57c9d4c5fc6ddd66e30c62eca97060e7eb4d63` |
| Proof SHA256 | `e1acf35b134b411ca321bdc04a6d57c5e9f23a23bbc54927f47769ffd6614df3` | `dec3dcd5f2f78e8bc361bbf1de1f34f1b9e2a8096009ea89ff47472e4abd1ac8` |

Both roles use macOS arm64, LLVM 23.1.5, C++23, `-O3 -DNDEBUG`, ThinLTO,
`-ffp-contract=off`, and the pinned SDK/header/compiler closure. Host: Apple M3 Max,
macOS 27.0.1 build 26A434; SDK: 27.2. Paired native/release dSYM UUIDs and retained
LTO objects bind actual artifacts without a later relink. The separately executed
staged release runner is SHA256
`fe144e4bb4585969151f1331c1891afa40db8cbaec976079d550a8b861e5ae3f`.

All cases use fresh processes in **A1 → B1 → B2 → A2** order. Normal anchors,
seven sizes and six derived density cases use Node 26.13.1, 350 warmup + 700
measured single steps. Original Ultra/Conditions retain Node 26.13.0 and 20 + 100,
profiling off and no extra per-frame inspection. Runtime is matched within each
block; the separate build bootstrap Node is not timing runtime authority.

The common frozen kernel is SHA256
`91a4b5ad06c32f31189a48915513954f6e42372dfea746b9a5f1f93883fd6466`;
the SKB1 decoder is
`7d4da6cf249e3990e8c489ba65390d30822e5bf639efc1df0d3c618d46873505`.
Format selection happens once outside timing; both command replies use that same
direct decoder inside timing. No JSON transcoding bridge is timed.

**Whole** starts before the native byte command and ends after complete JS decode.
It includes ingress, domain execution, in-command memory/rollback/maintenance,
receipt projection/encoding and host copy. **Core** is elapsed native command
time after request parsing and before response encoding. Both are elapsed clocks,
not isolated CPU counters. Their difference is not pure serialization. Startup,
schema/hash/work accounting, explicit checkpoint reads and Inspector are outside
the timers; normal 50-step checkpoint boundaries and host GC/cache state can still
affect subsequent calls. The 100 ms policy is simulation quantum/budget, not a
forced wall-clock cadence.

Each process uses nearest-rank quantiles `sorted[ceil(n*p)-1]`. Summary changes
compare the arithmetic means of two per-run statistics, including MAX; no pooled
quantiles, trimming, discarded observations or replacement timing windows.
Every `>100` count is strict and retains its own denominator. Two repeats and
observed MAX do not establish confidence intervals or worst-case bounds.

CPU ownership was coordinated with the original C++ chat. Build/correctness
windows were shared only outside timing. AC/thermal/process snapshots are kept;
they show ordinary WindowServer/Serakki/Codex/Chrome activity and do not prove a
globally idle host. No hardware-cache, peak-RSS, startup, IPC, renderer, Windows
or other-platform performance claim follows.

### Comparison of per-run statistics

All changes below are percent; positive means slower. Mean columns are milliseconds.
The complete individual runs and both timing boundaries follow later.

#### Existing anchors

| Case | A mean ms | B mean ms | ΔP50 | ΔP95 | ΔP99 | ΔMAX | Δmean |
| --- | --- | --- | --- | --- | --- | --- | --- |
| small-world | 1.359618 | 1.207186 | -9.90% | -11.25% | -6.50% | -8.33% | -11.21% |
| gameplay-30 | 0.333624 | 0.166347 | -62.28% | +14.32% | +0.66% | +12.08% | -50.14% |
| gameplay-100 | 1.424302 | 0.873059 | -42.54% | -21.00% | +7.73% | -20.24% | -38.70% |
| gameplay-192 | 6.384234 | 4.691482 | -33.04% | -8.21% | +16.55% | -18.75% | -26.51% |
| ultra-64 | 110.459732 | 71.947672 | -31.93% | -39.99% | -41.79% | -42.18% | -34.87% |
| ultra-64-conditions | 128.373039 | 85.306778 | -37.25% | -32.45% | -36.17% | -33.20% | -33.55% |

#### Homogeneous population scaling

| Case | A mean ms | B mean ms | ΔP50 | ΔP95 | ΔP99 | ΔMAX | Δmean |
| --- | --- | --- | --- | --- | --- | --- | --- |
| scale-008 | 0.101169 | 0.046979 | -63.18% | -9.10% | +3.02% | -20.78% | -53.56% |
| scale-016 | 0.206441 | 0.093030 | -65.11% | +11.57% | -1.65% | +4.82% | -54.94% |
| scale-032 | 0.424516 | 0.182572 | -66.71% | -5.37% | -21.13% | -8.46% | -56.99% |
| scale-064 | 0.885276 | 0.377271 | -67.49% | -10.63% | -0.92% | -25.00% | -57.38% |
| scale-100 | 1.612441 | 0.610404 | -73.22% | -20.84% | -0.57% | -20.10% | -62.14% |
| scale-150 | 2.323300 | 0.989238 | -69.67% | -32.43% | +9.39% | -8.88% | -57.42% |
| scale-192 | 3.290730 | 1.267131 | -73.52% | -24.62% | -1.55% | -24.61% | -61.49% |

#### Empty-timer burst and saturated population

| Case | A mean ms | B mean ms | ΔP50 | ΔP95 | ΔP99 | ΔMAX | Δmean |
| --- | --- | --- | --- | --- | --- | --- | --- |
| spaces-064-due-1000ms | 1.513221 | 0.610580 | -75.57% | -20.51% | -21.38% | -35.40% | -59.65% |
| spaces-064-due-500ms | 1.804254 | 0.852917 | -75.41% | -20.62% | -16.57% | -35.84% | -52.73% |
| spaces-064-due-200ms | 2.730054 | 1.562482 | -52.95% | -26.25% | -15.55% | -23.14% | -42.77% |
| spaces-064-due-100ms | 4.200082 | 2.751601 | -36.29% | -24.97% | -19.54% | -35.08% | -34.49% |
| spaces-008-due-100ms | 0.504554 | 0.291573 | -45.10% | -30.74% | -29.35% | -11.67% | -42.21% |
| spaces-192-due-100ms | 13.586269 | 9.271478 | -33.71% | -22.32% | -25.40% | -30.51% | -31.76% |

### Populations, work and growth

Existing anchors have different geometry and work profiles; their Space counts
are not a scaling series. The normal work table covers 700 measured steps.
Counter hits are units, not event counts; selected event kinds cannot be added
as a generic operation total.

| Normal anchor | Boards | Items | Active owners | Moves | Interactions | Completed Jobs | Counter hit units |
| --- | --- | --- | --- | --- | --- | --- | --- |
| small-world | 64 | 2152 | 784 | 106400 | 53200 | 70120 | 147120 |
| gameplay-30 | 30 | 2583 | 1154 | 4200 | 2040 | 48 | 57413 |
| gameplay-100 | 100 | 9134 | 4100 | 14000 | 6800 | 160 | 315230 |
| gameplay-192 | 192 | 31057 | 15536 | 80640 | 39168 | 240 | 1379765 |

Both Ultra cases retain 64 Boards / 15,744 Items, 246 per Board, and match
ordered event hashes and population/work witnesses. `raw.events` totals cover
**100 measured steps only**; `eventsHash`/`stepEvents` cover all 120 warm+measured
steps. The presentation-only scope label was corrected and independently checked;
no measured value or figure changed. Ultra selected counts retain each event
kind's units in the local population/work JSON.

The homogeneous series fixes 13×13 Board geometry, 65% authored fill, 45% active
budget, four movers and ten initially paid Jobs per Board. Every observed block
retains its initial Item/Job population. Both roles match all work and all fourteen
50-step block vectors; here each selected work count grows exactly with population.

| Boards | Items | Initial paid Jobs | Initial timer leaves | Moves | Interactions | Completed Jobs | Counter hit units |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 8 | 864 | 80 | 504 | 1120 | 544 | 128 | 16648 |
| 16 | 1728 | 160 | 1008 | 2240 | 1088 | 256 | 33296 |
| 32 | 3456 | 320 | 2016 | 4480 | 2176 | 512 | 66592 |
| 64 | 6912 | 640 | 4032 | 8960 | 4352 | 1024 | 133184 |
| 100 | 10800 | 1000 | 6300 | 14000 | 6800 | 1600 | 208100 |
| 150 | 16200 | 1500 | 9450 | 21000 | 10200 | 2400 | 312150 |
| 192 | 20736 | 1920 | 12096 | 26880 | 13056 | 3072 | 399552 |

From 864 to 20,736 Items, whole mean grows **32.527× for A / 26.972× for B**
for 24× population and selected work. Per-Item mean rises **35.529% / 12.385%**.
At the largest point P95 improves 24.62%, P99 1.55%, MAX 24.61%, mean 61.49%.
The four positive size-series deltas remain in the cost table below.

![Observed growth with numerical Item positions](../.out/cpp-greenfield/next-read-4-presentation/scale-growth.png)

The figure uses actual numerical Item positions and linear elapsed axes; every
point is one run statistic, vertical ranges are the two observations, not confidence.
All numbers are also retained below, so the tracked report is usable without local
generated figures. Preparation-era `scale-analysis.policy` mentions old a10/JSON
paths; execution receipts and actual commands bind the common91a4/SKB1 kernel.

The six density fixtures add one globally unique empty-sequence timer first on
every Item, preserving original bodies/order, IDs, RNG, paid work, geometry and
base content. Their authored derivation is explicitly outside the old gameplay
preset; no validator or oracle was weakened. Removing only the additions makes
config/checkpoint deeply equal to the frozen bases. Twelve complete 1,050-step
canonical parities and twelve 100-step cold audits precede timing. Every original
work count and block vector remains identical to the corresponding standard base.

| Boards | Items | Initial Jobs | Timer owners | Timer leaves | Added period ms |
| --- | --- | --- | --- | --- | --- |
| 64 | 6912 | 640 | 6912 | 10944 | 1000 |
| 64 | 6912 | 640 | 6912 | 10944 | 500 |
| 64 | 6912 | 640 | 6912 | 10944 | 200 |
| 64 | 6912 | 640 | 6912 | 10944 | 100 |
| 8 | 864 | 80 | 864 | 1368 | 100 |
| 192 | 20736 | 1920 | 20736 | 32832 | 100 |

The fixed 64-Board cases burst synchronously every 10/5/2/1 steps: the added
cohort is due on 10/20/50/100 of the 100 cold audit steps. They are not uniformly
spread fractions. In the three 100 ms cases every cold live owner is due on every
audited step. The 10-second cold window precedes lifecycle replacements and Job
completion; exact phase/membership/population and ordered values match A/B.
These are semantic due obligations, not measured heap-operation counts. Full
1,050-step parity separately covers later lifecycle. Empty outcomes, changed
fused-path selection and longer terminal timer payloads are included in command
cost; this is a synthetic scheduler-density axis, not an isolated heap benchmark
or ordinary expensive-body density guarantee.

At fixed 64 Boards, reducing the added period 1,000→100 ms multiplies mean by
**2.776× for A / 4.507× for B**. Across saturated 8→192 Boards, 24× population
costs **26.927× / 31.798×**, or per-Item growth **12.197% / 32.492%**. B remains
cheaper at every observed point, but its observed saturated growth curve is
steeper. The implemented heap/sort costs remain separate structural terms; this
experiment does not isolate their contribution to that curve. There is no claim
that the observed growth cost disappears in a larger unmeasured world.
All density core/whole P50/P95/P99/MAX/mean changes improve;
every density observation stays below 100 ms.

![Due burst frequency and saturated population growth](../.out/cpp-greenfield/next-read-4-presentation/density-growth.png)

### Every observed positive delta

These compare means of two per-run statistics, not pooled samples or the single
highest MAX. No positive core/whole percentile/MAX/mean delta is omitted.

| Case | Boundary | Metric | A1 / A2 ms | B1 / B2 ms | Δms | Δ% |
| --- | --- | --- | --- | --- | --- | --- |
| small-world | core | MAX | 2.434125/2.099583 | 1.990333/2.845833 | +0.151229 | +6.671% |
| gameplay-30 | core | MAX | 2.238167/2.422084 | 3.923917/1.472375 | +0.368021 | +15.794% |
| gameplay-30 | whole | P95 | 0.909958/0.812833 | 0.985583/0.983917 | +0.123354 | +14.320% |
| gameplay-30 | whole | P99 | 1.233542/1.280000 | 1.321417/1.208625 | +0.008250 | +0.656% |
| gameplay-30 | whole | MAX | 2.491667/2.773834 | 3.961292/1.940292 | +0.318042 | +12.080% |
| gameplay-100 | core | P99 | 3.495250/3.554208 | 3.594833/3.674459 | +0.109917 | +3.118% |
| gameplay-100 | whole | P99 | 4.116958/4.233083 | 4.491917/4.503667 | +0.322771 | +7.731% |
| gameplay-192 | core | P99 | 18.657375/18.995125 | 20.820417/21.616416 | +2.392166 | +12.707% |
| gameplay-192 | whole | P99 | 21.199916/21.724042 | 24.508041/25.520125 | +3.552104 | +16.551% |
| scale-008 | whole | P99 | 0.331791/0.343208 | 0.350875/0.344542 | +0.010209 | +3.025% |
| scale-016 | whole | P95 | 0.453916/0.525250 | 0.554416/0.538000 | +0.056625 | +11.566% |
| scale-016 | whole | MAX | 1.635458/1.815959 | 2.145708/1.472166 | +0.083229 | +4.823% |
| scale-150 | whole | P99 | 6.610125/6.926334 | 7.788292/7.019083 | +0.635458 | +9.389% |

### Individual-run latency

All latency values are ms. Each row has its own quantiles and denominator.
The same raw samples produce both boundaries. Ultra still has observations above
100 ms; all normal, homogeneous-size and density observations are below 100 ms.

#### Whole command

| Case | Run | P50 | P95 | P99 | MAX | Mean | >100 ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| small-world | A1 | 1.259167 | 1.935958 | 2.174083 | 3.074042 | 1.345428 | 0/700 |
| small-world | B1 | 1.165666 | 1.734875 | 2.037000 | 2.553916 | 1.215631 | 0/700 |
| small-world | B2 | 1.160583 | 1.719833 | 2.022666 | 3.060750 | 1.198740 | 0/700 |
| small-world | A2 | 1.322583 | 1.956709 | 2.167583 | 3.050875 | 1.373808 | 0/700 |
| gameplay-30 | A1 | 0.280167 | 0.909958 | 1.233542 | 2.491667 | 0.334342 | 0/700 |
| gameplay-30 | B1 | 0.104542 | 0.985583 | 1.321417 | 3.961292 | 0.172965 | 0/700 |
| gameplay-30 | B2 | 0.105083 | 0.983917 | 1.208625 | 1.940292 | 0.159728 | 0/700 |
| gameplay-30 | A2 | 0.275500 | 0.812833 | 1.280000 | 2.773834 | 0.332906 | 0/700 |
| gameplay-100 | A1 | 1.288791 | 3.393083 | 4.116958 | 8.983542 | 1.419545 | 0/700 |
| gameplay-100 | B1 | 0.752208 | 2.934167 | 4.491917 | 7.349500 | 0.894733 | 0/700 |
| gameplay-100 | B2 | 0.722750 | 2.413916 | 4.503667 | 7.214750 | 0.851385 | 0/700 |
| gameplay-100 | A2 | 1.278209 | 3.376917 | 4.233083 | 9.276125 | 1.429060 | 0/700 |
| gameplay-192 | A1 | 5.328875 | 18.234833 | 21.199916 | 42.642334 | 6.155357 | 0/700 |
| gameplay-192 | B1 | 3.534709 | 15.583083 | 24.508041 | 34.834000 | 4.666202 | 0/700 |
| gameplay-192 | B2 | 3.727417 | 13.377416 | 25.520125 | 34.681958 | 4.716763 | 0/700 |
| gameplay-192 | A2 | 5.517375 | 13.315292 | 21.724042 | 42.912000 | 6.613111 | 0/700 |
| ultra-64 | A1 | 100.400916 | 260.274208 | 289.602708 | 296.587125 | 112.814707 | 51/100 |
| ultra-64 | B1 | 67.112667 | 152.688625 | 169.745708 | 173.260542 | 72.865155 | 34/100 |
| ultra-64 | B2 | 64.695375 | 151.722792 | 166.887459 | 167.538250 | 71.030189 | 31/100 |
| ultra-64 | A2 | 93.225833 | 246.981292 | 288.700792 | 292.873291 | 108.104756 | 43/100 |
| ultra-64-conditions | A1 | 125.775791 | 246.275417 | 279.597375 | 281.056750 | 126.768045 | 67/100 |
| ultra-64-conditions | B1 | 79.243000 | 165.865583 | 181.668000 | 187.551875 | 84.924087 | 34/100 |
| ultra-64-conditions | B2 | 79.084291 | 166.087917 | 180.953958 | 193.379125 | 85.689469 | 34/100 |
| ultra-64-conditions | A2 | 126.525166 | 245.108083 | 288.545334 | 289.212375 | 129.978034 | 67/100 |
| scale-008 | A1 | 0.084917 | 0.264750 | 0.331791 | 0.986792 | 0.100530 | 0/700 |
| scale-008 | B1 | 0.031292 | 0.273583 | 0.350875 | 0.798917 | 0.046776 | 0/700 |
| scale-008 | B2 | 0.031375 | 0.176917 | 0.344542 | 0.760958 | 0.047181 | 0/700 |
| scale-008 | A2 | 0.085291 | 0.230834 | 0.343208 | 0.982208 | 0.101809 | 0/700 |
| scale-016 | A1 | 0.171542 | 0.453916 | 0.645541 | 1.635458 | 0.203790 | 0/700 |
| scale-016 | B1 | 0.059583 | 0.554416 | 0.827708 | 2.145708 | 0.094222 | 0/700 |
| scale-016 | B2 | 0.060000 | 0.538000 | 0.696041 | 1.472166 | 0.091839 | 0/700 |
| scale-016 | A2 | 0.171167 | 0.525250 | 0.903834 | 1.815959 | 0.209092 | 0/700 |
| scale-032 | A1 | 0.356250 | 1.052750 | 2.068292 | 3.384833 | 0.428034 | 0/700 |
| scale-032 | B1 | 0.119084 | 0.896000 | 1.360333 | 3.216750 | 0.184110 | 0/700 |
| scale-032 | B2 | 0.118833 | 1.132166 | 1.304042 | 3.008833 | 0.181034 | 0/700 |
| scale-032 | A2 | 0.358417 | 1.090458 | 1.310000 | 3.416000 | 0.420998 | 0/700 |
| scale-064 | A1 | 0.760125 | 2.176667 | 2.839209 | 8.122375 | 0.900065 | 0/700 |
| scale-064 | B1 | 0.247083 | 1.896708 | 2.705458 | 6.196000 | 0.376947 | 0/700 |
| scale-064 | B2 | 0.239417 | 1.790833 | 2.794542 | 5.627709 | 0.377594 | 0/700 |
| scale-064 | A2 | 0.736458 | 1.949542 | 2.712125 | 7.642250 | 0.870487 | 0/700 |
| scale-100 | A1 | 1.393583 | 3.604916 | 4.910916 | 11.935041 | 1.617255 | 0/700 |
| scale-100 | B1 | 0.373000 | 2.204667 | 4.839000 | 9.436333 | 0.604088 | 0/700 |
| scale-100 | B2 | 0.373667 | 3.353167 | 5.073084 | 10.876625 | 0.616721 | 0/700 |
| scale-100 | A2 | 1.394667 | 3.416041 | 5.057917 | 13.489125 | 1.607627 | 0/700 |
| scale-150 | A1 | 1.962375 | 5.478458 | 6.610125 | 19.680250 | 2.314422 | 0/700 |
| scale-150 | B1 | 0.603958 | 3.991417 | 7.788292 | 17.520125 | 0.995406 | 0/700 |
| scale-150 | B2 | 0.592500 | 3.535417 | 7.019083 | 20.276167 | 0.983071 | 0/700 |
| scale-150 | A2 | 1.982250 | 5.660833 | 6.926334 | 21.801417 | 2.332178 | 0/700 |
| scale-192 | A1 | 2.823042 | 7.401167 | 9.247584 | 28.660875 | 3.299993 | 0/700 |
| scale-192 | B1 | 0.747834 | 5.488500 | 9.264584 | 22.348083 | 1.248260 | 0/700 |
| scale-192 | B2 | 0.742917 | 5.877125 | 9.539334 | 21.570042 | 1.286002 | 0/700 |
| scale-192 | A2 | 2.806042 | 7.676583 | 9.852792 | 29.593791 | 3.281467 | 0/700 |
| spaces-064-due-1000ms | A1 | 1.025083 | 5.202792 | 7.363958 | 11.794875 | 1.532029 | 0/700 |
| spaces-064-due-1000ms | B1 | 0.246333 | 3.996625 | 5.075334 | 8.076666 | 0.605277 | 0/700 |
| spaces-064-due-1000ms | B2 | 0.250792 | 4.202667 | 5.984250 | 8.015416 | 0.615882 | 0/700 |
| spaces-064-due-1000ms | A2 | 1.010125 | 5.111792 | 6.702458 | 13.114667 | 1.494412 | 0/700 |
| spaces-064-due-500ms | A1 | 1.090959 | 5.246708 | 6.426291 | 12.753584 | 1.823747 | 0/700 |
| spaces-064-due-500ms | B1 | 0.266625 | 4.091708 | 5.683708 | 8.109375 | 0.857069 | 0/700 |
| spaces-064-due-500ms | B2 | 0.266292 | 4.080458 | 5.186875 | 8.374291 | 0.848765 | 0/700 |
| spaces-064-due-500ms | A2 | 1.076417 | 5.048375 | 6.603208 | 12.939417 | 1.784761 | 0/700 |
| spaces-064-due-200ms | A1 | 2.136709 | 5.455166 | 6.307208 | 12.719458 | 2.734727 | 0/700 |
| spaces-064-due-200ms | B1 | 0.440167 | 4.049292 | 5.838875 | 10.606750 | 1.571302 | 0/700 |
| spaces-064-due-200ms | B2 | 1.213167 | 3.946292 | 5.141375 | 8.175250 | 1.553661 | 0/700 |
| spaces-064-due-200ms | A2 | 1.377375 | 5.386333 | 6.694791 | 11.716291 | 2.725381 | 0/700 |
| spaces-064-due-100ms | A1 | 4.056458 | 5.381250 | 6.377625 | 11.349083 | 4.159882 | 0/700 |
| spaces-064-due-100ms | B1 | 2.597041 | 4.108458 | 5.584916 | 8.449166 | 2.768660 | 0/700 |
| spaces-064-due-100ms | B2 | 2.590875 | 4.010583 | 5.202834 | 7.732208 | 2.734543 | 0/700 |
| spaces-064-due-100ms | A2 | 4.086791 | 5.439833 | 7.030541 | 13.576375 | 4.240282 | 0/700 |
| spaces-008-due-100ms | A1 | 0.473583 | 0.670750 | 0.940417 | 1.451041 | 0.497934 | 0/700 |
| spaces-008-due-100ms | B1 | 0.264000 | 0.471291 | 0.660625 | 1.234583 | 0.291455 | 0/700 |
| spaces-008-due-100ms | B2 | 0.263292 | 0.462291 | 0.656333 | 1.450916 | 0.291690 | 0/700 |
| spaces-008-due-100ms | A2 | 0.486791 | 0.677250 | 0.923542 | 1.589292 | 0.511174 | 0/700 |
| spaces-192-due-100ms | A1 | 13.155000 | 17.939875 | 24.456250 | 44.824000 | 13.612971 | 0/700 |
| spaces-192-due-100ms | B1 | 8.609709 | 12.987625 | 15.739000 | 30.613041 | 9.108928 | 0/700 |
| spaces-192-due-100ms | B2 | 8.850875 | 14.184959 | 17.534416 | 29.918708 | 9.434028 | 0/700 |
| spaces-192-due-100ms | A2 | 13.185125 | 17.038667 | 20.145916 | 42.286209 | 13.559568 | 0/700 |

#### Core command

| Case | Run | P50 | P95 | P99 | MAX | Mean | >100 ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| small-world | A1 | 1.165209 | 1.765250 | 1.961500 | 2.434125 | 1.240849 | 0/700 |
| small-world | B1 | 1.031958 | 1.494458 | 1.703042 | 1.990333 | 1.070164 | 0/700 |
| small-world | B2 | 1.032375 | 1.461875 | 1.654833 | 2.845833 | 1.056255 | 0/700 |
| small-world | A2 | 1.217458 | 1.778875 | 1.933625 | 2.099583 | 1.267346 | 0/700 |
| gameplay-30 | A1 | 0.263459 | 0.673375 | 0.999584 | 2.238167 | 0.309601 | 0/700 |
| gameplay-30 | B1 | 0.082666 | 0.766625 | 1.006833 | 3.923917 | 0.139236 | 0/700 |
| gameplay-30 | B2 | 0.083250 | 0.434875 | 0.950166 | 1.472375 | 0.126159 | 0/700 |
| gameplay-30 | A2 | 0.260500 | 0.698667 | 0.996292 | 2.422084 | 0.308711 | 0/700 |
| gameplay-100 | A1 | 1.177917 | 2.651584 | 3.495250 | 8.084750 | 1.301942 | 0/700 |
| gameplay-100 | B1 | 0.593750 | 2.135916 | 3.594833 | 6.055833 | 0.738788 | 0/700 |
| gameplay-100 | B2 | 0.586167 | 1.899125 | 3.674459 | 6.092416 | 0.715058 | 0/700 |
| gameplay-100 | A2 | 1.174291 | 2.536042 | 3.554208 | 8.395125 | 1.310306 | 0/700 |
| gameplay-192 | A1 | 4.920708 | 9.574416 | 18.657375 | 39.029000 | 5.675397 | 0/700 |
| gameplay-192 | B1 | 3.110584 | 8.871000 | 20.820417 | 28.805875 | 3.997186 | 0/700 |
| gameplay-192 | B2 | 3.094208 | 8.414167 | 21.616416 | 28.322667 | 4.030672 | 0/700 |
| gameplay-192 | A2 | 5.174667 | 10.909666 | 18.995125 | 38.346292 | 6.123676 | 0/700 |
| ultra-64 | A1 | 89.325625 | 244.218250 | 270.707792 | 272.183667 | 103.171066 | 43/100 |
| ultra-64 | B1 | 50.078208 | 130.177417 | 137.576375 | 147.225459 | 59.946481 | 19/100 |
| ultra-64 | B2 | 48.928833 | 128.637042 | 141.556708 | 142.348792 | 58.443492 | 19/100 |
| ultra-64 | A2 | 85.050667 | 231.427334 | 270.217792 | 271.893541 | 98.782489 | 43/100 |
| ultra-64-conditions | A1 | 114.051417 | 224.992959 | 261.705000 | 270.945292 | 117.273050 | 67/100 |
| ultra-64-conditions | B1 | 63.752583 | 142.956166 | 156.473750 | 156.744792 | 72.054404 | 30/100 |
| ultra-64-conditions | B2 | 63.340375 | 143.571375 | 156.509875 | 168.506458 | 72.928452 | 31/100 |
| ultra-64-conditions | A2 | 116.205333 | 232.551334 | 268.548000 | 278.370541 | 120.284340 | 67/100 |
| scale-008 | A1 | 0.078208 | 0.219916 | 0.274167 | 0.822625 | 0.090878 | 0/700 |
| scale-008 | B1 | 0.023042 | 0.153917 | 0.255375 | 0.640333 | 0.034925 | 0/700 |
| scale-008 | B2 | 0.023166 | 0.126417 | 0.262417 | 0.603750 | 0.035059 | 0/700 |
| scale-008 | A2 | 0.078750 | 0.202875 | 0.275916 | 0.846250 | 0.091752 | 0/700 |
| scale-016 | A1 | 0.161167 | 0.382833 | 0.532916 | 1.400916 | 0.188595 | 0/700 |
| scale-016 | B1 | 0.045459 | 0.260958 | 0.575542 | 1.157333 | 0.071294 | 0/700 |
| scale-016 | B2 | 0.045542 | 0.274334 | 0.546459 | 1.194209 | 0.070679 | 0/700 |
| scale-016 | A2 | 0.160708 | 0.442042 | 0.630584 | 1.555958 | 0.189408 | 0/700 |
| scale-032 | A1 | 0.338667 | 0.789542 | 1.178792 | 3.053667 | 0.396853 | 0/700 |
| scale-032 | B1 | 0.094084 | 0.530917 | 1.137750 | 2.692916 | 0.150245 | 0/700 |
| scale-032 | B2 | 0.093708 | 0.524208 | 1.033583 | 2.525459 | 0.145699 | 0/700 |
| scale-032 | A2 | 0.342583 | 0.923875 | 1.125792 | 3.067000 | 0.393377 | 0/700 |
| scale-064 | A1 | 0.730917 | 1.748917 | 2.361292 | 7.442417 | 0.844373 | 0/700 |
| scale-064 | B1 | 0.198125 | 1.228875 | 2.227167 | 5.296375 | 0.313175 | 0/700 |
| scale-064 | B2 | 0.190375 | 1.215708 | 2.290375 | 4.651125 | 0.311508 | 0/700 |
| scale-064 | A2 | 0.710250 | 1.731500 | 2.250875 | 6.998417 | 0.818569 | 0/700 |
| scale-100 | A1 | 1.354375 | 3.206792 | 4.013042 | 10.970291 | 1.530005 | 0/700 |
| scale-100 | B1 | 0.298334 | 1.801792 | 3.553625 | 8.065500 | 0.497787 | 0/700 |
| scale-100 | B2 | 0.298833 | 1.754875 | 4.135041 | 9.450875 | 0.510483 | 0/700 |
| scale-100 | A2 | 1.351834 | 2.948833 | 3.843834 | 12.463542 | 1.522528 | 0/700 |
| scale-150 | A1 | 1.912000 | 4.023916 | 5.758625 | 17.928167 | 2.190809 | 0/700 |
| scale-150 | B1 | 0.509917 | 3.352458 | 5.640541 | 13.165292 | 0.826936 | 0/700 |
| scale-150 | B2 | 0.491667 | 2.753625 | 5.824750 | 15.569291 | 0.830973 | 0/700 |
| scale-150 | A2 | 1.934959 | 4.702167 | 6.135958 | 18.009083 | 2.212892 | 0/700 |
| scale-192 | A1 | 2.758916 | 6.006583 | 7.854583 | 26.265333 | 3.127204 | 0/700 |
| scale-192 | B1 | 0.619083 | 4.161250 | 7.302750 | 17.614417 | 1.046738 | 0/700 |
| scale-192 | B2 | 0.622000 | 3.746708 | 8.248959 | 18.406500 | 1.070691 | 0/700 |
| scale-192 | A2 | 2.737334 | 6.131375 | 7.934333 | 25.053084 | 3.112509 | 0/700 |
| spaces-064-due-1000ms | A1 | 0.993000 | 4.905500 | 7.001208 | 10.977000 | 1.470965 | 0/700 |
| spaces-064-due-1000ms | B1 | 0.197417 | 3.594708 | 4.599458 | 6.974458 | 0.535580 | 0/700 |
| spaces-064-due-1000ms | B2 | 0.201833 | 3.764458 | 4.671791 | 6.871083 | 0.540932 | 0/700 |
| spaces-064-due-1000ms | A2 | 0.979667 | 4.857417 | 6.151708 | 10.375458 | 1.428089 | 0/700 |
| spaces-064-due-500ms | A1 | 1.059000 | 4.972833 | 6.060041 | 11.819083 | 1.754401 | 0/700 |
| spaces-064-due-500ms | B1 | 0.217167 | 3.547834 | 4.685416 | 6.942625 | 0.774991 | 0/700 |
| spaces-064-due-500ms | B2 | 0.215375 | 3.575542 | 4.722833 | 7.176083 | 0.775384 | 0/700 |
| spaces-064-due-500ms | A2 | 1.046000 | 4.866958 | 6.200750 | 11.828042 | 1.717812 | 0/700 |
| spaces-064-due-200ms | A1 | 2.106625 | 5.071916 | 5.965083 | 11.511209 | 2.669237 | 0/700 |
| spaces-064-due-200ms | B1 | 0.415209 | 3.439583 | 4.610750 | 7.546209 | 1.480777 | 0/700 |
| spaces-064-due-200ms | B2 | 1.183708 | 3.493542 | 4.610875 | 6.935667 | 1.468926 | 0/700 |
| spaces-064-due-200ms | A2 | 1.347666 | 4.987583 | 6.242334 | 10.757333 | 2.655930 | 0/700 |
| spaces-064-due-100ms | A1 | 4.020041 | 5.112792 | 6.049042 | 10.351708 | 4.091118 | 0/700 |
| spaces-064-due-100ms | B1 | 2.554792 | 3.621500 | 4.552750 | 7.222875 | 2.678273 | 0/700 |
| spaces-064-due-100ms | B2 | 2.534375 | 3.533291 | 4.476375 | 6.494000 | 2.638343 | 0/700 |
| spaces-064-due-100ms | A2 | 4.053708 | 5.178083 | 6.204083 | 13.492542 | 4.164752 | 0/700 |
| spaces-008-due-100ms | A1 | 0.466334 | 0.623167 | 0.831750 | 1.440916 | 0.484344 | 0/700 |
| spaces-008-due-100ms | B1 | 0.255000 | 0.404041 | 0.546167 | 1.204583 | 0.276765 | 0/700 |
| spaces-008-due-100ms | B2 | 0.254167 | 0.400459 | 0.540375 | 0.902542 | 0.275046 | 0/700 |
| spaces-008-due-100ms | A2 | 0.478292 | 0.630750 | 0.814917 | 1.578125 | 0.495870 | 0/700 |
| spaces-192-due-100ms | A1 | 13.068833 | 16.984000 | 24.398167 | 38.972458 | 13.418014 | 0/700 |
| spaces-192-due-100ms | B1 | 8.509375 | 11.808375 | 14.366167 | 24.514500 | 8.888973 | 0/700 |
| spaces-192-due-100ms | B2 | 8.713625 | 12.948541 | 16.689375 | 29.680083 | 9.191445 | 0/700 |
| spaces-192-due-100ms | A2 | 13.089166 | 16.361541 | 19.368917 | 36.224875 | 13.371788 | 0/700 |

### Correctness, review and remaining limits

Final source4 passes formatting, complete native lint, ASan/UBSan, the exact staged
release runner, native build, the unchanged 328-operation / 89-trace public corpus
and 22 independent admissions, 4,200 full ordered reply/checkpoint/signed-zero
comparisons, and 4,204 explicit independent World inspections. Inspections leave
checkpoint bytes unchanged. Fourteen fresh standard-size and twelve fresh derived
full-stream TS/native parities, plus twelve cold schedule audits, pass before their
timings. Exact raw hashes, source/artifact/toolchain/input fences and actual child
exit codes bind each result. A freeze label alone never certifies execution.

The final bound source includes the lint-discovered explicit CatalogSpace mask
bounds and test-only size conversions; final native/release/sanitizer/lint and
public gates followed those fixes. Earlier retrofit, JSON, candidate3 and two
rejected binary-harness setup experiments remain diagnostic history under `.out`;
none substitutes for source4 evidence. Every current timing is retained. The old
tracked performance report remains in Git history rather than being duplicated.

Standalone read-only reviews cover construction/rollback, memory/RouteRead,
public harness, exact frozen18-versus4 architecture and all actual timing axes.
Independent reviewers recompute per-run statistics and hashes, retain all thirteen
positive deltas and the saturated-growth debt, and establish no open P1/P2 in
those reviewed cuts. Their scope is finite evidence, not mathematical correctness,
optimality or platform adoption.

Concrete remaining costs:

- A new maximum guard depth initializes O(P) Saved entries; retained lanes consume
  O(P×L) entries and page birth extends L lanes, with geometric copies. Warm lane
  reopen is O(1), close/rollback visits touched pages. Deep cold nesting and late
  sparse-column growth are not measured away by warm streams.
- Due heaps and exact cohort sorts retain O(D log N) / O(D log D) work at saturation;
  conditional gates, held/blocked retries and actual bodies still run. Batch repair
  and exact wheels remain unadopted hypotheses, not credited improvements.
- Material admission gathers/ranks actual local Board stock and runs matching;
  routing/placement inspect bounded Board geometry. A public Order is Board-limited
  under current lowering; an internal Reach::world branch is not presented as a
  reachable global Order benchmark. Explicit global reads/admission/snapshot/
  inspection remain global work.
- Terminal captures still own vectors and may allocate/sort actual subtrees.
  Planner, route, material, scheduler and wire scratch retain peak capacities.
  Physical recycling does not remove sparse Column/page-key/hash high-water costs;
  grown hash ranges and session pool blocks remain retained. The settled-Job bitset
  spans this command's issued-ID delta, not solely its number of Jobs.
- PageStore allocation counters are pooled-resource requests, not all allocations
  or RSS. Owning replies still copy bytes into JS. No whole-engine allocation-free,
  cache-hit, peak-memory or universal constant-time claim is made.

After all native execution and analyses ended, documentation was updated to match
the completed implementation and exact closed-producer publication proof. Frozen
contract snapshots remain historical. The final documentation bridge separately
checks unchanged measured code, native/release artifacts and all build inputs;
there is no relink or reassignment of old timing results.

### Local reproduction and evidence

Commands are owned by `Argcfile.sh`: `argc next-setup`, `argc next-check`,
`argc next-check --sanitize`, `argc next-lint`, `argc next-native-build`.
The completed frozen experiment uses `.out/cpp-greenfield/run.mjs` through
`argc tool`; its `corpus`, `compare`, `inspect`, `timing`, `scale-correctness`,
`scale-timing` and analysis modes retain exact participant/source checks. The
derived density driver requires reviewed protocol SHA256
`ebb6e65fbf9b00c600918f3ffb78a77087997001534421928dc57e5f7856e750`.
Existing output directories are immutable; a later source/contract epoch needs
fresh preparation rather than relabeling or overwriting these runs. Coordinate
CPU ownership before any new timing.

All paths below are relative to `.out/cpp-greenfield/` in this worktree:

- `candidates/next-read-4/`, `reference-v18/`, `reference-v18-selection.json`:
  source snapshots, native/release/dSYM/LTO objects, build/input proofs, accepted
  selection and copied promotion evidence.
- `next-read-4.{corpus,correctness,inspection}/`, `next-read-4.release-run.json`,
  `next-read-{lint-4b,sanitize-4,native-4,release-run-4}.log`: actual gates.
- `next-read-4.{normal-timing,ultra-timing,scale-correctness,scale-timing}/`,
  `work-density/next-read-4/{correctness,timing}/`:
  raw samples, commands, actual exits and before/after/system receipts.
- `next-read-4-presentation/`: offline PNG/SVG/CSV/manifest and numeric growth
  figures; `boost-probe/`: separate 16-kernel hypothesis evidence.
- `final-architecture-challenge-18-vs-4.md`, `read-path-independent-review.md`,
  `next-read-4-independent-{performance,scale,density}-review.md` and the final
  documentation bridge: independent source, metric and provenance reviews.

Authoritative offline analyses and timing receipts:

| Local evidence | SHA256 |
| --- | --- |
| `next-read-4.analysis.json` | `79206916882728e743518ca1bc75f0dcf032dad442c6e53102c12ecf08063b4e` |
| `next-read-4.scale-analysis.json` | `071e34cc5158449878fae369487eee96511a365224d52edb4fe36332d076b671` |
| `work-density/next-read-4/analysis.json` | `3377ef46552fc121916c159bcea415d3f26caee29ab3fe735baedec516b134dc` |
| `next-read-4.normal-timing/receipt.json` | `bdf70febc08ecf44a854488c1952f645d2ed8868369fd0622273d883dea0bec3` |
| `next-read-4.ultra-timing/receipt.json` | `d97e69841d4069f48bc0f21ab8d9687847247c2944e12783d47b02eb052acf5b` |
| `next-read-4.scale-timing/receipt.json` | `f3104e1e093e56ad54c1f77b1e03edb186bb61db7570f2d5fb12f11ab33f5ede` |
| `work-density/next-read-4/timing/receipt.json` | `a52a412a7db60fb9843f6c59aa5b39da5793e9c9c23702f5a412bc49b65d07e9` |
