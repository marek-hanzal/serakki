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
		`# Engine benchmark — ${machine}`,
		"",
		`| Scenario | Spaces | Items | Mean ms | P95 ms | P99 ms | Max ms | >${results[0].stepMs} ms % | Startup ms | Total s |`,
		"| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
		...results.map(
			(r, i) =>
				`| ${r.name} | ${r.spaces} | ${r.items} | ${numberFn(r.mean)} | ${numberFn(r.p95)} | ${numberFn(r.p99)} | ${numberFn(r.max)} | ${numberFn(r.overBudget)} | ${numberFn(r.startupMs)} | ${numberFn(totals[i] / 1000)} |`,
		),
		"",
	].join("\n");
};
