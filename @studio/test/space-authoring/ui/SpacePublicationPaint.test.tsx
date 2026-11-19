// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { mountFormFn, projectFn, space } from "./SpacePublication.test/fixture";

vi.mock("~studio/authoring-form/ui/StudioItemThumbnail", () => ({
	StudioItemThumbnail: () => null,
}));
vi.mock("~studio/authoring-form/ui/StudioItemSearchThumbnail", () => ({
	StudioItemSearchThumbnail: () => null,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
let fixture: Awaited<ReturnType<typeof mountFormFn>> | undefined;
beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
afterEach(async () => {
	await fixture?.cleanupFn();
	fixture = undefined;
});

it("keeps masked Items recoverable in the draft and removes them only on Save", async () => {
	fixture = await mountFormFn();
	const mounted = fixture;
	await mounted.publishFn(
		projectFn(2, [
			{
				...space,
				width: 3,
				board: [
					...space.board,
					{
						itemUid: 101,
						x: 2,
						y: 1,
					},
				],
			},
		]),
	);
	await mounted.sectionFn("board");
	const buttonFn = (action: string) => {
		const b = mounted.host.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
		if (b === null) throw new Error(`Missing ${action}.`);
		return b;
	};
	const toolFn = async (tool: string) => {
		const option = document.querySelector<HTMLButtonElement>(
			`[data-action="select board tool ${tool}"]`,
		);
		if (option === null) throw new Error("Missing Tool option.");
		await act(async () => option.click());
	};
	const paintFn = async (x: number) => {
		const cell = mounted.host.querySelector<HTMLButtonElement>(
			`[data-board-grid-cell][data-x="${x}"][data-y="0"]`,
		);
		if (cell === null) throw new Error("Missing board cell.");
		for (const type of [
			"pointerdown",
			"pointerup",
		]) {
			const event = new MouseEvent(type, {
				bubbles: true,
				cancelable: true,
				button: 0,
				buttons: type === "pointerup" || type === "pointercancel" ? 0 : 1,
			});
			Object.defineProperty(event, "pointerId", {
				value: 1,
			});
			await act(async () => cell.dispatchEvent(event));
		}
	};
	await toolFn("disable");
	await paintFn(0);
	expect(buttonFn("save changes").disabled).toBe(false);
	expect(mounted.replaceConfigFn).not.toHaveBeenCalled();
	expect(
		mounted.host.querySelector('[data-x="0"][data-y="0"] [data-ui="StudioBoardGridItem"]'),
	).not.toBeNull();
	await toolFn("enable");
	await paintFn(0);
	expect(
		mounted.host.querySelector('[data-x="0"][data-y="0"] [data-ui="StudioBoardGridItem"]'),
	).not.toBeNull();
	await toolFn("disable");
	await paintFn(0);
	await paintFn(1);
	await paintFn(2);
	await mounted.sectionFn("general");
	await mounted.sectionFn("board");
	await act(async () => buttonFn("save changes").click());
	expect(mounted.replaceConfigFn).toHaveBeenCalledOnce();
	const saved = mounted.replaceConfigFn.mock.lastCall?.[0];
	expect(saved).toMatchObject({
		expectedRevision: 2,
		config: {
			spaces: [
				{
					width: 3,
					mask: [
						{
							x: 0,
							y: 0,
						},
						{
							x: 1,
							y: 0,
						},
						{
							x: 2,
							y: 0,
						},
					],
					board: [
						{
							itemUid: 101,
							x: 2,
							y: 1,
						},
					],
				},
			],
		},
	});
	await mounted.sectionFn("board");
	expect(
		mounted.host
			.querySelector('[data-board-grid-cell][data-x="1"][data-y="0"]')
			?.getAttribute("data-ui-enabled"),
	).toBe("false");
	expect(
		mounted.host.querySelector('[data-x="0"][data-y="0"] [data-ui="StudioBoardGridItem"]'),
	).toBeNull();
	expect(buttonFn("save changes").disabled).toBe(true);
});
