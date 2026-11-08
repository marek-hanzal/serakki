import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

/** Action eligibility only; a held identity remains an ordinary physical/query fact. */
export const isItemAvailableFn = (item: RuntimeItemSchema.Type): boolean =>
	item.itemHoldId === undefined;
