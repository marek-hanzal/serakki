import { match, P } from "ts-pattern";
import type { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

export namespace readGameWorkerOriginErrorFn {
	export interface Context {
		readonly boardEpoch: number;
		readonly currentSpace: number;
		readonly detailWatchId: number | null;
		readonly detailOwnerItemId: number | null;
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
			({ payload }) =>
				match(payload.item)
					.with(
						{
							location: P._,
						},
						({ itemId, location }) => ({
							origin: payload.origin,
							itemId,
							sourceSpace: location.space,
						}),
					)
					.otherwise(() => null),
		)
		.with(
			{
				op: "interaction.start",
			},
			({ payload }) => ({
				origin: payload.origin,
				itemId: payload.source.itemId,
				sourceSpace: payload.source.location.space,
			}),
		)
		.with(
			{
				op: "interaction.execute",
			},
			({ payload }) =>
				match(payload)
					.with(
						{
							kind: "semantic",
						},
						({ origin, source }) => ({
							origin,
							itemId: source.itemId,
							sourceSpace: source.location.space,
						}),
					)
					.otherwise(() => null),
		)
		.with(
			{
				op: P.union("production.start", "production.cancelJob"),
				payload: {
					ownerIdentity: P._,
				},
			},
			({ payload }) => ({
				origin: payload.origin,
				itemId: payload.ownerItemId,
				sourceSpace: payload.ownerIdentity.location.space,
			}),
		)
		.otherwise(() => null);
	if (action === null) return null;
	const retired = match(action.origin)
		.with(
			{
				kind: "board",
			},
			({ boardEpoch }) =>
				boardEpoch !== context.boardEpoch || action.sourceSpace !== context.currentSpace,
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
