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
			selection: {
				kind: "production",
				productionUid,
			},
		},
	}) as const satisfies GameWorkerProtocolSchema.Operation;
const advanceFn = (steps: number) =>
	({
		op: "simulation.advance",
		payload: {
			steps,
		},
	}) as const satisfies GameWorkerProtocolSchema.Operation;
const operations = [
	startFn("emitter", "paid"),
	advanceFn(1),
	advanceFn(1),
	startFn("sweeper", "clear"),
	advanceFn(3),
	advanceFn(50),
	advanceFn(50),
	advanceFn(50),
];
type Operation = (typeof operations)[number];

/** These traces cross Jobs, old/new Interval cohorts, Reaction closure and phase quarantine. */
export const runAutonomyShadowFx = Effect.fn("runAutonomyShadowFx")(function* (input: unknown) {
	const fixture = FixtureSchema.parse(input);
	const quarantine = structuredClone(fixture);
	quarantine.state.items.push({
		id: "looper",
		itemUid: "looper",
		location: {
			scope: "board",
			space: fixture.state.currentSpace,
			position: {
				x: 3,
				y: 0,
			},
		},
		counters: {
			energy: {
				value: 0,
			},
			hits: {
				value: 0,
			},
		},
		schedule: {
			age: {
				remainingMs: 100,
				pulseSequence: 0,
			},
		},
		reactions: {
			up: {
				status: "armed",
				sequence: 0,
			},
			down: {
				status: "armed",
				sequence: 0,
			},
		},
	});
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
	const localeOrder = [
		"chair",
		"desk",
	].sort((first, second) => first.localeCompare(second));
	const localeTraces = [
		"job",
		"interval",
		"reaction",
	].map((phase) => {
		const items = Object.fromEntries(
			[
				"chair",
				"desk",
			].map((id) => {
				const time = id === "chair" ? 111 : 222;
				const outcome = [
					{
						type: "time",
						time,
					},
				];
				return [
					id,
					{
						...fixture.config.items.emitter,
						uid: id,
						title: id,
						counters: [
							{
								uid: "hits",
								title: "Hits",
								initial: 0,
								min: 0,
								max: 1,
							},
						],
						conditions: [
							{
								uid: "always",
								title: "Always",
								root: {
									type: "counter",
									counterUid: "hits",
									min: 0,
								},
							},
						],
						production:
							phase === "job"
								? {
										lines: [
											{
												uid: id + "-work",
												title: id,
												runtimeMs: 100,
												input: [],
												ui: "default",
												outcome: {
													type: "sequence",
													outcome,
												},
											},
										],
									}
								: undefined,
						interval:
							phase === "interval"
								? [
										{
											uid: "pulse",
											intervalMs: 100,
											type: "sequence",
											outcome,
										},
									]
								: undefined,
						reactions:
							phase === "reaction"
								? [
										{
											uid: "watch",
											title: "Watch",
											conditionUid: "always",
											type: "sequence",
											outcome,
										},
									]
								: undefined,
					},
				];
			}),
		);
		const state = {
			...fixture.state,
			items: [
				"chair",
				"desk",
			].map((id, x) => ({
				id,
				itemUid: id,
				counters: {
					hits: {
						value: 0,
					},
				},
				location: {
					scope: "board",
					space: fixture.state.currentSpace,
					position: {
						x,
						y: 0,
					},
				},
				schedule:
					phase === "interval"
						? {
								pulse: {
									remainingMs: 100,
									pulseSequence: 0,
								},
							}
						: undefined,
				reactions:
					phase === "reaction"
						? {
								watch: {
									status: "armed",
									sequence: 0,
								},
							}
						: undefined,
			})),
			jobs:
				phase === "job"
					? [
							"desk",
							"chair",
						].map((id) => ({
							id: "job:" + id,
							ownerItemId: id,
							productionUid: id + "-work",
							durationMs: 100,
							remainingMs: 100,
						}))
					: [],
		};
		return {
			name: "locale-" + phase,
			fixture: FixtureSchema.parse({
				config: {
					...fixture.config,
					items,
				},
				state,
			}),
			operations: [
				advanceFn(1),
			],
			expectedTime: localeOrder.at(-1) === "chair" ? 111 : 222,
		};
	});
	const results: {
		name: string;
		operations: number;
		state: StateSchema.Type;
	}[] = [];
	const traces: {
		name: string;
		fixture: z.infer<typeof FixtureSchema>;
		operations: Operation[];
		expectedTime?: number;
	}[] = [
		{
			name: "grouped",
			fixture,
			operations,
		},
		{
			name: "split",
			fixture,
			operations: split,
		},
		{
			name: "quarantine",
			fixture: quarantine,
			operations,
		},
		...localeTraces,
	];
	for (const trace of traces) {
		const config = prepareGameConfigFn(trace.fixture.config);
		const initialRuntime = yield* fromStateFx({
			state: trace.fixture.state,
		}).pipe(
			Effect.provide(
				GameRuntimeLayerFx({
					config,
				}),
			),
		);
		let nextIdentity = 0;
		const namespace = "autonomy-shadow";
		const state = yield* Effect.scoped(
			Effect.gen(function* () {
				const store = yield* CommittedTransitionsFx;
				const initial = yield* store.read;
				const rust = new WasmEngine(
					JSON.stringify({
						config: trace.fixture.config,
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
						seed: "autonomy-gameplay",
						identityNamespace: namespace,
					}),
				);
				yield* Effect.addFinalizer(() => Effect.sync(() => rust.free()));
				let firstStep = true;
				for (const operation of trace.operations) {
					const before = yield* store.read;
					const reference = yield* match(operation)
						.with(
							{
								op: "production.start",
							},
							({ payload }) =>
								startLineFx({
									ownerItemId: payload.ownerItemId,
									productionUid: payload.selection.productionUid,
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
						.exhaustive();
					const after = yield* store.read;
					const observed = RustAppliedSchema.parse(
						JSON.parse(rust.apply_json(JSON.stringify(operation))),
					);
					const label = trace.name + ":" + JSON.stringify(operation);
					assert.equal(observed.sequence, after.sequence, label);
					assert.deepEqual(
						observed.state,
						fromRuntimeFn({
							runtime: after.runtime,
						}),
						label,
					);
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
					if (
						firstStep &&
						operation.op === "simulation.advance" &&
						trace.expectedTime === undefined
					) {
						firstStep = false;
						const born = observed.state.items.find(
							(item) => item.itemUid === "newborn",
						);
						assert.ok(born, "Interval did not create its fresh identity");
						assert.deepEqual(
							born.schedule,
							{
								age: {
									remainingMs: 100,
									pulseSequence: 0,
								},
							},
							"A birth earned retroactive Interval time",
						);
						assert.equal(
							born.counters?.hits?.value,
							trace.name === "quarantine" ? 0 : 100,
						);
						assert.equal(
							born.reactions?.hello?.status,
							trace.name === "quarantine" ? "faulted" : "fired",
						);
						assert.equal(born.reactionSequence, 1);
						assert.equal(
							observed.state.items.find((item) => item.id === "emitter")?.counters
								?.hits?.value,
							5,
							"Reaction quarantine erased prior Job output",
						);
						if (trace.name === "quarantine") {
							const looper = observed.state.items.find(
								(item) => item.id === "looper",
							);
							assert.equal(
								looper?.counters?.hits?.value,
								1,
								"Reaction quarantine erased prior Interval output",
							);
							assert.equal(looper?.counters?.energy?.value, 0);
							assert.equal(looper?.reactions?.up?.status, "faulted");
						}
					}
				}
				const saved = RustAppliedSchema.pick({
					sequence: true,
					state: true,
				}).parse(JSON.parse(rust.checkpoint_json()));
				const restored = yield* fromStateFx({
					state: saved.state,
				});
				assert.deepEqual(
					fromRuntimeFn({
						runtime: restored,
					}),
					saved.state,
					"Saved autonomous receipts failed TS hydration",
				);
				return saved.state;
			}).pipe(
				Effect.provide(
					GameRuntimeLayerFx({
						config,
						initialRuntime,
					}),
				),
				Effect.provideService(
					RuntimeIdentityFx,
					Effect.sync(() => namespace + ":" + ++nextIdentity),
				),
			),
		);
		if (trace.expectedTime !== undefined) {
			assert.equal(
				state.time,
				trace.expectedTime,
				"Host locale ordering changed the final assigned clock",
			);
		} else {
			assert.equal(
				state.items.find((item) => item.id === "remote")?.counters?.hits?.value,
				11,
				"Background autonomous work earned more than three visits",
			);
			assert.ok(
				!state.items.some((item) => item.itemUid === "newborn"),
				"Consumed autonomous owner was resurrected",
			);
		}
		results.push({
			name: trace.name,
			operations: trace.operations.length,
			state,
		});
	}
	assert.deepEqual(
		results[0]?.state,
		results[1]?.state,
		"Grouping changed autonomous gameplay state",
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
