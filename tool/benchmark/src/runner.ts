import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { arch, cpus, hostname, platform } from "node:os";
import { resolve } from "node:path";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { build } from "vite";
import { z } from "zod";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { EngineBenchmarkScenarios } from "~benchmark/constant/EngineBenchmarkScenarios";
import { NestedInventoryBenchmarkScenario } from "~benchmark/constant/NestedInventoryBenchmarkScenario";
import { UltraConditionEngineBenchmarkScenario } from "~benchmark/constant/UltraConditionEngineBenchmarkScenario";
import { UltraEngineBenchmarkScenario } from "~benchmark/constant/UltraEngineBenchmarkScenario";
import { createEngineBenchmarkConfigFn } from "~benchmark/fn/createEngineBenchmarkConfigFn";
import { createNestedInventoryBenchmarkConfigFn } from "~benchmark/fn/createNestedInventoryBenchmarkConfigFn";
import { appendEngineBenchmarkResultsFx } from "~benchmark/fx/appendEngineBenchmarkResultsFx";
import { EngineBenchmarkResultSchema } from "~benchmark/schema/EngineBenchmarkResultSchema";
import type { EngineBenchmarkScenario } from "~benchmark/type/EngineBenchmarkScenario";

const directory = resolve(import.meta.dirname, "..");
const root = resolve(directory, "../..");
const requested = process.argv.slice(2);
const matrix: readonly EngineBenchmarkScenario[] = [
	...EngineBenchmarkScenarios,
	UltraEngineBenchmarkScenario,
	UltraConditionEngineBenchmarkScenario,
];
const scenarios =
	requested.length === 0 ? matrix : matrix.filter(({ name }) => requested.includes(name));
const nested = requested.includes(NestedInventoryBenchmarkScenario.name);
assert.equal(
	scenarios.length + Number(nested),
	requested.length === 0 ? matrix.length : requested.length,
	"Unknown or duplicate benchmark scenario",
);
const measurementSchema = EngineBenchmarkResultSchema.omit({
	at_utc: true,
	scenario: true,
	host: true,
});
const nestedResultSchema = z.strictObject({
	world: z.strictObject({
		globals: z.int().positive(),
		roots: z.int().positive(),
		depth: z.int().positive(),
		inventories: z.int().positive(),
		items: z.int().positive(),
		jobs: z.int().positive(),
	}),
	create: measurementSchema,
	steady: measurementSchema,
	destroy: measurementSchema,
});
const nativeArtifact = process.env.SERAKKI_ENGINE;
assert.ok(nativeArtifact, "SERAKKI_ENGINE must identify the native engine build.");
const at_utc = new Date().toISOString();
const machine = createHash("sha256")
	.update(
		JSON.stringify([
			hostname(),
			cpus()[0]?.model,
		]),
	)
	.digest("hex")
	.slice(0, 12);
const host = `${platform()}-${arch()}-${machine}`;
const scratch = resolve(directory, ".out");
await mkdir(scratch, {
	recursive: true,
});
const output = await mkdtemp(resolve(scratch, "run-"));
const addon = resolve(output, "serakki-engine.node");
const kernel = resolve(output, "build/kernel.mjs");

const shutdown = new AbortController();
const interruptFn = () => {
	process.exitCode = 130;
	shutdown.abort();
};
const terminateFn = () => {
	process.exitCode = 143;
	shutdown.abort();
};
process.once("SIGINT", interruptFn);
process.once("SIGTERM", terminateFn);

