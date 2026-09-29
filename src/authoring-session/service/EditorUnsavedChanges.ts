import type { ShouldBlockFn } from "@tanstack/react-router";
import { Context } from "effect";

type EditorUnsavedChangesDecision = "cancel" | "discard" | "save";

/**
 * TanStack exports the blocker callback but not its location union. Derive it
 * once here to preserve the registered router's routeId/params correlation
 * without duplicating the library's internal type in our consumers.
 */
export type EditorUnsavedChangesLocation = Parameters<ShouldBlockFn>[0]["next"];

export interface EditorUnsavedChangesSession {
	readonly discardFn: () => void;
	readonly isDirtyFn: () => boolean;
	readonly isValidFn: () => boolean | Promise<boolean>;
	readonly ownsRouteFn: (location: EditorUnsavedChangesLocation) => boolean;
	readonly saveFn: () => Promise<boolean>;
}

export interface EditorUnsavedChangesSnapshot {
	readonly canSave: boolean;
	readonly error: unknown;
	readonly hasDirtySession: boolean;
	readonly promptOpen: boolean;
	readonly saving: boolean;
}

export interface EditorUnsavedChangesService {
	readonly decideFn: (decision: EditorUnsavedChangesDecision) => Promise<void>;
	readonly discardAllFn: () => void;
	readonly getSnapshotFn: () => EditorUnsavedChangesSnapshot;
	readonly refreshFn: () => void;
	readonly registerFn: (id: string, session: EditorUnsavedChangesSession) => () => void;
	readonly requestLeaveFn: (location?: EditorUnsavedChangesLocation) => Promise<boolean>;
	readonly subscribeFn: (listenerFn: () => void) => () => void;
}

export class EditorUnsavedChanges extends Context.Service<
	EditorUnsavedChanges,
	EditorUnsavedChangesService
>()("EditorUnsavedChanges") {}
