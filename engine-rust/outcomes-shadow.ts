import assert from "node:assert/strict";
import { Effect, Result } from "effect";
import { match, P } from "ts-pattern";
import { z } from "zod";
import { WasmEngine } from "../.out/engine-rust/wasm-node/serakki_engine_experiment.js";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { markCheatsEnabledFx } from "~/game-cheat/fx/markCheatsEnabledFx";
import { setGameTimeFx } from "~/game-cheat/fx/setGameTimeFx";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { RustAppliedSchema } from "~/game-worker-shadow/schema/RustAppliedSchema";

export const OutcomeFixtureSchema = z.strictObject({
	config: GameConfigSchema,
	state: StateSchema,
});
export type OutcomeFixture = z.infer<typeof OutcomeFixtureSchema>;
export type OutcomeOperation = Extract<
	GameWorkerProtocolSchema.Operation,
	{
		op:
			| "production.start"
			| "simulation.advance"
			| "session.preferences"
			| "cheat.setWorldTime";
	}
>;
export interface OutcomeTrace {
	readonly name: string;
	readonly fixture: OutcomeFixture;
	readonly operations: readonly OutcomeOperation[];
	readonly assertFinal?: (state: StateSchema.Type) => void;
}

export const startFn = (ownerItemId: string, productionUid: string) =>
	({
		op: "production.start",
		payload: {
			origin: {
				kind: "tool",
			},
			ownerItemId,
			productionUid,
		},
	}) as const satisfies OutcomeOperation;
export const advanceFn = (steps: number) =>
	({
		op: "simulation.advance",
		payload: {
			steps,
		},
	}) as const satisfies OutcomeOperation;

export const addOutcomeLineFn = (
	fixture: OutcomeFixture,
	itemUid: string,
	uid: string,
	outcomes: readonly OutcomeSchema.Type[],
	runtimeMs = 0,
) => {
	const item = fixture.config.items[itemUid];
	assert.ok(item, `Missing trace Item definition ${itemUid}`);
	item.production ??= {
		lines: [],
	};
	item.production.lines.push({
		uid,
		title: uid,
		ui: "default",
		runtimeMs,
		input: [],
		outcome: {
			type: "sequence",
			outcome: [
				...outcomes,
			],
		},
	});
};

const referenceOperationFx = Effect.fn("referenceOutcomeOperationFx")(function* (
	operation: OutcomeOperation,
	currentPreferences: GameWorkerProtocolSchema.Open["preferences"],
) {
	return yield* match(operation)
		.with(
			{
				op: "production.start",
			},
			({ payload }) => {
				return startLineFx({
					ownerItemId: payload.ownerItemId,
					productionUid: payload.productionUid,
				}).pipe(
					Effect.map((job) => ({
						jobId: job.id,
						ownerItemId: job.ownerItemId,
						productionUid: job.productionUid,
					})),
				);
			},
		)
		.with(
			{
				op: "simulation.advance",
			},
			({ payload }) =>
				advanceRuntimeElapsedFx({
					elapsedMs: payload.steps * 100,
				}).pipe(
					Effect.as({
						steps: payload.steps,
						simulatedMs: payload.steps * 100,
					}),
				),
		)
		.with(
			{
				op: "session.preferences",
			},
			({ payload }) =>
				Effect.gen(function* () {
					currentPreferences.simpleMode = payload.simpleMode;
					currentPreferences.cheats = payload.cheats;
					yield* markCheatsEnabledFx();
					return {};
				}),
		)
		.with(
			{
				op: "cheat.setWorldTime",
			},
			({ payload }) => setGameTimeFx(payload.time).pipe(Effect.as(payload)),
		)
		.exhaustive();
});

