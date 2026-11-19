import type { StudioUnsavedChangesSession } from "~studio/authoring-session/type/StudioUnsavedChangesSession";
import type { StudioUnsavedChangesSnapshot } from "~studio/authoring-session/type/StudioUnsavedChangesSnapshot";
import type { BlockerLocation } from "~studio/tss/type/BlockerLocation";

type StudioUnsavedChangesDecision = "cancel" | "discard" | "save";

export interface StudioUnsavedChangesService {
	readonly decideFn: (decision: StudioUnsavedChangesDecision) => Promise<void>;
	readonly discardAllFn: () => void;
	readonly getSnapshotFn: () => StudioUnsavedChangesSnapshot;
	readonly refreshFn: () => void;
	readonly registerFn: (id: string, session: StudioUnsavedChangesSession) => () => void;
	readonly requestLeaveFn: (location?: BlockerLocation) => Promise<boolean>;
	readonly subscribeFn: (listenerFn: () => void) => () => void;
}
