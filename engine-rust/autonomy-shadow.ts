import assert from "node:assert/strict";
import { Effect } from "effect";
import { match } from "ts-pattern";
import { z } from "zod";
import { RustEngine } from "./native-engine";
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
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";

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

/** These traces cross Jobs, old/new Interval cohorts and all-room pulses. */
export const runAutonomyShadowFx = Effect.fn("runAutonomyShadowFx")(function* (input: unknown) {
	const fixture = FixtureSchema.parse(input);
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
	const identityOrder = [
		"A",
		"a",
		"a0",
		"a10",
		"a2",
		"chair",
		"desk",
		"e\u0301",
		"é",
		"𐀀",
		"🧪",
		"\uE000",
	];
	const identityInput = [
		...identityOrder,
	].reverse();
	const orderingTraces = [
		"job",
		"interval",
	].map((phase) => {
		const items = Object.fromEntries(
			identityInput.map((id) => {
				const time = (identityOrder.indexOf(id) + 1) * 10;
				const outcome = [
					{
						type: "counter",
						counterUid: "hits",
						delta: 1,
					},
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
					},
				];
			}),
		);
		const state = {
			...fixture.state,
			items: identityInput.map((id, x) => ({
				id,
				itemUid: id,
				counters: {
					hits: {
						value: 0,
						min: 0,
						max: 1,
					},
				},
				location: {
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
			})),
			jobs:
				phase === "job"
					? identityInput.map((id) => ({
							id: "job:" + id,
							ownerItemId: id,
							productionUid: id + "-work",
							durationMs: 100,
							remainingMs: 100,
						}))
					: [],
		};
		return {
			name: "identity-order-" + phase,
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
			expectedTime: identityOrder.length * 10,
			expectedOrder: identityOrder,
		};
	});
	const results: {
		name: string;
		operations: number;
		state: StateSchema.Type;
	}[] = [];
	const identityOrdering: {
		name: string;
		state: StateSchema.Type;
		events: GameEventSchema.Type[];
	}[] = [];
	const traces: {
		name: string;
		fixture: z.infer<typeof FixtureSchema>;
		operations: Operation[];
		expectedTime?: number;
		expectedOrder?: readonly string[];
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
		...orderingTraces,
	];
	for (const trace of traces) {
		const config = prepareGameConfigFn(trace.fixture.config);
		const currentPreferences = {
			simpleMode: false,
			cheats: false,
		};
		const initialRuntime = yield* fromStateFx({
			state: trace.fixture.state,
		}).pipe(
			Effect.provide(
				GameRuntimeLayerFx({
					config,
					cheatsEnabledFx: Effect.sync(() => currentPreferences.cheats),
				}),
			),
		);
		let nextIdentity = 0;
		const namespace = "autonomy-shadow";
		let orderedEvents: GameEventSchema.Type[] = [];
		const state = yield* Effect.scoped(
			Effect.gen(function* () {
				const store = yield* CommittedTransitionsFx;
				const initial = yield* store.read;
				const rust = RustEngine.fromBootstrapFn(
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
						preferences: currentPreferences,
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
						.exhaustive();
					const after = yield* store.read;
					const raw: unknown = JSON.parse(rust.apply_json(JSON.stringify(operation)));
					const observed = RustAppliedSchema.parse(raw);
					const label = trace.name + ":" + JSON.stringify(operation);
					assert.deepEqual(observed, raw, `${label}: reader changed the raw reply`);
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
					if (trace.expectedOrder !== undefined) {
						assert.deepEqual(
							observed.events
								.filter((event) => event.type === "counter:changed")
								.map((event) => event.itemId),
							trace.expectedOrder,
							"Autonomous identity order differs from the fixed UTF-16 vector",
						);
						orderedEvents = observed.events;
					}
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
						assert.equal(born.counters?.hits?.value, 0);
						assert.equal(
							observed.state.items.find((item) => item.id === "emitter")?.counters
								?.hits?.value,
							5,
							"Interval work lost the preceding paid Job output",
						);
					}
				}
				const checkpoint: unknown = JSON.parse(rust.checkpoint_json());
				const saved = RustAppliedSchema.pick({
					sequence: true,
					state: true,
				}).parse(checkpoint);
				assert.deepEqual(saved, checkpoint, "Reader changed the raw autonomous checkpoint");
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
						cheatsEnabledFx: Effect.sync(() => currentPreferences.cheats),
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
				"Ordinal identity ordering changed the final assigned clock",
			);
		} else {
			assert.equal(
				state.items.find((item) => item.id === "remote")?.counters?.hits?.value,
				11 * Math.floor((155 * 100) / 250),
				"Each 250 ms offscreen charge must be audited and spent during all 155 steps",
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
		if (trace.expectedOrder !== undefined)
			identityOrdering.push({
				name: trace.name,
				state,
				events: orderedEvents,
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
		identityOrdering,
	};
});
