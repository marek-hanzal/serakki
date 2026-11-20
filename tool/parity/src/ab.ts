import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { cpus, platform } from "node:os";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { Effect } from "effect";
import { z } from "zod";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { EngineBenchmarkScenarios } from "~benchmark/constant/EngineBenchmarkScenarios";
import { UltraConditionEngineBenchmarkScenario } from "~benchmark/constant/UltraConditionEngineBenchmarkScenario";
import { UltraEngineBenchmarkScenario } from "~benchmark/constant/UltraEngineBenchmarkScenario";
import { createEngineBenchmarkInputFn } from "~benchmark/fn/createEngineBenchmarkInputFn";
import { buildParityKernelFx } from "~parity/fx/buildParityKernelFx";

const directory = resolve(import.meta.dirname, "..");
const root = resolve(directory, "../..");
const { values: options } = parseArgs({
	options: {
		only: {
			type: "string",
		},
		repeats: {
			type: "string",
			default: "5",
		},
		workloads: {
			type: "string",
			default: "tick,snapshot,session",
		},
		warmup: {
			type: "string",
			default: "350",
		},
		measured: {
			type: "string",
			default: "700",
		},
	},
});
const reference = process.env.SERAKKI_PARITY_REFERENCE,
	candidate = process.env.SERAKKI_PARITY_NEXT;
assert.ok(
	reference && candidate,
	"SERAKKI_PARITY_REFERENCE and SERAKKI_PARITY_NEXT must identify both addons.",
);
const engines = [
	`skb2:${reference}`,
	`skb3:${candidate}`,
] as const;
const pmsetFn = (topic: string) =>
	platform() === "darwin"
		? execFileSync(
				"pmset",
				[
					"-g",
					topic,
				],
				{
					encoding: "utf8",
				},
			).trim()
		: "not collected";
const power = pmsetFn("batt");
assert.ok(
	platform() !== "darwin" || power.includes("AC Power"),
	`A/B timing refuses battery power:\n${power}`,
);
const repeats = Number(options.repeats);
const workloads = options.workloads.split(",");
const selected = [
	...EngineBenchmarkScenarios,
	UltraEngineBenchmarkScenario,
	UltraConditionEngineBenchmarkScenario,
].filter(
	({ name }) =>
		options.only === undefined || options.only.split(",").some((prefix) => name.startsWith(prefix)),
);
assert.ok(selected.length > 0, "No benchmark world matches the selection.");
const output = resolve(directory, ".out/ab", new Date().toISOString().replaceAll(":", "-"));
await mkdir(output, {
	recursive: true,
});
await Effect.runPromise(buildParityKernelFx("src/abKernel.ts", resolve(output, "build")));
const kernel = resolve(output, "build/abKernel.mjs");
const template = GameConfigSchema.parse(
	JSON.parse(await readFile(resolve(root, "benchmark/engine-template.json"), "utf8")),
);

// Every timing runs alone in a fresh process.
const kernelFn = async (args: readonly string[]) => {
	const stderr: string[] = [];
	const code = await new Promise<number | null>((complete) => {
		const child = spawn(
			process.execPath,
			[
				"--enable-source-maps",
				kernel,
				...args,
			],
			{
				stdio: [
					"ignore",
					"ignore",
					"pipe",
				],
			},
		);
		child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk.toString()));
		child.on("close", (exit, signal) => complete(signal === null ? exit : -1));
	});
	assert.equal(code, 0, `Kernel ${args[0]} failed: ${stderr.join("").slice(-2000)}`);
};
const measuredSchema = z.object({
	engine: z.string(),
	loadMs: z.number(),
	createMs: z.number(),
	samples: z.array(z.number()),
	stateHash: z.string(),
	rssBytes: z.number(),
});
const quantileFn = (values: readonly number[], quantile: number) => {
	const sorted = values.toSorted((left, right) => left - right);
	return sorted[Math.min(sorted.length - 1, Math.floor(quantile * sorted.length))];
};
const medianFn = (values: readonly number[]) => quantileFn(values, 0.5);

const rows: string[] = [],
	startup: string[] = [],
	records: unknown[] = [];
