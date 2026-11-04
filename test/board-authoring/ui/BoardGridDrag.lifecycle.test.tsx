// @vitest-environment jsdom

import { act } from "react";
import { expect, it, vi } from "vitest";
import { mountBoardFn, pointerFn } from "./BoardGridDrag.test/fixture";

it("retires the drop before a synchronous change callback reenters pointer release", async () => {
	const fixture = await mountBoardFn();
	let reentered = false;
	const changeFn = vi.fn(() => {
		if (reentered) return;
		reentered = true;
		pointerFn(fixture.cellFn(1), "pointerup", 30);
	});
	await fixture.replaceChangeFn(changeFn);
	await fixture.beginFn(true);
	await fixture.finishFn();
	expect(changeFn).toHaveBeenCalledOnce();
});

it("cleans a failed accepted drop before propagating its exact exception and permits the next gesture", async () => {
	const fixture = await mountBoardFn();
	const failure = {
		reason: "exact board callback failure",
	};
	const errors: unknown[] = [];
	const onErrorFn = (event: ErrorEvent) => {
		errors.push(event.error);
		event.preventDefault();
	};
	window.addEventListener("error", onErrorFn);
	try {
		await fixture.replaceChangeFn(
			vi.fn(() => {
				throw failure;
			}),
		);
		await fixture.beginFn(true);
		await fixture.finishFn();
		expect(errors).toEqual([
			failure,
		]);
		expect(errors[0]).toBe(failure);
		expect(document.querySelector('[data-ui="StudioBoardGridDragPreview"]')).toBeNull();
		const changeFn = vi.fn();
		await fixture.replaceChangeFn(changeFn);
		await fixture.beginFn(true);
		await fixture.finishFn();
		expect(changeFn).toHaveBeenCalledOnce();
	} finally {
		window.removeEventListener("error", onErrorFn);
	}
});

it("retires blurred and reflowed gestures through release without reviving them", async () => {
	const fixture = await mountBoardFn();
	await fixture.beginFn(true);
	await act(async () => window.dispatchEvent(new Event("blur")));
	expect(document.querySelector('[data-ui="StudioBoardGridDragPreview"]')).toBeNull();
	await fixture.finishFn();
	expect(fixture.onCellsChangeFn).not.toHaveBeenCalled();
	await fixture.beginFn(true);
	await fixture.finishFn();
	expect(fixture.onCellsChangeFn).toHaveBeenCalledOnce();
	const grid = fixture.host.querySelector<HTMLElement>('[data-ui="StudioBoardGridSurface"]');
	if (grid === null) throw new Error("Missing Board surface.");
	const bounds = new DOMRect(0, 0, 300, 200);
	const rectangle = vi.spyOn(grid, "getBoundingClientRect").mockReturnValue(bounds);
	await fixture.beginFn(true);
	rectangle.mockReturnValue(new DOMRect(20, 0, 300, 200));
	await act(async () => pointerFn(fixture.cellFn(1), "pointermove", 30));
	expect(document.querySelector('[data-ui="StudioBoardGridDragPreview"]')).toBeNull();
	rectangle.mockReturnValue(bounds);
	await fixture.finishFn();
	expect(fixture.onCellsChangeFn).toHaveBeenCalledOnce();
	await fixture.beginFn(true);
	rectangle.mockReturnValue(new DOMRect(0, 0, 420, 280));
	await fixture.finishFn();
	expect(fixture.onCellsChangeFn).toHaveBeenCalledOnce();
	await fixture.beginFn(true);
	await fixture.finishFn();
	expect(fixture.onCellsChangeFn).toHaveBeenCalledTimes(2);
});

it("moves with an ordinary primary drag and removes through the explicit authored context action", async () => {
	const fixture = await mountBoardFn();
	// Generic Item-only editors have no mask tools or number shortcuts for them.
	await act(async () =>
		document.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "4",
				code: "Digit4",
				bubbles: true,
				cancelable: true,
			}),
		),
	);
	await act(async () => fixture.cellFn(0).click());
	expect(fixture.onCellsChangeFn).not.toHaveBeenCalled();
	await fixture.beginFn(true);
	await fixture.finishFn();
	const moved = fixture.onCellsChangeFn.mock.lastCall?.[0];
	if (moved === undefined) throw new Error("Missing authored move.");
	await fixture.replaceCellsFn(moved);
	await act(async () =>
		fixture.cellFn(1).dispatchEvent(
			new MouseEvent("contextmenu", {
				bubbles: true,
				cancelable: true,
			}),
		),
	);
	expect(fixture.onCellsChangeFn).toHaveBeenLastCalledWith([]);
	expect(fixture.onCellsChangeFn).toHaveBeenCalledTimes(2);
});

it("ignores another pointer and retires cancellation before its release click", async () => {
	const fixture = await mountBoardFn();
	await fixture.beginFn(true);
	await act(async () => pointerFn(fixture.cellFn(1), "pointerup", 20, 2));
	expect(fixture.onCellsChangeFn).not.toHaveBeenCalled();
	expect(document.querySelector('[data-ui="StudioBoardGridDragPreview"]')).not.toBeNull();
	await act(async () => {
		pointerFn(fixture.cellFn(1), "pointercancel", 20);
		fixture.cellFn(1).click();
	});
	expect(fixture.onCellsChangeFn).not.toHaveBeenCalled();
});
