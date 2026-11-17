import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Effect } from "effect";
import { nativeArtifact, nativeBackend } from "./native-engine";

const root = resolve(import.meta.dirname, "..");
const hashFn = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const inputPathsFn = () =>
	execFileSync(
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
			...(nativeBackend === "cpp"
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
			"shared",
		],
		{
			cwd: root,
			encoding: "utf8",
		},
	)
		.split("\0")
		.filter(Boolean);
const fingerprintFn = async () => {
	const entries = [];
	for (const path of [
		...new Set(inputPathsFn()),
	].sort()) {
		try {
			entries.push([
				path,
				hashFn(await readFile(resolve(root, path))),
			]);
		} catch (error) {
			if (
				typeof error === "object" &&
				error !== null &&
				"code" in error &&
				error.code === "ENOENT"
			)
				entries.push([
					path,
					null,
				]);
			else throw error;
		}
	}
	return {
		files: entries,
		source: hashFn(new TextEncoder().encode(JSON.stringify(entries))),
		artifact: hashFn(await readFile(nativeArtifact)),
	};
};
// Imported engine source remains inactive until after the pre-execution input capture.
const before = await fingerprintFn();
const [
	scalar,
	production,
	completion,
	autonomy,
	spaces,
	movement,
	remaining,
	conditions,
	recorded,
] = await Promise.all([
	import("./shadow"),
	import("./production-shadow"),
	import("./completion-shadow"),
	import("./autonomy-shadow"),
	import("./space-shadow"),
	import("./movement-shadow"),
	import("./remaining-shadow"),
	import("./conditions-shadow"),
	import("./recorded-shadow"),
]);
const fixtures = new Map<string, unknown>();
for (const name of [
	"completion-tick",
	"production-start",
	"job-completion",
	"autonomy-tick",
	"intervals",
	"space-atmosphere",
	"move-drop",
	"order-outcomes",
	"lifecycle-interaction",
	"material-preference",
	"atmosphere-conditions",
]) {
	fixtures.set(
		name,
		JSON.parse(await readFile(resolve(root, `test/engine-rust/${name}.json`), "utf8")),
	);
}
const results = {
	controls: await Effect.runPromise(scalar.runShadowFx(fixtures.get("completion-tick"))),
	production: await Effect.runPromise(
		production.runProductionShadowFx(fixtures.get("production-start")),
	),
	completion: await Effect.runPromise(
		completion.runCompletionShadowFx(
			fixtures.get("completion-tick"),
			fixtures.get("job-completion"),
		),
	),
	autonomy: await Effect.runPromise(
		autonomy.runAutonomyShadowFx(fixtures.get("autonomy-tick"), fixtures.get("intervals")),
	),
	spaces: await Effect.runPromise(spaces.runSpaceShadowFx(fixtures.get("space-atmosphere"))),
	movement: await Effect.runPromise(movement.runMovementShadowFx(fixtures.get("move-drop"))),
	remaining: await Effect.runPromise(
		remaining.runRemainingShadowFx(
			fixtures.get("order-outcomes"),
			fixtures.get("lifecycle-interaction"),
			fixtures.get("material-preference"),
		),
	),
	conditions: await Effect.runPromise(
		conditions.runConditionsShadowFx(
			fixtures.get("order-outcomes"),
			fixtures.get("atmosphere-conditions"),
		),
	),
	direct: await Effect.runPromise(
		recorded.runRecordedShadowFx(fixtures.get("job-completion"), fixtures.get("move-drop")),
	),
};
const after = await fingerprintFn();
const inputStable = JSON.stringify(after) === JSON.stringify(before);
const traces = Object.values(results).flatMap(({ traces }) => traces);
const failures = Object.values(results).flatMap(({ failures }) => failures);
const admissionFailures = results.direct.admissionFailures;
const operations = traces.reduce((sum, { operations }) => sum + operations.length, 0);
const output = resolve(
	root,
	`.out/engine-${nativeBackend}/shadow/numeric-${new Date().toISOString().replaceAll(":", "-")}`,
);
await mkdir(output, {
	recursive: true,
});
const report = {
	success: inputStable && failures.length === 0 && admissionFailures.length === 0,
	inputStable,
	backend: nativeBackend,
	artifact: nativeArtifact,
	head: execFileSync(
		"git",
		[
			"rev-parse",
			"HEAD",
		],
		{
			cwd: root,
			encoding: "utf8",
		},
	).trim(),
	toolchain: {
		node: process.version,
		platform: process.platform,
		arch: process.arch,
	},
	before,
	after,
	traces: traces.length,
	failedTraces: failures,
	failedAdmissions: admissionFailures,
	operations,
	results,
	scope: "Numeric byte core. Every command compares direct result or complete typed domain error, ordered events and explicit checkpoint including RNG/cursor/revisions/holds. No Worker lifecycle, UI activation, performance or full gameplay matrix claim.",
};
await writeFile(resolve(output, "result.json"), JSON.stringify(report, null, 2) + "\n");
console.log(
	`TS ↔ ${nativeBackend}: ${operations} numeric byte operations in ${traces.length} matched traces, ${failures.length} failed traces; ${results.direct.admission.length} independent checkpoint admissions matched, ${admissionFailures.length} failed. ${output}`,
);

if (failures.length > 0) {
	for (const failure of failures) console.error(`${failure.name}: ${failure.detail}`);
	process.exitCode = 1;
}

if (!inputStable) {
	console.error("Inputs changed during native parity; this run is not source-bound.");
	process.exitCode = 1;
}

if (admissionFailures.length > 0) {
	for (const failure of admissionFailures) console.error(`${failure.name}: ${failure.detail}`);
	process.exitCode = 1;
}
