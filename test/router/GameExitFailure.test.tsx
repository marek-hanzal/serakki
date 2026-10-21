// @vitest-environment jsdom
import { Effect, Exit } from "effect";
import { act, type ComponentProps } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import {
	clearSaveMock,
	createGame,
	createGameFxMock,
	createHarness,
	loadRoute,
	packageId,
	renderRouter,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
} from "./GameLoadRouteLifecycle.test/fixture";

let latestRetryFn: (() => void) | undefined;
vi.mock("~/launcher/ui/ActionErrorPage", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("~/launcher/ui/ActionErrorPage")>();
	return {
		...original,
		ActionErrorPage: (props: ComponentProps<typeof original.ActionErrorPage>) => {
			if (props.title === "Game exit failed") latestRetryFn = props.resetFn;
			return <original.ActionErrorPage {...props} />;
		},
	};
});
const exitPackageId = "package-exit";
const readRetryFn = () => {
	if (!latestRetryFn) throw new Error("Missing Retry exit callback.");
	return latestRetryFn;
};
const mountFailureFn = async () => {
	latestRetryFn = undefined;
	createGameFxMock.mockReturnValue(Effect.fail(new Error("Synthetic bootstrap failed")));
	const f = createHarness(`/desktop/action/load-game/${packageId}`);
	await loadRoute(f.router);
	const container = await renderRouter(f.router);
	await act(async () => {
		const entering = f.router.navigate({
			to: "/desktop/action/discard-failed-game",
			search: {
				packageId: exitPackageId,
			},
		});
		await vi.advanceTimersByTimeAsync(0);
		await vi.advanceTimersByTimeAsync(2500);
		await entering;
	});
	const service = f.rendererRuntime.runSync(GameEngineResourceFx);
	expect(container.textContent).toContain("Game exit failed");
	return {
		...f,
		service,
		container,
		retryFn: readRetryFn(),
	};
};
beforeEach(setUpGameLoadRouteTest);
afterEach(async () => {
	if (vi.isFakeTimers())
		await act(async () => {
			await vi.advanceTimersByTimeAsync(2500);
		});
	await tearDownGameLoadRouteTest();
});

it("blocks Retry exit during pending departure and retires it after leaving", async () => {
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
		await act(async () => {
			f.retryFn();
			await vi.advanceTimersByTimeAsync(2500);
		});
		expect(invalidation).not.toHaveBeenCalled();
		expect(
			f.container.querySelector<HTMLButtonElement>('[data-action="retry exit"]')?.disabled,
		).toBe(true);
	} finally {
		route.options.beforeLoad = previous;
		await act(async () => {
			gate.resolve();
			await vi.advanceTimersByTimeAsync(2500);
		});
	}
	await act(async () => {
		await departure;
		f.retryFn();
	});
	expect(invalidation).not.toHaveBeenCalled();
	expect(f.router.state.location.pathname).toBe("/desktop/main-menu");
});

it("retires the replaced package's Retry exit and invalidates only the current discard match", async () => {
	const f = await mountFailureFn();
	await act(async () => {
		const change = f.router.navigate({
			to: "/desktop/action/discard-failed-game",
			search: {
				packageId: "replacement",
			},
		});
		await vi.advanceTimersByTimeAsync(0);
		await vi.advanceTimersByTimeAsync(2500);
		await change;
	});
	const invalidation = vi.spyOn(f.router, "invalidate");
	const current = f.router.state.matches.find(
		(match) => match.routeId === "/desktop/action/discard-failed-game",
	);
	if (!current) throw new Error("Missing discard match.");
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
	if (!filter) throw new Error("Retry must select its exact discard match.");
	expect(f.router.state.matches.filter(filter).map((match) => match.id)).toEqual([
		matchId,
	]);
	expect(clearSaveMock).not.toHaveBeenCalled();
});

it("settles accepted discard without clearing saves or redirecting a successor after departure", async () => {
	const f = await mountFailureFn();
	vi.useRealTimers();
	// Public lifecycle operations replace the mismatch with the displayed package.
	await f.rendererRuntime.runPromise(f.service.discardFailedFx(packageId));
	await f.rendererRuntime.runPromiseExit(
		Effect.scoped(
			f.service.acquireLeaseFx({
				packageId: exitPackageId,
			}),
		),
	);
	const acknowledgment = Promise.withResolvers<void>();
	const committedFn = vi.fn();
	const originalDiscardFx = f.service.discardFailedFx;
	// Delay only this test acknowledgment after the real discard commits and releases its lifecycle lock.
	const discarded = vi
		.spyOn(f.service, "discardFailedFx")
		.mockImplementation((selectedPackageId) =>
			originalDiscardFx(selectedPackageId).pipe(
				Effect.tap(() => Effect.sync(committedFn)),
				Effect.andThen(Effect.promise(() => acknowledgment.promise)),
			),
		);
	const executing = vi.spyOn(f.rendererRuntime, "runPromiseExit");
	try {
		act(() => {
			f.retryFn();
		});
		await vi.waitFor(() => expect(committedFn).toHaveBeenCalledOnce());
		expect(discarded).toHaveBeenCalledExactlyOnceWith(exitPackageId);
		const result = executing.mock.results[0];
		if (!result || result.type !== "return")
			throw new Error("Missing admitted action execution.");
		const admitted = result.value;
		let settled = false;
		void admitted.then(() => {
			settled = true;
		});
		await act(async () => {
			await f.router.navigate({
				to: "/desktop/settings/common",
			});
		});
		expect(settled).toBe(false);
		createGameFxMock.mockReturnValue(
			Effect.succeed(
				createGame({
					createdPackageId: "successor",
				}),
			),
		);
		const successor = await f.rendererRuntime.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const lease = yield* f.service.acquireLeaseFx({
						packageId: "successor",
					});
					return yield* f.service.adoptLeaseFx(lease);
				}),
			),
		);
		acknowledgment.resolve();
		await act(async () => {
			expect(Exit.isSuccess(await admitted)).toBe(true);
		});
		expect(settled).toBe(true);
		expect(f.rendererRuntime.runSync(f.service.currentFx)).toBe(successor);
		expect(f.router.state.location.pathname).toBe("/desktop/settings/common");
		expect(discarded).toHaveBeenCalledExactlyOnceWith(exitPackageId);
		expect(clearSaveMock).not.toHaveBeenCalled();
	} finally {
		acknowledgment.resolve();
	}
});
