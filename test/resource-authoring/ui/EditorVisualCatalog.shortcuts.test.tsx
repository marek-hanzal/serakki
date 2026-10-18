// @vitest-environment jsdom

import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFixtureFn } from "./EditorVisualCatalog.shortcuts.test/fixture";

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
const shortcutFn = (key = "w") => {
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

// The existing Item list suite protects the shared owner's full retirement/settlement policy.
// These scenarios protect each visual catalog's route identity, typed target and control wiring.
describe.each([
	"artwork",
	"images",
] as const)("%s catalog navigation", (family) => {
	const path = `/desktop/studio/visual-a/${family}?query=resource&filter=all`;
	it.each([
		"Exit",
		"Refresh",
	])(
		"rejects all A/U/W controls during same-tick %s and preserves command settlement",
		async (command) => {
			fixture = await createFixtureFn({
				family,
			});
			const f = fixture;
			const gate = Promise.withResolvers<void>();
			f.awaitIdleFn.mockImplementation(async () => {
				await gate.promise;
				return {
					type: "success",
					value: undefined,
				};
			});
			const retained = [
				"a",
				"u",
				"w",
			].map((key) => shortcutFn(key));
			const buttons = (
				[
					"all",
					"unused",
					"with-note",
				] as const
			).map((filter) => f.filterButtonFn(filter));
			const commit = vi.spyOn(f.router, "commitLocation");
			try {
				await act(async () => {
					if (command === "Exit") f.exitFn();
					else f.refreshFn();
					for (const retainedFn of retained) retainedFn();
					for (const button of buttons) button.click();
				});
				await vi.waitFor(() => expect(f.awaitIdleFn).toHaveBeenCalled());
				expect(commit).not.toHaveBeenCalled();
				expect(f.isPendingFn()).toBe(true);
				for (const button of buttons) expect(button.disabled).toBe(true);
			} finally {
				await act(async () => gate.resolve());
			}
			await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
			expect(f.admission.isNavigationBlockedFn()).toBe(false);
			if (command === "Exit") expect(f.leaveFn).toHaveBeenCalledOnce();
			else expect(f.refreshProjectFn).toHaveBeenCalledOnce();
			await act(async () => {
				for (const retainedFn of retained) retainedFn();
			});
			expect(commit).not.toHaveBeenCalled();
			for (const choice of [
				{
					key: "u",
					filter: "unused",
				},
				{
					key: "w",
					filter: "with-note",
				},
				{
					key: "a",
					filter: "all",
				},
			]) {
				await act(async () => shortcutFn(choice.key)());
				expect(f.router.state.location.search).toEqual({
					query: "resource",
					filter: choice.filter,
				});
			}
		},
	);

	it("rejects the retiring project's filters before replacement commits and admits its successor", async () => {
		const gate = Promise.withResolvers<void>();
		const loaderFn = vi.fn((id: string) => (id === "visual-b" ? gate.promise : undefined));
		fixture = await createFixtureFn({
			family,
			projectLoaderFn: loaderFn,
		});
		const f = fixture;
		const retainedFn = shortcutFn("u");
		let pending: Promise<void> | undefined;
		try {
			await act(async () => {
				pending = f.router.navigate({
					href: path.replace("visual-a", "visual-b").replace("resource", "successor"),
				});
				await Promise.resolve();
			});
			await vi.waitFor(() => expect(loaderFn).toHaveBeenCalledWith("visual-b"));
			const commit = vi.spyOn(f.router, "commitLocation");
			await act(async () => retainedFn());
			expect(commit).not.toHaveBeenCalled();
		} finally {
			await act(async () => {
				gate.resolve();
				await pending;
			});
		}
		const commit = vi.spyOn(f.router, "commitLocation");
		commit.mockClear();
		await act(async () => retainedFn());
		expect(commit).not.toHaveBeenCalled();
		await act(async () => shortcutFn()());
		expect(f.router.state.location.pathname).toBe(`/desktop/studio/visual-b/${family}`);
		expect(f.router.state.location.search).toEqual({
			query: "successor",
			filter: "with-note",
		});
	});

	it("preserves the current query and replace history through keyboard and pointer filters", async () => {
		fixture = await createFixtureFn({
			family,
		});
		const f = fixture;
		const retainedFn = shortcutFn("u");
		await f.navigateFn(path.replace("resource", "current"));
		const length = f.router.history.length;
		await act(async () => retainedFn());
		expect(f.router.state.location.search).toEqual({
			query: "current",
			filter: "unused",
		});
		await act(async () => f.filterButtonFn("with-note").click());
		expect(f.router.state.location.search).toEqual({
			query: "current",
			filter: "with-note",
		});
		await act(async () => f.filterButtonFn("all").click());
		expect(f.router.state.location.search).toEqual({
			query: "current",
			filter: "all",
		});
		expect(f.router.history.length).toBe(length);
	});

	it("allows All to supersede a waiting With note load on the same catalog index", async () => {
		const gate = Promise.withResolvers<void>();
		const loaderFn = vi.fn((filter?: string) =>
			filter === "with-note" ? gate.promise : undefined,
		);
		fixture = await createFixtureFn({
			family,
			filterLoaderFn: loaderFn,
		});
		const f = fixture;
		try {
			await act(async () => shortcutFn()());
			await vi.waitFor(() => expect(loaderFn).toHaveBeenCalledWith("with-note"));
			await act(async () => shortcutFn("a")());
			expect(f.router.state.location.search).toEqual({
				query: "resource",
				filter: "all",
			});
		} finally {
			await act(async () => gate.resolve());
		}
		await vi.waitFor(() => expect(f.router.state.isLoading).toBe(false));
		expect(f.router.state.location.search).toEqual({
			query: "resource",
			filter: "all",
		});
	});

	it("does not replay a queued visual filter after a newer project releases its async blocker", async () => {
		fixture = await createFixtureFn({
			family,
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
				if (nextLocation.search.includes("with-note")) await gate.promise;
				return false;
			},
		);
		const stopFn = f.router.history.block({
			enableBeforeUnload: false,
			blockerFn,
		});
		try {
			await act(async () => shortcutFn()());
			await vi.waitFor(() => expect(blockerFn).toHaveBeenCalled());
			await f.navigateFn(
				path.replace("visual-a", "visual-b").replace("resource", "successor"),
			);
		} finally {
			await act(async () => gate.resolve());
			stopFn();
		}
		await vi.waitFor(() => expect(f.router.state.isLoading).toBe(false));
		expect(f.router.state.location.pathname).toBe(`/desktop/studio/visual-b/${family}`);
		expect(f.router.state.location.search).toEqual({
			query: "successor",
			filter: "all",
		});
	});

	it("rejects old catalog filters while the sibling catalog is waiting", async () => {
		const gate = Promise.withResolvers<void>();
		const loaderFn = vi.fn((filter?: string) =>
			filter === "with-note" ? gate.promise : undefined,
		);
		fixture = await createFixtureFn({
			family,
			filterLoaderFn: loaderFn,
		});
		const f = fixture;
		const retainedFn = shortcutFn("u");
		const sibling = family === "artwork" ? "images" : "artwork";
		let pending: Promise<void> | undefined;
		try {
			await act(async () => {
				pending = f.router.navigate({
					href: `/desktop/studio/visual-a/${sibling}?query=destination&filter=with-note`,
				});
				await Promise.resolve();
			});
			await vi.waitFor(() => expect(loaderFn).toHaveBeenCalledWith("with-note"));
			const commit = vi.spyOn(f.router, "commitLocation");
			await act(async () => retainedFn());
			expect(commit).not.toHaveBeenCalled();
		} finally {
			await act(async () => {
				gate.resolve();
				await pending;
			});
		}
		expect(f.router.state.location.pathname).toBe(`/desktop/studio/visual-a/${sibling}`);
		expect(f.router.state.location.search).toEqual({
			query: "destination",
			filter: "with-note",
		});
	});
});
