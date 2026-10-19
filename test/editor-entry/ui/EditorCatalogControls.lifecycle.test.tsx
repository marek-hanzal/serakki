// @vitest-environment jsdom
import { act, createElement, type ComponentProps } from "react";
import { expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { createFixtureFn } from "~test/resource-authoring/ui/EditorVisualCatalog.shortcuts.test/fixture";

const controls = vi.hoisted(() => {
	let changeFn: ((value: string) => void) | undefined;
	return {
		changeFn,
	};
});
vi.mock("~/ui/ui/SearchInput", async (importOriginal) => {
	const original = await importOriginal<typeof import("~/ui/ui/SearchInput")>();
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

it.each([
	"Exit",
	"Refresh",
] as const)(
	"rejects Clear search in the same tick as %s and admits fresh controls after settlement",
	async (command) => {
		const fixture = await createFixtureFn({
			family: "images",
		});
		const gate = Promise.withResolvers<void>();
		fixture.awaitIdleFn.mockImplementation(async () => {
			await gate.promise;
			return {
				type: "success",
				value: undefined,
			};
		});
		const oldChangeFn = currentChangeFn();
		const clear = fixture.host.querySelector<HTMLButtonElement>('[data-action="clear search"]');
		if (clear === null) throw new Error("Missing clear search.");
		const commit = vi.spyOn(fixture.router, "commitLocation");
		try {
			await act(async () => {
				if (command === "Exit") fixture.exitFn();
				else fixture.refreshFn();
				clear.click();
			});
			await vi.waitFor(() => expect(fixture.awaitIdleFn).toHaveBeenCalled());
			expect(commit).not.toHaveBeenCalled();
			expect(fixture.router.state.location.search.query).toBe("resource");
			await act(async () => gate.resolve());
			await vi.waitFor(() => expect(fixture.isPendingFn()).toBe(false));
			await act(async () => oldChangeFn(""));
			expect(commit).not.toHaveBeenCalled();
			await act(async () => currentChangeFn()(""));
			await vi.waitFor(() => expect(fixture.router.state.location.search.query).toBe(""));
		} finally {
			await act(async () => gate.resolve());
			await fixture.closeFn();
		}
	},
);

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
		expect(fixture.refreshProjectFn).toHaveBeenCalledOnce();
		expect(fixture.isPendingFn()).toBe(false);
		expect(fixture.admission.isNavigationBlockedFn()).toBe(false);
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

it("does not revive a captured history Clear after Exit Cancel and allows fresh typing", async () => {
	const fixture = await createFixtureFn({
		family: "images",
	});
	const unsaved = RendererRuntime.runSync(EditorUnsavedChanges);
	const unregisterFn = unsaved.registerFn("search-exit-cancel", {
		isDirtyFn: () => true,
		isValidFn: () => true,
		ownsRouteFn: () => true,
		discardFn: () => undefined,
		saveFn: async () => true,
	});
	const gate = Promise.withResolvers<void>();
	const blockerFn = vi.fn(
		async ({
			nextLocation,
		}: {
			readonly nextLocation: {
				readonly search: string;
			};
		}) => {
			if (new URLSearchParams(nextLocation.search).get("query") === "") await gate.promise;
			return false;
		},
	);
	const stopFn = fixture.router.history.block({
		enableBeforeUnload: false,
		blockerFn,
	});
	const oldChangeFn = currentChangeFn();
	try {
		await act(async () => oldChangeFn(""));
		await vi.waitFor(() => expect(blockerFn).toHaveBeenCalled());
		await act(async () => fixture.exitFn());
		await vi.waitFor(() => expect(unsaved.getSnapshotFn().promptOpen).toBe(true));
		const cancel = fixture.host.querySelector<HTMLButtonElement>(
			'[data-action="cancel navigation"]',
		);
		if (cancel === null) throw new Error("Missing native Cancel.");
		await act(async () => cancel.click());
		await vi.waitFor(() => expect(fixture.isPendingFn()).toBe(false));
		await act(async () => gate.resolve());
		expect(fixture.leaveFn).not.toHaveBeenCalled();
		expect(fixture.router.state.location.search.query).toBe("resource");
		await act(async () => oldChangeFn(""));
		expect(fixture.router.state.location.search.query).toBe("resource");
		await act(async () => currentChangeFn()("after cancel"));
		await vi.waitFor(() =>
			expect(fixture.router.state.location.search.query).toBe("after cancel"),
		);
		await act(async () => currentChangeFn()(""));
		await vi.waitFor(() => expect(fixture.router.state.location.search.query).toBe(""));
	} finally {
		gate.resolve();
		stopFn();
		unregisterFn();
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
