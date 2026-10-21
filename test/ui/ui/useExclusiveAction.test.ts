// @vitest-environment jsdom

// @vitest-environment jsdom
import { act, createElement, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { useExclusiveAction } from "~/ui/ui/useExclusiveAction";

Object.assign(globalThis, {
	IS_REACT_ACT_ENVIRONMENT: true,
});

const roots: Array<ReturnType<typeof createRoot>> = [];

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

describe("useExclusiveAction", () => {
	it("keeps the current request identity when an obsolete controller is released", async () => {
		const root = createRoot(document.createElement("div"));
		roots.push(root);
		let control: ReturnType<typeof useExclusiveAction<AbortController>> | undefined;
		const Probe = () => {
			control = useExclusiveAction<AbortController>();
			return null;
		};
		await act(async () => root.render(createElement(StrictMode, null, createElement(Probe))));
		const oldRequest = new AbortController();
		const currentRequest = new AbortController();
		await act(async () => {
			expect(control?.claimFn(oldRequest)).toBe(true);
			control?.releaseFn(oldRequest);
			expect(control?.claimFn(currentRequest)).toBe(true);
			control?.releaseFn(oldRequest);
			expect(control?.readActiveFn()).toBe(currentRequest);
			expect(control?.claimFn(oldRequest)).toBe(false);
		});
		expect(control?.active).toBe(currentRequest);
	});
});
