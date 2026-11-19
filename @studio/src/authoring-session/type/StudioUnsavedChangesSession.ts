import type { BlockerLocation } from "~studio/tss/type/BlockerLocation";

export interface StudioUnsavedChangesSession {
	readonly discardFn: () => void;
	readonly isDirtyFn: () => boolean;
	readonly isValidFn: () => boolean | Promise<boolean>;
	readonly ownsRouteFn: (location: BlockerLocation) => boolean;
	readonly saveFn: () => Promise<boolean>;
}
