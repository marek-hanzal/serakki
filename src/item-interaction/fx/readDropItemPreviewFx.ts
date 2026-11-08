import { releaseItemHoldRuntimeFx } from "~/item-interaction/fx/releaseItemHoldRuntimeFx";
import { Effect } from "effect";
import { match, P } from "ts-pattern";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readDropItemPlanFx } from "~/item-interaction/fx/readDropItemPlanFx";
import type { DropItemCommand } from "~/item-interaction/type/DropItemCommand";
import type { DropItemIgnoredReason } from "~/item-interaction/constant/DropItemIgnoredReason";
import type { DropItemRejectedReason } from "~/item-interaction/constant/DropItemRejectedReason";

export namespace readDropItemPreviewFx {
	export type Result =
		| {
				readonly kind: "move" | "swap" | "interaction";
		  }
		| {
				readonly kind: "ignored";
				readonly reason: DropItemIgnoredReason;
		  }
		| {
				readonly kind: "reject";
				readonly reason: DropItemRejectedReason;
		  };
}

/** Preview shares admission with the atomic drop but exposes no captured Runtime participants. */
export const readDropItemPreviewFx = Effect.fnUntraced(function* (command: DropItemCommand) {
	return yield* Effect.gen(function* () {
		const runtime = yield* releaseItemHoldRuntimeFx({
			runtime: yield* readRuntimeFx(),
			itemId: command.source.itemId,
			holdId: command.itemHoldId,
		});
		const plan = yield* readDropItemPlanFx({
			command,
			runtime,
		});
		return match(plan)
			.with(
				{
					kind: P.union("ignored", "reject"),
				},
				(result) => result,
			)
			.otherwise(({ kind }) => ({
				kind,
			})) satisfies readDropItemPreviewFx.Result;
	}).pipe(
		Effect.catchTag("ItemHoldConflictError", () =>
			Effect.succeed({
				kind: "reject",
				reason: "stale-source",
			} satisfies readDropItemPreviewFx.Result),
		),
	);
});
