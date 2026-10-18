// @vitest-environment jsdom

import { useParams } from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./EditorSectionShortcuts.test/fixture";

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
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => ({
		projectId: useParams({
			strict: false,
		}).projectId,
		title: "Section",
	}),
}));
vi.mock("~/authoring-form/ui/useEditorItemSearchOptions", () => ({
	useEditorItemSearchOptions: () => ({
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
		path: "/desktop/studio/section-a/editor/items/item-a/detail/identity",
		key: "a",
		section: "artwork",
	},
	{
		kind: "Project",
		path: "/desktop/studio/section-a/project/detail/general",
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
		const navigate = vi.spyOn(f.router, "navigate");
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
	await f.navigateFn(surface.path.replace("item-a", "item-b"));
	await f.navigateFn(surface.path);
	const navigate = vi.spyOn(f.router, "navigate");
	await act(async () => retainedFn());
	expect(navigate).not.toHaveBeenCalled();
});

it.each(
	surfaces.flatMap((surface) =>
		(
			[
				"Exit",
				"Refresh",
			] as const
		).map((command) => ({
			...surface,
			command,
		})),
	),
)(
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
		const navigate = vi.spyOn(f.router, "navigate");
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
			await act(async () => gate.resolve());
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
	"reads live Spotlight admission for $kind before React disables sections",
	async (surface) => {
		fixture = await createFixtureFn({
			initialPath: surface.path,
		});
		const f = fixture;
		const retainedFn = readShortcutFn(surface.key);
		const navigate = vi.spyOn(f.router, "navigate");
		const openFn = shortcuts.single.get("Mod+Shift+K");
		if (openFn === undefined) throw new Error("Missing Spotlight.");
		await act(async () => {
			openFn(new KeyboardEvent("keydown"));
			retainedFn();
		});
		expect(navigate).not.toHaveBeenCalled();
	},
);

it.each(surfaces)(
	"rejects $kind sections during pending departure and after unmount",
	async (surface) => {
		const gate = Promise.withResolvers<void>();
		const loaderFn = vi.fn(() => gate.promise);
		fixture = await createFixtureFn({
			initialPath: surface.path,
			outsideLoaderFn: loaderFn,
		});
		const f = fixture;
		const retainedFn = readShortcutFn(surface.key);
		let departure: Promise<void> | undefined;
		try {
			await act(async () => {
				departure = f.router.navigate({
					href: "/outside",
				});
				await Promise.resolve();
			});
			await vi.waitFor(() => expect(loaderFn).toHaveBeenCalled());
			const navigate = vi.spyOn(f.router, "navigate");
			await act(async () => retainedFn());
			expect(navigate).not.toHaveBeenCalled();
		} finally {
			await act(async () => {
				gate.resolve();
				await departure;
			});
		}
		const navigate = vi.spyOn(f.router, "navigate");
		navigate.mockClear();
		await act(async () => retainedFn());
		expect(navigate).not.toHaveBeenCalled();
		expect(f.router.state.location.pathname).toBe("/outside");
	},
);

it.each(surfaces)(
	"allows $kind section supersession without a late loader rollback",
	async (surface) => {
		const gate = Promise.withResolvers<void>();
		const loaderFn = vi.fn(() => gate.promise);
		fixture = await createFixtureFn({
			initialPath: surface.path,
			sectionLoaderFn: loaderFn,
		});
		const f = fixture;
		const pendingPath = surface.path.replace(/[^/]+$/, surface.section);
		let first: Promise<void> | undefined;
		try {
			await act(async () => {
				first = f.router.navigate({
					href: pendingPath,
				});
				await Promise.resolve();
			});
			await vi.waitFor(() => expect(loaderFn).toHaveBeenCalled());
			await act(async () => readShortcutFn(surface.kind === "Item" ? "i" : "g")());
			await vi.waitFor(() => expect(f.router.state.location.pathname).toBe(surface.path));
		} finally {
			await act(async () => {
				gate.resolve();
				await first;
			});
		}
		expect(f.router.state.location.pathname).toBe(surface.path);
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
						? surface.path.replace("item-a", "item-b")
						: surface.path.replace("section-a", "section-b")
					).replace(/[^/]+$/, surface.section),
				});
				await Promise.resolve();
			});
			await vi.waitFor(() => expect(loaderFn).toHaveBeenCalled());
			const navigate = vi.spyOn(f.router, "navigate");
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
		initialPath: path + "?defaultTitle=Old&create=true&resourceUid=old",
		sectionLoaderFn: loaderFn,
	});
	const f = fixture;
	const retainedFn = readShortcutFn("a");
	let replacement: Promise<void> | undefined;
	try {
		await act(async () => {
			replacement = f.router.navigate({
				href: path.replace("identity", "artwork") + "?defaultTitle=New&resourceUid=new",
			});
			await Promise.resolve();
		});
		await vi.waitFor(() => expect(loaderFn).toHaveBeenCalled());
		const navigate = vi.spyOn(f.router, "navigate");
		await act(async () => retainedFn());
		expect(navigate).not.toHaveBeenCalled();
	} finally {
		await act(async () => {
			gate.resolve();
			await replacement;
		});
	}
	const navigate = vi.spyOn(f.router, "navigate");
	navigate.mockClear();
	await act(async () => retainedFn());
	expect(navigate).not.toHaveBeenCalled();
	await act(async () => readShortcutFn("i")());
	expect(f.router.state.location.search).toMatchObject({
		defaultTitle: "New",
		resourceUid: "new",
	});
	expect(f.router.state.location.search.create).toBeUndefined();
});
