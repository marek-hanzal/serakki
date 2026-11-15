import { Effect, Random } from "effect";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

/** One check gates the whole group; certainty preserves the random stream. */
export const rollFx = Effect.fnUntraced(function* ({
	roll,
}: {
	readonly roll: {
		readonly chance: number;
		readonly outcome: readonly OutcomeSchema.Type[];
	};
}) {
	const passed = roll.chance === 1 || (roll.chance !== 0 && (yield* Random.next) < roll.chance);
	return passed ? roll.outcome : [];
});
