// @vitest-environment jsdom
import {
	clickFn,
	createNoteFn,
	renderNotes,
	selectLinkFn,
	setContentFn,
} from "./ResourceNotes.test/fixture";
import { describe, expect, it } from "vitest";
import { studioNotesTestState as state } from "~test/project-note/support/StudioNotesFixture";

describe("resource Notes", () => {
	it("retains mixed links after failed creation and removes only the current resource link", async () => {
		state.createFailures = 1;
		const container = await renderNotes();
		expect(
			container.querySelector<HTMLButtonElement>('[data-ui="StudioNoteUnlinkResource"]')
				?.disabled,
		).toBe(true);
		await setContentFn(container, "Art direction");
		await selectLinkFn(container, "Resource", "asset-wood");
		await selectLinkFn(container, "Item", "Water");
		await createNoteFn(container);
		expect(state.notes).toHaveLength(0);
		expect(container.querySelector("textarea")?.value).toBe("Art direction");
		expect(container.querySelectorAll('[data-ui="StudioNoteResourceLinks"] a')).toHaveLength(2);
		await createNoteFn(container);
		const created = state.notes[0];
		expect(created).toMatchObject({
			itemUids: [
				101,
			],
			resourceUids: [
				402,
				403,
			],
			content: "Art direction",
		});
		expect(container.querySelectorAll('[data-ui="StudioNote"]')).toHaveLength(1);
		await clickFn(
			container.querySelector('[data-ui="StudioNote"] [data-ui="StudioNoteUnlinkResource"]'),
		);
		expect(container.querySelector('[data-ui="StudioNote"]')).toBeNull();
		expect(state.notes[0]).toMatchObject({
			noteId: created.noteId,
			createdAtMs: created.createdAtMs,
			content: created.content,
			itemUids: [
				101,
			],
			resourceUids: [
				403,
			],
		});
	});

	it("keeps missing resource relationships visible and removable without a dangling navigation target", async () => {
		state.notes = [
			{
				noteId: 999991,
				projectId: "project-one",
				content: "Retained idea",
				itemUids: [],
				resourceUids: [
					999994,
				],
				createdAtMs: 1,
				updatedAtMs: 1,
			},
		];
		const container = await renderNotes(true);
		expect(
			container.querySelector('[data-ui="StudioNoteMissingResource"]')?.textContent,
		).toContain("999994");
		expect(
			container.querySelector('[data-ui="StudioNote"] [data-ui="StudioNoteResourceLinks"] a'),
		).toBeNull();
		await clickFn(
			container.querySelector('[data-ui="StudioNote"] [data-ui="StudioNoteUnlinkResource"]'),
		);
		expect(state.notes[0]).toMatchObject({
			noteId: 999991,
			resourceUids: [],
			content: "Retained idea",
		});
	});
});
