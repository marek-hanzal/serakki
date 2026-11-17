import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Cause, Effect, Exit, Result } from "effect";
import { match, P, isMatching } from "ts-pattern";
import { z } from "zod";
import { nativeBackend, nativeEngineFx } from "./native-engine";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import { startFx } from "~/game-start/fx/startFx";
import { acknowledgeGameEntryFx } from "~/game-runtime/fx/acknowledgeGameEntryFx";
import { markCheatsEnabledFx } from "~/game-cheat/fx/markCheatsEnabledFx";
import { setSpeedUpGameplayFx } from "~/game-cheat/fx/setSpeedUpGameplayFx";
import { setGameTimeFx } from "~/game-cheat/fx/setGameTimeFx";
import { spawnCheatItemFx } from "~/game-cheat/fx/spawnCheatItemFx";
import { removeCheatItemFx } from "~/game-cheat/fx/removeCheatItemFx";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { startActionLineFx } from "~/production-job/fx/startActionLineFx";
import { cancelItemJobFx } from "~/production-job/fx/cancelItemJobFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { resetSpaceFx } from "~/space/fx/resetSpaceFx";
import { relocateStudioBoardItemFx } from "~/studio-board/fx/relocateStudioBoardItemFx";
import { holdItemFx } from "~/item-interaction/fx/holdItemFx";
import { releaseItemHoldFx } from "~/item-interaction/fx/releaseItemHoldFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { applyReceiveItemsRuntimeFx } from "~/item-apply-receive/fx/applyReceiveItemsRuntimeFx";
import { InteractionUnavailableError } from "~/item-apply-receive/error/InteractionUnavailableError";
import { projectNativeInteractionFailureFn } from "~/game-worker-shadow/fn/projectNativeInteractionFailureFn";
import { InteractionSameItemError } from "~/item-apply-receive/error/InteractionSameItemError";
import { assertRevisionFx } from "~/item-revision/fx/assertRevisionFx";
import type { GameWorkerShadowIntent } from "~/game-worker-shadow/type/GameWorkerShadowIntent";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { BoardItemReference } from "~/item-interaction/type/BoardItemReference";
import { CppErrorCode } from "~/game-worker-shadow/constant/CppErrorCode";
import { CppErrorSchema } from "~/game-worker-shadow/schema/CppErrorSchema";
import { RustErrorSchema } from "~/game-worker-shadow/schema/RustErrorSchema";
import { NativeCommandReplySchema } from "~/game-worker-shadow/schema/NativeCommandReplySchema";
import { readNativeMutationResultFn } from "~/game-worker-shadow/fn/readNativeMutationResultFn";
import { projectNativeGameEventsFn } from "~/game-worker-shadow/fn/projectNativeGameEventsFn";
import type { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";

// This finite fixture oracle pins public dispatch independently of native tag/data.
// Another rejection family needs its expected channel here; there is no default channel.
const expectedErrorCodes: Readonly<Partial<Record<string, GameWorkerErrorSchema.Type["code"]>>> = {
	ActionLineUnavailableError: "admission-rejected",
	CheatModeDisabledError: "cheats-disabled",
	ConditionEvaluationError: "admission-rejected",
	DropDestinationUnavailableError: "admission-rejected",
	InteractionRuleNotFoundError: "admission-rejected",
	InteractionSameItemError: "admission-rejected",
	InteractionUnavailableError: "admission-rejected",
	ItemHeldError: "owner-unavailable",
	JobOwnerBusyError: "admission-rejected",
	LineRunUnavailableError: "admission-rejected",
	OrderUnavailableError: "admission-rejected",
	PlacementUnavailableError: "admission-rejected",
	ProductionLineNotFoundError: "control-unavailable",
	RevisionConflictError: "stale-reference",
	RuntimeInvalidError: "invalid-runtime",
	RuntimeNotEmptyError: "admission-rejected",
};

const expectedCppErrorCodes: Readonly<Partial<Record<string, number>>> = CppErrorCode;

export const OutcomeFixtureSchema = z.strictObject({
	config: GameConfigSchema,
	checkpoint: CheckpointSchema,
});
export type OutcomeFixture = z.infer<typeof OutcomeFixtureSchema>;
export type Operation =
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
				readonly sourceItemId: number;
				readonly sourceRevision: number;
				readonly targetItemId: number;
				readonly targetRevision: number;
			};
	  }
	| {
			readonly op: "item.activate";
			readonly payload: {
				readonly origin: {
					readonly kind: "tool";
				};
				readonly item: BoardItemReference;
			};
	  };
