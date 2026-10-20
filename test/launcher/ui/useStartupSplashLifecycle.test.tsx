// @vitest-environment jsdom
import { Cause, Effect } from "effect";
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
			to: "/desktop/settings",
		}),
	);
	await act(async () => {
		skipFn();
		retryFn();
	});
	expect(f.navigation).not.toHaveBeenCalled();
	expect(retryProbeFn()).not.toHaveBeenCalled();
	expect(f.router.state.location.pathname).toBe("/desktop/settings");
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

it("does not borrow predecessor visibility while the replacement lifecycle is still hidden", async () => {
	const f = await mountFn();
	await act(async () => f.registry.set(RendererLifecycleOwnerAtom, lifecycleFn(Effect.never)));
	await act(async () => f.readFn().skipFn());
	expect(f.navigation).not.toHaveBeenCalled();
	expect(f.readFn().view.kind).toBe("loading");
});

it("keeps accepted successful completion after the splash unmounts at Main Menu", async () => {
	const gate = Promise.withResolvers<void>();
	const f = await mountFn({
		beforeMenuLoadFn: () => gate.promise,
	});
	await act(async () => f.readFn().skipFn());
	expect(f.completedFn()).toBe(false);
	await act(async () => gate.resolve());
	await vi.waitFor(() => expect(f.host.querySelector('[data-ui="MenuProbe"]')).not.toBeNull());
	await vi.waitFor(() => expect(f.completedFn()).toBe(true));
});

it("admits one waiting Skip across repeated clicks and Escape", async () => {
	const gate = Promise.withResolvers<void>();
	const f = await mountFn({
		beforeMenuLoadFn: () => gate.promise,
	});
	const skipFn = f.readFn().skipFn;
	try {
		await act(async () => {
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

it("retains a complete current navigation Cause and admits an explicit Retry", async () => {
	const f = await mountFn();
	f.navigation.mockRejectedValueOnce(
		Cause.combine(Cause.fail(new Error("Navigation refused")), Cause.die("Navigation defect")),
	);
	await act(async () => f.readFn().skipFn());
	expect(f.host.textContent).toContain("Navigation refused");
	expect(f.host.textContent).toContain("Navigation defect");
	expect(f.completedFn()).toBe(false);
	await act(async () => f.readFn().retryFn());
	expect(f.router.state.location.pathname).toBe("/desktop/main-menu");
	expect(f.completedFn()).toBe(true);
});

it("does not mark a requested Main Menu complete when its admitted loader failed", async () => {
	vi.spyOn(console, "warn").mockImplementation(() => undefined);
	const f = await mountFn({
		beforeMenuLoadFn: async () => {
			throw new Error("Main Menu failed to open");
		},
	});
	await act(async () => f.readFn().skipFn());
	expect(
		f.router.state.matches.find((route) => route.routeId === "/desktop/_launcher/main-menu")
			?.status,
	).toBe("error");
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

it("releases canceled navigation without marking the splash complete and permits explicit Skip again", async () => {
	const f = await mountFn();
	f.navigation.mockResolvedValueOnce(undefined);
	await act(async () => f.readFn().skipFn());
	expect(f.completedFn()).toBe(false);
	await act(async () => f.readFn().skipFn());
	expect(f.router.state.location.pathname).toBe("/desktop/main-menu");
	expect(f.completedFn()).toBe(true);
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
				to: "/desktop/main-menu",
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
	expect(f.host.textContent).toContain("Visibility refused");
	await act(async () => {
		f.readFn().retryFn();
		f.readFn().retryFn();
	});
	expect(readFn).toHaveBeenCalledTimes(2);
	await act(async () => f.readFn().skipFn());
	expect(f.navigation).not.toHaveBeenCalled();
	await act(async () => gate.resolve(123));
	await act(async () => f.readFn().skipFn());
	expect(f.router.state.location.pathname).toBe("/desktop/main-menu");
});

it("keeps the five-second hold scoped to the current visible lifecycle without auto-retrying a canceled Return", async () => {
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
	await act(async () => vi.advanceTimersByTimeAsync(4_000));
	expect(f.navigation).not.toHaveBeenCalled();
	await act(async () => f.registry.set(RendererLifecycleOwnerAtom, lifecycleFn()));
	await act(async () => vi.advanceTimersByTimeAsync(4_000));
	expect(f.navigation).not.toHaveBeenCalled();
	await act(async () => vi.advanceTimersByTimeAsync(1_000));
	expect(f.navigation).toHaveBeenCalledOnce();
	expect(f.completedFn()).toBe(false);
	await act(async () => vi.advanceTimersByTimeAsync(10_000));
	expect(f.navigation).toHaveBeenCalledOnce();
	await act(async () =>
		window.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				cancelable: true,
			}),
		),
	);
	expect(f.router.state.location.pathname).toBe("/desktop/main-menu");
	expect(f.completedFn()).toBe(true);
});
