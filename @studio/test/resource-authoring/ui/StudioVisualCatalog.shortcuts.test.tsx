// @vitest-environment jsdom

import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFixtureFn } from "./StudioVisualCatalog.shortcuts.test/fixture";

const shortcuts = vi.hoisted(() => new Map<string, (event: KeyboardEvent) => void>());
vi.mock("@tanstack/react-hotkeys", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-hotkeys")>()),
	useHotkeys: (
		bindings: ReadonlyArray<{
			readonly hotkey:
				| string
				| {
						readonly key: string;
				  };
			readonly callback: (event: KeyboardEvent) => void;
		}>,
	) => {
		for (const binding of bindings)
			if (typeof binding.hotkey !== "string")
				shortcuts.set(binding.hotkey.key, binding.callback);
	},
}));
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	shortcuts.clear();
});
const shortcutFn = (key: string) => {
	const callbackFn = shortcuts.get(key);
	if (callbackFn === undefined) throw new Error(`Missing ${key}.`);
	return () =>
		callbackFn(
			new KeyboardEvent("keydown", {
				key,
				cancelable: true,
			}),
		);
};

const artworkSearch = (query = "resource", filter = "all") => ({
	query,
	filter,
});

// Artwork scenarios protect the shared owner's full retirement/settlement policy.
describe("catalog filter retirement", () => {
	it("allows A to supersede a waiting same-project U without late loader rollback", async () => {
		const gate = Promise.withResolvers<void>();
		const loaderFn = vi.fn((filter?: string) =>
			filter === "unused" ? gate.promise : undefined,
		);
		fixture = await createFixtureFn({
			family: "artwork",
			filterLoaderFn: loaderFn,
		});
		const f = fixture;
		try {
			await act(async () => shortcutFn("u")());
			await vi.waitFor(() => expect(loaderFn).toHaveBeenCalledWith("unused"));
			await act(async () => shortcutFn("a")());
			expect(f.router.state.location.search).toEqual(artworkSearch());
		} finally {
			await act(async () => gate.resolve());
		}
		await vi.waitFor(() => expect(f.router.state.isLoading).toBe(false));
		expect(f.router.state.location.search).toEqual(artworkSearch());
	});

	it("does not replay an accepted filter after a newer project navigation releases its async blocker", async () => {
		fixture = await createFixtureFn({
			family: "artwork",
		});
		const f = fixture;
		const gate = Promise.withResolvers<void>();
		const blockerFn = vi.fn(
			async ({
				nextLocation,
			}: {
				readonly nextLocation: {
					readonly search: string;
				};
			}) => {
				if (nextLocation.search.includes("unused")) await gate.promise;
				return false;
			},
		);
		const stopFn = f.router.history.block({
			enableBeforeUnload: false,
			blockerFn,
		});
		try {
			await act(async () => shortcutFn("u")());
			await vi.waitFor(() => expect(blockerFn).toHaveBeenCalled());
			await f.navigateFn("/studio/visual-b/artwork?query=successor&filter=all");
		} finally {
			await act(async () => gate.resolve());
			stopFn();
		}
		await vi.waitFor(() => expect(f.router.state.isLoading).toBe(false));
		expect(f.router.state.location.pathname).toBe("/studio/visual-b/artwork");
		expect(f.router.state.location.search).toEqual(artworkSearch("successor"));
	});

	it("retires a queued U when A keeps the same accepted URL", async () => {
		fixture = await createFixtureFn({
			family: "artwork",
		});
		const f = fixture;
		const gate = Promise.withResolvers<void>();
		const blockerFn = vi.fn(
			async ({
				nextLocation,
			}: {
				readonly nextLocation: {
					readonly search: string;
				};
			}) => {
				if (nextLocation.search.includes("unused")) await gate.promise;
				return false;
			},
		);
		const stopFn = f.router.history.block({
			enableBeforeUnload: false,
			blockerFn,
		});
		try {
			await act(async () => shortcutFn("u")());
			await vi.waitFor(() => expect(blockerFn).toHaveBeenCalled());
			await act(async () => shortcutFn("a")());
		} finally {
			await act(async () => gate.resolve());
			stopFn();
		}
		await vi.waitFor(() => expect(f.router.state.isLoading).toBe(false));
		expect(f.router.state.location.search).toEqual(artworkSearch());
	});

	it("retires queued U before same-tick Refresh and keeps its accepted settlement", async () => {
		fixture = await createFixtureFn({
			family: "artwork",
		});
		const f = fixture;
		const filterGate = Promise.withResolvers<void>();
		const commandGate = Promise.withResolvers<void>();
		f.awaitIdleFn.mockImplementation(async () => {
			await commandGate.promise;
			return {
				type: "success",
				value: undefined,
			};
		});
		const blockerFn = vi.fn(async () => {
			await filterGate.promise;
			return false;
		});
		const stopFn = f.router.history.block({
			enableBeforeUnload: false,
			blockerFn,
		});
		try {
			await act(async () => shortcutFn("u")());
			await vi.waitFor(() => expect(blockerFn).toHaveBeenCalled());
			await act(async () => {
				f.refreshFn();
				filterGate.resolve();
			});
			await vi.waitFor(() => expect(f.awaitIdleFn).toHaveBeenCalled());
			expect(f.router.state.location.search).toEqual(artworkSearch());
			expect(f.isPendingFn()).toBe(true);
		} finally {
			try {
				await act(async () => {
					filterGate.resolve();
					commandGate.resolve();
					await vi.waitFor(() => expect(f.admission.isNavigationBlockedFn()).toBe(false));
				});
			} finally {
				stopFn();
			}
		}
		await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
		expect(f.admission.isNavigationBlockedFn()).toBe(false);
		expect(f.refreshProjectFn).toHaveBeenCalledOnce();
	});
});

// These scenarios protect each visual catalog's route identity, typed target and control wiring.
describe.each([
	"artwork",
	"images",
] as const)("%s catalog navigation", (family) => {
	it("rejects old catalog filters while the sibling catalog is waiting", async () => {
		const gate = Promise.withResolvers<void>();
		const loaderFn = vi.fn((filter?: string) =>
			filter === "unused" ? gate.promise : undefined,
		);
		fixture = await createFixtureFn({
			family,
			filterLoaderFn: loaderFn,
		});
		const f = fixture;
		const retainedFn = shortcutFn("a");
		const sibling = family === "artwork" ? "images" : "artwork";
		let pending: Promise<void> | undefined;
		try {
			await act(async () => {
				pending = f.router.navigate({
					href: `/studio/visual-a/${sibling}?query=destination&filter=unused`,
				});
				await Promise.resolve();
			});
			await vi.waitFor(() => expect(loaderFn).toHaveBeenCalledWith("unused"));
			const commit = vi.spyOn(f.router, "commitLocation");
			await act(async () => retainedFn());
			expect(commit).not.toHaveBeenCalled();
		} finally {
			await act(async () => {
				gate.resolve();
				await pending;
			});
		}
		expect(f.router.state.location.pathname).toBe(`/studio/visual-a/${sibling}`);
		expect(f.router.state.location.search).toEqual({
			query: "destination",
			filter: "unused",
		});
	});
});
