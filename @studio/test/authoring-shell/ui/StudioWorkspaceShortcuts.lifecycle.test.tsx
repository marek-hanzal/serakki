// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./StudioItemSpotlight.test/fixture";

const shortcut = vi.hoisted(() => {
	const bindings: ReadonlyArray<{
		readonly hotkey: string;
		readonly callback: (event: { repeat: boolean }) => void;
	}> = [];
	return {
		bindings,
	};
});
vi.mock("@tanstack/react-hotkeys", () => ({
	useHotkey: () => undefined,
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

it("reads live replacement admission before the rendered enabled flag changes", async () => {
	fixture = await createFixtureFn({
		workspaceShortcuts: true,
	});
	const f = fixture;
	const retainedFn = readShortcutFn();
	const releaseFx = Effect.runSync(f.admission.acquireReplacementFx(() => false));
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
