import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { match } from "ts-pattern";

const root = resolve(import.meta.dirname, "..");
const fingerprintFn = async () => {
	const files = execFileSync(
		"git",
		[
			"ls-files",
			"-co",
			"--exclude-standard",
			"-z",
			"--",
			"src",
			"engine-rust",
			"test/engine-rust",
			"Argcfile.sh",
			"mise.toml",
			"package.json",
			"package-lock.json",
			"tsconfig.json",
		],
		{
			cwd: root,
			encoding: "utf8",
		},
	)
		.split("\0")
		.filter(Boolean);
	files.push(
		".out/engine-rust/wasm-node/serakki_engine_experiment.js",
		".out/engine-rust/wasm-node/serakki_engine_experiment_bg.wasm",
	);
	const hash = createHash("sha256");
	for (const path of [
		...new Set(files),
	].sort()) {
		hash.update(path);
		hash.update("\0");
		try {
			const bytes = await readFile(resolve(root, path));
			hash.update(`present:${bytes.length}\0`);
			hash.update(bytes);
		} catch (error) {
			match(error)
				.with(
					{
						code: "ENOENT",
					},
					() => hash.update("missing\0"),
				)
				.otherwise(() => {
					throw error;
				});
		}
	}
	return hash.digest("hex");
};

// Hash before importing TS engine owners; a concurrent edit must invalidate this replay.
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
	},
);
const [{ Effect }, { runShadowFx }, { runProductionShadowFx }, { runCompletionShadowFx }] =
	await Promise.all([
		import("effect"),
		import("./shadow.ts"),
		import("./production-shadow.ts"),
		import("./completion-shadow.ts"),
	]);
const completionFixture: unknown = JSON.parse(
	await readFile(resolve(root, "test/engine-rust/completion-tick.json"), "utf8"),
);
const rows = await Effect.runPromise(runShadowFx(completionFixture));
const productionFixture: unknown = JSON.parse(
	await readFile(resolve(root, "test/engine-rust/production-start.json"), "utf8"),
);
const production = await Effect.runPromise(runProductionShadowFx(productionFixture));
const blockedFixture: unknown = JSON.parse(
	await readFile(resolve(root, "test/engine-rust/job-completion.json"), "utf8"),
);
const completion = await Effect.runPromise(
	runCompletionShadowFx(completionFixture, blockedFixture),
);
const after = await fingerprintFn();
assert.equal(after, before, "Source inputs changed during shadow replay; result is not comparable");
const output = resolve(root, ".out/engine-rust/shadow");
await mkdir(output, {
	recursive: true,
});
await writeFile(
	resolve(output, "result.json"),
	JSON.stringify(
		{
			head,
			dirty,
			toolchain: {
				node: process.version,
				platform: process.platform,
				arch: process.arch,
			},
			sourceHash: before,
			coverage: [
				"deterministic-core-controls",
				"positive-duration-production-start",
				"job-completion-and-fixed-step-replay",
			],
			operations: rows,
			production,
			completion,
		},
		null,
		2,
	),
);
console.log(
	`TS ↔ Rust/WASM: ${rows.length} controls, ${production.operations.length} paid-start operations and ${completion.traces.map((trace) => trace.operations).join(" + ")} completion/Tick operations matched. Worker lifecycle and performance are not covered.`,
);
