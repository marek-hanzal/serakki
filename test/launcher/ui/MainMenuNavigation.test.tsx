// @vitest-environment jsdom
import { act } from "react";
import { Effect, SubscriptionRef } from "effect";
import { MainMenuExitCommandAtom } from "~/launcher/atom/MainMenuExitCommandAtom";
import { expect, it, vi } from "vitest";
import { mountMainMenuNavigationFn } from "./MainMenuNavigation.test/mountMainMenuNavigationFn";
import type { SerakkiBuildSchema } from "~/application-build/schema/SerakkiBuildSchema";

const build = vi.hoisted<SerakkiBuildSchema.Type>(() => ({
	mode: "game",
}));
vi.mock("~/application-build/constant/SerakkiBuild", () => ({
	SerakkiBuild: build,
}));

// The registry still owns real feature commands; only process-wide supervision is outside this UI proof.
vi.mock("~/application-runtime/service/RendererRuntime", async (importOriginal) => {
	const original =
		await importOriginal<typeof import("~/application-runtime/service/RendererRuntime")>();
	return {
		...original,
		RendererRuntime: {
			contextEffect: original.RendererRuntime.contextEffect,
			runFork: Effect.runFork,
			runAtomCommandFx: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
		},
	};
});
const keyFn = (key: string) =>
	new KeyboardEvent("keydown", {
		key,
		cancelable: true,
		bubbles: true,
	});

it("Mini has no My Games entry or shortcut while retaining ordinary menu navigation", async () => {
	build.mode = "mini";
	try {
		const f = await mountMainMenuNavigationFn();
		expect(f.host.querySelector('[data-action="open my games"]')).toBeNull();
		await act(async () => window.dispatchEvent(keyFn("g")));
		expect(f.navigation).not.toHaveBeenCalled();
		await act(async () => window.dispatchEvent(keyFn("s")));
		expect(f.router.state.location.pathname).toBe("/desktop/settings");
	} finally {
		build.mode = "game";
	}
});

it("retires retained shortcuts on departure and does not reactivate them on another menu visit", async () => {
	const f = await mountMainMenuNavigationFn();
	await act(async () =>
		f.navigateFn({
			to: "/desktop/settings",
		}),
	);
	await act(async () => f.retained(keyFn("a")));
	expect(f.navigation).not.toHaveBeenCalled();
	await act(async () =>
		f.navigateFn({
			to: "/desktop/main-menu",
		}),
	);
	await act(async () => f.retained(keyFn("e")));
	expect(f.closeFn).not.toHaveBeenCalled();
});

it("does not supersede a pending sibling loader with another shortcut", async () => {
	const gate = Promise.withResolvers<void>();
	const loadFn = vi.fn(() => gate.promise);
	const f = await mountMainMenuNavigationFn({
		beforeLoadFn: loadFn,
	});
	let departure: Promise<void> | undefined;
	try {
		await act(async () => {
			departure = f.navigateFn({
				to: "/desktop/settings",
			});
		});
		await vi.waitFor(() => expect(loadFn).toHaveBeenCalledOnce());
		expect(f.host.querySelector('[data-ui="MainMenu"]')).not.toBeNull();
		await act(async () => f.retained(keyFn("a")));
		expect(f.navigation).not.toHaveBeenCalled();
	} finally {
		await act(async () => {
			gate.resolve();
			await departure;
		});
	}
});

it("excludes other shortcuts while the canonical Exit command is pending or already acknowledged", async () => {
	const gate = Promise.withResolvers<void>();
	const f = await mountMainMenuNavigationFn({
		requestCloseFx: Effect.promise(() => gate.promise),
	});
	const settings = f.host.querySelector<HTMLAnchorElement>('[data-action="open settings"]');
	const exit = f.host.querySelector<HTMLButtonElement>('[data-action="exit serakki"]');
	const play = f.host.querySelector<HTMLAnchorElement>('[data-action="continue game"]');
	try {
		await act(async () => {
			window.dispatchEvent(keyFn("e"));
			window.dispatchEvent(keyFn("a"));
			settings?.click();
			play?.click();
			exit?.click();
		});
		await vi.waitFor(() => expect(f.closeFn).toHaveBeenCalledOnce());
		expect(f.navigation).not.toHaveBeenCalled();
	} finally {
		await act(async () => gate.resolve());
	}
	await vi.waitFor(() => expect(f.registry.get(MainMenuExitCommandAtom).kind).toBe("requested"));
	await act(async () => {
		window.dispatchEvent(keyFn("g"));
		window.dispatchEvent(keyFn("e"));
	});
	expect(f.navigation).not.toHaveBeenCalled();
	expect(f.closeFn).toHaveBeenCalledOnce();
});