/** Each trace owns one continuously evolving TS/WASM pair and exact identity capability. */
export const runOutcomeTracesFx = Effect.fn("runOutcomeTracesFx")(function* (
	traces: readonly OutcomeTrace[],
) {
	const rows: {
		name: string;
		operations: number;
		sequence: number;
	}[] = [];
	for (const trace of traces) {
		const fixture = OutcomeFixtureSchema.parse(trace.fixture);
		const config = prepareGameConfigFn(fixture.config);
		const currentPreferences = {
			simpleMode: false,
			cheats: false,
		};
		const initialRuntime = yield* fromStateFx({
			state: fixture.state,
		}).pipe(
			Effect.provide(
				GameRuntimeLayerFx({
					config,
					cheatsEnabledFx: Effect.sync(() => currentPreferences.cheats),
				}),
			),
		);
		const namespace = `outcomes:${trace.name}`;
		let nextIdentity = 0;
		const final = yield* Effect.scoped(
			Effect.gen(function* () {
				const store = yield* CommittedTransitionsFx;
				const initial = yield* store.read;
				const rust = new WasmEngine(
					JSON.stringify({
						config: fixture.config,
						checkpoint: {
							sequence: initial.sequence,
							state: fromRuntimeFn({
								runtime: initial.runtime,
							}),
						},
						revisions: Object.fromEntries(
							initial.runtime.items.map((item) => [
								item.id,
								item.revision,
							]),
						),
						seed: `gameplay:${trace.name}`,
						identityNamespace: namespace,
						preferences: currentPreferences,
					}),
				);
				yield* Effect.addFinalizer(() => Effect.sync(() => rust.free()));
				for (const [index, operation] of trace.operations.entries()) {
					const label = `${trace.name}[${index}] ${JSON.stringify(operation)}`;
					const before = yield* store.read;
					const reference = yield* referenceOperationFx(
						operation,
						currentPreferences,
					).pipe(Effect.result);
					const after = yield* store.read;
					const raw: unknown = JSON.parse(rust.apply_json(JSON.stringify(operation)));
					const observed = RustAppliedSchema.parse(raw);
					assert.deepEqual(
						observed,
						raw,
						"The reply reader changed core JSON instead of verifying it",
					);
					assert.equal(observed.sequence, after.sequence, `${label}: sequence`);
					assert.deepEqual(
						observed.state,
						fromRuntimeFn({
							runtime: after.runtime,
						}),
						`${label}: complete State`,
					);
					assert.deepEqual(
						observed.events,
						JSON.parse(JSON.stringify(after === before ? [] : after.events)),
						`${label}: ordered events and terminal snapshots`,
					);
					if (Result.isFailure(reference)) {
						const tag = match(reference.failure)
							.with(
								{
									_tag: P.string,
								},
								({ _tag }) => _tag,
							)
							.otherwise(() => {
								throw new Error(`${label}: untagged reference failure`);
							});
						assert.equal(after, before, `${label}: refused TS candidate published`);
						assert.equal(observed.outcome.kind, "error", label);
						if (observed.outcome.kind === "error")
							assert.equal(observed.outcome.error.domainTag, tag, label);
					} else {
						assert.deepEqual(
							observed.outcome,
							{
								kind: "ok",
								result: {
									op: operation.op,
									value: reference.success,
								},
							},
							`${label}: operation result`,
						);
					}
				}
				const rawCheckpoint: unknown = JSON.parse(rust.checkpoint_json());
				const checkpoint = RustAppliedSchema.pick({
					state: true,
					sequence: true,
				}).parse(rawCheckpoint);
				assert.deepEqual(
					checkpoint,
					rawCheckpoint,
					"The checkpoint reader changed core JSON instead of verifying it",
				);
				const restored = yield* fromStateFx({
					state: checkpoint.state,
				});
				assert.deepEqual(
					fromRuntimeFn({
						runtime: restored,
					}),
					checkpoint.state,
					`${trace.name}: Rust State failed TS save hydration`,
				);
				trace.assertFinal?.(checkpoint.state);
				return checkpoint;
			}).pipe(
				Effect.provide(
					GameRuntimeLayerFx({
						config,
						initialRuntime,
						cheatsEnabledFx: Effect.sync(() => currentPreferences.cheats),
					}),
				),
				Effect.provideService(
					RuntimeIdentityFx,
					Effect.sync(() => `${namespace}:${++nextIdentity}`),
				),
			),
		);
		rows.push({
			name: trace.name,
			operations: trace.operations.length,
			sequence: final.sequence,
		});
	}
	return {
		traces: rows,
		saveRoundtrip: true,
	};
});
