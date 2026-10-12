import type { MaterialQuantitySchema } from "~/production-input/schema/MaterialQuantitySchema";

/** Renders one authored exact or ranged quantity with canonical punctuation. */
export const QuantityValue = ({ quantity }: { readonly quantity: MaterialQuantitySchema.Type }) => (
	<>{quantity.min === quantity.max ? quantity.min : `${quantity.min}–${quantity.max ?? "∞"}`}</>
);
