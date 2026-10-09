// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { ElectronRendererLayer } from "~/application-runtime/layer/ElectronRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { mountFormFn, projectFn, template } from "./TemplatePublication.test/fixture";

vi.mock("~/authoring-form/ui/EditorItemThumbnail", () => ({
	EditorItemThumbnail: () => null,
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
let fixture: Awaited<ReturnType<typeof mountFormFn>> | undefined;
beforeAll(() => Effect.runSync(RendererRuntime.installFx(ElectronRendererLayer)));
afterAll(() => RendererRuntime.dispose());
afterEach(async () => {
	await fixture?.cleanupFn();
	fixture = undefined;
});

const projectWithCellFn = (revision: number, itemUid: string) => {
	const project = projectFn(revision, [
		{
			...template,
			board: [
				{
					itemUid,
					x: 0,
					y: 0,
				},
				{
					itemUid: "water",
					x: 2,
					y: 0,
				},
			],
		},
	]);
	const raw = serializeGameConfigFn(project.config);
	return {
		...project,
		config: prepareGameConfigFn({
			...raw,
			items: {
				...raw.items,
				wood: {
					...raw.items.water!,
					uid: "wood",
					title: "Remote Wood",
				},
			},
		}),
	};
};

const pointerFn = (target: EventTarget, type: string, clientX: number) => {
	const event = new MouseEvent(type, {
		bubbles: true,
		cancelable: true,
		button: 0,
		metaKey: true,
		clientX,
		clientY: 0,
	});
	Object.defineProperty(event, "pointerId", {
		value: 1,
	});
	target.dispatchEvent(event);
};

it("preserves MCP-published Template cells when an older drag finishes before Save", async () => {
	fixture = await mountFormFn({
		project: projectWithCellFn(1, "water"),
	});
	const mounted = fixture;
	await mounted.sectionFn("board");
	const cellFn = (x: number) => {
		const cell = mounted.host.querySelector<HTMLButtonElement>(
			`[data-board-grid-cell][data-x="${x}"][data-y="0"]`,
		);
		if (cell === null) throw new Error("Missing board cell.");
		return cell;
	};
	await act(async () => {
		pointerFn(cellFn(0), "pointerdown", 0);
		pointerFn(cellFn(1), "pointermove", 20);
	});
	expect(mounted.host.querySelector('[data-ui="EditorBoardGridDragPreview"]')).not.toBeNull();
	await mounted.publishFn(projectWithCellFn(2, "wood"));
	expect(cellFn(0).title).toBe("Remote Wood");
	await act(async () => {
		pointerFn(cellFn(1), "pointermove", 30);
		pointerFn(cellFn(1), "pointerup", 30);
		cellFn(1).click();
	});
	expect(mounted.host.querySelector('[data-ui="EditorBoardItemPicker"]')).toBeNull();
	const save = Array.from(mounted.host.querySelectorAll<HTMLButtonElement>("button")).find(
		(button) => button.textContent === "Save",
	);
	if (save === undefined) throw new Error("Missing Save button.");
	expect(save.disabled).toBe(true);
	await act(async () => save.click());
	expect(mounted.replaceConfigFn).not.toHaveBeenCalled();
	// A new gesture owns the published snapshot and can still be saved normally.
	await act(async () => {
		pointerFn(cellFn(2), "pointerdown", 40);
		pointerFn(cellFn(1), "pointermove", 60);
		pointerFn(cellFn(1), "pointerup", 60);
	});
	await act(async () => save.click());
	expect(mounted.host.querySelector('[data-ui="EditorDraftConflictDialog"]')).toBeNull();
	expect(mounted.replaceConfigFn).toHaveBeenCalledOnce();
	const saved = mounted.replaceConfigFn.mock.lastCall?.[0];
	expect(saved?.expectedRevision).toBe(2);
	expect(saved?.config.templates?.[0]).toMatchObject({
		board: [
			{
				itemUid: "wood",
				x: 0,
				y: 0,
			},
			{
				itemUid: "water",
				x: 1,
				y: 0,
			},
		],
	});
});