for (const scenario of selected) {
	const input = resolve(output, `${scenario.name}.input.json`),
		prepared = resolve(output, `${scenario.name}.prepared.json`);
	await writeFile(input, JSON.stringify(createEngineBenchmarkInputFn(template, scenario)));
	console.log(`prepare  ${scenario.name}`);
	await kernelFn([
		"prepare",
		input,
		prepared,
		reference,
	]);
	for (const workload of workloads) {
		const runs: z.infer<typeof measuredSchema>[][] = [
			[],
			[],
		];
		// Pairs alternate their order (AB, BA, …) so drift weighs on both engines alike.
		for (let repeat = 0; repeat < repeats; repeat++)
			for (const index of repeat % 2 === 0
				? [
						0,
						1,
					]
				: [
						1,
						0,
					]) {
				const result = resolve(output, `${scenario.name}.${workload}.${repeat}.${index}.json`);
				await kernelFn([
					"measure",
					prepared,
					result,
					engines[index],
					workload,
					options.warmup,
					options.measured,
				]);
				runs[index].push(measuredSchema.parse(JSON.parse(await readFile(result, "utf8"))));
			}
		const hashes = new Set(runs.flat().map(({ stateHash }) => stateHash));
		assert.equal(
			hashes.size,
			1,
			`Engines ended in different gameplay states: ${scenario.name}/${workload}`,
		);
		const medians = runs.map((engineRuns) => engineRuns.map(({ samples }) => medianFn(samples)));
		const ratios = medians[0].map((value, repeat) => value / medians[1][repeat]);
		const verdict = ratios.every((ratio) => ratio > 1)
			? "faster"
			: ratios.every((ratio) => ratio < 1)
				? "slower"
				: "inconclusive";
		const p95 = runs.map((engineRuns) =>
			medianFn(engineRuns.map(({ samples }) => quantileFn(samples, 0.95))),
		);
		rows.push(
			`| ${scenario.name} | ${workload} | ${medianFn(medians[0]).toFixed(4)} | ${medianFn(medians[1]).toFixed(4)} | ${p95[0].toFixed(4)} | ${p95[1].toFixed(4)} | ${medianFn(ratios).toFixed(2)}× (${Math.min(...ratios).toFixed(2)}–${Math.max(...ratios).toFixed(2)}) | ${verdict} |`,
		);
		if (workload === workloads[0])
			startup.push(
				`| ${scenario.name} | ${medianFn(runs[0].map(({ loadMs }) => loadMs)).toFixed(1)} | ${medianFn(runs[1].map(({ loadMs }) => loadMs)).toFixed(1)} | ${medianFn(runs[0].map(({ createMs }) => createMs)).toFixed(1)} | ${medianFn(runs[1].map(({ createMs }) => createMs)).toFixed(1)} | ${(medianFn(runs[0].map(({ rssBytes }) => rssBytes)) / 2 ** 20).toFixed(0)} | ${(medianFn(runs[1].map(({ rssBytes }) => rssBytes)) / 2 ** 20).toFixed(0)} |`,
			);
		records.push({
			scenario: scenario.name,
			workload,
			medians,
			ratios,
			verdict,
		});
		console.log(rows.at(-1));
	}
}
const report = [
	"# Engine A/B",
	"",
	`${cpus()[0]?.model}, ${cpus().length} CPUs; Node ${process.version}; ${repeats} alternating pairs of fresh processes, ${options.warmup} warmup and ${options.measured} measured ticks each.`,
	`Thermal: ${pmsetFn("therm").replaceAll("\n", "; ")}`,
	"",
	"Milliseconds per tick for the whole call: request encode, engine, reply decode. `tick` advances one step, `snapshot` adds a snapshot, `session` adds the Game Worker's context, publication read and consume, a Board read every 10 ticks and a checkpoint every 300. Speedup is reference ÷ candidate per pair; a verdict needs every pair to agree. Both engines end every run in the same canonical gameplay state.",
	"",
	"| World | Workload | Reference median | Candidate median | Reference p95 | Candidate p95 | Speedup | Verdict |",
	"| --- | --- | ---: | ---: | ---: | ---: | --- | --- |",
	...rows,
	"",
	"| World | Reference load | Candidate load | Reference create | Candidate create | Reference RSS MiB | Candidate RSS MiB |",
	"| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
	...startup,
	"",
].join("\n");
await writeFile(resolve(output, "ab-report.md"), report);
await writeFile(resolve(output, "ab.json"), JSON.stringify(records, null, 2));
console.log(`\nReport: ${resolve(output, "ab-report.md")}`);
