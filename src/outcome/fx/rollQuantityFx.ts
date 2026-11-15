import { Effect, Random } from "effect";

import type { QuantitySchema } from "~/item-definition/schema/QuantitySchema";

interface Props {
	readonly quantity: QuantitySchema.Type;
}

/**
 * Selects one integer from the configured inclusive quantity bounds.
 */
export const rollQuantityFx = Effect.fnUntraced(function* ({ quantity }: Props) {
	if (quantity.min === quantity.max) return quantity.min;

	const draw = yield* Random.next;
	return Math.min(
		quantity.max,
		quantity.min + Math.floor(draw * (quantity.max - quantity.min + 1)),
	);
});
