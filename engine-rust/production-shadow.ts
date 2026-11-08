import assert from "node:assert/strict";
import { Effect, Result } from "effect";
import { match, P } from "ts-pattern";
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
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { RustAppliedSchema } from "~/game-worker-shadow/schema/RustAppliedSchema";
import { RustErrorSchema } from "~/game-worker-shadow/schema/RustErrorSchema";
import { advanceFn, runOutcomeTracesFx, startFn } from "./outcomes-shadow";

const FixtureSchema = z.strictObject({
	config: GameConfigSchema,
	state: StateSchema,
});
const steps = [
	{
		ownerItemId: "producer",
		productionUid: "disabled-start",
		expected: "LineRunUnavailableError",
	},
	{
		ownerItemId: "producer",
		productionUid: "poor",
		expected: "LineRunUnavailableError",
	},
	{
		ownerItemId: "producer",
		productionUid: "missing",
		expected: "ProductionLineNotFoundError",
	},
	{
		ownerItemId: "busy-material",
		productionUid: "a-idle",
		expected: "JobOwnerBusyError",
	},
	{
		ownerItemId: "producer",
		productionUid: "paid",
		expected: "ok",
	},
	{
		ownerItemId: "producer",
		productionUid: "paid",
		expected: "JobOwnerBusyError",
	},
	{
		ownerItemId: "minimum-owner",
		productionUid: "open",
		expected: "ok",
	},
	{
		ownerItemId: "minimum-owner",
		productionUid: "open",
		expected: "JobOwnerBusyError",
	},
] as const;

