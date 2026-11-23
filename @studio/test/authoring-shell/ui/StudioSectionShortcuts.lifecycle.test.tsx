// long-file: 256 lines; one lifecycle proof of the shared route visit: retirement, admission and waiting identity or seed replacement over the Item and Project section surfaces.
// @vitest-environment jsdom

import { useParams } from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./StudioSectionShortcuts.test/fixture";

const shortcuts = vi.hoisted(() => ({
	sections: new Map<string, (event: KeyboardEvent) => void>(),
	single: new Map<string, (event: KeyboardEvent) => void>(),
}));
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
				shortcuts.sections.set(binding.hotkey.key, binding.callback);
	},
	useHotkey: (key: string, callback: (event: KeyboardEvent) => void) => {
		shortcuts.single.set(key, callback);
	},
}));
vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => ({
		projectId: useParams({
			strict: false,
		}).projectId,
		title: "Section",
	}),
}));
vi.mock("~studio/authoring-form/ui/useStudioItemSearchOptions", () => ({
	useStudioItemSearchOptions: () => ({
		items: new Map(),
		options: [],
		searchFn: () => [],
	}),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	shortcuts.sections.clear();
	shortcuts.single.clear();
});
const surfaces = [
	{
		kind: "Item",
		path: "/studio/section-a/items/6101/detail/identity",
		key: "a",
		section: "artwork",
	},
	{
		kind: "Project",
		path: "/studio/section-a/project/detail/general",
		key: "b",
		section: "board",
	},
] as const;
const readShortcutFn = (key: string) => {
	const callbackFn = shortcuts.sections.get(key);
	if (callbackFn === undefined) throw new Error(`Missing ${key}.`);
	return () =>
		callbackFn(
			new KeyboardEvent("keydown", {
				key,
				cancelable: true,
			}),
		);
};

it.each(surfaces)(
	"rejects retired $kind callbacks after project A to B to A and detail/form replacement",
	async (surface) => {
		fixture = await createFixtureFn({
			initialPath: surface.path,
		});
		const f = fixture;
		const retainedFn = readShortcutFn(surface.key);
		await f.navigateFn(surface.path.replace("section-a", "section-b"));
		await f.navigateFn(surface.path);
		const navigate = vi.spyOn(f.router, "commitLocation");
		await act(async () => retainedFn());
		expect(navigate).not.toHaveBeenCalled();
		const detailFn = readShortcutFn(surface.key);
		await f.navigateFn(surface.path.replace("/detail/", "/form/"));
		navigate.mockClear();
		await act(async () => detailFn());
		expect(navigate).not.toHaveBeenCalled();
		await act(async () => readShortcutFn(surface.key)());
		expect(f.router.state.location.pathname).toBe(
			surface.path.replace("/detail/", "/form/").replace(/[^/]+$/, surface.section),
		);
	},
);

it("rejects an Item callback after Item A to B to A", async () => {
	const surface = surfaces[0];
	fixture = await createFixtureFn({
		initialPath: surface.path,
	});
	const f = fixture;
	const retainedFn = readShortcutFn(surface.key);
	await f.navigateFn(surface.path.replace("/6101/", "/6102/"));
	await f.navigateFn(surface.path);
	const navigate = vi.spyOn(f.router, "commitLocation");
	await act(async () => retainedFn());
	expect(navigate).not.toHaveBeenCalled();
});

it.each([
	{
		...surfaces[0],
		command: "Exit",
	},
	{
		...surfaces[1],
		command: "Refresh",
	},
] as const)(
	"rejects same-tick $kind sections during $command and preserves accepted settlement",
	async (surface) => {
		fixture = await createFixtureFn({
			initialPath: surface.path,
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
		const retainedFn = readShortcutFn(surface.key);
		const navigate = vi.spyOn(f.router, "commitLocation");
		try {
			await act(async () => {
				if (surface.command === "Exit") f.exitFn();
				else f.refreshFn();
				retainedFn();
			});
			await vi.waitFor(() => expect(f.awaitIdleFn).toHaveBeenCalled());
			expect(navigate).not.toHaveBeenCalled();
			expect(f.isPendingFn()).toBe(true);
		} finally {
			await act(async () => {
				gate.resolve();
				await vi.waitFor(() => expect(f.admission.isNavigationBlockedFn()).toBe(false));
			});
		}
		await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
		expect(f.admission.isNavigationBlockedFn()).toBe(false);
		if (surface.command === "Exit") expect(f.leaveFn).toHaveBeenCalledOnce();
		else expect(f.refreshProjectFn).toHaveBeenCalledOnce();
		await act(async () => retainedFn());
		expect(navigate).not.toHaveBeenCalled();
		await act(async () => readShortcutFn(surface.key)());
		expect(f.router.state.location.pathname).toBe(
			surface.path.replace(/[^/]+$/, surface.section),
		);
	},
);

it.each(surfaces)(
	"rejects $kind identity replacement before React retires the old route",
	async (surface) => {
		const gate = Promise.withResolvers<void>();
		const loaderFn = vi.fn(() => gate.promise);
		fixture = await createFixtureFn({
			initialPath: surface.path,
			sectionLoaderFn: loaderFn,
		});
		const f = fixture;
		const retainedFn = readShortcutFn(surface.key);
		let replacement: Promise<void> | undefined;
		try {
			await act(async () => {
				replacement = f.router.navigate({
					href: (surface.kind === "Item"
						? surface.path.replace("/6101/", "/6102/")
						: surface.path.replace("section-a", "section-b")
					).replace(/[^/]+$/, surface.section),
				});
				await Promise.resolve();
			});
			await vi.waitFor(() => expect(loaderFn).toHaveBeenCalled());
			const navigate = vi.spyOn(f.router, "commitLocation");
			await act(async () => retainedFn());
			expect(navigate).not.toHaveBeenCalled();
		} finally {
			await act(async () => {
				gate.resolve();
				await replacement;
			});
		}
	},
);

it("retires an Item form callback before and after its preserved route seed changes", async () => {
	const path = surfaces[0].path.replace("/detail/", "/form/");
	const gate = Promise.withResolvers<void>();
	const loaderFn = vi.fn(() => gate.promise);
	fixture = await createFixtureFn({
		initialPath: path + "?defaultTitle=Old&create=true&resourceUid=6201",
		sectionLoaderFn: loaderFn,
	});
	const f = fixture;
	const retainedFn = readShortcutFn("a");
	let replacement: Promise<void> | undefined;
	try {
		await act(async () => {
			replacement = f.router.navigate({
				href: path.replace("identity", "artwork") + "?defaultTitle=New&resourceUid=6202",
			});
			await Promise.resolve();
		});
		await vi.waitFor(() => expect(loaderFn).toHaveBeenCalled());
		const navigate = vi.spyOn(f.router, "commitLocation");
		await act(async () => retainedFn());
		expect(navigate).not.toHaveBeenCalled();
	} finally {
		await act(async () => {
			gate.resolve();
			await replacement;
		});
	}
	const navigate = vi.spyOn(f.router, "commitLocation");
	navigate.mockClear();
	await act(async () => retainedFn());
	expect(navigate).not.toHaveBeenCalled();
	await act(async () => readShortcutFn("i")());
	expect(f.router.state.location.search).toMatchObject({
		defaultTitle: "New",
		resourceUid: 6202,
	});
	expect(f.router.state.location.search.create).toBeUndefined();
});
