import { resolvePath } from "@tanstack/react-router";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { useState, useMemo, useLayoutEffect } from "react";

import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { useStudioDraftSession } from "~studio/authoring-session/ui/useStudioDraftSession";
import { useStudioRetainedSource } from "~studio/authoring-session/ui/useStudioRetainedSource";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioUnsavedChangesRegistration } from "~studio/authoring-session/ui/useStudioUnsavedChangesRegistration";
import { NoteContentMaxLength } from "~studio/project-note/constant/NoteContentMaxLength";
import { type NoteSchema } from "~studio/project-note/schema/NoteSchema";
import type { useProjectNotes } from "~studio/project-note/ui/useProjectNotes";

const sameUidsFn = (left: ReadonlyArray<number>, right: ReadonlyArray<number>) =>
	left.length === right.length && left.every((uid, index) => uid === right[index]);

interface NoteDraft {
	readonly content: string;
	readonly itemUids: ReadonlyArray<number>;
	readonly resourceUids: ReadonlyArray<number>;
	readonly source: NoteSchema.Type;
}

const hasNoteChangesFn = (draft: NoteDraft) =>
	draft.content !== draft.source.content ||
	!sameUidsFn(draft.itemUids, draft.source.itemUids) ||
	!sameUidsFn(draft.resourceUids, draft.source.resourceUids);

export namespace useNotesController {
	export interface Props {
		readonly collection: useProjectNotes.Output;
		readonly notes: ReadonlyArray<NoteSchema.Type>;
		readonly requiredCurrentItemUid?: number;
		readonly defaultItemUids: ReadonlyArray<number>;
		readonly requiredCurrentResourceUid?: number;
		readonly defaultResourceUids: ReadonlyArray<number>;
		readonly resourceType?: "artwork" | "image";
	}
	export interface Output {
		readonly confirmation?: useStudioDraftSession.Confirmation;
		readonly cancelEditFn: () => void;
		readonly canCreate: boolean;
		readonly canSaveEdit: boolean;
		readonly createFn: () => void;
		readonly editContent: string;
		readonly editItemUids: ReadonlyArray<number>;
		readonly editResourceUids: ReadonlyArray<number>;
		readonly editingNoteId?: number;
		readonly editingNoteUnavailable: boolean;
		readonly error?: unknown;
		readonly loaded: boolean;
		readonly loading: boolean;
		readonly newContent: string;
		readonly newItemUids: ReadonlyArray<number>;
		readonly newResourceUids: ReadonlyArray<number>;
		readonly notes: ReadonlyArray<NoteSchema.Type>;
		readonly pending: boolean;
		readonly scopeUnavailable: boolean;
		readonly removeFn: (note: NoteSchema.Type) => void;
		readonly retryFn: () => void;
		readonly saveEditFn: () => void;
		readonly setEditResourceUidsFn: (resourceUids: ReadonlyArray<number>) => void;
		readonly setNewResourceUidsFn: (resourceUids: ReadonlyArray<number>) => void;
		readonly unlinkResourceFn: (note: NoteSchema.Type, resourceUid: number) => void;
		readonly setEditItemUidsFn: (itemUids: ReadonlyArray<number>) => void;
		readonly setNewItemUidsFn: (itemUids: ReadonlyArray<number>) => void;
		readonly unlinkFn: (note: NoteSchema.Type, itemUid: number) => void;
		readonly setEditContentFn: (content: string) => void;
		readonly setNewContentFn: (content: string) => void;
		readonly startEditFn: (note: NoteSchema.Type) => void;
	}
}

