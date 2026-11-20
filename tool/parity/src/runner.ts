import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { build } from "vite";
import { z } from "zod";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { EngineBenchmarkScenarios } from "~benchmark/constant/EngineBenchmarkScenarios";
import { UltraConditionEngineBenchmarkScenario } from "~benchmark/constant/UltraConditionEngineBenchmarkScenario";
import { UltraEngineBenchmarkScenario } from "~benchmark/constant/UltraEngineBenchmarkScenario";
import { createEngineBenchmarkConfigFn } from "~benchmark/fn/createEngineBenchmarkConfigFn";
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
		jobs: {
			type: "string",
			default: String(Math.max(1, availableParallelism() - 2)),
		},
	},
});
const referenceAddon = process.env.SERAKKI_PARITY_REFERENCE;
assert.ok(referenceAddon, "SERAKKI_PARITY_REFERENCE must identify the reference addon.");
const referenceSpec = `skb2:${referenceAddon}`;
const candidateSpec = options.candidate ?? referenceSpec;
const ticks = Number(options.ticks),
	seeds = Number(options.seeds),
	playerSteps = Number(options.steps),
	jobs = Number(options.jobs);
const output = resolve(directory, ".out", new Date().toISOString().replaceAll(":", "-"));
await mkdir(resolve(output, "scenarios"), {
	recursive: true,
});

const scenarios: ParityScenarioSchema.Type[] = [];
const template = GameConfigSchema.parse(
	JSON.parse(await readFile(resolve(root, "benchmark/engine-template.json"), "utf8")),
);
for (const world of [
	...EngineBenchmarkScenarios,
	UltraEngineBenchmarkScenario,
	UltraConditionEngineBenchmarkScenario,
]) {
	const generated = createEngineBenchmarkConfigFn(template, world);
	if (!generated.ok) throw new Error(generated.diagnostic);
	scenarios.push({
		name: `benchmark/${world.name}`,
		config: generated.config,
		compiled: false,
		preferences: {
			simpleMode: false,
			cheats: false,
		},
		random: [
			1,
			2,
			3,
			4,
		],
		script: {
			kind: "benchmark",
			startProduction: world.ultra !== true,
			ticks,
			stateEvery: 50,
		},
	});
	if (world.name === "scale-008")
		for (let seed = 1; seed <= seeds; seed++)
			scenarios.push({
				name: `player/benchmark-scale-008/${seed}`,
				config: generated.config,
				compiled: false,
				preferences: {
					simpleMode: seed % 3 === 0,
					cheats: seed % 2 === 0,
				},
				random: [
					seed,
					seed * 7 + 1,
					13,
					17,
				],
				script: {
					kind: "player",
					seed,
					steps: playerSteps,
				},
			});
}
for (const project of await readdir(resolve(root, "project"))) {
	const packPath = resolve(root, "project", project, "build/pack.json");
	if (!existsSync(packPath)) {
		console.error(`Skipping project/${project}: no built pack (serakki-cli game build).`);
		continue;
	}
	const pack = GamePackSchema.parse(JSON.parse(await readFile(packPath, "utf8")));
	scenarios.push({
		name: `project/${project}/ticks`,
		config: pack.config,
		compiled: true,
		preferences: {
			simpleMode: false,
			cheats: false,
		},
		random: [
			5,
			6,
			7,
			8,
		],
		script: {
			kind: "benchmark",
			startProduction: false,
			ticks,
			stateEvery: 25,
		},
	});
	for (let seed = 1; seed <= seeds; seed++)
		scenarios.push({
			name: `player/${project}/${seed}`,
			config: pack.config,
			compiled: true,
			preferences: {
				simpleMode: seed % 3 === 0,
				cheats: seed % 2 === 0,
			},
			random: [
				seed,
				seed * 7 + 1,
				13,
				17,
			],
			script: {
				kind: "player",
				seed,
				steps: playerSteps,
			},
		});
}
const selected =
	options.only === undefined
		? scenarios
		: scenarios.filter(({ name }) =>
				options.only?.split(",").some((prefix) => name.startsWith(prefix)),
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

const resultSchema = z.object({
	name: z.string(),
	durationMs: z.number(),
	steps: z.number(),
	observedStates: z.number(),
	observedViews: z.number(),
	coverage: z.object({
		outcomes: z.record(z.string(), z.number()),
		facts: z.record(z.string(), z.number()),
		refusals: z.record(z.string(), z.number()),
		results: z.record(z.string(), z.number()),
	}),
	divergence: z.unknown().optional(),
});
type Result = z.infer<typeof resultSchema> | {
	readonly name: string;
	readonly crashed: string;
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
			name: scenario.name,
			crashed: `exit ${code}: ${stderr.join("").slice(-2000)}`,
		};
	return resultSchema.parse(JSON.parse(await readFile(resultPath, "utf8")));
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
				const status =
					"crashed" in result
						? "CRASH"
						: result.divergence === undefined
							? "ok"
							: "DIVERGED";
				console.log(
					`${status.padEnd(8)} ${result.name}${"steps" in result ? ` (${result.steps} steps, ${Math.round(result.durationMs)} ms)` : ""}`,
				);
			}
		},
	),
);
results.sort((left, right) => left.name.localeCompare(right.name));
const failed = results.filter((result) => "crashed" in result || result.divergence !== undefined);
const comparedSteps = results.reduce((sum, result) => sum + ("steps" in result ? result.steps : 0), 0);
const coverage: Record<"outcomes" | "facts" | "refusals" | "results", Record<string, number>> = {
	outcomes: {},
	facts: {},
	refusals: {},
	results: {},
};
for (const result of results)
	if ("coverage" in result)
		for (const part of [
			"outcomes",
			"facts",
			"refusals",
			"results",
		] as const)
			for (const [key, count] of Object.entries(result.coverage[part]))
				coverage[part][key] = (coverage[part][key] ?? 0) + count;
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
for (const part of [
	"outcomes",
	"facts",
	"refusals",
	"results",
] as const)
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
		`\n${result.name}\n${JSON.stringify("crashed" in result ? result.crashed : result.divergence, null, 2)}`,
	);
process.exitCode = failed.length === 0 ? 0 : 1;
