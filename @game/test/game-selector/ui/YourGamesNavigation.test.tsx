// @vitest-environment jsdom
import { Effect, SubscriptionRef } from "effect";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";

import {
	buttonByText,
	cleanupGameDirectorySelectorTests,
	renderGameDirectorySelector,
} from "./GameDirectorySelector.test/fixture";

afterEach(async () => {
	await cleanupGameDirectorySelectorTests();
	vi.restoreAllMocks();
});
const controlFn = <Element extends HTMLElement>(host: ParentNode, selector: string) => {
	const element = host.querySelector<Element>(selector);
	if (!element) throw new Error("Missing control: " + selector);
	return element;
};
const mountFn = async () => {
	const gate = Promise.withResolvers<void>();
	const beforeOpenFn = vi.fn(() => gate.promise);
	const removeFx = vi.fn((_id: string) => Effect.void);
	const refreshFn = vi.fn();
	const pickerFn = vi.fn(() => Promise.resolve(null));
	const catalog: GameDirectoryCatalog = {
		state: Effect.runSync(
			SubscriptionRef.make<GameDirectoryCatalog.State>({
				type: "ready",
				games: [
					{
						packageId: "game",
						contentHash: "a".repeat(64),
						title: "Game",
						version: "1.0",
						serakki: "1",
						source: "user",
						overridesBundled: false,
					},
				],
			}),
		),
		awaitIdleFx: Effect.void,
		refreshFx: Effect.sync(refreshFn),
		removeFx,
		importFileFx: () => Effect.die("Unexpected import"),
	};
	const f = await renderGameDirectorySelector({
		catalog,
		beforeOpenFn,
		selectImportFileFn: pickerFn,
	});
	const importFn = vi.fn(async () => ({
		type: "success" as const,
		value: null,
	}));
	return {
		...f,
		gate,
		beforeOpenFn,
		removeFx,
		refreshFn,
		pickerFn,
		importFn,
	};
};

it("blocks catalog commands and Back in the same tick as opening a Game and while its loader waits", async () => {
	const f = await mountFn();
	const remove = controlFn<HTMLButtonElement>(f.container, '[data-action="remove game game"]');
	const picker = controlFn<HTMLButtonElement>(f.container, '[data-action="import game"]');
	const refresh = controlFn<HTMLButtonElement>(f.container, '[data-action="refresh games"]');
	try {
		await act(async () => {
			controlFn<HTMLAnchorElement>(f.container, '[data-action="open game game"]').click();
			remove.click();
		});
		await vi.waitFor(() => expect(f.beforeOpenFn).toHaveBeenCalledOnce());
		await act(async () => {
			picker.click();
			refresh.click();
			buttonByText(f.container, "Back").click();
			document.body.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "e",
					bubbles: true,
				}),
			);
		});
		expect(f.removeFx).not.toHaveBeenCalled();
		expect(f.pickerFn).not.toHaveBeenCalled();
		expect(f.refreshFn).not.toHaveBeenCalled();
		expect(remove.disabled).toBe(true);
		expect(picker.disabled).toBe(true);
		expect(refresh.disabled).toBe(true);
		expect(f.router.state.location.pathname).toBe("/desktop/enter-game/game");
		expect(f.container.querySelector('[data-action="refresh games"]')).not.toBeNull();
	} finally {
		await act(async () => {
			f.gate.resolve();
		});
	}
	await vi.waitFor(() =>
		expect(f.router.state.resolvedLocation?.pathname).toBe("/desktop/enter-game/game"),
	);
});

it("reopens the same selector after cancelled native navigation without admitting a queued command", async () => {
	const f = await mountFn();
	try {
		await act(async () =>
			controlFn<HTMLAnchorElement>(f.container, '[data-action="open game game"]').click(),
		);
		await vi.waitFor(() => expect(f.beforeOpenFn).toHaveBeenCalledOnce());
		await act(async () =>
			controlFn<HTMLButtonElement>(f.container, '[data-action="import game"]').click(),
		);
		await act(async () => {
			await f.router.navigate({
				to: "/desktop/games",
				replace: true,
			});
		});
		expect(f.pickerFn).not.toHaveBeenCalled();
		const picker = controlFn<HTMLButtonElement>(f.container, '[data-action="import game"]');
		expect(picker.disabled).toBe(false);
		await act(async () => picker.click());
		await vi.waitFor(() => expect(f.pickerFn).toHaveBeenCalledOnce());
	} finally {
		await act(async () => {
			f.gate.resolve();
		});
	}
	expect(f.router.state.location.pathname).toBe("/desktop/games");
});
