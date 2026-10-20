import type { BlockerLocation } from "~/tss/type/BlockerLocation";
import type { EditorUnsavedChangesSession } from "~/authoring-session/type/EditorUnsavedChangesSession";
import type { EditorUnsavedChangesSnapshot } from "~/authoring-session/type/EditorUnsavedChangesSnapshot";

type EditorUnsavedChangesDecision = "cancel" | "discard" | "save";

export interface EditorUnsavedChangesService {
	readonly decideFn: (decision: EditorUnsavedChangesDecision) => Promise<void>;
	readonly discardAllFn: () => void;
	readonly getSnapshotFn: () => EditorUnsavedChangesSnapshot;
	readonly refreshFn: () => void;
	readonly registerFn: (id: string, session: EditorUnsavedChangesSession) => () => void;
	readonly requestLeaveFn: (location?: BlockerLocation) => Promise<boolean>;
	readonly subscribeFn: (listenerFn: () => void) => () => void;
}
