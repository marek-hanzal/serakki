// @vitest-environment jsdom
import { Effect } from "effect";
import { act, type ComponentProps } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import {
	clearSaveMock,
	packageId,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
	mountFailureFn,
	readRetryFn,
	readFatalFn,
	recoveryCause,
	observed,
} from "./SaveRecoveryFailure.test/fixture";
vi.mock("~/launcher/ui/ActionErrorPage", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("~/launcher/ui/ActionErrorPage")>();
	return {
		...original,
		ActionErrorPage: (props: ComponentProps<typeof original.ActionErrorPage>) => {
			if (props.title === "Save recovery failed") observed.retryFn = props.resetFn;
			return <original.ActionErrorPage {...props} />;
		},
	};
});
vi.mock("~/application-shell/ui/RootFatalErrorView", async (importOriginalFn) => {
	const original =
		await importOriginalFn<typeof import("~/application-shell/ui/RootFatalErrorView")>();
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
	const route = f.router.routesById["/desktop/_launcher/main-menu"];
	const previous = route.options.beforeLoad;
	const beforeLoadFn = vi.fn(() => gate.promise);
	route.options.beforeLoad = beforeLoadFn;
	const invalidation = vi.spyOn(f.router, "invalidate");
	let departure: Promise<void> | undefined;
	try {
		await act(async () => {
			departure = f.router.navigate({
				to: "/desktop/main-menu",
			});
		});
		await vi.waitFor(() => expect(beforeLoadFn).toHaveBeenCalledOnce());
		await act(async () => f.retryFn());
		expect(invalidation).not.toHaveBeenCalled();
		const button = f.container.querySelector<HTMLButtonElement>(
			'[data-action="retry cleanup"]',
		);
		expect(button?.disabled).toBe(true);
	} finally {
		route.options.beforeLoad = previous;
		await act(async () => {
			gate.resolve();
			await departure;
		});
	}
	await act(async () => f.retryFn());
	expect(invalidation).not.toHaveBeenCalled();
	expect(f.router.state.location.pathname).toBe("/desktop/main-menu");
});

it("retires the old package's Retry and targets only the current recovery match", async () => {
	const f = await mountFailureFn();
	await act(async () => {
		const change = f.router.navigate({
			to: "/desktop/action/recover-game-save",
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
		(match) => match.routeId === "/desktop/action/recover-game-save",
	);
	if (!current) throw new Error("Missing recovery match.");
	const matchId = current.id;
	await act(async () => f.retryFn());
	expect(invalidation).not.toHaveBeenCalled();
	await act(async () => {
		readRetryFn()();
		await vi.advanceTimersByTimeAsync(0);
		await vi.advanceTimersByTimeAsync(2500);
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
	await act(async () => {
		f.retryFn();
		await vi.advanceTimersByTimeAsync(0);
		await vi.advanceTimersByTimeAsync(2500);
	});
	await vi.waitFor(() => expect(clearSaveMock).toHaveBeenCalledTimes(2));
	await act(async () => f.retryFn());
	expect(invalidation).toHaveBeenCalledOnce();
	await act(async () => {
		readRetryFn()();
		await vi.advanceTimersByTimeAsync(0);
		await vi.advanceTimersByTimeAsync(2500);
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
		joined = f.rendererRuntime.runPromise(
			GameEngineResourceFx.pipe(
				Effect.flatMap((service) =>
					service.recoverFailedSaveFx({
						packageId,
					}),
				),
			),
		);
		await act(async () => {
			await f.router.navigate({
				to: "/desktop/settings/common",
			});
		});
	} finally {
		await act(async () => {
			gate.resolve();
			await joined;
			await vi.advanceTimersByTimeAsync(2500);
		});
	}
	expect(clearSaveMock).toHaveBeenNthCalledWith(2, {
		packageId,
	});
	expect(clearSaveMock).toHaveBeenCalledTimes(2);
	expect(f.router.state.location.pathname).toBe("/desktop/settings/common");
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
				to: "/desktop/action/recover-game-save",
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
	expect(f.container.textContent).toContain("Save recovery failed");
	expect(f.router.state.location.search.packageId).toBe("replacement");
	expect(clearSaveMock).toHaveBeenCalledExactlyOnceWith({
		packageId,
	});
});
