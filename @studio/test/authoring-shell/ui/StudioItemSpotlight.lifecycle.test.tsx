// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createSimpleItem } from "~test/game-config-validation/support/gameValidationTestSource";
import { createFixtureFn } from "./StudioItemSpotlight.test/fixture";

const shortcut = vi.hoisted(() => ({
	openFn: (_event: { repeat: boolean }) => undefined,
}));
vi.mock("@tanstack/react-hotkeys", () => ({
	useHotkey: (_key: string, callback: typeof shortcut.openFn) => {
		shortcut.openFn = callback;
	},
}));
vi.mock("~studio/authoring-form/ui/useStudioItemSearchOptions", () => ({
	useStudioItemSearchOptions: () => ({
		items: new Map([
			[
				101,
				{
					...createSimpleItem({
						uid: 101,
						title: "token",
					}),
					uid: 101,
				},
			],
		]),
		options: [],
		searchFn: () => [
			101,
		],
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
const openFn = () =>
	act(async () =>
		shortcut.openFn({
			repeat: false,
		}),
	);

it.each([
	"departure",
	"project replacement",
	"A to B to A",
] as const)("rejects retained selection after %s", async (retirement) => {
	fixture = await createFixtureFn();
	const f = fixture;
	await openFn();
	const retained = f.readControllerFn();
	const oldOpenFn = shortcut.openFn;
	if (retirement === "departure") await f.navigateFn("/outside");
	else {
		await f.navigateFn("/desktop/studio/spotlight-b");
		if (retirement === "A to B to A") await f.navigateFn("/desktop/studio/spotlight-a");
	}
	const pathname = f.router.state.location.pathname;
	const navigate = vi.spyOn(f.router, "navigate");
	await act(async () => {
		oldOpenFn({
			repeat: false,
		});
		retained.selectItemFn(101);
	});
	expect(navigate).not.toHaveBeenCalled();
	expect(f.router.state.location.pathname).toBe(pathname);
	if (retirement !== "departure") {
		expect(f.readControllerFn().open).toBe(false);
		await openFn();
		await act(async () => retained.closeFn());
		expect(f.readControllerFn().open).toBe(true);
	}
});

it("admits only one same-tick selection and rejects selection after Close", async () => {
	fixture = await createFixtureFn();
	const f = fixture;
	await openFn();
	const retained = f.readControllerFn();
	await act(async () => retained.closeFn());
	const navigate = vi.spyOn(f.router, "navigate");
	await act(async () => retained.selectItemFn(101));
	expect(navigate).not.toHaveBeenCalled();
	await openFn();
	await act(async () => {
		retained.selectItemFn(101);
		retained.selectItemFn(101);
	});
	expect(navigate).toHaveBeenCalledOnce();
	expect(f.router.state.location.pathname).toBe(
		"/desktop/studio/spotlight-a/items/101/detail/identity",
	);
});

it("uses the ordinary draft decision for selection and preserves a canceled draft", async () => {
	fixture = await createFixtureFn();
	const f = fixture;
	const discardFn = await f.registerDraftFn();
	await openFn();
	await act(async () => {
		f.readControllerFn().selectItemFn(101);
		await Promise.resolve();
	});
	await vi.waitFor(() => expect(f.unsaved.getSnapshotFn().promptOpen).toBe(true));
	await act(async () => f.unsaved.decideFn("cancel"));
	expect(f.router.state.location.pathname).toBe("/desktop/studio/spotlight-a");
	expect(f.unsaved.getSnapshotFn().hasDirtySession).toBe(true);
	expect(discardFn).not.toHaveBeenCalled();
});
