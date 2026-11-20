// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./StudioItemSpotlight.test/fixture";

const shortcut = vi.hoisted(() => {
	const bindings: ReadonlyArray<{
		readonly hotkey: string;
		readonly callback: (event: { repeat: boolean }) => void;
	}> = [];
	return {
		openFn: (_event: { repeat: boolean }) => undefined,
		bindings,
	};
});
vi.mock("@tanstack/react-hotkeys", () => ({
	useHotkey: (_key: string, callback: typeof shortcut.openFn) => {
		shortcut.openFn = callback;
	},
	useHotkeys: (bindings: typeof shortcut.bindings) => {
		shortcut.bindings = bindings;
	},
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
});
const readShortcutFn = (key = "Mod+Shift+P") => {
	const binding = shortcut.bindings.find(({ hotkey }) => hotkey === key);
	if (binding === undefined) throw new Error(`Missing ${key} shortcut.`);
	return () =>
		binding.callback({
			repeat: false,
		});
};

it("rejects a retained workspace shortcut after A to B to A", async () => {
	fixture = await createFixtureFn({
		workspaceShortcuts: true,
	});
	const f = fixture;
	const retainedFn = readShortcutFn();
	await f.navigateFn("/studio/spotlight-b");
	await f.navigateFn("/studio/spotlight-a");
	const pathname = f.router.state.location.pathname;
	const navigate = vi.spyOn(f.router, "navigate");
	await act(async () => retainedFn());
	expect(navigate).not.toHaveBeenCalled();
	expect(f.router.state.location.pathname).toBe(pathname);
	await act(async () => readShortcutFn()());
	expect(f.router.state.location.pathname).toBe(`${pathname}/project`);
});

it("reads Spotlight admission in the opening tick and retires the earlier shortcut", async () => {
	fixture = await createFixtureFn({
		workspaceShortcuts: true,
	});
	const f = fixture;
	const retainedFn = readShortcutFn();
	const navigate = vi.spyOn(f.router, "navigate");
	await act(async () => {
		shortcut.openFn({
			repeat: false,
		});
		retainedFn();
	});
	expect(navigate).not.toHaveBeenCalled();
	expect(f.readControllerFn().open).toBe(true);
	await act(async () => readShortcutFn()());
	expect(navigate).not.toHaveBeenCalled();
	await act(async () => f.readControllerFn().closeFn());
	await act(async () => retainedFn());
	expect(navigate).not.toHaveBeenCalled();
	await act(async () => readShortcutFn()());
	expect(f.router.state.location.pathname).toBe("/studio/spotlight-a/project");
});

it("keeps the draft after Cancel and admits a fresh workspace decision", async () => {
	fixture = await createFixtureFn({
		workspaceShortcuts: true,
	});
	const f = fixture;
	const discardFn = await f.registerDraftFn();
	const retainedFn = readShortcutFn();
	await act(async () => {
		retainedFn();
		await Promise.resolve();
	});
	await vi.waitFor(() => expect(f.unsaved.getSnapshotFn().promptOpen).toBe(true));
	const navigate = vi.spyOn(f.router, "navigate");
	await act(async () => retainedFn());
	expect(navigate).not.toHaveBeenCalled();
	await act(async () => f.unsaved.decideFn("cancel"));
	expect(f.router.state.location.pathname).toBe("/studio/spotlight-a");
	expect(f.unsaved.getSnapshotFn().hasDirtySession).toBe(true);
	expect(discardFn).not.toHaveBeenCalled();
	await act(async () => {
		readShortcutFn()();
		await Promise.resolve();
	});
	await vi.waitFor(() => expect(f.unsaved.getSnapshotFn().promptOpen).toBe(true));
	await act(async () => f.unsaved.decideFn("discard"));
	await vi.waitFor(() =>
		expect(f.router.state.location.pathname).toBe("/studio/spotlight-a/project"),
	);
	expect(discardFn).toHaveBeenCalledOnce();
});

it("lets a current shortcut supersede another workspace loader without a late rollback", async () => {
	const gate = Promise.withResolvers<void>();
	const startedFn = vi.fn(() => gate.promise);
	fixture = await createFixtureFn({
		workspaceShortcuts: true,
		projectLoaderFn: startedFn,
	});
	const f = fixture;
	const retainedFn = readShortcutFn("Mod+Shift+I");
	let first: Promise<void> | undefined;
	try {
		await act(async () => {
			first = f.router.navigate({
				href: "/studio/spotlight-a/project",
			});
			await Promise.resolve();
		});
		await vi.waitFor(() => expect(startedFn).toHaveBeenCalled());
		await act(async () => retainedFn());
		await vi.waitFor(() =>
			expect(f.router.state.location.pathname).toBe("/studio/spotlight-a/items/list"),
		);
	} finally {
		await act(async () => {
			gate.resolve();
			await first;
		});
	}
	expect(f.router.state.location.pathname).toBe("/studio/spotlight-a/items/list");
});

it("reads live rename admission before the rendered enabled flag changes", async () => {
	fixture = await createFixtureFn({
		workspaceShortcuts: true,
	});
	const f = fixture;
	const retainedFn = readShortcutFn();
	const releaseFx = Effect.runSync(f.admission.acquireIdentityRenameFx(() => false));
	const navigate = vi.spyOn(f.router, "navigate");
	try {
		await act(async () => retainedFn());
		expect(navigate).not.toHaveBeenCalled();
	} finally {
		Effect.runSync(releaseFx);
	}
	await act(async () => retainedFn());
	expect(f.router.state.location.pathname).toBe("/studio/spotlight-a/project");
});