/** One independently evolving trace over the same admitted world and identity capability. */
export const runProductionShadowFx = Effect.fn("runProductionShadowFx")(function* (input: unknown) {
	const source = FixtureSchema.parse(input);
	const forge = source.config.items.forge;
	assert.ok(forge?.production, "Production fixture needs its forge recipes");
	const fixture = {
		state: source.state,
		config: GameConfigSchema.parse({
			...source.config,
			items: {
				...source.config.items,
				forge: {
					...forge,
					conditions: [
						...forge.conditions,
						{
							uid: "permit-paid",
							title: "Paid start",
							root: {
								type: "group",
								uid: "permit-paid:all",
								title: "Requirements",
								operator: "and",
								children: [
									{
										type: "counter",
										counterUid: "charge",
										min: 5.3,
									},
									{
										type: "time",
										min: 720,
										max: 720,
									},
								],
							},
						},
						{
							uid: "deny-start",
							title: "Unavailable start",
							root: {
								type: "counter",
								counterUid: "charge",
								min: 5.5,
							},
						},
					],
					production: {
						...forge.production,
						lines: [
							...forge.production.lines.map((line) =>
								line.uid === "paid"
									? {
											...line,
											available: "permit-paid",
										}
									: line,
							),
							{
								outcome: {
									type: "sequence",
									outcome: [],
								},
								uid: "disabled-start",
								title: "Disabled",
								ui: "default",
								runtimeMs: 100,
								available: "deny-start",
								input: [],
							},
						],
					},
				},
			},
		}),
	};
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
	const namespace = "production-shadow";
	return yield* Effect.scoped(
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
					seed: "production-gameplay-seed",
					identityNamespace: namespace,
					preferences: currentPreferences,
				}),
			);
			yield* Effect.addFinalizer(() => Effect.sync(() => rust.free()));
			const rows: {
				op: string;
				recipe: string;
				sequence: number;
				outcome: string;
			}[] = [];
			for (const step of steps) {
				const before = yield* store.read;
				const reference = yield* startLineFx(step).pipe(Effect.result);
				const after = yield* store.read;
				const operation = {
					op: "production.start",
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: step.ownerItemId,
						productionUid: step.productionUid,
					},
				} as const satisfies GameWorkerProtocolSchema.Operation;
				const raw: unknown = JSON.parse(rust.apply_json(JSON.stringify(operation)));
				const observed = RustAppliedSchema.parse(raw);
				assert.deepEqual(
					observed,
					raw,
					"The reply reader changed core JSON instead of verifying it",
				);
				assert.equal(observed.sequence, after.sequence);
				assert.deepEqual(
					observed.state,
					fromRuntimeFn({
						runtime: after.runtime,
					}),
					"Production State diverged",
				);
				const expectedEvents: unknown = JSON.parse(
					JSON.stringify(after === before ? [] : after.events),
				);
				assert.deepEqual(
					observed.events,
					expectedEvents,
					"Ordered Production events diverged",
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
							throw new Error("Unexpected untagged Production failure");
						});
					assert.equal(tag, step.expected);
					assert.equal(observed.outcome.kind, "error");
					if (observed.outcome.kind === "error")
						assert.equal(observed.outcome.error.domainTag, tag);
					assert.equal(after, before, "Rejected TS start published a candidate");
				} else {
					assert.equal(step.expected, "ok");
					assert.equal(observed.outcome.kind, "ok");
					if (observed.outcome.kind === "ok")
						assert.deepEqual(observed.outcome.result, {
							op: operation.op,
							value: {
								jobId: reference.success.id,
								ownerItemId: reference.success.ownerItemId,
								productionUid: reference.success.productionUid,
							},
						});
				}
				rows.push({
					op: operation.op,
					recipe: step.productionUid,
					sequence: after.sequence,
					outcome: observed.outcome.kind,
				});
			}
			const rawCheckpoint: unknown = JSON.parse(rust.checkpoint_json());
			const saved = RustAppliedSchema.pick({
				sequence: true,
				state: true,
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
				"Rust paid State failed TS save hydration",
			);
			let nestedRoot: unknown = {
				type: "time",
				min: 720,
				max: 720,
			};
			for (let index = 0; index < 80; index++) {
				nestedRoot = {
					type: "group",
					uid: "deep-group:" + index,
					title: "Nested",
					operator: "and",
					children: [
						{
							type: "time",
							min: 720,
							max: 720,
						},
						nestedRoot,
					],
				};
			}
			const currentForge = fixture.config.items.forge;
			assert.ok(currentForge?.production);
			const deepConfig = GameConfigSchema.parse({
				...fixture.config,
				items: {
					...fixture.config.items,
					forge: {
						...currentForge,
						conditions: [
							...currentForge.conditions,
							{
								uid: "deep-adapter-probe",
								title: "Deep supported Rules",
								root: nestedRoot,
							},
						],
						production: {
							...currentForge.production,
							lines: [
								...currentForge.production.lines,
								{
									uid: "deep-start",
									title: "Deep admitted Condition",
									ui: "default",
									runtimeMs: 0,
									available: "deep-adapter-probe",
									input: [],
									outcome: {
										type: "sequence",
										outcome: [
											{
												type: "time",
												time: 333,
											},
										],
									},
								},
							],
						},
					},
				},
			});
			const deepConfigTrace = yield* runOutcomeTracesFx([
				{
					name: "deep-json-condition-admission",
					fixture: {
						config: deepConfig,
						state: {
							...saved.state,
							jobs: [],
						},
					},
					operations: [
						startFn("producer", "deep-start"),
						advanceFn(1),
					],
					assertFinal: (state) => {
						assert.equal(
							state.time,
							333,
							"Deep Condition start/completion did not execute",
						);
						assert.equal(state.jobs.length, 0);
					},
				},
			]);
			const current = yield* store.read;
			const deepBootstrapJson = JSON.stringify({
				config: deepConfig,
				checkpoint: saved,
				revisions: Object.fromEntries(
					current.runtime.items.map((item) => [
						item.id,
						item.revision,
					]),
				),
				seed: "deep-probe",
				identityNamespace: "deep-probe",
				preferences: currentPreferences,
			});
			assert.throws(
				() => {
					const unexpected = new WasmEngine(`${deepBootstrapJson} false`);
					unexpected.free();
				},
				(cause: unknown) => {
					const error = RustErrorSchema.safeParse(cause);
					return error.success && error.data.code === "invalid-message";
				},
				"Deep JSON admission must still reject trailing input",
			);
			return {
				operations: rows,
				deepConfigTrace,
				saveRoundtrip: true,
			};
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
});
