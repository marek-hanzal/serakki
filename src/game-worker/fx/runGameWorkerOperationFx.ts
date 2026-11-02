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
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readItemLinePresentationFx } from "~/item-detail/fx/readItemLinePresentationFx";
import { readItemLineControlEnabledFx } from "~/item-detail/fx/readItemLineControlEnabledFx";
import { readItemLineUseFn } from "~/item-definition/fn/readItemLineUseFn";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { activateRuntimeItemFx } from "~/item-interaction/fx/activateRuntimeItemFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readEffectiveLineFn } from "~/production-job/fn/readEffectiveLineFn";
import { setLineSelectionFx } from "~/production-job/fx/setLineSelectionFx";
import { cancelItemJobFx } from "~/production-job/fx/cancelItemJobFx";
import { clearItemJobQueueFx } from "~/production-job/fx/clearItemJobQueueFx";
import { autofillLineInputFx } from "~/production-input/fx/autofillLineInputFx";
import { withdrawLineInputFx } from "~/production-input/fx/withdrawLineInputFx";
import { setSimpleModeFx } from "~/game-runtime/fx/setSimpleModeFx";
import { acknowledgeGameEntryFx } from "~/game-runtime/fx/acknowledgeGameEntryFx";
import { setCheatEnabledFx } from "~/game-cheat/fx/setCheatEnabledFx";
import { setSpeedUpGameplayFx } from "~/game-cheat/fx/setSpeedUpGameplayFx";
import { spawnCheatItemFx } from "~/game-cheat/fx/spawnCheatItemFx";
import { removeCheatItemFx } from "~/game-cheat/fx/removeCheatItemFx";
import { setGameTimeFx } from "~/game-cheat/fx/setGameTimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { resetSpaceFx } from "~/space/fx/resetSpaceFx";

export namespace runGameWorkerOperationFx {
	export type Operation = Exclude<
		GameWorkerProtocolSchema.Operation,
		{
			op:
				| `session.${string}`
				| "request.cancel"
				| "playback.set"
				| "view.set"
				| `drag.${string}`
				| `save.${string}`
				| `diagnostics.${string}`;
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
		readonly detailWatchId: number | null;
		readonly detailOwnerItemId: string | null;
		readonly manual: boolean;
	}
	export interface Props {
		readonly session: GameSession;
		readonly config: GameConfig;
		readonly operation: Operation;
		readonly context: Context;
		readonly onCommitFn?: () => boolean;
	}
}

const assertOriginFx = Effect.fnUntraced(function* (
	origin: GameWorkerProtocolSchema.Origin,
	ownerItemId: string,
	context: runGameWorkerOperationFx.Context,
) {
	const retired = match(origin)
		.with(
			{
				kind: "board",
			},
			({ boardEpoch }) => boardEpoch !== context.boardEpoch,
		)
		.with(
			{
				kind: "detail",
			},
			({ watchId }) =>
				watchId !== context.detailWatchId || ownerItemId !== context.detailOwnerItemId,
		)
		.with(
			{
				kind: "tool",
			},
			() => false,
		)
		.exhaustive();
	if (retired)
		return yield* Effect.fail({
			code: "retired-view",
			message: "The action belongs to a retired view.",
			itemId: ownerItemId,
		} satisfies GameWorkerErrorSchema.Type);
});

const assertLineControlFx = Effect.fnUntraced(function* (
	props: readItemLinePresentationFx.Props & {
		readonly origin: GameWorkerProtocolSchema.Origin;
	},
	context: runGameWorkerOperationFx.Context,
) {
	yield* assertOriginFx(props.origin, props.ownerItemId, context);
	if (props.origin.kind === "tool") return;
	const runtime = yield* readRuntimeFx();
	const owner = runtime.items.find(({ id }) => id === props.ownerItemId);
	const available = match(owner)
		.with(
			{
				location: {
					scope: "board",
				},
			},
			({ location }) =>
				props.origin.kind !== "board" || location.space === runtime.currentSpace,
		)
		.otherwise(() => false);
	if (!available)
		return yield* Effect.fail({
			code: "owner-unavailable",
			message: "The action owner is unavailable.",
			itemId: props.ownerItemId,
		} satisfies GameWorkerErrorSchema.Type);
	if (
		!(yield* readItemLinePresentationFx(props)) ||
		!(yield* readItemLineControlEnabledFx(props))
	)
		return yield* Effect.fail({
			code: "control-unavailable",
			message: "The Line control is no longer available.",
			itemId: props.ownerItemId,
			executionUid: props.executionUid,
		} satisfies GameWorkerErrorSchema.Type);
});

