// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";
import { mountFn, retryProbeFn } from "./useStartupSplashLifecycle.test/mountFn";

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
