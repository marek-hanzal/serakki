import type { EngineBenchmarkResultSchema } from "~/serakki-utils/schema/EngineBenchmarkResultSchema";
import { summarizeEngineBenchmarkFn } from "~/serakki-utils/fn/summarizeEngineBenchmarkFn";

const histogramFn = (values: readonly number[]) => {
	const counts = new Map<number, number>();
	for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
	return [
		...counts,
	]
		.sort(([a], [b]) => a - b)
		.map(([size, count]) => `${size} → ${count}`)
		.join(", ");
};

/** One replaceable report; Git owns history and changed workload hashes remain visible. */
export const renderEngineBenchmarkReportFn = ({
	results,
	head,
	sourceHash,
	bundleHash,
	machine,
	power,
	totals,
	recordedAt,
}: {
	readonly results: readonly EngineBenchmarkResultSchema.Type[];
	readonly head: string;
	readonly sourceHash: string;
	readonly bundleHash: string;
	readonly machine: string;
	readonly power: string;
	readonly totals: readonly number[];
	readonly recordedAt: string;
}) => {
	const numberFn = (value: number) => value.toFixed(1);
	return [
		"# Engine benchmark",
		"",
		`Recorded: ${recordedAt}`,
		"",
		`Base HEAD: \`${head}\`. Engine-source/executed-workload digest: \`${sourceHash}\`. Minified runner SHA-256: \`${bundleHash}\`.`,
		"",
		`Machine: ${machine}. ${power}`,
		"",
		`Runtime: ${results[0].node}. Background rotation: ${results[0].policyMs} ms. Fixed quantum: ${results[0].stepMs} ms. Seed: 998.`,
		"",
		"Run `argc benchmark` with no arguments. It replaces this report only after every scenario succeeds. Raw inputs, samples, blocks and logs stay in `.out/engine-benchmark/`.",
		"",
		"## Method",
		"",
		"Each scenario runs in a fresh Node process using the same minified current-source runner. It admits the authored Config, starts the canonical Runtime, seeds ordinary queue intents, warms up for seven complete background rotations, then measures fourteen more rotations. Seven visits cover the longest repeating Lifetime (700 ms at one 100 ms visit per rotation). Each timed sample calls the real serialized `advanceRuntimeElapsedFx` for exactly one quantum, including validation, atomic commit and public event projection. Nothing is subtracted from these calls. Census, activity accounting and progress logging occur outside the timed samples and remain in the total process time.",
		"",
		"This is a Node engine benchmark, not a DedicatedWorker/client round-trip, Pixi, UI or automatic wall-clock pacing benchmark. Do not compare its absolute times with earlier browser measurements. Source hashes identify revisions; compare matching workload hashes and machine/toolchain conditions through Git. Startup includes process/module startup, Config validation, world creation and initial queue admission; total includes startup, warmup, measured calls, accounting and shutdown.",
		"",
		"The digest binds engine bytes captured while bundling, the lockfile, synthetic template and exact process-input JSON hashes. It identifies the executed engine and admitted workload, including working-tree changes; it does not claim to fingerprint the already-loaded host/report implementation. Raw manifest and inputs retain the complete evidence.",
		"",
		"## Timings",
		"",
		`All timings are milliseconds. >${results[0].stepMs} ms is the fraction of measured calls exceeding the fixed-step budget.`,
		"",
		`| Scenario | Spaces | Items / active | Current board / Items | Startup | Mean | P50 | P95 | P99 | Max | >${results[0].stepMs} ms | Total |`,
		"| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
		...results.map(
			(r, i) =>
				`| ${r.name} | ${r.spaces} | ${r.items} / ${r.activeOwners} | ${r.currentGeometry} / ${r.currentItems} | ${numberFn(r.startupMs)} | ${numberFn(r.mean)} | ${numberFn(r.p50)} | ${numberFn(r.p95)} | ${numberFn(r.p99)} | ${numberFn(r.max)} | ${numberFn(r.overBudget)}% | ${numberFn(totals[i])} |`,
		),
		"",
		"## Batch distribution and hash collisions",
		"",
		"The production scheduler keeps stable hash slots, so equal visit frequency does not imply equal batch sizes. Batch size includes the current Space exactly once. Histograms show background Spaces → steps in one complete rotation. A heavy hub means authored occupancy ≥75% and active fraction ≥50%; hub counts exclude the current Space. Selection is read with the real scheduler before each timed call, outside its measured duration.",
		"",
		"| Scenario | Mean / max batch | Background Space histogram | Background hubs | Max hubs together | Hub histogram |",
		"| --- | ---: | --- | ---: | ---: | --- |",
		...results.map((r) => {
			const sizes = r.blocks.flatMap(({ batchSizes }) => batchSizes);
			return `| ${r.name} | ${numberFn(sizes.reduce((sum, size) => sum + size, 0) / sizes.length)} / ${Math.max(...sizes)} | ${histogramFn(r.blocks[0].batchSizes.map((size) => size - 1))} | ${r.backgroundHubs} | ${Math.max(...r.hubSlots)} | ${histogramFn(r.hubSlots)} |`;
		}),
		"",
		"The colliding case retains the eight-hub layout and moves only the eight hub definition identities to names that collide at the 5000/100 policy. The runner verifies all eight really share one slot; a cadence change requires refreshing those fixture IDs. It is an adversarial scheduling case, not a bit-identical RNG/workload pair with the ordinary eight-hub case. P99 and the groups below expose spikes that P95 can miss when a heavy slot occurs only once per rotation.",
		"",
		"| Scenario | Background hubs in step | Samples | Mean | P95 | P99 | Max |",
		"| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
		...results.flatMap((r) => {
			const samples = r.blocks.flatMap((b) =>
				b.samples.map((ms, index) => ({
					ms,
					hubs: b.hubBatches[index],
				})),
			);
			return [
				...new Set(samples.map(({ hubs }) => hubs)),
			]
				.sort((a, b) => a - b)
				.map((count) => {
					const values = samples.filter(({ hubs }) => hubs === count).map(({ ms }) => ms);
					const stats = summarizeEngineBenchmarkFn(values, r.stepMs);
					return `| ${r.name} | ${count} | ${values.length} | ${numberFn(stats.mean)} | ${numberFn(stats.p95)} | ${numberFn(stats.p99)} | ${numberFn(stats.max)} |`;
				});
		}),
		"",
		"## Workloads and activity",
		"",
		"Hub/away pairs use identical initial worlds and deterministic identity streams; only the current Space differs. World hashes exclude that viewpoint. The sparse rooms intentionally have less activity; movement lanes keep one free cell and couriers retain an output/return cell. Every active room also has five Interval alternatives and five Reactions. Density is authored occupancy, not a promise that every occupied cell is active.",
		"",
		"| Scenario | Geometry (rooms × width×height) | Warmup / measured steps | Moves | Completed Jobs | Autofill starts | Expiries | Reaction attempts | Space effects | World hash |",
		"| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |",
		...results.map(
			(r) =>
				`| ${r.name} | ${Object.entries(r.geometry)
					.map(([size, count]) => `${count} × ${size}`)
					.join(
						", ",
					)} | ${r.warmupSteps} / ${r.measuredSteps} | ${r.work.moves} | ${r.work.jobs} | ${r.work.deliveries} | ${r.work.expiries} | ${r.work.attempts} | ${r.work.spaceHits} | \`${r.worldHash.slice(0, 16)}\` |`,
		),
		"",
		...results.map(
			(r) =>
				`- **${r.name}:** ${r.description}. Block means: ${r.blocks.map((b) => numberFn(b.mean)).join(", ")} ms. Surviving Items: ${r.blocks.map((b) => b.items).join(", ")}.`,
		),
		"",
		"A run fails on domain errors, Reaction cascade rejection, changed population or missing Move, interaction, Job completion, delivery, expiry, Counter, Reaction or Space activity in either seven-rotation measured renewal cycle. Individual blocks may legitimately have no action of one type. Per-rotation job/queue counts, activity and timings are retained in raw JSON; an unchanged Item count alone is not considered a healthy workload. The 192-room case is an explicit extreme, not a supported latency guarantee.",
		"",
	].join("\n");
};
