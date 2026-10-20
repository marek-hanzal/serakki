import { Equal, Exit } from "effect";
import { useCallback } from "react";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { useRuntimeSelector } from "~/game-presentation/ui/useRuntimeSelector";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readItemLineInputsFx } from "~/item-detail-read/fx/readItemLineInputsFx";

export namespace useItemLineInputs {
	export interface Props extends Omit<readItemLineInputsFx.Props, "runtime"> {}
}

/** Selects live input slots; self-paid Units have no separate input thumbnail. */
export const useItemLineInputs = ({ ownerItemId, line }: useItemLineInputs.Props) => {
	const game = useGameEngine();
	const selectorFn = useCallback(
		(runtime: RuntimeSchema.Type) => {
			const result = game.readFn(
				readItemLineInputsFx({
					ownerItemId,
					line,
					runtime,
				}),
			);
			if (Exit.isFailure(result)) throw result.cause;
			return result.value.filter(
				(input) => input.type !== "units" || input.distance !== "self",
			);
		},
		[
			game,
			ownerItemId,
			line,
		],
	);
	return useRuntimeSelector(game, selectorFn, Equal.equals);
};
