import assert from "node:assert/strict";
import { Effect, FileSystem } from "effect";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";
import { EngineBenchmarkResultSchema } from "~benchmark/schema/EngineBenchmarkResultSchema";

const columns = EngineBenchmarkResultSchema.keyof().options;
const timeColumns = [
	[
		"mean",
		"mean_ms",
	],
	[
		"p50",
		"p50_ms",
	],
	[
		"p95",
		"p95_ms",
	],
	[
		"p99",
		"p99_ms",
	],
	[
		"max",
		"max_ms",
	],
] as const;
const signedPercent = new Intl.NumberFormat("en-US", {
	useGrouping: false,
	signDisplay: "exceptZero",
	minimumFractionDigits: 1,
	maximumFractionDigits: 1,
});

const seriesFn = ({ scenario, host, ticks }: EngineBenchmarkResultSchema.Type) =>
	[
		scenario,
		host,
		ticks,
	].join("\t");

const formatComparisonFn = (
	row: EngineBenchmarkResultSchema.Type,
	previous: EngineBenchmarkResultSchema.Type | undefined,
) => {
	const times = timeColumns.map(([label, key]) => {
		const value = row[key];
		const time = label + " " + value.toFixed(4);
		if (previous === undefined) return time;
		const baseline = previous[key];
		if (baseline === 0 && value !== 0) return time + " (+" + value.toFixed(4) + " ms)";
		const delta = baseline === 0 ? 0 : (value / baseline - 1) * 100;
		return time + " (" + signedPercent.format(delta) + "%)";
	});
	const count = ">100ms " + row.over_100ms;
	if (previous === undefined)
		return [
			row.scenario + " [ms]",
			...times,
			count,
			"baseline",
		].join("  ");
	const delta = row.over_100ms - previous.over_100ms;
	const countChange = delta === 0 ? count : count + " (" + (delta > 0 ? "+" : "") + delta + ")";
	return [
		row.scenario + " [ms]",
		...times,
		countChange,
	].join("  ");
};

/** Select the preceding measurement and publish the entire run under the same lock. */
export const appendEngineBenchmarkResultsFx = (
	target: string,
	rows: readonly EngineBenchmarkResultSchema.Type[],
) =>
	Effect.gen(function* () {
		const filesystemWrite = yield* createFilesystemWriteFx();
		const lock = target + ".lock";
		return yield* filesystemWrite.withLockFx(
			lock,
			Effect.gen(function* () {
				const fileSystem = yield* FileSystem.FileSystem;
				const existing = yield* fileSystem.readFileString(target);
				const [header, ...lines] = existing.split(/\r?\n/);
				assert.equal(header, columns.join("\t"), "Invalid benchmark TSV header");
				if (lines.at(-1) === "") lines.pop();

				const previous = new Map<string, EngineBenchmarkResultSchema.Type>();
				for (const line of lines) {
					const cells = line.split("\t");
					assert.equal(cells.length, columns.length, "Invalid benchmark TSV row width");
					const row = EngineBenchmarkResultSchema.parse(
						Object.fromEntries(
							columns.map((column, index) => [
								column,
								cells[index],
							]),
						),
					);
					previous.set(seriesFn(row), row);
				}
				const entries = rows.map((row) => columns.map((column) => row[column]).join("\t"));
				const prefix = existing.endsWith("\n") ? existing : existing + "\n";
				yield* filesystemWrite.replaceFileFx({
					lock,
					target,
					bytes: new TextEncoder().encode(prefix + entries.join("\n") + "\n"),
					atomic: true,
				});
				return rows.map((row) => formatComparisonFn(row, previous.get(seriesFn(row))));
			}),
		);
	});
