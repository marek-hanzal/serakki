import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { match } from "ts-pattern";

const root = resolve(import.meta.dirname, "..");
const backend = process.env.SERAKKI_NATIVE_ENGINE_BINDING === "cpp" ? "cpp" : "rust";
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
			...(backend === "cpp"
				? [
						"engine-cpp",
						"test/engine-cpp",
					]
				: []),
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
	files.push(`.out/engine-${backend}/native/serakki-engine.node`);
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
const [
	{ Effect },
	{ runShadowFx },
	{ runProductionShadowFx },
	{ runCompletionShadowFx },
	{ runAutonomyShadowFx },
	{ runSpaceShadowFx },
	{ runMovementShadowFx },
	{ runRemainingShadowFx },
	{ runConditionsShadowFx },
	{ runRecordedShadowFx },
] = await Promise.all([
	import("effect"),
	import("./shadow.ts"),
	import("./production-shadow.ts"),
	import("./completion-shadow.ts"),
	import("./autonomy-shadow.ts"),
	import("./space-shadow.ts"),
	import("./movement-shadow.ts"),
	import("./remaining-shadow.ts"),
	import("./conditions-shadow.ts"),
	import("./recorded-shadow.ts"),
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
const autonomyFixture: unknown = JSON.parse(
	await readFile(resolve(root, "test/engine-rust/autonomy-tick.json"), "utf8"),
);
const autonomy = await Effect.runPromise(runAutonomyShadowFx(autonomyFixture));
const outcomeInputs = await Promise.all(
	[
		"space-atmosphere",
		"move-drop",
		"order-outcomes",
		"lifecycle-interaction",
		"material-preference",
	].map(
		async (name): Promise<unknown> =>
			JSON.parse(await readFile(resolve(root, `test/engine-rust/${name}.json`), "utf8")),
	),
);
const spaces = await Effect.runPromise(runSpaceShadowFx(outcomeInputs[0]));
const movement = await Effect.runPromise(runMovementShadowFx(outcomeInputs[1]));
const remaining = await Effect.runPromise(
	runRemainingShadowFx(outcomeInputs[2], outcomeInputs[3], outcomeInputs[4]),
);
const atmosphereFixture: unknown = JSON.parse(
	await readFile(resolve(root, "test/engine-rust/atmosphere-conditions.json"), "utf8"),
);
const conditions = await Effect.runPromise(
	runConditionsShadowFx(outcomeInputs[2], atmosphereFixture),
);
const recorded = await Effect.runPromise(runRecordedShadowFx(blockedFixture, outcomeInputs[1]));
const after = await fingerprintFn();
assert.equal(after, before, "Source inputs changed during shadow replay; result is not comparable");
const output = resolve(root, `.out/engine-${backend}/shadow`);
await mkdir(output, {
	recursive: true,
});
const locale = new Intl.Collator().resolvedOptions().locale;
const report = JSON.stringify(
	{
		backend,
		head,
		dirty,
		toolchain: {
			node: process.version,
			platform: process.platform,
			arch: process.arch,
			locale,
		},
		sourceHash: before,
		coverage: [
			"deterministic-core-controls",
			"positive-duration-production-start",
			"job-completion-and-fixed-step-replay",
			"item-intervals-and-job-cohorts",
			"atmosphere-and-space-lifetime",
			"remaining-outcomes-and-nested-interactions",
			"spatial-pattern-and-atmosphere-condition-observations",
			"independent-bootstrap-and-exact-recorded-core-results",
			"deeply-nested-admitted-configurations",
		],
		operations: rows,
		production,
		completion,
		autonomy,
		spaces,
		movement,
		remaining,
		conditions,
		recorded,
	},
	null,
	2,
);
await writeFile(resolve(output, "result.json"), report);
await writeFile(resolve(output, `result-${locale}.json`), report);
console.log(
	`TS ↔ native ${backend === "cpp" ? "C++" : "Rust"}: ${rows.length} controls, ${production.operations.length} paid starts, ${completion.traces.reduce((sum, trace) => sum + trace.operations, 0)} completion/Tick, ${autonomy.traces.reduce((sum, trace) => sum + trace.operations, 0)} autonomous and ${[
		...spaces.traces,
		...movement.traces,
		...remaining.traces,
	].reduce(
		(sum, trace) => sum + trace.operations,
		0,
	)} remaining-Outcome, ${conditions.traces.reduce((sum, trace) => sum + trace.operations, 0)} spatial/atmosphere, ${production.deepConfigTrace.traces.reduce((sum, trace) => sum + trace.operations, 0)} deep-input and ${recorded.traces.reduce((sum, trace) => sum + trace.operations, 0)} exact recorded core operations matched. Worker lifecycle and performance are not covered.`,
);
