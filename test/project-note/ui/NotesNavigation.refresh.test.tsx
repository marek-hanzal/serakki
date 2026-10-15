// @vitest-environment jsdom

import { act } from "react";
import { expect, it, vi } from "vitest";
import { editorNotesTestState as state } from "~test/project-note/support/EditorNotesFixture";
import { createFixtureFn } from "./NotesNavigation.test/fixture";

it("retains a deleted note's draft and links with Save disabled through guarded departure", async () => {
	const fixture = await createFixtureFn();
	await fixture.editFn();
	await fixture.changeFn("edit", "MY UNSAVED LOCAL WORK");
	await act(async () =>
		fixture.host
			.querySelector<HTMLButtonElement>(
				'[data-ui="EditorNote"] [data-ui="EditorNoteUnlinkItem"]',
			)!
			.click(),
	);
	state.notes = [];
	await fixture.refreshFn();
	expect(fixture.fieldFn("edit")?.value).toBe("MY UNSAVED LOCAL WORK");
	expect(
		fixture.host.querySelectorAll('[data-ui="EditorNote"] [data-ui="EditorNoteItemLink"]'),
	).toHaveLength(0);
	expect(
		fixture.host.querySelectorAll(
			'[data-ui="EditorNote"] [data-ui="EditorNoteResourceLinks"] a',
		),
	).toHaveLength(1);
	expect(fixture.host.querySelector('[data-ui="EditorNoteUnavailable"]')).not.toBeNull();
	expect(fixture.owner.getSnapshotFn()).toMatchObject({
		hasDirtySession: true,
		promptOpen: false,
	});
	const beforeUpdateFn = vi.fn();
	state.beforeUpdateFn = beforeUpdateFn;
	expect(
		Array.from(
			fixture.host.querySelectorAll<HTMLButtonElement>('[data-ui="EditorNote"] button'),
		).find((button) => button.textContent === "Save")?.disabled,
	).toBe(true);
	await fixture.clickNoteFn("Save");
	expect(beforeUpdateFn).not.toHaveBeenCalled();
	expect(state.notes).toEqual([]);
	expect(fixture.fieldFn("edit").value).toBe("MY UNSAVED LOCAL WORK");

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
	await act(async () => fixture.owner.decideFn("save"));
	expect(fixture.owner.getSnapshotFn()).toMatchObject({
		hasDirtySession: true,
		promptOpen: true,
		canSave: false,
	});
	expect(fixture.owner.getSnapshotFn().error).toBeUndefined();
	expect(fixture.router.state.location.pathname).toBe("/desktop/studio/project-one/notes");
	await act(async () => fixture.owner.decideFn("cancel"));
	expect(fixture.fieldFn("edit").value).toBe("MY UNSAVED LOCAL WORK");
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
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
	expect(state.notes).toEqual([]);
});

it("retains a link-only draft after deletion until explicit Cancel edit", async () => {
	const fixture = await createFixtureFn();
	await fixture.editFn();
	await act(async () =>
		fixture.host
			.querySelector<HTMLButtonElement>(
				'[data-ui="EditorNote"] [data-ui="EditorNoteUnlinkResource"]',
			)!
			.click(),
	);
	state.notes = [];
	await fixture.refreshFn();
	expect(fixture.fieldFn("edit")?.value).toBe("Existing note");
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(true);
	expect(
		fixture.host.querySelectorAll(
			'[data-ui="EditorNote"] [data-ui="EditorNoteResourceLinks"] a',
		),
	).toHaveLength(0);
	expect(
		fixture.host.querySelectorAll('[data-ui="EditorNote"] [data-ui="EditorNoteItemLink"]'),
	).toHaveLength(1);
	await fixture.clickNoteFn("Cancel edit");
	expect(fixture.host.querySelector('[data-ui="EditorNote"]')).toBeNull();
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
});

