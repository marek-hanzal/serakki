import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";

export const ItemDragEvent = "serakki-item-drag";

export namespace ItemDragEvent {
	/** An active drag can outlive its current Worker preview. Null retires the drag. */
	export type Detail = "drag" | GameViewSchema.InteractionPreview["kind"] | null;
}
