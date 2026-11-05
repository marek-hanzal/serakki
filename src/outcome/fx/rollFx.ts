import { Effect, Random } from "effect";
import type { RollSchema } from "~/outcome/schema/RollSchema";

/** One check gates the whole group; certainty preserves the random stream. */
export const rollFx = Effect.fnUntraced(function* ({ roll }: { readonly roll: RollSchema.Type }) {
	const passed = roll.chance === 1 || (yield* Random.next) < roll.chance;
	return passed ? roll.outcome : [];
});
