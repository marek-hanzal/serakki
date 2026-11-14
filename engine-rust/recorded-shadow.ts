import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { relocateStudioBoardItemFx } from "~/studio-board/fx/relocateStudioBoardItemFx";
import assert from "node:assert/strict";
import { Effect, Result } from "effect";
import { isMatching, match, P } from "ts-pattern";
import { z } from "zod";
import { RustEngine } from "./native-engine";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { startFx } from "~/game-start/fx/startFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { holdItemFx } from "~/item-interaction/fx/holdItemFx";
import { releaseItemHoldFx } from "~/item-interaction/fx/releaseItemHoldFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { cancelItemJobFx } from "~/production-job/fx/cancelItemJobFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { acknowledgeGameEntryFx } from "~/game-runtime/fx/acknowledgeGameEntryFx";
import { markCheatsEnabledFx } from "~/game-cheat/fx/markCheatsEnabledFx";
import { setSpeedUpGameplayFx } from "~/game-cheat/fx/setSpeedUpGameplayFx";
import { setGameTimeFx } from "~/game-cheat/fx/setGameTimeFx";
import { spawnCheatItemFx } from "~/game-cheat/fx/spawnCheatItemFx";
import { removeCheatItemFx } from "~/game-cheat/fx/removeCheatItemFx";
import { resetSpaceFx } from "~/space/fx/resetSpaceFx";
import { InteractionSameItemError } from "~/item-apply-receive/error/InteractionSameItemError";
import { applyReceiveItemsRuntimeFx } from "~/item-apply-receive/fx/applyReceiveItemsRuntimeFx";
import { assertRevisionFx } from "~/item-revision/fx/assertRevisionFx";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { RustRecordedAppliedSchema } from "~/game-worker-shadow/schema/RustRecordedAppliedSchema";
import { RustErrorSchema } from "~/game-worker-shadow/schema/RustErrorSchema";
import type { GameWorkerShadowIntent } from "~/game-worker-shadow/type/GameWorkerShadowIntent";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { OutcomeFixtureSchema } from "./outcomes-shadow";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

type Operation =
	| Extract<
			GameWorkerShadowIntent,
			{
				op:
					| "game.start"
					| "session.preferences"
					| "game.acknowledgeEntry"
					| "cheat.setSpeedUp"
					| "cheat.setWorldTime"
					| "cheat.spawnItem"
					| "cheat.removeItem"
					| "production.start"
					| "production.cancelJob"
					| "simulation.advance"
					| "studio.resetSpace"
					| "studio.relocateItem"
					| "interaction.hold"
					| "interaction.release"
					| "interaction.drop";
			}
	  >
	| {
			readonly op: "internal.applyReceive";
			readonly payload: {
				readonly sourceItemId: string;
				readonly sourceRevision: string;
				readonly targetItemId: string;
				readonly targetRevision: string;
			};
	  };
type Step = {
	readonly errorTag?: string;
	readonly checkFn?: (value: unknown, runtime: RuntimeSchema.Type) => void;
} & (
	| {
			readonly command: Operation;
	  }
	| {
			readonly commandFn: (runtime: RuntimeSchema.Type) => Operation;
	  }
);
interface Trace {
	readonly name: string;
	readonly config: GameConfigSchema.Type;
	readonly initial:
		| {
				readonly kind: "new";
		  }
		| {
				readonly kind: "restore";
				readonly state: StateSchema.Type;
		  };
	readonly steps: readonly Step[];
	readonly bootstrapError?: string;
}

// A retired Item can retain a transient, unsafe Interval ordinal in its terminal fact.
// Core comparison checks that exact generated JSON rather than applying a stricter
// client event reader that the TS operation itself never ran.
const RecordedSchema = RustRecordedAppliedSchema.extend({
	events: z.array(z.unknown()),
});
const readRecordedFn = (json: string) => {
	const source: unknown = JSON.parse(json);
	const parsed = RecordedSchema.parse(source);
	assert.deepEqual(parsed, source, "The output reader changed core JSON instead of verifying it");
	return parsed;
};
const wireFn = (value: unknown): unknown => JSON.parse(JSON.stringify(value));
const identityFn = (runtime: RuntimeSchema.Type) => ({
	revisions: Object.fromEntries(
		runtime.items.map((item) => [
			item.id,
			item.revision,
		]),
	),
	itemHolds: Object.fromEntries(
		runtime.items.flatMap((item) =>
			item.itemHoldId === undefined
				? []
				: [
						[
							item.id,
							item.itemHoldId,
						],
					],
		),
	),
});
const errorDataFn = (error: unknown) => {
	assert.ok(typeof error === "object" && error !== null);
	return wireFn(
		Object.fromEntries(
			Object.entries(error).filter(
				([key]) =>
					![
						"_tag",
						"message",
						"stack",
					].includes(key),
			),
		),
	);
};
const compareErrorFn = (reference: unknown, observed: RustErrorSchema.Type, label: string) => {
	assert.ok(
		isMatching(
			{
				_tag: P.string,
			},
			reference,
		),
	);
	assert.equal(observed.domainTag, reference._tag, `${label}: failure tag`);
	assert.notEqual(
		observed.domainData,
		undefined,
		`${label}: complete failure payload is unported`,
	);
	assert.deepEqual(observed.domainData, errorDataFn(reference), `${label}: failure data`);
};
const itemFn = (runtime: RuntimeSchema.Type, id: string) => {
	const item = runtime.items.find((item) => item.id === id);
	assert.ok(item, `Missing trace Item ${id}`);
	return item;
};
const referenceFn = (runtime: RuntimeSchema.Type, id: string) => {
	const item = itemFn(runtime, id);
	return {
		itemId: item.id,
		itemUid: item.item.uid,
		location: item.location,
	};
};

