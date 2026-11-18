import type { readItemHoverKindFn } from "~/tile-interaction/fn/readItemHoverKindFn";

export const ItemHoverEvent = "serakki-item-hover";

export namespace ItemHoverEvent {
	export type Detail = readItemHoverKindFn.Result | null;
}
