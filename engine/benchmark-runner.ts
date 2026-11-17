import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cpus, totalmem, platform, arch, release } from "node:os";
import { cp, copyFile, mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { build } from "vite";
import { z } from "zod";
import { match } from "ts-pattern";
import { StandaloneNodeViteConfig } from "~/application-build/config/StandaloneNodeViteConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { EngineBenchmarkScenarios } from "~/serakki-utils/constant/EngineBenchmarkScenarios";
import { UltraEngineBenchmarkScenario } from "~/serakki-utils/constant/UltraEngineBenchmarkScenario";
import { UltraConditionEngineBenchmarkScenario } from "~/serakki-utils/constant/UltraConditionEngineBenchmarkScenario";
import { createEngineBenchmarkConfigFn } from "~/serakki-utils/fn/createEngineBenchmarkConfigFn";
import { EngineBenchmarkResultSchema } from "~/serakki-utils/schema/EngineBenchmarkResultSchema";
import type { EngineBenchmarkScenario } from "~/serakki-utils/type/EngineBenchmarkScenario";

const root = resolve(import.meta.dirname, "..");
const nativeOnly = process.argv.includes("--native-only");
assert.ok(
	!nativeOnly || process.argv.includes("--prepare-only"),
	"C++-only mode prepares profiling inputs; timings use engine-profile",
);
const nativeArtifact =
	process.env.SERAKKI_BENCHMARK_ENGINE_ADDON ?? ".out/engine/native/serakki-engine.node";
const output = resolve(
	root,
	".out/engine/benchmark",
	new Date().toISOString().replaceAll(":", "-"),
);
await mkdir(output, {
	recursive: true,
});
const hashFn = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const fingerprintFn = async () => {
	const files = execFileSync(
		"git",
		[
			"ls-files",
			"-co",
			"--exclude-standard",
			"-z",
			"--",
			"engine",
			"test/engine",
			"src/serakki-utils/constant",
			"src/serakki-utils/fn",
			"src/serakki-utils/schema",
			"src/serakki-utils/type/EngineBenchmarkScenario.ts",
			"src/application-build/config/StandaloneNodeViteConfig.ts",
			"Argcfile.sh",
			"mise.toml",
			"package.json",
			"package-lock.json",
			"tsconfig.json",
			"benchmark/engine-template.json",
		],
		{
			cwd: root,
			encoding: "utf8",
		},
	)
		.split("\0")
		.filter(Boolean);
	files.push(nativeArtifact);
	const hashes: Record<string, string> = {};
	for (const file of [
		...new Set(files),
	].sort()) {
		// Tracked deletions still appear in ls-files while a candidate is uncommitted.
		try {
			hashes[file] = hashFn(await readFile(resolve(root, file)));
		} catch (cause) {
			if (
				file === nativeArtifact ||
				!match(cause)
					.with(
						{
							code: "ENOENT",
						},
						() => true,
					)
					.otherwise(() => false)
			)
				throw cause;
			hashes[file] = "deleted";
		}
	}
	return {
		hash: hashFn(JSON.stringify(hashes)),
		inputs: hashes,
	};
};
const before = await fingerprintFn();
const head = execFileSync(
	"git",
	[
		"rev-parse",
		"HEAD",
	],
	{
		cwd: root,
		encoding: "utf8",
	},
).trim();
const dirty = execFileSync(
	"git",
	[
		"status",
		"--porcelain",
	],
	{
		cwd: root,
		encoding: "utf8",
		maxBuffer: 16 * 1024 * 1024,
	},
);
const prepareOnly = process.argv.includes("--prepare-only");
const selected = process.argv.slice(2).filter(
	(argument) =>
		![
			"--prepare-only",
			"--native-only",
		].includes(argument),
);
const powerBefore =
	platform() === "darwin"
		? execFileSync(
				"pmset",
				[
					"-g",
					"batt",
				],
				{
					encoding: "utf8",
				},
			).trim()
		: "not collected";
const cases: readonly EngineBenchmarkScenario[] =
	selected.length === 0
		? EngineBenchmarkScenarios
		: [
				...EngineBenchmarkScenarios,
				UltraEngineBenchmarkScenario,
				UltraConditionEngineBenchmarkScenario,
			].filter(({ name }) => selected.includes(name));
assert.equal(
	cases.length,
	selected.length === 0 ? EngineBenchmarkScenarios.length : selected.length,
	"Unknown or duplicate benchmark case",
);
assert.ok(
	nativeOnly || cases.every((scenario) => !scenario.ultra),
	"Ultra uses engine-profile-prepare and engine-profile, not the ordinary timing matrix",
);
const template = GameConfigSchema.parse(
	JSON.parse(await readFile(resolve(root, "benchmark/engine-template.json"), "utf8")),
);
const builtInputs = new Map<string, string>();
await build({
	...StandaloneNodeViteConfig,
	configFile: false,
	root,
	logLevel: "warn",
	plugins: [
		{
			name: "paired-engine-inputs",
			enforce: "pre",
			async load(id) {
				const path = id.split("?")[0];
				if (!path.startsWith(`${root}/`) || !/\.(?:[cm]?[jt]sx?|json)$/.test(path)) return;
				const source = await readFile(path, "utf8");
				builtInputs.set(relative(root, path), hashFn(source));
				return source;
			},
		},
	],
	build: {
		...StandaloneNodeViteConfig.build,
		ssr: resolve(root, "engine/benchmark-kernel.ts"),
		outDir: resolve(output, "build"),
		minify: true,
		sourcemap: true,
	},
});
const runner = resolve(output, "build/benchmark-kernel.mjs");
const modulePath = resolve(output, nativeOnly ? "native" : ".", "serakki-engine.node");
if (nativeOnly) {
	const source = resolve(root, nativeArtifact);
	execFileSync(
		"mise",
		[
			"exec",
			"--",
			"argc",
			"engine-debug-check",
			`${source}.debug.json`,
		],
		{
			cwd: root,
			stdio: "inherit",
		},
	);
	await cp(dirname(source), dirname(modulePath), {
		recursive: true,
	});
	execFileSync(
		"mise",
		[
			"exec",
			"--",
			"argc",
			"engine-debug-check",
			`${modulePath}.debug.json`,
		],
		{
			cwd: root,
			stdio: "inherit",
		},
	);
} else await copyFile(resolve(root, nativeArtifact), modulePath);
const bundleHash = hashFn(await readFile(runner));
const sourceMapHash = hashFn(await readFile(`${runner}.map`));
assert.equal(
	(await fingerprintFn()).hash,
	before.hash,
	"Static inputs changed while building the runner",
);
for (const [path, expected] of builtInputs)
	assert.equal(
		hashFn(await readFile(resolve(root, path))),
		expected,
		`Build input changed: ${path}`,
	);
const sourceInputs = Object.fromEntries(
	[
		...new Map([
			...Object.entries(before.inputs),
			...builtInputs,
		]),
	].sort(([a], [b]) => {
		if (a < b) return -1;
		if (a > b) return 1;
		return 0;
	}),
);
const sourceHash = hashFn(JSON.stringify(sourceInputs));
await writeFile(
	resolve(output, "started.json"),
	`${JSON.stringify(
		{
			head,
			dirty,
			powerBefore,
			sourceHash,
			inputs: sourceInputs,
			bundleHash,
			sourceMapHash,
		},
		null,
		2,
	)}\n`,
);
console.error(`Frozen benchmark run: ${output}`);
const runFn = async (
	mode: string,
	input: string,
	target: string,
	boundary: "command" | "snapshot" = "command",
) => {
	const log = `${target}.log`;
	const started = performance.now();
	await new Promise<void>((resolveFn, rejectFn) => {
		const child = spawn(
			process.execPath,
			[
				runner,
				mode,
				input,
				target,
				modulePath,
				boundary,
			],
			{
				cwd: root,
				env: {
					...process.env,
					NODE_ENV: "production",
				},
				stdio: [
					"ignore",
					"pipe",
					"pipe",
				],
			},
		);
		let captured = "";
		let expired = false;
		const timer = setTimeout(() => {
			expired = true;
			child.kill("SIGTERM");
		}, 30 * 60_000);
		child.stdout.on("data", (bytes) => {
			captured += String(bytes);
		});
		child.stderr.on("data", (bytes) => {
			captured += String(bytes);
			process.stderr.write(bytes);
		});
		child.once("error", rejectFn);
		child.once("close", (code) => {
			clearTimeout(timer);
			void writeFile(log, captured).then(
				() =>
					code === 0 && !expired
						? resolveFn()
						: rejectFn(
								new Error(`${mode} failed (${code}, timeout=${expired}): ${log}`),
							),
				rejectFn,
			);
		});
	});
	return performance.now() - started;
};
const inputs: {
	name: string;
	path: string;
	hash: string;
}[] = [];
const worlds = new Map<string, string>();
for (const scenario of cases) {
	const generated = createEngineBenchmarkConfigFn(template, scenario);
	if (!generated.ok) throw new Error(generated.diagnostic);
	const config = GameConfigSchema.parse(generated.config);
	const authored = resolve(output, `${scenario.name}.authored.json`);
	const prepared = resolve(output, `${scenario.name}.input.json`);
	await writeFile(
		authored,
		JSON.stringify({
			name: scenario.name,
			description: scenario.description,
			current: scenario.current,
			...(scenario.conditionStress
				? {
						conditionStress: true,
					}
				: {}),
			...(scenario.ultra
				? {
						ultra: true,
					}
				: {}),
			hubUids: config.spaces
				.filter(
					(_, index) =>
						scenario.rooms[index].fill >= 0.75 && scenario.rooms[index].activity >= 0.5,
				)
				.map(({ uid }) => uid),
			config,
			...(scenario.gameplay === undefined
				? {}
				: {
						gameplay: scenario.gameplay,
					}),
		}),
	);
	console.error(`Preparing common checkpoint: ${scenario.name}`);
	await runFn("prepare", authored, prepared);
	const preparedBytes = await readFile(prepared, "utf8");
	const world = z
		.object({
			metadata: EngineBenchmarkResultSchema.pick({
				worldHash: true,
			}).strip(),
		})
		.parse(JSON.parse(preparedBytes));
	worlds.set(scenario.name, world.metadata.worldHash);
	inputs.push({
		name: scenario.name,
		path: prepared,
		hash: hashFn(preparedBytes),
	});
}
for (const [home, away] of [
	[
		"eight-hubs",
		"eight-hubs-away",
	],
	[
		"small-world",
		"small-world-away",
	],
])
	if (worlds.has(home) && worlds.has(away))
		assert.equal(
			worlds.get(home),
			worlds.get(away),
			`Paired authored worlds differ: ${home}/${away}`,
		);
const verifyInputsFn = async () => {
	for (const input of inputs)
		assert.equal(
			hashFn(await readFile(input.path)),
			input.hash,
			`Changed fixture ${input.name}`,
		);
	const after = await fingerprintFn();
	assert.equal(
		after.hash,
		before.hash,
		"Source/native inputs changed during the benchmark; previous report retained",
	);
	assert.equal(hashFn(await readFile(runner)), bundleHash, "Benchmark bundle changed");
	assert.equal(
		hashFn(await readFile(`${runner}.map`)),
		sourceMapHash,
		"Benchmark source map changed",
	);
	for (const [path, expected] of builtInputs)
		assert.equal(
			hashFn(await readFile(resolve(root, path))),
			expected,
			`Measured build input changed: ${path}`,
		);
	assert.equal(
		hashFn(await readFile(modulePath)),
		before.inputs[nativeArtifact],
		"Frozen C++ artifact changed",
	);
};
const machine = `${cpus()[0]?.model}; ${cpus().length} CPUs; ${(totalmem() / 1024 ** 3).toFixed(0)} GiB; ${platform()} ${arch()} ${release()}`;
if (prepareOnly) {
	await verifyInputsFn();
	await writeFile(
		resolve(output, "prepared.json"),
		JSON.stringify(
			{
				preparedOnly: true,
				recordedAt: new Date().toISOString(),
				head,
				dirty,
				machine,
				node: process.version,
				powerBefore,
				sourceHash,
				inputs: sourceInputs,
				cases: inputs,
				bundleHash,
				sourceMapHash,
				...(nativeOnly
					? {
							native: {
								path: "native/serakki-engine.node",
								sha256: hashFn(await readFile(modulePath)),
								debugSha256: hashFn(await readFile(`${modulePath}.debug.json`)),
							},
						}
					: {}),
			},
			null,
			2,
		),
	);
	console.error(`Prepared paired inputs without timings: ${output}`);
	process.exit(0);
}
const resultSchema = z.strictObject({
	backend: z.enum([
		"ts",
		"engine",
		"parity",
	]),
	boundary: z.enum([
		"command",
		"snapshot",
	]),
	core: EngineBenchmarkResultSchema,
	adapter: z.strictObject({
		mean: z.number(),
		p50: z.number(),
		p95: z.number(),
		p99: z.number(),
		max: z.number(),
		overBudget: z.number(),
		samples: z.array(z.number()),
		bytes: z.number(),
	}),
});
type Result = z.infer<typeof resultSchema>;
const parity = new Map<string, Result>();
for (const input of inputs) {
	console.error(`Full checkpoint/event parity before timing: ${input.name}/engine`);
	const target = resolve(output, `${input.name}.engine.parity.json`);
	await runFn("parity", input.path, target);
	const result = resultSchema.parse(JSON.parse(await readFile(target, "utf8")));
	parity.set(input.name, result);
}
const results: {
	repeat: number;
	totalMs: number;
	result: Result;
}[] = [];
// Two fresh-process repeats retain both backend orders.
// No test, build or profiler runs alongside these timing processes.
const orders = [
	[
		"ts",
		"engine",
	],
	[
		"engine",
		"ts",
	],
] as const;
for (const boundary of [
	"command",
	"snapshot",
] as const) {
	for (const [repeat, order] of orders.entries()) {
		for (const input of inputs) {
			for (const backend of order) {
				console.error(
					`Timing ${input.name}/${backend}, repeat ${repeat + 1}/${orders.length}`,
				);
				const target = resolve(
					output,
					`${input.name}.${backend}.${boundary}.${repeat + 1}.json`,
				);
				const totalMs = await runFn(backend, input.path, target, boundary);
				const result = resultSchema.parse(JSON.parse(await readFile(target, "utf8")));
				const expected = parity.get(input.name);
				assert.ok(expected);
				assert.equal(
					result.core.finalCheckpointHash,
					expected.core.finalCheckpointHash,
					"Measured continuation differs from preflight parity",
				);
				assert.deepEqual(
					result.core.work,
					expected.core.work,
					"Measured work differs from preflight parity",
				);
				assert.deepEqual(
					result.core.blocks.map(({ work, items, jobs, batchSizes, hubBatches }) => ({
						work,
						items,
						jobs,
						batchSizes,
						hubBatches,
					})),
					expected.core.blocks.map(({ work, items, jobs, batchSizes, hubBatches }) => ({
						work,
						items,
						jobs,
						batchSizes,
						hubBatches,
					})),
					"Measured work/cadence cohorts differ from preflight parity",
				);
				results.push({
					repeat: repeat + 1,
					totalMs,
					result,
				});
			}
		}
	}
}
await verifyInputsFn();
const manifest = {
	recordedAt: new Date().toISOString(),
	head,
	dirty,
	machine,
	node: process.version,
	locale: new Intl.Collator().resolvedOptions().locale,
	powerBefore,
	power:
		platform() === "darwin"
			? execFileSync(
					"pmset",
					[
						"-g",
						"batt",
					],
					{
						encoding: "utf8",
					},
				).trim()
			: "not collected",
	sourceHash,
	inputs: sourceInputs,
	cases: inputs,
	bundleHash,
	sourceMapHash,
	parity: Object.fromEntries(parity),
	results,
};
await writeFile(resolve(output, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
const numberFn = (value: number) => value.toFixed(2);
const report = [
	`# Engine benchmark — ${machine}`,
	"",
	`TS ↔ native C++ release; Node ${process.version}; ${manifest.locale}. Two fresh-process repeats in TS/C++ then C++/TS order.`,
	"",
	"Every backend resumes the same complete post-setup checkpoint: revisions, outside-rollback identity cursor and the four-word world RNG state continue unchanged. Each run uses 350 warmup and 700 measured fixed steps. A separate 1,050-step preflight per scenario compares every complete State, commit sequence and ordered event before timing. Measured final hashes and two renewal cycles of Moves, interactions, Jobs and hits must match.",
	"",
	"Core is TS advanceRuntimeElapsedFx versus native-reported command coreMs. Whole-call samples include the encoded byte request, request decode, canonical transaction, reply projection/encoding and reply decode. Command runs do not capture a full checkpoint per step; snapshot runs additionally capture, encode and decode the complete checkpoint. Hot runs observe population outside timing every 50 steps. Schema checks and differential comparisons are outside the timed interval. These are explicit instrumentation boundaries, not identical internal functions. This is a headless continuation benchmark; it excludes Worker/client queries, rendering and host saves.",
	"",
	"P50, P95, P99 and MAX are the primary latency metrics; AVG is supplementary. Each row retains its own run's percentiles and percentage of steps above 100 ms. MAX is an observed sample, not a worst-case execution guarantee.",
	"",
	"| Scenario | Engine | Boundary | Repeat | Items | Core P50 ms | Core P95 ms | Core P99 ms | Core MAX ms | Core >100 ms % | Core AVG ms | Whole P50 ms | Whole P95 ms | Whole P99 ms | Whole MAX ms | Whole >100 ms % | Whole AVG ms | Total s |",
	"| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
	...results.map(
		({ repeat, totalMs, result: r }) =>
			`| ${r.core.name} | ${r.backend} | ${r.boundary} | ${repeat} | ${r.core.items} | ${numberFn(r.core.p50)} | ${numberFn(r.core.p95)} | ${numberFn(r.core.p99)} | ${numberFn(r.core.max)} | ${numberFn(r.core.overBudget)} | ${numberFn(r.core.mean)} | ${numberFn(r.adapter.p50)} | ${numberFn(r.adapter.p95)} | ${numberFn(r.adapter.p99)} | ${numberFn(r.adapter.max)} | ${numberFn(r.adapter.overBudget)} | ${numberFn(r.adapter.mean)} | ${numberFn(totalMs / 1000)} |`,
	),
	"",
	`Source: ${head}; input hash: ${sourceHash}; raw results and frozen bundle: \`.out/engine/benchmark/\`.`,
	"",
].join("\n");
await writeFile(resolve(output, "report.md"), report);
if (selected.length === 0) {
	const pending = resolve(output, "report.pending.md");
	await writeFile(pending, report);
	await rename(pending, resolve(root, "benchmark/engine.md"));
}
console.error(`Paired benchmark complete: ${resolve(output, "report.md")}`);
