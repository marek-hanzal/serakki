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
	const Probe = ({ itemId }: { readonly itemId: number }) => {
		output = useItemDetailPresentation({
			disabled: false,
			target: {
				itemUid: 101,
				watchId: 1,
				itemId,
				origin: null,
			},
			stale: false,
		});
		return null;
	};
	const renderFn = (itemId: number) => act(async () => root.render(<Probe itemId={itemId} />));
	const advanceFn = (ms: number) => act(async () => vi.advanceTimersByTime(ms));
	const readFn = () => {
		if (output === undefined) throw new Error("Missing Item Detail presentation.");
		return output;
	};

	try {
		await renderFn(9001);
		await renderFn(9002);
		expect(readFn()).toMatchObject({
			target: {
				itemId: 9001,
			},
			pending: true,
		});

		await act(async () => {
			vi.advanceTimersByTime(200);
			root.render(<Probe itemId={9003} />);
		});
		expect(readFn()).toMatchObject({
			target: {
				itemId: 9002,
			},
			pending: true,
		});
		await advanceFn(199);
		expect(readFn().target).toMatchObject({
			itemId: 9002,
		});
		await advanceFn(1);
		expect(readFn()).toMatchObject({
			target: {
				itemId: 9003,
			},
			pending: false,
		});

		await renderFn(9004);
		await advanceFn(100);
		await renderFn(9005);
		await advanceFn(99);
		await renderFn(9006);
		expect(readFn()).toMatchObject({
			target: {
				itemId: 9003,
			},
			pending: true,
		});
		expect(vi.getTimerCount()).toBe(1);
		await advanceFn(1);
		expect(readFn()).toMatchObject({
			target: {
				itemId: 9006,
			},
			pending: false,
		});
		expect(vi.getTimerCount()).toBe(0);
	} finally {
		await act(async () => root.unmount());
		vi.useRealTimers();
	}
});