export const useNotesController = ({
	collection,
	notes,
	requiredCurrentItemUid,
	defaultItemUids,
	requiredCurrentResourceUid,
	defaultResourceUids,
	resourceType = "artwork",
}: useNotesController.Props): useNotesController.Output => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const { loaded, loading, pending, runFn } = collection;
	const error = collection.error;
	const [newResourceUids, setNewResourceUidsFn] = useState(defaultResourceUids);
	const [newItemUids, setNewItemUidsFn] = useState(defaultItemUids);
	const [selectedNoteId, setSelectedNoteIdFn] = useState<number>();
	const [editDraft, setEditDraftFn] = useState<NoteDraft>();
	const [newContent, setNewContentFn] = useState("");

	const identity = JSON.stringify([
		"notes",
		project.projectId,
		requiredCurrentItemUid,
		requiredCurrentResourceUid,
		resourceType,
	]);
	const { canActFn } = useStudioFormNavigation({
		projectId: project.projectId,
		identity,
	});
	const scopeUnavailable =
		(requiredCurrentItemUid !== undefined &&
			!project.config.itemById.has(requiredCurrentItemUid)) ||
		(requiredCurrentResourceUid !== undefined &&
			!project.resources.some((resource) => resource.uid === requiredCurrentResourceUid));
	const linksAvailableFn = (
		itemUids: ReadonlyArray<number>,
		resourceUids: ReadonlyArray<number>,
	) =>
		itemUids.every((uid) => project.config.itemById.has(uid)) &&
		resourceUids.every((uid) => project.resources.some((resource) => resource.uid === uid));
	const newDirty =
		newContent.length > 0 ||
		!sameUidsFn(newItemUids, defaultItemUids) ||
		!sameUidsFn(newResourceUids, defaultResourceUids);
	const editingIdentity = JSON.stringify([
		identity,
		selectedNoteId,
	]);
	const editOwner = useMemo(
		() => ({
			active: false,
		}),
		[
			editingIdentity,
		],
	);
	useLayoutEffect(() => {
		editOwner.active = true;
		return () => {
			editOwner.active = false;
		};
	}, [
		editOwner,
	]);
	const canonicalEditingNote = collection.notes.find((note) => note.noteId === selectedNoteId);
	// Only pending work needs a temporal snapshot; pristine fields otherwise read the live source.
	const retainedNote = useStudioRetainedSource(
		editingIdentity,
		pending ? undefined : canonicalEditingNote,
	);
	const editingNote = editDraft?.source ?? retainedNote;
	const editingNoteId = selectedNoteId;
	const editContent = editDraft?.content ?? editingNote?.content ?? "";
	const editItemUids = editDraft?.itemUids ?? editingNote?.itemUids ?? [];
	const editResourceUids = editDraft?.resourceUids ?? editingNote?.resourceUids ?? [];
	const editDirty = editDraft !== undefined && hasNoteChangesFn(editDraft);
	const editingNoteUnavailable =
		loaded &&
		selectedNoteId !== undefined &&
		!notes.some((note) => note.noteId === selectedNoteId);
	if (editingNoteUnavailable && !pending && editDraft === undefined) {
		// Retire the selection once; a later re-link must not silently reopen the note form.
		setSelectedNoteIdFn(undefined);
	}
	const changeEditFn = (
		change: Partial<Pick<NoteDraft, "content" | "itemUids" | "resourceUids">>,
	) => {
		if (!canActFn() || !editOwner.active || pending || editingNote === undefined) return;
		setEditDraftFn((previous) => {
			const next = {
				...(previous ?? {
					source: editingNote,
					content: editingNote.content,
					itemUids: editingNote.itemUids,
					resourceUids: editingNote.resourceUids,
				}),
				...change,
			};
			return hasNoteChangesFn(next) ? next : undefined;
		});
	};

	const newSession = useStudioDraftSession({
		identity: `${identity}:composer`,
		token: undefined,
		dirty: newDirty,
		pending,
		missing: scopeUnavailable || !linksAvailableFn(newItemUids, newResourceUids),
	});
	const editSession = useStudioDraftSession({
		identity: editingIdentity,
		token: canonicalEditingNote?.updatedAtMs ?? editingNote?.updatedAtMs ?? 0,
		dirty: editDirty,
		pending,
		missing: loaded && editingNote !== undefined && canonicalEditingNote === undefined,
	});
	const newContentLength = newContent.trim().length;
	const editContentLength = editContent.trim().length;
	const canCreate =
		loaded &&
		!pending &&
		newSession.canSave &&
		newContentLength > 0 &&
		newContentLength <= NoteContentMaxLength;
	const canSaveEdit =
		loaded &&
		!pending &&
		editSession.canSave &&
		linksAvailableFn(editItemUids, editResourceUids) &&
		editContentLength > 0 &&
		editContentLength <= NoteContentMaxLength;

	const persistNewFn = async () => {
		if (!canCreate) return false;
		const isCurrentFn = newSession.captureFn();
		try {
			await runFn({
				action: "create",
				content: newContent,
				resourceUids: [
					...new Set(
						requiredCurrentResourceUid === undefined
							? newResourceUids
							: [
									...newResourceUids,
									requiredCurrentResourceUid,
								],
					),
				],
				itemUids: [
					...new Set(
						requiredCurrentItemUid === undefined
							? newItemUids
							: [
									...newItemUids,
									requiredCurrentItemUid,
								],
					),
				],
			});
			if (!isCurrentFn()) return false;
			newSession.settleFn(undefined);
			setNewContentFn("");
			setNewItemUidsFn(defaultItemUids);
			setNewResourceUidsFn(defaultResourceUids);
			return true;
		} catch {
			return false;
		}
	};
	const startEditFn = (note: NoteSchema.Type) => {
		if (!canActFn() || pending || !editOwner.active || selectedNoteId === note.noteId) return;
		editOwner.active = false;
		editSession.resetFn();
		setSelectedNoteIdFn(note.noteId);
		setEditDraftFn(undefined);
	};
	const cancelEditFn = () => {
		if (!canActFn() || pending || !editOwner.active) return;
		editOwner.active = false;
		editSession.resetFn();
		setSelectedNoteIdFn(undefined);
		setEditDraftFn(undefined);
	};
	const persistEditFn = async (canAdmitFn?: () => boolean) => {
		if (!editOwner.active || !canSaveEdit || editingNote === undefined) return false;
		const isCurrentFn = editSession.captureFn();
		let pinned = false;
		const retainEditFn = () => {
			// Only admitted work pins an unchanged Save, including its conflict confirmation.
			pinned = true;
			setEditDraftFn(
				(draft) =>
					draft ?? {
						source: editingNote,
						content: editContent,
						itemUids: editItemUids,
						resourceUids: editResourceUids,
					},
			);
		};
		try {
			const attempt = await editSession.saveWithConfirmationFn({
				canAdmitFn,
				source: {
					token: canonicalEditingNote?.updatedAtMs ?? editingNote.updatedAtMs,
					value: editingNote,
				},
				readSourceFn: async () => {
					retainEditFn();
					const current = (await collection.readFn()).find(
						(note) => note.noteId === editingNote.noteId,
					);
					if (current === undefined)
						throw new ProjectRepositoryError({
							operation: "update-note",
							message:
								"This note was deleted while you were editing. Your draft has not been saved.",
						});
					return {
						token: current.updatedAtMs,
						value: current,
					};
				},
				writeFn: ({ token }) => {
					retainEditFn();
					return runFn({
						action: "update",
						noteId: editingNote.noteId,
						content: editContent,
						resourceUids: [
							...editResourceUids,
						],
						itemUids: [
							...editItemUids,
						],
						expectedUpdatedAtMs: token,
					});
				},
			});
			if (!attempt.saved || !isCurrentFn()) return false;
			editSession.settleFn(editSession.expectedTokenRef.current);
			setSelectedNoteIdFn(undefined);
			setEditDraftFn(undefined);
			return true;
		} catch {
			return false;
		} finally {
			if (pinned && isCurrentFn())
				setEditDraftFn((draft) =>
					draft !== undefined && hasNoteChangesFn(draft) ? draft : undefined,
				);
		}
	};
	useStudioUnsavedChangesRegistration({
		id: identity,
		isDirtyFn: () => newSession.isDirtyFn() || editSession.isDirtyFn(),
		isValidFn: () => (!newDirty || canCreate) && (!editDirty || canSaveEdit),
		ownsRouteFn: (location) => {
			if (requiredCurrentItemUid !== undefined)
				return (
					location.fullPath ===
						resolvePath(
							studioEntry,
							"./items/$itemUid/detail/$sectionId",
							"preserve",
						) &&
					"projectId" in location.params &&
					location.params.projectId === project.projectId &&
					"itemUid" in location.params &&
					location.params.itemUid === requiredCurrentItemUid &&
					"sectionId" in location.params &&
					location.params.sectionId === "notes"
				);
			if (requiredCurrentResourceUid !== undefined)
				return (
					location.fullPath ===
						(resourceType === "image"
							? resolvePath(
									studioEntry,
									"./images/$resourceUid/detail/notes",
									"preserve",
								)
							: resolvePath(
									studioEntry,
									"./artwork/$resourceUid/detail/notes",
									"preserve",
								)) &&
					"projectId" in location.params &&
					location.params.projectId === project.projectId &&
					"resourceUid" in location.params &&
					location.params.resourceUid === requiredCurrentResourceUid
				);
			return (
				location.fullPath === resolvePath(studioEntry, "./notes", "preserve") &&
				"projectId" in location.params &&
				location.params.projectId === project.projectId
			);
		},
		discardFn: () => {
			newSession.resetFn();
			editSession.resetFn();
			setNewContentFn("");
			setNewItemUidsFn(defaultItemUids);
			setNewResourceUidsFn(defaultResourceUids);
			setSelectedNoteIdFn(undefined);
			setEditDraftFn(undefined);
		},
		saveFn: async () => {
			// One Notes surface can hold both drafts; serialize their writes through its command Atom.
			if (editDirty && !(await persistEditFn())) return false;
			if (newDirty && !(await persistNewFn())) return false;
			return true;
		},
	});
	const removeFn = (note: NoteSchema.Type) => {
		if (!canActFn() || pending) return;
		void runFn({
			action: "delete",
			noteId: note.noteId,
			expectedUpdatedAtMs: note.updatedAtMs,
		}).catch(() => undefined);
	};
	const unlinkFn = (note: NoteSchema.Type, itemUid: number) => {
		if (!canActFn() || pending || editingNote !== undefined) return;
		void runFn({
			action: "update",
			noteId: note.noteId,
			content: note.content,
			resourceUids: note.resourceUids,
			itemUids: note.itemUids.filter((linkedUid) => linkedUid !== itemUid),
			expectedUpdatedAtMs: note.updatedAtMs,
		}).catch(() => undefined);
	};
	const unlinkResourceFn = (note: NoteSchema.Type, resourceUid: number) => {
		if (!canActFn() || pending || editingNote !== undefined) return;
		void runFn({
			action: "update",
			noteId: note.noteId,
			content: note.content,
			itemUids: note.itemUids,
			resourceUids: note.resourceUids.filter((linkedId) => linkedId !== resourceUid),
			expectedUpdatedAtMs: note.updatedAtMs,
		}).catch(() => undefined);
	};
	const retryFn = () => {
		if (!canActFn() || pending) return;
		void runFn({
			action: "load",
		}).catch(() => undefined);
	};

	return {
		confirmation: editSession.confirmation,
		cancelEditFn,
		canCreate,
		canSaveEdit,
		createFn: () => {
			if (canActFn()) void persistNewFn();
		},
		editContent,
		editItemUids,
		editResourceUids,
		editingNoteUnavailable,
		...(editingNoteId === undefined
			? {}
			: {
					editingNoteId,
				}),
		...((editSession.error ?? error) === undefined
			? {}
			: {
					error: editSession.error ?? error,
				}),
		loading,
		loaded,
		newContent,
		newItemUids,
		newResourceUids,
		// This is a presentation row, not a recreated entry in the canonical Notes stream.
		notes:
			editingNote !== undefined && editingNoteUnavailable
				? [
						editingNote,
						...notes,
					]
				: notes,
		pending,
		scopeUnavailable,
		removeFn,
		retryFn,
		saveEditFn: () => {
			if (canActFn()) void persistEditFn(canActFn);
		},
		setEditContentFn: (content) =>
			changeEditFn({
				content,
			}),
		setEditItemUidsFn: (itemUids) =>
			changeEditFn({
				itemUids,
			}),
		setEditResourceUidsFn: (resourceUids) =>
			changeEditFn({
				resourceUids,
			}),
		setNewResourceUidsFn: (resourceUids) => {
			if (canActFn()) setNewResourceUidsFn(resourceUids);
		},
		unlinkResourceFn,
		setNewItemUidsFn: (itemUids) => {
			if (canActFn()) setNewItemUidsFn(itemUids);
		},
		unlinkFn,
		setNewContentFn: (content) => {
			if (canActFn()) setNewContentFn(content);
		},
		startEditFn,
	};
};
