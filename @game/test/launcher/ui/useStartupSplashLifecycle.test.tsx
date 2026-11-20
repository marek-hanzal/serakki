// @vitest-environment jsdom
import { Effect } from "effect";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { RendererLifecycleError } from "~/application-runtime/error/RendererLifecycleError";
import { lifecycleFn, mountFn, retryProbeFn } from "./useStartupSplashLifecycle.test/mountFn";

it("retires retained Skip and Retry after departure instead of navigating or refreshing startup", async () => {
	const f = await mountFn();
	const { skipFn, retryFn } = f.readFn();
	await act(async () =>
		f.navigateFn({
			to: "/settings",
		}),
	);
	await act(async () => {
		skipFn();
		retryFn();
	});
	expect(f.navigation).not.toHaveBeenCalled();
	expect(retryProbeFn()).not.toHaveBeenCalled();
	expect(f.router.state.location.pathname).toBe("/settings");
});

it("retires old callbacks immediately when the registry replaces lifecycle before React renders", async () => {
	const f = await mountFn();
	const { skipFn, retryFn } = f.readFn();
	await act(async () => {
		f.registry.set(RendererLifecycleOwnerAtom, lifecycleFn(Effect.never));
		skipFn();
		retryFn();
	});
	expect(f.navigation).not.toHaveBeenCalled();
	expect(retryProbeFn()).not.toHaveBeenCalled();
	expect(f.readFn().view.kind).toBe("loading");
});

it("admits one waiting Skip from a letter across repeated clicks and Escape", async () => {
	const gate = Promise.withResolvers<void>();
	const f = await mountFn({
		beforeMenuLoadFn: () => gate.promise,
	});
	const skipFn = f.readFn().skipFn;
	try {
		await act(async () => {
			window.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "a",
				}),
			);
			expect(f.navigation).toHaveBeenCalledOnce();
			skipFn();
			skipFn();
			window.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Escape",
				}),
			);
		});
		expect(f.navigation).toHaveBeenCalledOnce();
	} finally {
		await act(async () => gate.resolve());
	}
	expect(f.completedFn()).toBe(true);
});

it("admits explicit Retry after navigation rejects without completing the Splash", async () => {
	const f = await mountFn();
	f.navigation.mockRejectedValueOnce(new Error("Navigation refused"));
	await act(async () => f.readFn().skipFn());
	expect(f.completedFn()).toBe(false);
	await act(async () => f.readFn().retryFn());
	expect(f.navigation).toHaveBeenCalledTimes(2);
	expect(f.router.state.location.pathname).toBe("/main-menu");
	expect(f.completedFn()).toBe(true);
});

it("does not mark a requested Main Menu complete when its admitted loader failed", async () => {
	const menuRouteId = "/_app/_launcher/main-menu";
	const expectedError = new Error("Main Menu failed to open");
	const f = await mountFn({
		beforeMenuLoadFn: async () => {
			throw expectedError;
		},
		onCaughtError: (error, info) => {
			if (error !== expectedError) console.error(error, info.componentStack);
		},
	});
	const menu = f.router.matchRoutes("/main-menu").find((route) => route.routeId === menuRouteId);
	if (menu === undefined) throw new Error("Missing Main Menu match.");
	const expectedWarning = `Warning: Error in route match: ${menu.id}`;
	const warnFn = console.warn.bind(console);
	vi.spyOn(console, "warn").mockImplementation((...args) => {
		if (args.length === 1 && args[0] === expectedWarning) return;
		warnFn(...args);
	});
	await act(async () => f.readFn().skipFn());
	const failedMenu = f.router.state.matches.find((route) => route.routeId === menuRouteId);
	expect(failedMenu?.status).toBe("error");
	expect(failedMenu?.error).toBe(expectedError);
	expect(f.completedFn()).toBe(false);
});

