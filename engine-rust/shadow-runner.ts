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
			"package-lock.json",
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
const [{ Effect }, { runShadowFx }, { runProductionShadowFx }] = await Promise.all([
	import("effect"),
	import("./shadow.ts"),
	import("./production-shadow.ts"),
]);
const template: unknown = JSON.parse(
	await readFile(resolve(root, "benchmark/engine-template.json"), "utf8"),
);
const rows = await Effect.runPromise(runShadowFx(template));
const productionFixture: unknown = JSON.parse(
	await readFile(resolve(root, "test/engine-rust/production-start.json"), "utf8"),
);
const production = await Effect.runPromise(runProductionShadowFx(productionFixture));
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
			sourceHash: before,
			coverage: [
				"deterministic-core-controls",
				"positive-duration-production-start",
			],
			operations: rows,
			production,
		},
		null,
		2,
	),
);
console.log(
	`TS ↔ Rust/WASM: ${rows.length} controls and ${production.operations.length} Production operations matched. Tick, Worker lifecycle and performance are not covered.`,
);
