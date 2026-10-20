import { resolvePath } from "@tanstack/react-router";
import { useEditorFormNavigation } from "~/authoring-shell/ui/useEditorFormNavigation";
import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import { useState, useMemo, useLayoutEffect } from "react";

import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { useEditorDraftSession } from "~/authoring-session/ui/useEditorDraftSession";
import { useEditorRetainedSource } from "~/authoring-session/ui/useEditorRetainedSource";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useEditorUnsavedChangesRegistration } from "~/authoring-session/ui/useEditorUnsavedChangesRegistration";
import { NoteContentMaxLength } from "~/project-note/constant/NoteContentMaxLength";
import { type NoteSchema } from "~/project-note/schema/NoteSchema";
import type { useProjectNotes } from "~/project-note/ui/useProjectNotes";

const sameUidsFn = (left: ReadonlyArray<string>, right: ReadonlyArray<string>) =>
	left.length === right.length && left.every((uid, index) => uid === right[index]);

interface NoteDraft {
	readonly content: string;
	readonly itemUids: ReadonlyArray<string>;
	readonly resourceUids: ReadonlyArray<string>;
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
		readonly requiredCurrentItemUid?: string;
		readonly defaultItemUids: ReadonlyArray<string>;
		readonly requiredCurrentResourceUid?: string;
		readonly defaultResourceUids: ReadonlyArray<string>;
		readonly resourceType?: "artwork" | "image";
	}
	export interface Output {
		readonly confirmation?: useEditorDraftSession.Confirmation;
		readonly cancelEditFn: () => void;
		readonly canCreate: boolean;
		readonly canSaveEdit: boolean;
		readonly createFn: () => void;
		readonly editContent: string;
		readonly editItemUids: ReadonlyArray<string>;
		readonly editResourceUids: ReadonlyArray<string>;
		readonly editingNoteId?: string;
		readonly editingNoteUnavailable: boolean;
		readonly error?: unknown;
		readonly loaded: boolean;
		readonly loading: boolean;
		readonly newContent: string;
		readonly newItemUids: ReadonlyArray<string>;
		readonly newResourceUids: ReadonlyArray<string>;
		readonly notes: ReadonlyArray<NoteSchema.Type>;
		readonly pending: boolean;
		readonly scopeUnavailable: boolean;
		readonly removeFn: (note: NoteSchema.Type) => void;
		readonly retryFn: () => void;
		readonly saveEditFn: () => void;
		readonly setEditResourceUidsFn: (resourceUids: ReadonlyArray<string>) => void;
		readonly setNewResourceUidsFn: (resourceUids: ReadonlyArray<string>) => void;
		readonly unlinkResourceFn: (note: NoteSchema.Type, resourceUid: string) => void;
		readonly setEditItemUidsFn: (itemUids: ReadonlyArray<string>) => void;
		readonly setNewItemUidsFn: (itemUids: ReadonlyArray<string>) => void;
		readonly unlinkFn: (note: NoteSchema.Type, itemUid: string) => void;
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

	const project = useEditorProject();
	const { loaded, loading, pending, runFn } = collection;
	const error = collection.error;
	const [newResourceUids, setNewResourceUidsFn] = useState(defaultResourceUids);
	const [newItemUids, setNewItemUidsFn] = useState(defaultItemUids);
	const [selectedNoteId, setSelectedNoteIdFn] = useState<string>();
	const [editDraft, setEditDraftFn] = useState<NoteDraft>();
	const [newContent, setNewContentFn] = useState("");

	const identity = JSON.stringify([
		"notes",
		project.projectId,
		requiredCurrentItemUid,
		requiredCurrentResourceUid,
		resourceType,
	]);
	const { canActFn } = useEditorFormNavigation({
		projectId: project.projectId,
		identity,
	});
	const scopeUnavailable =
		(requiredCurrentItemUid !== undefined &&
			!project.config.itemById.has(requiredCurrentItemUid)) ||
		(requiredCurrentResourceUid !== undefined &&
			!project.resources.some((resource) => resource.uid === requiredCurrentResourceUid));
	const linksAvailableFn = (
		itemUids: ReadonlyArray<string>,
		resourceUids: ReadonlyArray<string>,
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
	const retainedNote = useEditorRetainedSource(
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
		// Retire the selection once; a later re-link must not silently reopen the editor.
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

	const newSession = useEditorDraftSession({
		identity: `${identity}:composer`,
		token: undefined,
		dirty: newDirty,
		pending,
		missing: scopeUnavailable || !linksAvailableFn(newItemUids, newResourceUids),
	});
	const editSession = useEditorDraftSession({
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
	useEditorUnsavedChangesRegistration({
		id: identity,
		isDirtyFn: () => newSession.isDirtyFn() || editSession.isDirtyFn(),
		isValidFn: () => (!newDirty || canCreate) && (!editDirty || canSaveEdit),
		ownsRouteFn: (location) => {
			if (requiredCurrentItemUid !== undefined)
				return (
					location.routeId ===
						resolvePath(
							studioEntry,
							"./editor/items/$itemUid/detail/$sectionId",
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
					location.routeId ===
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
				location.routeId === resolvePath(studioEntry, "./notes", "preserve") &&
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
	const unlinkFn = (note: NoteSchema.Type, itemUid: string) => {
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
	const unlinkResourceFn = (note: NoteSchema.Type, resourceUid: string) => {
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
