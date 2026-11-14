import { relocateStudioBoardItemFx } from "~/studio-board/fx/relocateStudioBoardItemFx";
import { Effect } from "effect";
import { isMatching, match, P } from "ts-pattern";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readGameWorkerQueryFx } from "~/game-worker/fx/readGameWorkerQueryFx";
import { protectGameWorkerCommitFx } from "~/game-worker/fx/protectGameWorkerCommitFx";
import type { GameSession } from "~/game-session/type/GameSession";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readItemLinePresentationFx } from "~/item-detail/fx/readItemLinePresentationFx";
import { readItemLineControlEnabledFx } from "~/item-detail/fx/readItemLineControlEnabledFx";
import { activateRuntimeItemFx } from "~/item-interaction/fx/activateRuntimeItemFx";
import { readBoardItemReferenceFx } from "~/item-interaction/fx/readBoardItemReferenceFx";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { cancelItemJobFx } from "~/production-job/fx/cancelItemJobFx";
import { acknowledgeGameEntryFx } from "~/game-runtime/fx/acknowledgeGameEntryFx";
import { setSpeedUpGameplayFx } from "~/game-cheat/fx/setSpeedUpGameplayFx";
import { spawnCheatItemFx } from "~/game-cheat/fx/spawnCheatItemFx";
import { removeCheatItemFx } from "~/game-cheat/fx/removeCheatItemFx";
import { setGameTimeFx } from "~/game-cheat/fx/setGameTimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { resetSpaceFx } from "~/space/fx/resetSpaceFx";
import { GameWorkerShadowIntentFx } from "~/game-worker-shadow/context/GameWorkerShadowIntentFx";

export namespace runGameWorkerOperationFx {
	export type Operation = Exclude<
		GameWorkerProtocolSchema.Operation,
		{
			op:
				| `session.${string}`
				| "request.cancel"
				| "playback.set"
				| "view.set"
				| `interaction.${string}`
				| `save.${string}`;
		}
	>;
	export type Result = Extract<
		GameWorkerProtocolSchema.Result,
		{
			op: Operation["op"];
		}
	>;
	export interface Context {
		readonly boardEpoch: number;
		readonly manual: boolean;
		readonly ephemeral?: boolean;
	}
	export interface Props {
		readonly session: GameSession;
		readonly config: GameConfig;
		readonly operation: Operation;
		readonly context: Context;
		readonly onCommitFn: () => boolean;
	}
}

const assertLineControlFx = Effect.fnUntraced(function* (props: readItemLinePresentationFx.Props) {
	if (
		!(yield* readItemLinePresentationFx(props)) ||
		!(yield* readItemLineControlEnabledFx(props))
	)
		return yield* Effect.fail({
			code: "control-unavailable",
			message: "The Line control is no longer available.",
			itemId: props.ownerItemId,
			productionUid: props.productionUid,
		} satisfies GameWorkerErrorSchema.Type);
});

/** Only known command admission failures become public values; defects and invalid Runtime stay fatal. */
const readAdmissionErrorFn = (error: unknown): GameWorkerErrorSchema.Type | undefined =>
	match(error)
		.returnType<GameWorkerErrorSchema.Type | undefined>()
		.with(
			{
				_tag: "BoardItemReferenceConflictError",
				itemId: P.string,
			},
			({ _tag, itemId }) => ({
				code: "stale-reference",
				message: "The Item no longer has the selected identity and location.",
				itemId,
				domainTag: _tag,
			}),
		)
		.with(
			{
				_tag: "RevisionConflictError",
				entityId: P.string,
			},
			({ _tag, entityId }) => ({
				code: "stale-reference",
				message: "The Item reference is stale.",
				itemId: entityId,
				domainTag: _tag,
			}),
		)
		.with(
			{
				_tag: "ItemHeldError",
				itemId: P.string,
			},
			({ _tag, itemId }) => ({
				code: "owner-unavailable",
				message: "The Item is held by an interaction.",
				itemId,
				domainTag: _tag,
			}),
		)
		.with(
			{
				_tag: "ItemNotFoundError",
				itemId: P.string,
			},
			({ _tag, itemId }) => ({
				code: "owner-unavailable",
				message: "The Item is no longer available.",
				itemId,
				domainTag: _tag,
			}),
		)
		.with(
			{
				_tag: "ProductionLineNotFoundError",
				itemId: P.string,
				productionUid: P.string,
			},
			({ _tag, itemId, productionUid }) => ({
				code: "control-unavailable",
				message: "The Production recipe is unavailable.",
				itemId,
				productionUid,
				domainTag: _tag,
			}),
		)
		.with(
			{
				_tag: "LineRunUnavailableError",
				ownerItemId: P.string,
				productionUid: P.string,
			},
			({ _tag, ownerItemId, productionUid }) => ({
				code: "admission-rejected",
				message: "The Production cannot start now.",
				itemId: ownerItemId,
				productionUid,
				domainTag: _tag,
			}),
		)
		.with(
			{
				_tag: "CheatModeDisabledError",
			},
			({ _tag }) => ({
				code: "cheats-disabled",
				message: "Cheats are disabled.",
				domainTag: _tag,
			}),
		)
		.with(
			{
				_tag: P.union(
					"SpaceNotFoundError",
					"PlacementUnavailableError",
					"JobOwnerBusyError",
				),
			},
			({ _tag }) => ({
				code: "admission-rejected",
				message: "The command cannot be admitted in the current world.",
				domainTag: _tag,
			}),
		)
		.otherwise(() => undefined);

