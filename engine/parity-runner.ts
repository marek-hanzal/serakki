import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import assert from "node:assert/strict";
import { Cause, Effect, Exit } from "effect";
import { createParityEnginesFx, wasmArtifact } from "./parity-engines";
import { nativeArtifact } from "./native-engine";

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
			"engine",
			"test/engine",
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
	const entries: [
		string,
		string | null,
	][] = [];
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
	const artifact = hashFn(await readFile(nativeArtifact));
	const wasm = hashFn(await readFile(wasmArtifact));
	const receiptPaths = [
		resolve(dirname(nativeArtifact), "build-inputs.after.json"),
		nativeArtifact + ".debug.json",
		resolve(dirname(wasmArtifact), "artifact.json"),
		resolve(dirname(wasmArtifact), "build-inputs.after.json"),
	];
	const receipts = await Promise.all(
		receiptPaths.map(async (path) => {
			const bytes = await readFile(path);
			return {
				path,
				sha256: hashFn(bytes),
				value: JSON.parse(bytes.toString("utf8")),
			};
		}),
	);
	assert.equal(receipts[1].value.artifact.sha256, artifact, "Native debug receipt image");
	assert.equal(
		receipts[1].value.buildInputSha256,
		receipts[0].value.sha256,
		"Native build receipt identity",
	);
	assert.equal(receipts[2].value.sha256, wasm, "WASM receipt image");
	assert.equal(
		receipts[2].value.buildInputSha256,
		receipts[3].value.sha256,
		"WASM build receipt identity",
	);
	assert.equal(receipts[2].value.abi, 1);
	assert.equal(receipts[2].value.platform, "wasm32");
	const live = new Map(entries);
	for (const [index, roots] of [
		[
			0,
			[
				"engine/src/",
				"engine/vendor/",
				"engine/native-addon/",
				"test/engine/",
			],
		],
		[
			3,
			[
				"engine/src/",
				"engine/vendor/",
				"engine/wasm/",
			],
		],
	] as const) {
		const rows: {
			path: string;
			sha256: string;
		}[] = receipts[index].value.files;
		for (const row of rows)
			if (live.has(row.path))
				assert.equal(live.get(row.path), row.sha256, "Build/source pin: " + row.path);
		const memberFn = (path: string) =>
			roots.some((prefix) => path.startsWith(prefix)) && /\.(?:cpp|hpp|h|json)$/.test(path);
		assert.deepEqual(
			[
				...live.keys(),
			]
				.filter(memberFn)
				.sort(),
			rows
				.map((row) => row.path)
				.filter(memberFn)
				.sort(),
			"Exact project build membership",
		);
	}
	return {
		files: entries,
		source: hashFn(new TextEncoder().encode(JSON.stringify(entries))),
		artifact,
		wasm,
		process: {
			path: process.execPath,
			sha256: hashFn(await readFile(process.execPath)),
		},
		receipts: receipts.map(({ value: _value, ...pin }) => pin),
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
	import("./control-parity"),
	import("./production-parity"),
	import("./completion-parity"),
	import("./autonomy-parity"),
	import("./space-parity"),
	import("./movement-parity"),
	import("./remaining-parity"),
	import("./conditions-parity"),
	import("./recorded-parity"),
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
		JSON.parse(await readFile(resolve(root, `test/engine/${name}.json`), "utf8")),
	);
}
const bindings = await Effect.runPromise(createParityEnginesFx());
assert.deepEqual(
	bindings.map((host) => host.name),
	[
		"native",
		"wasm",
	],
);
const results = {
	controls: await Effect.runPromise(
		scalar.runControlParityFx(fixtures.get("completion-tick"), bindings),
	),
	production: await Effect.runPromise(
		production.runProductionParityFx(fixtures.get("production-start"), bindings),
	),
	completion: await Effect.runPromise(
		completion.runCompletionParityFx(
			fixtures.get("completion-tick"),
			fixtures.get("job-completion"),
			bindings,
		),
	),
	autonomy: await Effect.runPromise(
		autonomy.runAutonomyParityFx(
			fixtures.get("autonomy-tick"),
			fixtures.get("intervals"),
			bindings,
		),
	),
	spaces: await Effect.runPromise(
		spaces.runSpaceParityFx(fixtures.get("space-atmosphere"), bindings),
	),
	movement: await Effect.runPromise(
		movement.runMovementParityFx(fixtures.get("move-drop"), bindings),
	),
	remaining: await Effect.runPromise(
		remaining.runRemainingParityFx(
			fixtures.get("order-outcomes"),
			fixtures.get("lifecycle-interaction"),
			fixtures.get("material-preference"),
			bindings,
		),
	),
	conditions: await Effect.runPromise(
		conditions.runConditionsParityFx(
			fixtures.get("order-outcomes"),
			fixtures.get("atmosphere-conditions"),
			bindings,
		),
	),
	direct: await Effect.runPromise(
		recorded.runRecordedParityFx(
			fixtures.get("job-completion"),
			fixtures.get("move-drop"),
			bindings,
		),
	),
};
const { runHostParityFx } = await import("./host-parity");
const { OutcomeFixtureSchema } = await import("./outcome-parity");
const hostExit = await Effect.runPromiseExit(
	runHostParityFx(OutcomeFixtureSchema.parse(fixtures.get("completion-tick")), bindings),
);
const hostFailure = Exit.isFailure(hostExit) ? Cause.pretty(hostExit.cause) : undefined;
const after = await fingerprintFn();
const inputStable = JSON.stringify(after) === JSON.stringify(before);
const traces = Object.values(results).flatMap(({ traces }) => traces);
const failures = Object.values(results).flatMap(({ failures }) => failures);
const admissionFailures = results.direct.admissionFailures;
const operations = traces.reduce((sum, { operations }) => sum + operations.length, 0);
const output = resolve(
	root,
	`.out/engine/parity/numeric-${new Date().toISOString().replaceAll(":", "-")}`,
);
await mkdir(output, {
	recursive: true,
});
const corpusComplete =
	operations >= 328 && traces.length >= 89 && results.direct.admission.length >= 23;
