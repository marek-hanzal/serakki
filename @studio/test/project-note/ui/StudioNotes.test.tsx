// @vitest-environment jsdom
import { changeTextarea, click, renderNotes } from "./StudioNotes.test/fixture";
import { studioNotesTestState as state } from "~test/project-note/support/StudioNotesFixture";
import { describe, expect, it } from "vitest";

describe("StudioNotes", () => {
	it("creates from an item tab with its required UID and unlinks only that relationship", async () => {
		const container = await renderNotes(101);
		const requiredUnlink = container.querySelector<HTMLButtonElement>(
			'[data-ui="StudioNoteUnlinkItem"]',
		);
		expect(requiredUnlink?.disabled).toBe(true);
		const composer = container.querySelector<HTMLTextAreaElement>("textarea");
		if (composer === null) throw new Error("Missing composer.");
		await changeTextarea(composer, "Water design");
		await click(container.querySelector('[data-ui="StudioSearchComboboxInput"]'));
		await click(document.querySelector('[data-ui="StudioSearchComboboxOption"]'));
		await click(
			[
				...container.querySelectorAll("button"),
			].find((button) => button.textContent === "Create note") ?? null,
		);
		const created = state.notes[0];
		expect(created.itemUids).toEqual([
			101,
			102,
		]);
		expect(container.querySelectorAll('[data-ui="StudioNote"]')).toHaveLength(1);
		await click(
			container.querySelector('[data-ui="StudioNote"] [data-ui="StudioNoteUnlinkItem"]'),
		);
		expect(container.querySelector('[data-ui="StudioNote"]')).toBeNull();
		expect(state.notes[0]).toMatchObject({
			noteId: created.noteId,
			content: created.content,
			itemUids: [
				102,
			],
			createdAtMs: created.createdAtMs,
		});
		expect(state.notes[0].updatedAtMs).toBeGreaterThan(created.updatedAtMs);
	});
});
