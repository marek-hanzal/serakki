// @vitest-environment jsdom
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";

import { act } from "react";
import { expect, it, vi } from "vitest";
import { mountBoardFn, pointerFn } from "./BoardGridDrag.test/fixture";

it("retires a dragging source when a new snapshot fills its destination and suppresses the release click", async () => {
	const fixture = await mountBoardFn();
	await fixture.beginFn(true);
	await fixture.replaceCellsFn([
		...fixture.original,
		{
			itemUid: U.water,
			x: 1,
			y: 0,
		},
	]);
	await fixture.finishFn();
	expect(fixture.onCellsChangeFn).not.toHaveBeenCalled();
});

it("retires a pressed drag when accepted width changes even if its target stays in bounds", async () => {
	const fixture = await mountBoardFn();
	await fixture.beginFn(false);
	await fixture.resizeFn("width");
	await fixture.finishFn();
	expect(fixture.onCellsChangeFn).not.toHaveBeenCalled();
});

it("commits the latest target once when initial drag moves batch across cells and never outside the grid", async () => {
	const targetX = 2;
	const fixture = await mountBoardFn();
	await act(async () => {
		pointerFn(fixture.cellFn(0), "pointerdown");
		pointerFn(fixture.cellFn(1), "pointermove", 20);
		pointerFn(document.body, "pointerup", 30);
	});
	expect(fixture.onCellsChangeFn).not.toHaveBeenCalled();
	await act(async () => {
		pointerFn(fixture.cellFn(0), "pointerdown");
		pointerFn(fixture.cellFn(1), "pointermove", 20);
		pointerFn(fixture.cellFn(targetX), "pointermove", 24);
		pointerFn(fixture.cellFn(targetX), "pointermove", 28);
	});
	await act(async () => {
		pointerFn(fixture.cellFn(targetX), "pointerup", 28);
		fixture.cellFn(targetX).click();
	});
	expect(fixture.onCellsChangeFn).toHaveBeenCalledExactlyOnceWith([
		{
			itemUid: U.water,
			x: targetX,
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
			itemUid: U.water,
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
			itemUid: U.water,
			x: 1,
			y: 0,
		},
	]);
	expect(latestChangeFn).toHaveBeenCalledTimes(2);
	expect(fixture.onCellsChangeFn).not.toHaveBeenCalled();
});
