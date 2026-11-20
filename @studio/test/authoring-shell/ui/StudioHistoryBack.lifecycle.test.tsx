// @vitest-environment jsdom

import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { createFixtureFn } from "./StudioHistoryBack.lifecycle.test/fixture";

let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	vi.restoreAllMocks();
});
const path = "/studio/back-a/build";
const retainedFn = () => {
	const callbackFn = fixture?.callbacks.at(-1);
	if (callbackFn === undefined) throw new Error("Missing Back callback.");
	return callbackFn;
};

it("uses real browser history and keeps a fresh Back usable after replacement", async () => {
	fixture = await createFixtureFn();
	const f = fixture;
	const oldBackFn = retainedFn();
	await f.navigateFn(path.replace("back-a", "back-b"));
	const nativeBack = vi.spyOn(f.router.history, "back");
	const fallbackFn = vi.fn();
	await act(async () => oldBackFn(fallbackFn));
	expect(nativeBack).not.toHaveBeenCalled();
	expect(fallbackFn).not.toHaveBeenCalled();
	await act(async () => {
		f.backFn();
		await vi.waitFor(() => expect(f.router.state.location.pathname).toBe(path));
	});
	expect(nativeBack).toHaveBeenCalledOnce();
});

it.each([
	"Exit",
	"Refresh",
])("rejects browser Back during same-tick %s with an earlier entry", async (command) => {
	fixture = await createFixtureFn();
	const f = fixture;
	await f.navigateFn(path.replace("back-a", "back-b"));
	const gate = Promise.withResolvers<void>();
	f.awaitIdleFn.mockImplementation(async () => {
		await gate.promise;
		return {
			type: "success",
			value: undefined,
		};
	});
	const oldBackFn = retainedFn();
	const nativeBack = vi.spyOn(f.router.history, "back");
	try {
		await act(async () => {
			if (command === "Exit") f.exitFn();
			else f.refreshFn();
			f.backFn();
			oldBackFn(vi.fn());
		});
		await vi.waitFor(() => expect(f.awaitIdleFn).toHaveBeenCalled());
		expect(nativeBack).not.toHaveBeenCalled();
		expect(f.router.state.location.pathname).toBe(path.replace("back-a", "back-b"));
	} finally {
		await act(async () => gate.resolve());
	}
	await vi.waitFor(() =>
		expect(command === "Exit" ? f.leaveFn : f.refreshProjectFn).toHaveBeenCalledOnce(),
	);
	await act(async () => oldBackFn(vi.fn()));
	expect(nativeBack).not.toHaveBeenCalled();
});

it("preserves the dirty draft decision through native Back cancellation and accepted Discard", async () => {
	fixture = await createFixtureFn();
	const f = fixture;
	await f.navigateFn(path.replace("back-a", "back-b"));
	let dirty = true;
	const unregisterFn = await act(async () =>
		f.unsaved.registerFn("back-draft", {
			isDirtyFn: () => dirty,
			isValidFn: () => true,
			ownsRouteFn: () => false,
			discardFn: () => {
				dirty = false;
			},
			saveFn: async () => true,
		}),
	);
	try {
		await act(async () => {
			f.backFn();
			await vi.waitFor(() => expect(f.unsaved.getSnapshotFn().promptOpen).toBe(true));
		});
		await act(async () => {
			await f.unsaved.decideFn("cancel");
			await vi.waitFor(() =>
				expect(window.location.pathname).toBe(path.replace("back-a", "back-b")),
			);
		});
		expect(dirty).toBe(true);
		await act(async () => {
			f.backFn();
			await vi.waitFor(() => expect(f.unsaved.getSnapshotFn().promptOpen).toBe(true));
		});
		await act(async () => {
			await f.unsaved.decideFn("discard");
			await vi.waitFor(() => expect(f.router.state.location.pathname).toBe(path));
		});
		expect(dirty).toBe(false);
	} finally {
		await act(async () => unregisterFn());
	}
});
