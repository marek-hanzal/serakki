// @vitest-environment jsdom

import { act } from "react";
import { expect, it, vi } from "vitest";
import { mountBoardFn, pointerFn } from "./BoardGridDrag.test/fixture";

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

it.each([
	1,
	2,
])(
	"mounts the preview at the latest coordinates when first moves batch toward cell %s",
	async (targetX) => {
		const fixture = await mountBoardFn();
		await act(async () => {
			pointerFn(fixture.cellFn(0), "pointerdown");
			pointerFn(fixture.cellFn(1), "pointermove", 20);
			pointerFn(fixture.cellFn(targetX), "pointermove", 24);
			pointerFn(fixture.cellFn(targetX), "pointermove", 28);
		});
		expect(
			fixture.host.querySelector<HTMLElement>('[data-ui="EditorBoardGridDragPreview"]')?.style
				.transform,
		).toBe("translate3d(40px, 12px, 0)");
		expect(fixture.cellFn(targetX).dataset.uiDragTarget).toBe("true");
		await act(async () => {
			pointerFn(fixture.cellFn(targetX), "pointerup", 28);
			fixture.cellFn(targetX).click();
		});
		expect(fixture.onCellsChangeFn).toHaveBeenCalledExactlyOnceWith([
			{
				itemUid: "water",
				x: targetX,
				y: 0,
			},
		]);
		expect(fixture.host.querySelector('[data-ui="TestBoardItemPicker"]')).toBeNull();
	},
);

it("keeps the latest mounted preview coordinates when a target change batches with same-cell moves", async () => {
	const fixture = await mountBoardFn();
	await fixture.beginFn(true);
	await act(async () => {
		pointerFn(fixture.cellFn(2), "pointermove", 24);
		pointerFn(fixture.cellFn(2), "pointermove", 28);
	});
	expect(
		fixture.host.querySelector<HTMLElement>('[data-ui="EditorBoardGridDragPreview"]')?.style
			.transform,
	).toBe("translate3d(40px, 12px, 0)");
	expect(fixture.cellFn(2).dataset.uiDragTarget).toBe("true");
	await act(async () => pointerFn(fixture.cellFn(2), "pointerup", 28));
	expect(fixture.onCellsChangeFn).toHaveBeenCalledExactlyOnceWith([
		{
			itemUid: "water",
			x: 2,
			y: 0,
		},
	]);
});

it("refreshes cached cell actions and fresh gesture admission after callback and snapshot replacement", async () => {
	const fixture = await mountBoardFn();
	const latestChangeFn = vi.fn();
	await fixture.replaceChangeFn(latestChangeFn);
	const deleteFn = () =>
		fixture.cellFn(0).dispatchEvent(
			new MouseEvent("contextmenu", {
				bubbles: true,
				cancelable: true,
			}),
		);
	await act(async () => {
		deleteFn();
	});
	expect(latestChangeFn).toHaveBeenCalledExactlyOnceWith([]);
	await fixture.replaceCellsFn([
		{
			itemUid: "water",
			x: 2,
			y: 0,
		},
	]);
	await act(async () => {
		pointerFn(fixture.cellFn(2), "pointerdown");
		pointerFn(fixture.cellFn(1), "pointermove", 20);
	});
	await act(async () => pointerFn(fixture.cellFn(1), "pointerup", 20));
	expect(latestChangeFn).toHaveBeenLastCalledWith([
		{
			itemUid: "water",
			x: 1,
			y: 0,
		},
	]);
	await act(async () => {
		fixture.cellFn(2).dispatchEvent(
			new MouseEvent("contextmenu", {
				bubbles: true,
				cancelable: true,
			}),
		);
	});
	expect(latestChangeFn).toHaveBeenLastCalledWith([]);
	expect(latestChangeFn).toHaveBeenCalledTimes(3);
	expect(fixture.onCellsChangeFn).not.toHaveBeenCalled();
});
