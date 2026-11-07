import { Effect } from "effect";
import { readBoardItemReferenceFx } from "~/item-interaction/fx/readBoardItemReferenceFx";
import type { BoardItemReference } from "~/item-interaction/type/BoardItemReference";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { startDefaultLineFx } from "~/production-job/fx/startDefaultLineFx";

export namespace activateRuntimeItemFx {
	export interface Props {
		readonly item: BoardItemReference;
	}
	export type Result = "open" | "accepted" | "stale";
}

/** Expected start refusal opens Detail; an accepted start is already paid work. */
export const activateRuntimeItemFx = Effect.fnUntraced(function* ({
	item: reference,
}: activateRuntimeItemFx.Props) {
	const runtime = yield* readRuntimeFx();
	const ownerItemId = reference.itemId;
	const owner = yield* readBoardItemReferenceFx({
		reference,
		runtime,
	}).pipe(Effect.catchTag("BoardItemReferenceConflictError", () => Effect.succeed(undefined)));
	if (owner === undefined || owner.location.space !== runtime.currentSpace)
		return "stale" satisfies activateRuntimeItemFx.Result;
	if (owner.item.trigger === "open") return "open" satisfies activateRuntimeItemFx.Result;
	return yield* startDefaultLineFx({
		ownerItemId,
		ownerIdentity: {
			itemUid: reference.itemUid,
			location: reference.location,
		},
	}).pipe(
		Effect.as("accepted" as const),
		Effect.catchTags({
			DefaultLineUnavailableError: () => Effect.succeed("open" as const),
			JobOwnerBusyError: () => Effect.succeed("open" as const),
			LineRunUnavailableError: () => Effect.succeed("open" as const),
			BoardItemReferenceConflictError: (error) =>
				error.itemId === ownerItemId
					? Effect.succeed("stale" as const)
					: Effect.fail(error),
			ItemNotFoundError: (error) =>
				error.itemId === ownerItemId
					? Effect.succeed("stale" as const)
					: Effect.fail(error),
		}),
	);
});
