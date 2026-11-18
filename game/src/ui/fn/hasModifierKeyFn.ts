interface ModifierKeys {
	readonly altKey: boolean;
	readonly ctrlKey: boolean;
	readonly metaKey: boolean;
	readonly shiftKey: boolean;
}

/** Distinguishes a plain pointer or keyboard action from a modified one. */
export const hasModifierKeyFn = (event: ModifierKeys): boolean =>
	event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
