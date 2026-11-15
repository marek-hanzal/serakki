import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { Effect } from "effect";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import { applyReceiveItemsRuntimeFx } from "~/item-apply-receive/fx/applyReceiveItemsRuntimeFx";

/** Tests engine failures inside a real draft before Board drop projects them. */
export const commitInteractionFx = (
	sourceItemId: RuntimeIdSchema.Type,
	targetItemId: RuntimeIdSchema.Type,
) =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const source = yield* readRuntimeItemByIdFx({
				runtime,
				itemId: sourceItemId,
			});
			const target = yield* readRuntimeItemByIdFx({
				runtime,
				itemId: targetItemId,
			});
			return yield* applyReceiveItemsRuntimeFx({
				runtime,
				source,
				target,
			});
		}),
	);