/** The server admits a finite intent; canonical commands retain their own atomic domain guards. */
export const runGameWorkerOperationFx = Effect.fn("runGameWorkerOperationFx")(function* ({
	session,
	config,
	operation,
	context,
	onCommitFn,
}: runGameWorkerOperationFx.Props) {
	const { runtime, sequence: readSequence } = session.getTransitionSnapshotFn();
	if (
		isMatching(
			{
				op: P.union(
					"board.read",
					"studio.boardText",
					"studio.instances",
					"studio.productionStatus",
					"studio.inspectState",
				),
			},
			operation,
		)
	)
		return yield* readGameWorkerQueryFx({
			config,
			runtime,
			readSequence,
			boardEpoch: context.boardEpoch,
			operation,
		}).pipe(Effect.catch((error) => Effect.fail(readAdmissionErrorFn(error) ?? error)));
	const operationFx = match(operation)
		.returnType<Effect.Effect<runGameWorkerOperationFx.Result, unknown, GameSession.Services>>()
		.with(
			{
				op: "item.activate",
			},
			({ op, payload }) =>
				Effect.gen(function* () {
					const result = yield* activateRuntimeItemFx({
						item: payload.item,
					});
					return {
						op,
						value: result === "open" ? "open-detail" : result,
					};
				}),
		)
		.with(
			{
				op: "production.start",
			},
			({ op, payload }) =>
				Effect.gen(function* () {
					const request = yield* match(payload)
						.with(
							{
								origin: {
									kind: "tool",
								},
							},
							({ ownerItemId, productionUid }) =>
								startLineFx({
									ownerItemId,
									productionUid,
								}),
						)
						.with(
							{
								ownerIdentity: P._,
							},
							(player) =>
								modifyRuntimeFx((runtime) =>
									Effect.gen(function* () {
										const { ownerItemId, ownerIdentity, productionUid } =
											player;
										yield* readBoardItemReferenceFx({
											reference: {
												itemId: ownerItemId,
												...ownerIdentity,
											},
											runtime,
										});
										yield* assertLineControlFx(player);
										const started = yield* startLineRuntimeFx({
											ownerItemId,
											productionUid,
											runtime,
										});
										return [
											started.job,
											started.runtime,
											started.facts,
										] as const;
									}),
								),
						)
						.exhaustive();
					return {
						op,
						value: {
							jobId: request.id,
							ownerItemId: request.ownerItemId,
							productionUid: request.productionUid,
						},
					};
				}),
		)
		.with(
			{
				op: "production.cancelJob",
			},
			({ op, payload }) =>
				match(payload)
					.with(
						{
							ownerIdentity: P._,
						},
						({ ownerIdentity, ownerItemId, jobId }) =>
							cancelItemJobFx(payload, (job, runtime) =>
								Effect.gen(function* () {
									yield* readBoardItemReferenceFx({
										reference: {
											itemId: ownerItemId,
											...ownerIdentity,
										},
										runtime,
									});
									yield* assertLineControlFx({
										ownerItemId,
										jobId,
										productionUid: job.productionUid,
									});
								}),
							),
					)
					.otherwise(() => cancelItemJobFx(payload))
					.pipe(
						Effect.map((cancelled) => ({
							op,
							value: {
								cancelled,
							},
						})),
					),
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
				op: "cheat.spawnItem",
			},
			({ op, payload }) =>
				Effect.gen(function* () {
					const config = yield* GameConfigFx;
					if (
						!config.itemById.has(payload.itemUid) ||
						(payload.origin !== undefined &&
							!Object.hasOwn(runtime.spaceUidByInstance, payload.origin.space))
					)
						return yield* Effect.fail({
							code: "admission-rejected",
							message: "The requested Item or Space does not exist.",
						} satisfies GameWorkerErrorSchema.Type);
					const plan = yield* spawnCheatItemFx(payload);
					const item = plan.spawn[0];
					if (item === undefined)
						return yield* Effect.die(
							new Error("A successful single Item spawn returned no identity."),
						);
					return {
						op,
						value: {
							itemId: item.id,
							itemUid: item.item.uid,
							revision: item.revision,
							location: item.location,
						},
					};
				}),
		)
		.with(
			{
				op: "cheat.removeItem",
			},
			({ op, payload }) =>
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
					.exhaustive()
					.pipe(
						Effect.as({
							op,
							value: {
								removed: true,
							},
						}),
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
		.with(
			{
				op: "simulation.advance",
			},
			({ op, payload }) =>
				Effect.gen(function* () {
					if (!context.manual)
						return yield* Effect.fail({
							code: "control-unavailable",
							message: "Explicit simulation advancement requires Manual mode.",
						} satisfies GameWorkerErrorSchema.Type);
					const simulatedMs = payload.steps * SimulationStepMs;
					yield* advanceRuntimeElapsedFx({
						elapsedMs: simulatedMs,
					});
					return {
						op,
						value: {
							steps: payload.steps,
							simulatedMs,
						},
					};
				}),
		)
		.with(
			{
				op: "studio.showSpace",
			},
			({ op, payload: { space } }) =>
				Effect.gen(function* () {
					if (context.ephemeral !== true)
						return yield* Effect.fail({
							code: "control-unavailable",
							message: "Showing an exact Space requires an ephemeral Studio session.",
						} satisfies GameWorkerErrorSchema.Type);
					const value = yield* modifyRuntimeFx((runtime) => {
						const spaceUid = Object.hasOwn(runtime.spaceUidByInstance, space)
							? runtime.spaceUidByInstance[space]
							: undefined;
						if (spaceUid === undefined)
							return Effect.fail({
								code: "admission-rejected",
								message: `Runtime Space ${JSON.stringify(space)} is not initialized. Read runtime_snapshot for exact initialized Space IDs; show_space never creates a Space.`,
							} satisfies GameWorkerErrorSchema.Type);
						return Effect.succeed([
							{
								space,
								spaceUid,
							},
							runtime.currentSpace === space
								? runtime
								: {
										...runtime,
										currentSpace: space,
									},
						] as const);
					});
					return {
						op,
						value,
					};
				}),
		)
		.with(
			{
				op: "studio.relocateItem",
			},
			({ op, payload }) =>
				Effect.gen(function* () {
					if (!context.manual || context.ephemeral !== true)
						return yield* Effect.fail({
							code: "control-unavailable",
							message:
								"Fixture relocation requires Manual mode and an ephemeral session.",
						} satisfies GameWorkerErrorSchema.Type);
					return {
						op,
						value: yield* relocateStudioBoardItemFx(payload),
					};
				}),
		)
		.with(
			{
				op: "studio.resetSpace",
			},
			({ op, payload }) =>
				resetSpaceFx(payload).pipe(
					Effect.as({
						op,
						value: payload,
					}),
					Effect.catchTag("SpaceNotFoundError", () =>
						Effect.fail({
							code: "admission-rejected",
							message: "The requested Space instance or definition does not exist.",
							domainTag: "SpaceNotFoundError",
						} satisfies GameWorkerErrorSchema.Type),
					),
				),
		)
		.exhaustive();
	// UI origin was admitted before queueing. Canonical planning uses this current snapshot;
	// mutation owners revalidate accepted exact identities under their own write lock.
	return yield* session
		.runFx(
			protectGameWorkerCommitFx(operationFx, onCommitFn).pipe(
				Effect.provideService(GameWorkerShadowIntentFx, operation),
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed(runtime),
				}),
			),
		)
		.pipe(Effect.catch((error) => Effect.fail(readAdmissionErrorFn(error) ?? error)));
});