const primary = bindings[0];
assert.ok(primary);
const referenceBytes = primary.binding.encodeFn({
	schema: 1,
	source: before.source,
	nativeSha256: before.artifact,
	wasmSha256: before.wasm,
	traces: traces.map(({ name, evidence }) => ({
		name,
		...evidence,
	})),
	admissions: results.direct.admission.map(({ name, evidence }) => ({
		name,
		...evidence,
	})),
});
await writeFile(resolve(output, "conformance.skb2"), referenceBytes);
const summaries = Object.fromEntries(
	Object.entries(results).map(([name, result]) => [
		name,
		{
			...result,
			traces: result.traces.map(({ evidence: _evidence, ...row }) => row),
		},
	]),
);
const report = {
	success:
		inputStable &&
		corpusComplete &&
		failures.length === 0 &&
		admissionFailures.length === 0 &&
		hostFailure === undefined,
	corpusComplete,
	inputStable,
	backend: "native-wasm",
	artifact: nativeArtifact,
	wasmArtifact,
	conformanceProof: {
		path: "conformance.skb2",
		sha256: hashFn(referenceBytes),
		format: "serakki-binary-2",
		note: "Complete native/WASM conformance values; binary encoding preserves negative zero. Acceptance requires this report success.",
	},
	hostProof: Exit.isSuccess(hostExit) ? hostExit.value : undefined,
	hostFailure,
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
	results: {
		...summaries,
		direct: {
			...results.direct,
			traces: results.direct.traces.map(({ evidence: _evidence, ...row }) => row),
			admission: results.direct.admission.map(({ evidence: _evidence, ...row }) => row),
		},
	},
	scope: "Native C++ and WASM on the same authored traces; there is no JavaScript gameplay runtime. Every command compares direct result/complete numeric error, ordered events and explicit checkpoint including RNG/cursor/revisions/holds; cold complete WorldInspector runs independently on each host. Host byte/lifetime and actual wasm32 memory declaration are separate witnesses. No Worker lifecycle, UI activation, performance or full gameplay matrix claim.",
};
await writeFile(resolve(output, "result.json"), JSON.stringify(report, null, 2) + "\n");
console.log(
	`Native C++ ↔ WASM: ${operations} numeric byte operations in ${traces.length} matched traces, ${failures.length} failed traces; ${results.direct.admission.length} independent checkpoint admissions matched, ${admissionFailures.length} failed. ${output}`,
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

if (!corpusComplete || hostFailure !== undefined) {
	console.error(
		hostFailure ?? "Authored corpus fell below 328 operations / 89 traces / 23 admissions.",
	);
	process.exitCode = 1;
}
