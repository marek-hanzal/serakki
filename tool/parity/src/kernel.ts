import { readFile, writeFile } from "node:fs/promises";
import { Effect } from "effect";
import { loadNativeGameEngineFx } from "~/engine-worker/fx/loadNativeGameEngineFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import { CompiledGameConfigSchema } from "~/game-config/schema/CompiledGameConfigSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createBenchmarkParityScriptFn } from "~parity/fn/createBenchmarkParityScriptFn";
import { createPlayerParityScriptFn } from "~parity/fn/createPlayerParityScriptFn";
import { createParityEngineFn } from "~parity/fn/createParityEngineFn";
import { loadSkb3ParityBindingFx } from "~parity/fx/loadSkb3ParityBindingFx";
import { runParityLockstepFx } from "~parity/fx/runParityLockstepFx";
import { shiftParityIdentitiesFn } from "~parity/fn/shiftParityIdentitiesFn";
import { ParityCatalogSchema } from "~parity/schema/ParityCatalogSchema";
import { ParityScenarioSchema } from "~parity/schema/ParityScenarioSchema";
import type { ParityScript } from "~parity/type/ParityScript";

// Usage: kernel.mjs <scenario.json> <result.json> <reference spec> <candidate spec>,
// where a spec is `skb2:<addon path>` (the reference engine) or `skb3:<addon path>`.
const [scenarioPath, resultPath, referenceSpec, candidateSpec] = process.argv.slice(2);

const loadEngineFx = (spec: string) =>
	Effect.gen(function* () {
		const separator = spec.indexOf(":");
		const [kind, path] = [
			spec.slice(0, separator),
			spec.slice(separator + 1),
		];
		if (kind === "skb2") return createParityEngineFn(yield* loadNativeGameEngineFx(path));
		if (kind === "skb3") return createParityEngineFn(yield* loadSkb3ParityBindingFx(path));
		return yield* Effect.fail(new Error(`Unknown engine spec: ${spec}`));
	});

const scenario = ParityScenarioSchema.parse(JSON.parse(await readFile(scenarioPath, "utf8")));
const { kind, value } = scenario.config;
const config =
	kind === "core"
		? value
		: readCoreGameConfigFn(
				kind === "compiled"
					? prepareGameConfigFn(CompiledGameConfigSchema.parse(value), "compiled")
					: prepareGameConfigFn(GameConfigSchema.parse(value)),
			);
const catalog = ParityCatalogSchema.parse(config);
const startedAt = performance.now();
const result = await Effect.runPromise(
	Effect.gen(function* () {
		const reference = yield* loadEngineFx(referenceSpec);
		const candidate = yield* loadEngineFx(candidateSpec);
		const { script } = scenario;
		const world = {
			config,
			preferences: scenario.preferences,
			initial: scenario.initial,
		};
		const { candidateShift } = scenario;
		const scriptFn: ParityScript =
			script.kind === "create"
				? (latest) =>
						latest === null || latest.step === 1
							? {
									intent: {
										op: latest === null ? "checkpoint.restore" : "game.start",
									},
									state: true,
									view: false,
								}
							: null
				: script.kind === "benchmark"
					? createBenchmarkParityScriptFn({
							catalog,
							preferences: scenario.preferences,
							startProduction: script.startProduction,
							ticks: script.ticks,
							stateEvery: script.stateEvery,
						})
					: createPlayerParityScriptFn({
							catalog,
							preferences: scenario.preferences,
							restored: scenario.initial.kind === "restore",
							seed: script.seed,
							steps: script.steps,
						});
		return yield* runParityLockstepFx({
			world,
			candidateWorld:
				candidateShift === undefined || world.initial.kind !== "restore"
					? world
					: {
							...world,
							initial: {
								kind: "restore",
								checkpoint: shiftParityIdentitiesFn(world.initial.checkpoint, candidateShift),
							},
						},
			referenceFn: reference,
			candidateFn: candidate,
			scriptFn:
				scenario.views === false
					? (latest) => {
							const next = scriptFn(latest);
							return (
								next && {
									...next,
									view: false,
								}
							);
						}
					: scriptFn,
		});
	}),
);
await writeFile(
	resultPath,
	JSON.stringify({
		name: scenario.name,
		durationMs: performance.now() - startedAt,
		...result,
	}) + "\n",
);
