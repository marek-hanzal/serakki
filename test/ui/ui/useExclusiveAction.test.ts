// @vitest-environment jsdom

import { act, createElement, StrictMode, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { useExclusiveAction } from "~/ui/ui/useExclusiveAction";

Object.assign(globalThis, {
	IS_REACT_ACT_ENVIRONMENT: true,
});

type Control = ReturnType<typeof useExclusiveAction<"first" | "second">>;

const roots: Array<ReturnType<typeof createRoot>> = [];

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

describe("useExclusiveAction", () => {
	it("retains a default claim through StrictMode effect cleanup", async () => {
		const root = createRoot(document.createElement("div"));
		roots.push(root);
		const admissions: boolean[] = [];
		let control: Control | undefined;
		const Probe = () => {
			control = useExclusiveAction<"first" | "second">();
			const claimFn = control.claimFn;
			useLayoutEffect(() => {
				admissions.push(claimFn("first"));
			}, [
				claimFn,
			]);
			return null;
		};
		await act(async () => root.render(createElement(StrictMode, null, createElement(Probe))));
		expect(admissions).toEqual([
			true,
			false,
		]);
		expect(control?.readActiveFn()).toBe("first");
	});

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

	it("keeps one same-tick mounted claim under StrictMode", async () => {
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		let control: Control | undefined;
		const Probe = () => {
			control = useExclusiveAction<"first" | "second">();
			return null;
		};
		await act(async () => {
			root.render(createElement(StrictMode, null, createElement(Probe)));
		});
		if (control === undefined) throw new Error("Expected exclusive action control.");
		const readActiveFn = control.readActiveFn;

		await act(async () => {
			expect(control?.claimFn("first")).toBe(true);
			expect(control?.readActiveFn()).toBe("first");
			expect(control?.claimFn("second")).toBe(false);
			control?.releaseFn("second");
			expect(control?.readActiveFn()).toBe("first");
			expect(control?.claimFn("second")).toBe(false);
		});
		expect(control.active).toBe("first");
		expect(control.readActiveFn).toBe(readActiveFn);

		await act(async () => {
			control?.releaseFn("first");
			expect(control?.readActiveFn()).toBeNull();
		});
		expect(control.active).toBeNull();
		expect(readActiveFn()).toBeNull();
	});

	it("publishes an initial child action claim before passive subscriptions are installed", async () => {
		const container = document.createElement("div");
		const root = createRoot(container);
		roots.push(root);
		const Claim = ({ control }: { readonly control: Control }) => {
			useLayoutEffect(() => {
				control.claimFn("first");
			}, [
				control.claimFn,
			]);
			return null;
		};
		const Probe = () => {
			const control = useExclusiveAction<"first" | "second">();
			return createElement(
				"div",
				null,
				control.active,
				createElement(Claim, {
					control,
				}),
			);
		};
		await act(async () => root.render(createElement(Probe)));
		expect(container.textContent).toBe("first");
	});
});
