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
import { EngineBenchmarkScenarios } from "~tools/serakki-utils/constant/EngineBenchmarkScenarios";
import { UltraEngineBenchmarkScenario } from "~tools/serakki-utils/constant/UltraEngineBenchmarkScenario";
import { UltraConditionEngineBenchmarkScenario } from "~tools/serakki-utils/constant/UltraConditionEngineBenchmarkScenario";
import { createEngineBenchmarkConfigFn } from "~tools/serakki-utils/fn/createEngineBenchmarkConfigFn";
import { EngineBenchmarkResultSchema } from "~tools/serakki-utils/schema/EngineBenchmarkResultSchema";
import type { EngineBenchmarkScenario } from "~tools/serakki-utils/type/EngineBenchmarkScenario";

const root = resolve(import.meta.dirname, "..");
for (const key of [
	"NODE_OPTIONS",
	"NODE_PATH",
	"TSX_TSCONFIG_PATH",
	"ESBUILD_BINARY_PATH",
	"DYLD_INSERT_LIBRARIES",
	"LD_PRELOAD",
])
	assert.ok(!process.env[key], `Unpinned benchmark runtime override: ${key}`);
const profile = process.argv.includes("--profile");
const prepareOnly = profile || process.argv.includes("--prepare-only");
const nativeArtifact =
	process.env.SERAKKI_BENCHMARK_ENGINE_ADDON ?? ".out/engine/native-profile/serakki-engine.node";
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
			"@engine",
			"@napi",
			"tools",
			"@game/src",
			"@game/package.json",
			"@game/package-lock.json",
			"@game/tsconfig.json",
			"mise.toml",
			"benchmark/engine-template.json",
		],
		{
			cwd: root,
			encoding: "utf8",
		},
	)
		.split("\0")
		.filter(Boolean);
	files.push(
		nativeArtifact,
		nativeArtifact + ".debug.json",
		resolve(dirname(nativeArtifact), "build-inputs.after.json"),
		process.execPath,
	);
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
const nativeReceipt = JSON.parse(
	await readFile(resolve(root, nativeArtifact + ".debug.json"), "utf8"),
);
const nativeInputs = JSON.parse(
	await readFile(resolve(root, dirname(nativeArtifact), "build-inputs.after.json"), "utf8"),
);
assert.equal(nativeReceipt.artifact.sha256, before.inputs[nativeArtifact]);
assert.equal(nativeReceipt.buildInputSha256, nativeInputs.sha256);
const nativeSourceFn = (path: string) =>
	/^(?:@engine\/(?:src|test)|@napi\/src)\/.*\.(?:cpp|hpp|json)$/.test(path);
const nativeFiles: {
	path: string;
	sha256: string;
}[] = nativeInputs.files;
for (const { path, sha256 } of nativeFiles)
	if (path in before.inputs)
		assert.equal(before.inputs[path], sha256, "Build source changed: " + path);