/** Only known command admission failures become public values; defects and invalid Runtime stay fatal. */
const readAdmissionErrorFn = (error: unknown): GameWorkerErrorSchema.Type | undefined =>
	match(error)
		.returnType<GameWorkerErrorSchema.Type | undefined>()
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
				_tag: P.union("ItemNotFoundError", "ItemNotOnBoardError", "ItemJobScopedError"),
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
				_tag: "ItemLineUseNotFoundError",
				itemId: P.string,
				executionUid: P.string,
			},
			({ _tag, itemId, executionUid }) => ({
				code: "control-unavailable",
				message: "The Production use is unavailable.",
				itemId,
				executionUid,
				domainTag: _tag,
			}),
		)
		.with(
			{
				_tag: "JobQueueFullError",
				ownerItemId: P.string,
			},
			({ _tag, ownerItemId }) => ({
				code: "queue-full",
				message: "The production queue is full.",
				itemId: ownerItemId,
				domainTag: _tag,
			}),
		)
		.with(
			{
				_tag: "LineRunUnavailableError",
				reason: "invalid-runtime",
			},
			() => undefined,
		)
		.with(
			{
				_tag: "LineRunUnavailableError",
				ownerItemId: P.string,
				executionUid: P.string,
			},
			({ _tag, ownerItemId, executionUid }) => ({
				code: "admission-rejected",
				message: "The Production cannot accept this request.",
				itemId: ownerItemId,
				executionUid,
				domainTag: _tag,
			}),
		)
		.with(
			{
				_tag: "LineInputClosedError",
				ownerItemId: P.string,
				executionUid: P.string,
				inputIndex: P.number,
			},
			({ _tag, ownerItemId, executionUid, inputIndex }) => ({
				code: "input-closed",
				message: "The material input is closed.",
				itemId: ownerItemId,
				executionUid,
				inputIndex,
				domainTag: _tag,
			}),
		)
		.with(
			{
				_tag: "LineInputEmptyError",
				ownerItemId: P.string,
				executionUid: P.string,
				inputIndex: P.number,
			},
			({ _tag, ownerItemId, executionUid, inputIndex }) => ({
				code: "input-empty",
				message: "The material input is empty.",
				itemId: ownerItemId,
				executionUid,
				inputIndex,
				domainTag: _tag,
			}),
		)
		.with(
			{
				_tag: "InputMaterialNotFoundError",
				ownerItemId: P.string,
				executionUid: P.string,
				inputIndex: P.number,
			},
			({ _tag, ownerItemId, executionUid, inputIndex }) => ({
				code: "control-unavailable",
				message: "The requested material input does not exist.",
				itemId: ownerItemId,
				executionUid,
				inputIndex,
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
					"CheatItemPositionUnavailableError",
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
	onCommitFn = () => true,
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
					yield* assertOriginFx(payload.origin, payload.item.itemId, context);
					const result = yield* activateRuntimeItemFx({
						ownerItemId: payload.item.itemId,
						ownerRevision: payload.item.revision,
						kind: payload.intent === "primary" ? "enqueue" : "fill",
					});
					return {
						op,
						value: result === "open" ? "open-detail" : result,
					};
				}),
		)
		.with(
			{
				op: "production.enqueue",
			},
			({ op, payload }) =>
				Effect.gen(function* () {
					yield* assertOriginFx(payload.origin, payload.ownerItemId, context);
					const owner = runtime.items.find(({ id }) => id === payload.ownerItemId);
					const executionUid = match(payload.selection)
						.with(
							{
								kind: "execution",
							},
							({ executionUid }) => executionUid,
						)
						.with(
							{
								kind: "default",
							},
							() =>
								owner === undefined
									? undefined
									: readEffectiveLineFn({
											ownerItemId: owner.id,
											ownerItem: owner.item,
											runtime,
										})?.uid,
						)
						.exhaustive();
					if (executionUid === undefined)
						return yield* Effect.fail({
							code: "control-unavailable",
							message: "No effective Default Production is available.",
							itemId: payload.ownerItemId,
						} satisfies GameWorkerErrorSchema.Type);
					yield* assertLineControlFx(
						{
							origin: payload.origin,
							ownerItemId: payload.ownerItemId,
							executionUid,
							defaultOnly: payload.selection.kind === "default",
						},
						context,
					);
					const request = yield* enqueueLineFx({
						ownerItemId: payload.ownerItemId,
						executionUid,
					});
					return {
						op,
						value: {
							queueRequestId: request.id,
							ownerItemId: request.ownerItemId,
							executionUid: request.executionUid,
						},
					};
				}),
		)
		.with(
			{
				op: "production.setDefault",
			},
			({ op, payload }) =>
				Effect.gen(function* () {
					yield* assertLineControlFx(payload, context);
					const owner = runtime.items.find(({ id }) => id === payload.ownerItemId);
					const line =
						owner === undefined
							? undefined
							: readItemLineUseFn({
									item: owner.item,
									executionUid: payload.executionUid,
								});
					if (line?.type !== "production")
						return yield* Effect.fail({
							code: "control-unavailable",
							message: "The selected execution is not a Production.",
							itemId: payload.ownerItemId,
							executionUid: payload.executionUid,
						} satisfies GameWorkerErrorSchema.Type);
					const selected = yield* setLineSelectionFx({
						ownerItemId: payload.ownerItemId,
						selection: "default",
						productionUid: payload.selected ? line.sourceUid : null,
						...(payload.selected
							? {}
							: {
									expectedProductionUid: line.sourceUid,
								}),
					});
					return {
						op,
						value: {
							selectedExecutionUid:
								selected.productionUid === null
									? null
									: readItemLineUseUidFn({
											type: "production",
											uid: selected.productionUid,
										}),
						},
					};
				}),
		)
		.with(
			{
				op: "production.cancelJob",
			},
			({ op, payload }) =>
				Effect.gen(function* () {
					yield* assertOriginFx(payload.origin, payload.ownerItemId, context);
					const job = runtime.jobs.find(
						({ id, ownerItemId }) =>
							id === payload.jobId && ownerItemId === payload.ownerItemId,
					);
					if (job === undefined)
						return {
							op,
							value: {
								cancelled: false,
							},
						};
					yield* assertLineControlFx(
						{
							...payload,
							executionUid: job.executionUid,
						},
						context,
					);
					return {
						op,
						value: {
							cancelled: yield* cancelItemJobFx(payload),
						},
					};
				}),
		)
		.with(
			{
				op: "production.clearQueue",
			},
			({ op, payload }) =>
				Effect.gen(function* () {
					if (payload.executionUid === undefined) {
						if (payload.origin.kind !== "tool")
							return yield* Effect.fail({
								code: "control-unavailable",
								message: "UI queue commands must name one execution.",
							} satisfies GameWorkerErrorSchema.Type);
						yield* assertOriginFx(payload.origin, payload.ownerItemId, context);
					} else
						yield* assertLineControlFx(
							{
								...payload,
								executionUid: payload.executionUid,
							},
							context,
						);
					const requests = yield* clearItemJobQueueFx(payload);
					return {
						op,
						value: {
							removedQueueRequestIds: requests.map(({ id }) => id),
						},
					};
				}),
		)
		.with(
			{
				op: "production.removeQueuedRequest",
			},
			({ op, payload }) =>
				Effect.gen(function* () {
					yield* assertOriginFx(payload.origin, payload.ownerItemId, context);
					const request = runtime.jobQueue.find(
						({ id, ownerItemId }) =>
							id === payload.queueRequestId && ownerItemId === payload.ownerItemId,
					);
					if (request === undefined)
						return {
							op,
							value: {
								removed: false,
							},
						};
					yield* assertLineControlFx(
						{
							...payload,
							executionUid: request.executionUid,
						},
						context,
					);
					const removed = yield* clearItemJobQueueFx({
						ownerItemId: payload.ownerItemId,
						requestId: request.id,
					});
					return {
						op,
						value: {
							removed: removed.length > 0,
						},
					};
				}),
		)
		.with(
			{
				op: "input.autofill",
			},
			({ op, payload }) =>
				Effect.gen(function* () {
					yield* assertLineControlFx(payload, context);
					return {
						op,
						value: {
							scheduledItemCount: yield* autofillLineInputFx(payload),
						},
					};
				}),
		)
		.with(
			{
				op: "input.withdraw",
			},
			({ op, payload }) =>
				Effect.gen(function* () {
					yield* assertLineControlFx(payload, context);
					return {
						op,
						value: yield* withdrawLineInputFx(payload),
					};
				}),
		)
		.with(
			{
				op: "game.setSimpleMode",
			},
			({ op, payload }) =>
				setSimpleModeFx(payload.enabled).pipe(
					Effect.as({
						op,
						value: payload,
					}),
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
				op: "cheat.setEnabled",
			},
			({ op, payload }) =>
				setCheatEnabledFx(payload).pipe(
					Effect.map((value) => ({
						op,
						value,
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
						(payload.exactLocation !== undefined &&
							!Object.hasOwn(runtime.spaceUidByInstance, payload.exactLocation.space))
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
				removeCheatItemFx(payload).pipe(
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
		.with(
			{
				op: "item.drop",
			},
			({ op, payload }) =>
				dropItemFx({
					sourceItemId: payload.source.itemId,
					sourceRevision: payload.source.revision,
					sourceLocation: payload.source.location,
					target: payload.target,
				}).pipe(
					Effect.map((value) => ({
						op,
						value,
					})),
				),
		)
		.exhaustive();
	// Command admission uses the pinned snapshot. Dedicated mutation owners override
	// RuntimeFx under their own write lock and revalidate the accepted exact identities.
	return yield* session
		.runFx(
			protectGameWorkerCommitFx(operationFx, onCommitFn).pipe(
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed(runtime),
				}),
			),
		)
		.pipe(Effect.catch((error) => Effect.fail(readAdmissionErrorFn(error) ?? error)));
});