it.each([
	"item",
	"resource",
] as const)("keeps a scoped %s draft without overwriting an external unlink", async (scope) => {
	const fixture = await createFixtureFn(scope);
	await fixture.editFn();
	await fixture.changeFn("edit", "Local linked draft");
	const previous = state.notes[0]!;
	state.notes = [
		{
			...previous,
			itemUids: scope === "item" ? [] : previous.itemUids,
			resourceUids: scope === "resource" ? [] : previous.resourceUids,
			updatedAtMs: 2,
		},
	];
	await fixture.refreshFn();
	expect(fixture.fieldFn("edit")?.value).toBe("Local linked draft");
	expect(fixture.host.querySelector('[data-ui="EditorNoteUnavailable"]')).not.toBeNull();
	expect(
		fixture.host.querySelectorAll('[data-ui="EditorNote"] [data-ui="EditorNoteItemLink"]'),
	).toHaveLength(1);
	expect(
		fixture.host.querySelectorAll(
			'[data-ui="EditorNote"] [data-ui="EditorNoteResourceLinks"] a',
		),
	).toHaveLength(1);
	await fixture.clickNoteFn("Save");
	const cancel = fixture.host.querySelector<HTMLButtonElement>(
		'[data-ui="EditorDraftConflictDialog"] button',
	);
	if (cancel === null) throw new Error("Missing conflict confirmation.");
	await act(async () => cancel.click());
	expect(state.notes).toEqual([
		{
			...previous,
			itemUids: scope === "item" ? [] : previous.itemUids,
			resourceUids: scope === "resource" ? [] : previous.resourceUids,
			updatedAtMs: 2,
		},
	]);
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(true);
	await fixture.clickNoteFn("Cancel edit");
	expect(fixture.host.querySelector('[data-ui="EditorNote"]')).toBeNull();
});

it("cleans up an unchanged edit when its note disappears", async () => {
	const fixture = await createFixtureFn();
	await fixture.editFn();
	state.notes = [];
	await fixture.refreshFn();
	expect(fixture.host.querySelector('[data-ui="EditorNote"]')).toBeNull();
	expect(fixture.host.querySelector('[data-ui="EditorNoteUnavailable"]')).toBeNull();
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
});

it("keeps the original save precondition when an external update leaves the same note in the list", async () => {
	const fixture = await createFixtureFn();
	await fixture.editFn();
	await fixture.changeFn("edit", "Local draft");
	await act(async () =>
		fixture.host
			.querySelector<HTMLButtonElement>(
				'[data-ui="EditorNote"] [data-ui="EditorNoteUnlinkItem"]',
			)!
			.click(),
	);
	const updated = {
		...state.notes[0]!,
		content: "External work",
		itemUids: [
			"wood",
		],
		updatedAtMs: 2,
	};
	state.notes = [
		updated,
	];
	await fixture.refreshFn();
	expect(fixture.fieldFn("edit").value).toBe("Local draft");
	expect(fixture.host.querySelector('[data-ui="EditorNoteUnavailable"]')).toBeNull();
	await fixture.clickNoteFn("Save");
	const cancel = fixture.host.querySelector<HTMLButtonElement>(
		'[data-ui="EditorDraftConflictDialog"] button',
	);
	if (cancel === null) throw new Error("Missing conflict confirmation.");
	await act(async () => cancel.click());
	expect(state.notes).toEqual([
		updated,
	]);
	expect(
		fixture.host.querySelector('[data-ui="EditorNote"] [data-ui="EditorNoteItemLink"]'),
	).toBeNull();
	expect(fixture.fieldFn("edit").value).toBe("Local draft");
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(true);
});

it("rebases a pristine edit and its freshness precondition to the canonical external update", async () => {
	const fixture = await createFixtureFn();
	await fixture.editFn();
	state.notes = [
		{
			...state.notes[0]!,
			content: "External work",
			itemUids: [
				"wood",
			],
			resourceUids: [],
			updatedAtMs: 8,
		},
	];
	await fixture.refreshFn();
	expect(fixture.fieldFn("edit").value).toBe("External work");
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
	expect(
		fixture.host.querySelector('[data-ui="EditorNote"] [data-ui="EditorNoteItemLink"]')
			?.textContent,
	).toContain("Timber");
	expect(
		fixture.host.querySelector('[data-ui="EditorNote"] [data-ui="EditorNoteResourceLinks"]'),
	).toBeNull();
	await fixture.changeFn("edit", "Local work after refresh");
	await fixture.clickNoteFn("Save");
	expect(state.notes[0]).toMatchObject({
		content: "Local work after refresh",
		itemUids: [
			"wood",
		],
		resourceUids: [],
	});
	expect(fixture.host.querySelector('[data-ui="EditorNote"] textarea')).toBeNull();
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
});

