import assert from "node:assert/strict";
import { Effect, Result } from "effect";
import { match } from "ts-pattern";
import { z } from "zod";

import { WasmEngine } from "../.out/engine-rust/wasm-node/serakki_engine_experiment.js";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { startFx } from "~/game-start/fx/startFx";
import { acknowledgeGameEntryFx } from "~/game-runtime/fx/acknowledgeGameEntryFx";
import { markCheatsEnabledFx } from "~/game-cheat/fx/markCheatsEnabledFx";
import { setSpeedUpGameplayFx } from "~/game-cheat/fx/setSpeedUpGameplayFx";
import { setGameTimeFx } from "~/game-cheat/fx/setGameTimeFx";
import { CheatModeDisabledError } from "~/game-cheat/error/CheatModeDisabledError";
import { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { RustAppliedSchema } from "~/game-worker-shadow/schema/RustAppliedSchema";

const CheckpointSchema = RustAppliedSchema.pick({
	sequence: true,
	state: true,
});

const operations = [
	{
		op: "session.preferences",
		payload: {
			simpleMode: false,
			cheats: false,
		},
	},
	{
		op: "session.preferences",
		payload: {
			simpleMode: true,
			cheats: false,
		},
	},
	{
		op: "session.preferences",
		payload: {
			simpleMode: true,
			cheats: false,
		},
	},
	{
		op: "game.acknowledgeEntry",
		payload: {},
	},
	{
		op: "game.acknowledgeEntry",
		payload: {},
	},
	{
		op: "cheat.setWorldTime",
		payload: {
			time: 0,
		},
	},
	{
		op: "cheat.setSpeedUp",
		payload: {
			enabled: true,
		},
	},
	{
		op: "session.preferences",
		payload: {
			simpleMode: true,
			cheats: true,
		},
	},
	{
		op: "cheat.setWorldTime",
		payload: {
			time: 1439.9999,
		},
	},
	{
		op: "cheat.setWorldTime",
		payload: {
			time: 1439.9999,
		},
	},
	{
		op: "cheat.setWorldTime",
		payload: {
			time: 0,
		},
	},
	{
		op: "session.preferences",
		payload: {
			simpleMode: true,
			cheats: false,
		},
	},
	{
		op: "cheat.setWorldTime",
		payload: {
			time: 720,
		},
	},
	{
		op: "cheat.setSpeedUp",
		payload: {
			enabled: false,
		},
	},
	{
		op: "session.preferences",
		payload: {
			simpleMode: false,
			cheats: false,
		},
	},
] as const satisfies readonly GameWorkerProtocolSchema.Operation[];

const runOperationFx = Effect.fnUntraced(function* (
	operation: (typeof operations)[number],
	currentPreferences: GameWorkerProtocolSchema.Open["preferences"],
) {
	return yield* match(operation)
		.with(
			{
				op: "session.preferences",
			},
			({ op, payload }) =>
				Effect.gen(function* () {
					currentPreferences.simpleMode = payload.simpleMode;
					currentPreferences.cheats = payload.cheats;
					yield* markCheatsEnabledFx();
					return {
						op,
						value: {},
					};
				}),
		)
		.with(
			{
				op: "game.acknowledgeEntry",
			},
			({ op }) =>
				acknowledgeGameEntryFx().pipe(
					Effect.map((changed) => ({
						op,
						value: {
							changed,
						},
					})),
				),
		)
		.with(
			{
				op: "cheat.setSpeedUp",
			},
			({ op, payload }) =>
				setSpeedUpGameplayFx(payload).pipe(
					Effect.map((value) => ({
						op,
						value,
					})),
				),
		)
		.with(
			{
				op: "cheat.setWorldTime",
			},
			({ op, payload }) =>
				setGameTimeFx(payload.time).pipe(
					Effect.as({
						op,
						value: payload,
					}),
				),
		)
		.exhaustive();
});

export const runShadowFx = Effect.fn("runShadowFx")(function* (input: unknown) {
	const { config: template } = z
		.object({
			config: GameConfigSchema,
		})
		.parse(input);
	const itemUid = Object.keys(template.items)[0];
	assert.ok(itemUid, "Scalar comparison needs one real Item definition");
	const replayConfig = {
		...template,
		spaces: template.spaces.map((space) =>
			space.uid === template.start.currentSpaceUid
				? {
						...space,
						board: [
							{
								itemUid,
								x: 0,
								y: 0,
							},
						],
					}
				: space,
		),
	};
	const currentPreferences = {
		simpleMode: false,
		cheats: false,
	};
	return yield* Effect.scoped(
		Effect.gen(function* () {
			yield* startFx();
			const store = yield* CommittedTransitionsFx;
			const initial = yield* store.read;
			const checkpoint = {
				sequence: initial.sequence,
				state: fromRuntimeFn({
					runtime: initial.runtime,
				}),
			};
			assert.equal(
				checkpoint.state.items.length,
				1,
				"Replay must preserve one real Item's opaque state",
			);
			const rust = new WasmEngine(
				JSON.stringify({
					checkpoint,
					config: replayConfig,
					revisions: Object.fromEntries(
						initial.runtime.items.map((item) => [
							item.id,
							item.revision,
						]),
					),
					seed: "serakki-rust-shadow:initial",
					identityNamespace: "scalar-controls",
					preferences: currentPreferences,
				}),
			);
			yield* Effect.addFinalizer(() => Effect.sync(() => rust.free()));
			const rawCheckpoint: unknown = JSON.parse(rust.checkpoint_json());
			const observedCheckpoint = CheckpointSchema.parse(rawCheckpoint);
			assert.deepEqual(
				observedCheckpoint,
				rawCheckpoint,
				"The checkpoint reader changed core JSON instead of verifying it",
			);
			assert.deepEqual(observedCheckpoint, checkpoint);
			const rows: {
				op: string;
				sequence: number;
				outcome: string;
			}[] = [];
			for (const operation of operations) {
				const previous = yield* store.read;
				const result = yield* runOperationFx(operation, currentPreferences).pipe(
					Effect.result,
				);
				const reference = yield* store.read;
				const raw: unknown = JSON.parse(rust.apply_json(JSON.stringify(operation)));
				const observed = RustAppliedSchema.parse(raw);
				assert.deepEqual(
					observed,
					raw,
					"The reply reader changed core JSON instead of verifying it",
				);
				assert.deepEqual(observed.events, [], "Scalar replay emitted an unexpected event");
				assert.equal(
					observed.sequence,
					reference.sequence,
					`Sequence diverged at ${operation.op}`,
				);
				assert.deepEqual(
					observed.state,
					fromRuntimeFn({
						runtime: reference.runtime,
					}),
					`State diverged at ${operation.op}`,
				);
				if (Result.isFailure(result)) {
					assert.ok(result.failure instanceof CheatModeDisabledError);
					assert.equal(observed.outcome.kind, "error");
					if (observed.outcome.kind === "error")
						assert.equal(observed.outcome.error.code, "cheats-disabled");
					assert.equal(
						reference,
						previous,
						"Rejected TS operation published a transition",
					);
				} else {
					assert.equal(observed.outcome.kind, "ok");
					if (observed.outcome.kind === "ok")
						assert.deepEqual(observed.outcome.result, result.success);
					if (reference !== previous)
						assert.deepEqual(
							reference.events,
							[],
							"Scalar parity does not cover new event semantics",
						);
				}
				rows.push({
					op: operation.op,
					sequence: reference.sequence,
					outcome: observed.outcome.kind,
				});
			}
			return rows;
		}).pipe(
			Effect.provide(
				GameRuntimeLayerFx({
					config: prepareGameConfigFn(replayConfig),
					cheatsEnabledFx: Effect.sync(() => currentPreferences.cheats),
				}),
			),
		),
	);
});
