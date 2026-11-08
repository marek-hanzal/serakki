import { CheatModeFx } from "~/game-runtime/context/CheatModeFx";
import { Effect } from "effect";

import { CheatModeDisabledError } from "~/game-cheat/error/CheatModeDisabledError";
import type { RemoveItemCommand } from "~/item-interaction/type/RemoveItemCommand";
import { removeItemRuntimeTransitionFx } from "~/item-interaction/fx/removeItemRuntimeTransitionFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";

export namespace removeCheatItemFx {
	export type Props = RemoveItemCommand;
}

/** Authorizes one cheat removal before delegating to the canonical item-removal command. */
export const removeCheatItemFx = Effect.fnUntraced(function* (props: removeCheatItemFx.Props) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			if (!(yield* yield* CheatModeFx)) {
				return yield* Effect.fail(
					new CheatModeDisabledError({
						command: "remove-item",
					}),
				);
			}
			const removal = yield* removeItemRuntimeTransitionFx({
				...props,
				runtime,
			});
			return [
				removal.item,
				removal.runtime,
				removal.events,
			] as const;
		}),
	);
});
