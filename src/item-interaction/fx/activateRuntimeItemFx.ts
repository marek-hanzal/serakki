import { Effect } from "effect";
import { readBoardItemReferenceFx } from "~/item-interaction/fx/readBoardItemReferenceFx";
import type { BoardItemReference } from "~/item-interaction/type/BoardItemReference";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";
import { fillDefaultLineQueueFx } from "~/production-job/fx/fillDefaultLineQueueFx";

export namespace activateRuntimeItemFx {
	export interface Props {
		readonly item: BoardItemReference;
		readonly kind: "enqueue" | "fill";
	}

	export type Result = "open" | "accepted" | "stale";
}

/** Board intent follows the live trigger; references open Detail without entering this operation. */
export const activateRuntimeItemFx = Effect.fn("activateRuntimeItemFx")(function* ({
	item: reference,
	kind,
}: activateRuntimeItemFx.Props) {
	const runtime = yield* readRuntimeFx();
	const ownerItemId = reference.itemId;
	const owner = yield* readBoardItemReferenceFx({
		reference,
		runtime,
	}).pipe(Effect.catchTag("BoardItemReferenceConflictError", () => Effect.succeed(undefined)));
	if (
		owner === undefined ||
		owner.location.scope !== "board" ||
		owner.location.space !== runtime.currentSpace
	)
		return "stale" satisfies activateRuntimeItemFx.Result;
	if (owner.item.trigger === "open") return "open" satisfies activateRuntimeItemFx.Result;
	// The canonical command rechecks identity and cell under its write lock. Missing material remains
	// an accepted request; neither its future start nor an output block is a second click attempt.
	return yield* (
		kind === "fill"
			? fillDefaultLineQueueFx({
					ownerItemId,
					ownerIdentity: {
						itemUid: reference.itemUid,
						location: reference.location,
					},
				}).pipe(
					Effect.map(
						(result): activateRuntimeItemFx.Result =>
							result.added.length > 0 ? "accepted" : "open",
					),
				)
			: enqueueDefaultLineFx({
					ownerItemId,
					ownerIdentity: {
						itemUid: reference.itemUid,
						location: reference.location,
					},
				}).pipe(Effect.as("accepted" as const))
	).pipe(
		Effect.catchTags({
			DefaultLineQueueUnavailableError: () => Effect.succeed("open" as const),
			JobQueueFullError: () => Effect.succeed("open" as const),
			LineRunUnavailableError: (error) =>
				error.reason === "invalid-runtime"
					? Effect.fail(error)
					: Effect.succeed("open" as const),
			BoardItemReferenceConflictError: (error) =>
				error.itemId === ownerItemId
					? Effect.succeed("stale" as const)
					: Effect.fail(error),
			ItemNotFoundError: (error) =>
				error.itemId === ownerItemId
					? Effect.succeed("stale" as const)
					: Effect.fail(error),
			ItemNotOnBoardError: (error) =>
				error.itemId === ownerItemId
					? Effect.succeed("stale" as const)
					: Effect.fail(error),
		}),
	);
});
