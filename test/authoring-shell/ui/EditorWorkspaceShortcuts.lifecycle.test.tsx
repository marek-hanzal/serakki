// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./EditorItemSpotlight.test/fixture";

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
});
const readShortcutFn = (key = "Mod+Shift+P") => {
	const binding = shortcut.bindings.find(({ hotkey }) => hotkey === key);
	if (binding === undefined) throw new Error(`Missing ${key} shortcut.`);
	return () =>
		binding.callback({
			repeat: false,
		});
};

it.each([
	"departure",
	"project replacement",
	"A to B to A",
] as const)("rejects a retained workspace shortcut after %s", async (retirement) => {
	fixture = await createFixtureFn({
		workspaceShortcuts: true,
	});
	const f = fixture;
	const retainedFn = readShortcutFn();
	if (retirement === "departure") await f.navigateFn("/outside");
	else {
		await f.navigateFn("/desktop/studio/spotlight-b");
		if (retirement === "A to B to A") await f.navigateFn("/desktop/studio/spotlight-a");
	}
	const pathname = f.router.state.location.pathname;
	const navigate = vi.spyOn(f.router, "navigate");
	await act(async () => retainedFn());
	expect(navigate).not.toHaveBeenCalled();
	expect(f.router.state.location.pathname).toBe(pathname);
	if (retirement !== "departure") {
		await act(async () => readShortcutFn()());
		expect(f.router.state.location.pathname).toBe(`${pathname}/project`);
	}
});

it.each([
	"Exit",
	"Refresh",
] as const)(
	"rejects same-tick workspace navigation during %s without disturbing settlement",
	async (command) => {
		fixture = await createFixtureFn({
			workspaceShortcuts: true,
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
		const retainedFn = readShortcutFn();
		const commands = f.readCommandsFn();
		const navigate = vi.spyOn(f.router, "navigate");
		try {
			await act(async () => {
				if (command === "Exit") commands.exit.closeFn();
				else commands.refresh.refreshFn?.();
				retainedFn();
			});
			await vi.waitFor(() => expect(f.awaitIdleFn).toHaveBeenCalled());
			expect(navigate).not.toHaveBeenCalled();
			expect(
				command === "Exit"
					? f.readCommandsFn().exit.pending
					: f.readCommandsFn().refresh.pending,
			).toBe(true);
		} finally {
			await act(async () => gate.resolve());
		}
		await vi.waitFor(() =>
			expect(
				command === "Exit"
					? f.readCommandsFn().exit.pending
					: f.readCommandsFn().refresh.pending,
			).toBe(false),
		);
		if (command === "Exit") expect(f.leaveFn).toHaveBeenCalledOnce();
		else expect(f.refreshProjectFn).toHaveBeenCalledOnce();
		expect(f.admission.isNavigationBlockedFn()).toBe(false);
		await act(async () => retainedFn());
		expect(navigate).not.toHaveBeenCalled();
		await act(async () => readShortcutFn()());
		expect(f.router.state.location.pathname).toBe("/desktop/studio/spotlight-a/project");
	},
);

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
	expect(f.router.state.location.pathname).toBe("/desktop/studio/spotlight-a/project");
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
	expect(f.router.state.location.pathname).toBe("/desktop/studio/spotlight-a");
	expect(f.unsaved.getSnapshotFn().hasDirtySession).toBe(true);
	expect(discardFn).not.toHaveBeenCalled();
	await act(async () => {
		readShortcutFn()();
		await Promise.resolve();
	});
	await vi.waitFor(() => expect(f.unsaved.getSnapshotFn().promptOpen).toBe(true));
	await act(async () => f.unsaved.decideFn("discard"));
	await vi.waitFor(() =>
		expect(f.router.state.location.pathname).toBe("/desktop/studio/spotlight-a/project"),
	);
	expect(discardFn).toHaveBeenCalledOnce();
});

it("rejects old shortcuts while a departure loader waits before React retires the visit", async () => {
	const gate = Promise.withResolvers<void>();
	const startedFn = vi.fn(() => gate.promise);
	fixture = await createFixtureFn({
		workspaceShortcuts: true,
		outsideLoaderFn: startedFn,
	});
	const f = fixture;
	const retainedFn = readShortcutFn();
	let departure: Promise<void> | undefined;
	try {
		await act(async () => {
			departure = f.router.navigate({
				href: "/outside",
			});
			await Promise.resolve();
		});
		await vi.waitFor(() => expect(startedFn).toHaveBeenCalled());
		const navigate = vi.spyOn(f.router, "navigate");
		await act(async () => retainedFn());
		expect(navigate).not.toHaveBeenCalled();
	} finally {
		await act(async () => {
			gate.resolve();
			await departure;
		});
	}
	expect(f.router.state.location.pathname).toBe("/outside");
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
				href: "/desktop/studio/spotlight-a/project",
			});
			await Promise.resolve();
		});
		await vi.waitFor(() => expect(startedFn).toHaveBeenCalled());
		await act(async () => retainedFn());
		await vi.waitFor(() =>
			expect(f.router.state.location.pathname).toBe(
				"/desktop/studio/spotlight-a/editor/items/list",
			),
		);
	} finally {
		await act(async () => {
			gate.resolve();
			await first;
		});
	}
	expect(f.router.state.location.pathname).toBe("/desktop/studio/spotlight-a/editor/items/list");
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
	expect(f.router.state.location.pathname).toBe("/desktop/studio/spotlight-a/project");
});
