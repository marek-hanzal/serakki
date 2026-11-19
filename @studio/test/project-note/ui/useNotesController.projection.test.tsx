// @vitest-environment jsdom

import { act } from "react";
import { expect, it } from "vitest";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { createFixtureFn, initialNote } from "./useNotesController.projection.test/fixture";

it("pins the last pristine tuple during background work, then edits the fresh tuple and timestamp together", async () => {
	const f = await createFixtureFn();
	const published = {
		...initialNote,
		content: "Published",
		itemUids: [
			102,
		],
		resourceUids: [
			403,
		],
		updatedAtMs: 8,
	};
	f.state.notes = [
		published,
	];
	await f.renderFn();
	expect(f.readFn().editContent).toBe("Published");
	f.state.pending = true;
	f.state.notes = [
		{
			...published,
			content: "Refreshed",
			itemUids: [],
			resourceUids: [],
			updatedAtMs: 9,
		},
	];
	await f.renderFn();
	expect(f.readFn()).toMatchObject({
		editContent: "Published",
		editItemUids: [
			102,
		],
		editResourceUids: [
			403,
		],
		canSaveEdit: false,
	});
	f.state.pending = false;
	await f.renderFn();
	expect(f.readFn()).toMatchObject({
		editContent: "Refreshed",
		editItemUids: [],
		editResourceUids: [],
	});
	await act(async () => {
		f.readFn().setEditContentFn("Local");
		f.readFn().setEditItemUidsFn([
			101,
		]);
		f.readFn().setEditResourceUidsFn([
			402,
		]);
	});
	await act(async () => f.readFn().saveEditFn());
	expect(f.runFn).toHaveBeenCalledExactlyOnceWith({
		action: "update",
		noteId: initialNote.noteId,
		content: "Local",
		itemUids: [
			101,
		],
		resourceUids: [
			402,
		],
		expectedUpdatedAtMs: 9,
	});
});

it("releases a complete exact revert to the current source instead of retaining a clean stale draft", async () => {
	const f = await createFixtureFn();
	await act(async () => {
		f.readFn().setEditContentFn("Local");
		f.readFn().setEditItemUidsFn([]);
		f.readFn().setEditResourceUidsFn([]);
	});
	f.state.notes = [
		{
			...initialNote,
			content: "External",
			itemUids: [
				102,
			],
			resourceUids: [
				403,
			],
			updatedAtMs: 10,
		},
	];
	await f.renderFn();
	expect(f.readFn()).toMatchObject({
		editContent: "Local",
		editItemUids: [],
		editResourceUids: [],
	});
	await act(async () => {
		f.readFn().setEditContentFn(initialNote.content);
		f.readFn().setEditItemUidsFn(initialNote.itemUids);
		f.readFn().setEditResourceUidsFn(initialNote.resourceUids);
	});
	expect(f.owner.getSnapshotFn().hasDirtySession).toBe(false);
	expect(f.readFn()).toMatchObject({
		editContent: "External",
		editItemUids: [
			102,
		],
		editResourceUids: [
			403,
		],
	});
	await act(async () => f.readFn().setEditContentFn("After revert"));
	await act(async () => f.readFn().saveEditFn());
	expect(f.runFn).toHaveBeenCalledExactlyOnceWith({
		action: "update",
		noteId: initialNote.noteId,
		content: "After revert",
		itemUids: [
			102,
		],
		resourceUids: [
			403,
		],
		expectedUpdatedAtMs: 10,
	});
});

it("keeps an admitted pristine Save snapshot despite a rejected duplicate, and settles after deletion", async () => {
	const f = await createFixtureFn();
	let releaseFn: () => void = () => undefined;
	f.runFn.mockImplementationOnce(
		() =>
			new Promise<void>((resolveFn) => {
				releaseFn = resolveFn;
			}),
	);
	await act(async () => {
		f.readFn().saveEditFn();
		f.readFn().saveEditFn();
	});
	expect(f.runFn).toHaveBeenCalledTimes(1);
	f.state.notes = [
		{
			...initialNote,
			content: "External",
			itemUids: [],
			resourceUids: [],
			updatedAtMs: 11,
		},
	];
	await f.renderFn();
	// A rejected duplicate must not release the accepted input even before Atom waiting publishes.
	expect(f.readFn().editContent).toBe(initialNote.content);
	f.state.pending = true;
	await f.renderFn();
	expect(f.readFn()).toMatchObject({
		editContent: initialNote.content,
		editItemUids: initialNote.itemUids,
		editResourceUids: initialNote.resourceUids,
	});
	f.state.notes = [];
	await f.renderFn();
	await act(async () => releaseFn());
	expect(f.readFn().editingNoteId).toBeUndefined();
	expect(f.owner.getSnapshotFn().hasDirtySession).toBe(false);
});

it("retains the admitted pristine tuple through conflict confirmation after a scoped unlink", async () => {
	const f = await createFixtureFn();
	f.state.notes = [
		{
			...initialNote,
			content: "Unlinked externally",
			itemUids: [],
			resourceUids: [],
			updatedAtMs: 12,
		},
	];
	f.state.scoped = false;
	f.runFn.mockRejectedValueOnce(
		new ProjectRepositoryError({
			operation: "update-note",
			reason: "revision-conflict",
			message: "Changed",
		}),
	);
	await act(async () => f.readFn().saveEditFn());
	expect(f.readFn().confirmation).toBeDefined();
	expect(f.readFn()).toMatchObject({
		editingNoteId: initialNote.noteId,
		editContent: initialNote.content,
		editItemUids: initialNote.itemUids,
		editResourceUids: initialNote.resourceUids,
		editingNoteUnavailable: true,
	});
	await act(async () => f.readFn().saveEditFn());
	expect(f.runFn).toHaveBeenCalledTimes(1);
	expect(f.readFn().editContent).toBe(initialNote.content);
	await act(async () => f.readFn().confirmation?.saveFn());
	expect(f.runFn).toHaveBeenLastCalledWith({
		action: "update",
		noteId: initialNote.noteId,
		content: initialNote.content,
		itemUids: initialNote.itemUids,
		resourceUids: initialNote.resourceUids,
		expectedUpdatedAtMs: 12,
	});
	expect(f.readFn().editingNoteId).toBeUndefined();
});

it("releases both unlink actions after cancelling a note with a numeric ID", async () => {
	const note = {
		...initialNote,
		noteId: 20005,
	};
	const f = await createFixtureFn(note);
	await act(async () => f.readFn().cancelEditFn());
	expect(f.readFn().editingNoteId).toBeUndefined();
	await act(async () => f.readFn().unlinkFn(note, 101));
	await act(async () => f.readFn().unlinkResourceFn(note, 402));
	expect(f.runFn).toHaveBeenCalledTimes(2);
	expect(f.runFn).toHaveBeenNthCalledWith(1, {
		action: "update",
		noteId: 20005,
		content: note.content,
		itemUids: [],
		resourceUids: note.resourceUids,
		expectedUpdatedAtMs: 1,
	});
	expect(f.runFn).toHaveBeenNthCalledWith(2, {
		action: "update",
		noteId: 20005,
		content: note.content,
		itemUids: note.itemUids,
		resourceUids: [],
		expectedUpdatedAtMs: 1,
	});
});
