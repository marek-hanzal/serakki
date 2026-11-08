import assert from "node:assert/strict";
import { Effect } from "effect";
import { match } from "ts-pattern";
import { z } from "zod";
import { WasmEngine } from "../.out/engine-rust/wasm-node/serakki_engine_experiment.js";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { markCheatsEnabledFx } from "~/game-cheat/fx/markCheatsEnabledFx";
import { setGameTimeFx } from "~/game-cheat/fx/setGameTimeFx";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { RustAppliedSchema } from "~/game-worker-shadow/schema/RustAppliedSchema";

const FixtureSchema = z.strictObject({
	config: GameConfigSchema,
	state: StateSchema,
});
const startFn = (ownerItemId: string, productionUid: string) =>
	({
		op: "production.start",
		payload: {
			origin: {
				kind: "tool",
			},
			ownerItemId,
			productionUid,
		},
	}) as const satisfies GameWorkerProtocolSchema.Operation;
const advanceFn = (steps: number) =>
	({
		op: "simulation.advance",
		payload: {
			steps,
		},
	}) as const satisfies GameWorkerProtocolSchema.Operation;
const retimeFn = (time: number) =>
	({
		op: "cheat.setWorldTime",
		payload: {
			time,
		},
	}) as const satisfies GameWorkerProtocolSchema.Operation;

const operations = [
	startFn("producer", "empty"),
	advanceFn(1),
	startFn("producer", "instant-counter"),
	advanceFn(1),
	startFn("producer", "timed-counter"),
	advanceFn(1),
	advanceFn(1),
	startFn("producer", "early"),
	startFn("mate", "late"),
	advanceFn(1),
	{
		op: "session.preferences",
		payload: {
			simpleMode: false,
			cheats: true,
		},
	} as const,
	retimeFn(720.99),
	startFn("producer", "pause"),
	advanceFn(1),
	retimeFn(720),
	advanceFn(2),
	startFn("remote-owner", "remote"),
	advanceFn(50),
	advanceFn(50),
] satisfies readonly GameWorkerProtocolSchema.Operation[];

type Operation = (typeof operations)[number];