export interface TraceStep {
	readonly command: Operation | ((runtime: RuntimeSchema.Type) => Operation);
	readonly errorTag?: string;
	readonly checkFn?: (
		value: unknown,
		checkpoint: CheckpointSchema.Type,
		previous: CheckpointSchema.Type,
	) => void;
	readonly checkErrorFn?: (
		checkpoint: CheckpointSchema.Type,
		previous: CheckpointSchema.Type,
	) => void;
}
export interface OutcomeTrace {
	readonly name: string;
	readonly fixture: OutcomeFixture;
	readonly fresh?: boolean;
	readonly steps: readonly TraceStep[];
	readonly assertFinal?: (checkpoint: CheckpointSchema.Type) => void;
}
export const startFn = (ownerItemId: number, productionUid: number): Operation => ({
	op: "production.start",
	payload: {
		origin: {
			kind: "tool",
		},
		ownerItemId,
		productionUid,
	},
});
export const advanceFn = (steps: number): Operation => ({
	op: "simulation.advance",
	payload: {
		steps,
	},
});
export const stepFn = (command: TraceStep["command"], errorTag?: string): TraceStep => ({
	command,
	...(errorTag === undefined
		? {}
		: {
				errorTag,
			}),
});
export const itemFn = (runtime: RuntimeSchema.Type, id: number) => {
	const item = runtime.items.find((item) => item.id === id);
	assert.ok(item, `Missing trace Item ${id}`);
	return item;
};
export const referenceFn = (runtime: RuntimeSchema.Type, id: number): BoardItemReference => {
	const item = itemFn(runtime, id);
	return {
		itemId: item.id,
		itemUid: item.item.uid,
		location: item.location,
	};
};
export const addOutcomeLineFn = (
	fixture: OutcomeFixture,
	itemUid: number,
	uid: number,
	outcomes: readonly OutcomeSchema.Type[],
	runtimeMs = 0,
) => {
	const item = fixture.config.items[itemUid];
	assert.ok(item);
	item.production ??= {
		lines: [],
	};
	item.production.lines.push({
		uid,
		title: `Trace ${uid}`,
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
	return uid;
};
export const wireFn = (value: unknown): unknown =>
	JSON.parse(
		JSON.stringify(
			value,
			nativeBackend === "cpp"
				? (_key, entry: unknown) =>
						typeof entry === "number" && Object.is(entry, -0)
							? JSON.rawJSON("-0")
							: entry
				: undefined,
		),
	);
export const hashFn = (value: unknown) =>
	createHash("sha256").update(JSON.stringify(value)).digest("hex");

const referenceOperationFx = Effect.fnUntraced(function* (
	operation: Operation,
	preferences: {
		simpleMode: boolean;
		cheats: boolean;
	},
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
				op: "game.acknowledgeEntry",
			},
			() => acknowledgeGameEntryFx(),
		)
		.with(
			{
				op: "session.preferences",
			},
			({ payload }) =>
				Effect.gen(function* () {
					preferences.simpleMode = payload.simpleMode;
					preferences.cheats = payload.cheats;
					yield* markCheatsEnabledFx();
				}),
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
								kind: "tool",
							},
						},
						({ item }) =>
							removeCheatItemFx({
								kind: "exact",
								item,
							}),
					)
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
				op: "item.activate",
			},
			({ payload: { item } }) =>
				startActionLineFx({
					ownerItemId: item.itemId,
					ownerIdentity: {
						itemUid: item.itemUid,
						location: item.location,
					},
				}),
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
				op: "studio.resetSpace",
			},
			({ payload }) => resetSpaceFx(payload),
		)
		.with(
			{
				op: "studio.relocateItem",
			},
			({ payload }) => relocateStudioBoardItemFx(payload),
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
			({ payload }) => {
				if (payload.sourceItemId === payload.targetItemId)
					return Effect.fail(new InteractionSameItemError());
				return modifyRuntimeFx((runtime) =>
					Effect.gen(function* () {
						const source = yield* readRuntimeItemByIdFx({
							itemId: payload.sourceItemId,
							runtime,
						});
						const target = yield* readRuntimeItemByIdFx({
							itemId: payload.targetItemId,
							runtime,
						});
						yield* assertRevisionFx({
							actualRevision: source.revision,
							expectedRevision: payload.sourceRevision,
							entityId: source.id,
						});
						yield* assertRevisionFx({
							actualRevision: target.revision,
							expectedRevision: payload.targetRevision,
							entityId: target.id,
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

/** Original numeric input crosses each engine once; every command compares the complete
 * checkpoint separately from its hot direct result and ordered fact batch. */
export const runOutcomeTracesFx = Effect.fn("runOutcomeTracesFx")(function* (
	traces: readonly OutcomeTrace[],
) {
	const binding = yield* nativeEngineFx;
	const rows = [];
	const failures: {
		name: string;
		detail: string;
	}[] = [];
	for (const trace of traces) {
		const fixture = OutcomeFixtureSchema.parse(trace.fixture);
		const config = prepareGameConfigFn(fixture.config);
		const preferences = {
			simpleMode: false,
			cheats: false,
		};
		const initial =
			trace.fresh === true
				? {
						kind: "new" as const,
						random: fixture.checkpoint.random,
					}
				: {
						kind: "restore" as const,
						checkpoint: fixture.checkpoint,
					};
		const exit = yield* Effect.exit(
			Effect.scoped(
				Effect.gen(function* () {
					const store = yield* RuntimeStoreFx;
					const native = binding.createFn(
						binding.encodeFn({
							config: readCoreGameConfigFn(config),
							preferences,
							initial,
						}),
					);
					yield* Effect.addFinalizer(() => Effect.sync(() => native.free()));
					const readCheckpointFn = () => {
						const raw: unknown = binding.decodeFn(native.snapshot());
						const parsed = CheckpointSchema.parse(raw);
						assert.deepEqual(
							parsed,
							raw,
							`${trace.name}: snapshot reader repaired native data`,
						);
						return parsed;
					};
					assert.deepEqual(
						readCheckpointFn(),
						wireFn(yield* store.readCheckpoint),
						`${trace.name}: independent initialization`,
					);
					const operations = [];
					for (const [index, step] of trace.steps.entries()) {
						const previous = yield* store.read;
						const previousCheckpoint = yield* store.readCheckpoint;
						const operation =
							typeof step.command === "function"
								? step.command(previous.runtime)
								: step.command;
						const label = `${trace.name}[${index}] ${operation.op}`;
						const reference = yield* referenceOperationFx(operation, preferences).pipe(
							Effect.result,
						);
						const after = yield* store.read;
						const checkpoint = yield* store.readCheckpoint;
						const bytes = native.command(binding.encodeFn(operation));
						const raw = binding.decodeFn(bytes);
						const observed = NativeCommandReplySchema.parse(raw);
						assert.deepEqual(
							observed,
							raw,
							`${label}: reply reader repaired native data`,
						);
						assert.equal(observed.sequence, checkpoint.sequence, `${label}: sequence`);
						assert.equal(
							observed.identityCursor,
							checkpoint.identityCursor,
							`${label}: outside-rollback cursor`,
						);
						assert.deepEqual(
							readCheckpointFn(),
							wireFn(checkpoint),
							`${label}: complete checkpoint (world/RNG/revisions/holds)`,
						);
						const events = projectNativeGameEventsFn(
							after === previous ? [] : after.events,
						);
						assert.deepEqual(
							observed.events,
							wireFn(events),
							`${label}: ordered terminal facts`,
						);
						if (Result.isFailure(reference)) {
							assert.ok(step.errorTag, `${label}: unexpected TS refusal`);
							assert.equal(after, previous, `${label}: rejected TS write published`);
							assert.ok(
								isMatching(
									{
										_tag: P.string,
									},
									reference.failure,
								),
							);
							assert.equal(
								reference.failure._tag,
								step.errorTag,
								`${label}: expected TS error`,
							);
							assert.equal(
								observed.outcome.kind,
								"error",
								`${label}: expected native refusal`,
							);
							if (observed.outcome.kind === "error") {
								const data =
									reference.failure instanceof InteractionUnavailableError
										? projectNativeInteractionFailureFn(reference.failure)
										: Object.fromEntries(
												Object.entries(reference.failure).filter(
													([key]) =>
														![
															"_tag",
															"message",
															"stack",
														].includes(key),
												),
											);
								if (nativeBackend === "cpp") {
									const { code, ...fields } = CppErrorSchema.parse(
										observed.outcome.error,
									);
									const expectedCode = expectedCppErrorCodes[step.errorTag];
									assert.ok(
										expectedCode,
										`${label}: expected C++ error code is unspecified`,
									);
									assert.equal(
										code,
										expectedCode,
										`${label}: numeric error code`,
									);
									assert.deepEqual(
										fields,
										wireFn(data),
										`${label}: complete error fields`,
									);
								} else {
									const error = RustErrorSchema.parse(observed.outcome.error);
									const expectedCode = expectedErrorCodes[step.errorTag];
									assert.ok(
										expectedCode,
										`${label}: expected error channel is unspecified`,
									);
									assert.equal(
										error.code,
										expectedCode,
										`${label}: public error code`,
									);
									assert.equal(
										error.domainTag,
										step.errorTag,
										`${label}: native error tag`,
									);
									assert.deepEqual(
										error.domainData,
										wireFn(data),
										`${label}: complete error fields`,
									);
								}
							}
							step.checkErrorFn?.(checkpoint, previousCheckpoint);
						} else {
							assert.equal(
								step.errorTag,
								undefined,
								`${label}: expected refusal did not happen`,
							);
							const projected = readNativeMutationResultFn(operation.op, {
								result: reference.success,
								transition: after === previous ? null : after,
							});
							assert.ok(
								Result.isSuccess(projected),
								`${label}: canonical result projection failed`,
							);
							assert.deepEqual(
								observed.outcome,
								{
									kind: "ok",
									result: wireFn(projected.success),
								},
								`${label}: direct result`,
							);
							step.checkFn?.(reference.success, checkpoint, previousCheckpoint);
						}
						operations.push({
							op: operation.op,
							sequence: checkpoint.sequence,
							identityCursor: checkpoint.identityCursor,
							outcome: observed.outcome.kind,
							checkpointHash: hashFn(checkpoint),
							eventsHash: hashFn(events),
							outcomeHash: hashFn(observed.outcome),
						});
					}
					const final = yield* store.readCheckpoint;
					trace.assertFinal?.(final);
					const hydrated = yield* Effect.scoped(
						Effect.gen(function* () {
							return yield* (yield* RuntimeStoreFx).readCheckpoint;
						}).pipe(
							Effect.provide(
								GameRuntimeLayerFx({
									config,
									checkpoint: final,
								}),
							),
						),
					);
					assert.deepEqual(
						wireFn(hydrated),
						wireFn(final),
						`${trace.name}: exact TS resume from compared native checkpoint`,
					);
					// Restore the actual final output in a second independent native instance as well.
					const restored = binding.createFn(
						binding.encodeFn({
							config: readCoreGameConfigFn(config),
							preferences,
							initial: {
								kind: "restore",
								checkpoint: final,
							},
						}),
					);
					try {
						assert.deepEqual(
							CheckpointSchema.parse(binding.decodeFn(restored.snapshot())),
							wireFn(final),
							`${trace.name}: exact native resume`,
						);
					} finally {
						restored.free();
					}
					return {
						name: trace.name,
						operations,
						sequence: final.sequence,
						finalHash: hashFn(final),
						restore: true,
					};
				}).pipe(
					Effect.provide(
						GameRuntimeLayerFx({
							config,
							...(trace.fresh === true
								? {
										random: fixture.checkpoint.random,
									}
								: {
										checkpoint: fixture.checkpoint,
									}),
							cheatsEnabledFx: Effect.sync(() => preferences.cheats),
						}),
					),
				),
			),
		);
		if (Exit.isFailure(exit))
			failures.push({
				name: trace.name,
				detail: Cause.pretty(exit.cause),
			});
		else rows.push(exit.value);
	}
	return {
		traces: rows,
		failures,
	};
});
