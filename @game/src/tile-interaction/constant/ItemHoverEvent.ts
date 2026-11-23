export const ItemHoverEvent = "serakki-item-hover";

export namespace ItemHoverEvent {
	/** Hovered Item cursor cue: `wait` while its Job runs, `action` for an available shortcut. */
	export type Detail = "grab" | "action" | "wait" | null;
}
