// @vitest-environment jsdom
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";

import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { BoardGridCell } from "~studio/board-authoring/type/BoardGridCell";
import type { SpaceMaskSchema } from "~/space/schema/SpaceMaskSchema";
import { BoardGrid } from "~studio/board-authoring/ui/BoardGrid";
import { paintSpaceMaskFn } from "~studio/space-authoring/fn/paintSpaceMaskFn";
import { boardSpaceProject } from "~test/project-authoring/support/BoardSpaceProject";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

vi.mock("~studio/authoring-form/ui/StudioItemThumbnail", () => ({
	StudioItemThumbnail: () => null,
}));
vi.mock("~studio/authoring-form/ui/useStudioItemSearchOptions", () => ({
	useStudioItemSearchOptions: () => ({
		items: boardSpaceProject.config.itemById,
		options: [],
	}),
}));
vi.mock("~studio/studio-control/ui/StudioSearchCombobox", () => ({
	StudioSearchCombobox: ({ onChangeFn }: { readonly onChangeFn: (uid: number) => void }) => (
		<button
			data-action="choose water brush"
			onClick={() => onChangeFn(U.water)}
		>
			Water
		</button>
	),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
});

const pointerFn = (
	target: EventTarget,
	type: string,
	x: number,
	y = 0,
	buttons = type === "pointerup" || type === "pointercancel" ? 0 : 1,
) => {
	const event = new MouseEvent(type, {
		bubbles: true,
		cancelable: true,
		button: 0,
		buttons,
		clientX: x * 100 + 50,
		clientY: y * 100 + 50,
	});
	Object.defineProperty(event, "pointerId", {
		value: 1,
	});
	target.dispatchEvent(event);
};
const mountFn = async () => {
	const host = document.createElement("fieldset");
	document.body.append(host);
	const root = createRoot(host);
	let revision = 1;
	let snapshot: {
		readonly cells: readonly BoardGridCell[];
		readonly mask: SpaceMaskSchema.Type;
	};
	const paintedFn = vi.fn();
	const Form = () => {
		const [draft, setDraftFn] = useState<{
			readonly cells: readonly BoardGridCell[];
			readonly mask: SpaceMaskSchema.Type;
		}>({
			cells: [
				{
					itemUid: U.water,
					x: 0,
					y: 0,
				},
			],
			mask: [],
		});
		snapshot = draft;
		return (
			<BoardGrid
				mode="edit"
				width={4}
				height={2}
				cells={draft.cells}
				mask={draft.mask}
				sourceRevision={revision}
				onCellsChangeFn={(change) => {
					paintedFn();
					setDraftFn((current) => ({
						...current,
						cells: typeof change === "function" ? change(current.cells) : change,
					}));
				}}
				onMaskPaintFn={(positions, enabled) => {
					paintedFn();
					setDraftFn((current) => ({
						...current,
						mask: paintSpaceMaskFn({
							mask: current.mask,
							positions,
							enabled,
						}),
					}));
				}}
			/>
		);
	};
	const renderFn = () =>
		act(async () =>
			root.render(
				<StudioEntryProvider value="/desktop/studio/$projectId">
					<Form />
				</StudioEntryProvider>,
			),
		);
	let mounted = true;
	const unmountFn = async () => {
		if (!mounted) return;
		mounted = false;
		await act(async () => root.unmount());
		host.remove();
	};
	cleanups.push(unmountFn);
	await renderFn();
	const grid = host.querySelector<HTMLElement>('[data-ui="StudioBoardGridSurface"]');
	if (grid === null) throw new Error("Missing grid.");
	vi.spyOn(grid, "getBoundingClientRect").mockReturnValue({
		x: 0,
		y: 0,
		left: 0,
		top: 0,
		right: 400,
		bottom: 200,
		width: 400,
		height: 200,
		toJSON: () => ({}),
	});
	const cellFn = (x: number, y = 0) => {
		const cell = host.querySelector<HTMLButtonElement>(
			`[data-board-grid-cell][data-x="${x}"][data-y="${y}"]`,
		);
		if (cell === null) throw new Error("Missing cell.");
		return cell;
	};
	const clickFn = async (action: string) => {
		const button = document.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
		if (button === null) throw new Error(`Missing ${action}.`);
		await act(async () => button.click());
	};
	return {
		host,
		grid,
		cellFn,
		clickFn,
		paintedFn,
		unmountFn,
		readFn: () => snapshot!,
		replaceFn: async () => {
			revision++;
			await renderFn();
		},
	};
};

it("paints skipped mask cells once per stroke while retaining occupied Items and allows re-enabling them", async () => {
	const f = await mountFn();
	await f.clickFn("select board tool disable");
	await act(async () => pointerFn(f.cellFn(0), "pointerdown", 0));
	await act(async () => pointerFn(window, "pointermove", 3));
	await act(async () => pointerFn(window, "pointermove", 0));
	expect(f.readFn().mask).toEqual(
		[
			0,
			1,
			2,
			3,
		].map((x) => ({
			x,
			y: 0,
		})),
	);
	expect(f.readFn().cells).toEqual([
		{
			itemUid: U.water,
			x: 0,
			y: 0,
		},
	]);
	expect(f.paintedFn).toHaveBeenCalledTimes(2);
	await act(async () => pointerFn(window, "pointerup", 0));
	await f.clickFn("select board tool enable");
	await act(async () => pointerFn(f.cellFn(0), "pointerdown", 0));
	await act(async () => pointerFn(window, "pointerup", 0));
	expect(f.readFn().mask).toEqual(
		[
			1,
			2,
			3,
		].map((x) => ({
			x,
			y: 0,
		})),
	);
});

it("retains the selected Item brush across strokes and stops painting after release or leaving the grid", async () => {
	const f = await mountFn();
	await f.clickFn("choose water brush");
	await act(async () => {
		pointerFn(f.cellFn(1), "pointerdown", 1);
		pointerFn(window, "pointermove", 2);
		pointerFn(window, "pointermove", 3);
		pointerFn(window, "pointerup", 3);
	});
	expect(
		f.readFn().cells.map(({ x, y }) => [
			x,
			y,
		]),
	).toEqual([
		[
			0,
			0,
		],
		[
			1,
			0,
		],
		[
			2,
			0,
		],
		[
			3,
			0,
		],
	]);
	await act(async () => pointerFn(window, "pointermove", 2, 1));
	expect(f.readFn().cells).toHaveLength(4);
	await act(async () => pointerFn(f.cellFn(1, 1), "pointerdown", 1, 1));
	await act(async () => pointerFn(window, "pointermove", 4, 1));
	await act(async () => pointerFn(window, "pointermove", 2, 1));
	expect(f.readFn().cells).toHaveLength(5);
	expect(f.readFn().cells.at(-1)).toEqual({
		itemUid: U.water,
		x: 1,
		y: 1,
	});
	await act(async () => pointerFn(f.cellFn(2, 1), "pointerdown", 2, 1));
	await act(async () => pointerFn(window, "pointermove", 3, 1, 0));
	await act(async () => pointerFn(window, "pointermove", 3, 1));
	expect(f.readFn().cells).toHaveLength(6);
	expect(f.readFn().cells.at(-1)).toEqual({
		itemUid: U.water,
		x: 2,
		y: 1,
	});
});

it("retires strokes on source publication, tool changes, cancellation, reflow, blur and unmount", async () => {
	const f = await mountFn();
	const keyFn = (key: string, target: EventTarget = document, props: KeyboardEventInit = {}) =>
		act(async () =>
			target.dispatchEvent(
				new KeyboardEvent("keydown", {
					key,
					code: `Digit${key}`,
					bubbles: true,
					cancelable: true,
					...props,
				}),
			),
		);
	const selectedToolFn = () =>
		f.host.querySelector<HTMLButtonElement>(
			'[data-ui="StudioBoardTool"][data-ui-selected="true"]',
		)?.dataset.action;
	for (const [index, tool] of [
		"move",
		"items",
		"erase",
		"disable",
		"enable",
	].entries()) {
		await keyFn(String(index + 1));
		expect(selectedToolFn()).toBe(`select board tool ${tool}`);
	}
	const input = document.createElement("input");
	document.body.append(input);
	input.focus();
	await keyFn("4", input);
	expect(selectedToolFn()).toBe("select board tool enable");
	input.remove();
	await keyFn("4", document, {
		repeat: true,
	});
	await keyFn("4", document, {
		ctrlKey: true,
	});
	await keyFn("4", document, {
		isComposing: true,
	});
	expect(selectedToolFn()).toBe("select board tool enable");
	f.host.disabled = true;
	await keyFn("4");
	expect(selectedToolFn()).toBe("select board tool enable");
	f.host.disabled = false;
	f.host.setAttribute("inert", "");
	await keyFn("4");
	expect(selectedToolFn()).toBe("select board tool enable");
	f.host.removeAttribute("inert");
	await f.clickFn("select board tool disable");
	await act(async () => pointerFn(f.cellFn(0), "pointerdown", 0));
	await f.replaceFn();
	await act(async () => pointerFn(window, "pointermove", 3));
	expect(f.readFn().mask).toHaveLength(1);
	await act(async () => pointerFn(f.cellFn(1), "pointerdown", 1));
	await keyFn("5");
	await act(async () => pointerFn(window, "pointermove", 3));
	expect(f.readFn().mask).toHaveLength(2);
	await act(async () => pointerFn(f.cellFn(1), "pointerdown", 1));
	await act(async () => pointerFn(window, "pointercancel", 1));
	await act(async () => pointerFn(window, "pointermove", 0));
	expect(f.readFn().mask).toEqual([
		{
			x: 0,
			y: 0,
		},
	]);
	await act(async () => pointerFn(f.cellFn(0), "pointerdown", 0));
	await act(async () => window.dispatchEvent(new Event("blur")));
	await act(async () => pointerFn(window, "pointermove", 3));
	expect(f.readFn().mask).toEqual([]);
	const previousBounds = f.grid.getBoundingClientRect();
	await f.clickFn("select board tool disable");
	await act(async () => pointerFn(f.cellFn(0), "pointerdown", 0));
	vi.mocked(f.grid.getBoundingClientRect).mockReturnValue({
		...previousBounds,
		bottom: 100,
		height: 100,
	});
	await act(async () => pointerFn(window, "pointerup", 0));
	expect(f.readFn().mask).toEqual([
		{
			x: 0,
			y: 0,
		},
	]);
	vi.mocked(f.grid.getBoundingClientRect).mockReturnValue(previousBounds);
	await act(async () => pointerFn(window, "pointermove", 3));
	expect(f.readFn().mask).toEqual([
		{
			x: 0,
			y: 0,
		},
	]);
	await act(async () => pointerFn(f.cellFn(3), "pointerdown", 3));
	const count = f.paintedFn.mock.calls.length;
	await f.unmountFn();
	await act(async () => pointerFn(window, "pointermove", 0));
	expect(f.paintedFn).toHaveBeenCalledTimes(count);
});
