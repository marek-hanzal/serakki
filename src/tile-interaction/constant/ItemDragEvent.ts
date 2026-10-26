import type { readDropItemPreviewFx } from "~/item-interaction/fx/readDropItemPreviewFx";

export const ItemDragEvent = "serakki-item-drag";

export namespace ItemDragEvent {
	export type Detail = readDropItemPreviewFx.Result["kind"] | null;
}
