// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { mountFormFn, projectFn, template } from "./TemplatePublication.test/fixture";

vi.mock("~/authoring-form/ui/EditorItemThumbnail", () => ({
	EditorItemThumbnail: () => null,
}));

vi.mock("~/authoring-form/ui/EditorItemSearchThumbnail", () => ({
	EditorItemSearchThumbnail: () => null,
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
let fixture: Awaited<ReturnType<typeof mountFormFn>> | undefined;
beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
afterEach(async () => {
	await fixture?.cleanupFn();
	fixture = undefined;
});

it("retires a pending placement when MCP shrinks a pristine Template and saves a fresh choice against the published revision", async () => {
	fixture = await mountFormFn();
	const mounted = fixture;
	await mounted.sectionFn("board");
	const cellFn = (x: number) => {
		const cell = mounted.host.querySelector<HTMLButtonElement>(
			`[data-board-grid-cell][data-x="${x}"][data-y="0"]`,
		);
		if (cell === null) throw new Error("Missing board cell.");
		return cell;
	};
	await act(async () => cellFn(2).click());
	expect(mounted.host.querySelector('[data-ui="EditorBoardItemPicker"]')).not.toBeNull();
	await mounted.publishFn(
		projectFn(2, [
			{
				...template,
				width: 2,
			},
		]),
	);
	expect(mounted.host.querySelector('[data-ui="EditorBoardItemPicker"]')).toBeNull();
	const saveFn = () => {
		const save = mounted.host.querySelector<HTMLButtonElement>('[data-action="save changes"]');
		if (save === null) throw new Error("Missing template Save.");
		return save;
	};
	expect(saveFn().disabled).toBe(true);
	await act(async () => cellFn(1).click());
	const option = mounted.host.querySelector<HTMLButtonElement>('button[data-item-uid="water"]');
	if (option === null) throw new Error("Missing current item choice.");
	await act(async () => option.click());
	await act(async () => saveFn().click());
	expect(mounted.replaceConfigFn).toHaveBeenCalledOnce();
	expect(mounted.replaceConfigFn.mock.lastCall?.[0]).toMatchObject({
		expectedRevision: 2,
		config: {
			templates: [
				{
					width: 2,
					board: [
						{
							itemUid: "water",
							x: 0,
							y: 0,
						},
						{
							itemUid: "water",
							x: 1,
							y: 0,
						},
					],
				},
			],
		},
	});
});