assert.deepEqual(
	Object.keys(before.inputs)
		.filter((path) => before.inputs[path] !== "deleted" && nativeSourceFn(path))
		.sort(),
	nativeFiles
		.map(({ path }) => path)
		.filter(nativeSourceFn)
		.sort(),
	"Exact benchmark engine source membership",
);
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
const selected = process.argv.slice(2).filter(
	(argument) =>
		![
			"--prepare-only",
			"--profile",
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
const matrix = [
	...EngineBenchmarkScenarios,
	UltraEngineBenchmarkScenario,
	UltraConditionEngineBenchmarkScenario,
];
const cases: readonly EngineBenchmarkScenario[] =
	selected.length === 0 ? matrix : matrix.filter(({ name }) => selected.includes(name));
assert.equal(
	cases.length,
	selected.length === 0 ? matrix.length : selected.length,
	"Unknown or duplicate benchmark case",
);
const template = GameConfigSchema.parse(
	JSON.parse(await readFile(resolve(root, "benchmark/engine-template.json"), "utf8")),
);
const builtInputs = new Map<string, string>();
await build({
	...StandaloneNodeViteConfig,
	resolve: {
		alias: {
			...StandaloneNodeViteConfig.resolve.alias,
			"~tools": resolve(root, "tools/src"),
		},
	},
	configFile: false,
	root,
	logLevel: "warn",
	plugins: [
		{
			name: "native-engine-benchmark-inputs",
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
		ssr: resolve(root, "tools/benchmark-kernel.ts"),
		outDir: resolve(output, "build"),
		minify: true,
		sourcemap: true,
	},
});
const runner = resolve(output, "build/benchmark-kernel.mjs");
const modulePath = resolve(output, profile ? "native" : ".", "serakki-engine.node");
if (profile) {
	const source = resolve(root, nativeArtifact);
	execFileSync(
		"mise",
		[
			"exec",
			"--",
			"mise",
			"-C",
			resolve(root, "@engine"),
			"run",
			"debug-check",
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
			"mise",
			"-C",
			resolve(root, "@engine"),
			"run",
			"debug-check",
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
const runFn = async (
	mode: "prepare" | "native",
	input: string,
	target: string,
	boundary: "command" | "snapshot" = "command",
) => {
	assert.ok(!shutdown.signal.aborted, "Benchmark controller was interrupted");
	const log = `${target}.log`;
	const started = performance.now();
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
	let captured = "",
		expired = false,
		spawnError: Error | undefined;
	let escalation: ReturnType<typeof setTimeout> | undefined;
	const stopFn = () => {
		if (child.exitCode !== null || child.signalCode !== null || escalation !== undefined)
			return;
		child.kill("SIGTERM");
		escalation = setTimeout(() => {
			if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
		}, 5_000);
	};
	const closed = new Promise<number | null>((resolveFn) => {
		child.once("error", (cause) => {
			spawnError = cause;
		});
		child.once("close", resolveFn);
	});
	child.stdout.on("data", (bytes) => {
		captured += String(bytes);
	});
	child.stderr.on("data", (bytes) => {
		captured += String(bytes);
	});
	const timer = setTimeout(() => {
		expired = true;
		stopFn();
	}, 30 * 60_000);
	shutdown.signal.addEventListener("abort", stopFn, {
		once: true,
	});
	if (shutdown.signal.aborted) stopFn();
	try {
		const code = await closed;
		if (code !== 0 || expired || shutdown.signal.aborted || spawnError !== undefined)
			throw new Error(
				`${mode} failed (${code}, timeout=${expired}, interrupted=${shutdown.signal.aborted}): ${log}`,
				{
					cause: spawnError,
				},
			);
	} finally {
		// A controller failure/interrupt cannot return while its exact owned child is alive.
		stopFn();
		await closed;
		clearTimeout(timer);
		clearTimeout(escalation);
		shutdown.signal.removeEventListener("abort", stopFn);
		await writeFile(log, captured);
	}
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
	console.error(`Preparing native checkpoint: ${scenario.name}`);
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
	assert.ok(!shutdown.signal.aborted, "Benchmark controller was interrupted");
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
		"Frozen native artifact changed",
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
				...(profile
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
	console.error(`Prepared native benchmark inputs: ${output}`);
	process.exit(0);
}
const resultSchema = z.strictObject({
	startup: z.strictObject({
		nativeModuleLoadMs: z.number().nonnegative(),
		instanceCreateMs: z.number().nonnegative(),
	}),
	whole: EngineBenchmarkResultSchema,
	over100Count: z.strictObject({
		core: z.number().int().nonnegative(),
		whole: z.number().int().nonnegative(),
	}),
	boundaryNote: z.string(),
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
const workloadFn = ({ core }: Result) => ({
	finalCheckpointHash: core.finalCheckpointHash,
	work: core.work,
	blocks: core.blocks.map(({ work, items, jobs, batchSizes, hubBatches }) => ({
		work,
		items,
		jobs,
		batchSizes,
		hubBatches,
	})),
});
const firstRunByScenario = new Map<string, Result>();
const results: {
	repeat: number;
	totalMs: number;
	result: Result;
}[] = [];
// Each repeat restores the same checkpoint into a fresh native process.
for (const boundary of [
	"command",
	"snapshot",
] as const) {
	for (const repeat of [
		1,
		2,
	]) {
		for (const input of inputs) {
			console.error(`Timing ${input.name}/${boundary}, repeat ${repeat}/2`);
			const target = resolve(output, `${input.name}.native.${boundary}.${repeat}.json`);
			const totalMs = await runFn("native", input.path, target, boundary);
			const result = resultSchema.parse(JSON.parse(await readFile(target, "utf8")));
			const first = firstRunByScenario.get(input.name);
			if (first === undefined) firstRunByScenario.set(input.name, result);
			else
				assert.deepEqual(
					workloadFn(result),
					workloadFn(first),
					`${input.name}: native benchmark workload changed between repeats`,
				);
			results.push({
				repeat,
				totalMs,
				result,
			});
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
	results,
};
await writeFile(resolve(output, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
const numberFn = (value: number) => value.toFixed(2);
const report = [
	`# Engine benchmark — ${machine}`,
	"",
	`Native C++ addon on Node ${process.version} (${manifest.locale}). Each measurement boundary runs twice in fresh processes.`,
	"",
	"Setup uses finite C++ start and payment commands. Each run restores the same complete post-setup checkpoint and executes 350 warmup and 700 measured fixed steps. The final checkpoint hash, work and population per block must agree across runs of a scenario. Each measured half must contain Moves, interactions, Jobs and hits.",
	"",
	"Whole-call samples cover SKB2 request encoding, the C++ transaction and reply encoding, copy and decode. Snapshot runs include capture and decode of the complete checkpoint. Core timing uses the native command clock. Schema validation, population reads every 50 steps and World inspection are outside the timer.",
	"",
	"Each row reports one fresh run, including its observed maximum and count above 100 ms. Startup records addon load and instance creation with exact checkpoint restoration.",
	"",
	"| Scenario | Boundary | Run | Spaces | Items | Whole mean ms | P50 ms | P95 ms | P99 ms | MAX ms | >100 ms count |",
	"| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
	...results.map(
		({ repeat, result: r }) =>
			`| ${r.whole.name} | ${r.boundary} | ${repeat} | ${r.whole.spaces} | ${r.whole.items} | ${numberFn(r.whole.mean)} | ${numberFn(r.whole.p50)} | ${numberFn(r.whole.p95)} | ${numberFn(r.whole.p99)} | ${numberFn(r.whole.max)} | ${r.over100Count.whole} |`,
	),
	"",
	"| Scenario | Boundary | Run | Core mean ms | P50 ms | P95 ms | P99 ms | MAX ms | >100 ms count |",
	"| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
	...results.map(
		({ repeat, result: r }) =>
			`| ${r.core.name} | ${r.boundary} | ${repeat} | ${numberFn(r.core.mean)} | ${numberFn(r.core.p50)} | ${numberFn(r.core.p95)} | ${numberFn(r.core.p99)} | ${numberFn(r.core.max)} | ${r.over100Count.core} |`,
	),
	"",
	"| Scenario | Boundary | Run | Native module load ms | Instance/restore ms | Process total ms |",
	"| --- | --- | ---: | ---: | ---: | ---: |",
	...results.map(
		({ repeat, totalMs, result: r }) =>
			`| ${r.core.name} | ${r.boundary} | ${repeat} | ${numberFn(r.startup.nativeModuleLoadMs)} | ${numberFn(r.startup.instanceCreateMs)} | ${numberFn(totalMs)} |`,
	),
	"",
	`Source: ${head}; input hash: ${sourceHash}; raw results and frozen bundle: \`.out/engine/benchmark/\`.`,
	"",
].join("\n");
await writeFile(resolve(output, "report.md"), report);
if (selected.length === 0) {
	const pending = resolve(output, "report.pending.md");
	await writeFile(pending, report);
	assert.ok(!shutdown.signal.aborted, "Benchmark interrupted before report publication");
	await rename(pending, resolve(root, "benchmark/engine.md"));
}
process.removeListener("SIGINT", interruptFn);
process.removeListener("SIGTERM", terminateFn);
console.error(`Native benchmark complete: ${resolve(output, "report.md")}`);
