import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { arch, cpus, hostname, platform } from "node:os";
import { resolve } from "node:path";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { build } from "vite";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { EngineBenchmarkScenarios } from "~benchmark/constant/EngineBenchmarkScenarios";
import { UltraConditionEngineBenchmarkScenario } from "~benchmark/constant/UltraConditionEngineBenchmarkScenario";
import { UltraEngineBenchmarkScenario } from "~benchmark/constant/UltraEngineBenchmarkScenario";
import { createEngineBenchmarkConfigFn } from "~benchmark/fn/createEngineBenchmarkConfigFn";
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
assert.equal(
	scenarios.length,
	requested.length === 0 ? matrix.length : requested.length,
	"Unknown or duplicate benchmark scenario",
);
const measurementSchema = EngineBenchmarkResultSchema.omit({
	at_utc: true,
	scenario: true,
	host: true,
});
const nativeArtifact = process.env.SERAKKI_ENGINE;
assert.ok(nativeArtifact, "SERAKKI_ENGINE must identify the native engine build.");
const template = GameConfigSchema.parse(
	JSON.parse(await readFile(resolve(root, "benchmark/engine-template.json"), "utf8")),
);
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

const measureFn = async (scenario: string, input: string) => {
	const signal = AbortSignal.any([
		shutdown.signal,
		AbortSignal.timeout(30 * 60_000),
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
	if (failure) throw failure;
	assert.equal(exit, 0, `Benchmark failed: ${scenario}`);
	return measurementSchema.parse(JSON.parse(stdout));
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
	const input = resolve(output, "scenario.json");
	for (const scenario of scenarios) {
		shutdown.signal.throwIfAborted();
		const generated = createEngineBenchmarkConfigFn(template, scenario);
		if (!generated.ok) throw new Error(`${scenario.name}: ${generated.diagnostic}`);
		await writeFile(
			input,
			JSON.stringify({
				config: generated.config,
				ultra: scenario.ultra,
				gameplay: scenario.gameplay,
			}),
		);
		const stats = await measureFn(scenario.name, input);
		rows.push(
			EngineBenchmarkResultSchema.parse({
				...stats,
				at_utc,
				scenario: `${scenario.name}@${scenario.version}`,
				host,
			}),
		);
	}
	shutdown.signal.throwIfAborted();
	const lines = await Effect.runPromise(
		appendEngineBenchmarkResultsFx(resolve(root, "benchmark/results.tsv"), rows).pipe(
			Effect.provide(NodeServices.layer),
		),
		{ signal: shutdown.signal },
	);
	for (const line of lines) console.log(line);
} finally {
	process.removeListener("SIGINT", interruptFn);
	process.removeListener("SIGTERM", terminateFn);
	await rm(output, {
		recursive: true,
		force: true,
	});
}
