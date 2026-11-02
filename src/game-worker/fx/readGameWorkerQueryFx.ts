import { Effect } from "effect";
import { match } from "ts-pattern";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { readBoardGeometryFn } from "~/game-runtime/fn/readBoardGeometryFn";
import { readGridLocationClaimsFn } from "~/item-location/fn/readGridLocationClaimsFn";
import { readGameBoardViewFx } from "~/game-view/fx/readGameBoardViewFx";
import { readRuntimeInstancesFn } from "~/studio-board/fn/readRuntimeInstancesFn";
import { readBoardLineStatusFx } from "~/studio-board/fx/readBoardLineStatusFx";
import { readGameWorkerDiagnosticFn } from "~/game-worker/fn/readGameWorkerDiagnosticFn";
import { readBoardSnapshotTextFn } from "~/studio-board/fn/readBoardSnapshotTextFn";

export namespace readGameWorkerQueryFx {
	export type Operation = Extract<
		GameWorkerProtocolSchema.Operation,
		{
			op:
				| "board.read"
				| "studio.boardText"
				| "studio.instances"
				| "studio.productionStatus"
				| "studio.inspectState";
		}
	>;
	export type Result = Extract<
		GameWorkerProtocolSchema.Result,
		{
			op: Operation["op"];
		}
	>;
	export interface Props {
		readonly config: GameConfig;
		readonly runtime: RuntimeSchema.Type;
		readonly readSequence: number;
		readonly boardEpoch: number;
		readonly operation: Operation;
	}
}

/** Named diagnostics read the last valid snapshot, including while mutation admission is frozen. */
export const readGameWorkerQueryFx = Effect.fn("readGameWorkerQueryFx")(function* ({
	config,
	runtime,
	readSequence,
	boardEpoch,
	operation,
}: readGameWorkerQueryFx.Props) {
	return yield* match(operation)
		.returnType<
			Effect.Effect<readGameWorkerQueryFx.Result, unknown, GameConfigFx | RuntimeFx>
		>()

		.with(
			{
				op: "board.read",
			},
			({ op, payload }) =>
				Effect.gen(function* () {
					const space = payload.space ?? runtime.currentSpace;
					if (!Object.hasOwn(runtime.spaceUidByInstance, space))
						return {
							op,
							value: {
								readSequence,
								value: {
									kind: config.spaces.some(
										({ uid }) =>
											readSpaceInstanceIdFn({
												spaceUid: uid,
											}) === space,
									)
										? "not-initialized"
										: "not-found",
								},
							},
						};
					if (
						readBoardGeometryFn({
							config,
							runtime,
							space,
						}) === undefined
					)
						return {
							op,
							value: {
								readSequence,
								value: {
									kind: "invalid-definition",
								},
							},
						};
					return {
						op,
						value: {
							readSequence,
							value: {
								kind: "ready",
								board: yield* readGameBoardViewFx({
									runtime,
									space,
									boardEpoch,
									assignmentRevision: readSequence,
								}),
								claims: readGridLocationClaimsFn({
									runtime,
								})
									.filter((claim) => claim.location.space === space)
									.map(({ kind, ...claim }) => ({
										...claim,
										kind: kind === "occupant" ? "board" : "delivery-origin",
									})),
							},
						},
					};
				}),
		)
		.with(
			{
				op: "studio.boardText",
			},
			({ op, payload }) => {
				const space = payload.space ?? runtime.currentSpace;
				return Effect.succeed({
					op,
					value: {
						readSequence,
						space,
						text: readBoardSnapshotTextFn({
							config,
							runtime,
							space,
						}),
					},
				});
			},
		)
		.with(
			{
				op: "studio.instances",
			},
			({ op, payload }) =>
				Effect.succeed({
					op,
					value: {
						readSequence,
						value: readRuntimeInstancesFn(runtime, payload),
					},
				}),
		)
		.with(
			{
				op: "studio.productionStatus",
			},
			({ op, payload }) =>
				readBoardLineStatusFx({
					...payload,
					runtime,
				}).pipe(
					Effect.map(({ requests, ...value }) => ({
						op,
						value: {
							readSequence,
							value: {
								...value,
								requests: requests.map(({ requestId, ...request }) => ({
									...request,
									queueRequestId: requestId,
								})),
							},
						},
					})),
				),
		)
		.with(
			{
				op: "studio.inspectState",
			},
			({ op, payload }) =>
				Effect.succeed({
					op,
					value: {
						readSequence,
						value: readGameWorkerDiagnosticFn(runtime, payload.focus),
					},
				}),
		)
		.exhaustive()
		.pipe(
			Effect.provideService(GameConfigFx, config),
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(runtime),
			}),
		);
});