const measureFn = async (
	scenario: string,
	input: string,
	timeoutMs = 30 * 60_000,
): Promise<unknown> => {
	const signal = AbortSignal.any([
		shutdown.signal,
		AbortSignal.timeout(timeoutMs),
	]);
	signal.throwIfAborted();
	const child = spawn(
		process.execPath,
		[
			kernel,
			input,
			addon,
		],
		{
			env: {
				...process.env,
				NODE_ENV: "production",
			},
			stdio: [
				"ignore",
				"pipe",
				"inherit",
			],
			signal,
		},
	);
	let failure: Error | undefined;
	child.on("error", (cause) => {
		failure = cause;
	});
	child.stdout.setEncoding("utf8");
	let stdout = "";
	child.stdout.on("data", (chunk: string) => {
		stdout += chunk;
	});
	const exit = await new Promise<number | null>((resolveFn) => {
		child.once("close", resolveFn);
	});
	if (failure)
		throw new Error(`Benchmark interrupted: ${scenario}`, {
			cause: failure,
		});
	assert.equal(exit, 0, `Benchmark failed: ${scenario} (${child.signalCode ?? `exit ${exit}`})`);
	return JSON.parse(stdout);
};

try {
	await copyFile(nativeArtifact, addon);
	await build({
		configFile: false,
		envDir: false,
		publicDir: false,
		root: directory,
		logLevel: "warn",
		resolve: {
			dedupe: [
				"effect",
				"ts-pattern",
				"zod",
			],
			alias: {
				"~": resolve(root, "@game/src"),
				"~benchmark": resolve(directory, "src"),
			},
		},
		ssr: {
			noExternal: true,
		},
		build: {
			target: "node26",
			ssr: resolve(directory, "src/kernel.ts"),
			outDir: resolve(output, "build"),
			rolldownOptions: {
				output: {
					entryFileNames: "kernel.mjs",
					codeSplitting: false,
				},
			},
		},
	});
	const rows: EngineBenchmarkResultSchema.Type[] = [];
	const recordFn = (scenario: string, stats: unknown) => {
		rows.push(
			EngineBenchmarkResultSchema.parse({
				...measurementSchema.parse(stats),
				at_utc,
				scenario,
				host,
			}),
		);
	};
	const input = resolve(output, "scenario.json");
	if (scenarios.length > 0) {
		const template = GameConfigSchema.parse(
			JSON.parse(await readFile(resolve(root, "benchmark/engine-template.json"), "utf8")),
		);
		for (const scenario of scenarios) {
			shutdown.signal.throwIfAborted();
			const generated = createEngineBenchmarkConfigFn(template, scenario);
			if (!generated.ok) throw new Error(`${scenario.name}: ${generated.diagnostic}`);
			await writeFile(
				input,
				JSON.stringify({
					kind: "tick",
					config: generated.config,
					ultra: scenario.ultra,
					gameplay: scenario.gameplay,
				}),
			);
			recordFn(`${scenario.name}@${scenario.version}`, await measureFn(scenario.name, input));
		}
	}
	let summary: string | undefined;
	if (nested) {
		const { name, version, timeoutMs } = NestedInventoryBenchmarkScenario;
		await writeFile(
			input,
			JSON.stringify({
				kind: name,
				config: createNestedInventoryBenchmarkConfigFn(),
			}),
		);
		const result = nestedResultSchema.parse(await measureFn(name, input, timeoutMs));
		for (const phase of [
			"create",
			"steady",
			"destroy",
		] as const)
			recordFn(`${name}-${phase}@${version}`, result[phase]);
		const { globals, roots, depth, inventories, items, jobs } = result.world;
		summary = `${globals} global Spaces, ${roots} roots, ${depth} levels, ${inventories} Inventories, ${items} Items, ${jobs} live Jobs before teardown`;
	}
	shutdown.signal.throwIfAborted();
	const lines = await Effect.runPromise(
		appendEngineBenchmarkResultsFx(resolve(root, "benchmark/results.tsv"), rows).pipe(
			Effect.provide(NodeServices.layer),
		),
		{
			signal: shutdown.signal,
		},
	);
	if (summary) console.log(summary);
	for (const line of lines) console.log(line);
} finally {
	process.removeListener("SIGINT", interruptFn);
	process.removeListener("SIGTERM", terminateFn);
	await rm(output, {
		recursive: true,
		force: true,
	});
}
