// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createSimpleItem } from "~test/game-config-validation/support/gameValidationTestSource";
import { createFixtureFn } from "./EditorItemSpotlight.test/fixture";

const shortcut = vi.hoisted(() => ({
	openFn: (_event: { repeat: boolean }) => undefined,
}));
vi.mock("@tanstack/react-hotkeys", () => ({
	useHotkey: (_key: string, callback: typeof shortcut.openFn) => {
		shortcut.openFn = callback;
	},
}));
vi.mock("~/authoring-form/ui/useEditorItemSearchOptions", () => ({
	useEditorItemSearchOptions: () => ({
		items: new Map([
			[
				"token",
				{
					...createSimpleItem("token"),
					uid: "token",
				},
			],
		]),
		options: [],
		searchFn: () => [
			"token",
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
		retained.selectItemFn("token");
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
	await act(async () => retained.selectItemFn("token"));
	expect(navigate).not.toHaveBeenCalled();
	await openFn();
	await act(async () => {
		retained.selectItemFn("token");
		retained.selectItemFn("token");
	});
	expect(navigate).toHaveBeenCalledOnce();
	expect(f.router.state.location.pathname).toBe(
		"/desktop/studio/spotlight-a/editor/items/token/detail/identity",
	);
});

it.each([
	"Exit",
	"Refresh",
] as const)(
	"rejects same-tick selection during %s and preserves accepted settlement",
	async (command) => {
		fixture = await createFixtureFn();
		const f = fixture;
		const gate = Promise.withResolvers<void>();
		f.awaitIdleFn.mockImplementation(async () => {
			await gate.promise;
			return {
				type: "success",
				value: undefined,
			};
		});
		await openFn();
		const retained = f.readControllerFn();
		const retainedOpenFn = shortcut.openFn;
		const commands = f.readCommandsFn();
		const navigate = vi.spyOn(f.router, "navigate");
		try {
			await act(async () => {
				if (command === "Exit") commands.exit.closeFn();
				else commands.refresh.refreshFn?.();
				retained.selectItemFn("token");
				retainedOpenFn({
					repeat: false,
				});
			});
			await vi.waitFor(() => expect(f.awaitIdleFn).toHaveBeenCalled());
			expect(navigate).not.toHaveBeenCalled();
			expect(f.readControllerFn().open).toBe(false);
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
		expect(f.readControllerFn().open).toBe(false);
		await openFn();
		expect(f.readControllerFn().open).toBe(true);
	},
);

it("uses the ordinary draft decision for selection and preserves a canceled draft", async () => {
	fixture = await createFixtureFn();
	const f = fixture;
	const discardFn = await f.registerDraftFn();
	await openFn();
	await act(async () => {
		f.readControllerFn().selectItemFn("token");
		await Promise.resolve();
	});
	await vi.waitFor(() => expect(f.unsaved.getSnapshotFn().promptOpen).toBe(true));
	await act(async () => f.unsaved.decideFn("cancel"));
	expect(f.router.state.location.pathname).toBe("/desktop/studio/spotlight-a");
	expect(f.unsaved.getSnapshotFn().hasDirtySession).toBe(true);
	expect(discardFn).not.toHaveBeenCalled();
});

it("reads identity-rename admission before any rendered shortcut state changes", async () => {
	fixture = await createFixtureFn();
	const f = fixture;
	await openFn();
	const retained = f.readControllerFn();
	const releaseFx = Effect.runSync(f.admission.acquireIdentityRenameFx(() => false));
	const navigate = vi.spyOn(f.router, "navigate");
	try {
		await act(async () => retained.selectItemFn("token"));
		expect(navigate).not.toHaveBeenCalled();
		expect(f.readControllerFn().open).toBe(true);
	} finally {
		Effect.runSync(releaseFx);
	}
	await act(async () => f.readControllerFn().selectItemFn("token"));
	expect(navigate).toHaveBeenCalledOnce();
});
