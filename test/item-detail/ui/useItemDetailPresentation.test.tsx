// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { useItemDetailPresentation } from "~/item-detail/ui/useItemDetailPresentation";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const view = (
	itemId: string,
	itemUid = itemId,
	stale = false,
): useItemDetailPresentation.Props => ({
	target: {
		kind: "runtime",
		itemId,
		origin: null,
	},
	stale,
	detail: {
		itemUid,
		title: itemUid,
		sourceUrl: itemUid,
		description: "",
		ui: "simple",
		lines: [],
		canMake: false,
		disabledLineUids: [],
		lineBlockingHints: {},
		materialVisualAvailableLineUids: [],
		playReadyLineUids: [],
		defaultLineDisabled: true,
		defaultLinePlayReady: false,
		defaultLineAutofillCovered: false,
	},
});

afterEach(() => vi.useRealTimers());

it("coalesces continuing replacements at fixed deadlines and eventually presents the final live state", async () => {
	vi.useFakeTimers();
	let output: useItemDetailPresentation.Output | undefined;
	const Probe = (props: useItemDetailPresentation.Props) => {
		output = useItemDetailPresentation(props);
		return null;
	};
	const root = createRoot(document.createElement("div"));
	const renderFn = async (props: useItemDetailPresentation.Props) => {
		await act(async () => root.render(<Probe {...props} />));
	};
	const advanceFn = async (ms: number) => {
		await act(async () => vi.advanceTimersByTime(ms));
	};
	try {
		await renderFn(view("A"));
		await renderFn(view("B"));
		expect(output).toMatchObject({
			pending: true,
			target: {
				itemId: "A",
			},
		});
		await advanceFn(100);
		await renderFn(view("C"));
		await advanceFn(99);
		await renderFn(view("D"));
		expect(output?.target).toMatchObject({
			itemId: "A",
		});
		await advanceFn(1);
		expect(output).toMatchObject({
			pending: false,
			target: {
				itemId: "D",
			},
		});
		await renderFn(view("E"));
		await advanceFn(199);
		await renderFn(view("F"));
		await advanceFn(1);
		expect(output).toMatchObject({
			pending: false,
			target: {
				itemId: "F",
			},
		});
		const final = view("F");
		await renderFn({
			...final,
			detail:
				final.detail === undefined
					? undefined
					: {
							...final.detail,
							units: {
								remaining: 2,
								total: 5,
							},
						},
		});
		expect(output).toMatchObject({
			pending: false,
			detail: {
				units: {
					remaining: 2,
				},
			},
		});
		const sampled = new Set<string | undefined>();
		for (let index = 0; index < 250; index++) {
			await renderFn(view("blinking-owner", `phase:${index}`));
			expect(vi.getTimerCount()).toBe(1);
			await advanceFn(5);
			if (!output?.pending) sampled.add(output?.detail?.itemUid);
		}
		expect(sampled.size).toBeGreaterThan(3);
		await advanceFn(200);
		expect(output).toMatchObject({
			pending: false,
			target: {
				itemId: "blinking-owner",
			},
			detail: {
				itemUid: "phase:249",
			},
		});
	} finally {
		await act(async () => root.unmount());
	}
});

it("delays same-identity transformations and Gone while disabling the old view immediately", async () => {
	vi.useFakeTimers();
	let output: useItemDetailPresentation.Output | undefined;
	const Probe = (props: useItemDetailPresentation.Props) => {
		output = useItemDetailPresentation(props);
		return null;
	};
	const root = createRoot(document.createElement("div"));
	try {
		await act(async () => root.render(<Probe {...view("owner", "original")} />));
		await act(async () => root.render(<Probe {...view("owner", "transformed")} />));
		expect(output).toMatchObject({
			pending: true,
			detail: {
				itemUid: "original",
			},
		});
		await act(async () => vi.advanceTimersByTime(200));
		expect(output).toMatchObject({
			pending: false,
			detail: {
				itemUid: "transformed",
			},
		});
		await act(async () => root.render(<Probe {...view("owner", "transformed", true)} />));
		expect(output).toMatchObject({
			pending: true,
			stale: false,
		});
		await act(async () => vi.advanceTimersByTime(200));
		expect(output).toMatchObject({
			pending: false,
			stale: true,
			detail: {
				itemUid: "transformed",
			},
		});
		await act(async () => root.render(<Probe {...view("next")} />));
		expect(vi.getTimerCount()).toBe(1);
	} finally {
		await act(async () => root.unmount());
	}
	expect(vi.getTimerCount()).toBe(0);
});
