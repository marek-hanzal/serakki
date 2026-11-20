// long-file: 276 lines; one linear CLI flow: options, scenario selection, kernel build, parallel scenario processes and the report.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { build } from "vite";
import { z } from "zod";
import { Effect } from "effect";
import { createParityScenariosFx } from "~parity/fx/createParityScenariosFx";
import type { ParityScenarioSchema } from "~parity/schema/ParityScenarioSchema";

const directory = resolve(import.meta.dirname, "..");
const root = resolve(directory, "../..");
const { values: options } = parseArgs({
	options: {
		candidate: {
			type: "string",
		},
		only: {
			type: "string",
		},
		ticks: {
			type: "string",
			default: "300",
		},
		seeds: {
			type: "string",
			default: "6",
		},
		steps: {
			type: "string",
			default: "400",
		},
		create: {
			type: "boolean",
			default: false,
		},
		// Leaves the player's views out of the comparison, for candidates without projections.
		"skip-views": {
			type: "boolean",
			default: false,
		},
		jobs: {
			type: "string",
			default: String(Math.max(1, availableParallelism() - 2)),
		},
	},
});
const referenceAddon = process.env.SERAKKI_PARITY_REFERENCE;
assert.ok(referenceAddon, "SERAKKI_PARITY_REFERENCE must identify the reference addon.");
const referenceSpec = `skb2:${referenceAddon}`;
// `next` and `next-checked` name the @engine-next addons the `next` and `next-checked` tasks build.
const candidateSpec =
	options.candidate === "next"
		? `skb3:${process.env.SERAKKI_PARITY_NEXT}`
		: options.candidate === "next-checked"
			? `skb3:${process.env.SERAKKI_PARITY_NEXT_CHECKED}`
			: (options.candidate ?? referenceSpec);
const ticks = Number(options.ticks),
	seeds = Number(options.seeds),
	playerSteps = Number(options.steps),
	jobs = Number(options.jobs);
const output = resolve(directory, ".out", new Date().toISOString().replaceAll(":", "-"));
await mkdir(resolve(output, "scenarios"), {
	recursive: true,
});

const scenarios = await Effect.runPromise(
	createParityScenariosFx({
		root,
		harvest: resolve(directory, ".out/harvest"),
		ticks,
		seeds,
		playerSteps,
	}),
);
const selected = (
	options.only === undefined
		? scenarios
		: scenarios.filter(({ name }) =>
				options.only?.split(",").some((prefix) => name.startsWith(prefix)),
			)
)
	.map((scenario) =>
		options.create
			? {
					...scenario,
					script: {
						kind: "create" as const,
					},
				}
			: scenario,
	)
	.map((scenario) =>
		options["skip-views"]
			? {
					...scenario,
					views: false,
				}
			: scenario,
	);
assert.ok(selected.length > 0, "No parity scenario matches the selection.");

await build({
	envDir: false,
	publicDir: false,
	resolve: {
		dedupe: [
			"effect",
			"ts-pattern",
			"zod",
		],
		alias: {
			"~": resolve(root, "@game/src"),
			"~benchmark": resolve(root, "tool/benchmark/src"),
			"~parity": resolve(directory, "src"),
			"~protocol": resolve(directory, ".out/protocol"),
		},
	},
	ssr: {
		noExternal: true,
	},
	configFile: false,
	root: directory,
	logLevel: "warn",
	build: {
		target: "node26",
		rolldownOptions: {
			output: {
				entryFileNames: "[name].mjs",
				codeSplitting: false,
			},
		},
		ssr: resolve(directory, "src/kernel.ts"),
		outDir: resolve(output, "build"),
		sourcemap: true,
	},
});
const kernel = resolve(output, "build/kernel.mjs");

const parts = [
	"outcomes",
	"facts",
	"refusals",
	"results",
	"views",
] as const;
const completedSchema = z.object({
	name: z.string(),
	durationMs: z.number(),
	steps: z.number(),
	observedStates: z.number(),
	observedViews: z.number(),
	coverage: z.record(z.enum(parts), z.record(z.string(), z.number())),
	divergence: z.unknown().optional(),
});
type Result =
	| ({
			readonly kind: "completed";
	  } & z.infer<typeof completedSchema>)
	| {
			readonly kind: "crashed";
			readonly name: string;
			readonly crash: string;
	  };
const runFn = async (scenario: ParityScenarioSchema.Type): Promise<Result> => {
	const slug = scenario.name.replaceAll("/", "__");
	const scenarioPath = resolve(output, "scenarios", `${slug}.json`);
	const resultPath = resolve(output, "scenarios", `${slug}.result.json`);
	await writeFile(scenarioPath, JSON.stringify(scenario));
	const stderr: string[] = [];
	const code = await new Promise<number | null>((complete) => {
		const child = spawn(
			process.execPath,
			[
				"--enable-source-maps",
				kernel,
				scenarioPath,
				resultPath,
				referenceSpec,
				candidateSpec,
			],
			{
				stdio: [
					"ignore",
					"inherit",
					"pipe",
				],
			},
		);
		child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk.toString()));
		child.on("close", (exit, signal) => complete(signal === null ? exit : -1));
	});
	if (code !== 0)
		return {
			kind: "crashed",
			name: scenario.name,
			crash: `exit ${code}: ${stderr.join("").slice(-2000)}`,
		};
	return {
		kind: "completed",
		...completedSchema.parse(JSON.parse(await readFile(resultPath, "utf8"))),
	};
};

const results: Result[] = [];
const queue = [
	...selected,
];
await Promise.all(
	Array.from(
		{
			length: Math.min(jobs, queue.length),
		},
		async () => {
			for (let scenario = queue.shift(); scenario; scenario = queue.shift()) {
				const result = await runFn(scenario);
				results.push(result);
				console.log(
					result.kind === "crashed"
						? `CRASH    ${result.name}`
						: `${(result.divergence === undefined ? "ok" : "DIVERGED").padEnd(8)} ${result.name} (${result.steps} steps, ${Math.round(result.durationMs)} ms)`,
				);
			}
		},
	),
);
results.sort((left, right) => left.name.localeCompare(right.name));
const failed = results.filter(
	(result) => result.kind === "crashed" || result.divergence !== undefined,
);
let comparedSteps = 0;
const coverage: Record<(typeof parts)[number], Record<string, number>> = {
	outcomes: {},
	facts: {},
	refusals: {},
	results: {},
	views: {},
};
for (const result of results)
	if (result.kind === "completed") {
		comparedSteps += result.steps;
		for (const part of parts)
			for (const [key, count] of Object.entries(result.coverage[part] ?? {}))
				coverage[part][key] = (coverage[part][key] ?? 0) + count;
	}
await writeFile(
	resolve(output, "report.json"),
	JSON.stringify(
		{
			reference: referenceSpec,
			candidate: candidateSpec,
			coverage,
			results,
		},
		null,
		2,
	),
);
for (const part of parts)
	console.log(
		`\n${part} (${Object.keys(coverage[part]).length}):\n${Object.entries(coverage[part])
			.sort(([left], [right]) => left.localeCompare(right))
			.map(([key, count]) => `  ${key} ${count}`)
			.join("\n")}`,
	);
console.log(
	`\n${results.length - failed.length}/${results.length} scenarios in parity, ${comparedSteps} steps compared. Report: ${resolve(output, "report.json")}`,
);
for (const result of failed)
	console.log(
		`\n${result.name}\n${JSON.stringify(result.kind === "crashed" ? result.crash : result.divergence, null, 2)}`,
	);
process.exitCode = failed.length === 0 ? 0 : 1;
