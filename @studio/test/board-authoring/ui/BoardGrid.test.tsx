// @vitest-environment jsdom
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";

// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("~studio/authoring-form/ui/StudioItemThumbnail", () => ({
	StudioItemThumbnail: () =>
		createElement("span", {
			"data-ui": "StudioItemThumbnail",
		}),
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

import { BoardGrid } from "~studio/board-authoring/ui/BoardGrid";
import { boardSpaceProject } from "~test/project-authoring/support/BoardSpaceProject";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];

afterEach(async () => {
	vi.restoreAllMocks();
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

describe("BoardGrid", () => {
	it("commits a drag only when the pointer is released on a grid cell", async () => {
		const onCellsChangeFn = vi.fn();
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		await act(async () => {
			root.render(
				<StudioEntryProvider value="/desktop/studio/$projectId">
					<BoardGrid
						cells={[
							{
								itemUid: U.water,
								x: 0,
								y: 0,
							},
						]}
						height={1}
						mask={[]}
						mode="edit"
						sourceRevision={boardSpaceProject.revision}
						onMaskPaintFn={() => {
							throw new Error("Unexpected mask paint while moving an Item.");
						}}
						onCellsChangeFn={(change) =>
							onCellsChangeFn(
								typeof change === "function"
									? change([
											{
												itemUid: U.water,
												x: 0,
												y: 0,
											},
										])
									: change,
							)
						}
						width={2}
					/>
				</StudioEntryProvider>,
			);
		});
		const source = container.querySelector<HTMLElement>('[data-board-grid-cell][data-x="0"]');
		const target = container.querySelector<HTMLElement>('[data-board-grid-cell][data-x="1"]');
		if (source === null || target === null) throw new Error("Missing board cells.");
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
		await act(async () => {
			dispatchPointerFn(source, "pointerdown", 0);
			dispatchPointerFn(target, "pointermove", 20);
			dispatchPointerFn(document.body, "pointerup", 30);
		});
		expect(onCellsChangeFn).not.toHaveBeenCalled();

		await act(async () => {
			dispatchPointerFn(source, "pointerdown", 0);
			dispatchPointerFn(target, "pointermove", 20);
			dispatchPointerFn(target, "pointerup", 20);
		});
		expect(onCellsChangeFn).toHaveBeenCalledOnce();
		expect(onCellsChangeFn).toHaveBeenCalledWith([
			{
				itemUid: U.water,
				x: 1,
				y: 0,
			},
		]);
	});
});
