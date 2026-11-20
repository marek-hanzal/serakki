import { readFile, writeFile } from "node:fs/promises";
import { Effect } from "effect";
import { loadNativeGameEngineFx } from "~/engine-worker/fx/loadNativeGameEngineFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { CompiledGameConfigSchema } from "~/game-config/schema/CompiledGameConfigSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createBenchmarkParityScriptFn } from "~parity/fn/createBenchmarkParityScriptFn";
import { createPlayerParityScriptFn } from "~parity/fn/createPlayerParityScriptFn";
import { createSkb2ParityEngineFn } from "~parity/fn/createSkb2ParityEngineFn";
import { runParityLockstepFn } from "~parity/fn/runParityLockstepFn";
import { ParityScenarioSchema } from "~parity/schema/ParityScenarioSchema";
import type { ParityEngineFactory } from "~parity/type/ParityEngine";

// Usage: kernel.mjs <scenario.json> <result.json> <reference spec> <candidate spec>,
// where a spec is `skb2:<addon path>`.
const [scenarioPath, resultPath, referenceSpec, candidateSpec] = process.argv.slice(2);

const loadEngineFx = (spec: string) =>
	Effect.gen(function* () {
		const separator = spec.indexOf(":");
		const [kind, path] = [
			spec.slice(0, separator),
			spec.slice(separator + 1),
		];
		if (kind !== "skb2") return yield* Effect.fail(new Error(`Unknown engine spec: ${spec}`));
		return createSkb2ParityEngineFn(
			yield* loadNativeGameEngineFx(path),
		) satisfies ParityEngineFactory;
	});

const scenario = ParityScenarioSchema.parse(JSON.parse(await readFile(scenarioPath, "utf8")));
const config = scenario.compiled
	? prepareGameConfigFn(CompiledGameConfigSchema.parse(scenario.config), "compiled")
	: prepareGameConfigFn(GameConfigSchema.parse(scenario.config));
const startedAt = performance.now();
const result = await Effect.runPromise(
	Effect.gen(function* () {
		const reference = yield* loadEngineFx(referenceSpec);
		const candidate = yield* loadEngineFx(candidateSpec);
		const { script } = scenario;
		return runParityLockstepFn({
			world: {
				config,
				preferences: scenario.preferences,
				initial: {
					kind: "new",
					random: scenario.random,
				},
			},
			reference,
			candidate,
			script:
				script.kind === "benchmark"
					? createBenchmarkParityScriptFn({
							config,
							startProduction: script.startProduction,
							ticks: script.ticks,
							stateEvery: script.stateEvery,
						})
					: createPlayerParityScriptFn({
							config,
							preferences: scenario.preferences,
							seed: script.seed,
							steps: script.steps,
						}),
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
