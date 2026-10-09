// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import type { BoardGridCell } from "~/board-authoring/type/BoardGridCell";
import { BoardGrid } from "~/board-authoring/ui/BoardGrid";
import { boardSpaceProject } from "~test/project-authoring/support/BoardSpaceProject";

vi.mock("~/authoring-form/ui/EditorItemThumbnail", () => ({
	EditorItemThumbnail: () => null,
}));
vi.mock("~/authoring-form/ui/useEditorItemSearchOptions", () => ({
	useEditorItemSearchOptions: () => ({
		items: boardSpaceProject.config.itemById,
	}),
}));
vi.mock("~/board-authoring/ui/BoardItemPicker", () => ({
	BoardItemPicker: () => <div data-ui="TestBoardItemPicker" />,
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
});

const pointerFn = (target: EventTarget, type: string, clientX = 0) => {
	const event = new MouseEvent(type, {
		bubbles: true,
		cancelable: true,
		button: 0,
		altKey: type === "pointerdown",
		clientX,
		clientY: 0,
	});
	Object.defineProperty(event, "pointerId", {
		value: 1,
	});
	target.dispatchEvent(event);
};

const mountBoardFn = async () => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const onCellsChangeFn = vi.fn();
	const original: ReadonlyArray<BoardGridCell> = [
		{
			itemUid: "water",
			x: 0,
			y: 0,
		},
	];
	let cells = original;
	let width = 3;
	let height = 2;
	const renderFn = () =>
		act(async () =>
			root.render(
				<BoardGrid
					cells={cells}
					height={height}
					mode="edit"
					onCellsChangeFn={(next) => onCellsChangeFn(next)}
					width={width}
				/>,
			),
		);
	cleanups.push(async () => {
		await act(async () => root.unmount());
		host.remove();
	});
	await renderFn();
	const cellFn = (x: number) => {
		const cell = host.querySelector<HTMLButtonElement>(
			`[data-board-grid-cell][data-x="${x}"][data-y="0"]`,
		);
		if (cell === null) throw new Error("Missing Board cell.");
		return cell;
	};
	return {
		host,
		original,
		onCellsChangeFn,
		renderFn,
		beginFn: (dragging: boolean) =>
			act(async () => {
				pointerFn(cellFn(0), "pointerdown");
				if (dragging) pointerFn(cellFn(1), "pointermove", 20);
			}),
		finishFn: () =>
			act(async () => {
				pointerFn(cellFn(1), "pointermove", 30);
				pointerFn(cellFn(1), "pointerup", 30);
				cellFn(1).click();
			}),
		replaceCellsFn: async (next: ReadonlyArray<BoardGridCell>) => {
			cells = next;
			await renderFn();
		},
		resizeFn: async (axis: "width" | "height") => {
			if (axis === "width") width += 1;
			else height += 1;
			await renderFn();
		},
	};
};

it("retires a dragging source when a new snapshot fills its destination and suppresses the release click", async () => {
	const fixture = await mountBoardFn();
	await fixture.beginFn(true);
	expect(fixture.host.querySelector('[data-ui="EditorBoardGridDragPreview"]')).not.toBeNull();
	await fixture.replaceCellsFn([
		...fixture.original,
		{
			itemUid: "water",
			x: 1,
			y: 0,
		},
	]);
	expect(fixture.host.querySelector('[data-ui="EditorBoardGridDragPreview"]')).toBeNull();
	await fixture.finishFn();
	expect(fixture.onCellsChangeFn).not.toHaveBeenCalled();
	expect(fixture.host.querySelector('[data-ui="TestBoardItemPicker"]')).toBeNull();
});

it.each([
	"width",
	"height",
] as const)(
	"retires a pressed drag when accepted %s changes even if its target stays in bounds",
	async (axis) => {
		const fixture = await mountBoardFn();
		await fixture.beginFn(false);
		await fixture.resizeFn(axis);
		await fixture.finishFn();
		expect(fixture.onCellsChangeFn).not.toHaveBeenCalled();
		expect(fixture.host.querySelector('[data-ui="EditorBoardGridDragPreview"]')).toBeNull();
		expect(fixture.host.querySelector('[data-ui="TestBoardItemPicker"]')).toBeNull();
	},
);

it("keeps the gesture across rerenders with the same cells and dimensions", async () => {
	const fixture = await mountBoardFn();
	await fixture.beginFn(true);
	await fixture.renderFn();
	await fixture.finishFn();
	expect(fixture.onCellsChangeFn).toHaveBeenCalledExactlyOnceWith([
		{
			itemUid: "water",
			x: 1,
			y: 0,
		},
	]);
	expect(fixture.host.querySelector('[data-ui="TestBoardItemPicker"]')).toBeNull();
});
