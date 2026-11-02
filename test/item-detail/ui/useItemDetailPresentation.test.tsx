// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { useItemDetailPresentation } from "~/item-detail/ui/useItemDetailPresentation";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("settles a target arriving in the deadline batch through the next fixed window", async () => {
	vi.useFakeTimers();
	const root = createRoot(document.createElement("div"));
	let output: useItemDetailPresentation.Output | undefined;
	const Probe = ({ itemId }: { readonly itemId: string }) => {
		output = useItemDetailPresentation({
			disabled: false,
			target: {
				kind: "runtime",
				itemUid: "item-definition",
				watchId: 1,
				itemId,
				origin: null,
			},
			stale: false,
		});
		return null;
	};
	const renderFn = (itemId: string) => act(async () => root.render(<Probe itemId={itemId} />));
	const advanceFn = (ms: number) => act(async () => vi.advanceTimersByTime(ms));
	const readFn = () => {
		if (output === undefined) throw new Error("Missing Item Detail presentation.");
		return output;
	};

	try {
		await renderFn("a");
		await renderFn("b");
		expect(readFn()).toMatchObject({
			target: {
				itemId: "a",
			},
			pending: true,
		});

		await act(async () => {
			vi.advanceTimersByTime(200);
			root.render(<Probe itemId="c" />);
		});
		expect(readFn()).toMatchObject({
			target: {
				itemId: "b",
			},
			pending: true,
		});
		await advanceFn(199);
		expect(readFn().target).toMatchObject({
			itemId: "b",
		});
		await advanceFn(1);
		expect(readFn()).toMatchObject({
			target: {
				itemId: "c",
			},
			pending: false,
		});

		await renderFn("d");
		await advanceFn(100);
		await renderFn("e");
		await advanceFn(99);
		await renderFn("f");
		expect(readFn()).toMatchObject({
			target: {
				itemId: "c",
			},
			pending: true,
		});
		expect(vi.getTimerCount()).toBe(1);
		await advanceFn(1);
		expect(readFn()).toMatchObject({
			target: {
				itemId: "f",
			},
			pending: false,
		});
		expect(vi.getTimerCount()).toBe(0);
	} finally {
		await act(async () => root.unmount());
		vi.useRealTimers();
	}
});