const referenceOperationFx = Effect.fn("referenceRecordedCoreFx")(function* (
	operation: Operation,
	currentPreferences: GameWorkerProtocolSchema.Open["preferences"],
) {
	return yield* match(operation)
		.with(
			{
				op: "game.start",
			},
			() => startFx(),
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
				}),
		)
		.with(
			{
				op: "game.acknowledgeEntry",
			},
			() => acknowledgeGameEntryFx(),
		)
		.with(
			{
				op: "cheat.setSpeedUp",
			},
			({ payload }) => setSpeedUpGameplayFx(payload),
		)
		.with(
			{
				op: "cheat.setWorldTime",
			},
			({ payload }) => setGameTimeFx(payload.time),
		)
		.with(
			{
				op: "cheat.spawnItem",
			},
			({ payload }) => spawnCheatItemFx(payload),
		)
		.with(
			{
				op: "cheat.removeItem",
			},
			({ payload }) =>
				match(payload)
					.with(
						{
							origin: {
								kind: "board",
							},
						},
						({ item }) =>
							removeCheatItemFx({
								kind: "semantic",
								item,
							}),
					)
					.with(
						{
							origin: {
								kind: "tool",
							},
						},
						({ item }) =>
							removeCheatItemFx({
								kind: "exact",
								item,
							}),
					)
					.exhaustive(),
		)
		.with(
			{
				op: "production.start",
			},
			({ payload }) => startLineFx(payload),
		)
		.with(
			{
				op: "production.cancelJob",
			},
			({ payload }) => cancelItemJobFx(payload),
		)
		.with(
			{
				op: "simulation.advance",
			},
			({ payload }) =>
				advanceRuntimeElapsedFx({
					elapsedMs: payload.steps * 100,
				}),
		)
		.with(
			{
				op: "studio.relocateItem",
			},
			({ payload }) => relocateStudioBoardItemFx(payload),
		)
		.with(
			{
				op: "studio.resetSpace",
			},
			({ payload }) => resetSpaceFx(payload),
		)
		.with(
			{
				op: "interaction.hold",
			},
			({ payload }) => holdItemFx(payload),
		)
		.with(
			{
				op: "interaction.release",
			},
			({ payload }) => releaseItemHoldFx(payload),
		)
		.with(
			{
				op: "interaction.drop",
			},
			({ payload }) => dropItemFx(payload),
		)
		.with(
			{
				op: "internal.applyReceive",
			},
			({ payload: { sourceItemId, sourceRevision, targetItemId, targetRevision } }) => {
				if (sourceItemId === targetItemId)
					return Effect.fail(new InteractionSameItemError());
				return modifyRuntimeFx((runtime) =>
					Effect.gen(function* () {
						const source = yield* readRuntimeItemByIdFx({
							itemId: sourceItemId,
							runtime,
						});
						const target = yield* readRuntimeItemByIdFx({
							itemId: targetItemId,
							runtime,
						});
						yield* assertRevisionFx({
							actualRevision: source.revision,
							entityId: source.id,
							expectedRevision: sourceRevision,
						});
						yield* assertRevisionFx({
							actualRevision: target.revision,
							entityId: target.id,
							expectedRevision: targetRevision,
						});
						return yield* applyReceiveItemsRuntimeFx({
							runtime,
							source,
							target,
						});
					}),
				);
			},
		)
		.exhaustive();
});

/** Original inputs enter each engine once. Every subsequent command uses its own exact
 * identity tape and compares the actual core return, never a Worker receipt or a rebase. */
const runTraceFx = Effect.fn("runRecordedCoreTraceFx")(function* (trace: Trace) {
	const admittedConfig = GameConfigSchema.parse(trace.config);
	const config = prepareGameConfigFn(admittedConfig);
	const currentPreferences = {
		simpleMode: false,
		cheats: false,
	};
	const identities: string[] = [];
	let issued = 0;
	const identityFx = Effect.sync(() => {
		const token = `recorded:${trace.name}:${++issued}`;
		identities.push(token);
		return token;
	});
	const sessionJson = JSON.stringify({
		config: admittedConfig,
		initial: trace.initial,
		seed: `recorded:${trace.name}`,
		identityNamespace: `recorded:${trace.name}`,
		preferences: currentPreferences,
	});
	const restored = yield* (
		trace.initial.kind === "new"
			? Effect.succeed(undefined)
			: fromStateFx({
					state: trace.initial.state,
				}).pipe(Effect.provideService(GameConfigFx, config))
	).pipe(Effect.provideService(RuntimeIdentityFx, identityFx), Effect.result);
	if (Result.isFailure(restored)) {
		assert.ok(trace.bootstrapError, `${trace.name}: unexpected TS initialization refusal`);
		const native = yield* Effect.try(() =>
			RustEngine.fromSessionFn(sessionJson, JSON.stringify(identities)),
		).pipe(Effect.result);
		if (Result.isSuccess(native)) {
			native.success.free();
			assert.fail(`${trace.name}: Rust accepted a refused initialization`);
		}
		const error = RustErrorSchema.parse(native.failure.cause);
		assert.equal(error.domainTag, trace.bootstrapError);
		compareErrorFn(restored.failure, error, trace.name);
		return {
			name: trace.name,
			operations: 0,
			sequence: 0,
			bootstrap: "rejected" as const,
		};
	}
	assert.equal(
		trace.bootstrapError,
		undefined,
		`${trace.name}: TS accepted a refused initialization`,
	);
	return yield* Effect.scoped(
		Effect.gen(function* () {
			const store = yield* CommittedTransitionsFx;
			const initial = yield* store.read;
			const rust = RustEngine.fromSessionFn(sessionJson, JSON.stringify(identities));
			yield* Effect.addFinalizer(() => Effect.sync(() => rust.free()));
			const bootstrap = readRecordedFn(rust.bootstrap_json());
			assert.deepEqual(
				bootstrap.identityReplay,
				{
					status: "matched",
					consumed: identities.length,
					provided: identities.length,
				},
				`${trace.name}: hydration tape`,
			);
			assert.equal(bootstrap.sequence, 0);
			assert.deepEqual(
				bootstrap.state,
				wireFn(
					fromRuntimeFn({
						runtime: initial.runtime,
					}),
				),
				`${trace.name}: independent initial State`,
			);
			assert.deepEqual(
				bootstrap.runtimeIdentity,
				identityFn(initial.runtime),
				`${trace.name}: initial identity metadata`,
			);
			assert.deepEqual(bootstrap.events, []);
			assert.deepEqual(bootstrap.outcome, {
				kind: "ok",
				result: {
					kind: "void",
				},
			});
			for (const [index, step] of trace.steps.entries()) {
				const before = yield* store.read;
				const operation = match(step)
					.with(
						{
							commandFn: P.select(),
						},
						(commandFn) => commandFn(before.runtime),
					)
					.otherwise(({ command }) => command);
				const label = `${trace.name}[${index}] ${operation.op}`;
				const firstToken = identities.length;
				const reference = yield* referenceOperationFx(operation, currentPreferences).pipe(
					Effect.result,
				);
				const after = yield* store.read;
				const tape = identities.slice(firstToken);
				const observed = readRecordedFn(
					rust.apply_recorded_json(JSON.stringify(operation), JSON.stringify(tape)),
				);
				assert.deepEqual(
					observed.identityReplay,
					{
						status: "matched",
						consumed: tape.length,
						provided: tape.length,
					},
					`${label}: complete identity tape`,
				);
				assert.equal(observed.sequence, after.sequence, `${label}: sequence`);
				assert.deepEqual(
					observed.state,
					wireFn(
						fromRuntimeFn({
							runtime: after.runtime,
						}),
					),
					`${label}: State`,
				);
				assert.deepEqual(
					observed.events,
					wireFn(after === before ? [] : after.events),
					`${label}: complete ordered facts`,
				);
				assert.deepEqual(
					observed.runtimeIdentity,
					identityFn(after.runtime),
					`${label}: live revisions and holds`,
				);
				Result.match(reference, {
					onFailure: (error) => {
						assert.equal(after, before, `${label}: refused TS candidate published`);
						assert.ok(step.errorTag, `${label}: unexpected failure`);
						assert.equal(observed.outcome.kind, "error", label);
						if (observed.outcome.kind === "error") {
							assert.equal(observed.outcome.error.domainTag, step.errorTag, label);
							compareErrorFn(error, observed.outcome.error, label);
						}
					},
					onSuccess: (value) => {
						assert.equal(
							step.errorTag,
							undefined,
							`${label}: expected refusal did not happen`,
						);
						assert.deepEqual(
							observed.outcome,
							wireFn({
								kind: "ok",
								result:
									value === undefined
										? {
												kind: "void",
											}
										: {
												kind: "value",
												value,
											},
							}),
							`${label}: exact core result`,
						);
						step.checkFn?.(value, after.runtime);
					},
				});
			}
			const final = yield* store.read;
			return {
				name: trace.name,
				operations: trace.steps.length,
				sequence: final.sequence,
				bootstrap: "matched" as const,
			};
		}).pipe(
			Effect.provide(
				GameRuntimeLayerFx({
					config,
					cheatsEnabledFx: Effect.sync(() => currentPreferences.cheats),
					...(restored.success === undefined
						? {}
						: {
								initialRuntime: restored.success,
							}),
				}),
			),
			Effect.provideService(RuntimeIdentityFx, identityFx),
		),
	);
});

