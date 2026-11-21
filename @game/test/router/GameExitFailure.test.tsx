// @vitest-environment jsdom
import { Cause, Effect, Exit } from "effect";
import { act, type ComponentProps } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import {
	clearSaveMock,
	clickControl,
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
			if (props["data-action"] === "retry exit") latestRetryFn = props.onClick;
			return <original.PrimaryButton {...props} />;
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
	const f = createHarness(`/action/load-game/${packageId}`);
	await loadRoute(f.router);
	const container = await renderRouter(f.router);
	await act(async () => {
		const entering = f.router.navigate({
			to: "/action/discard-failed-game",
			search: {
				packageId: exitPackageId,
			},
		});
		await vi.advanceTimersByTimeAsync(0);
		await vi.advanceTimersByTimeAsync(2500);
		await entering;
	});
	const service = f.rendererRuntime.runSync(GameEngineResourceFx);
	return {
		...f,
		service,
		readFailureFn: () => {
			const state = f.rendererRuntime.runSync(service.currentFx);
			if (state._tag !== "Failed") throw new Error("Expected a failed bootstrap receipt.");
			return state.failure;
		},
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

it("retires the replaced package's Retry exit and invalidates only the current discard match", async () => {
	const f = await mountFailureFn();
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
	const invalidation = vi.spyOn(f.router, "invalidate");
	const current = f.router.state.matches.find(
		(match) => match.routeId === "/_app/action/discard-failed-game",
	);
	if (!current) throw new Error("Missing discard match.");
	const matchId = current.id;
	await act(async () => f.retryFn());
	expect(invalidation).not.toHaveBeenCalled();
	await clickControl(f.container, {
		action: "retry exit",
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
	await f.rendererRuntime.runPromise(f.service.discardFailedFx(f.readFailureFn()));
	await f.rendererRuntime.runPromiseExit(
		f.service.openFx({
			packageId: exitPackageId,
		}),
	);
	const acknowledgment = Promise.withResolvers<void>();
	const committedFn = vi.fn();
	const originalDiscardFx = f.service.discardFailedFx;
	// Delay only this test acknowledgment after the real discard commits and releases its lifecycle lock.
	const discarded = vi.spyOn(f.service, "discardFailedFx").mockImplementation((failure) =>
		originalDiscardFx(failure).pipe(
			Effect.tap(() => Effect.sync(committedFn)),
			Effect.andThen(Effect.promise(() => acknowledgment.promise)),
		),
	);
	const executing = vi.spyOn(f.rendererRuntime, "runPromiseExit");
	const retry = f.container.querySelector<HTMLButtonElement>('button[data-action="retry exit"]');
	if (retry === null) throw new Error("Missing Retry exit control.");
	try {
		act(() => {
			retry.click();
		});
		await vi.waitFor(() => expect(committedFn).toHaveBeenCalledOnce());
		expect(discarded).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				packageId: exitPackageId,
			}),
		);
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
				to: "/settings/game",
			});
		});
		expect(settled).toBe(true);
		createGameFxMock.mockReturnValue(
			Effect.succeed(
				createGame({
					createdPackageId: "successor",
				}),
			),
		);
		const successor = await f.rendererRuntime.runPromise(
			f.service.openFx({
				packageId: "successor",
			}),
		);
		acknowledgment.resolve();
		await act(async () => {
			const exit = await admitted;
			expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
		});
		expect(settled).toBe(true);
		expect(f.rendererRuntime.runSync(f.service.currentFx)).toEqual({
			_tag: "Active",
			resource: successor,
		});
		expect(f.router.state.location.pathname).toBe("/settings/game");
		expect(discarded).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				packageId: exitPackageId,
			}),
		);
		expect(clearSaveMock).not.toHaveBeenCalled();
	} finally {
		acknowledgment.resolve();
	}
});