/** Independent continuous traces also compare grouped and separately published fixed steps. */
export const runCompletionShadowFx = Effect.fn("runCompletionShadowFx")(function* (
	input: unknown,
	blockedInput: unknown,
) {
	const fixture = FixtureSchema.parse(input);
	const blockedFixture = FixtureSchema.parse(blockedInput);
	const largeQuantity = structuredClone(blockedFixture);
	const line = largeQuantity.config.items.forge?.production?.lines[0];
	assert.ok(line?.outcome?.type === "roll-set");
	const selected = line.outcome.sets[1];
	assert.ok(selected?.type === "sequence");
	const drop = selected.outcome[2];
	assert.ok(drop?.type === "item" && drop.subject === "item");
	drop.quantity = {
		min: 4_294_967_296,
		max: 4_294_967_296,
	};
	const split = operations.flatMap<Operation>((operation) =>
		operation.op === "simulation.advance"
			? Array.from(
					{
						length: operation.payload.steps,
					},
					() => advanceFn(1),
				)
			: [
					operation,
				],
	);
	const traces = [
		{
			name: "grouped",
			fixture,
			trace: operations,
		},
		{
			name: "split",
			fixture,
			trace: split,
		},
		{
			name: "blocked-retry",
			fixture: blockedFixture,
			trace: [
				startFn("owner", "blocked"),
				advanceFn(1),
				startFn("sweeper", "clear"),
				advanceFn(1),
				advanceFn(1),
			],
		},
		{
			name: "large-quantity",
			fixture: FixtureSchema.parse(largeQuantity),
			trace: [
				startFn("owner", "blocked"),
				advanceFn(1),
			],
		},
	];
	const results: {
		name: string;
		operations: number;
		state: StateSchema.Type;
	}[] = [];
	for (const { name, fixture, trace } of traces) {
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
		let nextIdentity = 0;
		const namespace = "completion-shadow";
		const state = yield* Effect.scoped(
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
						seed: "completion-gameplay-seed",
						identityNamespace: namespace,
						preferences: currentPreferences,
					}),
				);
				yield* Effect.addFinalizer(() => Effect.sync(() => rust.free()));
				for (const operation of trace) {
					const before = yield* store.read;
					const reference = yield* match(operation)
						.with(
							{
								op: "production.start",
							},
							({ payload }) =>
								startLineFx({
									ownerItemId: payload.ownerItemId,
									productionUid: payload.productionUid,
								}).pipe(
									Effect.map((job) => ({
										jobId: job.id,
										ownerItemId: job.ownerItemId,
										productionUid: job.productionUid,
									})),
								),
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
					const after = yield* store.read;
					const raw: unknown = JSON.parse(rust.apply_json(JSON.stringify(operation)));
					const observed = RustAppliedSchema.parse(raw);
					assert.deepEqual(
						observed,
						raw,
						"The reply reader changed core JSON instead of verifying it",
					);
					const label = JSON.stringify(operation);
					assert.equal(observed.sequence, after.sequence, label);
					assert.deepEqual(
						observed.state,
						fromRuntimeFn({
							runtime: after.runtime,
						}),
						label,
					);
					if (
						name === "blocked-retry" &&
						operation.op === "production.start" &&
						operation.payload.ownerItemId === "owner"
					) {
						assert.equal(
							observed.state.time,
							720,
							"Start leaked a deferred Time output",
						);
						assert.equal(
							observed.state.items.length,
							3,
							"Start leaked a deferred spawn",
						);
						assert.equal(
							observed.state.items[0]?.counters?.charge?.value,
							5,
							"Start leaked a deferred Counter output",
						);
						assert.equal(
							observed.state.jobs[0]?.remainingMs,
							0,
							"Zero-duration start lost its ready Job",
						);
					}
					assert.deepEqual(
						observed.events,
						JSON.parse(JSON.stringify(after === before ? [] : after.events)),
						label,
					);
					assert.deepEqual(
						observed.outcome,
						{
							kind: "ok",
							result: {
								op: operation.op,
								value: reference,
							},
						},
						label,
					);
				}
				const rawCheckpoint: unknown = JSON.parse(rust.checkpoint_json());
				const saved = RustAppliedSchema.pick({
					state: true,
					sequence: true,
				}).parse(rawCheckpoint);
				assert.deepEqual(
					saved,
					rawCheckpoint,
					"The checkpoint reader changed core JSON instead of verifying it",
				);
				const restored = yield* fromStateFx({
					state: saved.state,
				});
				assert.deepEqual(
					fromRuntimeFn({
						runtime: restored,
					}),
					saved.state,
					"Completion state failed TS save hydration",
				);
				return saved.state;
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
					Effect.sync(() => namespace + ":" + ++nextIdentity),
				),
			),
		);
		results.push({
			name,
			operations: trace.length,
			state,
		});
		if (name === "blocked-retry") {
			assert.equal(state.jobs.length, 0, "Freed Board did not finish its paid work");
			assert.equal(state.items.length, 4, "Retry duplicated or lost output identities");
			assert.equal(
				state.items.find((item) => item.itemUid === "bar")?.counters?.quality?.value,
				0.25,
			);
			assert.equal(
				state.items.find((item) => item.id === "owner")?.counters?.charge?.value,
				10,
			);
		}
		if (name === "large-quantity") {
			assert.equal(
				state.jobs[0]?.remainingMs,
				0,
				"WASM32 narrowed a valid large quantity instead of retaining ready work",
			);
			assert.equal(state.items.length, 3);
			assert.equal(
				state.items.find((item) => item.id === "owner")?.counters?.charge?.value,
				5,
			);
		}
	}
	assert.deepEqual(
		results[0]?.state,
		results[1]?.state,
		"Fixed-step grouping changed gameplay state",
	);
	return {
		traces: results.map(({ name, operations }) => ({
			name,
			operations,
		})),
		groupingInvariant: true,
		saveRoundtrip: true,
	};
});
