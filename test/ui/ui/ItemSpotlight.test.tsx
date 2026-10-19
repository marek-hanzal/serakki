// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { ItemSpotlight } from "~/ui/ui/ItemSpotlight";

Object.assign(globalThis, {
	IS_REACT_ACT_ENVIRONMENT: true,
});

it("keeps a backdrop pointer's native focus from overriding the restored opener", async () => {
	const opener = document.createElement("button");
	const container = document.createElement("div");
	document.body.append(opener, container);
	const root = createRoot(container);
	opener.focus();
	try {
		await act(async () =>
			root.render(
				<ItemSpotlight
					dataUi="FocusSpotlight"
					emptyMessage="No results"
					onCloseFn={() => root.render(null)}
					onSelectItemFn={() => undefined}
					options={[]}
					placement="viewport"
				/>,
			),
		);
		expect(document.activeElement).toBe(container.querySelector("input"));
		const backdrop = container.querySelector('[data-ui="FocusSpotlightBackdrop"]');
		if (backdrop === null) throw new Error("Missing Spotlight backdrop.");
		const pointer = new Event("pointerdown", {
			bubbles: true,
			cancelable: true,
		});
		await act(async () => backdrop.dispatchEvent(pointer));
		expect(document.activeElement).toBe(opener);
		expect(pointer.defaultPrevented).toBe(true);
	} finally {
		await act(async () => root.unmount());
		container.remove();
		opener.remove();
	}
});

it("restricts shared catalog ranking to current permitted identities before the result limit", async () => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	try {
		const renderFn = async (ids: readonly string[]) =>
			act(async () =>
				root.render(
					<ItemSpotlight
						dataUi="PermittedSpotlight"
						emptyMessage="No results"
						onCloseFn={() => undefined}
						onSelectItemFn={() => undefined}
						options={ids.map((itemUid) => ({
							itemUid,
							label: itemUid,
							terms: [],
							artwork: null,
						}))}
						searchFn={() => [
							"forbidden",
							"gamma",
							"beta",
							"alpha",
						]}
						resultLimit={2}
						placement="viewport"
					/>,
				),
			);
		await renderFn([
			"alpha",
			"beta",
			"gamma",
		]);
		expect(
			[
				...container.querySelectorAll('[data-ui="ItemSpotlightOption"]'),
			].map((row) => row.getAttribute("data-item-uid")),
		).toEqual([
			"gamma",
			"beta",
		]);
		await renderFn([
			"alpha",
			"beta",
		]);
		expect(
			[
				...container.querySelectorAll('[data-ui="ItemSpotlightOption"]'),
			].map((row) => row.getAttribute("data-item-uid")),
		).toEqual([
			"beta",
			"alpha",
		]);
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});

it("keeps keyboard-selected results visible without moving focus or the outer page", async () => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const selectFn = vi.fn();
	try {
		await act(async () => {
			root.render(
				<ItemSpotlight
					dataUi="TestSpotlight"
					emptyMessage="No results"
					onCloseFn={() => undefined}
					onSelectItemFn={selectFn}
					options={[
						"alpha",
						"beta",
						"gamma",
					].map((id) => ({
						artwork: <span />,
						itemUid: id,
						label: id,
						secondary: id,
						terms: [
							id,
						],
					}))}
					placement="viewport"
				/>,
			);
		});
		const input = container.querySelector("input")!;
		const menu = container.querySelector<HTMLDivElement>('[data-ui="TestSpotlightResults"]')!;
		const rows = [
			...menu.querySelectorAll("button"),
		];
		Object.defineProperty(menu, "clientHeight", {
			value: 100,
		});
		menu.getBoundingClientRect = () => new DOMRect(0, 200, 0, 0);
		rows.forEach((row, index) => {
			row.getBoundingClientRect = () =>
				new DOMRect(0, 200 + index * 80 - menu.scrollTop, 0, 80);
		});
		container.scrollTop = 37;
		const pressFn = async (key: string) => {
			await act(async () => {
				input.dispatchEvent(
					new KeyboardEvent("keydown", {
						key,
						bubbles: true,
						cancelable: true,
					}),
				);
			});
		};
		await pressFn("ArrowDown");
		expect(menu.scrollTop).toBe(60);
		await pressFn("ArrowDown");
		expect(menu.scrollTop).toBe(140);
		await pressFn("ArrowDown");
		expect(menu.scrollTop).toBe(0);
		await pressFn("ArrowUp");
		expect(menu.scrollTop).toBe(140);
		expect(document.activeElement).toBe(input);
		expect(container.scrollTop).toBe(37);
		await pressFn("Enter");
		expect(selectFn).toHaveBeenCalledWith("gamma");
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});