it("retains the draft after a pending Save loses to an external delete and deferred refresh", async () => {
	const fixture = await createFixtureFn();
	await fixture.editFn();
	await fixture.changeFn("edit", "In-flight local work");
	let releaseFn: () => void = () => undefined;
	const gate = new Promise<void>((resolveFn) => {
		releaseFn = resolveFn;
	});
	const beforeUpdateFn = vi.fn(() => gate);
	state.beforeUpdateFn = beforeUpdateFn;
	try {
		await fixture.clickNoteFn("Save");
		expect(beforeUpdateFn).toHaveBeenCalledTimes(1);
		expect(fixture.fieldFn("edit").disabled).toBe(true);
		state.notes = [];
		await fixture.refreshFn();
		expect(fixture.fieldFn("edit").value).toBe("In-flight local work");
		await act(async () => releaseFn());
		await vi.waitFor(() => expect(fixture.host.textContent).toContain("does not exist"));
		expect(fixture.fieldFn("edit")?.value).toBe("In-flight local work");
		expect(fixture.fieldFn("edit").disabled).toBe(false);
		expect(fixture.host.querySelector('[data-ui="EditorNoteUnavailable"]')).not.toBeNull();
		expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(true);
		expect(state.notes).toEqual([]);
	} finally {
		await act(async () => releaseFn());
		state.beforeUpdateFn = undefined;
	}
});

it("closes a successfully saved edit that removes its own scope link", async () => {
	const fixture = await createFixtureFn("resource");
	await fixture.editFn();
	await fixture.changeFn("edit", "Saved elsewhere");
	await act(async () =>
		fixture.host
			.querySelector<HTMLButtonElement>(
				'[data-ui="EditorNote"] [data-ui="EditorNoteUnlinkResource"]',
			)!
			.click(),
	);
	await fixture.clickNoteFn("Save");
	await fixture.refreshFn();
	expect(state.notes[0]).toMatchObject({
		content: "Saved elsewhere",
		resourceUids: [],
		itemUids: [
			"water",
		],
	});
	expect(fixture.host.querySelector('[data-ui="EditorNote"]')).toBeNull();
	expect(fixture.host.querySelector('[data-ui="EditorNoteUnavailable"]')).toBeNull();
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
});

it("saves a retained Notes draft after explicit confirmation of its fresh timestamp", async () => {
	const fixture = await createFixtureFn();
	await fixture.editFn();
	await fixture.changeFn("edit", "Confirmed local note");
	state.notes = [
		{
			...state.notes[0]!,
			content: "Agent note",
			updatedAtMs: 5,
		},
	];
	await fixture.refreshFn();
	await fixture.clickNoteFn("Save");
	const save = Array.from(
		fixture.host.querySelectorAll<HTMLButtonElement>(
			'[data-ui="EditorDraftConflictDialog"] button',
		),
	).find((button) => button.textContent === "Save");
	if (save === undefined) throw new Error("Missing conflict Save.");
	await act(async () => save.click());
	expect(state.notes[0]?.content).toBe("Confirmed local note");
	expect(state.notes[0]?.updatedAtMs).toBeGreaterThan(5);
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
});

it("reports a stale row unlink instead of hiding its typed revision failure", async () => {
	const fixture = await createFixtureFn();
	state.notes = [
		{
			...state.notes[0]!,
			updatedAtMs: 5,
		},
	];
	const unlink = fixture.host.querySelector<HTMLButtonElement>(
		'[data-ui="EditorNote"] [data-ui="EditorNoteUnlinkItem"]',
	);
	if (unlink === null) throw new Error("Missing Note unlink.");
	await act(async () => unlink.click());
	expect(fixture.host.textContent).toContain("changed after it was read");
	expect(state.notes[0]?.itemUids).toContain("water");
});
