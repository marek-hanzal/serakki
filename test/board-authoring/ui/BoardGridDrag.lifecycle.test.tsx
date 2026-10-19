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
	expect(fixture.host.querySelector('[data-ui="TestBoardItemPicker"]')).toBeNull();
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
		expect(fixture.host.querySelector('[data-ui="EditorBoardGridDragPreview"]')).toBeNull();
		expect(fixture.host.querySelector('[data-ui="TestBoardItemPicker"]')).toBeNull();
		const changeFn = vi.fn();
		await fixture.replaceChangeFn(changeFn);
		await fixture.beginFn(true);
		await fixture.finishFn();
		expect(changeFn).toHaveBeenCalledOnce();
	} finally {
		window.removeEventListener("error", onErrorFn);
	}
});

it("retires a blurred gesture without letting its eventual release click open a picker", async () => {
	const fixture = await mountBoardFn();
	await fixture.beginFn(true);
	await act(async () => window.dispatchEvent(new Event("blur")));
	expect(fixture.host.querySelector('[data-ui="EditorBoardGridDragPreview"]')).toBeNull();
	await fixture.finishFn();
	expect(fixture.onCellsChangeFn).not.toHaveBeenCalled();
	expect(fixture.host.querySelector('[data-ui="TestBoardItemPicker"]')).toBeNull();
	await fixture.beginFn(true);
	await fixture.finishFn();
	expect(fixture.onCellsChangeFn).toHaveBeenCalledOnce();
});

it("binds modifier movement and deletion to the current authored cell while ordinary clicks only open placement", async () => {
	const fixture = await mountBoardFn();
	await act(async () =>
		fixture.cellFn(0).dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "ArrowRight",
				bubbles: true,
				cancelable: true,
			}),
		),
	);
	expect(fixture.onCellsChangeFn).not.toHaveBeenCalled();
	await act(async () =>
		fixture.cellFn(0).dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "ArrowRight",
				altKey: true,
				bubbles: true,
				cancelable: true,
			}),
		),
	);
	const moved = fixture.onCellsChangeFn.mock.lastCall?.[0];
	if (moved === undefined) throw new Error("Missing authored move.");
	await fixture.replaceCellsFn(moved);
	await act(async () =>
		fixture.cellFn(1).dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Delete",
				bubbles: true,
				cancelable: true,
			}),
		),
	);
	expect(fixture.onCellsChangeFn).toHaveBeenLastCalledWith([]);
	await act(async () => fixture.cellFn(1).click());
	expect(fixture.host.querySelector('[data-ui="TestBoardItemPicker"]')).not.toBeNull();
	expect(fixture.onCellsChangeFn).toHaveBeenCalledTimes(2);
});

it("ignores another pointer, retires cancellation and clears its click timer on unmount", async () => {
	const fixture = await mountBoardFn();
	await fixture.beginFn(true);
	await act(async () => pointerFn(fixture.cellFn(1), "pointerup", 20, 2));
	expect(fixture.onCellsChangeFn).not.toHaveBeenCalled();
	expect(fixture.host.querySelector('[data-ui="EditorBoardGridDragPreview"]')).not.toBeNull();
	vi.useFakeTimers();
	const scheduleFn = vi.spyOn(window, "setTimeout");
	const clearFn = vi.spyOn(window, "clearTimeout");
	try {
		await act(async () => {
			pointerFn(fixture.cellFn(1), "pointercancel", 20);
			fixture.cellFn(1).click();
		});
		expect(fixture.onCellsChangeFn).not.toHaveBeenCalled();
		expect(fixture.host.querySelector('[data-ui="TestBoardItemPicker"]')).toBeNull();
		const timer = scheduleFn.mock.results.at(-1)?.value;
		await fixture.unmountFn();
		expect(clearFn).toHaveBeenCalledWith(timer);
	} finally {
		scheduleFn.mockRestore();
		clearFn.mockRestore();
		vi.useRealTimers();
	}
});
