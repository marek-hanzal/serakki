// @vitest-environment jsdom
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("~studio/authoring-form/ui/StudioItemThumbnail", () => ({
	StudioItemThumbnail: () => createElement("span"),
}));

vi.mock("~studio/authoring-form/ui/useStudioItemSearchOptions", () => ({
	useStudioItemSearchOptions: () => ({
		items: boardSpaceProject.config.itemById,
		options: [
			...boardSpaceProject.config.itemById.values(),
		].map((item) => ({
			id: item.uid,
			label: item.title,
		})),
	}),
}));

vi.mock("~studio/studio-control/ui/StudioSearchCombobox", () => ({
	StudioSearchCombobox: ({ onChangeFn }: { onChangeFn: (itemUid: number) => void }) => (
		<button
			data-ui="TestBoardItemChoice"
			onClick={() => onChangeFn(U.water)}
			type="button"
		>
			Water
		</button>
	),
}));

import type { BoardGridCell } from "~studio/board-authoring/type/BoardGridCell";
import { BoardGrid } from "~studio/board-authoring/ui/BoardGrid";
import { SpaceSchema } from "~/space/schema/SpaceSchema";
import { boardSpaceProject } from "~test/project-authoring/support/BoardSpaceProject";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];
const largeSpace = SpaceSchema.parse({
	atmosphereUid: U.atmosphere,
	uid: 7001,
	title: "Large board",
	width: 64,
	height: 64,
	mask: [],
	board: [],
});

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

describe("BoardGrid maximum board", () => {
	it("paints and moves at the 64-cell edge while preserving other placements", async () => {
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		const original = {
			itemUid: U.water,
			x: 0,
			y: 0,
		};
		let cells: ReadonlyArray<BoardGridCell> = [
			original,
		];
		const renderFn = () =>
			root.render(
				<StudioEntryProvider value="/desktop/studio/$projectId">
					<BoardGrid
						cells={cells}
						height={largeSpace.height}
						mask={largeSpace.mask}
						mode="edit"
						sourceRevision={boardSpaceProject.revision}
						onMaskPaintFn={() => {
							throw new Error("Unexpected mask paint while editing Items.");
						}}
						onCellsChangeFn={(next) => {
							cells = typeof next === "function" ? next(cells) : next;
							renderFn();
						}}
						width={largeSpace.width}
					/>
				</StudioEntryProvider>,
			);
		await act(async () => renderFn());
		const x = largeSpace.width - 2;
		const y = largeSpace.height - 2;
		const findCellFn = (cellX: number, cellY: number) => {
			const cell = container.querySelector<HTMLButtonElement>(
				`[data-board-grid-cell][data-x="${cellX}"][data-y="${cellY}"]`,
			);
			if (cell === null) throw new Error("Missing edge board cell.");
			return cell;
		};
		const choice = container.querySelector<HTMLButtonElement>(
			'[data-ui="TestBoardItemChoice"]',
		);
		if (choice === null) throw new Error("Missing placement picker.");
		await act(async () => choice.click());
		const press = new MouseEvent("pointerdown", {
			bubbles: true,
			button: 0,
			buttons: 1,
		});
		Object.defineProperty(press, "pointerId", {
			value: 1,
		});
		await act(async () => findCellFn(x, y).dispatchEvent(press));

		const moveTool = document.querySelector<HTMLButtonElement>(
			'[data-action="select board tool move"]',
		);
		if (moveTool === null) throw new Error("Missing Move tool.");
		await act(async () => moveTool.click());
		expect(cells).toEqual([
			original,
			{
				itemUid: U.water,
				x,
				y,
			},
		]);
		const dispatchPointerFn = (element: EventTarget, type: string, clientX: number) => {
			const event = new MouseEvent(type, {
				altKey: false,
				bubbles: true,
				button: 0,
				buttons: type === "pointerup" || type === "pointercancel" ? 0 : 1,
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
				itemUid: U.water,
				x: x + 1,
				y,
			},
		]);
	});
});
