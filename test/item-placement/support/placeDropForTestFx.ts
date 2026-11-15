import { Effect } from "effect";

import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { placeOutputForTestFx } from "~test/item-placement/support/placeOutputForTestFx";

interface PlaceDropForTestProps {
	readonly drop: OutcomeSchema.Type;
	readonly originItemId: RuntimeIdSchema.Type;
}

/**
 * Projects a single guaranteed drop through the canonical output placement test path.
 */
export const placeDropForTestFx = Effect.fn("placeDropForTestFx")(function* ({
	drop,
	originItemId,
}: PlaceDropForTestProps) {
	const output = yield* placeOutputForTestFx({
		originItemId,
		output: {
			type: "roll-set",
			sets: [
				{
					type: "roll",
					weight: 1,
					roll: [
						{
							outcome: [
								drop,
							],
							chance: 1,
						},
					],
				},
			],
		} satisfies OutcomePlanSchema.Type,
	});
	return output.effects.find((effect) => effect.type === "item");
});
