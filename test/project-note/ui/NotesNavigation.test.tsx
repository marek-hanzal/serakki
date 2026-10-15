// @vitest-environment jsdom

import { act } from "react";
import { expect, it } from "vitest";
import { editorNotesTestState as state } from "~test/project-note/support/EditorNotesFixture";
import { createFixtureFn } from "./NotesNavigation.test/fixture";

it.each([
	"create",
	"edit",
] as const)("guards an unsaved Notes %s draft before routed departure", async (mode) => {
	const fixture = await createFixtureFn();
	if (mode === "edit") await fixture.editFn();
	await fixture.changeFn(mode, "Unsaved important note");
	let navigation: Promise<void> | undefined;
	await act(async () => {
		navigation = fixture.router.navigate({
			to: "/desktop/studio/$projectId/editor/items/list",
			params: {
				projectId: "project-one",
			},
		});
	});
	expect(fixture.owner.getSnapshotFn().promptOpen).toBe(true);
	expect(fixture.router.state.location.pathname).toBe("/desktop/studio/project-one/notes");
	await act(async () => fixture.owner.decideFn("cancel"));
	expect(fixture.fieldFn(mode).value).toBe("Unsaved important note");
	await act(async () => {
		navigation = fixture.router.navigate({
			to: "/desktop/studio/$projectId/editor/items/list",
			params: {
				projectId: "project-one",
			},
		});
	});
	await act(async () => fixture.owner.decideFn("discard"));
	await act(async () => {
		await navigation;
	});
	expect(fixture.router.state.location.pathname).toBe(
		"/desktop/studio/project-one/editor/items/list",
	);
	expect(state.notes.map((note) => note.content)).toEqual([
		"Existing note",
	]);
});

it("saves edited links and the composer in order, retaining the remaining draft after a failed leave save", async () => {
	const fixture = await createFixtureFn();
	await fixture.editFn();
	await act(async () =>
		fixture.host
			.querySelector<HTMLButtonElement>(
				'[data-ui="EditorNote"] [data-ui="EditorNoteUnlinkItem"]',
			)!
			.click(),
	);
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(true);
	await fixture.changeFn("create", "New draft");
	state.createFailures = 1;
	let navigation: Promise<void> | undefined;
	await act(async () => {
		navigation = fixture.router.navigate({
			to: "/desktop/studio/$projectId/editor/items/list",
			params: {
				projectId: "project-one",
			},
		});
	});
	await act(async () => fixture.owner.decideFn("save"));
	expect(fixture.owner.getSnapshotFn().error).toBeDefined();
	expect(fixture.owner.getSnapshotFn().promptOpen).toBe(true);
	expect(fixture.router.state.location.pathname).toBe("/desktop/studio/project-one/notes");
	expect(fixture.fieldFn("create").value).toBe("New draft");
	expect(state.notes).toHaveLength(1);
	expect(state.notes[0]).toMatchObject({
		noteId: "note-one",
		itemUids: [],
		content: "Existing note",
	});
	await act(async () => fixture.owner.decideFn("save"));
	await act(async () => {
		await navigation;
	});
	expect(fixture.router.state.location.pathname).toBe(
		"/desktop/studio/project-one/editor/items/list",
	);
	expect(state.notes.map((note) => note.content)).toEqual([
		"New draft",
		"Existing note",
	]);
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
});
