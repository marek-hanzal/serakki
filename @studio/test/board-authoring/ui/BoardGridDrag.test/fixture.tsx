// @vitest-environment jsdom
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, vi } from "vitest";

import type { BoardGridCell } from "~studio/board-authoring/type/BoardGridCell";
import type { SpaceMaskSchema } from "~/space/schema/SpaceMaskSchema";
import { BoardGrid } from "~studio/board-authoring/ui/BoardGrid";
import { boardSpaceProject } from "~test/project-authoring/support/BoardSpaceProject";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

vi.mock("~studio/authoring-form/ui/StudioItemThumbnail", () => ({
	StudioItemThumbnail: () => null,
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

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
});

export const pointerFn = (target: EventTarget, type: string, clientX = 0, pointerId = 1) => {
	const event = new MouseEvent(type, {
		bubbles: true,
		cancelable: true,
		button: 0,
		buttons: type === "pointerup" || type === "pointercancel" ? 0 : 1,
		altKey: false,
		clientX,
		clientY: 0,
	});
	Object.defineProperty(event, "pointerId", {
		value: pointerId,
	});
	target.dispatchEvent(event);
};

export const mountBoardFn = async () => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const onCellsChangeFn = vi.fn((_cells: ReadonlyArray<BoardGridCell>) => undefined);
	const original: ReadonlyArray<BoardGridCell> = [
		{
			itemUid: U.water,
			x: 0,
			y: 0,
		},
	];
	const mask: SpaceMaskSchema.Type = [];
	let cells = original;
	let width = 3;
	let height = 2;
	let changeFn: (cells: ReadonlyArray<BoardGridCell>) => void = onCellsChangeFn;
	const renderFn = () =>
		act(async () =>
			root.render(
				<StudioEntryProvider value="/desktop/studio/$projectId">
					<BoardGrid
						cells={cells}
						height={height}
						mask={mask}
						mode="edit"
						sourceRevision={boardSpaceProject.revision}
						onMaskPaintFn={() => {
							throw new Error("Unexpected mask paint while moving an Item.");
						}}
						onCellsChangeFn={(change) =>
							changeFn(typeof change === "function" ? change(cells) : change)
						}
						width={width}
					/>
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
	const cellFn = (x: number) => {
		const cell = host.querySelector<HTMLButtonElement>(
			`[data-board-grid-cell][data-x="${x}"][data-y="0"]`,
		);
		if (cell === null) throw new Error("Missing Board cell.");
		return cell;
	};
	return {
		host,
		cellFn,
		original,
		onCellsChangeFn,
		renderFn,
		unmountFn,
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
		replaceChangeFn: async (nextFn: (cells: ReadonlyArray<BoardGridCell>) => void) => {
			changeFn = nextFn;
			await renderFn();
		},
		resizeFn: async (axis: "width" | "height") => {
			if (axis === "width") width += 1;
			else height += 1;
			await renderFn();
		},
	};
};