export const runRecordedShadowFx = Effect.fn("runRecordedShadowFx")(function* (
	input: unknown,
	movementInput: unknown,
) {
	const fixture = OutcomeFixtureSchema.parse(input);
	const movement = OutcomeFixtureSchema.parse(movementInput);
	const home = fixture.state.currentSpace;
	const tool = {
		kind: "tool",
	} as const;
	const startFn = (productionUid: string): Operation => ({
		op: "production.start",
		payload: {
			origin: tool,
			ownerItemId: "owner",
			productionUid,
		},
	});
	const advance: Operation = {
		op: "simulation.advance",
		payload: {
			steps: 1,
		},
	};
	const holdFn = (runtime: RuntimeSchema.Type): Operation => ({
		op: "interaction.hold",
		payload: referenceFn(runtime, "owner"),
	});
	let firstHold:
		| {
				itemId: string;
				holdId: string;
		  }
		| undefined;
	const traces: Trace[] = [
		{
			name: "restored-paid-work-holds-and-raw-results",
			config: fixture.config,
			initial: {
				kind: "restore",
				state: fixture.state,
			},
			steps: [
				{
					command: {
						op: "game.acknowledgeEntry",
						payload: {},
					},
					checkFn: (value) => assert.equal(value, true),
				},
				{
					command: {
						op: "game.acknowledgeEntry",
						payload: {},
					},
					checkFn: (value) => assert.equal(value, false),
				},
				{
					command: startFn("none"),
				},
				{
					command: startFn("instant"),
					errorTag: "JobOwnerBusyError",
				},
				{
					commandFn: (runtime) => {
						const job = runtime.jobs.find((job) => job.ownerItemId === "owner");
						assert.ok(job);
						return {
							op: "production.cancelJob",
							payload: {
								origin: tool,
								ownerItemId: "owner",
								jobId: job.id,
							},
						};
					},
					checkFn: (value) => assert.equal(value, true),
				},
				{
					command: {
						op: "production.cancelJob",
						payload: {
							origin: tool,
							ownerItemId: "owner",
							jobId: "missing",
						},
					},
					checkFn: (value) => assert.equal(value, false),
				},
				{
					command: startFn("instant"),
				},
				{
					command: advance,
					checkFn: (value) => assert.equal(value, undefined),
				},
				{
					commandFn: holdFn,
					checkFn: (value) => {
						assert.ok(
							isMatching(
								{
									itemId: P.string,
									holdId: P.string,
								},
								value,
							),
						);
						firstHold = {
							itemId: value.itemId,
							holdId: value.holdId,
						};
					},
				},
				{
					commandFn: holdFn,
					checkFn: (value) => assert.equal(value, null),
				},
				{
					command: startFn("none"),
					errorTag: "ItemHeldError",
				},
				{
					commandFn: (runtime) => {
						const source = referenceFn(runtime, "owner");
						const holdId = itemFn(runtime, "owner").itemHoldId;
						assert.ok(holdId);
						return {
							op: "interaction.drop",
							payload: {
								kind: "semantic",
								source,
								itemHoldId: holdId,
								target: {
									kind: "slot",
									location: source.location,
									occupant: {
										itemId: source.itemId,
										itemUid: source.itemUid,
									},
								},
							},
						};
					},
					checkFn: (_value, runtime) =>
						assert.equal(itemFn(runtime, "owner").itemHoldId, undefined),
				},
				{
					commandFn: () => {
						assert.ok(firstHold);
						return {
							op: "interaction.release",
							payload: firstHold,
						};
					},
					checkFn: (value) => assert.equal(value, undefined),
				},
				{
					commandFn: holdFn,
				},
				{
					commandFn: () => {
						assert.ok(firstHold);
						return {
							op: "interaction.release",
							payload: firstHold,
						};
					},
					checkFn: (_value, runtime) => assert.ok(itemFn(runtime, "owner").itemHoldId),
				},
				{
					commandFn: (runtime) => {
						const holdId = itemFn(runtime, "owner").itemHoldId;
						assert.ok(holdId);
						return {
							op: "interaction.drop",
							payload: {
								kind: "semantic",
								source: referenceFn(runtime, "owner"),
								itemHoldId: holdId,
								target: {
									kind: "slot",
									location: {
										space: home,
										position: {
											x: 3,
											y: 0,
										},
									},
									occupant: null,
								},
							},
						};
					},
				},
				{
					command: startFn("none"),
				},
				{
					commandFn: (runtime) => {
						const target = referenceFn(runtime, "sweeper");
						return {
							op: "interaction.drop",
							payload: {
								kind: "semantic",
								source: referenceFn(runtime, "owner"),
								target: {
									kind: "slot",
									location: target.location,
									occupant: {
										itemId: target.itemId,
										itemUid: target.itemUid,
									},
								},
							},
						};
					},
					checkFn: (_value, runtime) => assert.equal(runtime.jobs.length, 1),
				},
				{
					command: {
						op: "session.preferences",
						payload: {
							simpleMode: false,
							cheats: true,
						},
					},
				},
				{
					command: {
						op: "cheat.setSpeedUp",
						payload: {
							enabled: true,
						},
					},
				},
				{
					command: {
						op: "cheat.setWorldTime",
						payload: {
							time: 720.0000000000001,
						},
					},
				},
				{
					command: {
						op: "cheat.spawnItem",
						payload: {
							itemUid: "bar",
							origin: {
								space: home,
								position: {
									x: 0,
									y: 0,
								},
							},
						},
					},
				},
				{
					commandFn: (runtime) => {
						const item = itemFn(runtime, "owner");
						return {
							op: "cheat.removeItem",
							payload: {
								origin: tool,
								item: {
									itemId: item.id,
									revision: item.revision,
								},
							},
						};
					},
					checkFn: (_value, runtime) => {
						assert.equal(
							runtime.items.some(({ id }) => id === "owner"),
							false,
						);
						assert.equal(runtime.jobs.length, 0);
					},
				},
			],
		},
	];

	const relocation = structuredClone(movement);
	const relocationHome = relocation.state.currentSpace;
	const relocationRemote = readSpaceInstanceIdFn({
		spaceUid: "remote",
	});
	const firstRoom = readSpaceInstanceIdFn({
		spaceUid: "room",
		ownerItemId: "carrier",
	});
	const nestedRoom = readSpaceInstanceIdFn({
		spaceUid: "room",
		ownerItemId: "inner",
	});
	const remoteDefinition = relocation.config.spaces.find(({ uid }) => uid === "remote");
	assert.ok(remoteDefinition);
	remoteDefinition.mask = [
		{
			x: 4,
			y: 0,
		},
	];
	const relocateFn = (itemId: string, space: string, x = 0, y = 0): Operation => ({
		op: "studio.relocateItem",
		payload: {
			itemId,
			location: {
				space,
				position: {
					x,
					y,
				},
			},
		},
	});
	traces.push({
		name: "exact-studio-relocation-keeps-paid-work-and-inventory-trees",
		config: relocation.config,
		initial: {
			kind: "restore",
			state: relocation.state,
		},
		steps: [
			{
				command: relocateFn("carrier", relocationRemote, 1),
			},
			{
				command: advance,
			},
			{
				command: relocateFn("descendant", firstRoom, 1),
			},
			{
				command: relocateFn("descendant", nestedRoom, 1, 1),
			},
			{
				command: relocateFn("carrier", relocationRemote),
				errorTag: "PlacementUnavailableError",
			},
			{
				command: relocateFn("carrier", "missing-space"),
				errorTag: "SpaceNotFoundError",
			},
			{
				command: relocateFn("carrier", relocationRemote, 4),
				errorTag: "PlacementUnavailableError",
			},
			{
				command: relocateFn("carrier", firstRoom, 1),
				errorTag: "PlacementUnavailableError",
			},
			{
				command: relocateFn("carrier", nestedRoom, 2, 2),
				errorTag: "PlacementUnavailableError",
			},
			{
				command: relocateFn("missing-item", relocationRemote, 2),
				errorTag: "ItemNotFoundError",
			},
			{
				command: relocateFn("carrier", relocationHome, 3),
			},
			{
				command: advance,
			},
		],
	});
	const fresh = structuredClone(fixture.config);
	const room = fresh.spaces.find((space) => space.uid === "home");
	assert.ok(room);
	room.board = [
		{
			itemUid: "forge",
			x: 0,
			y: 0,
		},
		{
			itemUid: "stock",
			x: 2,
			y: 0,
		},
	];
	traces.push({
		name: "fresh-empty-start-and-settings",
		config: fresh,
		initial: {
			kind: "new",
		},
		steps: [
			{
				command: {
					op: "game.start",
					payload: {},
				},
			},
			{
				command: {
					op: "session.preferences",
					payload: {
						simpleMode: true,
						cheats: false,
					},
				},
			},
			{
				command: {
					op: "game.start",
					payload: {},
				},
				errorTag: "RuntimeNotEmptyError",
			},
			{
				command: {
					op: "cheat.setWorldTime",
					payload: {
						time: 900,
					},
				},
				errorTag: "CheatModeDisabledError",
			},
			{
				command: {
					op: "studio.resetSpace",
					payload: {
						space: home,
						spaceUid: "missing",
					},
				},
				errorTag: "SpaceNotFoundError",
			},
			{
				command: {
					op: "studio.resetSpace",
					payload: {
						space: "orphan",
						spaceUid: "home",
					},
				},
				errorTag: "SpaceNotFoundError",
			},
			{
				command: {
					op: "studio.resetSpace",
					payload: {
						space: home,
						spaceUid: "home",
					},
				},
			},
		],
	});
	const invalid = structuredClone(fixture.state);
	const invalidSavedOwner = invalid.items.find((item) => item.id === "owner");
	assert.ok(invalidSavedOwner);
	invalidSavedOwner.counters = {
		foreign: {
			value: 1,
			min: 0,
			max: 10,
		},
	};
	traces.push({
		name: "invalid-saved-receipt",
		config: fixture.config,
		initial: {
			kind: "restore",
			state: invalid,
		},
		steps: [],
		bootstrapError: "RuntimeInvalidError",
	});
	const noisy = structuredClone(fixture.state);
	const noisyConfig = structuredClone(fixture.config);
	const numericDefinition = noisyConfig.items.forge;
	assert.ok(numericDefinition?.production);
	numericDefinition.conditions ??= [];
	numericDefinition.conditions.push({
		uid: "canonical-value",
		title: "Canonical value",
		root: {
			type: "counter",
			counterUid: "charge",
			min: 5.123456789,
			max: 5.123456789,
			minInclusive: true,
			maxInclusive: true,
			not: false,
		},
	});
	numericDefinition.production.lines.push(
		{
			outcome: {
				type: "sequence",
				outcome: [],
			},
			uid: "canonical-gate",
			title: "Canonical gate",
			runtimeMs: 0,
			ui: "default",
			input: [],
			available: "canonical-value",
		},
		{
			uid: "normalize",
			title: "Normalize",
			runtimeMs: 0,
			ui: "default",
			input: [],
			outcome: {
				type: "sequence",
				outcome: [
					{
						type: "counter",
						counterUid: "charge",
						delta: 0,
					},
				],
			},
		},
	);
	const owner = noisy.items.find((item) => item.id === "owner");
	assert.ok(owner?.counters?.charge);
	owner.counters.charge.value = 5.123456789;
	noisy.time = 1439.9999999999998;
	let normalizedRevision: string | undefined;
	traces.push({
		name: "fractional-input-normalizes-before-conditions-and-zero-delta",
		config: noisyConfig,
		initial: {
			kind: "restore",
			state: noisy,
		},
		steps: [
			{
				command: startFn("canonical-gate"),
				checkFn: (_value, runtime) => {
					const item = itemFn(runtime, "owner");
					assert.equal(item.counters?.charge?.value, 5.12);
					assert.equal(runtime.time, 0);
					normalizedRevision = item.revision;
				},
			},
			{
				command: advance,
			},
			{
				command: startFn("normalize"),
			},
			{
				command: advance,
				checkFn: (_value, runtime) => {
					const item = itemFn(runtime, "owner");
					assert.equal(item.counters?.charge?.value, 5.12);
					assert.equal(item.revision, normalizedRevision);
					assert.equal(runtime.time, 0.075);
				},
			},
		],
	});
	const invalidOutcome = structuredClone(fixture.config);
	const invalidOwner = invalidOutcome.items.forge;
	assert.ok(invalidOwner?.production);
	invalidOwner.production.lines.push({
		uid: "invalid-playlist",
		title: "Invalid playlist",
		runtimeMs: 0,
		ui: "default",
		input: [],
		outcome: {
			type: "sequence",
			outcome: [
				{
					type: "counter",
					counterUid: "charge",
					delta: 0.1,
				},
				{
					type: "playlist",
					playlistUid: "missing",
				},
			],
		},
	});
	traces.push({
		name: "late-commit-rejection-keeps-paid-predecessor",
		config: invalidOutcome,
		initial: {
			kind: "restore",
			state: fixture.state,
		},
		steps: [
			{
				command: startFn("invalid-playlist"),
			},
			{
				command: advance,
				errorTag: "RuntimeInvalidError",
			},
			{
				command: {
					op: "game.acknowledgeEntry",
					payload: {},
				},
				checkFn: (value, runtime) => {
					assert.equal(value, true);
					assert.equal(runtime.entrySeen, true);
					assert.equal(runtime.jobs.length, 1);
					assert.equal(runtime.jobs[0]?.remainingMs, 0);
					assert.equal(itemFn(runtime, "owner").counters?.charge?.value, 5);
					assert.equal(runtime.time, fixture.state.time);
				},
			},
		],
	});
	for (const removeSelf of [
		true,
		false,
	]) {
		const interval = structuredClone(fixture);
		const definition = interval.config.items.forge;
		assert.ok(definition);
		definition.conditions ??= [];
		definition.conditions.push({
			uid: "retire",
			title: "Retire",
			root: {
				type: "counter",
				counterUid: "charge",
				min: 2,
				minInclusive: true,
				maxInclusive: true,
				not: false,
			},
		});
		definition.interval = [
			{
				uid: "edge",
				intervalMs: 100,
				type: "sequence",
				outcome: [
					{
						type: "counter",
						counterUid: "charge",
						delta: 1,
					},
					...(removeSelf
						? [
								{
									type: "remove" as const,
									available: "retire",
								},
							]
						: []),
				],
			},
		];
		const clock = interval.state.items.find((item) => item.id === "owner");
		assert.ok(clock?.counters?.charge);
		clock.counters.charge.value = 0;
		clock.schedule = {
			edge: {
				remainingMs: 100,
				pulseSequence: Number.MAX_SAFE_INTEGER,
			},
		};
		traces.push({
			name: removeSelf
				? "transient-unsafe-ordinal-retires-with-terminal-facts"
				: "surviving-unsafe-ordinal-rejects-final-commit",
			config: interval.config,
			initial: {
				kind: "restore",
				state: interval.state,
			},
			steps: [
				{
					command: {
						op: "simulation.advance",
						payload: {
							steps: 3,
						},
					},
					...(removeSelf
						? {
								checkFn: (_value: unknown, runtime: RuntimeSchema.Type) =>
									assert.ok(runtime.items.every((item) => item.id !== "owner")),
							}
						: {
								errorTag: "RuntimeInvalidError",
							}),
				},
				{
					command: {
						op: "game.acknowledgeEntry",
						payload: {},
					},
					checkFn: (value, runtime) => {
						assert.equal(value, true);
						assert.equal(runtime.entrySeen, true);
					},
				},
			],
		});
	}
	const heldClock = structuredClone(fixture);
	const heldDefinition = heldClock.config.items.forge;
	assert.ok(heldDefinition);
	heldDefinition.interval = [
		{
			uid: "held-pulse",
			intervalMs: 100,
			type: "sequence",
			outcome: [
				{
					type: "counter",
					counterUid: "charge",
					delta: 1,
				},
			],
		},
	];
	const heldOwner = heldClock.state.items.find(({ id }) => id === "owner");
	assert.ok(heldOwner?.counters?.charge);
	heldOwner.counters.charge.value = 0;
	heldOwner.schedule = {
		"held-pulse": {
			remainingMs: 100,
			pulseSequence: 0,
		},
	};
	heldClock.state.jobs = [];
	traces.push({
		name: "held-identity-clocks-and-paid-completion",
		config: heldClock.config,
		initial: {
			kind: "restore",
			state: heldClock.state,
		},
		steps: [
			{
				command: startFn("none"),
			},
			{
				commandFn: holdFn,
			},
			{
				command: advance,
				checkFn: (_value, runtime) => {
					assert.equal(itemFn(runtime, "owner").counters?.charge?.value, 0);
					assert.equal(
						itemFn(runtime, "owner").schedule?.["held-pulse"]?.pulseSequence,
						1,
					);
					assert.equal(runtime.jobs.length, 1);
				},
			},
			{
				commandFn: (runtime) => ({
					op: "interaction.release",
					payload: {
						itemId: "owner",
						holdId: itemFn(runtime, "owner").itemHoldId ?? "missing",
					},
				}),
			},
			{
				command: advance,
				checkFn: (_value, runtime) => {
					assert.equal(itemFn(runtime, "owner").counters?.charge?.value, 1);
					assert.equal(runtime.jobs.length, 0);
				},
			},
		],
	});
	const moved = movement.state.items.find((item) => item.id === "mover");
	assert.ok(moved);
	traces.push({
		name: "selected-blocked-interaction-and-cleanup",
		config: movement.config,
		initial: {
			kind: "restore",
			state: movement.state,
		},
		steps: [
			{
				commandFn: (runtime) => ({
					op: "interaction.hold",
					payload: referenceFn(runtime, "mover"),
				}),
			},
			{
				commandFn: (runtime) => {
					const source = referenceFn(runtime, "mover");
					const target = referenceFn(runtime, "goal");
					const holdId = itemFn(runtime, "mover").itemHoldId;
					assert.ok(holdId);
					return {
						op: "interaction.drop",
						payload: {
							kind: "semantic",
							source,
							itemHoldId: holdId,
							target: {
								kind: "slot",
								location: target.location,
								occupant: {
									itemId: target.itemId,
									itemUid: target.itemUid,
								},
							},
						},
					};
				},
				checkFn: (value, runtime) => {
					assert.ok(
						isMatching(
							{
								kind: "reject",
							},
							value,
						),
					);
					assert.equal(itemFn(runtime, "mover").itemHoldId, undefined);
				},
			},
			{
				commandFn: () => {
					const holdId = "retired-hold";
					return {
						op: "interaction.release",
						payload: {
							itemId: "mover",
							holdId,
						},
					};
				},
			},
		],
	});
	const successful = structuredClone(movement);
	const allowed = successful.state.items.find((item) => item.id === "mover");
	assert.ok(allowed?.counters?.gate);
	allowed.counters.gate.value = 1;
	successful.state.jobs.push({
		id: "mover-job",
		ownerItemId: "mover",
		productionUid: "mover-idle",
		durationMs: 1000,
		remainingMs: 600,
	});
	const relocating = successful.config.items.mover?.interactions?.[0]?.dragged;
	assert.ok(relocating?.type === "sequence");
	relocating.outcome.push({
		type: "item",
		subject: "self",
		placement: "drop",
	});
	const receive = structuredClone(movement);
	const receiver = receive.config.items.contact?.interactions?.[0];
	assert.ok(receiver);
	receiver.dragged = {
		type: "sequence",
		outcome: [
			{
				type: "remove",
			},
		],
	};
	for (const [name, world, sourceId] of [
		[
			"held-apply-keeps-exact-moved-actor-and-paid-work",
			successful,
			"mover",
		],
		[
			"held-receive-retires-busy-source-and-owned-inventories",
			receive,
			"carrier",
		],
	] as const) {
		traces.push({
			name,
			config: world.config,
			initial: {
				kind: "restore",
				state: world.state,
			},
			steps: [
				{
					commandFn: (runtime) => ({
						op: "interaction.hold",
						payload: referenceFn(runtime, sourceId),
					}),
				},
				{
					commandFn: (runtime) => {
						const source = referenceFn(runtime, sourceId);
						const target = referenceFn(runtime, "goal");
						const holdId = itemFn(runtime, sourceId).itemHoldId;
						assert.ok(holdId);
						return {
							op: "interaction.drop",
							payload: {
								kind: "semantic",
								source,
								itemHoldId: holdId,
								target: {
									kind: "slot",
									location: target.location,
									occupant: {
										itemId: target.itemId,
										itemUid: target.itemUid,
									},
								},
							},
						};
					},
					checkFn: (value, runtime) => {
						assert.ok(
							isMatching(
								{
									kind: "interaction",
									source: {
										current: P.any,
									},
									target: {
										current: P.any,
									},
								},
								value,
							),
						);
						if (sourceId === "carrier") {
							assert.equal(value.source.current, null);
							assert.ok(
								runtime.items.every(
									(item) =>
										![
											"carrier",
											"inner",
											"descendant",
										].includes(item.id),
								),
							);
							assert.equal(runtime.jobs.length, 0);
						} else {
							assert.deepEqual(runtime.jobs, successful.state.jobs);
							assert.notDeepEqual(itemFn(runtime, sourceId).location, moved.location);
						}
					},
				},
				...(sourceId === "mover"
					? [
							{
								commandFn: (runtime: RuntimeSchema.Type): Operation => ({
									op: "internal.applyReceive",
									payload: {
										sourceItemId: sourceId,
										sourceRevision: itemFn(runtime, sourceId).revision,
										targetItemId: "goal",
										targetRevision: itemFn(runtime, "goal").revision,
									},
								}),
								checkFn: (value: unknown) =>
									assert.ok(
										isMatching(
											{
												event: {
													type: "item:interacted",
													interactionUid: "first",
												},
												sourceBefore: {
													id: sourceId,
												},
												targetBefore: {
													id: "goal",
												},
												sourceAfter: {
													id: sourceId,
												},
												targetAfter: {
													id: "goal",
												},
											},
											value,
										),
									),
							},
						]
					: []),
			],
		});
	}
	// A blocked drag hides its Condition error. The direct internal core call must compare
	// the actual authored witness instead, including silent blockers and negated hints.
	for (const scenario of [
		{
			name: "author-first-relevant-hint",
			on: "apply",
			gate: "dragged",
			condition: ConditionSchema.parse({
				uid: "explanation",
				title: "Explanation",
				root: {
					type: "group",
					uid: "outer",
					title: "Outer",
					operator: "and",
					children: [
						{
							type: "time",
							min: 0,
							max: 0,
						},
						{
							type: "group",
							uid: "alternatives",
							title: "Alternatives",
							operator: "or",
							children: [
								{
									type: "time",
									min: 1,
									max: 1,
								},
								{
									type: "time",
									min: 2,
									max: 2,
									hint: "First relevant alternative.",
								},
								{
									type: "time",
									min: 3,
									max: 3,
									hint: "Later alternative.",
								},
							],
						},
					],
				},
			}),
		},
		{
			name: "target-negated-hint",
			on: "apply",
			gate: "target",
			condition: ConditionSchema.parse({
				uid: "explanation",
				title: "Explanation",
				root: {
					type: "group",
					uid: "negated",
					title: "Negated",
					operator: "or",
					not: true,
					children: [
						{
							type: "time",
							min: 720,
							max: 720,
						},
						{
							type: "time",
							min: 0,
							max: 0,
							hint: "Passing negated Rule is irrelevant.",
						},
						{
							type: "time",
							min: 720,
							max: 720,
							hint: "Negated target blocks.",
						},
					],
				},
			}),
		},
		{
			name: "dragged-primitive-without-hint",
			on: "receive",
			gate: "dragged",
			condition: ConditionSchema.parse({
				uid: "explanation",
				title: "Explanation",
				root: {
					type: "time",
					min: 0,
					max: 0,
				},
			}),
		},
	] as const) {
		const world = structuredClone(movement);
		const source = world.config.items.mover;
		const target = world.config.items.contact;
		assert.ok(source && target);
		const owner = scenario.on === "apply" ? source : target;
		owner.conditions.push(scenario.condition);
		delete source.interactions;
		owner.interactions = [
			{
				uid: "explained",
				on: scenario.on,
				selector: {
					type: "item",
					itemUid: scenario.on === "apply" ? "contact" : "mover",
				},
				dragged: {
					type: "sequence",
					outcome: [
						{
							type: "time",
							time: 900,
						},
					],
					...(scenario.gate === "dragged"
						? {
								available: "explanation",
							}
						: {}),
				},
				receiver: {
					type: "sequence",
					outcome: [
						{
							type: "time",
							time: 1000,
						},
					],
					...(scenario.gate === "target"
						? {
								available: "explanation",
							}
						: {}),
				},
			},
		];
		traces.push({
			name: `interaction-unavailable-${scenario.name}`,
			config: world.config,
			initial: {
				kind: "restore",
				state: world.state,
			},
			steps: [
				{
					commandFn: (runtime) => ({
						op: "internal.applyReceive",
						payload: {
							sourceItemId: "mover",
							sourceRevision: itemFn(runtime, "mover").revision,
							targetItemId: "goal",
							targetRevision: itemFn(runtime, "goal").revision,
						},
					}),
					errorTag: "InteractionUnavailableError",
				},
				{
					command: {
						op: "game.acknowledgeEntry",
						payload: {},
					},
					checkFn: (value, runtime) => {
						assert.equal(value, true);
						assert.equal(runtime.entrySeen, true);
					},
				},
			],
		});
	}
	// Drag rejection hides block details. Direct core calls must retain the exact
	// authored error payload and roll back the cursor/revisions as well as the world.
	const blockedOutcomes: readonly {
		name: string;
		sourceId: string;
		outcome: Exclude<
			OutcomeSchema.Type,
			{
				type: "move";
			}
		>;
		errorTag: string;
	}[] = [
		{
			name: "busy-order",
			sourceId: "carrier",
			outcome: {
				type: "order",
				target: {
					type: "self",
				},
				productionUid: "carrier-idle",
			},
			errorTag: "OrderUnavailableError",
		},
		{
			name: "spawn-capacity",
			sourceId: "mover",
			outcome: {
				type: "item",
				subject: "item",
				itemUid: "contact",
				placement: "drop",
				quantity: {
					min: 64,
					max: 64,
				},
			},
			errorTag: "PlacementUnavailableError",
		},
		{
			name: "self-drop-full",
			sourceId: "mover",
			outcome: {
				type: "item",
				subject: "self",
				placement: "drop",
				destination: "previous",
			},
			errorTag: "DropDestinationUnavailableError",
		},
	];
	for (const scenario of blockedOutcomes) {
		const world = structuredClone(movement);
		const source = world.config.items[scenario.sourceId];
		assert.ok(source);
		source.interactions = [
			{
				uid: "blocked",
				on: "apply",
				selector: {
					type: "item",
					itemUid: "contact",
				},
				dragged: {
					type: "sequence",
					outcome: [
						scenario.outcome,
					],
				},
			},
		];
		if (scenario.name === "self-drop-full") {
			const room = world.config.spaces.find(({ uid }) => uid === "room");
			const occupant = world.state.items.find(({ id }) => id === "descendant");
			assert.ok(room && occupant);
			room.width = room.height = 1;
			occupant.location.position = {
				x: 0,
				y: 0,
			};
		}
		traces.push({
			name: `interaction-block-wire-${scenario.name}`,
			config: world.config,
			initial: {
				kind: "restore",
				state: world.state,
			},
			steps: [
				{
					commandFn: (runtime) => ({
						op: "internal.applyReceive",
						payload: {
							sourceItemId: scenario.sourceId,
							sourceRevision: itemFn(runtime, scenario.sourceId).revision,
							targetItemId: "goal",
							targetRevision: itemFn(runtime, "goal").revision,
						},
					}),
					errorTag: scenario.errorTag,
				},
				{
					command: {
						op: "game.acknowledgeEntry",
						payload: {},
					},
				},
			],
		});
	}
	for (const scenario of [
		{
			name: "same-item",
			targetId: "mover",
			errorTag: "InteractionSameItemError",
		},
		{
			name: "missing-rule",
			targetId: "goal",
			errorTag: "InteractionRuleNotFoundError",
		},
		{
			name: "cross-space",
			targetId: "remote-goal",
			errorTag: undefined,
		},
	] as const) {
		const world = structuredClone(movement);
		const source = world.config.items.mover;
		const target = world.config.items.contact;
		const sourceState = world.state.items.find(({ id }) => id === "mover");
		assert.ok(source && target && sourceState?.counters?.gate);
		sourceState.counters.gate.value = 1;
		if (scenario.name === "missing-rule") {
			delete source.interactions;
			delete target.interactions;
		}
		traces.push({
			name: `direct-interaction-admission-${scenario.name}`,
			config: world.config,
			initial: {
				kind: "restore",
				state: world.state,
			},
			steps: [
				{
					commandFn: (runtime) => ({
						op: "internal.applyReceive",
						payload: {
							sourceItemId: "mover",
							sourceRevision: itemFn(runtime, "mover").revision,
							targetItemId: scenario.targetId,
							targetRevision: itemFn(runtime, scenario.targetId).revision,
						},
					}),
					...(scenario.errorTag === undefined
						? {}
						: {
								errorTag: scenario.errorTag,
							}),
				},
				...(scenario.name === "same-item"
					? ([
							{
								command: {
									op: "internal.applyReceive",
									payload: {
										sourceItemId: "mover",
										sourceRevision: "stale",
										targetItemId: "mover",
										targetRevision: "stale",
									},
								},
								errorTag: "InteractionSameItemError",
							},
							{
								command: {
									op: "internal.applyReceive",
									payload: {
										sourceItemId: "absent",
										sourceRevision: "stale",
										targetItemId: "absent",
										targetRevision: "stale",
									},
								},
								errorTag: "InteractionSameItemError",
							},
						] satisfies Step[])
					: []),
				...(scenario.name === "missing-rule"
					? (
							[
								"source",
								"target",
							] as const
						).map(
							(stale): Step => ({
								commandFn: (runtime) => ({
									op: "internal.applyReceive",
									payload: {
										sourceItemId: "mover",
										sourceRevision:
											stale === "source"
												? "stale"
												: itemFn(runtime, "mover").revision,
										targetItemId: "goal",
										targetRevision:
											stale === "target"
												? "stale"
												: itemFn(runtime, "goal").revision,
									},
								}),
								errorTag: "RevisionConflictError",
							}),
						)
					: []),
				{
					command: {
						op: "game.acknowledgeEntry",
						payload: {},
					},
				},
			],
		});
	}
	// Raw saved endpoints cross independent Rust admission without TS normalization first.
	// Invalid cases supply the same empty identity tape as TS shape rejection, so identity
	// exhaustion cannot masquerade as validation of null or intrinsically invalid bounds.
	const counterBoundAdmission = [];
	for (const [name, counter, accepted] of [
		[
			"bounded",
			{
				value: 4,
				min: 0,
				max: 10,
			},
			true,
		],
		[
			"omitted-min",
			{
				value: 4,
				max: 10,
			},
			true,
		],
		[
			"omitted-max",
			{
				value: 4,
				min: 0,
			},
			true,
		],
		[
			"null-min",
			{
				value: 4,
				min: null,
				max: 10,
			},
			false,
		],
		[
			"null-max",
			{
				value: 4,
				min: 0,
				max: null,
			},
			false,
		],
		[
			"missing-bounds",
			{
				value: 4,
			},
			false,
		],
		[
			"inverted-bounds",
			{
				value: 4,
				min: 10,
				max: 0,
			},
			false,
		],
		[
			"outside-bounds",
			{
				value: -1,
				min: 0,
				max: 5,
			},
			false,
		],
		[
			"normalized-intrinsics",
			{
				value: 4.001,
				min: 4.004,
				max: 4.003,
			},
			true,
		],
	] as const) {
		const state = {
			...fixture.state,
			items: fixture.state.items.map((item) =>
				item.id === "owner"
					? {
							...item,
							counters: {
								charge: counter,
							},
						}
					: item,
			),
		};
		const admitted = StateSchema.safeParse(state);
		assert.equal(admitted.success, accepted, `${name}: TS saved bounds`);
		const source = JSON.stringify({
			config: fixture.config,
			initial: {
				kind: "restore",
				state,
			},
			seed: name,
			identityNamespace: name,
			preferences: {
				simpleMode: false,
				cheats: false,
			},
		});
		if (accepted) {
			assert.ok(admitted.success);
			const rust = RustEngine.fromSessionFn(
				source,
				JSON.stringify(state.items.map((_, index) => `${name}:${index}`)),
			);
			try {
				const receipt = readRecordedFn(rust.bootstrap_json());
				assert.deepEqual(
					receipt.state.items.find(({ id }) => id === "owner")?.counters?.charge,
					admitted.data.items.find(({ id }) => id === "owner")?.counters?.charge,
				);
			} finally {
				rust.free();
			}
		} else {
			assert.throws(
				() => RustEngine.fromSessionFn(source, "[]"),
				(cause: unknown) => {
					const error = RustErrorSchema.parse(cause);
					assert.equal(error.code, "invalid-runtime");
					assert.notEqual(error.domainTag, "IdentityReplayError");
					return true;
				},
			);
		}
		counterBoundAdmission.push({
			name,
			accepted,
		});
	}
	const counterMapAdmission = [];
	for (const [name, accepted] of [
		[
			"omitted-counters",
			true,
		],
		[
			"null-counters",
			false,
		],
	] as const) {
		const state = {
			...fixture.state,
			items: fixture.state.items.map((item) => {
				if (item.id !== "owner") return item;
				const withoutCounters = {
					...item,
				};
				delete withoutCounters.counters;
				return accepted
					? withoutCounters
					: {
							...withoutCounters,
							counters: null,
						};
			}),
		};
		assert.equal(StateSchema.safeParse(state).success, accepted, `${name}: TS saved map`);
		const source = JSON.stringify({
			config: fixture.config,
			initial: {
				kind: "restore",
				state,
			},
			seed: name,
			identityNamespace: name,
			preferences: {
				simpleMode: false,
				cheats: false,
			},
		});
		if (accepted) {
			const rust = RustEngine.fromSessionFn(
				source,
				JSON.stringify(state.items.map((_, index) => `${name}:${index}`)),
			);
			try {
				assert.equal(
					readRecordedFn(rust.bootstrap_json()).state.items.find(
						({ id }) => id === "owner",
					)?.counters,
					undefined,
				);
			} finally {
				rust.free();
			}
		} else {
			assert.throws(
				() => RustEngine.fromSessionFn(source, "[]"),
				(cause: unknown) => {
					const error = RustErrorSchema.parse(cause);
					assert.equal(error.code, "invalid-runtime");
					assert.notEqual(error.domainTag, "IdentityReplayError");
					return true;
				},
			);
		}
		counterMapAdmission.push({
			name,
			accepted,
		});
	}
	const atmosphere = fixture.config.atmospheres[0];
	assert.ok(atmosphere);
	const atmosphereTransitionAdmission = [];
	for (const [name, space, atmosphereUid, transition, accepted] of [
		[
			"omitted-atmosphere-transition",
			home,
			atmosphere.uid,
			undefined,
			true,
		],
		[
			"null-atmosphere-transition",
			home,
			atmosphere.uid,
			null,
			false,
		],
		[
			"zero-duration-atmosphere-transition",
			home,
			atmosphere.uid,
			{
				fromAtmosphereUid: atmosphere.uid,
				duration: 0,
				elapsed: 0,
			},
			false,
		],
		[
			"completed-atmosphere-transition",
			home,
			atmosphere.uid,
			{
				fromAtmosphereUid: atmosphere.uid,
				duration: 1,
				elapsed: 1,
			},
			false,
		],
		[
			"empty-atmosphere-target-uid",
			home,
			"",
			undefined,
			false,
		],
		[
			"empty-atmosphere-from-uid",
			home,
			atmosphere.uid,
			{
				fromAtmosphereUid: "",
				duration: 1,
				elapsed: 0,
			},
			false,
		],
		[
			"empty-atmosphere-instance-key",
			"",
			atmosphere.uid,
			undefined,
			false,
		],
	] as const) {
		const settled = {
			atmosphereUid,
		};
		const state = {
			...fixture.state,
			atmosphereBySpace: {
				...fixture.state.atmosphereBySpace,
				[space]:
					transition === undefined
						? settled
						: {
								...settled,
								transition,
							},
			},
		};
		const admitted = StateSchema.safeParse(state);
		assert.equal(admitted.success, accepted, `${name}: TS saved transition`);
		const source = JSON.stringify({
			config: fixture.config,
			initial: {
				kind: "restore",
				state,
			},
			seed: name,
			identityNamespace: name,
			preferences: {
				simpleMode: false,
				cheats: false,
			},
		});
		if (accepted) {
			assert.ok(admitted.success);
			const identities = state.items.map((_, index) => `${name}:${index}`);
			const rust = RustEngine.fromSessionFn(source, JSON.stringify(identities));
			try {
				const receipt = readRecordedFn(rust.bootstrap_json());
				assert.deepEqual(receipt.state, wireFn(admitted.data));
				assert.deepEqual(receipt.identityReplay, {
					status: "matched",
					consumed: identities.length,
					provided: identities.length,
				});
				assert.equal(receipt.sequence, 0);
				assert.deepEqual(receipt.events, []);
				assert.deepEqual(receipt.outcome, {
					kind: "ok",
					result: {
						kind: "void",
					},
				});
			} finally {
				rust.free();
			}
		} else {
			assert.throws(
				() => RustEngine.fromSessionFn(source, "[]"),
				(cause: unknown) => {
					const error = RustErrorSchema.parse(cause);
					assert.equal(error.code, "invalid-runtime");
					assert.notEqual(error.domainTag, "IdentityReplayError");
					return true;
				},
			);
		}
		atmosphereTransitionAdmission.push({
			name,
			accepted,
		});
	}
	const rows = [];
	for (const trace of traces) rows.push(yield* runTraceFx(trace));
	return {
		traces: rows,
		independentBootstrap: true,
		counterBoundAdmission,
		counterMapAdmission,
		atmosphereTransitionAdmission,
		rawResults: true,
		completeIdentityReplay: true,
	};
});
