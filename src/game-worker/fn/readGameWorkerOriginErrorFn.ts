import { match, P } from "ts-pattern";
import type { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

export namespace readGameWorkerOriginErrorFn {
	export interface Context {
		readonly boardEpoch: number;
		readonly detailWatchId: number | null;
		readonly detailOwnerItemId: string | null;
	}
	export interface Props {
		readonly operation: GameWorkerProtocolSchema.Operation;
		readonly context: Context;
	}
}

/** UI lifetime admits an intent once; retiring its view cannot revoke accepted gameplay. */
export const readGameWorkerOriginErrorFn = ({
	operation,
	context,
}: readGameWorkerOriginErrorFn.Props): GameWorkerErrorSchema.Type | null => {
	const action = match(operation)
		.with(
			{
				op: P.union("item.activate", "cheat.removeItem"),
			},
			({ payload }) => ({
				origin: payload.origin,
				itemId: payload.item.itemId,
			}),
		)
		.with(
			{
				op: P.union(
					"production.enqueue",
					"production.setDefault",
					"production.cancelJob",
					"production.clearQueue",
					"production.removeQueuedRequest",
					"input.autofill",
					"input.withdraw",
				),
			},
			({ payload }) => ({
				origin: payload.origin,
				itemId: payload.ownerItemId,
			}),
		)
		.otherwise(() => null);
	if (action === null) return null;
	const retired = match(action.origin)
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
				watchId !== context.detailWatchId || action.itemId !== context.detailOwnerItemId,
		)
		.with(
			{
				kind: "tool",
			},
			() => false,
		)
		.exhaustive();
	return retired
		? {
				code: "retired-view",
				message: "The action belongs to a retired view.",
				itemId: action.itemId,
			}
		: null;
};
