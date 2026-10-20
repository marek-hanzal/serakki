import type { BlockerLocation } from "~/tss/type/BlockerLocation";

export interface EditorUnsavedChangesSession {
	readonly discardFn: () => void;
	readonly isDirtyFn: () => boolean;
	readonly isValidFn: () => boolean | Promise<boolean>;
	readonly ownsRouteFn: (location: BlockerLocation) => boolean;
	readonly saveFn: () => Promise<boolean>;
}
