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
