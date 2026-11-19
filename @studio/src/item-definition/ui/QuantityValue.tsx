import type { z } from "zod";
import type { QuantitySchema } from "~/item-definition/schema/QuantitySchema";

/** Renders one authored exact or ranged quantity with canonical punctuation. */
export const QuantityValue = ({
	quantity,
}: {
	readonly quantity: z.infer<typeof QuantitySchema>;
}) => <>{quantity.min === quantity.max ? quantity.min : `${quantity.min}–${quantity.max}`}</>;
