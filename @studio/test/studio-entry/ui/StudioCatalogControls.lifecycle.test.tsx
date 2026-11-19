// @vitest-environment jsdom
import { act, createElement, type ComponentProps } from "react";
import { expect, it, vi } from "vitest";

import { createFixtureFn } from "~test/resource-authoring/ui/StudioVisualCatalog.shortcuts.test/fixture";

const controls = vi.hoisted(() => {
	let changeFn: ((value: string) => void) | undefined;
	return {
		changeFn,
	};
});
vi.mock("~studio/ui/ui/SearchInput", async (importOriginal) => {
	const original = await importOriginal<typeof import("~studio/ui/ui/SearchInput")>();
	return {
		SearchInput: (props: ComponentProps<typeof original.SearchInput>) => {
			controls.changeFn = props.onValueChangeFn;
			return createElement(original.SearchInput, props);
		},
	};
});
const currentChangeFn = () => {
	const callbackFn = controls.changeFn;
	if (callbackFn === undefined) throw new Error("Missing catalog query callback.");
	return callbackFn;
};

it("retires an uncommitted debounce through completed Refresh and accepts fresh typing and Clear", async () => {
	const fixture = await createFixtureFn({
		family: "images",
	});
	vi.useFakeTimers({
		toFake: [
			"setTimeout",
			"clearTimeout",
		],
	});
	const oldChangeFn = currentChangeFn();
	const commit = vi.spyOn(fixture.router, "commitLocation");
	try {
		await act(async () => {
			oldChangeFn("retired search");
			fixture.refreshFn();
		});
		await act(async () => vi.advanceTimersByTimeAsync(0));
		// Refresh also joins the real Board replacement; the debounce clock cannot settle that I/O.
		await vi.waitFor(async () => {
			await act(async () => undefined);
			expect(fixture.refreshProjectFn).toHaveBeenCalledOnce();
			expect(fixture.isPendingFn()).toBe(false);
			expect(fixture.admission.isNavigationBlockedFn()).toBe(false);
		});
		await act(async () => {
			oldChangeFn("");
			await vi.advanceTimersByTimeAsync(1000);
		});
		expect(commit).not.toHaveBeenCalled();
		expect(fixture.router.state.location.search.query).toBe("resource");
		expect(fixture.host.querySelector<HTMLInputElement>("input[type=search]")?.value).toBe(
			"resource",
		);
		await act(async () => currentChangeFn()("current search"));
		await act(async () => vi.advanceTimersByTimeAsync(250));
		expect(fixture.router.state.location.search.query).toBe("current search");
		await act(async () => currentChangeFn()(""));
		expect(fixture.router.state.location.search.query).toBe("");
	} finally {
		vi.useRealTimers();
		await fixture.closeFn();
	}
});

it("rejects the original A callback after A to B to A without replacing a fresh query draft", async () => {
	const fixture = await createFixtureFn({
		family: "images",
	});
	const oldChangeFn = currentChangeFn();
	try {
		await fixture.navigateFn("/desktop/studio/visual-b/images?query=successor&filter=all");
		await fixture.navigateFn("/desktop/studio/visual-a/images?query=returned&filter=all");
		const commit = vi.spyOn(fixture.router, "commitLocation");
		await act(async () => oldChangeFn(""));
		expect(commit).not.toHaveBeenCalled();
		expect(fixture.router.state.location.search.query).toBe("returned");
		await act(async () => {
			currentChangeFn()("fresh input");
			oldChangeFn("retired input");
		});
		await vi.waitFor(() =>
			expect(fixture.router.state.location.search.query).toBe("fresh input"),
		);
	} finally {
		await fixture.closeFn();
	}
});