it("does not complete a canceled Return or publish an old navigation failure into a replacement lifecycle", async () => {
	const gate = Promise.withResolvers<void>();
	const f = await mountFn();
	f.navigation.mockReturnValueOnce(gate.promise);
	await act(async () => f.readFn().skipFn());
	await act(async () => f.registry.set(RendererLifecycleOwnerAtom, lifecycleFn(Effect.never)));
	await act(async () => gate.reject(new Error("Old lifecycle navigation failure")));
	expect(f.host.textContent).not.toContain("Old lifecycle navigation failure");
	expect(f.completedFn()).toBe(false);
});

it("does not replace a competing pending navigation with stale Skip or Retry", async () => {
	const gate = Promise.withResolvers<void>();
	const f = await mountFn({
		beforeMenuLoadFn: () => gate.promise,
	});
	let departure: Promise<void> | undefined;
	try {
		await act(async () => {
			departure = f.navigateFn({
				to: "/main-menu",
			});
		});
		await act(async () => {
			f.readFn().skipFn();
			f.readFn().retryFn();
		});
		expect(f.navigation).not.toHaveBeenCalled();
		expect(retryProbeFn()).not.toHaveBeenCalled();
	} finally {
		await act(async () => {
			gate.resolve();
			await departure;
		});
	}
});

it("retires a real startup-failure Retry when lifecycle is replaced and admits the current Retry", async () => {
	const f = await mountFn({
		startupFailure: true,
	});
	const retryFn = f.readFn().retryFn;
	await act(async () => f.registry.set(RendererLifecycleOwnerAtom, lifecycleFn()));
	await act(async () => retryFn());
	expect(retryProbeFn()).not.toHaveBeenCalled();
	await act(async () => f.readFn().retryFn());
	expect(retryProbeFn()).toHaveBeenCalledOnce();
});

it("does not publish an uncancellable predecessor visibility result into the hidden successor", async () => {
	const gate = Promise.withResolvers<number>();
	const f = await mountFn({
		lifecycle: lifecycleFn(Effect.uninterruptible(Effect.promise(() => gate.promise))),
	});
	await act(async () => f.registry.set(RendererLifecycleOwnerAtom, lifecycleFn(Effect.never)));
	await act(async () => gate.resolve(123));
	await act(async () => f.readFn().skipFn());
	expect(f.navigation).not.toHaveBeenCalled();
	expect(f.readFn().view.kind).toBe("loading");
});

it("retries current visibility once and waits for its exact pending result", async () => {
	const gate = Promise.withResolvers<number>();
	const readFn = vi
		.fn()
		.mockReturnValueOnce(
			Effect.fail(
				new RendererLifecycleError({
					operation: "wait-until-visible",
					cause: new Error("Visibility refused"),
				}),
			),
		)
		.mockReturnValue(Effect.promise(() => gate.promise));
	const f = await mountFn({
		lifecycle: lifecycleFn(Effect.suspend(readFn)),
	});
	await act(async () => {
		f.readFn().retryFn();
		f.readFn().retryFn();
	});
	expect(readFn).toHaveBeenCalledTimes(2);
	await act(async () => f.readFn().skipFn());
	expect(f.navigation).not.toHaveBeenCalled();
	await act(async () => gate.resolve(123));
	await act(async () => f.readFn().skipFn());
	expect(f.router.state.location.pathname).toBe("/main-menu");
});

it("does not auto-retry a canceled automatic Return and admits a fresh modifier key", async () => {
	vi.useFakeTimers({
		toFake: [
			"setTimeout",
			"clearTimeout",
			"Date",
			"performance",
		],
	});
	const f = await mountFn();
	f.navigation.mockResolvedValueOnce(undefined);
	await act(async () => vi.runOnlyPendingTimersAsync());
	expect(f.navigation).toHaveBeenCalledOnce();
	expect(f.completedFn()).toBe(false);
	await act(async () => vi.runOnlyPendingTimersAsync());
	expect(f.navigation).toHaveBeenCalledOnce();
	await act(async () =>
		window.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Control",
				cancelable: true,
			}),
		),
	);
	expect(f.router.state.location.pathname).toBe("/main-menu");
	expect(f.completedFn()).toBe(true);
});
