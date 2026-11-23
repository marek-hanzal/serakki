// @vitest-environment jsdom

import { act } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { ItemSpotlight } from "~/primitive/ui/ItemSpotlight";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
	vi.useRealTimers();
});
const ids = [
	101,
	102,
	103,
];
const labels = new Map([
	[
		101,
		"alpha",
	],
	[
		102,
		"beta",
	],
	[
		103,
		"gamma",
	],
]);
const mountFn = async () => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const onSelectFn = vi.fn();
	const renderFn = (currentIds = ids, artworkClickFn?: () => void) =>
		root.render(
			<ItemSpotlight
				dataUi="CursorSpotlight"
				emptyMessage="Empty"
				placement="viewport"
				onCloseFn={() => undefined}
				onSelectItemFn={onSelectFn}
				options={currentIds.map((itemUid) => ({
					itemUid,
					label: labels.get(itemUid) ?? "",
					terms: [
						labels.get(itemUid) ?? "",
					],
					artwork: (
						<span
							data-artwork={itemUid}
							onClick={artworkClickFn}
						/>
					),
				}))}
			/>,
		);
	cleanups.push(async () => {
		await act(async () => root.unmount());
		host.remove();
	});
	await act(async () => renderFn());
	const surface = document.querySelector<HTMLElement>('[data-ui="CursorSpotlight"]');
	if (surface === null) throw new Error("Missing Spotlight portal.");
	const input = surface.querySelector("input");
	if (input === null) throw new Error("Missing Spotlight input.");
	return {
		host: surface,
		input,
		renderFn,
		onSelectFn,
		selectedFn: () =>
			surface
				.querySelector('[data-ui="ItemSpotlightOption"][data-ui-selected="true"]')
				?.getAttribute("data-item-uid"),
		keyFn: (key: string) =>
			act(async () =>
				input.dispatchEvent(
					new KeyboardEvent("keydown", {
						key,
						bubbles: true,
						cancelable: true,
					}),
				),
			),
	};
};

it("retires the cursor when results change, including a return to an earlier catalog", async () => {
	const f = await mountFn();
	await f.keyFn("ArrowUp");
	expect(f.selectedFn()).toBe("103");
	await act(async () =>
		f.renderFn([
			101,
			103,
		]),
	);
	expect(f.selectedFn()).toBe("101");
	await f.keyFn("ArrowDown");
	expect(f.selectedFn()).toBe("103");
	await act(async () => f.renderFn());
	expect(f.selectedFn()).toBe("101");
	await f.keyFn("Enter");
	expect(f.onSelectFn).toHaveBeenCalledExactlyOnceWith(101);
});

it("rejects a queued result click after its artwork publishes a catalog without that identity", async () => {
	const f = await mountFn();
	await act(async () =>
		f.renderFn(ids, () =>
			flushSync(() =>
				f.renderFn([
					101,
				]),
			),
		),
	);
	const beta = f.host.querySelector<HTMLElement>('[data-artwork="102"]');
	if (beta === null) throw new Error("Missing Beta artwork.");
	await act(async () => beta.click());
	expect(f.onSelectFn).not.toHaveBeenCalled();
});

it("keeps Enter inadmissible during debounce and starts a fresh cursor when the query settles", async () => {
	vi.useFakeTimers();
	const f = await mountFn();
	await f.keyFn("ArrowUp");
	await act(async () => {
		Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
			f.input,
			"beta",
		);
		f.input.dispatchEvent(
			new Event("input", {
				bubbles: true,
			}),
		);
	});
	await f.keyFn("ArrowDown");
	await f.keyFn("Enter");
	expect(f.onSelectFn).not.toHaveBeenCalled();
	await act(async () => vi.advanceTimersByTime(250));
	expect(f.selectedFn()).toBe("102");
	await f.keyFn("Enter");
	expect(f.onSelectFn).toHaveBeenCalledExactlyOnceWith(102);
});
