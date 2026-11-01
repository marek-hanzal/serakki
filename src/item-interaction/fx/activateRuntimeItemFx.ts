import { Effect } from "effect";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RevisionSchema } from "~/item-revision/schema/RevisionSchema";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";
import { fillDefaultLineQueueFx } from "~/production-job/fx/fillDefaultLineQueueFx";

export namespace activateRuntimeItemFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly ownerRevision: RevisionSchema.Type;
		readonly kind: "enqueue" | "fill";
	}

	export type Result = "open" | "accepted" | "stale";
}

/** Board intent follows the live trigger; references open Detail without entering this operation. */
export const activateRuntimeItemFx = Effect.fn("activateRuntimeItemFx")(function* ({
	ownerItemId,
	ownerRevision,
	kind,
}: activateRuntimeItemFx.Props) {
	const runtime = yield* readRuntimeFx();
	const owner = runtime.items.find((item) => item.id === ownerItemId);
	if (
		owner === undefined ||
		owner.revision !== ownerRevision ||
		owner.location.scope !== "board" ||
		owner.location.space !== runtime.currentSpace
	)
		return "stale" satisfies activateRuntimeItemFx.Result;
	if (owner.item.trigger === "open") return "open" satisfies activateRuntimeItemFx.Result;
	// The canonical command rechecks this token under its write lock. Missing material remains
	// an accepted request; neither its future start nor an output block is a second click attempt.
	return yield* (
		kind === "fill"
			? fillDefaultLineQueueFx({
					ownerItemId,
					ownerRevision,
				}).pipe(
					Effect.map(
						(result): activateRuntimeItemFx.Result =>
							result.added.length > 0 ? "accepted" : "open",
					),
				)
			: enqueueDefaultLineFx({
					ownerItemId,
					ownerRevision,
				}).pipe(Effect.as("accepted" as const))
	).pipe(
		Effect.catchTags({
			DefaultLineQueueUnavailableError: () => Effect.succeed("open" as const),
			JobQueueFullError: () => Effect.succeed("open" as const),
			LineRunUnavailableError: (error) =>
				error.reason === "invalid-runtime"
					? Effect.fail(error)
					: Effect.succeed("open" as const),
			RevisionConflictError: (error) =>
				error.entityId === ownerItemId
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
