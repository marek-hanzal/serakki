// @vitest-environment jsdom
import { Effect } from "effect";
import { act } from "react";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { SettingsCommandAtom } from "~/application-settings/atom/SettingsCommandAtom";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { buttonByText, linkByText, renderSettings } from "./Settings.test/fixture";

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());

it("denies direct Dev entry in player mode while retaining ordinary Cheat tools", async () => {
	const { container, router, hardReset, openDiagnostics, readCliStatus } = await renderSettings(
		[
			"/desktop/settings/dev",
		],
		{
			developerMode: false,
		},
	);
	expect(router.state.location.pathname).toBe("/desktop/settings/common");
	expect(container.querySelector('[data-action="open dev settings"]')).toBeNull();
	expect(hardReset).not.toHaveBeenCalled();
	expect(openDiagnostics).not.toHaveBeenCalled();
	expect(readCliStatus).not.toHaveBeenCalled();
	await act(async () => linkByText(container, "Game").click());
	expect(container.querySelector('[data-ui="SettingsCheatAvailability"]')).not.toBeNull();
});

it("keeps history Back pending through the target load so another Back or Escape cannot pop past the Game", async () => {
	let completeFn = () => {};
	const ready = new Promise<void>((resolveFn) => {
		completeFn = resolveFn;
	});
	const { container, router, registry } = await renderSettings(
		[
			"/desktop/main-menu",
			"/desktop/game/exact.package",
			"/desktop/settings",
		],
		{
			beforeGameLoadFn: () => ready,
		},
	);
	const back = buttonByText(container, "Back");
	const popFn = vi.spyOn(router.history, "back");
	await act(async () => back.click());
	try {
		expect(popFn).toHaveBeenCalledTimes(1);
		await act(async () => {
			linkByText(container, "Dev").click();
			back.click();
			window.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Escape",
					cancelable: true,
				}),
			);
		});
		expect(popFn).toHaveBeenCalledTimes(1);
		expect(router.state.location.pathname).toBe("/desktop/game/exact.package");
		expect(registry.get(SettingsCommandAtom)).toEqual({
			kind: "pending",
			action: "exit",
		});
	} finally {
		await act(async () => completeFn());
	}
	await vi.waitFor(() =>
		expect(router.state.resolvedLocation?.pathname).toBe("/desktop/game/exact.package"),
	);
	expect(registry.get(SettingsCommandAtom)).toEqual({
		kind: "idle",
	});
});

it("waits for the actual browser Back acknowledgement and releases both observers after route settlement", async () => {
	const { container, router, registry } = await renderSettings([
		"/desktop/game/exact.package",
		"/desktop/settings",
	]);
	const traverseFn = router.history.back;
	vi.spyOn(router.history, "back").mockImplementation(() => {});
	const historyObservers = router.history.subscribers.size;
	const routeObservers = router.subscribers.size;
	const section = linkByText(container, "Dev");
	await act(async () => {
		buttonByText(container, "Back").click();
		section.click();
	});
	expect(router.state.location.pathname).toBe("/desktop/settings/common");
	expect(router.history.subscribers.size).toBe(historyObservers + 1);
	expect(router.subscribers.size).toBe(routeObservers + 1);
	await act(async () => {
		await router.invalidate();
	});
	expect(registry.get(SettingsCommandAtom)).toEqual({
		kind: "pending",
		action: "exit",
	});
	await act(async () => traverseFn());
	await vi.waitFor(() =>
		expect(router.state.resolvedLocation?.pathname).toBe("/desktop/game/exact.package"),
	);
	expect(registry.get(SettingsCommandAtom)).toEqual({
		kind: "idle",
	});
	expect(router.history.subscribers.size).toBe(historyObservers);
	expect(router.subscribers.size).toBe(routeObservers);
});

it.each([
	"rejection",
	"registry disposal",
] as const)("releases Back observers on %s", async (ending) => {
	const { container, router, registry } = await renderSettings([
		"/desktop/game/exact.package",
		"/desktop/settings",
	]);
	const failure = new Error("Back rejected");
	vi.spyOn(router.history, "back").mockImplementation(() => {
		if (ending === "rejection") throw failure;
	});
	const historyObservers = router.history.subscribers.size;
	const routeObservers = router.subscribers.size;
	await act(async () => buttonByText(container, "Back").click());
	if (ending === "rejection") {
		expect(registry.get(SettingsCommandAtom)).toEqual({
			kind: "navigation-error",
			error: failure,
		});
	} else {
		expect(registry.get(SettingsCommandAtom)).toEqual({
			kind: "pending",
			action: "exit",
		});
		await act(async () => registry.dispose());
	}
	expect(router.history.subscribers.size).toBe(historyObservers);
	expect(router.subscribers.size).toBe(routeObservers);
});
