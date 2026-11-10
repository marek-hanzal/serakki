import { releaseItemHoldRuntimeFx } from "~/item-interaction/fx/releaseItemHoldRuntimeFx";
import { Effect } from "effect";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import { readDropItemPlanFx } from "~/item-interaction/fx/readDropItemPlanFx";
import type { DropItemCommand } from "~/item-interaction/type/DropItemCommand";

/** Preview shares admission with the atomic drop and exposes only its feedback kind. */
export const readDropItemPreviewFx = Effect.fnUntraced(function* (command: DropItemCommand) {
	return yield* Effect.gen(function* () {
		const runtime = yield* releaseItemHoldRuntimeFx({
			runtime: yield* readRuntimeFx(),
			itemId: command.source.itemId,
			holdId: command.itemHoldId,
		});
		const { kind } = yield* readDropItemPlanFx({
			command,
			runtime,
		});
		return {
			kind,
		};
	}).pipe(
		Effect.catchTag("ItemHoldConflictError", () =>
			Effect.succeed({
				kind: DropItemResultKind.Reject,
			}),
		),
	);
});
