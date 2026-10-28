// @vitest-environment jsdom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("~/authoring-form/ui/StudioItemThumbnail", () => ({
	StudioItemThumbnail: () => createElement("span"),
}));

vi.mock("~/authoring-form/ui/useStudioItemSearchOptions", () => ({
	useStudioItemSearchOptions: () => ({
		items: boardSpaceProject.config.itemById,
	}),
}));

vi.mock("~/board-authoring/ui/BoardItemPicker", () => ({
	BoardItemPicker: ({
		onSelectFn,
		onCloseFn,
	}: {
		onSelectFn: (itemUid: string) => void;
		onCloseFn: () => void;
	}) => (
		<button
			data-ui="TestBoardItemChoice"
			onClick={() => {
				onSelectFn("water");
				onCloseFn();
			}}
			type="button"
		>
			Water
		</button>
	),
}));

import type { BoardGridCell } from "~/board-authoring/type/BoardGridCell";
import { BoardGrid } from "~/board-authoring/ui/BoardGrid";
import { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import { boardSpaceProject } from "~test/project-authoring/support/BoardSpaceProject";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];
const largeTemplate = TemplateSchema.parse({
	atmosphereUid: "atmosphere:default",
	uid: "large-board",
	title: "Large board",
	width: 64,
	height: 64,
	board: [],
});

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

describe("BoardGrid maximum board", () => {
	it("picks and drops at the 64-cell edge while preserving other placements", async () => {
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		const original = {
			itemUid: "water",
			x: 0,
			y: 0,
		};
		let cells: ReadonlyArray<BoardGridCell> = [
			original,
		];
		const renderFn = () =>
			root.render(
				<BoardGrid
					cells={cells}
					height={largeTemplate.height}
					mode="edit"
					onCellsChangeFn={(next) => {
						cells = next;
						renderFn();
					}}
					width={largeTemplate.width}
				/>,
			);
		await act(async () => renderFn());
		const x = largeTemplate.width - 2;
		const y = largeTemplate.height - 2;
		const findCellFn = (cellX: number, cellY: number) => {
			const cell = container.querySelector<HTMLButtonElement>(
				`[data-board-grid-cell][data-x="${cellX}"][data-y="${cellY}"]`,
			);
			if (cell === null) throw new Error("Missing edge board cell.");
			return cell;
		};
		await act(async () => findCellFn(x, y).click());
		const choice = container.querySelector<HTMLButtonElement>(
			'[data-ui="TestBoardItemChoice"]',
		);
		if (choice === null) throw new Error("Missing placement picker.");
		await act(async () => choice.click());
		expect(cells).toEqual([
			original,
			{
				itemUid: "water",
				x,
				y,
			},
		]);
		const dispatchPointerFn = (element: EventTarget, type: string, clientX: number) => {
			const event = new MouseEvent(type, {
				altKey: true,
				bubbles: true,
				button: 0,
				cancelable: true,
				clientX,
				clientY: 0,
			});
			Object.defineProperty(event, "pointerId", {
				value: 1,
			});
			element.dispatchEvent(event);
		};
		const source = findCellFn(x, y);
		const target = findCellFn(x + 1, y);
		await act(async () => {
			dispatchPointerFn(source, "pointerdown", 0);
			dispatchPointerFn(target, "pointermove", 20);
			dispatchPointerFn(target, "pointerup", 20);
		});
		expect(cells).toEqual([
			original,
			{
				itemUid: "water",
				x: x + 1,
				y,
			},
		]);
	});
});