it("holds one same-tick keyboard navigation across its target loader", async () => {
	const gate = Promise.withResolvers<void>();
	const loadFn = vi.fn(() => gate.promise);
	const f = await mountMainMenuNavigationFn({
		beforeLoadFn: loadFn,
	});
	try {
		await act(async () => {
			window.dispatchEvent(keyFn("g"));
			window.dispatchEvent(keyFn("a"));
			window.dispatchEvent(keyFn("e"));
		});
		await vi.waitFor(() => expect(loadFn).toHaveBeenCalledOnce());
		expect(f.navigation).toHaveBeenCalledOnce();
		expect(f.closeFn).not.toHaveBeenCalled();
	} finally {
		await act(async () => gate.resolve());
	}
	expect(f.router.state.location.pathname).toBe("/desktop/games");
});

it("retires Continue for changed package/save metadata and reads catalog availability at admission", async () => {
	const f = await mountMainMenuNavigationFn();
	f.data.mockReturnValue({
		packageId: "beta",
		saves: [
			{
				slot: "current",
				savedAt: 2,
			},
		],
	});
	await act(async () =>
		Effect.runPromise(
			SubscriptionRef.set(f.state, {
				type: "ready",
				games: [
					{
						...f.catalogState.games[0]!,
						packageId: "beta",
					},
				],
			}),
		),
	);
	await act(async () => f.retained(keyFn("c")));
	expect(f.navigation).not.toHaveBeenCalled();
	await act(async () => window.dispatchEvent(keyFn("c")));
	expect(f.navigation).toHaveBeenCalledOnce();
	expect(f.router.state.location.pathname).toBe("/desktop/enter-game/beta");
});

it("does not copy a retired navigation failure into a new visit, and current failure can retry", async () => {
	const f = await mountMainMenuNavigationFn();
	const gate = Promise.withResolvers<void>();
	f.navigation.mockReturnValueOnce(gate.promise);
	await act(async () => window.dispatchEvent(keyFn("a")));
	await act(async () =>
		f.navigateFn({
			to: "/desktop/settings",
		}),
	);
	await act(async () =>
		f.navigateFn({
			to: "/desktop/main-menu",
		}),
	);
	await act(async () => gate.reject(new Error("Retired shortcut failure")));
	expect(f.host.querySelector('[data-ui="MainMenuNavigationError"]')).toBeNull();
	f.navigation.mockRejectedValueOnce(new Error("Current shortcut failure"));
	await act(async () => window.dispatchEvent(keyFn("a")));
	expect(f.host.textContent).toContain("Current shortcut failure");
	await act(async () => window.dispatchEvent(keyFn("g")));
	expect(f.router.state.location.pathname).toBe("/desktop/games");
});

it("suppresses superseded rejection while MainMenu remains behind a pending target", async () => {
	const command = Promise.withResolvers<void>();
	const target = Promise.withResolvers<void>();
	const loadFn = vi.fn(() => target.promise);
	const f = await mountMainMenuNavigationFn({
		beforeLoadFn: loadFn,
	});
	f.navigation.mockReturnValueOnce(command.promise);
	await act(async () => window.dispatchEvent(keyFn("a")));
	let departure: Promise<void> | undefined;
	try {
		await act(async () => {
			departure = f.navigateFn({
				to: "/desktop/settings",
			});
		});
		await vi.waitFor(() => expect(loadFn).toHaveBeenCalledOnce());
		await act(async () => command.reject(new Error("Superseded shortcut failure")));
		expect(f.host.querySelector('[data-ui="MainMenu"]')).not.toBeNull();
		expect(f.host.querySelector('[data-ui="MainMenuNavigationError"]')).toBeNull();
		await act(async () => window.dispatchEvent(keyFn("g")));
		expect(f.navigation).toHaveBeenCalledOnce();
	} finally {
		command.resolve();
		await act(async () => {
			target.resolve();
			await departure;
		});
	}
});
