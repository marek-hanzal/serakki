import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";

export const ItemDragEvent = "serakki-item-drag";

export namespace ItemDragEvent {
	export type Detail = GameViewSchema.InteractionPreview["kind"] | null;
}
