import { useEffect, useRef, useState } from "react";

import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useEditorUnsavedChangesRegistration } from "~/authoring-session/ui/useEditorUnsavedChangesRegistration";
import { NoteContentMaxLength, type NoteSchema } from "~/project-note/schema/NoteSchema";
import type { useProjectNotes } from "~/project-note/ui/useProjectNotes";

const sameUidsFn = (left: ReadonlyArray<string>, right: ReadonlyArray<string>) =>
	left.length === right.length && left.every((uid, index) => uid === right[index]);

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
	const project = useEditorProject();
	const { error, loaded, loading, pending, runFn } = collection;
	const [newResourceUids, setNewResourceUidsFn] = useState(defaultResourceUids);
	const [editResourceUids, setEditResourceUidsFn] = useState<ReadonlyArray<string>>([]);
	const [newItemUids, setNewItemUidsFn] = useState(defaultItemUids);
	const [editItemUids, setEditItemUidsFn] = useState<ReadonlyArray<string>>([]);
	const [editContent, setEditContentFn] = useState("");
	const [editingNote, setEditingNoteFn] = useState<NoteSchema.Type>();
	const [newContent, setNewContentFn] = useState("");
	const editingNoteId = editingNote?.noteId;

	const newContentLength = newContent.trim().length;
	const editContentLength = editContent.trim().length;
	const canCreate =
		loaded && !pending && newContentLength > 0 && newContentLength <= NoteContentMaxLength;
	const canSaveEdit =
		!pending && editContentLength > 0 && editContentLength <= NoteContentMaxLength;
	const newDirty =
		newContent.length > 0 ||
		!sameUidsFn(newItemUids, defaultItemUids) ||
		!sameUidsFn(newResourceUids, defaultResourceUids);
	const editDirty =
		editingNote !== undefined &&
		(editContent !== editingNote.content ||
			!sameUidsFn(editItemUids, editingNote.itemUids) ||
			!sameUidsFn(editResourceUids, editingNote.resourceUids));
	const editingNoteUnavailable =
		editingNote !== undefined && !notes.some((note) => note.noteId === editingNote.noteId);

	useEffect(() => {
		// A refreshed list can lose an edit's source without owning its local draft.
		// Only pristine, settled edits may close implicitly; Save retains the original timestamp.
		if (!loaded || pending || editDirty || !editingNoteUnavailable) return;
		setEditingNoteFn(undefined);
		setEditContentFn("");
	}, [
		editDirty,
		editingNoteUnavailable,
		loaded,
		pending,
	]);

	const dirtyRef = useRef(newDirty || editDirty);
	dirtyRef.current = newDirty || editDirty;
	const persistNewFn = async () => {
		if (!canCreate) return false;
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
			dirtyRef.current = editDirty;
			setNewContentFn("");
			setNewItemUidsFn(defaultItemUids);
			setNewResourceUidsFn(defaultResourceUids);
			return true;
		} catch {
			return false;
		}
	};
	const startEditFn = (note: NoteSchema.Type) => {
		setEditingNoteFn(note);
		setEditContentFn(note.content);
		setEditItemUidsFn(note.itemUids);
		setEditResourceUidsFn(note.resourceUids);
	};
	const cancelEditFn = () => {
		if (pending) return;
		setEditingNoteFn(undefined);
		setEditContentFn("");
	};
	const persistEditFn = async () => {
		if (!canSaveEdit || editingNote === undefined) return false;
		try {
			await runFn({
				action: "update",
				noteId: editingNote.noteId,
				content: editContent,
				resourceUids: [
					...editResourceUids,
				],
				itemUids: [
					...editItemUids,
				],
				expectedUpdatedAtMs: editingNote.updatedAtMs,
			});
			dirtyRef.current = newDirty;
			setEditingNoteFn(undefined);
			setEditContentFn("");
			return true;
		} catch {
			return false;
		}
	};
	useEditorUnsavedChangesRegistration({
		id: JSON.stringify([
			"notes",
			project.projectId,
			requiredCurrentItemUid,
			requiredCurrentResourceUid,
			resourceType,
		]),
		isDirtyFn: () => dirtyRef.current,
		isValidFn: () => (!newDirty || canCreate) && (!editDirty || canSaveEdit),
		ownsRouteFn: (location) => {
			if (requiredCurrentItemUid !== undefined)
				return (
					location.routeId ===
						"/editor/$projectId/editor/items/$itemUid/detail/$sectionId" &&
					location.params.projectId === project.projectId &&
					location.params.itemUid === requiredCurrentItemUid &&
					location.params.sectionId === "notes"
				);
			if (requiredCurrentResourceUid !== undefined)
				return (
					location.routeId ===
						(resourceType === "image"
							? "/editor/$projectId/images/$resourceUid/detail/notes"
							: "/editor/$projectId/artwork/$resourceUid/detail/notes") &&
					location.params.projectId === project.projectId &&
					location.params.resourceUid === requiredCurrentResourceUid
				);
			return (
				location.routeId === "/editor/$projectId/notes" &&
				location.params.projectId === project.projectId
			);
		},
		discardFn: () => {
			dirtyRef.current = false;
			setNewContentFn("");
			setNewItemUidsFn(defaultItemUids);
			setNewResourceUidsFn(defaultResourceUids);
			setEditingNoteFn(undefined);
			setEditContentFn("");
		},
		saveFn: async () => {
			// One Notes surface can hold both drafts; serialize their writes through its command Atom.
			if (editDirty && !(await persistEditFn())) return false;
			if (newDirty && !(await persistNewFn())) return false;
			dirtyRef.current = false;
			return true;
		},
	});
	const removeFn = (note: NoteSchema.Type) => {
		if (pending) return;
		void runFn({
			action: "delete",
			noteId: note.noteId,
			expectedUpdatedAtMs: note.updatedAtMs,
		}).catch(() => undefined);
	};
	const unlinkFn = (note: NoteSchema.Type, itemUid: string) => {
		if (pending || editingNote !== undefined) return;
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
		if (pending || editingNote !== undefined) return;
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
		if (pending) return;
		void runFn({
			action: "load",
		}).catch(() => undefined);
	};

	return {
		cancelEditFn,
		canCreate,
		canSaveEdit,
		createFn: () => void persistNewFn(),
		editContent,
		editItemUids,
		editResourceUids,
		editingNoteUnavailable,
		...(editingNoteId === undefined
			? {}
			: {
					editingNoteId,
				}),
		...(error === undefined
			? {}
			: {
					error,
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
		removeFn,
		retryFn,
		saveEditFn: () => void persistEditFn(),
		setEditContentFn,
		setEditItemUidsFn,
		setEditResourceUidsFn,
		setNewResourceUidsFn,
		unlinkResourceFn,
		setNewItemUidsFn,
		unlinkFn,
		setNewContentFn,
		startEditFn,
	};
};
