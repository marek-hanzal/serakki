import type { EngineBenchmarkResultSchema } from "~/serakki-utils/schema/EngineBenchmarkResultSchema";

export const renderEngineBenchmarkReportFn = ({
	results,
	machine,
	totals,
}: {
	readonly results: readonly EngineBenchmarkResultSchema.Type[];
	readonly machine: string;
	readonly totals: readonly number[];
}) => {
	const numberFn = (value: number) => value.toFixed(2);
	return [
		`# C++ WASM engine benchmark — ${machine}`,
		"Whole public SKB2 command cost on this host; no TypeScript gameplay implementation is executed. The paired native/WASM matrix is owned by argc engine-benchmark.",
		"",
		`| Scenario | Spaces | Items | Mean ms | P50 ms | P95 ms | P99 ms | MAX ms | >${results[0].stepMs} ms count | Startup ms | Process total ms |`,
		"| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
		...results.map(
			(r, i) =>
				`| ${r.name} | ${r.spaces} | ${r.items} | ${numberFn(r.mean)} | ${numberFn(r.p50)} | ${numberFn(r.p95)} | ${numberFn(r.p99)} | ${numberFn(r.max)} | ${r.blocks.flatMap(({ samples }) => samples).filter((sample) => sample > r.stepMs).length} | ${numberFn(r.startupMs)} | ${numberFn(totals[i])} |`,
		),
		"",
	].join("\n");
};
