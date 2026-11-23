// @vitest-environment jsdom
import { Effect } from "effect";
import { act, type ComponentProps } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { clickControl } from "./GameLoadRouteLifecycle.test/fixture";
import {
	clearSaveMock,
	packageId,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
	mountFailureFn,
	readFatalFn,
	recoveryCause,
	observed,
} from "./SaveRecoveryFailure.test/fixture";
vi.mock("~/primitive/ui/PrimaryButton", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("~/primitive/ui/PrimaryButton")>();
	return {
		...original,
		PrimaryButton: (
			props: Omit<ComponentProps<typeof original.PrimaryButton>, "onClick"> & {
				readonly "data-action"?: string;
				readonly onClick?: () => void;
			},
		) => {
			if (props["data-action"] === "retry cleanup") observed.retryFn = props.onClick;
			return <original.PrimaryButton {...props} />;
		},
	};
});
vi.mock("~/routing/ui/RootFatalErrorView", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("~/routing/ui/RootFatalErrorView")>();
	return {
		...original,
		RootFatalErrorView: (props: ComponentProps<typeof original.RootFatalErrorView>) => {
			observed.fatal = props.error;
			return <original.RootFatalErrorView {...props} />;
		},
	};
});
beforeEach(setUpGameLoadRouteTest);
afterEach(async () => {
	await act(async () => {
		await vi.advanceTimersByTimeAsync(2500);
	});
	await tearDownGameLoadRouteTest();
});

it("blocks retained Retry behind a pending native navigation and after leaving recovery", async () => {
	const f = await mountFailureFn();
	const gate = Promise.withResolvers<void>();
	const route = f.router.routesById["/_app/_launcher/main-menu"];
	const previous = route.options.beforeLoad;
	const beforeLoadFn = vi.fn(() => gate.promise);
	route.options.beforeLoad = beforeLoadFn;
	const invalidation = vi.spyOn(f.router, "invalidate");
	let departure: Promise<void> | undefined;
	try {
		await act(async () => {
			departure = f.router.navigate({
				to: "/main-menu",
			});
		});
		await vi.waitFor(() => expect(beforeLoadFn).toHaveBeenCalledOnce());
		await act(async () => f.retryFn());
		expect(invalidation).not.toHaveBeenCalled();
	} finally {
		route.options.beforeLoad = previous;
		await act(async () => {
			gate.resolve();
			await departure;
		});
	}
	await act(async () => f.retryFn());
	expect(invalidation).not.toHaveBeenCalled();
	expect(f.router.state.location.pathname).toBe("/main-menu");
});

it("retires the old package's Retry and offers another package's visit only a plain exit", async () => {
	const f = await mountFailureFn();
	await act(async () => {
		const change = f.router.navigate({
			to: "/action/discard-failed-game",
			search: {
				packageId: "another-package",
			},
		});
		await vi.advanceTimersByTimeAsync(0);
		await vi.advanceTimersByTimeAsync(2500);
		await change;
	});
	const invalidation = vi.spyOn(f.router, "invalidate");
	const current = f.router.state.matches.find(
		(match) => match.routeId === "/_app/action/discard-failed-game",
	);
	if (!current) throw new Error("Missing recovery match.");
	const matchId = current.id;
	await act(async () => f.retryFn());
	expect(invalidation).not.toHaveBeenCalled();
	// The receipt's save belongs to the old package, so this visit never offers save cleanup.
	expect(f.container.querySelector('[data-action="retry cleanup"]')).toBeNull();
	await clickControl(f.container, {
		action: "retry exit",
	});
	expect(invalidation).toHaveBeenCalledOnce();
	const filter = invalidation.mock.calls[0]?.[0]?.filter;
	if (!filter) throw new Error("Retry must select its exact recovery match.");
	expect(f.router.state.matches.filter(filter).map((match) => match.id)).toEqual([
		matchId,
	]);
	expect(clearSaveMock).toHaveBeenCalledExactlyOnceWith({
		packageId,
	});
});

it("retires Retry after another failure for the same package", async () => {
	const f = await mountFailureFn();
	const invalidation = vi.spyOn(f.router, "invalidate");
	await clickControl(f.container, {
		action: "retry cleanup",
	});
	await vi.waitFor(() => expect(clearSaveMock).toHaveBeenCalledTimes(2));
	await act(async () => f.retryFn());
	expect(invalidation).toHaveBeenCalledOnce();
	await clickControl(f.container, {
		action: "retry cleanup",
	});
	await vi.waitFor(() => expect(clearSaveMock).toHaveBeenCalledTimes(3));
	expect(invalidation).toHaveBeenCalledTimes(2);
});

it("admits Retry once per native load and lets accepted cleanup settle after departure", async () => {
	const f = await mountFailureFn();
	const gate = Promise.withResolvers<void>();
	clearSaveMock.mockImplementationOnce(() => gate.promise);
	const invalidation = vi.spyOn(f.router, "invalidate");
	let joined: Promise<void> | undefined;
	try {
		await act(async () => {
			f.retryFn();
			f.retryFn();
		});
		await vi.waitFor(() => expect(clearSaveMock).toHaveBeenCalledTimes(2));
		expect(invalidation).toHaveBeenCalledOnce();
		// Waits behind the admitted cleanup without requesting another one.
		joined = f.rendererRuntime
			.runPromise(GameEngineResourceFx.pipe(Effect.flatMap((service) => service.settledFx)))
			.then(() => undefined);
		await act(async () => {
			await f.router.navigate({
				to: "/settings/game",
			});
		});
	} finally {
		await act(async () => {
			gate.resolve();
			await vi.advanceTimersByTimeAsync(2500);
			await joined;
		});
	}
	expect(clearSaveMock).toHaveBeenNthCalledWith(2, {
		packageId,
	});
	expect(clearSaveMock).toHaveBeenCalledTimes(2);
	expect(f.router.state.location.pathname).toBe("/settings/game");
});

it("preserves an unexpected current Router rejection as the exact fatal Cause", async () => {
	const f = await mountFailureFn();
	vi.spyOn(f.router, "invalidate").mockRejectedValueOnce(recoveryCause);
	await act(async () => f.retryFn());
	await vi.waitFor(() => expect(readFatalFn()).toBe(recoveryCause));
	expect(f.container.querySelector('[data-ui="RootFatalErrorPage"]')).not.toBeNull();
});

it("ignores a retired retry's unexpected rejection after the package changes", async () => {
	const f = await mountFailureFn();
	const gate = Promise.withResolvers<void>();
	vi.spyOn(f.router, "invalidate").mockReturnValueOnce(gate.promise);
	await act(async () => f.retryFn());
	try {
		await act(async () => {
			const change = f.router.navigate({
				to: "/action/discard-failed-game",
				search: {
					packageId: "replacement",
				},
			});
			await vi.advanceTimersByTimeAsync(0);
			await vi.advanceTimersByTimeAsync(2500);
			await change;
		});
	} finally {
		await act(async () => {
			gate.reject(recoveryCause);
			await gate.promise.catch(() => undefined);
		});
	}
	expect(readFatalFn()).toBeUndefined();
	expect(f.router.state.location.search.packageId).toBe("replacement");
	expect(clearSaveMock).toHaveBeenCalledExactlyOnceWith({
		packageId,
	});
});
